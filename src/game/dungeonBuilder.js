import * as THREE from 'three';
import { TILE_SIZE } from './dungeonLayouts.js';
import { quantizeTime } from './animTiming.js';
import { createInstancedBatch } from './instancedBatch.js';

/**
 * Instantiates Blender claymation dungeon architecture from a floor layout.
 * Manages destructible cracked breach walls, volatile load-bearing keystone pillars,
 * and full room detonation (`detonateRoom(roomId)`) with safe walkable ruins so players never soft-lock!
 */
export class DungeonBuilder {
  constructor(scene, assets, effects, audio) {
    this.scene = scene;
    this.assets = assets;
    this.effects = effects;
    this.audio = audio;

    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.floorMeshes = new Map(); // "tx,tz" -> Object3D
    this.walls = []; // solid collision segments & destructible wall metadata
    this.brokenWalls = []; // permanent sculpted clay ruins spawned by detonateRoom()
    this.crackedWalls = [];
    this.keystones = [];
    this.torches = [];
    this.colliders = []; // { x, z, hx, hz, active, ref }
    this.exitMesh = null;
    this.exitPos = new THREE.Vector3();
    this.exitLocked = false;
    this.exitSealRing = null;
    this.layout = null;
    this.halfWallsCount = 0;
    this.fullWallsCount = 0;
    this.voidCapsCount = 0;
    this._instancedBatches = [];
    this._cullVoidCaps = null;
    this._cullArches = null;
    this._cullPillars = null;
    this._cullFloors = [];
    this._cullSphere = new THREE.Sphere(new THREE.Vector3(), 3.2);
  }

  build(layout) {
    this.clear();
    this.layout = layout;
    const { W, H, tiles, toWorld } = layout;
    const theme = layout.floorTheme || null;
    if (theme) {
      if (this.scene.fog && this.scene.fog.color) {
        this.scene.fog.color.setHex(theme.fogHex);
      }
      if (this.scene.background && this.scene.background.isColor) {
        this.scene.background.setHex(theme.fogHex);
      }
    }
    const floorTintMatCache = new Map();
    const wallTintMatCache = new Map();
    const floorTintColor = theme && theme.floorTint && theme.floorTint !== 0xffffff ? new THREE.Color(theme.floorTint) : null;
    const vaultTintColor = new THREE.Color(1.08, 0.98, 0.88);
    const wallTintColor = theme && theme.wallTint && theme.wallTint !== 0xffffff ? new THREE.Color(theme.wallTint) : null;
    const applyTintCached = (obj, tintHex, cache) => {
      if (!tintHex || tintHex === 0xffffff) return;
      const tintColor = new THREE.Color(tintHex);
      obj.traverse((c) => {
        if (c.isMesh && c.material && c.material.isMeshStandardMaterial) {
          const base = c.material;
          const mname = (base.name || '').toLowerCase();
          if (mname.includes('crack') || mname.includes('glow') || mname.includes('flame') || mname.includes('portal')) return;
          let tinted = cache.get(base);
          if (!tinted) {
            tinted = base.clone();
            tinted.color.multiply(tintColor);
            cache.set(base, tinted);
          }
          c.material = tinted;
        }
      });
    };

    const hasFloor = (tx, tz) => tz >= 0 && tz < H && tx >= 0 && tx < W && tiles[tz][tx] > 0;
    const isCrackedTile = (tx, tz) => {
      for (const cw of layout.crackedWalls) {
        if (cw.tx === tx && cw.tz === tz) return true;
      }
      return false;
    };
    const isNearCrackedTile = (tx, tz) => {
      for (const cw of layout.crackedWalls) {
        if (Math.abs(cw.tx - tx) + Math.abs(cw.tz - tz) <= 1) return true;
      }
      return false;
    };
    const archList = layout.archSpots || [];
    const isArchTile = (tx, tz) => {
      for (const a of archList) {
        if (a.tx === tx && a.tz === tz) return true;
      }
      return false;
    };

    const roomAt = (tx, tz) => {
      for (const r of layout.rooms) {
        if (tx >= r.x0 && tx <= r.x1 && tz >= r.z0 && tz <= r.z1) return r;
      }
      return null;
    };

    // 1. Batch chunky miniature diorama floor slabs (max_y === 0.0) into InstancedMesh groups
    const floorBuckets = new Map();
    const floorPending = [];
    for (let tz = 0; tz < H; tz++) {
      for (let tx = 0; tx < W; tx++) {
        const t = tiles[tz][tx];
        if (t === 0) continue;
        const pos = toWorld(tx, tz);
        const slug = t === 2 ? 'floor_cracked' : ((tx + tz) % 2 === 0 ? 'floor_tile_a' : 'floor_tile_b');
        const rotY = t !== 2 ? (((tx * 7 + tz * 13) & 3) * Math.PI) * 0.5 : 0;
        const tintKey = t === 3 ? 'vault' : (floorTintColor ? 'theme' : 'base');
        const bucketKey = `${slug}|${tintKey}`;
        let bucket = floorBuckets.get(bucketKey);
        if (!bucket) {
          bucket = {
            slug,
            tintColor: t === 3 ? vaultTintColor : floorTintColor,
            instances: [],
          };
          floorBuckets.set(bucketKey, bucket);
        }
        const instIdx = bucket.instances.length;
        bucket.instances.push({ x: pos.x, y: 0, z: pos.z, rotY, visible: true });
        floorPending.push({ key: `${tx},${tz}`, bucketKey, instIdx, tx, tz, x: pos.x, z: pos.z, rotY, type: t });
      }
    }
    const floorBatchMap = new Map();
    for (const [bucketKey, bucket] of floorBuckets) {
      const tpl = this.assets.models.get(bucket.slug);
      if (!tpl || bucket.instances.length === 0) continue;
      const batch = createInstancedBatch(tpl, bucket.instances, {
        castShadow: false,
        receiveShadow: true,
        tintColor: bucket.tintColor,
        tintCache: floorTintMatCache,
      });
      this.group.add(batch.group);
      this._instancedBatches.push(batch);
      floorBatchMap.set(bucketKey, batch);
    }
    this._cullFloors = [];
    for (let i = 0; i < floorPending.length; i++) {
      const fp = floorPending[i];
      const fRec = {
        pool: floorBatchMap.get(fp.bucketKey) || null,
        instIdx: fp.instIdx,
        mesh: null,
        tx: fp.tx,
        tz: fp.tz,
        x: fp.x,
        z: fp.z,
        y: 0,
        rotY: fp.rotY,
        type: fp.type,
      };
      this.floorMeshes.set(fp.key, fRec);
      this._cullFloors.push(fRec);
    }

    // 1b. Issue #6: Flood-fill exterior void from a 1-tile border around (W, H)
    // Place sculpted void_cap bedrock/earth chunks in every ENCLOSED void pocket!
    const extVisited = Array.from({ length: H + 2 }, () => new Uint8Array(W + 2));
    const q = [[0, 0]];
    extVisited[0][0] = 1;
    let qHead = 0;
    while (qHead < q.length) {
      const [bx, bz] = q[qHead++];
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = bx + dx;
        const nz = bz + dz;
        if (nx < 0 || nx >= W + 2 || nz < 0 || nz >= H + 2 || extVisited[nz][nx]) continue;
        const tx = nx - 1;
        const tz = nz - 1;
        const isFloorCell = tz >= 0 && tz < H && tx >= 0 && tx < W && tiles[tz][tx] > 0;
        if (isFloorCell) continue;
        extVisited[nz][nx] = 1;
        q.push([nx, nz]);
      }
    }
    const voidCapInsts = [];
    for (let tz = 0; tz < H; tz++) {
      for (let tx = 0; tx < W; tx++) {
        if (tiles[tz][tx] !== 0) continue;
        if (extVisited[tz + 1][tx + 1]) continue;
        const pos = toWorld(tx, tz);
        voidCapInsts.push({
          x: pos.x,
          y: 0,
          z: pos.z,
          rotY: (((tx * 5 + tz * 11) & 3) * Math.PI) * 0.5,
          visible: true,
        });
      }
    }
    this.voidCapsCount = voidCapInsts.length;
    if (voidCapInsts.length > 0 && this.assets.models.get('void_cap')) {
      const voidBatch = createInstancedBatch(this.assets.models.get('void_cap'), voidCapInsts, {
        castShadow: false,
        receiveShadow: true,
      });
      this.group.add(voidBatch.group);
      this._instancedBatches.push(voidBatch);
      this._cullVoidCaps = { batch: voidBatch, items: voidCapInsts };
    }

