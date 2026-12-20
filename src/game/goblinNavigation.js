/**
 * Pure-JS tile-grid A* and tactical BFS navigation engine for Clay Alchemist Dungeon.
 * Zero Three.js dependency, zero per-query heap allocations inside hot loops.
 *
 * Tile coordinate contract matches wfcDungeon.js / dungeonBuilder.js:
 *   tx = Math.floor(x / TILE_SIZE + W / 2)
 *   tz = Math.floor(z / TILE_SIZE + H / 2)
 *   wx = (tx - W / 2 + 0.5) * TILE_SIZE
 *   wz = (tz - H / 2 + 0.5) * TILE_SIZE
 *
 * Facing convention matches entities.js:
 *   facing = Math.atan2(dx, dz)  -> forward = (Math.sin(facing), Math.cos(facing))
 */

export const TILE_SIZE = 2.0;

const SQRT2 = Math.SQRT2;
const OCTILE_DIFF = SQRT2 - 1.0;

const DIRS_8 = [
  { dx: 1, dz: 0, cost: 1.0, diag: false },
  { dx: -1, dz: 0, cost: 1.0, diag: false },
  { dx: 0, dz: 1, cost: 1.0, diag: false },
  { dx: 0, dz: -1, cost: 1.0, diag: false },
  { dx: 1, dz: 1, cost: SQRT2, diag: true },
  { dx: -1, dz: 1, cost: SQRT2, diag: true },
  { dx: 1, dz: -1, cost: SQRT2, diag: true },
  { dx: -1, dz: -1, cost: SQRT2, diag: true },
];

const DIRS_4 = [
  { dx: 1, dz: 0 },
  { dx: -1, dz: 0 },
  { dx: 0, dz: 1 },
  { dx: 0, dz: -1 },
];

