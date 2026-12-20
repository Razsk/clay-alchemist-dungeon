import * as THREE from 'three';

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

const KILN_TEMPER_CHOICES = [
  {
    id: 'ember_dmg',
    title: 'Blazing Ember',
    desc: '+25% Ember blast damage for this floor.',
    accent: '#ff8c24',
    previewSlug: 'potion_ember',
  },
  {
    id: 'cluster_extra',
    title: 'Split Cluster',
    desc: '+1 extra Cluster bomblet per throw (4 total!).',
    accent: '#45db62',
    previewSlug: 'potion_cluster',
  },
  {
    id: 'breach_cd',
    title: 'Quick Breach',
    desc: '-25% Breach Mortar cooldown on this floor.',
    accent: '#c24eff',
    previewSlug: 'potion_breach',
  },
];

/**
 * Manages Special Room centerpieces, interactive rewards, and hidden potion synergies.
 * Currently implements Room 1/8: The Master Kiln (`master_kiln`).
 * ZERO PointLights are created or removed here (uses emissive glow pools only).
 */
export class SpecialRoomManager {
  constructor(scene, assets, dungeon, effects, audio, entities) {
    this.scene = scene;
    this.assets = assets;
    this.dungeon = dungeon;
    this.effects = effects;
    this.audio = audio;
    this.entities = entities;

    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.room = null;
    this.centerWorld = { x: 0, z: 0 };
    this.props = [];
    this.colliders = [];

    // Master Kiln state
    this.kiln = null;
    this.crucible = null;
    this.rack = null;
    this.tempered = false;
    this.temperChoice = null;
    this.kilnIgnited = false;

    this._tmpVec = new THREE.Vector3();
  }

  spawn(layout) {
    this.clear();
    if (!layout || !layout.specialRoom) return;

    this.room = layout.specialRoom;
    const { toWorld } = layout;
    this.centerWorld = toWorld(this.room.centerTx, this.room.centerTz);

    if (this.room.type === 'master_kiln') {
      this._spawnMasterKiln(this.room, toWorld);
    }
  }

  _spawnMasterKiln(room, toWorld) {
    const rawProps = Array.isArray(room.props) ? room.props : [];
    let kilnDef = rawProps.find((p) => (p.type || p.slug) === 'kiln_furnace');
    const crucibleDef = rawProps.find((p) => (p.type || p.slug) === 'clay_crucible');
    const rackDef = rawProps.find((p) => (p.type || p.slug) === 'drying_rack');

    if (!kilnDef) {
      kilnDef = { type: 'kiln_furnace', tx: room.centerTx, tz: room.centerTz, rotY: 0 };
    }

    // 1. Centerpiece Beehive Kiln Furnace
    const kp = toWorld(kilnDef.tx, kilnDef.tz);
    const kMesh = this.assets.clone('kiln_furnace');
    kMesh.position.set(kp.x, 0, kp.z);
    kMesh.rotation.y = kilnDef.rotY || 0;
    kMesh.add(this.effects.createContactShadow(1.15, 0.94));
    const kGlow = this.effects.createGlowPool(0xff7820, 1.35, 0.34);
    kGlow.position.set(0, 0.04, 0.25);
    kMesh.add(kGlow);
    this.group.add(kMesh);

    this.kiln = {
      mesh: kMesh,
      coalCore: findNode(kMesh, 'CoalCore'),
      glow: kGlow,
      x: kp.x,
      z: kp.z,
      puffTimer: 0.4,
    };
    this.props.push(this.kiln);
    this.colliders.push({ x: kp.x, z: kp.z, hx: 0.78, hz: 0.78 });

    // 2. Bubbling Clay Crucible Vat
    if (crucibleDef) {
      const cp = toWorld(crucibleDef.tx, crucibleDef.tz);
      const cMesh = this.assets.clone('clay_crucible');
      cMesh.position.set(cp.x, 0, cp.z);
      cMesh.rotation.y = crucibleDef.rotY || 0;
      cMesh.add(this.effects.createContactShadow(0.62, 0.92));
      const cGlow = this.effects.createGlowPool(0xffa030, 0.78, 0.30);
      cGlow.position.set(0, 0.04, 0);
      cMesh.add(cGlow);
      this.group.add(cMesh);

      this.crucible = {
        mesh: cMesh,
        moltenGlaze: findNode(cMesh, 'MoltenGlaze'),
        glow: cGlow,
        x: cp.x,
        z: cp.z,
      };
      this.props.push(this.crucible);
      this.colliders.push({ x: cp.x, z: cp.z, hx: 0.42, hz: 0.42 });
    }

    // 3. Wooden Drying Rack (low throw-over cover blocker)
    if (rackDef) {
      const rp = toWorld(rackDef.tx, rackDef.tz);
      const rMesh = this.assets.clone('drying_rack');
      rMesh.position.set(rp.x, 0, rp.z);
      const rotY = rackDef.rotY || 0;
      rMesh.rotation.y = rotY;
      rMesh.add(this.effects.createContactShadow(0.72, 0.88));
      this.group.add(rMesh);

      const rotated = Math.abs(Math.sin(rotY)) > 0.7;
      this.rack = { mesh: rMesh, x: rp.x, z: rp.z };
      this.props.push(this.rack);
      this.colliders.push({
        x: rp.x,
        z: rp.z,
        hx: rotated ? 0.28 : 0.58,
        hz: rotated ? 0.58 : 0.28,
      });
    }
  }

