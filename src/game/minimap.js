/**
 * Fog-of-war clay dungeon minimap rendered onto a lightweight 2D canvas.
 * Shows visited floor/corridors, destroyed rooms, Alchemy Stations, discovered
 * Exit Portal, live Boss marker, Thief steal ping, and player direction arrow.
 */
export class MinimapOverlay {
  constructor(canvasEl, wrapEl = null) {
    this.canvas = canvasEl;
    this.wrapEl = wrapEl || canvasEl?.parentElement || null;
    this.ctx = canvasEl ? canvasEl.getContext('2d') : null;
    this.visible = true;

    this.visited = new Set();
    this.portalDiscovered = false;
    this.thiefPingTimer = 0;
    this.thiefPingPos = null;
    this._lastThiefStolen = 0;
    this._lastLayout = null;
    this._pulseTime = 0;
    this._renderAccum = 1;
    this._lastVisitedCount = -1;

    this._originX = 0;
    this._originZ = 0;
    this._tileSize = 2.0;
  }

  setVisible(flag) {
    this.visible = Boolean(flag);
    if (this.wrapEl) {
      this.wrapEl.classList.toggle('hidden-map', !this.visible);
    }
  }

  toggle() {
    this.setVisible(!this.visible);
    return this.visible;
  }

  getVisitedCount() {
    return this.visited.size;
  }

  isPortalDiscovered() {
    return this.portalDiscovered;
  }

  reset(layout) {
    this.visited.clear();
    this.portalDiscovered = false;
    this.thiefPingTimer = 0;
    this.thiefPingPos = null;
    this._lastThiefStolen = 0;
    this._renderAccum = 1;
    this._lastVisitedCount = -1;
    this._lastLayout = layout || null;
    if (layout && typeof layout.toWorld === 'function') {
      const p0 = layout.toWorld(0, 0);
      const p1 = layout.toWorld(1, 0);
      this._originX = p0.x;
      this._originZ = p0.z;
      this._tileSize = Math.max(0.5, Math.abs(p1.x - p0.x));
    }
  }

  _worldToTile(x, z) {
    return {
      tx: Math.round((x - this._originX) / this._tileSize),
      tz: Math.round((z - this._originZ) / this._tileSize),
    };
  }

  update(dt, layout, entities, dungeon, controls) {
    if (!layout) return;
    if (layout !== this._lastLayout) {
      this.reset(layout);
    }

    const step = Number.isFinite(dt) ? Math.max(0, dt) : 0;
    this._pulseTime += step;
    if (this.thiefPingTimer > 0) {
      this.thiefPingTimer = Math.max(0, this.thiefPingTimer - step);
    }

    const p = entities?.player;
    const { W, H, tiles } = layout;

    if (p) {
      const pt = this._worldToTile(p.x, p.z);
      const revealR = 5;
      for (let dz = -revealR; dz <= revealR; dz++) {
        for (let dx = -revealR; dx <= revealR; dx++) {
          if (dx * dx + dz * dz > revealR * revealR + 2) continue;
          const tx = pt.tx + dx;
          const tz = pt.tz + dz;
          if (tx < 0 || tz < 0 || tx >= W || tz >= H) continue;
          if (tiles[tz][tx] > 0) {
            this.visited.add(tz * W + tx);
          }
        }
      }

      if (dungeon?.exitPos && !this.portalDiscovered) {
        const et = this._worldToTile(dungeon.exitPos.x, dungeon.exitPos.z);
        if (
          this.visited.has(et.tz * W + et.tx) ||
          Math.hypot(p.x - dungeon.exitPos.x, p.z - dungeon.exitPos.z) < 10.5
        ) {
          this.portalDiscovered = true;
        }
      }
    }

    const th = entities?.thief;
    const stolenCount = th?.stolenLoot ? th.stolenLoot.length : 0;
    if (th && !th.dead && stolenCount > this._lastThiefStolen) {
      if (this._lastThiefStolen > 0) {
        this.thiefPingTimer = 2.6;
        this.thiefPingPos = { x: th.x, z: th.z };
      }
      this._lastThiefStolen = stolenCount;
    }

    if (!this.visible || !this.ctx || !this.canvas) return;
    if (document.body.classList.contains('clean-capture')) return;

    // Throttle 2D minimap redraws to ~12 Hz (matches stop-motion aesthetic) unless newly revealed
    this._renderAccum += step;
    const newlyRevealed = this.visited.size !== this._lastVisitedCount;
    if (!newlyRevealed && this._renderAccum < 0.083) return;
    this._renderAccum = 0;
    this._lastVisitedCount = this.visited.size;

    this._render(layout, entities, dungeon, controls);
  }