    // 2. Collect perimeter walls (instanced wall_solid, wall_half, wall_corner) around floor tiles
    let torchCounter = 0;
    const placedCorners = new Set();
    const solidWallInsts = [];
    const halfWallInsts = [];
    const solidWallRecs = [];
    const cornerInsts = [];
    const cornerRecs = [];

    const addWallEdge = (tx, tz, dir) => {
      const pos = toWorld(tx, tz);
      const room = roomAt(tx, tz);
      const half = TILE_SIZE * 0.5;
      let wx = pos.x;
      let wz = pos.z;
      let rotY = 0;
      let hx = TILE_SIZE * 0.5;
      let hz = 0.34;
      let inwardX = 0;
      let inwardZ = 0;
      if (dir === 'n') { wz -= half; rotY = 0; inwardZ = 1; }
      if (dir === 's') { wz += half; rotY = Math.PI; inwardZ = -1; }
      if (dir === 'w') { wx -= half; rotY = Math.PI * 0.5; hx = 0.34; hz = TILE_SIZE * 0.5; inwardX = 1; }
      if (dir === 'e') { wx += half; rotY = -Math.PI * 0.5; hx = 0.34; hz = TILE_SIZE * 0.5; inwardX = -1; }

      const isFrontOuter = (dir === 's');
      const solidIdx = solidWallInsts.length;
      solidWallInsts.push({ x: wx, y: 0, z: wz, rotY, visible: true });
      halfWallInsts.push({ x: wx, y: 0, z: wz, rotY, visible: false });

      const rec = {
        mesh: null, halfMesh: null,
        solidBatch: null, halfBatch: null, solidIdx, isHalf: false,
        x: wx, z: wz, hx, hz, dir, rotY,
        inwardX, inwardZ,
        outwardX: -inwardX, outwardZ: -inwardZ,
        isWallSolid: true,
        isWallCorner: false,
        currentScaleY: 1.0,
        torches: [],
        roomId: room ? room.id : null,
        destructibleByRoom: room && room.destructible,
        destroyed: false,
        collider: null,
        isOuter: true,
      };
      rec.collider = { x: wx, z: wz, hx, hz, active: true, kind: 'wall', ref: rec };
      this.colliders.push(rec.collider);
      this.walls.push(rec);
      solidWallRecs.push(rec);

      // Corner buttress capstones ONLY at genuine outer 90° back-wall corners (never clipping arches, breach walls, alcoves, or cutaway lips!)
      const nearSouthVoid = !hasFloor(tx, tz + 1);
      const isOuterBackCorner =
        (dir === 'n' && !hasFloor(tx - 1, tz)) ||
        ((dir === 'w' || dir === 'e') && !hasFloor(tx, tz - 1));
      if (
        !isFrontOuter &&
        !nearSouthVoid &&
        isOuterBackCorner &&
        !isArchTile(tx, tz) &&
        !isCrackedTile(tx, tz) &&
        !isNearCrackedTile(tx, tz)
      ) {
        const cx = wx + (dir === 'n' || dir === 's' ? -half : 0);
        const cz = wz + (dir === 'e' || dir === 'w' ? -half : 0);
        const ckey = `${Math.round(cx * 2)},${Math.round(cz * 2)}`;
        if (!placedCorners.has(ckey)) {
          placedCorners.add(ckey);
          const cornerIdx = cornerInsts.length;
          cornerInsts.push({ x: cx, y: 0, z: cz, rotY: 0, scaleY: 1.0, visible: true });
          const cdx = cx - pos.x;
          const cdz = cz - pos.z;
          const clen = Math.hypot(cdx, cdz) || 1;
          const cRec = {
            mesh: null,
            cornerBatch: null, cornerIdx,
            x: cx, z: cz, hx: 0, hz: 0, rotY: 0,
            inwardX: -cdx / clen, inwardZ: -cdz / clen,
            outwardX: cdx / clen, outwardZ: cdz / clen,
            isWallSolid: false,
            isWallCorner: true,
            currentScaleY: 1.0,
            torches: [],
            roomId: room ? room.id : null,
            destructibleByRoom: room && room.destructible,
            destroyed: false,
            collider: null,
          };
          this.walls.push(cRec);
          cornerRecs.push(cRec);
        }
      }

      // Mount warm flickering clay wall torches safely away from foreground cutaway edges, arches, and breach thresholds!
      torchCounter++;
      if (
        !isFrontOuter &&
        !nearSouthVoid &&
        !isArchTile(tx, tz) &&
        !isCrackedTile(tx, tz) &&
        !isNearCrackedTile(tx, tz) &&
        (dir === 'n' || dir === 'e') &&
        torchCounter % 3 === 1
      ) {
        const tMesh = this.assets.clone('torch_sconce');
        tMesh.position.set(wx + inwardX * 0.34, 1.18, wz + inwardZ * 0.34);
        tMesh.rotation.y = rotY;
        this.group.add(tMesh);
        const flame = tMesh.getObjectByName('Flame') || null;
        const torchRec = {
          mesh: tMesh,
          flame,
          pos: new THREE.Vector3(wx, 1.5, wz),
          lightPos: new THREE.Vector3(wx + inwardX * 1.1, 2.05, wz + inwardZ * 1.1),
          roomId: room ? room.id : null,
          destroyed: false,
        };
        rec.torches.push(torchRec);
        this.torches.push(torchRec);
      }
    };

