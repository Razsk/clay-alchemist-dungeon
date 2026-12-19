import * as THREE from 'three';
import { TrapManager } from './traps.js';

/**
 * Stop-motion 12-fps animation, entities, 4 ballistic wall-bouncing potions with cooldowns & charges,
 * friendly fire, toxic/ignitable gas clouds, destructible urns/chests/kegs, indestructible Alchemy Stations,
 * low cover blockers (sarcophagus/brazier), 4 trap types (incl. Pentagram root), patrol goblins,
 * lone Goblin Thief, clean [F] vs blast chest handling, reagents, and Ward Kits [6].
 */
export const POTION_SPECS = {
  ember: { slug: 'potion_ember', radius: 2.5, dmg: 36, cooldown: 1.4, color: 0xff8c24, flight: 0.48, arc: 2.3, maxRange: 9.5, palette: 'ember', breach: false, selfDmg: 1 },
  cluster: { slug: 'potion_cluster', radius: 1.9, dmg: 20, cooldown: 3.2, color: 0x45db62, flight: 0.56, arc: 2.8, maxRange: 9.0, palette: 'cluster', breach: false, selfDmg: 1 },
  breach: { slug: 'potion_breach', radius: 3.6, dmg: 62, cooldown: 5.5, color: 0xc24eff, flight: 0.72, arc: 3.2, maxRange: 7.8, palette: 'breach', breach: true, selfDmg: 2 },
  gas: { slug: 'potion_gas', radius: 3.0, dmg: 8, cooldown: 4.2, color: 0xb8ff2e, flight: 0.55, arc: 2.5, maxRange: 8.8, palette: 'gas', breach: false, selfDmg: 0 },
};

const POTION_IDS = ['ember', 'cluster', 'breach', 'gas'];

const REAGENT_META = {
  sulfur: { slug: 'reagent_sulfur', color: 0xffb830, popupColor: '#ffcf66', label: 'SULFUR' },
  moss: { slug: 'reagent_moss', color: 0x38e296, popupColor: '#66f5b0', label: 'MOSS' },
  iron: { slug: 'reagent_iron', color: 0x8c9cb0, popupColor: '#c4d4e8', label: 'IRON' },
  aether: { slug: 'reagent_aether', color: 0xd64eff, popupColor: '#e59eff', label: 'AETHER' },
};

const REAGENT_KEYS = ['sulfur', 'moss', 'iron', 'aether'];

export const CRAFT_RECIPES = [
  { id: 'ember_pack', name: 'Ember Flasks (×2)', cost: { sulfur: 2 }, desc: '+2 Ember Charges — fiery blasts that crust Goo traps.', previewSlug: 'potion_ember', category: 'potions' },
  { id: 'cluster_pack', name: 'Cluster Flasks (×2)', cost: { sulfur: 1, iron: 1 }, desc: '+2 Cluster Charges — wide shrapnel bursts that disrupt Pentagrams.', previewSlug: 'potion_cluster', category: 'potions' },
  { id: 'breach_charge', name: 'Breach Mortar (×1)', cost: { sulfur: 1, iron: 1, aether: 1 }, desc: '+1 Breach Charge — cracks walls, keystones & jams Spikes.', previewSlug: 'potion_breach', category: 'potions' },
  { id: 'gas_pack', name: 'Gas Flasks (×2)', cost: { moss: 2 }, desc: '+2 Gas Charges — toxic slow cloud that smothers Flame Vents & ignites!', previewSlug: 'potion_gas', category: 'potions' },
  { id: 'ward_kit', name: 'Trap Ward Kit [6]', cost: { iron: 1, aether: 1 }, desc: '+1 Ward Kit — permanently disarms nearby traps.', previewSlug: 'trap_spikes', category: 'utility' },
  { id: 'heal_elixir', name: 'Healing Elixir [5]', cost: { moss: 2, aether: 1 }, desc: '+1 Healing Elixir (or immediate +3 VIT if injured).', previewSlug: 'potion_heal', category: 'utility' },
  { id: 'overcharge', name: 'Kiln Overcharge', cost: { sulfur: 1, moss: 1, iron: 1, aether: 1 }, desc: '+25% Blast Radius & -25% All Cooldowns for the current floor!', previewSlug: 'brazier', category: 'buff' },
  { id: 'transmute_gold', name: 'Transmute Gold', cost: { gold: 25 }, desc: 'Spend 25 Gold to conjure +1 of your lowest-count reagent.', previewSlug: 'coin_clay', category: 'transmute' },
];

function findAnimRig(model) {
  return {
    torso: model.getObjectByName('Torso'),
    head: model.getObjectByName('Head'),
    lArm: model.getObjectByName('LeftArm'),
    rArm: model.getObjectByName('RightArm'),
    lLeg: model.getObjectByName('LeftLeg'),
    rLeg: model.getObjectByName('RightLeg'),
  };
}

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

function computeBallisticLaunch(sx, sy, sz, tx, tz, spec) {
  const dx = tx - sx;
  const dz = tz - sz;
  const dist = Math.hypot(dx, dz);
  const flight = Math.max(0.22, spec.flight * (0.65 + Math.min(1.0, dist / 9.0) * 0.55));
  const gravity = Math.max(14.0, (8.0 * spec.arc) / Math.max(0.09, flight * flight));
  const vx = dx / flight;
  const vz = dz / flight;
  const vy = (-sy + 0.5 * gravity * flight * flight) / flight;
  return { vx, vy, vz, gravity, flight };
}

function speakerMeta(entity) {
  if (!entity) return { theme: 'alchemist', speakerId: 0 };
  if (entity.isBoss) return { theme: 'brute', speakerId: entity.speakerId || 888 };
  if (entity.isThief) return { theme: 'thief', speakerId: entity.speakerId || 999 };
  if (entity.type === 'goblin_bomber') return { theme: 'bomber', speakerId: entity.speakerId || 200 };
  if (entity.type === 'goblin_brute') return { theme: 'brute', speakerId: entity.speakerId || 300 };
  if (entity.type === 'goblin_grunt') return { theme: 'goblin', speakerId: entity.speakerId || 100 };
  return { theme: 'alchemist', speakerId: 0 };
}

const STEER_ANGLES = [
  0,
  Math.PI * 0.25,
  -Math.PI * 0.25,
  Math.PI * 0.5,
  -Math.PI * 0.5,
  Math.PI * 0.75,
  -Math.PI * 0.75,
];