  _render(layout, entities, dungeon, controls) {
    const ctx = this.ctx;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    const { W, H, tiles, rooms } = layout;

    ctx.clearRect(0, 0, cw, ch);

    // Warm obsidian-clay fog backing
    ctx.fillStyle = 'rgba(18, 14, 24, 0.92)';
    ctx.fillRect(0, 0, cw, ch);

    const pad = 6;
    const scale = Math.min((cw - pad * 2) / W, (ch - pad * 2) / H);
    const ox = (cw - W * scale) * 0.5;
    const oz = (ch - H * scale) * 0.5;

    const toPx = (tx, tz) => ({
      x: ox + (tx + 0.5) * scale,
      y: oz + (tz + 0.5) * scale,
    });

    // Subtle unvisited border grid silhouette
    ctx.fillStyle = 'rgba(42, 34, 48, 0.35)';
    for (let tz = 0; tz < H; tz++) {
      for (let tx = 0; tx < W; tx++) {
        if (tiles[tz][tx] > 0 && !this.visited.has(tz * W + tx)) {
          ctx.fillRect(ox + tx * scale, oz + tz * scale, Math.max(1, scale - 0.3), Math.max(1, scale - 0.3));
        }
      }
    }

    // Visited tiles
    for (const key of this.visited) {
      const tz = Math.floor(key / W);
      const tx = key % W;
      const t = tiles[tz]?.[tx] || 0;
      if (t === 3) ctx.fillStyle = '#6f4c92'; // Secret vault
      else if (t === 2) ctx.fillStyle = '#7d4d3e'; // Volatile cracked floor
      else ctx.fillStyle = '#5c5064'; // Standard clay floor
      ctx.fillRect(ox + tx * scale, oz + tz * scale, scale + 0.25, scale + 0.25);
    }

    // Destroyed rooms amber outline
    if (Array.isArray(rooms)) {
      ctx.lineWidth = 1.4;
      for (const r of rooms) {
        if (!r.destroyed) continue;
        ctx.strokeStyle = 'rgba(255, 174, 56, 0.92)';
        ctx.strokeRect(
          ox + r.x0 * scale,
          oz + r.z0 * scale,
          (r.x1 - r.x0 + 1) * scale,
          (r.z1 - r.z0 + 1) * scale,
        );
      }
    }

    // Alchemy Stations (teal markers when visited)
    if (Array.isArray(entities?.tables)) {
      ctx.fillStyle = '#40e8d0';
      for (const tb of entities.tables) {
        const tt = this._worldToTile(tb.x, tb.z);
        if (!this.visited.has(tt.tz * W + tt.tx)) continue;
        const pos = toPx(tt.tx, tt.tz);
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, Math.max(2.1, scale * 0.46), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Special Room marker (glowing golden star once center or within 2 tiles visited)
    const sr = layout.specialRoom;
    if (sr && Number.isFinite(sr.centerTx) && Number.isFinite(sr.centerTz)) {
      let srSeen = false;
      for (let dz = -2; dz <= 2 && !srSeen; dz++) {
        for (let dx = -2; dx <= 2; dx++) {
          const ntx = sr.centerTx + dx;
          const ntz = sr.centerTz + dz;
          if (ntx < 0 || ntz < 0 || ntx >= W || ntz >= H) continue;
          if (dx * dx + dz * dz <= 4 && this.visited.has(ntz * W + ntx)) {
            srSeen = true;
            break;
          }
        }
      }
      if (srSeen) {
        const pos = toPx(sr.centerTx, sr.centerTz);
        const outerR = Math.max(4.4, scale * 1.05) + Math.sin(this._pulseTime * 3.8) * 0.55;
        const innerR = outerR * 0.46;
        ctx.save();
        ctx.fillStyle = '#ffd64a';
        ctx.strokeStyle = '#3d2204';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const ang = -Math.PI * 0.5 + (i * Math.PI) / 5;
          const r = i % 2 === 0 ? outerR : innerR;
          const px = pos.x + Math.cos(ang) * r;
          const py = pos.y + Math.sin(ang) * r;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // Discovered Exit Portal (glowing cyan diamond)
    if (this.portalDiscovered && dungeon?.exitPos) {
      const et = this._worldToTile(dungeon.exitPos.x, dungeon.exitPos.z);
      const pos = toPx(et.tx, et.tz);
      const r = Math.max(3.6, scale * 0.88) + Math.sin(this._pulseTime * 4) * 0.6;
      ctx.fillStyle = '#4ee8ff';
      ctx.beginPath();
      ctx.moveTo(pos.x, pos.y - r);
      ctx.lineTo(pos.x + r, pos.y);
      ctx.lineTo(pos.x, pos.y + r);
      ctx.lineTo(pos.x - r, pos.y);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#e0fdff';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Live Boss Marker (pulsing crimson diamond)
    const boss = entities?.boss;
    if (boss && !boss.dead) {
      const bt = this._worldToTile(boss.x, boss.z);
      const pos = toPx(bt.tx, bt.tz);
      const r = Math.max(4.0, scale * 0.95) + Math.sin(this._pulseTime * 6.5) * 0.8;
      ctx.fillStyle = '#ff3660';
      ctx.beginPath();
      ctx.moveTo(pos.x, pos.y - r);
      ctx.lineTo(pos.x + r, pos.y);
      ctx.lineTo(pos.x, pos.y + r);
      ctx.lineTo(pos.x - r, pos.y);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#ffd2dc';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Thief steal ping (expanding gold pulse)
    if (this.thiefPingTimer > 0 && this.thiefPingPos) {
      const tt = this._worldToTile(this.thiefPingPos.x, this.thiefPingPos.z);
      const pos = toPx(tt.tx, tt.tz);
      const frac = 1 - this.thiefPingTimer / 2.6;
      const ringR = 2.5 + (frac % 0.5) * 18;
      ctx.strokeStyle = `rgba(255, 212, 72, ${(1 - frac * 0.85).toFixed(2)})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, ringR, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Player directional arrow
    const p = entities?.player;
    if (p) {
      const pt = this._worldToTile(p.x, p.z);
      const pos = toPx(pt.tx, pt.tz);
      const facing = Number.isFinite(p.facing) ? p.facing : (controls?.cameraYaw || 0);
      ctx.save();
      ctx.translate(pos.x, pos.y);
      // Convert world facing (+X right, +Z down) to canvas angle
      ctx.rotate(Math.atan2(Math.cos(facing), Math.sin(facing)) - Math.PI * 0.5);
      const s = Math.max(3.4, scale * 0.9);
      ctx.fillStyle = '#ffe59c';
      ctx.strokeStyle = '#241509';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, -s * 1.15);
      ctx.lineTo(s * 0.78, s * 0.85);
      ctx.lineTo(0, s * 0.4);
      ctx.lineTo(-s * 0.78, s * 0.85);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }
}
