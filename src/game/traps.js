import * as THREE from 'three';
import { quantizeTime } from './animTiming.js';

function findNode(root, targetName) {
  if (!root) return null;
  const direct = root.getObjectByName(targetName);
  if (direct) return direct;
  const lower = targetName.toLowerCase();
  let found = null;
  root.traverse((obj) => {
    if (!found && obj.name && obj.name.toLowerCase().includes(lower)) {
      found = obj;
    }
  });
  return found;
}

/**
 * Manages all 4 dungeon trap archetypes & elemental/explosive counterplay:
 *  - Spikes (`trap_spikes`): pressure-triggered with click telegraph + spring snap (Breach jams 10s)
 *  - Flame (`trap_flame`): timed kiln vent that erupts fire puffs & ignites kegs/gas (Gas snuffs 8s)
 *  - Goo (`trap_goo`): bubbling tar basin slowing movement to 0.45x (Ember crusts 8s)
 *  - Pentagram (`trap_pentagram`): arcane rune circle rooting entities for 5.0s (Cluster 8s / Breach 10s disrupts)
 *  - Ward Kit (`disarmInRadius`): permanently disarms traps!
 *
 * ZERO PointLights are created or removed here so WebGL shader programs never recompile.
 */
export class TrapManager {
  constructor(scene, assets, effects, audio) {
    this.scene = scene;
    this.assets = assets;
    this.effects = effects;
    this.audio = audio;

    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.traps = [];
    this._popupVec = new THREE.Vector3();

    // Shared warning ring geometry & materials (reused across all traps)
    this._ringGeo = new THREE.RingGeometry(0.68, 0.88, 28);
    this._ringGeo.rotateX(-Math.PI * 0.5);
    this._spikeWarnMat = new THREE.MeshBasicMaterial({
      color: 0xff3b2f,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    this._flameWarnMat = new THREE.MeshBasicMaterial({
      color: 0xff8a1f,
      transparent: true,
      opacity: 0.76,
      depthWrite: false,
    });
    this._pentagramWarnMat = new THREE.MeshBasicMaterial({
      color: 0xff2e7a,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    });
    this._crustedGooMat = new THREE.MeshStandardMaterial({
      color: 0x6b5b4f,
      roughness: 0.96,
      metalness: 0.0,
    });
    this._disarmedMat = new THREE.MeshStandardMaterial({
      color: 0x4b474d,
      roughness: 0.92,
      metalness: 0.1,
    });
  }

  spawn(trapsLayout, toWorld) {
    this.clear();
    if (!Array.isArray(trapsLayout) || trapsLayout.length === 0) return;

    for (const def of trapsLayout) {
      const p = toWorld(def.tx, def.tz);
      const type = def.type || 'spikes';
      const slug = type === 'flame'
        ? 'trap_flame'
        : (type === 'goo'
          ? 'trap_goo'
          : (type === 'pentagram' ? 'trap_pentagram' : 'trap_spikes'));

      const mesh = this.assets.clone(slug);
      mesh.position.set(p.x, 0, p.z);
      this.group.add(mesh);

      const rec = {
        type,
        mesh,
        x: p.x,
        z: p.z,
        phase: typeof def.phase === 'number' ? def.phase : Math.random() * 4.0,
        state: type === 'flame' ? 'idle' : (type === 'goo' ? 'active' : 'armed'),
        timer: 0,
        radius: type === 'goo' ? 1.05 : (type === 'pentagram' ? 1.08 : 0.94),
        disabledTimer: 0,
        disarmed: false,
        puffTimer: 0,
        squelchTimer: 0,
        igniteTimer: 0,
        hitIds: new Set(),
        // Sub-node handles
        spikesNode: null,
        spikesBaseY: 0,
        emberNode: null,
        emberGlow: null,
        sludgeNode: null,
        bubblesNode: null,
        bubblesBaseY: 0,
        starNode: null,
        pylonsNode: null,
        starBaseY: 0,
        pylonsBaseY: 0,
        starGlow: null,
        origSludgeMats: [],
        origBubbleMats: [],
        origStarMats: [],
        warnRing: null,
      };

      if (type === 'spikes') {
        rec.spikesNode = findNode(mesh, 'Spikes');
        if (rec.spikesNode) {
          rec.spikesBaseY = rec.spikesNode.position.y;
          rec.spikesNode.position.y = rec.spikesBaseY - 0.34;
        }
        const ring = new THREE.Mesh(this._ringGeo, this._spikeWarnMat);
        ring.position.set(0, 0.035, 0);
        ring.visible = false;
        mesh.add(ring);
        rec.warnRing = ring;
      } else if (type === 'flame') {
        rec.emberNode = findNode(mesh, 'EmberCore');
        const glow = this.effects.createGlowPool(0xff6a14, 0.85, 0.0);
        glow.position.set(0, 0.04, 0);
        mesh.add(glow);
        rec.emberGlow = glow;

        const ring = new THREE.Mesh(this._ringGeo, this._flameWarnMat);
        ring.position.set(0, 0.035, 0);
        ring.visible = false;
        mesh.add(ring);
        rec.warnRing = ring;

        // Stagger flame vent start time across the full cycle (2.6 + 0.75 + 1.1 = 4.45s)
        const cycleLen = 4.45;
        const offset = ((rec.phase % cycleLen) + cycleLen) % cycleLen;
        if (offset < 2.6) {
          rec.state = 'idle';
          rec.timer = 2.6 - offset;
        } else if (offset < 3.35) {
          rec.state = 'telegraph';
          rec.timer = 3.35 - offset;
        } else {
          rec.state = 'active';
          rec.timer = cycleLen - offset;
        }
      } else if (type === 'goo') {
        rec.sludgeNode = findNode(mesh, 'Sludge');
        rec.bubblesNode = findNode(mesh, 'Bubbles');
        if (rec.bubblesNode) {
          rec.bubblesBaseY = rec.bubblesNode.position.y;
        }
        if (rec.sludgeNode) {
          rec.sludgeNode.traverse((ch) => {
            if (ch.isMesh) rec.origSludgeMats.push([ch, ch.material]);
          });
        }
        if (rec.bubblesNode) {
          rec.bubblesNode.traverse((ch) => {
            if (ch.isMesh) rec.origBubbleMats.push([ch, ch.material]);
          });
        }
      } else if (type === 'pentagram') {
        rec.starNode = findNode(mesh, 'PentagramStar');
        rec.pylonsNode = findNode(mesh, 'FlarePylons');
        if (rec.starNode) {
          rec.starBaseY = rec.starNode.position.y;
          rec.starNode.traverse((ch) => {
            if (ch.isMesh) rec.origStarMats.push([ch, ch.material]);
          });
        }
        if (rec.pylonsNode) {
          rec.pylonsBaseY = rec.pylonsNode.position.y;
        }
        const glow = this.effects.createGlowPool(0xd82eff, 1.08, 0.24);
        glow.position.set(0, 0.04, 0);
        mesh.add(glow);
        rec.starGlow = glow;

        const ring = new THREE.Mesh(this._ringGeo, this._pentagramWarnMat);
        ring.position.set(0, 0.045, 0);
        ring.scale.setScalar(1.18);
        ring.visible = false;
        mesh.add(ring);
        rec.warnRing = ring;
      }

      this.traps.push(rec);
    }
  }

  getSpeedMultiplier(x, z) {
    for (const t of this.traps) {
      if (t.type !== 'goo' || t.disarmed || t.disabledTimer > 0) continue;
      const dx = x - t.x;
      const dz = z - t.z;
      if (dx * dx + dz * dz <= t.radius * t.radius) {
        return 0.45;
      }
    }
    return 1.0;
  }

  getNearestArmedTrap(x, z, maxDist = 2.0) {
    let best = null;
    let bestD = maxDist;
    for (const t of this.traps) {
      if (t.disarmed) continue;
      const d = Math.hypot(x - t.x, z - t.z);
      if (d < bestD) {
        bestD = d;
        best = t;
      }
    }
    return best;
  }

  getNearestActiveTrap(x, z) {
    let best = null;
    let bestD = Infinity;
    for (const t of this.traps) {
      if (t.disarmed || t.disabledTimer > 0) continue;
      const d = Math.hypot(x - t.x, z - t.z);
      if (d < bestD) {
        bestD = d;
        best = t;
      }
    }
    if (!best) return null;
    return { dist: bestD, type: best.type, state: best.state, trap: best };
  }

  disarmInRadius(x, z, radius = 3.2) {
    let count = 0;
    const r2 = radius * radius;
    for (const t of this.traps) {
      if (t.disarmed) continue;
      const dx = t.x - x;
      const dz = t.z - z;
      if (dx * dx + dz * dz <= r2) {
        this._disarmTrap(t);
        count++;
      }
    }
    if (count > 0) {
      this.audio?.playTrapDisarm?.();
    }
    return count;
  }

  _disarmTrap(t) {
    t.disarmed = true;
    t.state = 'disarmed';
    t.disabledTimer = 0;
    if (t.warnRing) t.warnRing.visible = false;
    if (t.emberGlow) t.emberGlow.material.opacity = 0.0;
    if (t.starGlow) t.starGlow.material.opacity = 0.0;
    if (t.spikesNode) t.spikesNode.position.y = t.spikesBaseY - 0.34;
    if (t.bubblesNode) t.bubblesNode.visible = false;
    if (t.pylonsNode) t.pylonsNode.position.y = t.pylonsBaseY - 0.08;
    if (t.starNode) {
      for (const [ch] of t.origStarMats) ch.material = this._disarmedMat;
    }
    if (t.sludgeNode) {
      for (const [ch] of t.origSludgeMats) ch.material = this._disarmedMat;
    }
    this._popupVec.set(t.x, 1.15, t.z);
    this.effects.spawnPopup('TRAP DISARMED!', this._popupVec, '#8cf5ff');
  }

  snuffFlameAt(x, z, radius = 3.0) {
    const r2 = (radius + 0.65) ** 2;
    for (const t of this.traps) {
      if (t.type !== 'flame' || t.disarmed) continue;
      if ((t.x - x) ** 2 + (t.z - z) ** 2 <= r2) {
        const wasLive = t.disabledTimer <= 0;
        t.disabledTimer = Math.max(t.disabledTimer, 8.0);
        t.state = 'smothered';
        if (t.warnRing) t.warnRing.visible = false;
        if (t.emberGlow) t.emberGlow.material.opacity = 0.0;
        if (wasLive) {
          this._popupVec.set(t.x, 1.15, t.z);
          this.effects.spawnPopup('VENT SMOTHERED!', this._popupVec, '#b6f27e');
        }
      }
    }
  }

  onExplosionAt(x, z, radius, palette = 'ember') {
    const hitR = radius + 0.95;
    const hitR2 = hitR * hitR;

    for (const t of this.traps) {
      if (t.disarmed) continue;
      const dx = x - t.x;
      const dz = z - t.z;
      if (dx * dx + dz * dz > hitR2) continue;

      if (palette === 'ember' && t.type === 'goo') {
        const wasActive = t.disabledTimer <= 0;
        t.disabledTimer = 8.0;
        t.state = 'crusted';
        this._setGooCrustedVisual(t, true);
        if (wasActive) {
          this.audio?.playGooCrust?.();
          this._popupVec.set(t.x, 1.15, t.z);
          this.effects.spawnPopup('GOO CRUSTED!', this._popupVec, '#e5cfa8');
        }
      } else if (palette === 'gas' && t.type === 'flame') {
        const wasActive = t.disabledTimer <= 0;
        t.disabledTimer = 8.0;
        t.state = 'smothered';
        if (t.warnRing) t.warnRing.visible = false;
        if (t.emberGlow) t.emberGlow.material.opacity = 0.0;
        if (wasActive) {
          this._popupVec.set(t.x, 1.15, t.z);
          this.effects.spawnPopup('VENT SMOTHERED!', this._popupVec, '#b6f27e');
        }
      } else if (palette === 'breach' && t.type === 'spikes') {
        const wasActive = t.disabledTimer <= 0;
        t.disabledTimer = 10.0;
        t.state = 'jammed';
        if (t.warnRing) t.warnRing.visible = false;
        if (t.spikesNode) t.spikesNode.position.y = t.spikesBaseY - 0.34;
        if (wasActive) {
          this._popupVec.set(t.x, 1.15, t.z);
          this.effects.spawnPopup('SPIKES JAMMED!', this._popupVec, '#c7b8ff');
        }
      } else if ((palette === 'breach' || palette === 'cluster') && t.type === 'pentagram') {
        const dur = palette === 'breach' ? 10.0 : 8.0;
        const wasActive = t.disabledTimer <= 0;
        t.disabledTimer = dur;
        t.state = 'disrupted';
        this._setPentagramDisruptedVisual(t, true);
        if (wasActive) {
          this._popupVec.set(t.x, 1.25, t.z);
          this.effects.spawnPopup('RUNES DISRUPTED!', this._popupVec, '#c79dff');
        }
      }
    }
  }

  _setGooCrustedVisual(t, crusted) {
    for (const [ch, origMat] of t.origSludgeMats) {
      ch.material = crusted ? this._crustedGooMat : origMat;
    }
    for (const [ch, origMat] of t.origBubbleMats) {
      ch.material = crusted ? this._crustedGooMat : origMat;
    }
    if (t.bubblesNode) {
      t.bubblesNode.visible = !crusted;
    }
  }

  _setPentagramDisruptedVisual(t, disrupted) {
    for (const [ch, origMat] of t.origStarMats) {
      ch.material = disrupted ? this._disarmedMat : origMat;
    }
    if (t.warnRing) t.warnRing.visible = false;
    if (t.starGlow) t.starGlow.material.opacity = disrupted ? 0.04 : 0.24;
  }

  update(dt, time, player, goblins = [], callbacks = {}) {
    const stepT = quantizeTime(time);
    const onHurtPlayer = callbacks.onHurtPlayer;
    const onDamageGoblin = callbacks.onDamageGoblin;
    const onIgnite = callbacks.onIgnite;
    const onRootEntity = callbacks.onRootEntity;
    const thief = callbacks.thief || null;

    for (const t of this.traps) {
      if (t.disarmed) continue;

      if (t.type === 'spikes') {
        this._updateSpikes(t, dt, time, player, goblins, thief, onHurtPlayer, onDamageGoblin);
      } else if (t.type === 'flame') {
        this._updateFlame(t, dt, time, stepT, player, goblins, thief, onHurtPlayer, onDamageGoblin, onIgnite);
      } else if (t.type === 'goo') {
        this._updateGoo(t, dt, stepT, player, goblins, thief);
      } else if (t.type === 'pentagram') {
        this._updatePentagram(t, dt, time, stepT, player, goblins, thief, onRootEntity);
      }
    }
  }

  _entityOnTrap(t, entity, extraRadius = 0.0, ignoreDashingPlayer = false) {
    if (!entity || entity.dead) return false;
    if (ignoreDashingPlayer && entity.dashTimer > 0) return false;
    const r = t.radius + extraRadius;
    const dx = entity.x - t.x;
    const dz = entity.z - t.z;
    return dx * dx + dz * dz <= r * r;
  }

  _updateSpikes(t, dt, time, player, goblins, thief, onHurtPlayer, onDamageGoblin) {
    if (t.disabledTimer > 0) {
      t.disabledTimer -= dt;
      if (t.disabledTimer <= 0) {
        t.disabledTimer = 0;
        t.state = 'armed';
      }
      return;
    }

    if (t.state === 'armed') {
      let triggered = this._entityOnTrap(t, player, 0.0, true);
      if (!triggered) {
        for (const g of goblins) {
          if (this._entityOnTrap(t, g)) { triggered = true; break; }
        }
      }
      if (!triggered && thief && this._entityOnTrap(t, thief)) {
        triggered = true;
      }
      if (triggered) {
        t.state = 'arming';
        t.timer = 0.42;
        t.hitIds.clear();
        this.audio?.playTrapClick?.();
        if (t.warnRing) t.warnRing.visible = true;
      }
    } else if (t.state === 'arming') {
      t.timer -= dt;
      if (t.spikesNode) {
        t.spikesNode.position.y = t.spikesBaseY - 0.22;
      }
      if (t.warnRing) {
        const pulse = 0.88 + Math.sin(time * 28) * 0.12;
        t.warnRing.scale.setScalar(pulse);
      }
      if (t.timer <= 0) {
        t.state = 'sprung';
        t.timer = 0.90;
        t.hitIds.clear();
        this.audio?.playTrapSnap?.();
        if (t.spikesNode) {
          t.spikesNode.position.y = t.spikesBaseY;
        }
      }
    } else if (t.state === 'sprung') {
      t.timer -= dt;
      if (t.spikesNode) {
        t.spikesNode.position.y = t.spikesBaseY;
      }
      if (
        player &&
        !t.hitIds.has('player') &&
        player.dashTimer <= 0 &&
        player.invuln <= 0 &&
        this._entityOnTrap(t, player, -0.02, true)
      ) {
        t.hitIds.add('player');
        onHurtPlayer?.(1, t);
      }
      for (const g of goblins) {
        if (g.dead || t.hitIds.has(g)) continue;
        if (this._entityOnTrap(t, g, 0.04)) {
          t.hitIds.add(g);
          onDamageGoblin?.(g, 28, g.x - t.x, g.z - t.z, t);
        }
      }
      if (thief && !thief.dead && !t.hitIds.has(thief) && this._entityOnTrap(t, thief, 0.04)) {
        t.hitIds.add(thief);
        onDamageGoblin?.(thief, 28, thief.x - t.x, thief.z - t.z, t);
      }
      if (t.timer <= 0) {
        t.state = 'cooldown';
        t.timer = 2.40;
        if (t.warnRing) t.warnRing.visible = false;
      }
    } else if (t.state === 'cooldown') {
      t.timer -= dt;
      if (t.spikesNode) {
        const frac = Math.min(1, Math.max(0, 1 - t.timer / 2.40));
        const retract = Math.min(1, frac * 4.0);
        t.spikesNode.position.y = THREE.MathUtils.lerp(t.spikesBaseY, t.spikesBaseY - 0.34, retract);
      }
      if (t.timer <= 0) {
        t.state = 'armed';
        if (t.spikesNode) t.spikesNode.position.y = t.spikesBaseY - 0.34;
      }
    }
  }

  _updateFlame(t, dt, time, stepT, player, goblins, thief, onHurtPlayer, onDamageGoblin, onIgnite) {
    if (t.disabledTimer > 0) {
      t.disabledTimer -= dt;
      if (t.disabledTimer <= 0) {
        t.disabledTimer = 0;
        t.state = 'idle';
        t.timer = 1.8;
      }
      return;
    }

    t.timer -= dt;

    if (t.state === 'idle') {
      if (t.warnRing) t.warnRing.visible = false;
      if (t.emberGlow) t.emberGlow.material.opacity = 0.08;
      if (t.emberNode) t.emberNode.scale.setScalar(0.85 + Math.sin(stepT * 5 + t.phase) * 0.06);
      if (t.timer <= 0) {
        t.state = 'telegraph';
        t.timer = 0.75;
        this.audio?.playTrapClick?.();
        if (t.warnRing) t.warnRing.visible = true;
      }
    } else if (t.state === 'telegraph') {
      const pulse = 0.85 + Math.sin(time * 24) * 0.14;
      if (t.warnRing) t.warnRing.scale.setScalar(pulse);
      if (t.emberGlow) t.emberGlow.material.opacity = 0.32 + Math.sin(time * 22) * 0.18;
      if (t.emberNode) t.emberNode.scale.setScalar(1.0 + Math.sin(stepT * 20) * 0.16);
      if (t.timer <= 0) {
        t.state = 'active';
        t.timer = 1.10;
        t.hitIds.clear();
        t.puffTimer = 0;
        t.igniteTimer = 0;
        this.audio?.playFlameJet?.();
      }
    } else if (t.state === 'active') {
      if (t.warnRing) {
        t.warnRing.visible = true;
        t.warnRing.scale.setScalar(1.06 + Math.sin(stepT * 22) * 0.08);
      }
      if (t.emberGlow) t.emberGlow.material.opacity = 0.68 + Math.sin(stepT * 24) * 0.18;
      if (t.emberNode) t.emberNode.scale.set(1.18, 1.35 + Math.sin(stepT * 26) * 0.25, 1.18);

      t.puffTimer -= dt;
      if (t.puffTimer <= 0) {
        t.puffTimer = 0.11;
        this._popupVec.set(t.x, 0.25, t.z);
        this.effects.spawnFlameJetPuff(this._popupVec, 2);
      }

      t.igniteTimer -= dt;
      if (t.igniteTimer <= 0) {
        t.igniteTimer = 0.22;
        onIgnite?.(t.x, t.z, t.radius + 0.55);
      }

      if (
        player &&
        !t.hitIds.has('player') &&
        player.dashTimer <= 0 &&
        player.invuln <= 0 &&
        this._entityOnTrap(t, player, 0.04, true)
      ) {
        t.hitIds.add('player');
        onHurtPlayer?.(1, t);
      }

      for (const g of goblins) {
        if (g.dead || t.hitIds.has(g)) continue;
        if (this._entityOnTrap(t, g, 0.08)) {
          t.hitIds.add(g);
          onDamageGoblin?.(g, 32, g.x - t.x, g.z - t.z, t);
        }
      }
      if (thief && !thief.dead && !t.hitIds.has(thief) && this._entityOnTrap(t, thief, 0.08)) {
        t.hitIds.add(thief);
        onDamageGoblin?.(thief, 32, thief.x - t.x, thief.z - t.z, t);
      }

      if (t.timer <= 0) {
        t.state = 'idle';
        t.timer = 2.60;
        if (t.warnRing) t.warnRing.visible = false;
      }
    }
  }

  _updateGoo(t, dt, stepT, player, goblins, thief) {
    if (t.disabledTimer > 0) {
      t.disabledTimer -= dt;
      if (t.disabledTimer <= 0) {
        t.disabledTimer = 0;
        t.state = 'active';
        this._setGooCrustedVisual(t, false);
      }
      return;
    }

    if (t.bubblesNode) {
      t.bubblesNode.position.y = t.bubblesBaseY + Math.sin(stepT * 4.5 + t.phase) * 0.035;
      const bs = 0.94 + Math.cos(stepT * 6.0 + t.phase) * 0.09;
      t.bubblesNode.scale.set(bs, 1.0 + Math.sin(stepT * 5.0 + t.phase) * 0.14, bs);
    }

    t.squelchTimer = Math.max(0, t.squelchTimer - dt);
    if (t.squelchTimer > 0) return;

    let mover = null;
    if (player && player.moving && this._entityOnTrap(t, player)) {
      mover = player;
    }
    if (!mover) {
      for (const g of goblins) {
        if (!g.dead && this._entityOnTrap(t, g)) { mover = g; break; }
      }
    }
    if (!mover && thief && !thief.dead && this._entityOnTrap(t, thief)) {
      mover = thief;
    }

    if (mover) {
      t.squelchTimer = 0.48;
      this.audio?.playGooSquelch?.();
      this._popupVec.set(mover.x, 0.18, mover.z);
      this.effects.spawnGooSplash(this._popupVec, 3);
    }
  }

  _updatePentagram(t, dt, time, stepT, player, goblins, thief, onRootEntity) {
    if (t.disabledTimer > 0) {
      t.disabledTimer -= dt;
      if (t.disabledTimer <= 0) {
        t.disabledTimer = 0;
        t.state = 'armed';
        this._setPentagramDisruptedVisual(t, false);
      }
      return;
    }

    if (t.state === 'armed') {
      // Subtle ambient arcane pulse
      if (t.starGlow) t.starGlow.material.opacity = 0.22 + Math.sin(stepT * 3.5 + t.phase) * 0.08;
      if (t.pylonsNode) t.pylonsNode.position.y = t.pylonsBaseY + Math.sin(stepT * 2.8 + t.phase) * 0.025;

      let triggered = this._entityOnTrap(t, player, -0.04, true);
      if (!triggered) {
        for (const g of goblins) {
          if (this._entityOnTrap(t, g)) { triggered = true; break; }
        }
      }
      if (!triggered && thief && this._entityOnTrap(t, thief)) {
        triggered = true;
      }

      if (triggered) {
        t.state = 'flaring';
        t.timer = 5.0;
        t.puffTimer = 0;
        t.hitIds.clear();
        this.audio?.playPentagramTrap?.();
        if (t.warnRing) t.warnRing.visible = true;
      }
    } else if (t.state === 'flaring') {
      t.timer -= dt;
      if (t.warnRing) {
        t.warnRing.visible = true;
        t.warnRing.position.y = 0.06 + Math.abs(Math.sin(stepT * 6.0)) * 0.35;
        t.warnRing.scale.setScalar(1.08 + Math.sin(time * 18) * 0.08);
      }
      if (t.starGlow) t.starGlow.material.opacity = 0.72 + Math.sin(stepT * 14) * 0.18;
      if (t.starNode) t.starNode.position.y = t.starBaseY + 0.04;
      if (t.pylonsNode) t.pylonsNode.position.y = t.pylonsBaseY + 0.08 + Math.sin(stepT * 8) * 0.03;

      t.puffTimer -= dt;
      if (t.puffTimer <= 0) {
        t.puffTimer = 0.28;
        this._popupVec.set(t.x, 0.18, t.z);
        this.effects.spawnPentagramFlare(this._popupVec, 3);
      }

      // Root entities standing on the flaring pentagram once per activation
      if (player && !t.hitIds.has('player') && this._entityOnTrap(t, player, 0.06, false)) {
        t.hitIds.add('player');
        onRootEntity?.(player, 5.0, t);
      }
      for (const g of goblins) {
        if (g.dead || t.hitIds.has(g)) continue;
        if (this._entityOnTrap(t, g, 0.12)) {
          t.hitIds.add(g);
          onRootEntity?.(g, 5.0, t);
        }
      }
      if (thief && !thief.dead && !t.hitIds.has(thief) && this._entityOnTrap(t, thief, 0.12)) {
        t.hitIds.add(thief);
        onRootEntity?.(thief, 5.0, t);
      }

      if (t.timer <= 0) {
        t.state = 'cooldown';
        t.timer = 4.0;
        if (t.warnRing) {
          t.warnRing.visible = false;
          t.warnRing.position.y = 0.045;
        }
        if (t.starNode) t.starNode.position.y = t.starBaseY;
        if (t.pylonsNode) t.pylonsNode.position.y = t.pylonsBaseY;
      }
    } else if (t.state === 'cooldown') {
      t.timer -= dt;
      if (t.starGlow) t.starGlow.material.opacity = 0.06;
      if (t.timer <= 0) {
        t.state = 'armed';
      }
    }
  }

  getDebugSummary() {
    const types = { spikes: 0, flame: 0, goo: 0, pentagram: 0 };
    const activeStates = [];
    let disarmedCount = 0;
    for (const t of this.traps) {
      if (types[t.type] !== undefined) types[t.type]++;
      if (t.disarmed) disarmedCount++;
      activeStates.push({
        type: t.type,
        state: t.state,
        disarmed: t.disarmed,
        disabledTimer: Number(t.disabledTimer.toFixed(2)),
      });
    }
    return {
      count: this.traps.length,
      types,
      disarmedCount,
      activeStates,
    };
  }

  clear() {
    for (const t of this.traps) {
      t.emberGlow?.material?.dispose?.();
      t.starGlow?.material?.dispose?.();
    }
    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
    this.traps = [];
  }
}