export class EntityManager {
  constructor(scene, assets, dungeon, effects, audio, lighting) {
    this.scene = scene;
    this.assets = assets;
    this.dungeon = dungeon;
    this.effects = effects;
    this.audio = audio;
    this.lighting = lighting;

    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.traps = new TrapManager(scene, assets, effects, audio);

    this.player = null;
    this.goblins = [];
    this.boss = null;
    this.thief = null;
    this.healingPotion = null;
    this.potionPickups = [];
    this.reagentPickups = [];
    this.blockers = [];
    this.urns = [];
    this.visitedTiles = new Set();
    this.exitDiscovered = false;
    this._elapsedTime = 0;
    this.chests = [];
    this.kegs = [];
    this.tables = [];
    this.projectiles = [];
    this.gasClouds = [];
    this.loot = [];

    this.nearestInteractChest = null;
    this.nearestInteractStation = null;
    this.nearestInteractTrap = null;
    this.nearestInteractTarget = null;

    this._carriedHeal = false;
    this._wardKits = 1;
    this._reagents = { sulfur: 2, moss: 2, iron: 1, aether: 1 };
    this._potionCharges = { ember: 0, cluster: 0, breach: 0, gas: 0 };
    this._pendingTimers = [];
    this._nextSpeakerId = 1;
    this._deniedCooldown = 0;
    this._portalBanterDone = false;

    // Reusable root-ring geometry/material for Pentagram-rooted entities
    this._rootRingGeo = new THREE.RingGeometry(0.48, 0.68, 24);
    this._rootRingGeo.rotateX(-Math.PI * 0.5);
    this._rootRingMat = new THREE.MeshBasicMaterial({
      color: 0xff2e7a,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });

    // Boss radial slam telegraph ring
    this._bossSlamGeo = new THREE.RingGeometry(0.85, 1.05, 36);
    this._bossSlamGeo.rotateX(-Math.PI * 0.5);
    this._bossSlamMat = new THREE.MeshBasicMaterial({
      color: 0xff5a1f,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });

    // Reusable hot-loop math helpers (zero per-frame GC allocations!)
    this._raycaster = new THREE.Raycaster();
    this._groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this._hitVec = new THREE.Vector3();
    this._tmpVec = new THREE.Vector3();
    this._projBarVec = new THREE.Vector3();
    this._previewPts = Array.from({ length: 8 }, () => ({ x: 0, y: 0, z: 0 }));

    this.hpBarsContainer = null;
    this._hpBarEls = new Map();
    this.onDamageFlash = null;

    this.stats = this._emptyStats();

    // Tactile clay twin-stick aim reticle & parabolic throw preview arc
    this.reticleGroup = new THREE.Group();
    const ringGeo = new THREE.RingGeometry(0.42, 0.56, 24);
    ringGeo.rotateX(-Math.PI * 0.5);
    this.reticleInner = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xff9e38, transparent: true, opacity: 0.85, depthWrite: false }));
    this.reticleInner.position.y = 0.03;
    const blastGeo = new THREE.RingGeometry(2.45, 2.58, 36);
    blastGeo.rotateX(-Math.PI * 0.5);
    this.reticleBlast = new THREE.Mesh(blastGeo, new THREE.MeshBasicMaterial({ color: 0xff9e38, transparent: true, opacity: 0.34, depthWrite: false }));
    this.reticleBlast.position.y = 0.025;
    this.reticleGroup.add(this.reticleInner, this.reticleBlast);
    this.scene.add(this.reticleGroup);

    this.arcDots = [];
    const dotGeo = new THREE.SphereGeometry(0.08, 8, 6);
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(dotGeo, new THREE.MeshBasicMaterial({ color: 0xffcb70, transparent: true, opacity: 0.72 }));
      this.scene.add(m);
      this.arcDots.push(m);
    }

    this.aimPos = new THREE.Vector3();
    this.banter = null;
    this.onToast = null;
    this.onPlayerHit = null;
    this.onFloorExit = null;
    this.onInteractPrompt = null;
    this.onHealChange = null;
    this.onPotionsChange = null;
    this.onReagentsChange = null;
    this.onOpenAlchemyStation = null;
    this.cleanMode = false;
  }

  _emptyStats() {
    return {
      coins: 0,
      goblinsKilled: 0,
      urnsBroken: 0,
      chestsOpened: 0,
      chestsClean: 0,
      chestsBlasted: 0,
      wallsBreached: 0,
      roomsDestroyed: 0,
      thiefCaught: 0,
      goldRecovered: 0,
      healsUsed: 0,
      trapsDisarmed: 0,
      itemsCrafted: 0,
      floor: 1,
    };
  }

  _createRootRing(parentMesh) {
    const ring = new THREE.Mesh(this._rootRingGeo, this._rootRingMat);
    ring.position.set(0, 0.045, 0);
    ring.visible = false;
    parentMesh.add(ring);
    return ring;
  }

  _triggerBanter(eventKey, speakerObj, extra = {}) {
    if (!this.banter) return;
    const meta = speakerMeta(speakerObj);
    this.banter.trigger(eventKey, speakerObj, { ...meta, ...extra });
  }

  _playBlastSfx(palette, radius) {
    if (palette === 'ember' && this.audio.playEmberBlast) {
      this.audio.playEmberBlast(Math.min(1.5, radius / 2.4));
    } else if (palette === 'cluster' && this.audio.playClusterPop) {
      this.audio.playClusterPop();
    } else if (palette === 'breach' && this.audio.playBreachBoom) {
      this.audio.playBreachBoom();
    } else if (palette === 'gas' && this.audio.playGasHiss) {
      this.audio.playGasHiss();
    } else {
      this.audio.playExplosion(Math.min(1.5, radius / 2.4));
    }
  }

  resetStats() {
    this.stats = this._emptyStats();
    this._carriedHeal = false;
    this._wardKits = 1;
    this._reagents = { sulfur: 2, moss: 2, iron: 1, aether: 1 };
    this._potionCharges = { ember: 0, cluster: 0, breach: 0, gas: 0 };
    if (this.player) {
      this.player.carriedHeal = false;
      this.player.wardKits = 1;
      this.player.overcharged = false;
      this.player.reagents = { sulfur: 2, moss: 2, iron: 1, aether: 1 };
      for (const id of POTION_IDS) {
        this.player.potions[id].cooldown = 0;
        this.player.potions[id].charges = 0;
      }
    }
    this.onHealChange?.(false);
    this.onReagentsChange?.(this._reagents, this._wardKits);
    this.onPotionsChange?.(this.getPotionsState());
  }

  getPotionsState() {
    const out = {};
    for (const id of POTION_IDS) {
      const pSlot = this.player?.potions?.[id];
      out[id] = {
        cooldown: pSlot ? pSlot.cooldown : 0,
        maxCooldown: POTION_SPECS[id].cooldown * (this.player?.overcharged ? 0.75 : 1.0),
        charges: pSlot ? pSlot.charges : (this._potionCharges[id] || 0),
      };
    }
    out.reagents = this.player ? { ...this.player.reagents } : { ...this._reagents };
    out.wardKits = this.player ? this.player.wardKits : this._wardKits;
    out.carriedHeal = this.player ? Boolean(this.player.carriedHeal) : this._carriedHeal;
    out.overcharged = Boolean(this.player?.overcharged);
    return out;
  }

  setCleanMode(flag) {
    this.cleanMode = flag;
    this.reticleGroup.visible = !flag;
    this.arcDots.forEach((d) => { d.visible = !flag; });
    if (this.hpBarsContainer) {
      this.hpBarsContainer.style.visibility = flag ? 'hidden' : '';
    }
  }

  getDashState() {
    const cd = this.player ? this.player.dashCooldown : 0;
    return {
      cooldown: cd,
      maxCooldown: 0.72,
      ready: cd <= 0,
    };
  }

  setHpBarsContainer(el) {
    if (this.hpBarsContainer && this.hpBarsContainer !== el) {
      this._clearHpBars();
    }
    this.hpBarsContainer = el || null;
  }

  _clearHpBars() {
    for (const rec of this._hpBarEls.values()) {
      rec.el.remove();
    }
    this._hpBarEls.clear();
  }

  _markVisitedAround(wx, wz) {
    const layout = this.dungeon.layout;
    if (!layout) return;
    const W = layout.W;
    const H = layout.H;
    const ptx = wx / 2.0 + W / 2 - 0.5;
    const ptz = wz / 2.0 + H / 2 - 0.5;
    const cx = Math.round(ptx);
    const cz = Math.round(ptz);
    for (let dz = -4; dz <= 4; dz++) {
      for (let dx = -4; dx <= 4; dx++) {
        if (Math.hypot(dx, dz) > 3.5) continue;
        const tx = cx + dx;
        const tz = cz + dz;
        if (tz < 0 || tz >= H || tx < 0 || tx >= W) continue;
        if (layout.tiles[tz][tx] > 0) {
          this.visitedTiles.add(`${tx},${tz}`);
          if (layout.exitTile && tx === layout.exitTile.tx && tz === layout.exitTile.tz) {
            this.exitDiscovered = true;
          }
        }
      }
    }
  }

  getMinimapData() {
    const layout = this.dungeon.layout;
    if (!layout || !this.player) return null;
    const W = layout.W;
    const H = layout.H;
    const toTile = (wx, wz) => ({
      tx: wx / 2.0 + W / 2 - 0.5,
      tz: wz / 2.0 + H / 2 - 0.5,
    });
    const pt = toTile(this.player.x, this.player.z);
    const thTile = this.thief && !this.thief.dead ? toTile(this.thief.x, this.thief.z) : null;
    const bTile = this.boss && !this.boss.dead ? toTile(this.boss.x, this.boss.z) : null;
    return {
      W,
      H,
      tiles: layout.tiles,
      visited: this.visitedTiles,
      player: { tx: pt.tx, tz: pt.tz, facing: this.player.facing },
      exit: layout.exitTile
        ? { tx: layout.exitTile.tx, tz: layout.exitTile.tz, discovered: this.exitDiscovered }
        : null,
      stations: this.tables.map((t) => toTile(t.x, t.z)),
      rooms: layout.rooms || [],
      thief: thTile
        ? { tx: thTile.tx, tz: thTile.tz, active: this.thief.active, lastStealTime: this.thief.lastStealTime || 0 }
        : null,
      boss: bTile ? { tx: bTile.tx, tz: bTile.tz, name: this.boss.name } : null,
    };
  }

  spawnFloor(layout) {
    const prevHp = this.player ? this.player.hp : 6;
    const prevCarriedHeal = this.player ? Boolean(this.player.carriedHeal) : this._carriedHeal;
    const prevWardKits = this.player ? this.player.wardKits : this._wardKits;
    const prevReagents = this.player ? { ...this.player.reagents } : { ...this._reagents };
    const prevCharges = { ...this._potionCharges };
    if (this.player?.potions) {
      for (const id of POTION_IDS) {
        prevCharges[id] = this.player.potions[id].charges;
      }
    }
    const hadPlayer = Boolean(this.player);

    this.clear();
    this.stats.floor = layout.floorNum || 1;
    this._portalBanterDone = false;
    this._nextSpeakerId = 1;
    const { toWorld } = layout;

    // 1. Player Alchemist
    const pSpawn = toWorld(layout.playerSpawn.tx, layout.playerSpawn.tz);
    const pMesh = this.assets.clone('alchemist');
    pMesh.position.set(pSpawn.x, 0, pSpawn.z);
    pMesh.add(this.effects.createContactShadow(0.50, 0.94));
    this.group.add(pMesh);

    this._carriedHeal = prevCarriedHeal;
    this._wardKits = prevWardKits;
    this._reagents = prevReagents;
    this._potionCharges = prevCharges;

    this.player = {
      mesh: pMesh,
      rig: findAnimRig(pMesh),
      rootRing: this._createRootRing(pMesh),
      speakerId: 0,
      x: pSpawn.x, z: pSpawn.z,
      facing: Math.PI * 0.5,
      radius: 0.42,
      height: 1.35,
      hp: hadPlayer ? Math.min(6, Math.max(4, prevHp + 1)) : 6,
      maxHp: 6,
      carriedHeal: prevCarriedHeal,
      wardKits: prevWardKits,
      overcharged: false,
      reagents: { ...prevReagents },
      potions: {
        ember: { cooldown: 0, charges: prevCharges.ember || 0 },
        cluster: { cooldown: 0, charges: prevCharges.cluster || 0 },
        breach: { cooldown: 0, charges: prevCharges.breach || 0 },
        gas: { cooldown: 0, charges: prevCharges.gas || 0 },
      },
      speed: 6.4,
      invuln: 0,
      rootedTimer: 0,
      dashTimer: 0,
      dashCooldown: 0,
      dashDirX: 0, dashDirZ: 0,
      throwCooldown: 0,
      throwAnim: 0,
      walkPhase: 0,
      moving: false,
    };
    this.onHealChange?.(this.player.carriedHeal);
    this.onReagentsChange?.(this.player.reagents, this.player.wardKits);
    this.onPotionsChange?.(this.getPotionsState());

    // 2. Destructible Terracotta Urns
    (layout.urns || []).forEach((u, idx) => {
      const p = toWorld(u.tx, u.tz);
      const m = this.assets.clone(u.type);
      m.position.set(p.x, 0, p.z);
      m.rotation.y = u.type === 'urn_tall' ? 0.28 + (idx % 2) * 0.35 : (idx * 1.17) % (Math.PI * 2);
      m.add(this.effects.createContactShadow(0.46, 0.94));
      this.group.add(m);
      this.urns.push({ mesh: m, x: p.x, z: p.z, type: u.type, hp: 20, radius: 0.36, broken: false });
    });

    // 3. Treasure Chests (hollow cavity, separate Lid & Padlock nodes!)
    for (const c of (layout.chests || [])) {
      const p = toWorld(c.tx, c.tz);
      const m = this.assets.clone(c.type);
      m.position.set(p.x, 0, p.z);
      m.rotation.y = c.rotY || 0;
      m.add(this.effects.createContactShadow(0.68, 0.94));
      this.group.add(m);
      const innerGlow = this.effects.createGlowPool(0xffd24a, 0.52, 0.0);
      innerGlow.position.set(0, 0.44, 0);
      m.add(innerGlow);
      this.chests.push({
        mesh: m,
        lid: m.getObjectByName('Lid') || findNode(m, 'Lid'),
        padlock: m.getObjectByName('Padlock') || findNode(m, 'Padlock'),
        innerGlow,
        x: p.x, z: p.z,
        type: c.type,
        hp: c.type === 'chest_gilded' ? 36 : 24,
        radius: 0.54,
        opened: false,
        wobble: 0,
        lidAnim: 0,
        lidDuration: 0.30,
        lidAnimating: false,
        lidTarget: -1.95,
      });
    }

    // 4. Volatile Powder Kegs
    for (const k of (layout.kegs || [])) {
      const p = toWorld(k.tx, k.tz);
      const m = this.assets.clone('powder_keg');
      m.position.set(p.x, 0, p.z);
      m.add(this.effects.createContactShadow(0.46, 0.94));
      this.group.add(m);
      this.kegs.push({ mesh: m, x: p.x, z: p.z, hp: 15, radius: 0.42, blown: false });
    }

    // 5. Low Cover Blockers (sarcophagus & brazier — throw-over cover!)
    for (const b of (layout.blockers || [])) {
      const p = toWorld(b.tx, b.tz);
      const type = b.type === 'brazier' ? 'brazier' : 'sarcophagus';
      const m = this.assets.clone(type);
      m.position.set(p.x, 0, p.z);
      m.rotation.y = b.rotY || 0;
      const radius = type === 'brazier' ? 0.48 : 0.72;
      m.add(this.effects.createContactShadow(radius * 1.18, 0.90));
      let emberCore = null;
      let glow = null;
      if (type === 'brazier') {
        emberCore = findNode(m, 'EmberCore');
        glow = this.effects.createGlowPool(0xff6e1c, 0.95, 0.36);
        glow.position.set(0, 0.04, 0);
        m.add(glow);
      }
      this.group.add(m);
      this.blockers.push({ mesh: m, type, x: p.x, z: p.z, radius, emberCore, glow, phase: Math.random() * 10 });
    }

    // 6. Indestructible Alchemy Stations (crafting benches!)
    for (const tb of (layout.tables || [])) {
      const p = toWorld(tb.tx, tb.tz);
      const m = this.assets.clone('alchemy_table');
      m.position.set(p.x, 0, p.z);
      m.rotation.y = tb.rotY || 0;
      m.add(this.effects.createContactShadow(0.88, 0.58));
      for (const sx of [-0.56, 0.56]) {
        for (const sz of [-0.24, 0.24]) {
          const legAo = this.effects.createContactShadow(0.22, 0.94);
          legAo.position.set(sx, 0.024, sz);
          m.add(legAo);
        }
      }
      const flaskPools = [
        [-0.40, 0.06, 0xff8a22],
        [-0.14, -0.08, 0x2ce062],
        [0.18, 0.04, 0xb842ff],
      ];
      for (const [fx, fz, col] of flaskPools) {
        const pool = this.effects.createGlowPool(col, 0.22, 0.56);
        pool.position.set(fx, 0.742, fz);
        m.add(pool);
      }
      const benchGlow = this.effects.createGlowPool(0x7be0ff, 0.95, 0.16);
      benchGlow.position.set(0, 0.03, 0);
      m.add(benchGlow);
      this.group.add(m);
      this.tables.push({ mesh: m, x: p.x, z: p.z, radius: 0.72, glow: benchGlow, freeRefreshUsed: false });
    }

    // 7. One Healing Potion Per Floor
    if (layout.healingPotion) {
      const hpPos = toWorld(layout.healingPotion.tx, layout.healingPotion.tz);
      const hMesh = this.assets.clone('potion_heal');
      hMesh.position.set(hpPos.x, 0.08, hpPos.z);
      hMesh.add(this.effects.createContactShadow(0.38, 0.84));
      const glow = this.effects.createGlowPool(0xff4f7b, 0.52, 0.58);
      glow.position.set(0, 0.02, 0);
      hMesh.add(glow);
      this.group.add(hMesh);
      this.healingPotion = { mesh: hMesh, glow, x: hpPos.x, z: hpPos.z, picked: false };
    }

    // 8. Extra Potion Charge Pickups
    for (const pk of (layout.potionPickups || [])) {
      const pid = POTION_SPECS[pk.type] ? pk.type : 'ember';
      const spec = POTION_SPECS[pid];
      const pos = toWorld(pk.tx, pk.tz);
      const mesh = this.assets.clone(spec.slug);
      mesh.scale.setScalar(0.92);
      mesh.position.set(pos.x, 0.12, pos.z);
      mesh.add(this.effects.createContactShadow(0.32, 0.78));
      const glow = this.effects.createGlowPool(spec.color, 0.44, 0.46);
      glow.position.set(0, 0.02, 0);
      mesh.add(glow);
      this.group.add(mesh);
      this.potionPickups.push({ mesh, glow, type: pid, x: pos.x, z: pos.z, picked: false, phase: Math.random() * 6 });
    }

    // 8b. Thematic 3D Floor Reagent Pickups
    for (const rk of (layout.reagentPickups || [])) {
      const kind = REAGENT_META[rk.kind] ? rk.kind : 'sulfur';
      const meta = REAGENT_META[kind];
      const pos = toWorld(rk.tx, rk.tz);
      const mesh = this.assets.clone(meta.slug);
      mesh.scale.setScalar(1.08);
      mesh.position.set(pos.x, 0.12, pos.z);
      mesh.add(this.effects.createContactShadow(0.32, 0.80));
      const glow = this.effects.createGlowPool(meta.color, 0.44, 0.50);
      glow.position.set(0, 0.02, 0);
      mesh.add(glow);
      this.group.add(mesh);
      this.reagentPickups.push({ mesh, glow, kind, x: pos.x, z: pos.z, picked: false, phase: Math.random() * 6 });
    }

    // 9. Traps (Spikes, Flame Vent, Goo Basin, Pentagram)
    this.traps.spawn(layout.traps || [], toWorld);

    // 10. Goblins (3 claymation archetypes with patrol AI!)
    for (const g of (layout.goblins || [])) {
      const p = toWorld(g.tx, g.tz);
      const m = this.assets.clone(g.type);
      m.position.set(p.x, 0, p.z);
      const isBrute = g.type === 'goblin_brute';
      m.add(this.effects.createContactShadow(isBrute ? 0.64 : 0.48, 0.94));
      this.group.add(m);

      const patrolWorld = Array.isArray(g.patrol) && g.patrol.length > 0
        ? g.patrol.map((pt) => toWorld(pt.tx, pt.tz))
        : [{ x: p.x, z: p.z }];

      this.goblins.push({
        mesh: m,
        rig: findAnimRig(m),
        rootRing: this._createRootRing(m),
        speakerId: this._nextSpeakerId++,
        x: p.x, z: p.z,
        homeX: p.x, homeZ: p.z,
        type: g.type,
        hp: isBrute ? 85 : (g.type === 'goblin_bomber' ? 36 : 40),
        maxHp: isBrute ? 85 : (g.type === 'goblin_bomber' ? 36 : 40),
        radius: isBrute ? 0.52 : 0.36,
        height: isBrute ? 1.55 : 1.15,
        speed: isBrute ? 2.1 : (g.type === 'goblin_bomber' ? 3.1 : 2.85),
        facing: -Math.PI * 0.5,
        phase: Math.random() * 10,
        attackCooldown: 1.5 + Math.random() * 1.5,
        hurtTimer: 0,
        rootedTimer: 0,
        vx: 0, vz: 0,
        dead: false,
        aiState: 'patrol',
        patrol: patrolWorld,
        patrolIdx: 0,
        waitTimer: Math.random() * 1.2,
        loseSightTimer: 0,
        alertTimer: 0,
        hopTimer: 0,
        panicCooldown: 0,
        patrolBanterTimer: 4.5 + Math.random() * 9.0,
      });
    }

    // 11. Lone Goblin Thief
    if (layout.thief) {
      const tp = toWorld(layout.thief.tx, layout.thief.tz);
      const tMesh = this.assets.clone('goblin_thief');
      tMesh.position.set(tp.x, 0, tp.z);
      tMesh.add(this.effects.createContactShadow(0.46, 0.92));
      this.group.add(tMesh);

      const lootBag = findNode(tMesh, 'LootBag');
      const patrolWorld = Array.isArray(layout.thief.patrol) && layout.thief.patrol.length > 0
        ? layout.thief.patrol.map((pt) => toWorld(pt.tx, pt.tz))
        : [{ x: tp.x, z: tp.z }];

      this.thief = {
        mesh: tMesh,
        rig: findAnimRig(tMesh),
        rootRing: this._createRootRing(tMesh),
        speakerId: this._nextSpeakerId++,
        lootBag,
        lootBagBaseScale: lootBag ? lootBag.scale.clone() : new THREE.Vector3(1, 1, 1),
        x: tp.x, z: tp.z,
        type: 'goblin_thief',
        isThief: true,
        hp: 48,
        maxHp: 48,
        radius: 0.36,
        height: 1.05,
        speed: 4.9,
        facing: Math.PI * 0.5,
        phase: Math.random() * 10,
        hurtTimer: 0,
        rootedTimer: 0,
        vx: 0, vz: 0,
        dead: false,
        active: false,
        stolenLoot: [
          { kind: 'coin', value: 10 },
          { kind: 'coin', value: 10 },
        ],
        patrol: patrolWorld,
        patrolIdx: 0,
        waitTimer: 0,
        fleeCooldown: 0,
        stealBanterCooldown: 0,
      };
      this._updateThiefBagScale();
    }

    // 12. Kiln Overseer Mini-Boss (every 3rd floor!)
    if (layout.boss) {
      const bp = toWorld(layout.boss.tx, layout.boss.tz);
      const bMesh = this.assets.clone(layout.boss.type || 'boss_kiln_golem');
      bMesh.position.set(bp.x, 0, bp.z);
      bMesh.add(this.effects.createContactShadow(0.95, 0.94));
      const slamRing = new THREE.Mesh(this._bossSlamGeo, this._bossSlamMat);
      slamRing.position.set(0, 0.05, 0);
      slamRing.visible = false;
      bMesh.add(slamRing);
      this.group.add(bMesh);

      const patrolWorld = Array.isArray(layout.boss.patrol) && layout.boss.patrol.length > 0
        ? layout.boss.patrol.map((pt) => toWorld(pt.tx, pt.tz))
        : [{ x: bp.x, z: bp.z }];
      const bHp = 260 + (layout.floorNum || 3) * 30;
      this.boss = {
        mesh: bMesh,
        rig: findAnimRig(bMesh),
        rootRing: this._createRootRing(bMesh),
        slamRing,
        speakerId: this._nextSpeakerId++,
        x: bp.x, z: bp.z,
        homeX: bp.x, homeZ: bp.z,
        type: layout.boss.type || 'boss_kiln_golem',
        name: layout.boss.name || 'Kiln Overseer',
        isBoss: true,
        hp: bHp,
        maxHp: bHp,
        radius: 0.85,
        height: 2.05,
        speed: 2.3,
        facing: -Math.PI * 0.5,
        phase: 0,
        hurtTimer: 0,
        rootedTimer: 0,
        vx: 0, vz: 0,
        dead: false,
        spotted: false,
        aiState: 'patrol',
        patrol: patrolWorld,
        patrolIdx: 0,
        slamTimer: 4.5,
        slamWindup: 0,
      };
    }

    this._markVisitedAround(pSpawn.x, pSpawn.z);

    this.aimPos.set(pSpawn.x + 4.0, 0, pSpawn.z);
    this.nearestInteractChest = null;
    this.nearestInteractStation = null;
    this.nearestInteractTrap = null;
    this.nearestInteractTarget = null;
    this.onInteractPrompt?.(null);
  }

  _updateThiefBagScale() {
    if (!this.thief || !this.thief.lootBag) return;
    const factor = 1 + Math.min(0.85, this.thief.stolenLoot.length * 0.06);
    this.thief.lootBag.scale.copy(this.thief.lootBagBaseScale).multiplyScalar(factor);
  }

  _schedule(fn, ms) {
    const id = setTimeout(() => {
      const idx = this._pendingTimers.indexOf(id);
      if (idx !== -1) this._pendingTimers.splice(idx, 1);
      fn();
    }, ms);
    this._pendingTimers.push(id);
  }

  _openChestRecord(c, isBlast = false) {
    if (!c || c.opened) return false;
    c.opened = true;
    if (c.padlock) c.padlock.visible = false;
    c.lidAnimating = true;
    c.lidAnim = 0;
    c.lidDuration = isBlast ? 0.16 : 0.30;
    c.lidTarget = isBlast ? -2.10 : -1.95;
    c.wobble = isBlast ? 0.28 : 0.16;
    if (c.innerGlow) c.innerGlow.material.opacity = isBlast ? 0.34 : 0.56;

    const isGilded = c.type === 'chest_gilded';
    if (isBlast) {
      this._tmpVec.set(c.x, 0.6, c.z);
      this.effects.spawnDebris('chest_plank', this._tmpVec, 3, 5.8);
      this.spawnLoot(c.x, c.z, isGilded ? 5 : 3, isGilded ? 1 : 0, 2.7);
      this._tmpVec.set(c.x, 1.5, c.z);
      this.effects.spawnPopup('BLASTED OPEN!', this._tmpVec, '#ffae52');
      this.stats.chestsOpened++;
      this.stats.chestsBlasted++;
      this._triggerBanter('chest_blast', this.player);
    } else {
      this.audio.playChestClasp?.();
      this.spawnLoot(c.x, c.z, isGilded ? 8 : 5, isGilded ? 2 : 0, 0.9);
      if (isGilded) {
        this._spawnSingleLoot(c.x, c.z, 'aether', 1, 1.0);
        this._spawnSingleLoot(c.x, c.z, 'iron', 1, 1.1);
      } else {
        this._spawnSingleLoot(c.x, c.z, Math.random() < 0.5 ? 'moss' : 'iron', 1, 1.0);
      }
      this._tmpVec.set(c.x, 1.5, c.z);
      this.effects.spawnPopup('TREASURE FOUND!', this._tmpVec, '#ffe680');
      this.stats.chestsOpened++;
      this.stats.chestsClean++;
      this._triggerBanter('chest_clean', this.player);
    }
    this.audio.playChestOpen();
    return true;
  }

  openNearestChest() {
    return this.interactChest();
  }

  interactChest() {
    const c = this.nearestInteractChest;
    if (!c || c.opened || !this.player) return false;
    this._openChestRecord(c, false);
    this.nearestInteractChest = null;
    this.nearestInteractTarget = null;
    this.onInteractPrompt?.(null);
    return true;
  }

  useCarriedHeal() {
    if (!this.player || !this.player.carriedHeal || this.player.hp >= this.player.maxHp) {
      return false;
    }
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + 3);
    this.player.carriedHeal = false;
    this._carriedHeal = false;
    this.stats.healsUsed++;

    this.audio.playHeal?.();
    this._tmpVec.set(this.player.x, 0.5, this.player.z);
    this.effects.spawnHealSparkles(this._tmpVec);
    this._tmpVec.set(this.player.x, 1.65, this.player.z);
    this.effects.spawnPopup('+3 VIT! HEALED', this._tmpVec, '#ff8fb1');

    this._triggerBanter('heal_drink', this.player);
    this.onPlayerHit?.(this.player.hp);
    this.onHealChange?.(false);
    this.onPotionsChange?.(this.getPotionsState());
    return true;
  }

  useWardKit() {
    if (!this.player || this.player.wardKits <= 0) return false;
    const count = this.traps.disarmInRadius(this.player.x, this.player.z, 3.2);
    if (count <= 0) {
      this._tmpVec.set(this.player.x, 1.55, this.player.z);
      this.effects.spawnPopup('NO TRAPS IN RANGE', this._tmpVec, '#a9c7d4');
      return false;
    }
    this.player.wardKits--;
    this._wardKits = this.player.wardKits;
    this.stats.trapsDisarmed += count;
    this._triggerBanter('trap_disarm', this.player, { count });
    this.onReagentsChange?.(this.player.reagents, this.player.wardKits);
    this.onPotionsChange?.(this.getPotionsState());
    return true;
  }

  refreshPotionTimers(station = null) {
    if (!this.player) return false;
    const st = station || this.nearestInteractStation;
    const isFree = Boolean(st && !st.freeRefreshUsed);
    if (isFree) {
      st.freeRefreshUsed = true;
    } else if (this.player.reagents.sulfur >= 1) {
      this.player.reagents.sulfur -= 1;
      this._reagents = { ...this.player.reagents };
    } else if (this.player.reagents.iron >= 1) {
      this.player.reagents.iron -= 1;
      this._reagents = { ...this.player.reagents };
    } else {
      return false;
    }
    for (const id of POTION_IDS) {
      this.player.potions[id].cooldown = 0;
    }
    this.audio.playCraft?.();
    this._tmpVec.set(this.player.x, 1.6, this.player.z);
    this.effects.spawnPopup(isFree ? 'FREE FLASK REFRESH!' : 'FLASKS REFRESHED!', this._tmpVec, '#8ef5ff');
    this._triggerBanter('alchemy_craft', this.player);
    this.onReagentsChange?.(this.player.reagents, this.player.wardKits);
    this.onPotionsChange?.(this.getPotionsState());
    return true;
  }

  _canAffordCost(cost) {
    if (!this.player) return false;
    for (const [k, amt] of Object.entries(cost)) {
      if (k === 'gold') {
        if (this.stats.coins < amt) return false;
      } else if ((this.player.reagents[k] || 0) < amt) {
        return false;
      }
    }
    return true;
  }

  _spendCost(cost) {
    for (const [k, amt] of Object.entries(cost)) {
      if (k === 'gold') {
        this.stats.coins -= amt;
      } else {
        this.player.reagents[k] = (this.player.reagents[k] || 0) - amt;
      }
    }
    this._reagents = { ...this.player.reagents };
  }

  craftRecipe(recipeId) {
    if (!this.player) return false;
    const recipe = CRAFT_RECIPES.find((r) => r.id === recipeId);
    if (!recipe) return false;
    if (!this._canAffordCost(recipe.cost)) return false;

    if (recipeId === 'overcharge' && this.player.overcharged) return false;
    if (recipeId === 'heal_elixir' && this.player.carriedHeal && this.player.hp >= this.player.maxHp) return false;

    this._spendCost(recipe.cost);
    this.stats.itemsCrafted++;
    this.audio.playCraft?.();

    let popupMsg = recipe.name;
    let popupCol = '#ffe07d';

    if (recipeId === 'ember_pack') {
      this.player.potions.ember.charges += 2;
      this._potionCharges.ember = this.player.potions.ember.charges;
      popupMsg = '+2 EMBER CHARGES';
    } else if (recipeId === 'cluster_pack') {
      this.player.potions.cluster.charges += 2;
      this._potionCharges.cluster = this.player.potions.cluster.charges;
      popupMsg = '+2 CLUSTER CHARGES';
    } else if (recipeId === 'breach_charge') {
      this.player.potions.breach.charges += 1;
      this._potionCharges.breach = this.player.potions.breach.charges;
      popupMsg = '+1 BREACH CHARGE';
    } else if (recipeId === 'gas_pack') {
      this.player.potions.gas.charges += 2;
      this._potionCharges.gas = this.player.potions.gas.charges;
      popupMsg = '+2 GAS CHARGES';
    } else if (recipeId === 'ward_kit') {
      this.player.wardKits += 1;
      this._wardKits = this.player.wardKits;
      popupMsg = '+1 WARD KIT [6]';
      popupCol = '#8ef5ff';
    } else if (recipeId === 'heal_elixir') {
      if (!this.player.carriedHeal) {
        this.player.carriedHeal = true;
        this._carriedHeal = true;
        popupMsg = '+1 HEAL ELIXIR [5]';
        popupCol = '#ff9ec2';
        this.onHealChange?.(true);
      } else {
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + 3);
        this.stats.healsUsed++;
        this._tmpVec.set(this.player.x, 0.5, this.player.z);
        this.effects.spawnHealSparkles(this._tmpVec);
        popupMsg = '+3 VIT! BREWED';
        popupCol = '#ff8fb1';
        this.onPlayerHit?.(this.player.hp);
      }
    } else if (recipeId === 'overcharge') {
      this.player.overcharged = true;
      popupMsg = 'KILN OVERCHARGE!';
      popupCol = '#ffae42';
      this._tmpVec.set(this.player.x, 0.55, this.player.z);
      this.effects.spawnHealSparkles(this._tmpVec, 12);
    } else if (recipeId === 'transmute_gold') {
      let lowest = REAGENT_KEYS[0];
      let lowestVal = this.player.reagents[lowest] ?? 0;
      for (const rk of REAGENT_KEYS) {
        const v = this.player.reagents[rk] ?? 0;
        if (v < lowestVal) {
          lowestVal = v;
          lowest = rk;
        }
      }
      this.player.reagents[lowest] = lowestVal + 1;
      this._reagents = { ...this.player.reagents };
      popupMsg = `+1 ${REAGENT_META[lowest].label}!`;
      popupCol = REAGENT_META[lowest].popupColor;
    }

    this._tmpVec.set(this.player.x, 1.6, this.player.z);
    this.effects.spawnPopup(popupMsg, this._tmpVec, popupCol);
    this._triggerBanter('alchemy_craft', this.player);
    this.onReagentsChange?.(this.player.reagents, this.player.wardKits);
    this.onPotionsChange?.(this.getPotionsState());
    return true;
  }

  craftPotionCharge(potionId) {
    const map = {
      ember: 'ember_pack',
      cluster: 'cluster_pack',
      breach: 'breach_charge',
      gas: 'gas_pack',
    };
    return this.craftRecipe(map[potionId] || '');
  }

  craftWardKit() {
    return this.craftRecipe('ward_kit');
  }

  craftHealElixir() {
    return this.craftRecipe('heal_elixir');
  }

  _tryPlayerThrow(potionId) {
    if (!this.player) return false;
    const spec = POTION_SPECS[potionId];
    const slot = this.player.potions[potionId];
    if (!spec || !slot) return false;

    if (slot.cooldown <= 0) {
      slot.cooldown = spec.cooldown * (this.player.overcharged ? 0.75 : 1.0);
    } else if (slot.charges > 0) {
      slot.charges--;
      this._potionCharges[potionId] = slot.charges;
      this.audio.playChargeBypass?.();
      this._tmpVec.set(this.player.x, 1.65, this.player.z);
      this.effects.spawnPopup('CHARGE USED!', this._tmpVec, '#ffe680');
    } else {
      if (this._deniedCooldown <= 0) {
        this._deniedCooldown = 0.25;
        this.audio.playPotionCooldownDenied?.();
      }
      return false;
    }

    this.spawnProjectile(this.player.x, this.player.z, 1.05, this.aimPos.x, this.aimPos.z, potionId, false);
    this.player.throwCooldown = 0.20; // tiny global throw cadence gate
    this.player.throwAnim = 0.25;
    this.onPotionsChange?.(this.getPotionsState());
    return true;
  }

  throwPotion(targetX, targetZ, potionId = 'ember', isEnemy = false) {
    const startX = isEnemy ? targetX : this.player.x;
    const startZ = isEnemy ? targetZ : this.player.z;
    return this.spawnProjectile(startX, startZ, 1.05, targetX, targetZ, potionId, isEnemy);
  }

  spawnProjectile(sx, sz, sy, tx, tz, potionId = 'ember', isEnemy = false, customFlight = null, customArc = null, isClusterChild = false) {
    const spec = POTION_SPECS[potionId] || POTION_SPECS.ember;
    const dx = tx - sx;
    const dz = tz - sz;
    const dist = Math.hypot(dx, dz);
    const maxRange = isEnemy ? 7.0 : spec.maxRange;
    let ex = tx;
    let ez = tz;
    if (dist > maxRange && !isClusterChild) {
      ex = sx + (dx / dist) * maxRange;
      ez = sz + (dz / dist) * maxRange;
    }

    const effectiveSpec = customFlight || customArc
      ? { ...spec, flight: customFlight || spec.flight, arc: customArc || spec.arc }
      : spec;
    const launch = computeBallisticLaunch(sx, sy, sz, ex, ez, effectiveSpec);

    const m = this.assets.clone(isEnemy ? 'potion_ember' : spec.slug);
    m.scale.setScalar(isClusterChild ? 0.72 : (isEnemy ? 0.85 : 1.05));
    m.position.set(sx, sy, sz);
    this.group.add(m);

    this.projectiles.push({
      mesh: m,
      x: sx, y: sy, z: sz,
      vx: launch.vx, vy: launch.vy, vz: launch.vz,
      gravity: launch.gravity,
      ex, ez,
      bounces: 0,
      age: 0,
      maxAge: Math.max(2.6, launch.flight * 3.0),
      potionId,
      spec,
      isEnemy,
      isClusterChild,
    });
    if (!isClusterChild) this.audio.playThrow();
  }

  _spawnGasCloud(x, z) {
    const glow = this.effects.createGlowPool(0x9eff2a, 2.85, 0.34);
    glow.position.set(x, 0.045, z);
    this.scene.add(glow);
    this.gasClouds.push({
      x, z,
      radius: 3.0,
      life: 6.5,
      maxLife: 6.5,
      puffTimer: 0,
      dmgTimer: 0.25,
      playerDmgTimer: 0.9,
      ignited: false,
      glow,
    });
    this.traps.snuffFlameAt(x, z, 3.0);
    this._triggerBanter('gas_cloud', this.player);
  }

  _igniteGasCloudsNear(x, z, radius, cause = 'fire') {
    const toIgnite = [];
    for (const c of this.gasClouds) {
      if (c.ignited) continue;
      if (Math.hypot(c.x - x, c.z - z) <= c.radius + radius) {
        c.ignited = true;
        toIgnite.push(c);
      }
    }
    for (const c of toIgnite) {
      this.audio.playGasIgnite?.();
      this._tmpVec.set(c.x, 1.65, c.z);
      this.effects.spawnPopup('GAS IGNITED!', this._tmpVec, '#ffaa38');
      this._triggerBanter('gas_ignite', this.player, { cause });
      this.detonateAt(c.x, c.z, 3.8, 48, 'ember', false, false);
    }
  }

  _igniteKegsAt(x, z, radius) {
    const r2 = radius * radius;
    for (const k of this.kegs) {
      if (k.blown) continue;
      if ((k.x - x) ** 2 + (k.z - z) ** 2 <= r2) {
        k.blown = true;
        this.group.remove(k.mesh);
        this._tmpVec.set(k.x, 0.5, k.z);
        this.effects.spawnDebris('chest_plank', this._tmpVec, 5, 7.2);
        const kx = k.x;
        const kz = k.z;
        this._spawnSingleLoot(kx, kz, 'sulfur', 1, 1.5);
        this._schedule(() => {
          this.detonateAt(kx, kz, 3.8, 65, 'ember', true, false);
        }, 70);
      }
    }
  }

  _alertGoblin(g, srcX, srcZ, propagate = true) {
    if (!g || g.dead || g.isThief) return;
    if (g.aiState === 'chase' || g.aiState === 'alert') {
      g.loseSightTimer = 0;
      return;
    }
    g.aiState = 'alert';
    g.alertTimer = 0.42;
    g.hopTimer = 0.30;
    g.loseSightTimer = 0;
    g.facing = Math.atan2(srcX - g.x, srcZ - g.z);
    this._tmpVec.set(g.x, g.height + 0.35, g.z);
    this.effects.spawnPopup('!', this._tmpVec, '#ffe066');
    this._triggerBanter('goblin_spot', g);

    if (propagate) {
      for (const other of this.goblins) {
        if (other === g || other.dead) continue;
        const d = Math.hypot(other.x - g.x, other.z - g.z);
        if (d <= 5.0) {
          this._alertGoblin(other, srcX, srcZ, false);
        }
      }
    }
  }

  _rootEntity(entity, duration = 5.0) {
    if (!entity || entity.dead) return;
    entity.rootedTimer = Math.max(entity.rootedTimer || 0, duration);
    if (entity === this.player) {
      entity.dashTimer = 0;
    }
    this._tmpVec.set(entity.x, (entity.height || 1.2) + 0.35, entity.z);
    this.effects.spawnPopup('ROOTED!', this._tmpVec, '#ff5c93');
    this._triggerBanter('pentagram_root', entity);
  }

  detonateAt(x, z, radius, dmg, palette = 'ember', isBreach = false, isEnemy = false, selfDmgOverride = null) {
    this._tmpVec.set(x, 0.25, z);
    this.effects.spawnExplosion(this._tmpVec, radius, palette, this.lighting.flashLight);
    this._playBlastSfx(palette, radius);

    // Notify traps (Ember->goo, Gas->flame, Breach->spikes/pentagram, Cluster->pentagram)
    this.traps.onExplosionAt(x, z, radius, palette);

    // Ignite Gas Clouds if Ember explosion overlaps!
    if (palette === 'ember') {
      this._igniteGasCloudsNear(x, z, radius, 'ember');
    }

    const r2 = (radius + 0.55) ** 2;
    let killsThisBlast = 0;

    // 1. Blast Urns (small chance to drop reagent crystal too!)
    for (const u of this.urns) {
      if (u.broken) continue;
      if ((u.x - x) ** 2 + (u.z - z) ** 2 <= r2) {
        u.hp -= dmg;
        if (u.hp <= 0) {
          u.broken = true;
          this.group.remove(u.mesh);
          this.stats.urnsBroken++;
          this._tmpVec.set(u.x, 0.45, u.z);
          this.effects.spawnDebris('urn_shard_a', this._tmpVec, 4, 5.5);
          this.effects.spawnDebris('urn_shard_b', this._tmpVec, 3, 6.2);
          this.spawnLoot(u.x, u.z, u.type === 'urn_sealed' ? 2 : 1, u.type === 'urn_sealed' ? 1 : 0);
          if (Math.random() < 0.28) {
            this._spawnSingleLoot(u.x, u.z, Math.random() < 0.5 ? 'sulfur' : 'moss', 1, 1.3);
          }
          this.audio.playUrnBreak();
        }
      }
    }

    // 2. Blast Treasure Chests (~70% loot flung wider across the floor!)
    for (const c of this.chests) {
      if (c.opened) continue;
      if ((c.x - x) ** 2 + (c.z - z) ** 2 <= r2) {
        c.hp -= dmg;
        c.wobble = 0.28;
        if (c.hp <= 0) {
          this._openChestRecord(c, true);
        }
      }
    }

    // 3. Alchemy Tables are INDESTRUCTIBLE now (crafting stations always remain available!)

    // 4. Chain-detonate Powder Kegs!
    this._igniteKegsAt(x, z, radius + 0.5);

    // 5. Blast Cracked Breach Walls!
    for (const cw of this.dungeon.crackedWalls) {
      if (cw.destroyed) continue;
      if ((cw.x - x) ** 2 + (cw.z - z) ** 2 <= (radius + cw.radius) ** 2) {
        const broke = this.dungeon.damageCrackedWall(cw, dmg, isBreach);
        if (broke) {
          this.stats.wallsBreached++;
          this._triggerBanter('wall_breach', this.player);
        }
      }
    }

    // 6. Blast Volatile Load-Bearing Keystone Pillars -> BLOW UP THE ENTIRE ROOM!
    for (const ks of this.dungeon.keystones) {
      if (ks.destroyed) continue;
      if ((ks.x - x) ** 2 + (ks.z - z) ** 2 <= (radius + ks.radius) ** 2) {
        this.dungeon.damageKeystone(ks, dmg, isBreach, (room, center) => {
          this.stats.roomsDestroyed++;
          if (this.onToast) this.onToast(`ROOM DEMOLISHED! ${room.name.toUpperCase()}`);
          this._triggerBanter('room_demo', this.player, { roomName: room.name });
          const { toWorld } = this.dungeon.layout;
          const p0 = toWorld(room.x0, room.z0);
          const p1 = toWorld(room.x1, room.z1);
          const inRoom = (ex, ez) => ex >= p0.x - 1.5 && ex <= p1.x + 1.5 && ez >= p0.z - 1.5 && ez <= p1.z + 1.5;
          for (const g of this.goblins) {
            if (!g.dead && inRoom(g.x, g.z)) {
              if (this.damageGoblin(g, 999, g.x - center.x, g.z - center.z)) killsThisBlast++;
            }
          }
          if (this.thief && !this.thief.dead && inRoom(this.thief.x, this.thief.z)) {
            if (this.damageGoblin(this.thief, 999, this.thief.x - center.x, this.thief.z - center.z)) killsThisBlast++;
          }
          if (this.boss && !this.boss.dead && inRoom(this.boss.x, this.boss.z)) {
            if (this.damageGoblin(this.boss, 180, this.boss.x - center.x, this.boss.z - center.z)) killsThisBlast++;
          }
          for (const u of this.urns) {
            if (!u.broken && inRoom(u.x, u.z)) {
              u.broken = true;
              this.group.remove(u.mesh);
              this.stats.urnsBroken++;
              this.spawnLoot(u.x, u.z, 2, 0);
            }
          }
          this.spawnLoot(center.x, center.z, 8, 1);
          this._spawnSingleLoot(center.x, center.z, 'aether', 1, 2.0);
          this._spawnSingleLoot(center.x, center.z, 'sulfur', 1, 1.9);
        });
      }
    }

    // 7. Alert goblins hearing explosion within 9.5m
    for (const g of this.goblins) {
      if (g.dead) continue;
      if (Math.hypot(g.x - x, g.z - z) <= 9.5) {
        this._alertGoblin(g, x, z, true);
      }
    }

    // 8. Damage & Knockback Goblins (enemy blasts deal 0.85x friendly fire!)
    for (const g of this.goblins) {
      if (g.dead) continue;
      const dx = g.x - x;
      const dz = g.z - z;
      const d = Math.hypot(dx, dz);
      if (d <= radius + g.radius + 0.35) {
        if (this.damageGoblin(g, isEnemy ? dmg * 0.85 : dmg, dx, dz)) killsThisBlast++;
      }
    }

    // 9. Damage & Knockback Lone Goblin Thief
    if (this.thief && !this.thief.dead) {
      const dx = this.thief.x - x;
      const dz = this.thief.z - z;
      const d = Math.hypot(dx, dz);
      if (d <= radius + this.thief.radius + 0.35) {
        if (this.damageGoblin(this.thief, isEnemy ? dmg * 0.85 : dmg, dx, dz)) killsThisBlast++;
      }
    }

    // 9b. Damage & Knockback Kiln Overseer Boss
    if (this.boss && !this.boss.dead && !isEnemy) {
      const dx = this.boss.x - x;
      const dz = this.boss.z - z;
      const d = Math.hypot(dx, dz);
      if (d <= radius + this.boss.radius + 0.35) {
        if (this.damageGoblin(this.boss, dmg, dx, dz)) killsThisBlast++;
      }
    }

    if (killsThisBlast >= 2) {
      this._triggerBanter('multi_kill', this.player, { count: killsThisBlast });
    }

    // 10. Damage Player (FRIENDLY FIRE from own blasts AND enemy blasts!)
    if (this.player && this.player.invuln <= 0 && this.player.dashTimer <= 0) {
      const pd = Math.hypot(this.player.x - x, this.player.z - z);
      const hitRad = isEnemy ? radius * 0.88 : radius * 0.85;
      if (pd < hitRad) {
        if (isEnemy) {
          this.hurtPlayer(1);
        } else {
          const selfDmg = selfDmgOverride !== null
            ? selfDmgOverride
            : (POTION_SPECS[palette]?.selfDmg ?? 1);
          if (selfDmg > 0) {
            this.hurtPlayer(selfDmg, false, true);
          }
        }
      }
    }
  }

  damageGoblin(g, dmg, kx, kz) {
    if (!g || g.dead) return false;
    g.hp -= dmg;
    g.hurtTimer = 0.22;
    const len = Math.max(0.1, Math.hypot(kx, kz));
    g.vx += (kx / len) * 6.5;
    g.vz += (kz / len) * 6.5;

    if (g.isBoss) {
      if (!g.spotted) {
        g.spotted = true;
        g.aiState = 'chase';
        this._triggerBanter('boss_spot', this.player);
      }
    } else if (!g.isThief && this.player) {
      this._alertGoblin(g, this.player.x, this.player.z, true);
    }

    if (g.hp <= 0) {
      g.dead = true;
      this.group.remove(g.mesh);
      this.stats.goblinsKilled++;
      this.audio.playGoblinSqueal();

      if (g.isBoss) {
        this._tmpVec.set(g.x, 0.85, g.z);
        this.effects.spawnExplosion(this._tmpVec, 4.2, 'breach', this.lighting.flashLight);
        this.spawnLoot(g.x, g.z, 4, 2, 2.8);
        for (const rk of REAGENT_KEYS) {
          this._spawnSingleLoot(g.x, g.z, rk, 1, 2.5);
        }
        this._tmpVec.set(g.x, 2.4, g.z);
        this.effects.spawnPopup('KILN OVERSEER VANQUISHED!', this._tmpVec, '#ffe066');
        this._triggerBanter('boss_defeated', this.player);
        return true;
      }

      if (g.isThief) {
        this._tmpVec.set(g.x, 0.55, g.z);
        this.effects.spawnExplosion(this._tmpVec, 2.2, 'cluster');

        let totalValue = 0;
        for (const item of g.stolenLoot) {
          totalValue += item.value;
          this._spawnSingleLoot(g.x, g.z, item.kind, item.value, 2.8);
        }
        totalValue += 50;
        this._spawnSingleLoot(g.x, g.z, 'gem', 50, 2.4);
        this._spawnSingleLoot(g.x, g.z, 'aether', 1, 2.2);

        this.stats.thiefCaught++;
        this.stats.goldRecovered += totalValue;
        this._tmpVec.set(g.x, 1.65, g.z);
        this.effects.spawnPopup('THIEF CAUGHT! ALL GOLD DROPPED!', this._tmpVec, '#ffe066');
        this._triggerBanter('thief_killed', this.player, { gold: totalValue });
        return true;
      }

      this._tmpVec.set(g.x, 0.55, g.z);
      this.effects.spawnExplosion(this._tmpVec, g.type === 'goblin_brute' ? 3.5 : 1.7, g.type === 'goblin_brute' ? 'ember' : 'cluster');
      this.spawnLoot(g.x, g.z, g.type === 'goblin_brute' ? 5 : 2, g.type === 'goblin_brute' ? 1 : 0);
      if (g.type === 'goblin_brute') {
        this._spawnSingleLoot(g.x, g.z, Math.random() < 0.6 ? 'iron' : 'sulfur', 1, 1.8);
      } else if (g.type === 'goblin_bomber' && Math.random() < 0.45) {
        this._spawnSingleLoot(g.x, g.z, 'sulfur', 1, 1.7);
      } else if (Math.random() < 0.36) {
        this._spawnSingleLoot(g.x, g.z, 'iron', 1, 1.6);
      }
      this._tmpVec.set(g.x, 1.4, g.z);
      this.effects.spawnPopup(g.type === 'goblin_brute' ? 'KEG BRUTE BOOM!' : 'POP!', this._tmpVec, '#c6ff7a');

      if (g.type === 'goblin_brute') {
        const bx = g.x;
        const bz = g.z;
        this._schedule(() => this.detonateAt(bx, bz, 3.6, 55, 'ember', true, true), 90);
      }
      return true;
    }
    return false;
  }

  hurtPlayer(amount, fromTrap = false, isFriendlyFire = false) {
    if (!this.player || this.player.invuln > 0) return;
    this.player.hp = Math.max(0, this.player.hp - amount);
    this.player.invuln = 1.1;
    this.effects.shakeTrauma = Math.min(1, this.effects.shakeTrauma + 0.45);
    this.onDamageFlash?.(Boolean(isFriendlyFire));
    if (isFriendlyFire) {
      this._tmpVec.set(this.player.x, 1.65, this.player.z);
      this.effects.spawnPopup('FRIENDLY FIRE!', this._tmpVec, '#ff5959');
      this._triggerBanter('friendly_fire', this.player);
    } else if (fromTrap) {
      this._triggerBanter('trap_hit', this.player);
    }
    if (this.onPlayerHit) this.onPlayerHit(this.player.hp);
  }

  _spawnSingleLoot(x, z, kind = 'coin', value = 10, scatter = 1.6) {
    const resolvedKind = kind === 'crystal' ? 'aether' : kind;
    const rMeta = REAGENT_META[resolvedKind];
    const slug = resolvedKind === 'gem'
      ? 'gem_clay'
      : (rMeta ? rMeta.slug : 'coin_clay');
    const m = this.assets.clone(slug);
    if (rMeta) {
      const rg = this.effects.createGlowPool(rMeta.color, 0.32, 0.50);
      rg.position.set(0, 0.04, 0);
      m.add(rg);
    }
    const ang = Math.random() * Math.PI * 2;
    const spd = scatter * (0.65 + Math.random() * 0.85);
    const y0 = resolvedKind === 'gem' ? 0.45 : 0.35;
    m.position.set(x, y0, z);
    this.group.add(m);
    this.loot.push({
      mesh: m,
      kind: resolvedKind,
      value,
      x, y: y0, z,
      vx: Math.cos(ang) * spd,
      vy: (resolvedKind === 'gem' ? 5.0 : 4.0) + Math.random() * 2.2,
      vz: Math.sin(ang) * spd,
      age: 0,
    });
  }

  spawnLoot(x, z, coinCount = 2, gemCount = 0, scatter = 2.0) {
    const gems = typeof gemCount === 'boolean' ? (gemCount ? 1 : 0) : (gemCount || 0);
    for (let i = 0; i < coinCount; i++) {
      this._spawnSingleLoot(x, z, 'coin', 10, scatter);
    }
    for (let i = 0; i < gems; i++) {
      this._spawnSingleLoot(x, z, 'gem', 50, scatter * 0.85);
    }
  }

  _resolveBlockerCollisions(x, z, entityRadius) {
    let rx = x;
    let rz = z;
    // Chests
    for (const c of this.chests) {
      const dx = rx - c.x;
      const dz = rz - c.z;
      const minD = entityRadius + c.radius;
      const d2 = dx * dx + dz * dz;
      if (d2 < minD * minD) {
        const d = Math.sqrt(d2);
        if (d > 1e-4) {
          rx += (dx / d) * (minD - d);
          rz += (dz / d) * (minD - d);
        } else {
          rx += minD;
        }
      }
    }
    // Sarcophagi & Braziers (low throw-over cover!)
    for (const b of this.blockers) {
      const dx = rx - b.x;
      const dz = rz - b.z;
      const minD = entityRadius + b.radius;
      const d2 = dx * dx + dz * dz;
      if (d2 < minD * minD) {
        const d = Math.sqrt(d2);
        if (d > 1e-4) {
          rx += (dx / d) * (minD - d);
          rz += (dz / d) * (minD - d);
        } else {
          rx += minD;
        }
      }
    }
    // Indestructible Alchemy Stations
    for (const tb of this.tables) {
      const dx = rx - tb.x;
      const dz = rz - tb.z;
      const minD = entityRadius + tb.radius;
      const d2 = dx * dx + dz * dz;
      if (d2 < minD * minD) {
        const d = Math.sqrt(d2);
        if (d > 1e-4) {
          rx += (dx / d) * (minD - d);
          rz += (dz / d) * (minD - d);
        } else {
          rx += minD;
        }
      }
    }
    return { x: rx, z: rz };
  }

  _isWalkableTile(x, z) {
    const layout = this.dungeon.layout;
    if (!layout) return true;
    const tx = Math.floor(x / 2.0 + layout.W / 2);
    const tz = Math.floor(z / 2.0 + layout.H / 2);
    if (tz < 0 || tz >= layout.H || tx < 0 || tx >= layout.W) return false;
    return layout.tiles[tz][tx] > 0;
  }

  _steerWalkable(x, z, dirX, dirZ, radius, probeDist = 1.15) {
    const baseAng = Math.atan2(dirZ, dirX);
    let bestDirX = dirX;
    let bestDirZ = dirZ;
    let bestScore = -Infinity;

    for (let i = 0; i < STEER_ANGLES.length; i++) {
      const ang = baseAng + STEER_ANGLES[i];
      const cx = Math.cos(ang);
      const cz = Math.sin(ang);
      const tx = x + cx * probeDist;
      const tz = z + cz * probeDist;
      if (!this._isWalkableTile(tx, tz)) continue;

      const resolved = this.dungeon.resolveCircleCollision(tx, tz, radius);
      const moved = Math.hypot(resolved.x - x, resolved.z - z);
      const alignment = cx * dirX + cz * dirZ;
      const score = moved * 1.4 + alignment * 0.85;
      if (moved > 0.35 && score > bestScore) {
        bestScore = score;
        bestDirX = cx;
        bestDirZ = cz;
      }
    }

    return { dirX: bestDirX, dirZ: bestDirZ };
  }

  _simulateAimPreview(spec) {
    const sx = this.player.x;
    const sy = 1.05;
    const sz = this.player.z;
    const launch = computeBallisticLaunch(sx, sy, sz, this.aimPos.x, this.aimPos.z, spec);
    let px = sx;
    let py = sy;
    let pz = sz;
    let vx = launch.vx;
    let vy = launch.vy;
    let vz = launch.vz;
    const g = launch.gravity;

    const steps = 28;
    const stepDt = (launch.flight * 1.35) / steps;
    let bounces = 0;
    let landedX = this.aimPos.x;
    let landedZ = this.aimPos.z;
    const path = [];

    for (let s = 1; s <= steps; s++) {
      const prevX = px;
      const prevZ = pz;
      const nx = px + vx * stepDt;
      const nz = pz + vz * stepDt;
      vy -= g * stepDt;
      const ny = py + vy * stepDt;

      const hit = this.dungeon.testProjectileWallHit?.(prevX, prevZ, nx, nz, 0.16);
      if (hit && hit.hit) {
        if ((spec.breach && (hit.kind === 'cracked_wall' || hit.kind === 'keystone')) || bounces >= 3) {
          px = hit.x;
          pz = hit.z;
          py = Math.max(0.1, ny);
          path.push({ x: px, y: py, z: pz });
          landedX = px;
          landedZ = pz;
          break;
        }
        const dot = vx * hit.nx + vz * hit.nz;
        vx = (vx - 2 * dot * hit.nx) * 0.58;
        vz = (vz - 2 * dot * hit.nz) * 0.58;
        px = hit.x + hit.nx * 0.06;
        pz = hit.z + hit.nz * 0.06;
        bounces++;
      } else {
        px = nx;
        pz = nz;
      }

      if (ny <= 0.10) {
        py = 0.10;
        path.push({ x: px, y: py, z: pz });
        landedX = px;
        landedZ = pz;
        break;
      }
      py = ny;
      path.push({ x: px, y: py, z: pz });
      landedX = px;
      landedZ = pz;
    }

    const n = Math.max(1, path.length);
    for (let i = 0; i < this.arcDots.length; i++) {
      const idx = Math.min(n - 1, Math.floor(((i + 1) / this.arcDots.length) * (n - 1)));
      const pt = path[idx] || { x: sx, y: 0.2, z: sz };
      this._previewPts[i].x = pt.x;
      this._previewPts[i].y = pt.y;
      this._previewPts[i].z = pt.z;
    }
    return { x: landedX, z: landedZ };
  }

  _gasSlowAt(x, z) {
    for (const c of this.gasClouds) {
      if (c.ignited) continue;
      if ((x - c.x) ** 2 + (z - c.z) ** 2 <= c.radius * c.radius) {
        return 0.65;
      }
    }
    return 1.0;
  }

  update(dt, time, controls, camera) {
    if (!this.player) return;
    this._elapsedTime = time;
    const stepTime = Math.floor(time * 12) / 12;

    // 1. Update Player Cooldowns & Root State
    this._deniedCooldown = Math.max(0, this._deniedCooldown - dt);
    this.player.throwCooldown = Math.max(0, this.player.throwCooldown - dt);
    this.player.invuln = Math.max(0, this.player.invuln - dt);
    this.player.dashCooldown = Math.max(0, this.player.dashCooldown - dt);
    this.player.throwAnim = Math.max(0, this.player.throwAnim - dt);
    this.player.rootedTimer = Math.max(0, (this.player.rootedTimer || 0) - dt);
    for (const id of POTION_IDS) {
      this.player.potions[id].cooldown = Math.max(0, this.player.potions[id].cooldown - dt);
    }

    const playerRooted = this.player.rootedTimer > 0;
    if (this.player.rootRing) {
      this.player.rootRing.visible = playerRooted;
      if (playerRooted) {
        const s = 0.94 + Math.sin(time * 16) * 0.08;
        this.player.rootRing.scale.setScalar(s);
      }
    }

    const playerTrapSpeed = this.traps.getSpeedMultiplier(this.player.x, this.player.z);
    const mv = controls.getMoveVector();

    if (!playerRooted) {
      if (controls.consumeDash() && this.player.dashCooldown <= 0) {
        const len = Math.hypot(mv.x, mv.z);
        this.player.dashDirX = len > 0.1 ? mv.x / len : Math.sin(this.player.facing);
        this.player.dashDirZ = len > 0.1 ? mv.z / len : Math.cos(this.player.facing);
        this.player.dashTimer = 0.22;
        this.player.dashCooldown = 0.72;
        this.player.invuln = Math.max(this.player.invuln, 0.26);
        this.audio.playDash();
        this._tmpVec.set(this.player.x, 0.1, this.player.z);
        this.effects.spawnDashDust?.(this._tmpVec);
      }
    } else {
      controls.consumeDash();
      this.player.dashTimer = 0;
    }

    let vx = playerRooted ? 0 : mv.x * this.player.speed * playerTrapSpeed;
    let vz = playerRooted ? 0 : mv.z * this.player.speed * playerTrapSpeed;
    if (!playerRooted && this.player.dashTimer > 0) {
      this.player.dashTimer -= dt;
      vx = this.player.dashDirX * 15.5;
      vz = this.player.dashDirZ * 15.5;
    }

    let next = this.dungeon.resolveCircleCollision(this.player.x + vx * dt, this.player.z + vz * dt, this.player.radius);
    next = this._resolveBlockerCollisions(next.x, next.z, this.player.radius);
    this.player.x = next.x;
    this.player.z = next.z;
    this._markVisitedAround(this.player.x, this.player.z);
    this.player.moving = Math.hypot(vx, vz) > 0.35;
    if (this.player.moving) this.player.walkPhase += dt * 10.5;

    // 2. Twin-Stick Aiming (aiming & throwing ALWAYS work even when Pentagram-rooted!)
    const activeSpec = POTION_SPECS[controls.selectedPotion] || POTION_SPECS.ember;
    const stickAim = controls.getStickAim();
    let wantsThrow = false;
    if (stickAim) {
      const clampedDist = Math.min(activeSpec.maxRange, stickAim.dist);
      this.aimPos.set(
        this.player.x + stickAim.dirX * clampedDist,
        0,
        this.player.z + stickAim.dirZ * clampedDist,
      );
      wantsThrow = stickAim.wantsThrow;
    } else if (controls.mouseNDC.active && !controls.uiBlocked) {
      this._raycaster.setFromCamera(controls.mouseNDC, camera);
      if (this._raycaster.ray.intersectPlane(this._groundPlane, this._hitVec)) {
        const dx = this._hitVec.x - this.player.x;
        const dz = this._hitVec.z - this.player.z;
        const d = Math.hypot(dx, dz);
        const clamped = Math.min(activeSpec.maxRange, d);
        if (d > 0.05) {
          this.aimPos.set(this.player.x + (dx / d) * clamped, 0, this.player.z + (dz / d) * clamped);
        }
      }
      wantsThrow = controls.wantsMouseFire();
    } else {
      controls.wantsMouseFire();
    }

    const aimDx = this.aimPos.x - this.player.x;
    const aimDz = this.aimPos.z - this.player.z;
    if (Math.hypot(aimDx, aimDz) > 0.15) {
      this.player.facing = Math.atan2(aimDx, aimDz);
    }

    if (wantsThrow && this.player.throwCooldown <= 0) {
      this._tryPlayerThrow(controls.selectedPotion);
    }

    // Update Alchemist transform & stepped 12-fps stop-motion limbs
    this.player.mesh.position.set(this.player.x, 0, this.player.z);
    this.player.mesh.rotation.y = this.player.facing;
    const blinkHide = this.player.invuln > 0 && Math.floor(time * 20) % 2 === 0;
    this.player.mesh.visible = !blinkHide;
    this._animateCharacter(this.player.rig, this.player.mesh, this.player.moving ? Math.floor(this.player.walkPhase * 2) / 2 : 0, this.player.throwAnim > 0, this.player.dashTimer > 0);

    // Update Aim Reticle & Reflected Wall-Bounce Arc Preview
    if (!this.cleanMode) {
      const landed = this._simulateAimPreview(activeSpec);
      const effRadius = activeSpec.radius * (this.player.overcharged ? 1.25 : 1.0);
      const selfRisk = (activeSpec.selfDmg > 0 || activeSpec.palette === 'gas')
        && Math.hypot(landed.x - this.player.x, landed.z - this.player.z) < effRadius * 0.85;
      const blastCol = selfRisk ? 0xff2c2c : activeSpec.color;
      this.reticleGroup.position.set(landed.x, 0, landed.z);
      this.reticleInner.material.color.setHex(activeSpec.color);
      this.reticleBlast.material.color.setHex(blastCol);
      this.reticleBlast.material.opacity = selfRisk ? 0.65 : 0.34;
      this.reticleBlast.scale.setScalar(effRadius / 2.5);
      for (let i = 0; i < this.arcDots.length; i++) {
        this.arcDots[i].position.set(this._previewPts[i].x, Math.max(0.08, this._previewPts[i].y), this._previewPts[i].z);
        this.arcDots[i].material.color.setHex(activeSpec.color);
      }
    }

    // 3. Animate Braziers (ember flicker + ignite overlapping Gas Clouds!)
    for (const b of this.blockers) {
      if (b.type !== 'brazier') continue;
      if (b.emberCore) {
        const s = 0.94 + Math.sin(stepTime * 11 + b.phase) * 0.12;
        b.emberCore.scale.set(s, 0.92 + Math.cos(stepTime * 13 + b.phase) * 0.18, s);
      }
      if (b.glow) {
        b.glow.material.opacity = 0.30 + Math.sin(stepTime * 9 + b.phase) * 0.10;
      }
      if (this.gasClouds.length > 0) {
        this._igniteGasCloudsNear(b.x, b.z, 1.6, 'brazier');
      }
    }

    // 4. Chests Lid Swing & [F] Proximity Priority (Chest -> Alchemy Station -> Armed Trap)
    let nearestChest = null;
    let nearestChestD = 1.65;
    for (const c of this.chests) {
      if (c.wobble > 0) {
        c.wobble = Math.max(0, c.wobble - dt);
        c.mesh.rotation.z = Math.sin(time * 38) * c.wobble * 0.35;
      } else {
        c.mesh.rotation.z = 0;
      }
      if (c.lidAnimating && c.lid) {
        c.lidAnim = Math.min(1, c.lidAnim + dt / c.lidDuration);
        const stepped = Math.floor(c.lidAnim * 4) / 4;
        c.lid.rotation.x = THREE.MathUtils.lerp(0, c.lidTarget, c.lidAnim >= 1 ? 1 : stepped);
        if (c.lidAnim >= 1) c.lidAnimating = false;
      }
      if (!c.opened) {
        const d = Math.hypot(this.player.x - c.x, this.player.z - c.z);
        if (d < nearestChestD) {
          nearestChestD = d;
          nearestChest = c;
        }
      }
    }
    this.nearestInteractChest = nearestChest;

    let nearestStation = null;
    let nearestStationD = 2.15;
    for (const tb of this.tables) {
      if (tb.glow) {
        tb.glow.material.opacity = 0.14 + Math.sin(stepTime * 3.0) * 0.05;
      }
      const d = Math.hypot(this.player.x - tb.x, this.player.z - tb.z);
      if (d < nearestStationD) {
        nearestStationD = d;
        nearestStation = tb;
      }
    }
    this.nearestInteractStation = nearestStation;

    const nearestTrap = this.player.wardKits > 0
      ? this.traps.getNearestArmedTrap(this.player.x, this.player.z, 2.1)
      : null;
    this.nearestInteractTrap = nearestTrap;

    if (nearestChest) {
      this.nearestInteractTarget = { kind: 'chest', ref: nearestChest };
      this.onInteractPrompt?.({
        visible: true,
        kind: 'chest',
        text: '[F] Open Chest',
        worldPos: { x: nearestChest.x, y: 1.35, z: nearestChest.z },
      });
    } else if (nearestStation) {
      this.nearestInteractTarget = { kind: 'station', ref: nearestStation };
      this.onInteractPrompt?.({
        visible: true,
        kind: 'station',
        text: '[F] Alchemy Station',
        worldPos: { x: nearestStation.x, y: 1.45, z: nearestStation.z },
      });
    } else if (nearestTrap) {
      this.nearestInteractTarget = { kind: 'trap', ref: nearestTrap };
      this.onInteractPrompt?.({
        visible: true,
        kind: 'trap',
        text: '[F] Disarm Trap',
        worldPos: { x: nearestTrap.x, y: 1.15, z: nearestTrap.z },
      });
    } else {
      this.nearestInteractTarget = null;
      this.onInteractPrompt?.(null);
    }

    if (controls.consumeInteract() && this.nearestInteractTarget) {
      const k = this.nearestInteractTarget.kind;
      if (k === 'chest') {
        this.interactChest();
      } else if (k === 'station') {
        this.onOpenAlchemyStation?.(this.nearestInteractTarget.ref);
      } else if (k === 'trap') {
        this.useWardKit();
      }
    }

    // 5. Healing Potion Pickup / Pocket
    if (this.healingPotion && !this.healingPotion.picked) {
      const hp = this.healingPotion;
      hp.mesh.position.y = 0.08 + Math.sin(stepTime * 3.8) * 0.09;
      hp.mesh.rotation.y = stepTime * 1.8;
      if (hp.glow) hp.glow.material.opacity = 0.44 + Math.sin(stepTime * 5.0) * 0.14;
      const d = Math.hypot(this.player.x - hp.x, this.player.z - hp.z);
      if (d < 0.95) {
        hp.picked = true;
        this.group.remove(hp.mesh);
        if (this.player.hp < this.player.maxHp) {
          this.player.hp = Math.min(this.player.maxHp, this.player.hp + 3);
          this.stats.healsUsed++;
          this.audio.playHeal?.();
          this._tmpVec.set(this.player.x, 0.45, this.player.z);
          this.effects.spawnHealSparkles(this._tmpVec);
          this._tmpVec.set(this.player.x, 1.65, this.player.z);
          this.effects.spawnPopup('+3 VIT! HEALED', this._tmpVec, '#ff8fb1');
          this._triggerBanter('heal_drink', this.player);
          this.onPlayerHit?.(this.player.hp);
        } else {
          this.player.carriedHeal = true;
          this._carriedHeal = true;
          this.audio.playHeal?.();
          this._tmpVec.set(this.player.x, 1.65, this.player.z);
          this.effects.spawnPopup('HEAL ELIXIR POCKETED [5]', this._tmpVec, '#ff9ec2');
          this._triggerBanter('heal_pocket', this.player);
        }
        this.onHealChange?.(this.player.carriedHeal);
        this.onPotionsChange?.(this.getPotionsState());
      }
    }

    // 6. Extra Potion Charge Pickups
    for (const pk of this.potionPickups) {
      if (pk.picked) continue;
      pk.mesh.position.y = 0.12 + Math.sin(stepTime * 4.0 + pk.phase) * 0.08;
      pk.mesh.rotation.y = stepTime * 2.1 + pk.phase;
      if (pk.glow) pk.glow.material.opacity = 0.36 + Math.sin(stepTime * 4.6 + pk.phase) * 0.12;
      if (Math.hypot(this.player.x - pk.x, this.player.z - pk.z) < 0.92) {
        pk.picked = true;
        this.group.remove(pk.mesh);
        this.player.potions[pk.type].charges += 1;
        this._potionCharges[pk.type] = this.player.potions[pk.type].charges;
        this.audio.playReagentPickup?.();
        this._tmpVec.set(pk.x, 1.35, pk.z);
        this.effects.spawnPopup(`+1 ${pk.type.toUpperCase()} CHARGE`, this._tmpVec, '#ffe680');
        this.onPotionsChange?.(this.getPotionsState());
      }
    }

    // 6b. Thematic 3D Floor Reagent Pickups
    for (const rk of this.reagentPickups) {
      if (rk.picked) continue;
      rk.mesh.position.y = 0.12 + Math.sin(stepTime * 3.8 + rk.phase) * 0.08;
      rk.mesh.rotation.y = stepTime * 2.0 + rk.phase;
      if (rk.glow) rk.glow.material.opacity = 0.40 + Math.sin(stepTime * 4.5 + rk.phase) * 0.12;
      if (Math.hypot(this.player.x - rk.x, this.player.z - rk.z) < 0.92) {
        rk.picked = true;
        this.group.remove(rk.mesh);
        this.player.reagents[rk.kind] = (this.player.reagents[rk.kind] || 0) + 1;
        this._reagents = { ...this.player.reagents };
        const meta = REAGENT_META[rk.kind];
        this.audio.playReagentPickup?.();
        this._tmpVec.set(rk.x, 1.35, rk.z);
        this.effects.spawnPopup(`+1 ${meta.label}`, this._tmpVec, meta.popupColor);
        this.onReagentsChange?.(this.player.reagents, this.player.wardKits);
        this.onPotionsChange?.(this.getPotionsState());
      }
    }

    // 7. Update Traps
    const trapTargets = this.boss && !this.boss.dead ? [...this.goblins, this.boss] : this.goblins;
    this.traps.update(dt, time, this.player, trapTargets, {
      thief: this.thief,
      onHurtPlayer: (dmg) => this.hurtPlayer(dmg, true),
      onDamageGoblin: (g, dmg, kx, kz) => this.damageGoblin(g, dmg, kx, kz),
      onIgnite: (tx, tz, rad) => {
        this._igniteKegsAt(tx, tz, rad);
        this._igniteGasCloudsNear(tx, tz, rad, 'flame');
      },
      onRootEntity: (entity, dur) => this._rootEntity(entity, dur),
    });

    // 8. Update Gas Clouds
    for (let i = this.gasClouds.length - 1; i >= 0; i--) {
      const c = this.gasClouds[i];
      if (c.ignited) {
        this.scene.remove(c.glow);
        c.glow.geometry.dispose();
        c.glow.material.dispose();
        this.gasClouds.splice(i, 1);
        continue;
      }
      c.life -= dt;
      if (c.life <= 0) {
        this.scene.remove(c.glow);
        c.glow.geometry.dispose();
        c.glow.material.dispose();
        this.gasClouds.splice(i, 1);
        continue;
      }
      const fade = Math.min(1, c.life / 1.5);
      c.glow.material.opacity = (0.30 + Math.sin(stepTime * 5.0 + i) * 0.08) * fade;
      c.puffTimer -= dt;
      if (c.puffTimer <= 0) {
        c.puffTimer = 0.28;
        this._tmpVec.set(c.x, 0.24, c.z);
        this.effects.spawnGasCloudPuff(this._tmpVec, 2);
      }
      c.dmgTimer -= dt;
      if (c.dmgTimer <= 0) {
        c.dmgTimer = 0.5;
        for (const g of this.goblins) {
          if (g.dead) continue;
          if (Math.hypot(g.x - c.x, g.z - c.z) <= c.radius) {
            this.damageGoblin(g, 7, 0, 0);
          }
        }
        if (this.thief && !this.thief.dead && Math.hypot(this.thief.x - c.x, this.thief.z - c.z) <= c.radius) {
          this.damageGoblin(this.thief, 7, 0, 0);
        }
        if (this.boss && !this.boss.dead && Math.hypot(this.boss.x - c.x, this.boss.z - c.z) <= c.radius) {
          this.damageGoblin(this.boss, 7, 0, 0);
        }
      }
      c.playerDmgTimer -= dt;
      if (c.playerDmgTimer <= 0) {
        if (Math.hypot(this.player.x - c.x, this.player.z - c.z) <= c.radius && this.player.dashTimer <= 0 && this.player.invuln <= 0) {
          c.playerDmgTimer = 1.6;
          this.hurtPlayer(1, false, true);
        }
      }
    }

    // 9. Update Ballistic Wall-Bouncing Projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.age += dt;
      const prevX = pr.x;
      const prevZ = pr.z;
      const nx = pr.x + pr.vx * dt;
      const nz = pr.z + pr.vz * dt;
      pr.vy -= pr.gravity * dt;
      const ny = pr.y + pr.vy * dt;

      let detonated = false;
      const hit = this.dungeon.testProjectileWallHit?.(prevX, prevZ, nx, nz, 0.16);
      if (hit && hit.hit) {
        if ((pr.spec.breach && (hit.kind === 'cracked_wall' || hit.kind === 'keystone')) || pr.bounces >= 3) {
          pr.x = hit.x;
          pr.z = hit.z;
          detonated = true;
        } else {
          const dot = pr.vx * hit.nx + pr.vz * hit.nz;
          pr.vx = (pr.vx - 2 * dot * hit.nx) * 0.58;
          pr.vz = (pr.vz - 2 * dot * hit.nz) * 0.58;
          pr.x = hit.x + hit.nx * 0.06;
          pr.z = hit.z + hit.nz * 0.06;
          pr.bounces++;
          this.audio.playPotionBounce?.();
          if (!pr.isEnemy && !pr.isClusterChild) {
            this._triggerBanter('wall_bounce', this.player);
          }
        }
      } else {
        pr.x = nx;
        pr.z = nz;
      }

      pr.y = ny;
      if (!detonated && (pr.y <= 0.12 || pr.age >= pr.maxAge)) {
        detonated = true;
      }

      if (detonated) {
        const dx = pr.x;
        const dz = pr.z;
        const rMult = (!pr.isEnemy && this.player.overcharged) ? 1.25 : 1.0;
        this.group.remove(pr.mesh);
        this.projectiles.splice(i, 1);

        if (pr.potionId === 'cluster' && !pr.isClusterChild && !pr.isEnemy) {
          this.detonateAt(dx, dz, 1.8 * rMult, 20, 'cluster', false, false, 1);
          for (let k = 0; k < 3; k++) {
            const ang = k * (Math.PI * 2 / 3) + Math.random() * 0.5;
            this.spawnProjectile(dx, dz, 0.55, dx + Math.cos(ang) * 2.2, dz + Math.sin(ang) * 2.2, 'cluster', false, 0.36, 1.4, true);
          }
        } else if (pr.potionId === 'gas' && !pr.isEnemy) {
          this.detonateAt(dx, dz, pr.spec.radius * rMult, pr.spec.dmg, 'gas', false, false, 0);
          this._spawnGasCloud(dx, dz);
        } else {
          this.detonateAt(dx, dz, pr.spec.radius * rMult, pr.spec.dmg, pr.spec.palette, pr.spec.breach, pr.isEnemy, pr.isClusterChild ? 1 : pr.spec.selfDmg);
        }
        continue;
      }

      pr.mesh.position.set(pr.x, Math.max(0.1, pr.y), pr.z);
      pr.mesh.rotation.x += dt * 9.5;
      pr.mesh.rotation.z += dt * 6.5;
    }

    // 10. Update Goblin AI (patrol -> alert -> chase -> return + Pentagram root!)
    for (const g of this.goblins) {
      if (g.dead) continue;
      g.hurtTimer = Math.max(0, g.hurtTimer - dt);
      g.attackCooldown = Math.max(0, g.attackCooldown - dt);
      g.panicCooldown = Math.max(0, g.panicCooldown - dt);
      g.hopTimer = Math.max(0, g.hopTimer - dt);
      g.rootedTimer = Math.max(0, (g.rootedTimer || 0) - dt);
      const gRooted = g.rootedTimer > 0;
      if (g.rootRing) {
        g.rootRing.visible = gRooted;
        if (gRooted) g.rootRing.scale.setScalar(0.94 + Math.sin(time * 16 + g.phase) * 0.08);
      }

      const dx = this.player.x - g.x;
      const dz = this.player.z - g.z;
      const dist = Math.hypot(dx, dz);
      const gSlow = this.traps.getSpeedMultiplier(g.x, g.z) * this._gasSlowAt(g.x, g.z);

      let moveX = 0;
      let moveZ = 0;

      let panicked = false;
      if (!gRooted) {
        for (const pr of this.projectiles) {
          if (!pr.isEnemy) {
            const pdx = g.x - pr.x;
            const pdz = g.z - pr.z;
            const pd = Math.hypot(pdx, pdz);
            if (pd < 2.8 && pd > 0.05) {
              moveX += (pdx / pd) * g.speed * 1.1 * gSlow;
              moveZ += (pdz / pd) * g.speed * 1.1 * gSlow;
              panicked = true;
            }
          }
        }
      }
      if (panicked && g.panicCooldown <= 0) {
        g.panicCooldown = 4.0;
        this._triggerBanter('goblin_panic', g);
      }

      if (!panicked) {
        if (g.aiState === 'patrol' || g.aiState === 'return') {
          let seesPlayer = dist < 9.5;
          if (!seesPlayer && dist < 12.5 && dist > 0.1) {
            const fx = Math.sin(g.facing);
            const fz = Math.cos(g.facing);
            if ((dx * fx + dz * fz) / dist > 0.35) seesPlayer = true;
          }
          if (seesPlayer) {
            this._alertGoblin(g, this.player.x, this.player.z, true);
          }
        }

        if (g.aiState === 'patrol') {
          const wp = g.patrol[g.patrolIdx % g.patrol.length];
          if (gRooted || g.waitTimer > 0) {
            if (!gRooted) g.waitTimer -= dt;
            g.facing += Math.sin(time * 2.2 + g.phase) * dt * 0.9;
          } else if (wp) {
            const wdx = wp.x - g.x;
            const wdz = wp.z - g.z;
            const wd = Math.hypot(wdx, wdz);
            if (wd < 0.55) {
              g.patrolIdx = (g.patrolIdx + 1) % g.patrol.length;
              g.waitTimer = 1.0 + Math.random() * 1.2;
            } else {
              const spd = g.speed * 0.55 * gSlow;
              moveX = (wdx / wd) * spd;
              moveZ = (wdz / wd) * spd;
              g.facing = Math.atan2(wdx, wdz);
            }
          }
          g.patrolBanterTimer -= dt;
          if (g.patrolBanterTimer <= 0) {
            g.patrolBanterTimer = 8.0 + Math.random() * 10.0;
            if (dist < 14.0) this._triggerBanter('goblin_patrol', g);
          }
        } else if (g.aiState === 'alert') {
          g.alertTimer -= dt;
          g.facing = Math.atan2(dx, dz);
          if (g.alertTimer <= 0) {
            g.aiState = 'chase';
            g.loseSightTimer = 0;
          }
        } else if (g.aiState === 'chase') {
          if (dist > 16.0) {
            g.loseSightTimer += dt;
            if (g.loseSightTimer > 4.5) {
              g.aiState = 'return';
              g.loseSightTimer = 0;
            }
          } else {
            g.loseSightTimer = 0;
          }

          if (g.type === 'goblin_bomber' && dist > 3.2 && dist < 8.5) {
            if (g.attackCooldown <= 0) {
              this.spawnProjectile(g.x, g.z, 0.9, this.player.x + (Math.random() - 0.5) * 1.2, this.player.z + (Math.random() - 0.5) * 1.2, 'ember', true, 0.85, 2.5, false);
              g.attackCooldown = 3.1;
              this._triggerBanter('goblin_throw', g);
            }
          } else if (dist > g.radius + this.player.radius + 0.15) {
            if (!gRooted) {
              const spd = g.speed * gSlow;
              const st = this._steerWalkable(g.x, g.z, dx / Math.max(0.01, dist), dz / Math.max(0.01, dist), g.radius, 1.15);
              moveX = st.dirX * spd;
              moveZ = st.dirZ * spd;
            }
          } else if (this.player.invuln <= 0) {
            this.hurtPlayer(1);
          }
          g.facing = Math.atan2(dx, dz);
        } else if (g.aiState === 'return') {
          const wp = g.patrol[g.patrolIdx % g.patrol.length] || { x: g.homeX, z: g.homeZ };
          const wdx = wp.x - g.x;
          const wdz = wp.z - g.z;
          const wd = Math.hypot(wdx, wdz);
          if (wd < 0.65) {
            g.aiState = 'patrol';
            g.waitTimer = 1.0 + Math.random() * 0.8;
          } else if (!gRooted) {
            const spd = g.speed * 0.72 * gSlow;
            const st = this._steerWalkable(g.x, g.z, wdx / wd, wdz / wd, g.radius, 1.15);
            moveX = st.dirX * spd;
            moveZ = st.dirZ * spd;
            g.facing = Math.atan2(st.dirX, st.dirZ);
          }
        }
      }

      if (gRooted) {
        moveX = 0;
        moveZ = 0;
        g.vx = 0;
        g.vz = 0;
      } else {
        g.vx *= 1 - Math.min(1, dt * 8.0);
        g.vz *= 1 - Math.min(1, dt * 8.0);
      }

      let nextG = this.dungeon.resolveCircleCollision(g.x + (moveX + g.vx) * dt, g.z + (moveZ + g.vz) * dt, g.radius);
      nextG = this._resolveBlockerCollisions(nextG.x, nextG.z, g.radius);
      g.x = nextG.x;
      g.z = nextG.z;
      const hopY = g.hopTimer > 0 ? Math.sin((g.hopTimer / 0.30) * Math.PI) * 0.38 : 0;
      g.mesh.position.set(g.x, hopY, g.z);
      g.mesh.rotation.y = g.facing;
      const movingG = Math.hypot(moveX, moveZ) > 0.25;
      if (movingG) g.phase += dt * 9.0;
      this._animateCharacter(g.rig, g.mesh, movingG ? Math.floor(g.phase * 2) / 2 : 0, g.hurtTimer > 0, false, movingG);
    }

    // 11. Update Lone Goblin Thief & Kiln Overseer Boss
    this._updateThief(dt, time);
    this._updateBoss(dt, time);

    // 12. Update Loot Physics & Magnetic Pickup (coins, gems, reagent crystals & moss)
    for (let i = this.loot.length - 1; i >= 0; i--) {
      const l = this.loot[i];
      l.age += dt;
      if (l.y > 0.08 || l.vy > 0) {
        l.vy -= 16 * dt;
        l.x += l.vx * dt;
        l.y += l.vy * dt;
        l.z += l.vz * dt;
        if (l.y <= 0.08) {
          l.y = 0.08;
          l.vy = Math.abs(l.vy) * 0.35;
          if (l.vy < 0.6) l.vy = 0;
          l.vx *= 0.6;
          l.vz *= 0.6;
        }
      }
      const pdx = this.player.x - l.x;
      const pdz = this.player.z - l.z;
      const pd = Math.hypot(pdx, pdz);
      if (pd < 3.0 && l.age > 0.25) {
        l.x += (pdx / Math.max(0.1, pd)) * 8.5 * dt;
        l.z += (pdz / Math.max(0.1, pd)) * 8.5 * dt;
      }
      l.mesh.position.set(l.x, l.y + Math.sin(stepTime * 5 + i) * 0.05, l.z);
      l.mesh.rotation.y = stepTime * 3.0 + i;
      if (pd < 0.85 && l.age > 0.20) {
        this.group.remove(l.mesh);
        this.loot.splice(i, 1);
        const rMeta = REAGENT_META[l.kind];
        if (rMeta) {
          this.player.reagents[l.kind] = (this.player.reagents[l.kind] || 0) + l.value;
          this._reagents = { ...this.player.reagents };
          this.audio.playReagentPickup?.();
          this._tmpVec.set(this.player.x, 1.45, this.player.z);
          this.effects.spawnPopup(`+${l.value} ${rMeta.label}`, this._tmpVec, rMeta.popupColor);
          this.onReagentsChange?.(this.player.reagents, this.player.wardKits);
          this.onPotionsChange?.(this.getPotionsState());
        } else {
          this.stats.coins += l.value;
          this.audio.playCoin();
        }
      }
    }

    // 13. Check Exit Descent Stairs Portal & portal_near banter
    if (this.dungeon.exitPos) {
      const ed = Math.hypot(this.player.x - this.dungeon.exitPos.x, this.player.z - this.dungeon.exitPos.z);
      if (!this._portalBanterDone && ed < 9.0) {
        this._portalBanterDone = true;
        this._triggerBanter('portal_near', this.player);
      }
      if (this.onFloorExit && ed < 1.15) {
        this.onFloorExit();
      }
    }

    // 14. Project Floating Entity / Keystone / Breach-Wall HP Bars
    this._updateHpBars(camera);
  }

  _updateBoss(dt, time) {
    const b = this.boss;
    if (!b || b.dead) return;
    b.hurtTimer = Math.max(0, b.hurtTimer - dt);
    b.rootedTimer = Math.max(0, (b.rootedTimer || 0) - dt);
    const bRooted = b.rootedTimer > 0;
    if (b.rootRing) {
      b.rootRing.visible = bRooted;
      if (bRooted) b.rootRing.scale.setScalar(1.35 + Math.sin(time * 16) * 0.10);
    }

    const dx = this.player.x - b.x;
    const dz = this.player.z - b.z;
    const dist = Math.hypot(dx, dz);
    const slow = this.traps.getSpeedMultiplier(b.x, b.z) * this._gasSlowAt(b.x, b.z);

    if (!b.spotted && dist < 12.0) {
      b.spotted = true;
      b.aiState = 'chase';
      this._triggerBanter('boss_spot', this.player);
    }

    let moveX = 0;
    let moveZ = 0;

    if (b.slamWindup > 0) {
      b.slamWindup -= dt;
      if (b.slamRing) {
        b.slamRing.visible = true;
        const frac = Math.min(1, 1 - b.slamWindup / 0.65);
        b.slamRing.scale.setScalar(1.0 + frac * 2.8);
      }
      b.facing = Math.atan2(dx, dz);
      if (b.slamWindup <= 0) {
        if (b.slamRing) b.slamRing.visible = false;
        this._tmpVec.set(b.x, 2.35, b.z);
        this.effects.spawnPopup('KILN SLAM!', this._tmpVec, '#ff8e3c');
        this.detonateAt(b.x, b.z, 3.8, 36, 'ember', false, true);
        b.slamTimer = 4.5;
      }
    } else if (b.aiState === 'chase') {
      b.slamTimer = Math.max(0, b.slamTimer - dt);
      if (b.slamTimer <= 0 && dist < 7.0) {
        b.slamWindup = 0.65;
        this.audio.playTrapClick?.();
      } else if (!bRooted && dist > b.radius + this.player.radius + 0.25) {
        const spd = b.speed * slow;
        const st = this._steerWalkable(b.x, b.z, dx / Math.max(0.01, dist), dz / Math.max(0.01, dist), b.radius, 1.3);
        moveX = st.dirX * spd;
        moveZ = st.dirZ * spd;
      } else if (dist <= b.radius + this.player.radius + 0.25 && this.player.invuln <= 0) {
        this.hurtPlayer(1);
      }
      b.facing = Math.atan2(dx, dz);
    } else if (b.patrol && b.patrol.length > 0 && !bRooted) {
      const wp = b.patrol[b.patrolIdx % b.patrol.length];
      const wdx = wp.x - b.x;
      const wdz = wp.z - b.z;
      const wd = Math.hypot(wdx, wdz);
      if (wd < 0.7) {
        b.patrolIdx = (b.patrolIdx + 1) % b.patrol.length;
      } else {
        const spd = b.speed * 0.45 * slow;
        moveX = (wdx / wd) * spd;
        moveZ = (wdz / wd) * spd;
        b.facing = Math.atan2(wdx, wdz);
      }
    }

    if (bRooted) {
      moveX = 0;
      moveZ = 0;
      b.vx = 0;
      b.vz = 0;
    } else {
      b.vx *= 1 - Math.min(1, dt * 7.0);
      b.vz *= 1 - Math.min(1, dt * 7.0);
    }

    let nextB = this.dungeon.resolveCircleCollision(b.x + (moveX + b.vx) * dt, b.z + (moveZ + b.vz) * dt, b.radius);
    nextB = this._resolveBlockerCollisions(nextB.x, nextB.z, b.radius);
    b.x = nextB.x;
    b.z = nextB.z;
    b.mesh.position.set(b.x, 0, b.z);
    b.mesh.rotation.y = b.facing;

    const movingB = Math.hypot(moveX, moveZ) > 0.2;
    if (movingB) b.phase += dt * 6.5;
    this._animateCharacter(b.rig, b.mesh, movingB ? Math.floor(b.phase * 2) / 2 : 0, b.hurtTimer > 0 || b.slamWindup > 0, false, movingB);
  }

  _updateHpBars(camera) {
    if (!this.hpBarsContainer || !camera || this.cleanMode) return;
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 720;
    const seen = new Set();

    const syncBar = (key, wx, wy, wz, hp, maxHp, label, barClass) => {
      if (maxHp <= 0 || hp <= 0) return;
      this._projBarVec.set(wx, wy, wz).project(camera);
      if (this._projBarVec.z > 1 || this._projBarVec.z < -1) return;
      const sx = (this._projBarVec.x * 0.5 + 0.5) * vw;
      const sy = (-this._projBarVec.y * 0.5 + 0.5) * vh;
      if (sx < -60 || sx > vw + 60 || sy < -40 || sy > vh + 40) return;

      seen.add(key);
      let rec = this._hpBarEls.get(key);
      if (!rec) {
        const el = document.createElement('div');
        el.className = `entity-hp-bar ${barClass || ''}`.trim();
        let lblEl = null;
        if (label) {
          lblEl = document.createElement('div');
          lblEl.className = 'entity-hp-label';
          lblEl.textContent = label;
          el.appendChild(lblEl);
        }
        const track = document.createElement('div');
        track.className = 'entity-hp-track';
        const fill = document.createElement('div');
        fill.className = 'entity-hp-fill';
        track.appendChild(fill);
        el.appendChild(track);
        this.hpBarsContainer.appendChild(el);
        rec = { el, fill, lblEl };
        this._hpBarEls.set(key, rec);
      }
      rec.el.style.left = `${sx.toFixed(1)}px`;
      rec.el.style.top = `${sy.toFixed(1)}px`;
      rec.fill.style.width = `${Math.max(0, Math.min(100, (hp / maxHp) * 100)).toFixed(1)}%`;
    };

    for (const g of this.goblins) {
      if (!g.dead && g.type === 'goblin_brute' && g.hp < g.maxHp) {
        syncBar(g, g.x, g.height + 0.35, g.z, g.hp, g.maxHp, null, 'bar-brute');
      }
    }
    if (this.thief && !this.thief.dead && this.thief.hp < this.thief.maxHp) {
      syncBar(this.thief, this.thief.x, this.thief.height + 0.32, this.thief.z, this.thief.hp, this.thief.maxHp, null, 'bar-thief');
    }
    if (this.boss && !this.boss.dead && (this.boss.spotted || this.boss.hp < this.boss.maxHp)) {
      syncBar(this.boss, this.boss.x, this.boss.height + 0.55, this.boss.z, this.boss.hp, this.boss.maxHp, 'KILN OVERSEER', 'bar-boss');
    }
    for (const ks of (this.dungeon.keystones || [])) {
      if (!ks.destroyed && ks.hp < ks.maxHp) {
        syncBar(ks, ks.x, 2.35, ks.z, ks.hp, ks.maxHp, null, 'bar-stone');
      }
    }
    for (const cw of (this.dungeon.crackedWalls || [])) {
      if (!cw.destroyed && cw.hp < cw.maxHp) {
        syncBar(cw, cw.x, 2.15, cw.z, cw.hp, cw.maxHp, null, 'bar-stone');
      }
    }

    for (const [k, rec] of this._hpBarEls.entries()) {
      if (!seen.has(k)) {
        rec.el.remove();
        this._hpBarEls.delete(k);
      }
    }
  }

  _updateThief(dt, time) {
    const th = this.thief;
    if (!th || th.dead) return;

    th.hurtTimer = Math.max(0, th.hurtTimer - dt);
    th.fleeCooldown = Math.max(0, th.fleeCooldown - dt);
    th.stealBanterCooldown = Math.max(0, th.stealBanterCooldown - dt);
    th.rootedTimer = Math.max(0, (th.rootedTimer || 0) - dt);
    const thRooted = th.rootedTimer > 0;
    if (th.rootRing) {
      th.rootRing.visible = thRooted;
      if (thRooted) th.rootRing.scale.setScalar(0.94 + Math.sin(time * 16) * 0.08);
    }

    const slow = this.traps.getSpeedMultiplier(th.x, th.z) * this._gasSlowAt(th.x, th.z);
    const spd = th.speed * slow;

    let nearestLoot = null;
    let nearestLootIdx = -1;
    let nearestLootDist = Infinity;
    const scanCap = th.active ? Infinity : 18.0;
    for (let i = 0; i < this.loot.length; i++) {
      const l = this.loot[i];
      if (l.age < 0.15 || (l.kind !== 'coin' && l.kind !== 'gem')) continue;
      const d = Math.hypot(l.x - th.x, l.z - th.z);
      if (d < nearestLootDist && d <= scanCap) {
        nearestLootDist = d;
        nearestLoot = l;
        nearestLootIdx = i;
      }
    }

    const px = this.player.x;
    const pz = this.player.z;
    const pDist = Math.hypot(px - th.x, pz - th.z);
    if (pDist < 9.5 || nearestLoot) th.active = true;

    let moveX = 0;
    let moveZ = 0;

    if (!thRooted) {
      let dodging = false;
      for (const pr of this.projectiles) {
        if (!pr.isEnemy) {
          const pdx = th.x - pr.x;
          const pdz = th.z - pr.z;
          const pd = Math.hypot(pdx, pdz);
          if (pd < 3.0 && pd > 0.05) {
            const st = this._steerWalkable(th.x, th.z, pdx / pd, pdz / pd, th.radius);
            moveX = st.dirX * spd * 1.15;
            moveZ = st.dirZ * spd * 1.15;
            th.facing = Math.atan2(st.dirX, st.dirZ);
            dodging = true;
            break;
          }
        }
      }

      if (!dodging) {
        const grabUrgent = nearestLoot && nearestLootDist < 1.6;
        if (pDist < 5.5 && !grabUrgent) {
          const awayX = (th.x - px) / Math.max(0.05, pDist);
          const awayZ = (th.z - pz) / Math.max(0.05, pDist);
          const st = this._steerWalkable(th.x, th.z, awayX, awayZ, th.radius, 1.35);
          moveX = st.dirX * spd;
          moveZ = st.dirZ * spd;
          th.facing = Math.atan2(st.dirX, st.dirZ);
          if (th.fleeCooldown <= 0) {
            th.fleeCooldown = 5.0;
            this._triggerBanter('thief_flee', th);
          }
        } else if (nearestLoot) {
          const ldx = nearestLoot.x - th.x;
          const ldz = nearestLoot.z - th.z;
          const ld = Math.max(0.05, nearestLootDist);
          const st = this._steerWalkable(th.x, th.z, ldx / ld, ldz / ld, th.radius, 0.9);
          moveX = st.dirX * spd;
          moveZ = st.dirZ * spd;
          th.facing = Math.atan2(ldx, ldz);
          if (nearestLootDist < 0.85 && nearestLootIdx >= 0) {
            const stolen = this.loot.splice(nearestLootIdx, 1)[0];
            this.group.remove(stolen.mesh);
            th.stolenLoot.push({ kind: stolen.kind, value: stolen.value });
            th.lastStealTime = this._elapsedTime || 0;
            this._updateThiefBagScale();
            this.audio.playThiefSteal?.();
            this._tmpVec.set(th.x, 1.35, th.z);
            this.effects.spawnPopup('YOINK!', this._tmpVec, '#c89eff');
            if (th.stealBanterCooldown <= 0) {
              th.stealBanterCooldown = 2.6;
              this._triggerBanter('thief_steal', th);
            }
          }
        } else if (th.patrol && th.patrol.length > 0) {
          if (th.waitTimer > 0) {
            th.waitTimer -= dt;
            th.facing += Math.sin(time * 3.1 + th.phase) * dt * 1.4;
          } else {
            const wp = th.patrol[th.patrolIdx % th.patrol.length];
            const wdx = wp.x - th.x;
            const wdz = wp.z - th.z;
            const wd = Math.hypot(wdx, wdz);
            if (wd < 0.6) {
              th.patrolIdx = (th.patrolIdx + 1) % th.patrol.length;
              th.waitTimer = 0.6 + Math.random() * 0.9;
            } else {
              const pspd = spd * 0.62;
              moveX = (wdx / wd) * pspd;
              moveZ = (wdz / wd) * pspd;
              th.facing = Math.atan2(wdx, wdz);
            }
          }
        }
      }
      th.vx *= 1 - Math.min(1, dt * 8.0);
      th.vz *= 1 - Math.min(1, dt * 8.0);
    } else {
      th.vx = 0;
      th.vz = 0;
    }

    let nextT = this.dungeon.resolveCircleCollision(th.x + (moveX + th.vx) * dt, th.z + (moveZ + th.vz) * dt, th.radius);
    nextT = this._resolveBlockerCollisions(nextT.x, nextT.z, th.radius);
    th.x = nextT.x;
    th.z = nextT.z;
    th.mesh.position.set(th.x, 0, th.z);
    th.mesh.rotation.y = th.facing;

    const movingT = Math.hypot(moveX, moveZ) > 0.25;
    if (movingT) th.phase += dt * 13.0;
    this._animateCharacter(th.rig, th.mesh, movingT ? Math.floor(th.phase * 2) / 2 : 0, th.hurtTimer > 0, false, movingT);
  }

  _animateCharacter(rig, rootMesh, walkPhase, actionFlag, dashFlag, isMoving = true) {
    const sw = isMoving ? Math.sin(walkPhase) * 0.16 : 0;
    if (rig.lLeg) rig.lLeg.rotation.x = sw;
    if (rig.rLeg) rig.rLeg.rotation.x = -sw;
    if (rig.lArm) rig.lArm.rotation.x = -sw * 1.1;
    if (rig.rArm) rig.rArm.rotation.x = actionFlag ? -1.15 : sw * 1.1;
    const bounce = isMoving ? Math.abs(Math.sin(walkPhase)) * 0.07 : 0;
    if (dashFlag) {
      rootMesh.scale.set(1.18, 0.78, 1.18);
    } else if (actionFlag) {
      rootMesh.scale.set(0.94, 1.09, 0.94);
    } else {
      rootMesh.scale.set(1.0 + bounce * 0.4, 1.0 - bounce * 0.6, 1.0 + bounce * 0.4);
    }
  }

  clear() {
    for (const id of this._pendingTimers) {
      clearTimeout(id);
    }
    this._pendingTimers = [];

    for (const c of this.gasClouds) {
      this.scene.remove(c.glow);
      c.glow.geometry.dispose();
      c.glow.material.dispose();
    }
    this.gasClouds = [];

    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
    this.traps.clear();
    this._clearHpBars();
    this.goblins = [];
    this.boss = null;
    this.thief = null;
    this.healingPotion = null;
    this.potionPickups = [];
    this.reagentPickups = [];
    this.blockers = [];
    this.urns = [];
    this.chests = [];
    this.kegs = [];
    this.tables = [];
    this.projectiles = [];
    this.loot = [];
    this.visitedTiles.clear();
    this.exitDiscovered = false;
    this.nearestInteractChest = null;
    this.nearestInteractStation = null;
    this.nearestInteractTrap = null;
    this.nearestInteractTarget = null;
    this.onInteractPrompt?.(null);
  }
}