    for (let tz = 0; tz < H; tz++) {
      for (let tx = 0; tx < W; tx++) {
        if (!hasFloor(tx, tz)) continue;
        if (!hasFloor(tx, tz - 1)) addWallEdge(tx, tz, 'n');
        if (!hasFloor(tx, tz + 1)) addWallEdge(tx, tz, 's');
        if (!hasFloor(tx - 1, tz)) addWallEdge(tx, tz, 'w');
        if (!hasFloor(tx + 1, tz)) addWallEdge(tx, tz, 'e');
      }
    }

    if (solidWallInsts.length > 0 && this.assets.models.get('wall_solid') && this.assets.models.get('wall_half')) {
      const wallSolidBatch = createInstancedBatch(this.assets.models.get('wall_solid'), solidWallInsts, {
        castShadow: true,
        receiveShadow: true,
        tintColor: wallTintColor,
        tintCache: wallTintMatCache,
      });
      const wallHalfBatch = createInstancedBatch(this.assets.models.get('wall_half'), halfWallInsts, {
        castShadow: true,
        receiveShadow: true,
        tintColor: wallTintColor,
        tintCache: wallTintMatCache,
      });
      this.group.add(wallSolidBatch.group);
      this.group.add(wallHalfBatch.group);
      this._instancedBatches.push(wallSolidBatch, wallHalfBatch);
      for (let i = 0; i < solidWallRecs.length; i++) {
        solidWallRecs[i].solidBatch = wallSolidBatch;
        solidWallRecs[i].halfBatch = wallHalfBatch;
      }
    }

    if (cornerInsts.length > 0 && this.assets.models.get('wall_corner')) {
      const wallCornerBatch = createInstancedBatch(this.assets.models.get('wall_corner'), cornerInsts, {
        castShadow: true,
        receiveShadow: true,
        tintColor: wallTintColor,
        tintCache: wallTintMatCache,
      });
      this.group.add(wallCornerBatch.group);
      this._instancedBatches.push(wallCornerBatch);
      for (let i = 0; i < cornerRecs.length; i++) {
        cornerRecs[i].cornerBatch = wallCornerBatch;
      }
    }

    // 3. Place dramatic stone archways marking doorways between rooms (instanced!)
    const archInsts = [];
    for (const a of archList) {
      if (!hasFloor(a.tx, a.tz)) continue;
      const fN = hasFloor(a.tx, a.tz - 1);
      const fS = hasFloor(a.tx, a.tz + 1);
      const fW = hasFloor(a.tx - 1, a.tz);
      const fE = hasFloor(a.tx + 1, a.tz);
      let rotY = a.rotY || 0;
      if (fN && fS && !fW && !fE) rotY = 0;
      else if (fW && fE && !fN && !fS) rotY = Math.PI * 0.5;
      else continue; // skip if not a clean 2-wall doorway tile
      const p = toWorld(a.tx, a.tz);
      archInsts.push({ x: p.x, y: 0, z: p.z, rotY, visible: true });
    }
    if (archInsts.length > 0 && this.assets.models.get('wall_arch')) {
      const archBatch = createInstancedBatch(this.assets.models.get('wall_arch'), archInsts, {
        castShadow: true,
        receiveShadow: true,
        tintColor: wallTintColor,
        tintCache: wallTintMatCache,
      });
      this.group.add(archBatch.group);
      this._instancedBatches.push(archBatch);
      this._cullArches = { batch: archBatch, items: archInsts };
    }

    // 4. Place Cracked Breach Walls (destructible secret doors!)
    // Uses pooled breachLights in lighting.js via cw.lightPos so breaching never triggers shader recompilation!
    for (const cw of layout.crackedWalls) {
      if (!hasFloor(cw.tx, cw.tz)) continue;
      const fN = hasFloor(cw.tx, cw.tz - 1);
      const fS = hasFloor(cw.tx, cw.tz + 1);
      const fW = hasFloor(cw.tx - 1, cw.tz);
      const fE = hasFloor(cw.tx + 1, cw.tz);
      let orient = cw.orient === 'ew' ? 'ew' : 'ns';
      if (fN && fS && !fW && !fE) orient = 'ns';
      else if (fW && fE && !fN && !fS) orient = 'ew';
      const p = toWorld(cw.tx, cw.tz);
      const m = this.assets.clone('wall_cracked');
      m.position.set(p.x, 0, p.z);
      m.rotation.y = orient === 'ew' ? Math.PI * 0.5 : 0;
      this.group.add(m);
      const lightPos = new THREE.Vector3(p.x, 0.90, p.z + (orient === 'ns' ? 1.15 : 0));
      const hx = orient === 'ew' ? 0.38 : TILE_SIZE * 0.5;
      const hz = orient === 'ew' ? TILE_SIZE * 0.5 : 0.38;
      const rec = {
        mesh: m,
        lightPos,
        orient,
        x: p.x, z: p.z,
        hp: 45, maxHp: 45,
        radius: 1.05,
        destroyed: false,
        roomPair: cw.roomPair,
      };
      rec.collider = { x: p.x, z: p.z, hx, hz, active: true, kind: 'cracked_wall', ref: rec };
      this.colliders.push(rec.collider);
      this.crackedWalls.push(rec);
    }