  resolveCollisions(x, z, radius) {
    let rx = x;
    let rz = z;
    for (const c of this.colliders) {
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
          const penX = c.hx + radius - Math.abs(rx - c.x);
          const penZ = c.hz + radius - Math.abs(rz - c.z);
          if (penX < penZ) rx += rx >= c.x ? penX : -penX;
          else rz += rz >= c.z ? penZ : -penZ;
        }
      }
    }
    return { x: rx, z: rz };
  }

  update(dt, time) {
    if (!this.room) return;
    const stepT = Math.floor(time * 12) / 12;

    if (this.kiln) {
      if (this.kiln.coalCore) {
        const s = 0.94 + Math.sin(stepT * 9.0) * 0.10;
        this.kiln.coalCore.scale.set(s, 0.92 + Math.cos(stepT * 11.0) * 0.12, s);
      }
      if (this.kiln.glow) {
        const base = this.kilnIgnited ? 0.56 : 0.34;
        this.kiln.glow.material.opacity = base + Math.sin(stepT * 7.5) * 0.10;
      }
      this.kiln.puffTimer -= dt;
      if (this.kiln.puffTimer <= 0) {
        this.kiln.puffTimer = this.kilnIgnited ? 0.28 : 0.65;
        this._tmpVec.set(this.kiln.x, 2.05, this.kiln.z);
        this.effects.spawnFlameJetPuff(this._tmpVec, 1);
      }
    }

    if (this.crucible) {
      if (this.crucible.moltenGlaze) {
        this.crucible.moltenGlaze.position.y = Math.sin(stepT * 4.5) * 0.025;
        const gs = 0.97 + Math.cos(stepT * 6.0) * 0.04;
        this.crucible.moltenGlaze.scale.set(gs, 1.0, gs);
      }
      if (this.crucible.glow) {
        this.crucible.glow.material.opacity = 0.26 + Math.sin(stepT * 5.2) * 0.08;
      }
    }
  }

  getNearestInteract(px, pz) {
    if (!this.room) return null;
    if (this.room.type === 'master_kiln' && this.kiln && !this.tempered) {
      const d = Math.hypot(px - this.kiln.x, pz - this.kiln.z);
      if (d < 2.25) {
        return {
          kind: 'special',
          roomType: 'master_kiln',
          text: '[F] Temper Flasks at Kiln',
          worldPos: { x: this.kiln.x, y: 2.35, z: this.kiln.z },
          ref: this.kiln,
        };
      }
    }
    return null;
  }

  interact(target) {
    if (!this.room || !target) return false;
    if (this.room.type === 'master_kiln' && !this.tempered) {
      if (this.entities.onOpenSpecialModal) {
        this.entities.onOpenSpecialModal({
          title: 'The Master Kiln',
          badge: 'SPECIAL ROOM • 1/1',
          subtitle: 'Choose one forging temper for your flasks on this floor:',
          choices: KILN_TEMPER_CHOICES,
          onChoose: (choiceId) => this.applyKilnTemper(choiceId),
        });
      }
      return true;
    }
    return false;
  }

  applyKilnTemper(choiceId) {
    if (this.tempered) return false;
    const found = KILN_TEMPER_CHOICES.find((c) => c.id === choiceId);
    if (!found) return false;

    this.tempered = true;
    this.temperChoice = choiceId;
    if (this.entities.player) {
      this.entities.player.temperBuff = choiceId;
    }

    this.audio?.playCraft?.();
    if (this.kiln) {
      this._tmpVec.set(this.kiln.x, 1.35, this.kiln.z);
      this.effects.spawnHealSparkles(this._tmpVec, 10);
      this._tmpVec.set(this.kiln.x, 2.35, this.kiln.z);
      this.effects.spawnPopup(`${found.title.toUpperCase()}!`, this._tmpVec, found.accent);
    }
    this.entities.banter?.trigger('special_kiln_temper', this.entities.player, { choice: found.title });
    this.entities.onPotionsChange?.(this.entities.getPotionsState());
    return true;
  }

  onExplosionAt(x, z, radius, palette = 'ember') {
    if (this.room?.type === 'master_kiln' && !this.kilnIgnited && this.kiln && palette === 'gas') {
      if (Math.hypot(x - this.kiln.x, z - this.kiln.z) <= radius + 2.6) {
        this._igniteKiln();
      }
    }
  }

  onPotionLanded(x, z, potionId) {
    if (this.room?.type === 'master_kiln' && !this.kilnIgnited && this.kiln && potionId === 'gas') {
      if (Math.hypot(x - this.kiln.x, z - this.kiln.z) <= 2.6) {
        this._igniteKiln();
      }
    }
  }

  _igniteKiln() {
    if (this.kilnIgnited || !this.kiln) return;
    this.kilnIgnited = true;

    const kx = this.kiln.x;
    const kz = this.kiln.z;
    this._tmpVec.set(kx, 0.8, kz);
    this.effects.spawnExplosion(this._tmpVec, 3.6, 'ember', this.entities.lighting?.flashLight);
    this.effects.spawnDebris('rubble_chunk_a', this._tmpVec, 4, 6.2);
    this.audio?.playGasIgnite?.();
    this.audio?.playExplosion?.(1.3);

    this._tmpVec.set(kx, 2.55, kz);
    this.effects.spawnPopup('SLAG GRATE BLASTED!', this._tmpVec, '#ffcf48');

    // Shower bonus treasure: +1 Iron, +1 Aether, and 15 Gold (3x5 coins)
    this.entities._spawnSingleLoot(kx, kz, 'iron', 1, 2.4);
    this.entities._spawnSingleLoot(kx, kz, 'aether', 1, 2.6);
    for (let i = 0; i < 3; i++) {
      this.entities._spawnSingleLoot(kx, kz, 'coin', 5, 2.2);
    }

    this.entities.banter?.trigger('special_kiln_ignite', this.entities.player);
  }

  getDebugState() {
    if (!this.room) return null;
    const cx = this.kiln ? this.kiln.x : this.centerWorld.x;
    const cz = this.kiln ? this.kiln.z : this.centerWorld.z;
    return {
      type: this.room.type,
      name: this.room.name,
      id: this.room.id,
      centerTx: this.room.centerTx,
      centerTz: this.room.centerTz,
      worldX: cx,
      worldZ: cz,
      tempered: this.tempered,
      temperChoice: this.temperChoice,
      kilnIgnited: this.kilnIgnited,
      propsCount: this.props.length,
    };
  }

  clear() {
    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
    this.room = null;
    this.centerWorld = { x: 0, z: 0 };
    this.props = [];
    this.colliders = [];
    this.kiln = null;
    this.crucible = null;
    this.rack = null;
    this.tempered = false;
    this.temperChoice = null;
    this.kilnIgnited = false;
  }
}