export function normalizeAngle(a) {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

export function turnToward(current, target, maxDelta) {
  const diff = normalizeAngle(target - current);
  if (Math.abs(diff) <= maxDelta) return target;
  return normalizeAngle(current + Math.sign(diff) * maxDelta);
}

function octileDist(ax, az, bx, bz) {
  const dx = Math.abs(bx - ax);
  const dz = Math.abs(bz - az);
  return dx > dz ? dx + OCTILE_DIFF * dz : dz + OCTILE_DIFF * dx;
}

export class DungeonNavigator {
  constructor() {
    this.W = 0;
    this.H = 0;
    this.size = 0;
    this.layout = null;

    this.solidMask = new Uint8Array(0);
    this.propMask = new Uint8Array(0);
    this.hazardCost = new Float32Array(0);
    this.connectivity = new Uint8Array(0);

    this.topologyVersion = 0;
    this._lastLayoutRef = null;
    this._lastIntactStaticCount = -1;

    // Reusable A* buffers (stamped to avoid full clears)
    this._gScore = new Float32Array(0);
    this._parent = new Int32Array(0);
    this._closedStamp = new Uint32Array(0);
    this._openStamp = new Uint32Array(0);
    this._stamp = 1;
    this._heapIdx = new Int32Array(0);
    this._heapF = new Float32Array(0);

    // Reusable BFS buffers
    this._bfsDist = new Int16Array(0);
    this._bfsStamp = new Uint32Array(0);
    this._bfsQueue = new Int32Array(0);
    this._bfsMinThreat = new Float32Array(0);
    this._bfsCurStamp = 1;

    // Reusable tiny scratch objects & segment collider filter buffer
    this._tmpTile = { tx: 0, tz: 0 };
    this._tmpWorld = { x: 0, z: 0 };
    this._nextSolid = new Uint8Array(0);
    this._nextProp = new Uint8Array(0);
    this._segColliders = [];
  }

  _ensureCapacity(W, H) {
    const size = W * H;
    if (this.size === size && this.W === W && this.H === H) return;
    this.W = W;
    this.H = H;
    this.size = size;

    this.solidMask = new Uint8Array(size);
    this.propMask = new Uint8Array(size);
    this._nextSolid = new Uint8Array(size);
    this._nextProp = new Uint8Array(size);
    this.hazardCost = new Float32Array(size);
    this.connectivity = new Uint8Array(size);

    this._gScore = new Float32Array(size);
    this._parent = new Int32Array(size);
    this._closedStamp = new Uint32Array(size);
    this._openStamp = new Uint32Array(size);
    this._stamp = 1;

    const heapCap = Math.max(64, size * 2);
    this._heapIdx = new Int32Array(heapCap);
    this._heapF = new Float32Array(heapCap);

    this._bfsDist = new Int16Array(size);
    this._bfsStamp = new Uint32Array(size);
    this._bfsQueue = new Int32Array(size);
    this._bfsMinThreat = new Float32Array(size);
    this._bfsCurStamp = 1;
  }

  _inBounds(tx, tz) {
    return tx >= 0 && tx < this.W && tz >= 0 && tz < this.H;
  }

  _idx(tx, tz) {
    return tz * this.W + tx;
  }

  worldToTile(x, z, out = null) {
    const tx = Math.floor(x / TILE_SIZE + this.W / 2);
    const tz = Math.floor(z / TILE_SIZE + this.H / 2);
    if (out) {
      out.tx = tx;
      out.tz = tz;
      return out;
    }
    return { tx, tz };
  }

  tileToWorld(tx, tz, out = null) {
    const x = (tx - this.W / 2 + 0.5) * TILE_SIZE;
    const z = (tz - this.H / 2 + 0.5) * TILE_SIZE;
    if (out) {
      out.x = x;
      out.z = z;
      return out;
    }
    return { x, z };
  }

  sync(dungeon, entities) {
    const layout = dungeon?.layout;
    if (!layout || !layout.tiles) return;
    const { W, H, tiles } = layout;
    const prevSize = this.size;
    this._ensureCapacity(W, H);
    this.layout = layout;

    const prevSolid = this.solidMask;
    const prevProp = this.propMask;
    const solid = this._nextSolid;
    const prop = this._nextProp;
    const hazard = this.hazardCost;
    const conn = this.connectivity;

    solid.fill(0);
    prop.fill(0);
    hazard.fill(0);

    // 1. Base void / floor tiles
    for (let tz = 0; tz < H; tz++) {
      const row = tiles[tz];
      const rowOff = tz * W;
      for (let tx = 0; tx < W; tx++) {
        if (row[tx] === 0) solid[rowOff + tx] = 1;
      }
    }

    // 2. Dynamic solid dungeon features
    let intactStaticCount = 0;

    const crackedWalls = dungeon.crackedWalls || [];
    for (let i = 0; i < crackedWalls.length; i++) {
      const cw = crackedWalls[i];
      if (!cw || cw.destroyed) continue;
      intactStaticCount++;
      const t = this.worldToTile(cw.x, cw.z, this._tmpTile);
      if (this._inBounds(t.tx, t.tz)) solid[this._idx(t.tx, t.tz)] = 1;
    }

    const keystones = dungeon.keystones || [];
    for (let i = 0; i < keystones.length; i++) {
      const ks = keystones[i];
      if (!ks || ks.destroyed) continue;
      intactStaticCount++;
      const t = this.worldToTile(ks.x, ks.z, this._tmpTile);
      if (this._inBounds(t.tx, t.tz)) solid[this._idx(t.tx, t.tz)] = 1;
    }

    const colliders = dungeon.colliders || [];
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (!c || !c.active || c.kind !== 'pillar') continue;
      const t = this.worldToTile(c.x, c.z, this._tmpTile);
      if (this._inBounds(t.tx, t.tz)) solid[this._idx(t.tx, t.tz)] = 1;
    }

    if (layout !== this._lastLayoutRef || intactStaticCount !== this._lastIntactStaticCount) {
      this._lastLayoutRef = layout;
      this._lastIntactStaticCount = intactStaticCount;
      this.topologyVersion++;
    }

    // 3. Soft-blocking low-cover / prop tiles (high traversal penalty, never hard-locks a passage)
    const markProps = (arr) => {
      if (!arr) return;
      for (let i = 0; i < arr.length; i++) {
        const obj = arr[i];
        if (!obj) continue;
        const t = this.worldToTile(obj.x, obj.z, this._tmpTile);
        if (this._inBounds(t.tx, t.tz)) prop[this._idx(t.tx, t.tz)] = 1;
      }
    };
    if (entities) {
      markProps(entities.chests);
      markProps(entities.blockers);
      markProps(entities.tables);
    }

    // Detect if solid or prop grid actually changed before rebuilding connectivity
    let gridDirty = prevSize !== this.size;
    if (!gridDirty) {
      const len = solid.length;
      for (let i = 0; i < len; i++) {
        if (solid[i] !== prevSolid[i] || prop[i] !== prevProp[i]) {
          gridDirty = true;
          break;
        }
      }
    }
    if (gridDirty) {
      this.solidMask = solid;
      this.propMask = prop;
      this._nextSolid = prevSolid;
      this._nextProp = prevProp;
    }

    // 4. Active trap hazards
    const traps = entities?.traps?.traps || [];
    for (let i = 0; i < traps.length; i++) {
      const tr = traps[i];
      if (!tr || tr.disarmed || (tr.disabledTimer && tr.disabledTimer > 0)) continue;
      const t = this.worldToTile(tr.x, tr.z, this._tmpTile);
      if (!this._inBounds(t.tx, t.tz)) continue;
      const idx = this._idx(t.tx, t.tz);
      if (tr.type === 'pentagram') {
        hazard[idx] += 10;
      } else if (tr.type === 'spikes') {
        hazard[idx] += 7;
      } else if (tr.type === 'flame') {
        hazard[idx] += (tr.state === 'active' || tr.state === 'telegraph') ? 9 : 4;
      } else if (tr.type === 'goo') {
        hazard[idx] += 5;
      }
    }

    // 5. Active gas cloud hazards
    const gasClouds = entities?.gasClouds || [];
    for (let i = 0; i < gasClouds.length; i++) {
      const c = gasClouds[i];
      if (!c || c.ignited) continue;
      const effR = (c.radius || 3.0) + 0.6;
      const effR2 = effR * effR;
      const minTx = Math.max(0, Math.floor((c.x - effR) / TILE_SIZE + W / 2));
      const maxTx = Math.min(W - 1, Math.floor((c.x + effR) / TILE_SIZE + W / 2));
      const minTz = Math.max(0, Math.floor((c.z - effR) / TILE_SIZE + H / 2));
      const maxTz = Math.min(H - 1, Math.floor((c.z + effR) / TILE_SIZE + H / 2));
      for (let tz = minTz; tz <= maxTz; tz++) {
        const wz = (tz - H / 2 + 0.5) * TILE_SIZE;
        const dz = wz - c.z;
        for (let tx = minTx; tx <= maxTx; tx++) {
          const idx = tz * W + tx;
          if (solid[idx]) continue;
          const wx = (tx - W / 2 + 0.5) * TILE_SIZE;
          const dx = wx - c.x;
          if (dx * dx + dz * dz <= effR2) {
            hazard[idx] += 8;
          }
        }
      }
    }

    // 6. Cardinal connectivity count of clear walkable tiles (only rebuild when grid changed!)
    if (gridDirty) {
      conn.fill(0);
      for (let tz = 0; tz < H; tz++) {
        for (let tx = 0; tx < W; tx++) {
          const idx = tz * W + tx;
          if (solid[idx]) continue;
          let cnt = 0;
          for (let d = 0; d < 4; d++) {
            const nx = tx + DIRS_4[d].dx;
            const nz = tz + DIRS_4[d].dz;
            if (nx >= 0 && nx < W && nz >= 0 && nz < H) {
              const nIdx = nz * W + nx;
              if (!solid[nIdx] && !prop[nIdx]) cnt++;
            }
          }
          conn[idx] = cnt;
        }
      }
    }
  }

  isTileWalkable(tx, tz) {
    if (!this._inBounds(tx, tz)) return false;
    return this.solidMask[this._idx(tx, tz)] === 0;
  }

  isTileClear(tx, tz) {
    if (!this._inBounds(tx, tz)) return false;
    const idx = this._idx(tx, tz);
    return this.solidMask[idx] === 0 && this.propMask[idx] === 0;
  }

  getHazardAtWorld(x, z) {
    const t = this.worldToTile(x, z, this._tmpTile);
    if (!this._inBounds(t.tx, t.tz)) return 999;
    return this.hazardCost[this._idx(t.tx, t.tz)];
  }

  findNearestWalkableTile(tx, tz, preferClear = true) {
    if (preferClear && this.isTileClear(tx, tz)) return { tx, tz };
    if (!preferClear && this.isTileWalkable(tx, tz)) return { tx, tz };

    let fallbackWalkable = null;
    for (let r = 1; r <= 3; r++) {
      let best = null;
      let bestD2 = Infinity;
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const nx = tx + dx;
          const nz = tz + dz;
          if (!this._inBounds(nx, nz)) continue;
          const idx = this._idx(nx, nz);
          if (this.solidMask[idx]) continue;
          const d2 = dx * dx + dz * dz;
          if (this.propMask[idx] === 0) {
            if (d2 < bestD2) {
              bestD2 = d2;
              best = { tx: nx, tz: nz };
            }
          } else if (!fallbackWalkable) {
            fallbackWalkable = { tx: nx, tz: nz };
          }
        }
      }
      if (best) return best;
    }

    if (fallbackWalkable) return fallbackWalkable;
    if (this.isTileWalkable(tx, tz)) return { tx, tz };
    return null;
  }

  hasVisualLos(dungeon, x0, z0, x1, z1, radius = 0.16) {
    if (dungeon && typeof dungeon.testProjectileWallHit === 'function') {
      const res = dungeon.testProjectileWallHit(x0, z0, x1, z1, radius);
      if (res && res.hit) return false;
    }
    const dx = x1 - x0;
    const dz = z1 - z0;
    const dist = Math.hypot(dx, dz);
    if (dist <= 1e-4) return true;
    const steps = Math.max(1, Math.ceil(dist / 0.65));
    for (let s = 1; s < steps; s++) {
      const f = s / steps;
      const sx = x0 + dx * f;
      const sz = z0 + dz * f;
      const t = this.worldToTile(sx, sz, this._tmpTile);
      if (!this.isTileWalkable(t.tx, t.tz)) return false;
    }
    return true;
  }

  hasClearWalkLane(dungeon, entities, x0, z0, x1, z1, entityRadius = 0.36, hazardWeight = 0) {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const dist = Math.hypot(dx, dz);
    if (dist <= 1e-4) return true;

    const dirX = dx / dist;
    const dirZ = dz / dist;
    const perpX = -dirZ;
    const perpZ = dirX;
    const shoulder = entityRadius + 0.06;
    const steps = Math.max(1, Math.ceil(dist / 0.45));
    const colliders = dungeon?.colliders || null;
    const checkHazards = hazardWeight > 0.6;
    const segMinX = (x0 < x1 ? x0 : x1) - shoulder;
    const segMaxX = (x0 > x1 ? x0 : x1) + shoulder;
    const segMinZ = (z0 < z1 ? z0 : z1) - shoulder;
    const segMaxZ = (z0 > z1 ? z0 : z1) + shoulder;

    const segColliders = this._segColliders;
    segColliders.length = 0;
    if (colliders) {
      for (let i = 0; i < colliders.length; i++) {
        const c = colliders[i];
        if (!c || !c.active) continue;
        if (c.x + c.hx < segMinX || c.x - c.hx > segMaxX || c.z + c.hz < segMinZ || c.z - c.hz > segMaxZ) continue;
        segColliders.push(c);
      }
    }

    const r2 = entityRadius * entityRadius;
    const pointHitsCollider = (px, pz) => {
      for (let i = 0; i < segColliders.length; i++) {
        const c = segColliders[i];
        const cx = Math.max(c.x - c.hx, Math.min(px, c.x + c.hx));
        const cz = Math.max(c.z - c.hz, Math.min(pz, c.z + c.hz));
        const ddx = px - cx;
        const ddz = pz - cz;
        if (ddx * ddx + ddz * ddz < r2) return true;
      }
      return false;
    };

    const pointHitsProps = (px, pz, arr) => {
      if (!arr) return false;
      for (let i = 0; i < arr.length; i++) {
        const obj = arr[i];
        if (!obj) continue;
        const minD = (obj.radius || 0.5) + shoulder;
        if (obj.x + minD < segMinX || obj.x - minD > segMaxX || obj.z + minD < segMinZ || obj.z - minD > segMaxZ) continue;
        const ddx = px - obj.x;
        const ddz = pz - obj.z;
        if (ddx * ddx + ddz * ddz < minD * minD) return true;
      }
      return false;
    };

    for (let s = 1; s <= steps; s++) {
      const f = s / steps;
      const cx = x0 + dx * f;
      const cz = z0 + dz * f;

      for (let side = -1; side <= 1; side++) {
        const sx = cx + perpX * shoulder * side;
        const sz = cz + perpZ * shoulder * side;
        const t = this.worldToTile(sx, sz, this._tmpTile);
        if (!this.isTileWalkable(t.tx, t.tz)) return false;
        if (side === 0) {
          if (checkHazards && this.hazardCost[this._idx(t.tx, t.tz)] >= 6) return false;
          if (pointHitsCollider(sx, sz)) return false;
          if (entities) {
            if (pointHitsProps(sx, sz, entities.chests)) return false;
            if (pointHitsProps(sx, sz, entities.blockers)) return false;
            if (pointHitsProps(sx, sz, entities.tables)) return false;
          }
        }
      }
    }
    return true;
  }

  _nextStamp() {
    this._stamp = (this._stamp + 1) >>> 0;
    if (this._stamp === 0) {
      this._closedStamp.fill(0);
      this._openStamp.fill(0);
      this._stamp = 1;
    }
    return this._stamp;
  }

  _nextBfsStamp() {
    this._bfsCurStamp = (this._bfsCurStamp + 1) >>> 0;
    if (this._bfsCurStamp === 0) {
      this._bfsStamp.fill(0);
      this._bfsCurStamp = 1;
    }
    return this._bfsCurStamp;
  }

  /**
   * 8-directional A* with octile heuristic and strict no-corner-cutting.
   * Returns array of { x, z, tx, tz } waypoints (skips start tile if length > 1).
   */
  findPath(startX, startZ, goalX, goalZ, opts = {}) {
    if (this.size === 0) return [];
    const hazardWeight = opts.hazardWeight ?? 1.0;
    const propCost = opts.propCost ?? 30.0;

    const W = this.W;
    const H = this.H;
    const solid = this.solidMask;
    const prop = this.propMask;
    const hazard = this.hazardCost;

    const rawStart = this.worldToTile(startX, startZ);
    const startSnap = this.findNearestWalkableTile(rawStart.tx, rawStart.tz, false);
    if (!startSnap) return [];

    const rawGoal = this.worldToTile(goalX, goalZ);
    const goalSnap = this.findNearestWalkableTile(rawGoal.tx, rawGoal.tz, true);
    if (!goalSnap) return [];

    const goalWasSnapped = goalSnap.tx !== rawGoal.tx || goalSnap.tz !== rawGoal.tz;
    const sTx = startSnap.tx;
    const sTz = startSnap.tz;
    const gTx = goalSnap.tx;
    const gTz = goalSnap.tz;
    const startIdx = sTz * W + sTx;
    const goalIdx = gTz * W + gTx;

    if (startIdx === goalIdx) {
      const wp = this.tileToWorld(gTx, gTz);
      const goalClear = !goalWasSnapped && prop[goalIdx] === 0;
      return [{ x: goalClear ? goalX : wp.x, z: goalClear ? goalZ : wp.z, tx: gTx, tz: gTz }];
    }

    const stamp = this._nextStamp();
    const gScore = this._gScore;
    const parent = this._parent;
    const closedStamp = this._closedStamp;
    const openStamp = this._openStamp;
    const heapIdx = this._heapIdx;
    const heapF = this._heapF;
    let heapSize = 0;

    const heapPush = (nodeIdx, fVal) => {
      let i = heapSize++;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heapF[p] <= fVal) break;
        heapIdx[i] = heapIdx[p];
        heapF[i] = heapF[p];
        i = p;
      }
      heapIdx[i] = nodeIdx;
      heapF[i] = fVal;
    };

    const heapPop = () => {
      const top = heapIdx[0];
      heapSize--;
      if (heapSize > 0) {
        const lastIdx = heapIdx[heapSize];
        const lastF = heapF[heapSize];
        let i = 0;
        const half = heapSize >> 1;
        while (i < half) {
          let left = (i << 1) + 1;
          const right = left + 1;
          if (right < heapSize && heapF[right] < heapF[left]) left = right;
          if (lastF <= heapF[left]) break;
          heapIdx[i] = heapIdx[left];
          heapF[i] = heapF[left];
          i = left;
        }
        heapIdx[i] = lastIdx;
        heapF[i] = lastF;
      }
      return top;
    };

    gScore[startIdx] = 0;
    parent[startIdx] = -1;
    openStamp[startIdx] = stamp;
    heapPush(startIdx, octileDist(sTx, sTz, gTx, gTz));

    let found = false;
    while (heapSize > 0) {
      const curIdx = heapPop();
      if (closedStamp[curIdx] === stamp) continue;
      if (curIdx === goalIdx) {
        found = true;
        break;
      }
      closedStamp[curIdx] = stamp;

      const cx = curIdx % W;
      const cz = (curIdx - cx) / W;
      const curG = gScore[curIdx];

      for (let d = 0; d < 8; d++) {
        const dir = DIRS_8[d];
        const nx = cx + dir.dx;
        const nz = cz + dir.dz;
        if (nx < 0 || nx >= W || nz < 0 || nz >= H) continue;
        const nIdx = nz * W + nx;
        if (closedStamp[nIdx] === stamp) continue;
        if (solid[nIdx]) continue;

        // Strict no-corner-cutting rule: diagonals require both orthogonal neighbors completely clear
        if (dir.diag) {
          const adj1 = cz * W + (cx + dir.dx);
          const adj2 = (cz + dir.dz) * W + cx;
          if (solid[adj1] || prop[adj1] || solid[adj2] || prop[adj2]) continue;
        }

        const stepCost =
          dir.cost +
          (prop[nIdx] ? propCost : 0) +
          hazard[nIdx] * hazardWeight;
        const tentativeG = curG + stepCost;

        if (openStamp[nIdx] !== stamp || tentativeG < gScore[nIdx]) {
          gScore[nIdx] = tentativeG;
          parent[nIdx] = curIdx;
          openStamp[nIdx] = stamp;
          heapPush(nIdx, tentativeG + octileDist(nx, nz, gTx, gTz));
        }
      }
    }

    if (!found) return [];

    // Reconstruct path from goal back to start
    const rev = [];
    let cur = goalIdx;
    while (cur !== -1) {
      const tx = cur % W;
      const tz = (cur - tx) / W;
      const wp = this.tileToWorld(tx, tz);
      rev.push({ x: wp.x, z: wp.z, tx, tz });
      if (cur === startIdx) break;
      cur = parent[cur];
    }
    rev.reverse();

    // Skip the start tile when we have further waypoints
    if (rev.length > 1) rev.shift();

    // End at exact goal coordinates when un-snapped and clear
    if (rev.length > 0 && !goalWasSnapped && prop[goalIdx] === 0) {
      rev[rev.length - 1].x = goalX;
      rev[rev.length - 1].z = goalZ;
    }

    return rev;
  }

  /**
   * Tactical bounded BFS escape selector for Thief fleeing & Bomber kiting.
   * Tracks minimum distance to threat along the route so agents avoid running *through* the player.
   */
  findEscapeTile(fromX, fromZ, threatX, threatZ, dungeon, opts = {}) {
    if (this.size === 0) return null;
    const maxSteps = opts.maxSteps ?? 12;
    const hazardWeight = opts.hazardWeight ?? 1.0;
    const idealDist = Number.isFinite(opts.idealDist) ? opts.idealDist : null;
    const wantLos = Boolean(opts.wantLos);
    const preferHighConnectivity = Boolean(opts.preferHighConnectivity);
    const prevDirX = Number.isFinite(opts.prevDirX) ? opts.prevDirX : 0;
    const prevDirZ = Number.isFinite(opts.prevDirZ) ? opts.prevDirZ : 0;
    const hasPrevDir = Math.hypot(prevDirX, prevDirZ) > 0.1;

    const rawStart = this.worldToTile(fromX, fromZ);
    const startSnap = this.findNearestWalkableTile(rawStart.tx, rawStart.tz, false);
    if (!startSnap) return null;

    const W = this.W;
    const H = this.H;
    const solid = this.solidMask;
    const prop = this.propMask;
    const hazard = this.hazardCost;
    const conn = this.connectivity;

    const stamp = this._nextBfsStamp();
    const bfsDist = this._bfsDist;
    const bfsStamp = this._bfsStamp;
    const bfsQueue = this._bfsQueue;
    const bfsMinThreat = this._bfsMinThreat;

    const startIdx = startSnap.tz * W + startSnap.tx;
    const startWorld = this.tileToWorld(startSnap.tx, startSnap.tz);
    const startThreatDist = Math.hypot(startWorld.x - threatX, startWorld.z - threatZ);

    let head = 0;
    let tail = 0;
    bfsQueue[tail++] = startIdx;
    bfsStamp[startIdx] = stamp;
    bfsDist[startIdx] = 0;
    bfsMinThreat[startIdx] = startThreatDist;

    let bestTile = null;
    let bestScore = -Infinity;

    while (head < tail) {
      const curIdx = bfsQueue[head++];
      const curD = bfsDist[curIdx];
      const curMinThreat = bfsMinThreat[curIdx];
      const cx = curIdx % W;
      const cz = (curIdx - cx) / W;

      if (curIdx !== startIdx) {
        const w = this.tileToWorld(cx, cz, this._tmpWorld);
        const dThreat = Math.hypot(w.x - threatX, w.z - threatZ);
        let score = 0;

        if (idealDist !== null) {
          score -= Math.abs(dThreat - idealDist) * 1.5;
          if (wantLos && dThreat >= 2.2 && this.hasVisualLos(dungeon, w.x, w.z, threatX, threatZ, 0.18)) {
            score += 5.5;
          }
        } else {
          score += Math.min(dThreat, 14.0) * 1.35;
        }

        score += conn[curIdx] * (preferHighConnectivity ? 2.4 : 0.7);
        score -= curD * 0.22;
        score -= hazard[curIdx] * hazardWeight * 0.45;

        if (curMinThreat < 2.6) {
          score -= 6.5 * (2.6 - curMinThreat);
        }

        if (hasPrevDir) {
          const mx = w.x - fromX;
          const mz = w.z - fromZ;
          const ml = Math.hypot(mx, mz);
          if (ml > 0.1) {
            score += ((mx / ml) * prevDirX + (mz / ml) * prevDirZ) * 1.2;
          }
        }

        if (score > bestScore) {
          bestScore = score;
          bestTile = { tx: cx, tz: cz, x: w.x, z: w.z };
        }
      }

      if (curD >= maxSteps) continue;

      for (let d = 0; d < 4; d++) {
        const nx = cx + DIRS_4[d].dx;
        const nz = cz + DIRS_4[d].dz;
        if (nx < 0 || nx >= W || nz < 0 || nz >= H) continue;
        const nIdx = nz * W + nx;
        if (bfsStamp[nIdx] === stamp) continue;
        if (solid[nIdx] || prop[nIdx]) continue;

        const nw = this.tileToWorld(nx, nz, this._tmpWorld);
        const ndThreat = Math.hypot(nw.x - threatX, nw.z - threatZ);

        bfsStamp[nIdx] = stamp;
        bfsDist[nIdx] = curD + 1;
        bfsMinThreat[nIdx] = Math.min(curMinThreat, ndThreat);
        bfsQueue[tail++] = nIdx;
      }
    }

    return bestTile;
  }

  /**
   * Tactical bounded BFS vantage selector for Bombers seeking a clear firing lane.
   */
  findVantageTile(fromX, fromZ, targetX, targetZ, dungeon, opts = {}) {
    if (this.size === 0) return null;
    const minRange = opts.minRange ?? 4.2;
    const idealRange = opts.idealRange ?? 6.0;
    const maxRange = opts.maxRange ?? 7.8;
    const maxSteps = opts.maxSteps ?? 9;
    const hazardWeight = opts.hazardWeight ?? 1.35;

    const rawStart = this.worldToTile(fromX, fromZ);
    const startSnap = this.findNearestWalkableTile(rawStart.tx, rawStart.tz, false);
    if (!startSnap) return null;

    const W = this.W;
    const H = this.H;
    const solid = this.solidMask;
    const prop = this.propMask;
    const hazard = this.hazardCost;

    const stamp = this._nextBfsStamp();
    const bfsDist = this._bfsDist;
    const bfsStamp = this._bfsStamp;
    const bfsQueue = this._bfsQueue;

    const startIdx = startSnap.tz * W + startSnap.tx;
    let head = 0;
    let tail = 0;
    bfsQueue[tail++] = startIdx;
    bfsStamp[startIdx] = stamp;
    bfsDist[startIdx] = 0;

    let bestTile = null;
    let bestCost = Infinity;

    while (head < tail) {
      const curIdx = bfsQueue[head++];
      const curD = bfsDist[curIdx];
      const cx = curIdx % W;
      const cz = (curIdx - cx) / W;

      const w = this.tileToWorld(cx, cz, this._tmpWorld);
      const dTarget = Math.hypot(w.x - targetX, w.z - targetZ);
      if (dTarget >= minRange && dTarget <= maxRange) {
        if (this.hasVisualLos(dungeon, w.x, w.z, targetX, targetZ, 0.18)) {
          const cost =
            curD * 1.1 +
            Math.abs(dTarget - idealRange) * 0.75 +
            hazard[curIdx] * hazardWeight * 0.45;
          if (cost < bestCost) {
            bestCost = cost;
            bestTile = { tx: cx, tz: cz, x: w.x, z: w.z };
          }
        }
      }

      if (curD >= maxSteps) continue;

      for (let d = 0; d < 4; d++) {
        const nx = cx + DIRS_4[d].dx;
        const nz = cz + DIRS_4[d].dz;
        if (nx < 0 || nx >= W || nz < 0 || nz >= H) continue;
        const nIdx = nz * W + nx;
        if (bfsStamp[nIdx] === stamp) continue;
        if (solid[nIdx] || prop[nIdx]) continue;

        bfsStamp[nIdx] = stamp;
        bfsDist[nIdx] = curD + 1;
        bfsQueue[tail++] = nIdx;
      }
    }

    return bestTile;
  }
}