    // 5. Place Solid Pillars (instanced!)
    const pillarInsts = [];
    for (const pl of layout.pillars) {
      const p = toWorld(pl.tx, pl.tz);
      pillarInsts.push({ x: p.x, y: 0, z: p.z, rotY: 0, visible: true });
      this.colliders.push({ x: p.x, z: p.z, hx: 0.45, hz: 0.45, active: true, kind: 'pillar' });
    }
    if (pillarInsts.length > 0 && this.assets.models.get('pillar_solid')) {
      const pillarBatch = createInstancedBatch(this.assets.models.get('pillar_solid'), pillarInsts, {
        castShadow: true,
        receiveShadow: true,
        tintColor: wallTintColor,
        tintCache: wallTintMatCache,
      });
      this.group.add(pillarBatch.group);
      this._instancedBatches.push(pillarBatch);
      this._cullPillars = { batch: pillarBatch, items: pillarInsts };
    }

    // 6. Place Volatile Load-Bearing Keystone Pillars (destroying triggers FULL ROOM DETONATION!)
    for (const ks of layout.keystones) {
      const p = toWorld(ks.tx, ks.tz);
      const m = this.assets.clone('pillar_keystone');
      m.position.set(p.x, 0, p.z);
      this.group.add(m);
      const rec = {
        mesh: m,
        x: p.x, z: p.z,
        roomId: ks.roomId,
        isArenaKeystone: Boolean(ks.isArenaKeystone),
        hp: ks.isArenaKeystone ? 65 : 55,
        maxHp: ks.isArenaKeystone ? 65 : 55,
        radius: 0.62,
        destroyed: false,
        wobble: 0,
      };
      rec.collider = { x: p.x, z: p.z, hx: 0.48, hz: 0.48, active: true, kind: 'keystone', ref: rec };
      this.colliders.push(rec.collider);
      this.keystones.push(rec);
    }

    // 7. Place Exit Stairs Portal (locked on Floor 10 until Kiln-King Krag + Relic resolved!)
    const exP = toWorld(layout.exitTile.tx, layout.exitTile.tz);
    this.exitMesh = this.assets.clone('exit_stairs');
    this.exitMesh.position.set(exP.x, 0, exP.z);
    this.exitMesh.rotation.y = -Math.PI * 0.5;
    this.group.add(this.exitMesh);
    this.exitPos.set(exP.x, 0, exP.z);
    this.exitLocked = Boolean(layout.isFinalFloor);
    if (this.exitLocked) {
      const sealGeo = new THREE.RingGeometry(0.95, 1.32, 32);
      sealGeo.rotateX(-Math.PI * 0.5);
      const sealMat = new THREE.MeshBasicMaterial({
        color: 0xffb830,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      });
      this.exitSealRing = new THREE.Mesh(sealGeo, sealMat);
      this.exitSealRing.position.set(exP.x, 0.08, exP.z);
      this.group.add(this.exitSealRing);
    } else {
      this.exitSealRing = null;
    }

    // 8. Snug diorama base table sized dynamically to layout dimensions (fades smoothly into twilight fog!)
    const plinthW = W * TILE_SIZE + 2;
    const plinthD = H * TILE_SIZE + 2;
    const plinthGroup = new THREE.Group();
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x16131c, roughness: 0.96, metalness: 0.0 });
    const skirtMat = new THREE.MeshStandardMaterial({ color: 0x241d20, roughness: 0.90, metalness: 0.04 });
    const plinthBase = new THREE.Mesh(new THREE.BoxGeometry(plinthW, 0.52, plinthD), baseMat);
    plinthBase.position.set(0, -0.73, 0);
    plinthBase.receiveShadow = true;
    plinthGroup.add(plinthBase);
    for (const [sx, sz, w, d] of [
      [0, -(plinthD * 0.5 + 0.25), plinthW + 1.0, 0.55],
      [0, plinthD * 0.5 + 0.25, plinthW + 1.0, 0.55],
      [-(plinthW * 0.5 + 0.25), 0, 0.55, plinthD],
      [plinthW * 0.5 + 0.25, 0, 0.55, plinthD],
    ]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.72, d), skirtMat);
      rail.position.set(sx, -0.66, sz);
      rail.receiveShadow = true;
      plinthGroup.add(rail);
    }
    this.plinth = plinthGroup;
    this.group.add(plinthGroup);
  }

  damageCrackedWall(cw, dmg, isBreachBonus = false) {
    if (cw.destroyed) return false;
    cw.hp -= dmg * (isBreachBonus ? 2.2 : 1.0);
    if (cw.hp <= 0) {
      cw.destroyed = true;
      cw.collider.active = false;
      this.group.remove(cw.mesh);
      const pos = new THREE.Vector3(cw.x, 1.0, cw.z);
      this.effects.spawnExplosion(pos, 2.8, 'breach');
      this.effects.spawnDebris('rubble_chunk_a', pos, 6, 7.2);
      this.effects.spawnDebris('rubble_chunk_b', pos, 6, 8.2);
      this.effects.spawnPopup('WALL BREACHED!', new THREE.Vector3(cw.x, 2.4, cw.z), '#e6a6ff');
      this.audio.playExplosion(1.3);
      return true;
    }
    return false;
  }

  unlockExitPortal() {
    if (!this.exitLocked) return;
    this.exitLocked = false;
    if (this.exitSealRing) {
      this.group.remove(this.exitSealRing);
      this.exitSealRing.geometry?.dispose?.();
      this.exitSealRing.material?.dispose?.();
      this.exitSealRing = null;
    }
    this.effects.spawnExplosion(new THREE.Vector3(this.exitPos.x, 1.0, this.exitPos.z), 2.4, 'heal');
    this.effects.spawnPopup('ASCENSION PORTAL UNSEALED!', new THREE.Vector3(this.exitPos.x, 2.5, this.exitPos.z), '#ffe066');
  }

  damageKeystone(ks, dmg, isBreachBonus = false, onRoomDetonate = null, onArenaKeystone = null) {
    if (ks.destroyed) return false;
    ks.hp -= dmg * (isBreachBonus ? 2.0 : 1.0);
    ks.wobble = 0.25;
    if (ks.hp <= 0) {
      ks.destroyed = true;
      ks.collider.active = false;
      this.group.remove(ks.mesh);
      const pos = new THREE.Vector3(ks.x, 1.2, ks.z);
      this.effects.spawnExplosion(pos, 3.3, 'breach');
      this.effects.spawnDebris('rubble_chunk_a', pos, 8, 8.5);
      this.effects.spawnDebris('timber_beam', pos, 3, 6.2);
      this.audio.playExplosion(1.45);
      if (ks.isArenaKeystone) {
        this.effects.addScorch?.(ks.x, ks.z, 2.1);
        this.effects.addTrauma?.(0.55);
        if (onArenaKeystone) onArenaKeystone(ks);
      } else if (onRoomDetonate) {
        this.detonateRoom(ks.roomId, onRoomDetonate);
      }
      return true;
    }
    return false;
  }

  /**
   * Dramatic full Dungeon Room Detonation!
   * Blows out room perimeter walls, torches, remaining keystones, and non-essential rim slabs
   * into tumbling Blender masonry rubble & sculpted clay blast clouds while keeping a safe walkable floor!
   */
  detonateRoom(roomId, onRoomBlastCallback) {
    const room = this.layout.rooms.find((r) => r.id === roomId);
    if (!room || room.destroyed) return false;
    room.destroyed = true;

    // Destroy remaining keystones in this room
    for (const ks of this.keystones) {
      if (ks.roomId === roomId && !ks.destroyed) {
        ks.destroyed = true;
        ks.collider.active = false;
        this.group.remove(ks.mesh);
        this.effects.spawnExplosion(new THREE.Vector3(ks.x, 1.1, ks.z), 3.0, 'breach');
        this.effects.spawnDebris('rubble_chunk_a', new THREE.Vector3(ks.x, 1.0, ks.z), 6, 8.0);
      }
    }

    // Shatter room's destructible outer walls into permanent sculpted broken wall ruins!
    let delay = 0;
    for (const w of this.walls) {
      if (w.roomId === roomId && !w.destroyed) {
        w.destroyed = true;
        if (w.collider) {
          w.collider.active = true;
          w.collider.kind = 'broken_wall';
          if (w.dir === 'n' || w.dir === 's') w.collider.hz = 0.28;
          else if (w.dir === 'w' || w.dir === 'e') w.collider.hx = 0.28;
        }
        const pos = new THREE.Vector3(w.x, 1.1, w.z);
        if (w.solidBatch) w.solidBatch.setVisible(w.solidIdx, false);
        if (w.halfBatch) w.halfBatch.setVisible(w.solidIdx, false);
        if (w.cornerBatch) w.cornerBatch.setVisible(w.cornerIdx, false);
        if (w.mesh) this.group.remove(w.mesh);
        if (w.halfMesh) this.group.remove(w.halfMesh);

        // Spawn permanent low jagged clay ruin stub flush on blasted rim
        const brokenSlug = w.isWallCorner
          ? 'wall_broken_corner'
          : (delay % 2 === 0 ? 'wall_broken_a' : 'wall_broken_b');
        const brokenMesh = this.assets.clone(brokenSlug);
        brokenMesh.position.set(w.x, 0, w.z);
        brokenMesh.rotation.y = w.isWallCorner
          ? ((delay % 4) * Math.PI * 0.5)
          : ((w.rotY || 0) + (Math.floor(delay / 2) % 2 === 1 ? Math.PI : 0));
        this.group.add(brokenMesh);
        this.brokenWalls.push({
          mesh: brokenMesh,
          x: w.x,
          z: w.z,
          outwardX: w.outwardX,
          outwardZ: w.outwardZ,
          isCorner: !!w.isWallCorner,
          currentScaleY: 1.0,
          roomId,
        });

        if (delay % 2 === 0) {
          this.effects.spawnExplosion(pos, 2.5, 'ember');
        } else if (this.effects?.addScorch) {
          this.effects.addScorch(w.x, w.z, 1.15);
        }
        this.effects.spawnDebris('rubble_chunk_a', pos, 3, 7.6);
        this.effects.spawnDebris('rubble_chunk_b', pos, 3, 8.4);
        if (delay % 4 === 0) {
          this.effects.spawnDebris('timber_beam', pos, 1, 6.0);
        }
        delay++;
      }
    }

    // Knock out room torches
    for (const t of this.torches) {
      if (t.roomId === roomId && !t.destroyed) {
        t.destroyed = true;
        this.group.remove(t.mesh);
      }
    }

    // Turn inner floor slabs into fractured glowing cracked diorama tiles!
    for (let tz = room.z0; tz <= room.z1; tz++) {
      for (let tx = room.x0; tx <= room.x1; tx++) {
        const key = `${tx},${tz}`;
        const entry = this.floorMeshes.get(key);
        if (!entry) continue;
        // Keep a guaranteed safe walkable central zone so player never soft-locks!
        const inSafe = room.safeCenter &&
          tx >= room.safeCenter.x0 && tx <= room.safeCenter.x1 &&
          tz >= room.safeCenter.z0 && tz <= room.safeCenter.z1;
        const tilted = !inSafe && (tx === room.x0 || tx === room.x1 || tz === room.z0 || tz === room.z1);
        const yOff = tilted ? -0.06 : (entry.y || 0);
        const rx = tilted ? (Math.random() - 0.5) * 0.14 : 0;
        const rz = tilted ? (Math.random() - 0.5) * 0.14 : 0;
        if (entry.type !== 2) {
          const cracked = this.assets.clone('floor_cracked');
          cracked.position.set(entry.x, yOff, entry.z);
          cracked.rotation.set(rx, entry.rotY || 0, rz);
          if (entry.pool) {
            entry.pool.setVisible(entry.instIdx, false);
            entry.pool = null;
          } else if (entry.mesh) {
            this.group.remove(entry.mesh);
          }
          this.group.add(cracked);
          entry.mesh = cracked;
          entry.y = yOff;
          entry.type = 2;
        } else if (entry.mesh && tilted) {
          entry.mesh.position.y = -0.06;
          entry.mesh.rotation.x = rx;
          entry.mesh.rotation.z = rz;
          entry.y = -0.06;
        } else if (entry.pool && tilted) {
          const cracked = this.assets.clone('floor_cracked');
          cracked.position.set(entry.x, yOff, entry.z);
          cracked.rotation.set(rx, entry.rotY || 0, rz);
          entry.pool.setVisible(entry.instIdx, false);
          entry.pool = null;
          this.group.add(cracked);
          entry.mesh = cracked;
          entry.y = yOff;
        }
      }
    }

    // Massive centerpiece blast over room center
    const cx = (room.x0 + room.x1) * 0.5;
    const cz = (room.z0 + room.z1) * 0.5;
    const center = this.layout.toWorld(cx, cz);
    const spreadX = Math.max(2.0, (room.x1 - room.x0 + 1) * 0.45);
    const spreadZ = Math.max(1.4, (room.z1 - room.z0 + 1) * 0.35);
    this.effects.spawnExplosion(new THREE.Vector3(center.x, 0.8, center.z), 5.6, 'breach');
    this.effects.spawnExplosion(new THREE.Vector3(center.x - spreadX, 0.6, center.z + spreadZ), 4.0, 'ember');
    this.effects.spawnExplosion(new THREE.Vector3(center.x + spreadX, 0.6, center.z - spreadZ), 4.0, 'ember');
    this.effects.spawnPopup('ROOM DEMOLISHED!', new THREE.Vector3(center.x, 3.2, center.z), '#ffe088');
    this.effects.hitstopTimer = 0.08;
    this.audio.playRoomCollapse();

    if (onRoomBlastCallback) onRoomBlastCallback(room, center);
    return true;
  }

  /**
   * Resolve circle vs walkable floor bounds & solid wall/pillar colliders so entities stay grounded safely.
   */
  resolveCircleCollision(x, z, radius) {
    let rx = x;
    let rz = z;
    // Wall & pillar AABB push-out
    for (const c of this.colliders) {
      if (!c.active) continue;
      const closestX = Math.max(c.x - c.hx, Math.min(rx, c.x + c.hx));
      const closestZ = Math.max(c.z - c.hz, Math.min(rz, c.z + c.hz));
      const dx = rx - closestX;
      const dz = rz - closestZ;
      const d2 = dx * dx + dz * dz;
      if (d2 < radius * radius) {
        const d = Math.sqrt(d2);
        if (d > 1e-4) {
          const push = radius - d;
          rx += (dx / d) * push;
          rz += (dz / d) * push;
        } else {
          // Inside box: push along shallowest axis
          const penX = c.hx + radius - Math.abs(rx - c.x);
          const penZ = c.hz + radius - Math.abs(rz - c.z);
          if (penX < penZ) rx += rx >= c.x ? penX : -penX;
          else rz += rz >= c.z ? penZ : -penZ;
        }
      }
    }

    // Also clamp to void edges (cannot fall off blown-out diorama cliffs!)
    const W = this.layout.W;
    const H = this.layout.H;
    const tx = Math.floor(rx / TILE_SIZE + W / 2);
    const tz = Math.floor(rz / TILE_SIZE + H / 2);
    if (tz < 0 || tz >= H || tx < 0 || tx >= W || this.layout.tiles[tz][tx] === 0) {
      // Find nearest valid tile center and clamp
      let bestX = rx;
      let bestZ = rz;
      let bestD2 = Infinity;
      for (let oz = -1; oz <= 1; oz++) {
        for (let ox = -1; ox <= 1; ox++) {
          const nx = tx + ox;
          const nz = tz + oz;
          if (nz >= 0 && nz < H && nx >= 0 && nx < W && this.layout.tiles[nz][nx] > 0) {
            const c = this.layout.toWorld(nx, nz);
            const px = Math.max(c.x - TILE_SIZE * 0.42, Math.min(rx, c.x + TILE_SIZE * 0.42));
            const pz = Math.max(c.z - TILE_SIZE * 0.42, Math.min(rz, c.z + TILE_SIZE * 0.42));
            const d2 = (px - rx) ** 2 + (pz - rz) ** 2;
            if (d2 < bestD2) {
              bestD2 = d2;
              bestX = px;
              bestZ = pz;
            }
          }
        }
      }
      if (bestD2 < Infinity) {
        rx = bestX;
        rz = bestZ;
      }
    }
    return { x: rx, z: rz };
  }

  /**
   * Swept projectile hit test against tall solid dungeon colliders ONLY
   * ('wall', 'cracked_wall', 'pillar', 'keystone') plus void tile cliffs.
   * Explicitly ignores low cover blockers (chests, sarcophagi, braziers, alchemy tables).
   * Returns { hit: true, x, z, nx, nz, kind, ref } or { hit: false }.
   */
  testProjectileWallHit(prevX, prevZ, nextX, nextZ, radius = 0.16) {
    const dx = nextX - prevX;
    const dz = nextZ - prevZ;
    const segMinX = prevX < nextX ? prevX : nextX;
    const segMaxX = prevX > nextX ? prevX : nextX;
    const segMinZ = prevZ < nextZ ? prevZ : nextZ;
    const segMaxZ = prevZ > nextZ ? prevZ : nextZ;
    let bestT = Infinity;
    let best = null;

    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      if (!c.active) continue;
      if (c.kind !== 'wall' && c.kind !== 'cracked_wall' && c.kind !== 'pillar' && c.kind !== 'keystone') continue;

      const ex = c.hx + radius;
      const ez = c.hz + radius;
      const minX = c.x - ex;
      const maxX = c.x + ex;
      const minZ = c.z - ez;
      const maxZ = c.z + ez;
      if (maxX < segMinX || minX > segMaxX || maxZ < segMinZ || minZ > segMaxZ) continue;

      let txMin;
      let txMax;
      if (Math.abs(dx) < 1e-8) {
        if (prevX < minX || prevX > maxX) continue;
        txMin = -Infinity;
        txMax = Infinity;
      } else {
        const t1 = (minX - prevX) / dx;
        const t2 = (maxX - prevX) / dx;
        txMin = Math.min(t1, t2);
        txMax = Math.max(t1, t2);
      }

      let tzMin;
      let tzMax;
      if (Math.abs(dz) < 1e-8) {
        if (prevZ < minZ || prevZ > maxZ) continue;
        tzMin = -Infinity;
        tzMax = Infinity;
      } else {
        const t1 = (minZ - prevZ) / dz;
        const t2 = (maxZ - prevZ) / dz;
        tzMin = Math.min(t1, t2);
        tzMax = Math.max(t1, t2);
      }

      const tEnter = Math.max(txMin, tzMin);
      const tExit = Math.min(txMax, tzMax);
      if (tEnter > tExit || tExit < 0 || tEnter > 1) continue;

      let hitT;
      let hx;
      let hz;
      let nx;
      let nz;
      if (tEnter >= 0) {
        hitT = tEnter;
        hx = prevX + dx * hitT;
        hz = prevZ + dz * hitT;
        if (txMin >= tzMin) {
          nx = dx > 0 ? -1 : 1;
          nz = 0;
        } else {
          nx = 0;
          nz = dz > 0 ? -1 : 1;
        }
      } else {
        // Already overlapping expanded box: bounce only if traveling deeper into the face
        const penX = ex - Math.abs(prevX - c.x);
        const penZ = ez - Math.abs(prevZ - c.z);
        if (penX < penZ) {
          nx = prevX >= c.x ? 1 : -1;
          nz = 0;
          hx = c.x + nx * ex;
          hz = prevZ;
        } else {
          nx = 0;
          nz = prevZ >= c.z ? 1 : -1;
          hx = prevX;
          hz = c.z + nz * ez;
        }
        if (dx * nx + dz * nz >= 0) continue;
        hitT = 0;
      }

      if (hitT < bestT) {
        bestT = hitT;
        best = { hit: true, x: hx, z: hz, nx, nz, kind: c.kind, ref: c.ref || null };
      }
    }

    if (best) return best;

    // Also bounce off open void tile cliffs (e.g. blown-out diorama edges)
    if (this.layout) {
      const { W, H, tiles } = this.layout;
      const ptx = Math.floor(prevX / TILE_SIZE + W / 2);
      const ptz = Math.floor(prevZ / TILE_SIZE + H / 2);
      const ntx = Math.floor(nextX / TILE_SIZE + W / 2);
      const ntz = Math.floor(nextZ / TILE_SIZE + H / 2);
      const prevWalkable = ptz >= 0 && ptz < H && ptx >= 0 && ptx < W && tiles[ptz][ptx] > 0;
      const nextWalkable = ntz >= 0 && ntz < H && ntx >= 0 && ntx < W && tiles[ntz][ntx] > 0;
      if (prevWalkable && !nextWalkable) {
        let nx = ptx - ntx;
        let nz = ptz - ntz;
        const len = Math.hypot(nx, nz) || 1;
        nx /= len;
        nz /= len;
        return { hit: true, x: prevX, z: prevZ, nx, nz, kind: 'wall', ref: null };
      }
    }

    return { hit: false };
  }

  update(dt, time, cameraPos = null, focusPos = null, frustum = null) {
    const sph = this._cullSphere;
    const inView = (x, y, z, r) => {
      if (!frustum) return true;
      sph.center.set(x, y, z);
      sph.radius = r;
      return frustum.intersectsSphere(sph);
    };

    // Frustum-cull static floor slabs, void caps, archways, pillars, cracked walls, and keystones
    if (frustum) {
      for (let i = 0; i < this._cullFloors.length; i++) {
        const f = this._cullFloors[i];
        const vis = inView(f.x, 0, f.z, 2.8);
        if (f.pool) f.pool.setVisible(f.instIdx, vis);
        else if (f.mesh) f.mesh.visible = vis;
      }
      if (this._cullVoidCaps) {
        const { batch, items } = this._cullVoidCaps;
        for (let i = 0; i < items.length; i++) {
          const it = items[i];
          batch.setVisible(i, inView(it.x, 0, it.z, 2.6));
        }
      }
      if (this._cullArches) {
        const { batch, items } = this._cullArches;
        for (let i = 0; i < items.length; i++) {
          const it = items[i];
          batch.setVisible(i, inView(it.x, 1.2, it.z, 4.0));
        }
      }
      if (this._cullPillars) {
        const { batch, items } = this._cullPillars;
        for (let i = 0; i < items.length; i++) {
          const it = items[i];
          batch.setVisible(i, inView(it.x, 1.2, it.z, 3.8));
        }
      }
      for (let i = 0; i < this.crackedWalls.length; i++) {
        const cw = this.crackedWalls[i];
        if (!cw.destroyed && cw.mesh) cw.mesh.visible = inView(cw.x, 1.0, cw.z, 4.0);
      }
    }

    // 12-fps stop-motion flame flicker on clay torches
    const stepT = quantizeTime(time);
    for (let i = 0; i < this.torches.length; i++) {
      const tr = this.torches[i];
      if (tr.destroyed || !tr.flame) continue;
      if (tr.mesh && !tr.mesh.visible) continue;
      const sx = 0.90 + Math.sin(stepT * 13 + i * 1.7) * 0.14;
      const sy = 0.88 + Math.cos(stepT * 17 + i * 2.3) * 0.22;
      tr.flame.scale.set(sx, sy, sx);
      tr.flame.rotation.z = Math.sin(stepT * 9 + i) * 0.12;
    }

    if (this.exitSealRing) {
      this.exitSealRing.rotation.z = stepT * 1.4;
      const pulse = 1.0 + Math.sin(stepT * 6.0) * 0.08;
      this.exitSealRing.scale.set(pulse, pulse, 1);
    }

    // Wobble damaged keystones
    for (const ks of this.keystones) {
      if (ks.destroyed) continue;
      if (frustum && ks.mesh) ks.mesh.visible = inView(ks.x, 1.1, ks.z, 3.8);
      if (ks.wobble > 0) {
        ks.wobble = Math.max(0, ks.wobble - dt);
        ks.mesh.rotation.z = Math.sin(time * 42) * ks.wobble * 0.28;
      } else {
        ks.mesh.rotation.z = 0;
      }
    }

    // Dynamic camera-aware full walls vs half walls (cutaway foreground & line-of-sight occlusion!)
    if (cameraPos && focusPos) {
      const dxCam = cameraPos.x - focusPos.x;
      const dzCam = cameraPos.z - focusPos.z;
      const camDist = Math.hypot(dxCam, dzCam);
      if (camDist > 1e-4) {
        const camDirX = dxCam / camDist;
        const camDirZ = dzCam / camDist;
        const perpX = -camDirZ;
        const perpZ = camDirX;
        const damp = 1 - Math.exp(-10 * Math.max(0, dt));
        let halfCount = 0;
        let fullCount = 0;

        for (let i = 0; i < this.walls.length; i++) {
          const w = this.walls[i];
          if (w.destroyed || (!w.isWallSolid && !w.isWallCorner)) continue;

          let targetY = 1.0;
          // 1. Foreground cutaway: walls facing toward the camera lower gracefully
          const facingDot = w.outwardX * camDirX + w.outwardZ * camDirZ;
          if (facingDot > 0.22) {
            targetY = 0.44;
          }
          // 2. Line-of-sight occlusion: walls horizontally between focusPos and cameraPos lower further
          const relX = w.x - focusPos.x;
          const relZ = w.z - focusPos.z;
          const tProj = relX * camDirX + relZ * camDirZ;
          const latDist = Math.abs(relX * perpX + relZ * perpZ);
          if (tProj > 0.25 && tProj < camDist - 0.8 && latDist < 2.15) {
            targetY = Math.min(targetY, 0.44);
          }

          const isHalf = targetY < 0.7;
          if (isHalf) halfCount++;
          else fullCount++;
          const wallInView = inView(w.x, 1.0, w.z, 4.0);

          if (w.isWallSolid && w.solidBatch && w.halfBatch) {
            if (isHalf !== w.isHalf) {
              w.isHalf = isHalf;
            }
            w.solidBatch.setVisible(w.solidIdx, wallInView && !isHalf);
            w.halfBatch.setVisible(w.solidIdx, wallInView && isHalf);
            w.currentScaleY = isHalf ? 0.42 : 1.0;
          } else if (w.isWallSolid && w.halfMesh) {
            // Legacy mesh fallback
            w.mesh.visible = wallInView && !isHalf;
            w.mesh.scale.y = 1.0;
            w.halfMesh.visible = wallInView && isHalf;
            w.halfMesh.scale.y = 1.0;
            w.currentScaleY = isHalf ? 0.42 : 1.0;
          } else if (w.cornerBatch) {
            w.cornerBatch.setVisible(w.cornerIdx, wallInView);
            const nextScaleY = w.currentScaleY + (targetY - w.currentScaleY) * damp;
            if (Math.abs(nextScaleY - w.currentScaleY) > 0.002) {
              w.currentScaleY = nextScaleY;
              w.cornerBatch.setScaleY(w.cornerIdx, nextScaleY);
            }
          } else if (w.mesh) {
            w.mesh.visible = wallInView;
            w.currentScaleY += (targetY - w.currentScaleY) * damp;
            w.mesh.scale.y = w.currentScaleY;
          }

          // Hide mounted torch meshes on cutaway walls or off-screen walls (NEVER toggle PointLight visibility!)
          if (w.torches && w.torches.length > 0) {
            const showTorch = wallInView && w.currentScaleY > 0.65;
            for (let j = 0; j < w.torches.length; j++) {
              const t = w.torches[j];
              t.mesh.visible = !t.destroyed && showTorch;
            }
          }
        }

        this.halfWallsCount = halfCount;
        this.fullWallsCount = fullCount;

        // Gently dip foreground/occluding broken wall ruins so blown-out room interiors stay readable
        for (let i = 0; i < this.brokenWalls.length; i++) {
          const bw = this.brokenWalls[i];
          let targetY = 1.0;
          const facingDot = bw.outwardX * camDirX + bw.outwardZ * camDirZ;
          if (facingDot > 0.22) {
            targetY = 0.70;
          }
          const relX = bw.x - focusPos.x;
          const relZ = bw.z - focusPos.z;
          const tProj = relX * camDirX + relZ * camDirZ;
          const latDist = Math.abs(relX * perpX + relZ * perpZ);
          if (tProj > 0.25 && tProj < camDist - 0.8 && latDist < 2.15) {
            targetY = Math.min(targetY, 0.70);
          }
          bw.currentScaleY += (targetY - bw.currentScaleY) * damp;
          bw.mesh.scale.y = bw.currentScaleY;
          if (frustum) bw.mesh.visible = inView(bw.x, 0.7, bw.z, 3.6);
        }
      }
    }
  }

  clear() {
    if (this._instancedBatches) {
      for (let i = 0; i < this._instancedBatches.length; i++) {
        this._instancedBatches[i].dispose();
      }
      this._instancedBatches.length = 0;
    }
    if (this.plinth) {
      const disposedMats = new Set();
      this.plinth.traverse((c) => {
        if (c.isMesh) {
          c.geometry?.dispose?.();
          if (c.material && !disposedMats.has(c.material)) {
            disposedMats.add(c.material);
            c.material.dispose?.();
          }
        }
      });
      this.plinth = null;
    }
    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
    this.floorMeshes.clear();
    this.walls = [];
    this.brokenWalls = [];
    this.crackedWalls = [];
    this.keystones = [];
    this.torches = [];
    this.colliders = [];
    this.exitMesh = null;
    this.exitLocked = false;
    if (this.exitSealRing) {
      this.exitSealRing.geometry?.dispose?.();
      this.exitSealRing.material?.dispose?.();
      this.exitSealRing = null;
    }
    this.halfWallsCount = 0;
    this.fullWallsCount = 0;
    this.voidCapsCount = 0;
    this._instancedBatches = [];
    this._cullVoidCaps = null;
    this._cullArches = null;
    this._cullPillars = null;
    this._cullFloors = [];
  }
}
