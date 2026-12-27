import * as THREE from 'three';
import { TrapManager } from './traps.js';
import { SpecialRoomManager } from './specialRooms.js';
import { PlayerAnimator } from './playerAnimation.js';
import { GoblinAnimator } from './goblinAnimation.js';
import { DungeonNavigator } from './goblinNavigation.js';
import {
  GOBLIN_ROLE_CONFIG,
  initGoblinAIState,
  updateGoblinMovement,
  updateThiefMovement,
  updateBossPathing,
} from './goblinAI.js';
import { quantizeTime, quantizeSteps } from './animTiming.js';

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

const BOUNCE_SPEEDS = { ember: 11.5, cluster: 10.5, breach: 9.0, gas: 10.5 };
const BOUNCE_GRAVITY = 22.0;
const BOUNCE_FLOOR_Y = 0.18;
const BOUNCE_HOP_VY = 5.4;
const BOUNCE_HIT_RADIUS = 0.22;
const MAX_BOUNCING_PROJECTILES = 24;

const CHEST_INTERACT_DIST = 1.65;
const STATION_INTERACT_DIST = 2.15;
const TRAP_INTERACT_DIST = 2.1;

export function pointToSegmentDistSq(px, pz, ax, az, bx, bz) {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  let t = 0;
  if (lenSq > 1e-10) {
    t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
  }
  const cx = ax + abx * t;
  const cz = az + abz * t;
  const dx = px - cx;
  const dz = pz - cz;
  return { distSq: dx * dx + dz * dz, t, cx, cz };
}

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
  { id: 'sovereign_draft', name: 'Sovereign Elixir', cost: { sulfur: 2, moss: 2, iron: 2, aether: 2 }, desc: 'Floor 10 Capstone: Full Heal + Kiln Overcharge +2 charges to ALL 4 flasks +1 Ward Kit!', previewSlug: 'golden_relic', category: 'capstone', floor10Only: true },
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
  if (entity.isFinalBoss) return { theme: 'king', speakerId: entity.speakerId || 777 };
  if (entity.isBoss) return { theme: 'brute', speakerId: entity.speakerId || 888 };
  if (entity.isThief) return { theme: 'thief', speakerId: entity.speakerId || 999 };
  if (entity.type === 'goblin_bomber') return { theme: 'bomber', speakerId: entity.speakerId || 200 };
  if (entity.type === 'goblin_brute') return { theme: 'brute', speakerId: entity.speakerId || 300 };
  if (entity.type === 'goblin_grunt') return { theme: 'goblin', speakerId: entity.speakerId || 100 };
  return { theme: 'alchemist', speakerId: 0 };
}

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
    this.specialRooms = new SpecialRoomManager(scene, assets, dungeon, effects, audio, this);
    this.navigator = new DungeonNavigator();
    this._aiCtx = {
      navigator: this.navigator,
      dungeon: this.dungeon,
      entities: this,
      traps: this.traps,
      gasSlowAt: (x, z) => this._gasSlowAt(x, z),
      onAlert: (g, sx, sz, prop) => this._alertGoblin(g, sx, sz, prop),
      onPanicBanter: (g) => this._triggerBanter('goblin_panic', g),
      onPatrolBanter: (g) => this._triggerBanter('goblin_patrol', g),
      onBomberThrow: (g, tx, tz) => {
        this.spawnProjectile(g.x, g.z, 0.9, tx, tz, 'ember', true, 0.85, 2.5, false);
        this._triggerBanter('goblin_throw', g);
      },
      onMeleeHit: (g, dmg) => {
        if (this.player && this.player.invuln <= 0) this.hurtPlayer(dmg);
      },
      onBruteWindup: (g) => {
        this._tmpVec.set(g.x, g.height + 0.35, g.z);
        this.effects.spawnPopup('CHARGE!', this._tmpVec, '#ff9842');
        this.audio.playTrapClick?.();
      },
      onBruteChargeStart: (g) => {
        this._tmpVec.set(g.x, 0.12, g.z);
        this.effects.spawnDashDust?.(this._tmpVec);
      },
      onThiefFleeBanter: (th) => this._triggerBanter('thief_flee', th),
      onThiefSteal: (th, lootIdx) => this._handleThiefSteal(th, lootIdx),
    };

    this.player = null;
    this.goblins = [];
    this.boss = null;
    this.thief = null;
    this.sovereignAnvil = null;
    this.throneBanners = [];
    this.goldenRelic = null;
    this.relicOutcome = null;
    this.finalBossDefeated = false;
    this.activeMutators = {};
    this._lockedPortalToastCd = 0;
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
    this.nearestInteractSpecial = null;
    this.nearestInteractStation = null;
    this.nearestInteractTrap = null;
    this.nearestInteractTarget = null;
    this.hoveredInteractTarget = null;

    this._carriedHeal = false;
    this._wardKits = 1;
    this._reagents = { sulfur: 2, moss: 2, iron: 1, aether: 1 };
    this._potionCharges = { ember: 0, cluster: 0, breach: 0, gas: 0 };
    this._pendingTimers = [];
    this._nextSpeakerId = 1;
    this._deniedCooldown = 0;
    this.cooldownMultiplier = 1.0;
    this._portalBanterDone = false;
    this._cullSphere = new THREE.Sphere(new THREE.Vector3(), 3.2);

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
    this._hoverCenterVec = new THREE.Vector3();
    this._tmpVec = new THREE.Vector3();
    this._projBarVec = new THREE.Vector3();
    this._mutedAimBase = new THREE.Color(0x7c7684);
    this._tmpAimCol = new THREE.Color();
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

    this.interactHandGroup = this._createInteractHandMesh();
    this.interactHandGroup.visible = false;
    this.scene.add(this.interactHandGroup);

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
    this.onOpenSpecialModal = null;
    this.onFinalBossDefeated = null;
    this.onRelicResolved = null;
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
      friendlyFireHits: 0,
      bossesDefeated: 0,
      floor: 1,
    };
  }

  setMutators(mutators = {}) {
    this.activeMutators = mutators && typeof mutators === 'object' ? { ...mutators } : {};
  }

  grantFinalePracticeKit() {
    this._reagents = { sulfur: 4, moss: 4, iron: 4, aether: 4 };
    this._wardKits = 2;
    this._carriedHeal = true;
    this._potionCharges = { ember: 2, cluster: 2, breach: 3, gas: 2 };
    if (this.player) {
      this.player.reagents = { ...this._reagents };
      this.player.wardKits = this._wardKits;
      this.player.carriedHeal = true;
      for (const id of POTION_IDS) {
        this.player.potions[id].charges = this._potionCharges[id];
      }
      this.onReagentsChange?.(this.player.reagents, this.player.wardKits);
      this.onHealChange?.(true);
      this.onPotionsChange?.(this.getPotionsState());
    }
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
      this.player.temperBuff = null;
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

  _getEffectiveCooldown(potionId) {
    const spec = POTION_SPECS[potionId];
    if (!spec) return 1.0;
    const temperCd = (potionId === 'breach' && this.player?.temperBuff === 'breach_cd') ? 0.75 : 1.0;
    return spec.cooldown * this.cooldownMultiplier * (this.player?.overcharged ? 0.75 : 1.0) * temperCd;
  }

  setCooldownMultiplier(mult) {
    const parsed = Number(mult);
    this.cooldownMultiplier = Number.isFinite(parsed) ? Math.max(0.5, Math.min(3.0, parsed)) : 1.0;
    if (this.player?.potions) {
      for (const id of POTION_IDS) {
        const eff = this._getEffectiveCooldown(id);
        this.player.potions[id].cooldown = Math.min(this.player.potions[id].cooldown, eff);
      }
    }
    this.onPotionsChange?.(this.getPotionsState());
  }

  getPotionsState() {
    const out = {};
    for (const id of POTION_IDS) {
      const pSlot = this.player?.potions?.[id];
      out[id] = {
        cooldown: pSlot ? pSlot.cooldown : 0,
        maxCooldown: this._getEffectiveCooldown(id),
        charges: pSlot ? pSlot.charges : (this._potionCharges[id] || 0),
      };
    }
    out.reagents = this.player ? { ...this.player.reagents } : { ...this._reagents };
    out.wardKits = this.player ? this.player.wardKits : this._wardKits;
    out.carriedHeal = this.player ? Boolean(this.player.carriedHeal) : this._carriedHeal;
    out.overcharged = Boolean(this.player?.overcharged);
    out.temperBuff = this.player?.temperBuff || null;
    return out;
  }

  _createInteractHandMesh() {
    const group = new THREE.Group();
    const handPivot = new THREE.Group();
    const fingersPivot = new THREE.Group();

    const gloveMat = new THREE.MeshStandardMaterial({
      color: 0xf4dbb8,
      emissive: 0xffb85c,
      emissiveIntensity: 0.28,
      roughness: 0.78,
      metalness: 0.04,
    });
    const cuffMat = new THREE.MeshStandardMaterial({
      color: 0x5c52b8,
      emissive: 0x382e80,
      emissiveIntensity: 0.18,
      roughness: 0.84,
      metalness: 0.04,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xffcf54,
      emissive: 0xffae2b,
      emissiveIntensity: 0.35,
      roughness: 0.62,
      metalness: 0.18,
    });

    // Indigo wrist cuff + gold trim ring
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.16, 12), cuffMat);
    cuff.position.set(0, -0.22, 0);
    const cuffTrim = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.022, 8, 18), goldMat);
    cuffTrim.rotation.x = Math.PI * 0.5;
    cuffTrim.position.set(0, -0.145, 0);

    // Sculpted clay palm
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.165, 12, 10), gloveMat);
    palm.scale.set(1.12, 1.05, 0.56);
    palm.position.set(0, 0.0, 0);

    // Angled thumb
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.044, 0.11, 6, 8), gloveMat);
    thumb.position.set(-0.205, 0.02, 0.03);
    thumb.rotation.z = 0.72;
    thumb.rotation.x = 0.22;

    // 4 slightly splayed, gently curled fingers mounted on fingersPivot
    fingersPivot.position.set(0, 0.11, 0);
    const fingerSpecs = [
      { x: -0.115, y: 0.125, len: 0.17, r: 0.038, rz: 0.12 }, // index
      { x: -0.038, y: 0.155, len: 0.21, r: 0.040, rz: 0.03 }, // middle
      { x: 0.042, y: 0.142, len: 0.19, r: 0.038, rz: -0.04 }, // ring
      { x: 0.118, y: 0.105, len: 0.14, r: 0.034, rz: -0.14 }, // pinky
    ];
    for (const fs of fingerSpecs) {
      const finger = new THREE.Mesh(new THREE.CapsuleGeometry(fs.r, fs.len, 6, 8), gloveMat);
      finger.position.set(fs.x, fs.y, 0.015);
      finger.rotation.z = fs.rz;
      finger.rotation.x = 0.18;
      fingersPivot.add(finger);
    }

    handPivot.add(cuff, cuffTrim, palm, thumb, fingersPivot);
    handPivot.rotation.x = 0.30;
    group.add(handPivot);

    // Ground halo ring on XZ plane at y = 0.035
    const baseRingGeo = new THREE.RingGeometry(0.56, 0.70, 28);
    baseRingGeo.rotateX(-Math.PI * 0.5);
    const baseRingMat = new THREE.MeshBasicMaterial({
      color: 0xffd25a,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const baseRing = new THREE.Mesh(baseRingGeo, baseRingMat);
    baseRing.position.set(0, 0.035, 0);
    group.add(baseRing);

    group.userData = { handPivot, fingersPivot, baseRing };
    return group;
  }

  /**
   * Dynamically spawns a fully initialized goblin (rig, GoblinAnimator, rootRing, AI state)
   * so special rooms (Wishing Well curse, Goblin Casino ambush) never crash pathfinding.
   */
  spawnBonusGoblin(x, z, type = 'goblin_grunt', aiState = 'chase') {
    const isBrute = type === 'goblin_brute';
    const radius = isBrute ? 0.52 : 0.36;
    let resolved = this.dungeon.resolveCircleCollision(x, z, radius);
    resolved = this._resolveBlockerCollisions(resolved.x, resolved.z, radius);

    const m = this.assets.clone(type);
    m.position.set(resolved.x, 0, resolved.z);
    m.add(this.effects.createContactShadow(isBrute ? 0.64 : 0.48, 0.94));
    this.group.add(m);

    const roleCfg = GOBLIN_ROLE_CONFIG[type] || GOBLIN_ROLE_CONFIG.goblin_grunt;
    const goblinRec = {
      mesh: m,
      rig: findAnimRig(m),
      animator: new GoblinAnimator(m, this.assets.getAnimations?.(type) || []),
      rootRing: this._createRootRing(m),
      speakerId: this._nextSpeakerId++,
      x: resolved.x,
      z: resolved.z,
      homeX: resolved.x,
      homeZ: resolved.z,
      type,
      hp: isBrute ? 85 : (type === 'goblin_bomber' ? 36 : 40),
      maxHp: isBrute ? 85 : (type === 'goblin_bomber' ? 36 : 40),
      radius,
      height: isBrute ? 1.55 : 1.15,
      speed: roleCfg.speed,
      facing: Math.PI * 0.5,
      phase: Math.random() * 10,
      attackCooldown: 1.5,
      meleeAnimCooldown: 0,
      hurtTimer: 0,
      rootedTimer: 0,
      vx: 0,
      vz: 0,
      dead: false,
      aiState,
      patrol: [{ x: resolved.x, z: resolved.z }],
      patrolIdx: 0,
      waitTimer: 0,
      loseSightTimer: 0,
      alertTimer: 0,
      hopTimer: 0.3,
      panicCooldown: 0,
      patrolBanterTimer: 6.0,
    };
    initGoblinAIState(goblinRec);
    this.goblins.push(goblinRec);
    return goblinRec;
  }

  _triggerInteractTarget(target) {
    if (!target || !this.player) return false;
    if (target.kind === 'chest') {
      if (!target.ref || target.ref.opened) return false;
      this._openChestRecord(target.ref, false);
      if (this.nearestInteractChest === target.ref) {
        this.nearestInteractChest = null;
        this.nearestInteractTarget = null;
        this.onInteractPrompt?.(null);
      }
      return true;
    }
    if (target.kind === 'relic') {
      return this.claimGoldenRelic(false);
    }
    if (target.kind === 'anvil') {
      return this._openSovereignAnvilModal();
    }
    if (target.kind === 'special') {
      return this.specialRooms.interact(target);
    }
    if (target.kind === 'station') {
      this.onOpenAlchemyStation?.(target.ref);
      return true;
    }
    if (target.kind === 'trap') {
      return this.useWardKit();
    }
    return false;
  }

  _findHoveredInteractable(hitPoint) {
    if (!this.player || !hitPoint) return null;
    const px = this.player.x;
    const pz = this.player.z;
    const ray = this._raycaster.ray;
    let best = null;
    let bestScore = Infinity;
    let bestPriority = Infinity;

    const consider = (kind, ref, cy, sphereR, groundR, priority) => {
      this._hoverCenterVec.set(ref.x, cy, ref.z);
      const rayDistSq = ray.distanceSqToPoint(this._hoverCenterVec);
      const groundDist = Math.hypot(hitPoint.x - ref.x, hitPoint.z - ref.z);
      const hitRay = rayDistSq <= sphereR * sphereR;
      const hitGround = groundDist <= groundR;
      if (!hitRay && !hitGround) return;
      const rayNorm = Math.sqrt(rayDistSq) / sphereR;
      const groundNorm = groundDist / groundR;
      const score = Math.min(rayNorm, groundNorm);
      if (score < bestScore - 1e-4 || (Math.abs(score - bestScore) <= 1e-4 && priority < bestPriority)) {
        bestScore = score;
        bestPriority = priority;
        best = { kind, ref };
      }
    };

    if (this.goldenRelic && !this.goldenRelic.resolved) {
      if (Math.hypot(px - this.goldenRelic.x, pz - this.goldenRelic.z) < 2.2) {
        consider('relic', this.goldenRelic, 0.55, 0.92, 0.92, -1);
      }
    }
    if (this.sovereignAnvil && !this.sovereignAnvil.used) {
      if (Math.hypot(px - this.sovereignAnvil.x, pz - this.sovereignAnvil.z) < 2.15) {
        consider('anvil', this.sovereignAnvil, 0.55, 0.95, 0.95, 0);
      }
    }
    for (const c of this.chests) {
      if (c.opened) continue;
      if (Math.hypot(px - c.x, pz - c.z) < CHEST_INTERACT_DIST) {
        consider('chest', c, 0.45, 0.78, 0.78, 0);
      }
    }
    for (const tb of this.tables) {
      if (Math.hypot(px - tb.x, pz - tb.z) < STATION_INTERACT_DIST) {
        consider('station', tb, 0.50, 0.98, 0.98, 1);
      }
    }
    if (this.player.wardKits > 0) {
      const traps = this.traps?.traps || [];
      for (const t of traps) {
        if (t.disarmed) continue;
        if (Math.hypot(px - t.x, pz - t.z) < TRAP_INTERACT_DIST) {
          const sr = Math.max(0.90, t.radius || 0.94);
          const gr = Math.max(0.95, t.radius || 0.94);
          consider('trap', t, 0.15, sr, gr, 2);
        }
      }
    }
    return best;
  }

  setCleanMode(flag) {
    this.cleanMode = flag;
    this.reticleGroup.visible = !flag;
    this.arcDots.forEach((d) => { d.visible = !flag; });
    if (flag && this.interactHandGroup) this.interactHandGroup.visible = false;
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
      animator: new PlayerAnimator(pMesh, this.assets.getAnimations?.('alchemist') || []),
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
      temperBuff: null,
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
      vx: 0, vz: 0,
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

    // 3. Treasure Chests (hollow cavity, separate Lid, Padlock & Treasure nodes; snugged against adjacent walls!)
    for (const c of (layout.chests || [])) {
      const p = toWorld(c.tx, c.tz);
      let cx = p.x;
      let cz = p.z;
      if (c.wallDist === 1 && c.wallDir) {
        const snug = 0.24;
        if (c.wallDir === 'n') cz -= snug;
        else if (c.wallDir === 's') cz += snug;
        else if (c.wallDir === 'w') cx -= snug;
        else if (c.wallDir === 'e') cx += snug;
      }
      const m = this.assets.clone(c.type);
      m.position.set(cx, 0, cz);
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
        treasure: m.getObjectByName('Treasure') || findNode(m, 'Treasure'),
        innerGlow,
        x: cx, z: cz,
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

    // 9. Traps (Spikes, Flame Vent, Goo Basin, Pentagram) & Special Room centerpiece
    this.traps.spawn(layout.traps || [], toWorld);
    this.specialRooms.spawn(layout);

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

      const roleCfg = GOBLIN_ROLE_CONFIG[g.type] || GOBLIN_ROLE_CONFIG.goblin_grunt;
      const goblinRec = {
        mesh: m,
        rig: findAnimRig(m),
        animator: new GoblinAnimator(m, this.assets.getAnimations?.(g.type) || []),
        rootRing: this._createRootRing(m),
        speakerId: this._nextSpeakerId++,
        x: p.x, z: p.z,
        homeX: p.x, homeZ: p.z,
        type: g.type,
        hp: isBrute ? 85 : (g.type === 'goblin_bomber' ? 36 : 40),
        maxHp: isBrute ? 85 : (g.type === 'goblin_bomber' ? 36 : 40),
        radius: isBrute ? 0.52 : 0.36,
        height: isBrute ? 1.55 : 1.15,
        speed: roleCfg.speed,
        facing: -Math.PI * 0.5,
        phase: Math.random() * 10,
        attackCooldown: 1.5 + Math.random() * 1.5,
        meleeAnimCooldown: 0,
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
      };
      initGoblinAIState(goblinRec);
      this.goblins.push(goblinRec);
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
        animator: new GoblinAnimator(tMesh, this.assets.getAnimations?.('goblin_thief') || []),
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
        speed: GOBLIN_ROLE_CONFIG.goblin_thief.speed,
        facing: Math.PI * 0.5,
        phase: Math.random() * 10,
        hurtTimer: 0,
        rootedTimer: 0,
        vx: 0, vz: 0,
        dead: false,
        active: false,
        aiState: 'patrol',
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
      initGoblinAIState(this.thief);
      this._updateThiefBagScale();
    }

    // 11b. Floor 10 Sovereign Tempering Anvil & Imperial Throne Banners
    if (layout.sovereignAnvil && this.assets.models.get('sovereign_anvil')) {
      const ap = toWorld(layout.sovereignAnvil.tx, layout.sovereignAnvil.tz);
      const aMesh = this.assets.clone('sovereign_anvil');
      aMesh.position.set(ap.x, 0, ap.z);
      aMesh.rotation.y = layout.sovereignAnvil.rotY || 0;
      aMesh.add(this.effects.createContactShadow(0.76, 0.84));
      const aGlow = this.effects.createGlowPool(0xffae38, 0.72, 0.42);
      aGlow.position.set(0, 0.03, 0);
      aMesh.add(aGlow);
      this.group.add(aMesh);
      this.sovereignAnvil = {
        mesh: aMesh,
        x: ap.x,
        z: ap.z,
        glow: aGlow,
        glowNode: findNode(aMesh, 'AnvilGlow'),
        used: false,
      };
      this.dungeon.colliders.push({ x: ap.x, z: ap.z, hx: 0.55, hz: 0.42, active: true, kind: 'anvil' });
    }

    if (Array.isArray(layout.throneBanners) && this.assets.models.get('throne_banner')) {
      for (const tb of layout.throneBanners) {
        const bp = toWorld(tb.tx, tb.tz);
        const bm = this.assets.clone('throne_banner');
        bm.position.set(bp.x, 0, bp.z);
        bm.rotation.y = tb.rotY || 0;
        bm.add(this.effects.createContactShadow(0.45, 0.75));
        this.group.add(bm);
        this.throneBanners.push({
          mesh: bm,
          clothNode: findNode(bm, 'BannerCloth'),
          phase: (tb.tx * 1.7 + tb.tz * 2.3) % 6.28,
        });
      }
    }

    // Apply Glass Alchemist mutator (3 Max VIT)
    if (this.activeMutators?.glass_alchemist && this.player) {
      this.player.maxHp = 3;
      this.player.hp = Math.min(this.player.hp, 3);
    }

    // Pre-stock Master Thief on Floor 10 with gleaming stolen gold
    if (layout.thief?.isMasterThief && this.thief) {
      this.thief.isMasterThief = true;
      this.thief.hp = 120;
      this.thief.maxHp = 120;
      for (let k = 0; k < 6; k++) {
        this.thief.stolenLoot.push({ kind: k === 0 ? 'gem' : 'coin', value: k === 0 ? 50 : 15 });
      }
      this._updateThiefBagScale();
    }

    // 12. Kiln Overseer Mini-Boss (every 3rd floor!) OR Final Boss Kiln-King Krag (Floor 10!)
    if (layout.boss) {
      this.audio?.preloadGroup?.('boss');
      const bp = toWorld(layout.boss.tx, layout.boss.tz);
      const isFinalBoss = Boolean(layout.boss.isFinalBoss || layout.boss.type === 'boss_kiln_king');
      const bMesh = this.assets.clone(layout.boss.type || 'boss_kiln_golem');
      bMesh.position.set(bp.x, 0, bp.z);
      bMesh.add(this.effects.createContactShadow(isFinalBoss ? 1.25 : 0.95, 0.94));
      const slamRing = new THREE.Mesh(this._bossSlamGeo, this._bossSlamMat);
      slamRing.position.set(0, 0.05, 0);
      slamRing.visible = false;
      bMesh.add(slamRing);
      let bossGlow = null;
      if (isFinalBoss) {
        bossGlow = this.effects.createGlowPool(0xff8c24, 1.35, 0.42);
        bossGlow.position.set(0, 0.03, 0);
        bMesh.add(bossGlow);
      }
      this.group.add(bMesh);

      const patrolWorld = Array.isArray(layout.boss.patrol) && layout.boss.patrol.length > 0
        ? layout.boss.patrol.map((pt) => toWorld(pt.tx, pt.tz))
        : [{ x: bp.x, z: bp.z }];
      const overfiredHeat = Math.max(0, (layout.floorNum || 1) - 10);
      const bHp = isFinalBoss ? 720 : (260 + (layout.floorNum || 3) * 30 + overfiredHeat * 45);
      this.boss = {
        mesh: bMesh,
        rig: findAnimRig(bMesh),
        glazeShield: isFinalBoss ? findNode(bMesh, 'GlazeShield') : null,
        furnaceCore: isFinalBoss ? findNode(bMesh, 'FurnaceCore') : null,
        crownNode: isFinalBoss ? findNode(bMesh, 'CrownNode') : null,
        bossGlow,
        rootRing: this._createRootRing(bMesh),
        slamRing,
        speakerId: this._nextSpeakerId++,
        x: bp.x, z: bp.z,
        homeX: bp.x, homeZ: bp.z,
        type: layout.boss.type || 'boss_kiln_golem',
        name: layout.boss.name || 'Kiln Overseer',
        isBoss: true,
        isFinalBoss,
        bossPhase: 1,
        stunTimer: 0,
        cannonRecoil: 0,
        volleyTimer: 3.4,
        tantrumTimer: 5.5,
        magmaOrbTimer: 2.8,
        summonCooldown: 0,
        glazeHintShown: false,
        hp: bHp,
        maxHp: bHp,
        radius: isFinalBoss ? 1.05 : 0.85,
        height: isFinalBoss ? 2.55 : 2.05,
        speed: isFinalBoss ? 2.45 : (2.3 + overfiredHeat * 0.12),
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
        slamTimer: isFinalBoss ? 4.2 : 4.5,
        slamWindup: 0,
      };
      initGoblinAIState(this.boss);
    }

    this.navigator.sync(this.dungeon, this);
    this._markVisitedAround(pSpawn.x, pSpawn.z);

    this.aimPos.set(pSpawn.x + 4.0, 0, pSpawn.z);
    this.nearestInteractChest = null;
    this.nearestInteractSpecial = null;
    this.nearestInteractStation = null;
    this.nearestInteractTrap = null;
    this.nearestInteractTarget = null;
    this.hoveredInteractTarget = null;
    if (this.interactHandGroup) this.interactHandGroup.visible = false;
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
    if (c.treasure) c.treasure.visible = false;
    c.lidAnimating = true;
    c.lidAnim = 0;
    c.lidDuration = isBlast ? 0.16 : 0.30;
    c.lidTarget = isBlast ? -2.10 : -1.95;
    c.wobble = isBlast ? 0.28 : 0.16;
    if (c.innerGlow) c.innerGlow.material.opacity = 0.0;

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
    for (const [k, amt] of Object.entries(cost || {})) {
      if (k === 'gold') {
        if (Number(this.stats.coins || 0) < amt) return false;
      } else if (Number(this.player.reagents[k] || 0) < amt) {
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
    } else if (recipeId === 'sovereign_draft') {
      this.player.hp = this.player.maxHp;
      this.player.overcharged = true;
      for (const id of POTION_IDS) {
        this.player.potions[id].charges += 2;
        this._potionCharges[id] = this.player.potions[id].charges;
      }
      this.player.wardKits += 1;
      this._wardKits = this.player.wardKits;
      this._tmpVec.set(this.player.x, 0.55, this.player.z);
      this.effects.spawnHealSparkles(this._tmpVec, 18);
      this.onPlayerHit?.(this.player.hp);
      popupMsg = 'SOVEREIGN ELIXIR BREWED!';
      popupCol = '#ffe066';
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

  _tryPlayerThrow(potionId, bouncing = false) {
    if (!this.player) return false;
    const spec = POTION_SPECS[potionId];
    const slot = this.player.potions[potionId];
    if (!spec || !slot) return false;

    if (slot.cooldown <= 0) {
      slot.cooldown = this._getEffectiveCooldown(potionId);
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

    this.spawnProjectile(this.player.x, this.player.z, bouncing ? 0.95 : 1.05, this.aimPos.x, this.aimPos.z, potionId, false, null, null, false, bouncing);
    this.player.throwCooldown = 0.20; // tiny global throw cadence gate
    this.player.throwAnim = 0.42;
    this.player.animator?.triggerThrow(0.42);
    this.onPotionsChange?.(this.getPotionsState());
    return true;
  }

  throwPotion(targetX, targetZ, potionId = 'ember', isEnemy = false, bouncing = false) {
    const startX = isEnemy ? targetX : this.player.x;
    const startZ = isEnemy ? targetZ : this.player.z;
    if (!isEnemy && this.player) {
      this.player.throwAnim = 0.42;
      this.player.animator?.triggerThrow(0.42);
      const dx = targetX - startX;
      const dz = targetZ - startZ;
      if (Math.hypot(dx, dz) > 0.15) {
        this.player.facing = Math.atan2(dx, dz);
        this.aimPos.set(targetX, 0, targetZ);
      }
    }
    return this.spawnProjectile(startX, startZ, bouncing ? 0.95 : 1.05, targetX, targetZ, potionId, isEnemy, null, null, false, bouncing);
  }

  _disposeProjectileGlow(pr) {
    if (pr && pr.groundGlow) {
      this.group.remove(pr.groundGlow);
      pr.groundGlow.geometry?.dispose?.();
      pr.groundGlow.material?.dispose?.();
      pr.groundGlow = null;
    }
  }

  spawnProjectile(sx, sz, sy, tx, tz, potionId = 'ember', isEnemy = false, customFlight = null, customArc = null, isClusterChild = false, bouncing = false) {
    const spec = POTION_SPECS[potionId] || POTION_SPECS.ember;
    const dx = tx - sx;
    const dz = tz - sz;
    const dist = Math.hypot(dx, dz);

    if (bouncing) {
      let dirX;
      let dirZ;
      if (dist >= 0.05) {
        dirX = dx / dist;
        dirZ = dz / dist;
      } else {
        const f = this.player?.facing || 0;
        dirX = Math.sin(f);
        dirZ = Math.cos(f);
      }
      const speed = BOUNCE_SPEEDS[potionId] || 10.5;

      // Enforce MAX_BOUNCING_PROJECTILES by removing oldest bouncing flask
      let bouncingCount = 0;
      let oldestIdx = -1;
      for (let i = 0; i < this.projectiles.length; i++) {
        if (this.projectiles[i].bouncing) {
          if (oldestIdx === -1) oldestIdx = i;
          bouncingCount++;
        }
      }
      if (bouncingCount >= MAX_BOUNCING_PROJECTILES && oldestIdx !== -1) {
        const old = this.projectiles.splice(oldestIdx, 1)[0];
        this.group.remove(old.mesh);
        this._disposeProjectileGlow(old);
      }

      const m = this.assets.clone(isEnemy ? 'potion_ember' : spec.slug);
      m.scale.setScalar(1.05);
      m.position.set(sx, sy, sz);
      this.group.add(m);

      const groundGlow = this.effects.createGlowPool?.(spec.color, 0.34, 0.52) || null;
      if (groundGlow) {
        groundGlow.position.set(sx, 0.035, sz);
        this.group.add(groundGlow);
      }

      const pr = {
        mesh: m,
        groundGlow,
        x: sx, y: sy, z: sz,
        vx: dirX * speed, vy: 3.2, vz: dirZ * speed,
        gravity: BOUNCE_GRAVITY,
        ex: tx, ez: tz,
        bounces: 0,
        age: 0,
        maxAge: Infinity,
        potionId,
        spec,
        isEnemy,
        isClusterChild,
        bouncing: true,
        bounceSpeed: speed,
        hitRadius: BOUNCE_HIT_RADIUS,
        canHitPlayer: false,
        squashTimer: 0,
        wallBanterDone: false,
      };
      this.projectiles.push(pr);
      if (!isClusterChild) this.audio.playThrow();
      return pr;
    }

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

    const pr = {
      mesh: m,
      groundGlow: null,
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
      bouncing: false,
    };
    this.projectiles.push(pr);
    if (!isClusterChild) this.audio.playThrow();
    return pr;
  }

  _findBouncingHit(pr, prevX, prevZ, curX, curZ) {
    let best = null;
    const check = (kind, target) => {
      if (!target) return;
      const rad = (target.radius || 0.36) + pr.hitRadius;
      const res = pointToSegmentDistSq(target.x, target.z, prevX, prevZ, curX, curZ);
      if (res.distSq <= rad * rad && (!best || res.t < best.t)) {
        best = { kind, target, cx: res.cx, cz: res.cz, t: res.t };
      }
    };

    for (const g of this.goblins) {
      if (!g.dead) check('goblin', g);
    }
    if (this.thief && !this.thief.dead) {
      check('thief', this.thief);
    }
    if (this.boss && !this.boss.dead) {
      check('boss', this.boss);
    }
    if (this.player && pr.canHitPlayer) {
      check('player', this.player);
    }
    for (const u of this.urns) {
      if (!u.broken) check('urn', u);
    }
    for (const c of this.chests) {
      check('chest', c);
    }
    return best;
  }

  _stepBouncingProjectile(pr, dt) {
    pr.age += dt;
    pr.squashTimer = Math.max(0, (pr.squashTimer || 0) - dt);
    const subSteps = Math.max(1, Math.min(4, Math.ceil((pr.bounceSpeed * dt) / 0.22)));
    const subDt = dt / subSteps;

    for (let s = 0; s < subSteps; s++) {
      const prevX = pr.x;
      const prevZ = pr.z;
      const nx = pr.x + pr.vx * subDt;
      const nz = pr.z + pr.vz * subDt;
      pr.vy -= pr.gravity * subDt;
      pr.y += pr.vy * subDt;

      // Floor hop (never detonates on the floor)
      if (pr.y <= BOUNCE_FLOOR_Y) {
        pr.y = BOUNCE_FLOOR_Y;
        if (pr.vy < 0) {
          pr.vy = BOUNCE_HOP_VY;
          pr.squashTimer = 0.14;
          this.audio.playPotionBounce?.(true);
          this._tmpVec.set(pr.x, 0.12, pr.z);
          this.effects.spawnBounceSpark?.(this._tmpVec, pr.spec.palette);
        }
      }

      // Wall ricochet (detonates immediately on destructible secret walls; otherwise bounces)
      const hit = this.dungeon.testProjectileWallHit?.(prevX, prevZ, nx, nz, 0.16);
      if (hit && hit.hit) {
        if (hit.kind === 'cracked_wall') {
          pr.x = hit.x;
          pr.z = hit.z;
          return true;
        }
        const dot = pr.vx * hit.nx + pr.vz * hit.nz;
        if (dot < 0) {
          pr.vx -= 2 * dot * hit.nx;
          pr.vz -= 2 * dot * hit.nz;
          const spd = Math.hypot(pr.vx, pr.vz);
          if (spd > 1e-5) {
            pr.vx = (pr.vx / spd) * pr.bounceSpeed;
            pr.vz = (pr.vz / spd) * pr.bounceSpeed;
          }
        }
        pr.x = hit.x + hit.nx * 0.06;
        pr.z = hit.z + hit.nz * 0.06;
        pr.bounces++;
        pr.squashTimer = 0.14;
        this.audio.playPotionBounce?.(false);
        this._tmpVec.set(hit.x, Math.max(0.25, pr.y), hit.z);
        this.effects.spawnBounceSpark?.(this._tmpVec, pr.spec.palette);
        if (!pr.wallBanterDone && !pr.isEnemy && !pr.isClusterChild) {
          pr.wallBanterDone = true;
          this._triggerBanter('wall_bounce', this.player);
        }
      } else {
        pr.x = nx;
        pr.z = nz;
      }

      // Walkable-bounds safeguard so flasks never escape diorama edges
      if (!this._isWalkableTile(pr.x, pr.z) && this.dungeon.resolveCircleCollision) {
        const safe = this.dungeon.resolveCircleCollision(pr.x, pr.z, 0.16);
        const rnx = safe.x - pr.x;
        const rnz = safe.z - pr.z;
        const rlen = Math.hypot(rnx, rnz);
        if (rlen > 1e-5) {
          const inx = rnx / rlen;
          const inz = rnz / rlen;
          const dot = pr.vx * inx + pr.vz * inz;
          if (dot < 0) {
            pr.vx -= 2 * dot * inx;
            pr.vz -= 2 * dot * inz;
            const spd = Math.hypot(pr.vx, pr.vz);
            if (spd > 1e-5) {
              pr.vx = (pr.vx / spd) * pr.bounceSpeed;
              pr.vz = (pr.vz / spd) * pr.bounceSpeed;
            }
          }
        }
        pr.x = safe.x;
        pr.z = safe.z;
      }

      // Arm protagonist hit once clear of spawn or rebounding back toward player
      if (!pr.canHitPlayer && this.player) {
        const distToPlayer = Math.hypot(pr.x - this.player.x, pr.z - this.player.z);
        const clearDist = this.player.radius + pr.hitRadius + 0.28;
        const movingTowardPlayer = (this.player.x - pr.x) * pr.vx + (this.player.z - pr.z) * pr.vz > 0;
        if (distToPlayer > clearDist || (pr.bounces > 0 && movingTowardPlayer)) {
          pr.canHitPlayer = true;
        }
      }

      // Detonate on goblin, thief, boss, protagonist (when armed), urn, or chest
      const targetHit = this._findBouncingHit(pr, prevX, prevZ, pr.x, pr.z);
      if (targetHit) {
        pr.x = targetHit.cx;
        pr.z = targetHit.cz;
        return true;
      }
    }
    return false;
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
      // Kiln-King Krag Backdraft Vulnerability (Gas + Ember combo bonus!)
      if (this.boss && this.boss.isFinalBoss && !this.boss.dead) {
        const bd = Math.hypot(this.boss.x - c.x, this.boss.z - c.z);
        if (bd <= 4.6) {
          this.boss.stunTimer = Math.max(this.boss.stunTimer || 0, 1.5);
          this.audio?.playBoss?.('boss_backdraft');
          this._tmpVec.set(this.boss.x, this.boss.height + 0.5, this.boss.z);
          this.effects.spawnPopup('KILN BACKDRAFT! +65', this._tmpVec, '#ffe066');
          this._triggerBanter('king_backdraft', this.boss);
          this.damageGoblin(this.boss, 65, this.boss.x - c.x, this.boss.z - c.z, true);
        }
      }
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

    // Notify traps (Ember->goo, Gas->flame, Breach->spikes/pentagram, Cluster->pentagram) & special rooms
    this.traps.onExplosionAt(x, z, radius, palette);
    this.specialRooms.onExplosionAt(x, z, radius, palette);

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

    // 5b. Check Golden Relic Blast Twist! (Blasting Barnaby's recovered relic before pressing [F])
    if (this.goldenRelic && !this.goldenRelic.resolved) {
      if ((this.goldenRelic.x - x) ** 2 + (this.goldenRelic.z - z) ** 2 <= (radius + 0.85) ** 2) {
        this.claimGoldenRelic(true);
      }
    }

    // 6. Blast Volatile Load-Bearing Keystone Pillars -> BLOW UP THE ENTIRE ROOM (or crack Boss Glaze Shield!)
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
        }, (arenaKs) => {
          this._onArenaKeystoneShattered(arenaKs);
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

  _countActiveArenaKeystones() {
    let n = 0;
    for (const ks of (this.dungeon.keystones || [])) {
      if (ks.isArenaKeystone && !ks.destroyed) n++;
    }
    return n;
  }

  _onArenaKeystoneShattered(ks) {
    this.stats.roomsDestroyed++;
    this._spawnSingleLoot(ks.x, ks.z, 'sulfur', 1, 1.8);
    this._spawnSingleLoot(ks.x, ks.z, 'aether', 1, 1.8);
    this._spawnSingleLoot(ks.x, ks.z, 'iron', 1, 1.7);
    const remaining = this._countActiveArenaKeystones();
    const b = this.boss;
    if (b && b.isFinalBoss && !b.dead) {
      b.stunTimer = Math.max(b.stunTimer || 0, 2.4);
      if (b.glazeShield) {
        if (remaining <= 0) {
          b.glazeShield.visible = false;
        } else {
          const s = 0.65 + (remaining / 4) * 0.35;
          b.glazeShield.scale.set(s, s, s);
        }
      }
      this._tmpVec.set(b.x, b.height + 0.55, b.z);
      this.effects.spawnPopup(
        remaining <= 0 ? 'GLAZE ARMOR SHATTERED!' : `GLAZE CRACKED! (${remaining} LEFT)`,
        this._tmpVec,
        '#e59eff',
      );
      this._triggerBanter('king_keystone_crack', b);
      this.audio?.playBoss?.('boss_keystone_crack');
      this.damageGoblin(b, 75, b.x - ks.x, b.z - ks.z, true);
    }
  }

  _openSovereignAnvilModal() {
    if (!this.sovereignAnvil || this.sovereignAnvil.used || !this.player) return false;
    const choices = [
      { id: 'sovereign_glaze', icon: '👑', label: 'Sovereign Glaze (+2 Max VIT)', desc: 'Permanently adds +2 Max Vitality & restores full health before the throne.' },
      { id: 'ember_dmg', icon: '🔥', label: 'Refined Ember (+25% Dmg)', desc: 'Ember Flasks hit +25% harder for the final showdown.' },
      { id: 'cluster_extra', icon: '💚', label: 'Royal Cluster (+1 Bomblet)', desc: 'Cluster Flasks burst into 4 bouncing bomblets instead of 3.' },
      { id: 'breach_cd', icon: '💜', label: 'Siege Breach (-25% CD)', desc: 'Breach Mortars recharge 25% faster — ideal for Arena Keystones!' },
    ];
    this.onOpenSpecialModal?.({
      badge: 'FLOOR 10 • SOVEREIGN ANVIL',
      title: 'The Last Tempering',
      subtitle: 'Forge one royal blessing on Barnaby’s anvil before facing Kiln-King Krag.',
      choices,
      onChoose: (choiceId) => {
        if (!this.sovereignAnvil || this.sovereignAnvil.used || !this.player) return;
        this.sovereignAnvil.used = true;
        if (this.sovereignAnvil.glow) this.sovereignAnvil.glow.material.opacity = 0.12;
        this.audio.playCraft?.();
        if (choiceId === 'sovereign_glaze') {
          this.player.maxHp += 2;
          this.player.hp = this.player.maxHp;
          this.onPlayerHit?.(this.player.hp);
        } else {
          this.player.temperBuff = choiceId;
        }
        this._tmpVec.set(this.player.x, 1.55, this.player.z);
        this.effects.spawnHealSparkles(this._tmpVec, 16);
        this.effects.spawnPopup('ROYAL TEMPER FORGED!', this._tmpVec, '#ffe066');
        this._triggerBanter('special_kiln_temper', this.player);
        this.onPotionsChange?.(this.getPotionsState());
      },
    });
    return true;
  }

  _spawnGoldenRelic(wx, wz) {
    if (this.goldenRelic || !this.assets.models.get('golden_relic')) return;
    const safePos = this.dungeon.resolveCircleCollision(wx, wz, 0.7);
    const m = this.assets.clone('golden_relic');
    m.position.set(safePos.x, 0, safePos.z);
    m.add(this.effects.createContactShadow(0.68, 0.82));
    const glow = this.effects.createGlowPool(0xffd84a, 1.15, 0.65);
    glow.position.set(0, 0.03, 0);
    m.add(glow);
    this.group.add(m);
    this.goldenRelic = {
      mesh: m,
      x: safePos.x,
      z: safePos.z,
      glow,
      coreNode: findNode(m, 'RelicCore'),
      haloNode: findNode(m, 'RelicHalo'),
      resolved: false,
      age: 0,
    };
    this._tmpVec.set(safePos.x, 1.85, safePos.z);
    this.effects.spawnPopup('BARNABY’S GOLDEN RELIC DROPPED! [F]', this._tmpVec, '#ffe066');
  }

  claimGoldenRelic(wasBlasted = false) {
    if (!this.goldenRelic || this.goldenRelic.resolved) return false;
    this.goldenRelic.resolved = true;
    this.relicOutcome = wasBlasted ? 'blasted' : 'clean';
    const rx = this.goldenRelic.x;
    const rz = this.goldenRelic.z;
    this.group.remove(this.goldenRelic.mesh);
    this.goldenRelic.glow?.material?.dispose?.();

    if (wasBlasted) {
      this._tmpVec.set(rx, 0.75, rz);
      this.effects.spawnExplosion(this._tmpVec, 2.8, 'ember');
      this.effects.spawnDebris('urn_shard_a', this._tmpVec, 6, 7.2);
      this.spawnLoot(rx, rz, 6, 2, 2.5);
      this._tmpVec.set(rx, 2.1, rz);
      this.effects.spawnPopup('RELIC VAPORIZED!!', this._tmpVec, '#ff9842');
      this._triggerBanter('relic_blasted', this.player);
    } else {
      this.audio.playHeal?.();
      this._tmpVec.set(rx, 0.65, rz);
      this.effects.spawnHealSparkles(this._tmpVec, 24);
      this.stats.coins += 250;
      this._tmpVec.set(rx, 2.1, rz);
      this.effects.spawnPopup('GOLDEN RELIC RECLAIMED! +250G', this._tmpVec, '#ffe066');
      this._triggerBanter('relic_clean', this.player);
    }

    this.dungeon.unlockExitPortal();
    this.onInteractPrompt?.(null);
    this.onRelicResolved?.(this.relicOutcome);
    return true;
  }

  damageGoblin(g, dmg, kx, kz, ignoreShield = false) {
    if (!g || g.dead) return false;
    let effDmg = dmg;
    if (g.isFinalBoss && !ignoreShield && g.bossPhase === 1) {
      const activeKs = this._countActiveArenaKeystones();
      if (activeKs > 0) {
        const mult = 1.0 - activeKs * 0.14;
        effDmg = Math.max(4, Math.round(dmg * mult));
        if (!g.glazeHintShown) {
          g.glazeHintShown = true;
          this._tmpVec.set(g.x, g.height + 0.55, g.z);
          this.effects.spawnPopup('GLAZE SHIELD! BREAK KEYSTONES [3]', this._tmpVec, '#e59eff');
          this._triggerBanter('king_glaze_hint', this.player);
        }
      }
    }
    g.hp -= effDmg;
    g.hurtTimer = 0.22;
    const len = Math.max(0.1, Math.hypot(kx, kz));
    const kbScale = g.isFinalBoss ? 2.2 : 6.5;
    g.vx += (kx / len) * kbScale;
    g.vz += (kz / len) * kbScale;

    if (g.isBoss) {
      if (!g.spotted) {
        g.spotted = true;
        g.aiState = 'chase';
        this._triggerBanter(g.isFinalBoss ? 'king_spot' : 'boss_spot', g.isFinalBoss ? g : this.player);
      }
      if (g.isFinalBoss && g.hp > 0) {
        const frac = g.hp / g.maxHp;
        if (g.bossPhase === 1 && frac <= 0.65) {
          g.bossPhase = 2;
          g.tantrumTimer = 1.4;
          this.audio?.playBoss?.('boss_phase_shift');
          this.effects.shakeTrauma = Math.min(1, this.effects.shakeTrauma + 0.55);
          this._tmpVec.set(g.x, g.height + 0.6, g.z);
          this.effects.spawnPopup('PHASE II: ALCHEMICAL TANTRUM!', this._tmpVec, '#ff9842');
          this._triggerBanter('king_phase2', g);
        } else if (g.bossPhase < 3 && frac <= 0.30) {
          g.bossPhase = 3;
          if (g.glazeShield) g.glazeShield.visible = false;
          g.magmaOrbTimer = 1.2;
          this.audio?.playBoss?.('boss_phase_shift');
          this.effects.shakeTrauma = Math.min(1, this.effects.shakeTrauma + 0.72);
          this._tmpVec.set(g.x, g.height + 0.6, g.z);
          this.effects.spawnPopup('PHASE III: KILN MELTDOWN!', this._tmpVec, '#ff4a6e');
          this._triggerBanter('king_phase3', g);
        }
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
        this.stats.bossesDefeated++;
        if (g.isFinalBoss) {
          this.finalBossDefeated = true;
          const bx = g.x;
          const bz = g.z;
          this.effects.hitstopTimer = Math.max(this.effects.hitstopTimer || 0, 0.14);
          this.effects.shakeTrauma = 1.0;
          this._tmpVec.set(bx, 1.1, bz);
          this.effects.spawnExplosion(this._tmpVec, 5.2, 'breach', this.lighting.flashLight);
          this.audio?.playBoss?.('boss_defeat', { fallback: () => this.audio?.playRoomCollapse?.() });
          this.effects.spawnDebris('rubble_chunk_a', this._tmpVec, 10, 9.2);
          this.effects.spawnDebris('urn_shard_a', this._tmpVec, 10, 8.8);
          this._schedule(() => {
            this.effects.spawnExplosion(new THREE.Vector3(bx + 1.1, 0.9, bz - 0.8), 3.6, 'ember');
            this.audio.playExplosion(1.3);
          }, 180);
          this._schedule(() => {
            this.effects.spawnExplosion(new THREE.Vector3(bx - 1.0, 0.9, bz + 0.9), 3.8, 'heal');
            this.audio.playExplosion(1.4);
          }, 360);
          this.spawnLoot(bx, bz, 10, 4, 3.2);
          for (const rk of REAGENT_KEYS) {
            this._spawnSingleLoot(bx, bz, rk, 2, 2.8);
          }
          this._tmpVec.set(bx, 2.7, bz);
          this.effects.spawnPopup('KILN-KING KRAG VANQUISHED!', this._tmpVec, '#ffe066');
          this._triggerBanter('king_defeated', this.player);
          this._schedule(() => this._spawnGoldenRelic(bx, bz), 420);
          this.onFinalBossDefeated?.();
          return true;
        }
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
      this.stats.friendlyFireHits++;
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
    if (this.specialRooms?.resolveCollisions) {
      return this.specialRooms.resolveCollisions(rx, rz, entityRadius);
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

  _handleThiefSteal(th, lootIdx) {
    if (!th || th.dead || lootIdx < 0 || lootIdx >= this.loot.length) return;
    const stolen = this.loot.splice(lootIdx, 1)[0];
    this.group.remove(stolen.mesh);
    th.stolenLoot.push({ kind: stolen.kind, value: stolen.value });
    th.lastStealTime = this._elapsedTime || 0;
    this._updateThiefBagScale();
    th.animator?.triggerAttack(0.50);
    this.audio.playThiefSteal?.();
    this._tmpVec.set(th.x, 1.35, th.z);
    this.effects.spawnPopup('YOINK!', this._tmpVec, '#c89eff');
    if (th.stealBanterCooldown <= 0) {
      th.stealBanterCooldown = 2.6;
      this._triggerBanter('thief_steal', th);
    }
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
      const prevY = py;
      const prevZ = pz;
      const vyBefore = vy;
      const nyRaw = prevY + vyBefore * stepDt - 0.5 * g * stepDt * stepDt;
      const landingThisStep = nyRaw <= 0;
      let dtSub = stepDt;
      if (landingThisStep && prevY > 0) {
        const disc = Math.max(0, vyBefore * vyBefore + 2 * g * prevY);
        dtSub = Math.max(0, Math.min(stepDt, (vyBefore + Math.sqrt(disc)) / g));
      } else if (landingThisStep) {
        dtSub = 0;
      }
      const nx = prevX + vx * dtSub;
      const nz = prevZ + vz * dtSub;
      vy = vyBefore - g * dtSub;
      const ny = landingThisStep ? 0 : nyRaw;

      const hit = this.dungeon.testProjectileWallHit?.(prevX, prevZ, nx, nz, 0.16);
      if (hit && hit.hit) {
        if (hit.kind === 'cracked_wall' || (spec.breach && hit.kind === 'keystone') || bounces >= 3) {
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

      if (landingThisStep) {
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

  _simulateBouncePreview(potionId, spec) {
    const sx = this.player.x;
    const sy = 0.95;
    const sz = this.player.z;
    let dx = this.aimPos.x - sx;
    let dz = this.aimPos.z - sz;
    let dist = Math.hypot(dx, dz);
    if (dist < 0.05) {
      const f = this.player.facing || 0;
      dx = Math.sin(f);
      dz = Math.cos(f);
      dist = 1;
    }
    const speed = BOUNCE_SPEEDS[potionId] || 10.5;
    let px = sx;
    let py = sy;
    let pz = sz;
    let vx = (dx / dist) * speed;
    let vy = 3.2;
    let vz = (dz / dist) * speed;

    const steps = 32;
    const stepDt = 0.036;
    let bounces = 0;
    let selfRisk = false;
    let endX = sx;
    let endZ = sz;
    const path = [];
    const hitProbe = { hitRadius: BOUNCE_HIT_RADIUS, canHitPlayer: false };

    for (let s = 1; s <= steps; s++) {
      const prevX = px;
      const prevZ = pz;
      const nx = px + vx * stepDt;
      const nz = pz + vz * stepDt;
      vy -= BOUNCE_GRAVITY * stepDt;
      let ny = py + vy * stepDt;

      if (ny <= BOUNCE_FLOOR_Y) {
        ny = BOUNCE_FLOOR_Y;
        if (vy < 0) vy = BOUNCE_HOP_VY;
      }

      const hit = this.dungeon.testProjectileWallHit?.(prevX, prevZ, nx, nz, 0.16);
      if (hit && hit.hit) {
        if (hit.kind === 'cracked_wall') {
          px = hit.x;
          pz = hit.z;
          py = Math.max(BOUNCE_FLOOR_Y, ny);
          path.push({ x: px, y: py, z: pz });
          endX = px;
          endZ = pz;
          break;
        }
        const dot = vx * hit.nx + vz * hit.nz;
        if (dot < 0) {
          vx -= 2 * dot * hit.nx;
          vz -= 2 * dot * hit.nz;
          const spd = Math.hypot(vx, vz);
          if (spd > 1e-5) {
            vx = (vx / spd) * speed;
            vz = (vz / spd) * speed;
          }
        }
        px = hit.x + hit.nx * 0.06;
        pz = hit.z + hit.nz * 0.06;
        bounces++;
      } else {
        px = nx;
        pz = nz;
      }

      py = ny;
      path.push({ x: px, y: py, z: pz });
      endX = px;
      endZ = pz;

      if (bounces > 0 && Math.hypot(px - sx, pz - sz) < 0.9) {
        selfRisk = true;
      }

      const targetHit = this._findBouncingHit(hitProbe, prevX, prevZ, px, pz);
      if (targetHit) {
        endX = targetHit.cx;
        endZ = targetHit.cz;
        path[path.length - 1] = { x: endX, y: py, z: endZ };
        break;
      }

      if (bounces >= 3 && s > 6) {
        break;
      }
    }

    const n = Math.max(1, path.length);
    for (let i = 0; i < this.arcDots.length; i++) {
      const idx = Math.min(n - 1, Math.floor(((i + 1) / this.arcDots.length) * (n - 1)));
      const pt = path[idx] || { x: sx, y: BOUNCE_FLOOR_Y, z: sz };
      this._previewPts[i].x = pt.x;
      this._previewPts[i].y = pt.y;
      this._previewPts[i].z = pt.z;
    }
    return { x: endX, z: endZ, selfRisk };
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

  applyFrustumCulling(frustum) {
    if (!frustum) return;
    const sph = this._cullSphere;
    const inView = (x, y, z, r) => {
      sph.center.set(x, y, z);
      sph.radius = r;
      return frustum.intersectsSphere(sph);
    };
    for (let i = 0; i < this.chests.length; i++) {
      const c = this.chests[i];
      if (c && c.mesh) c.mesh.visible = inView(c.x, 0.5, c.z, 3.2);
    }
    for (let i = 0; i < this.urns.length; i++) {
      const u = this.urns[i];
      if (u && !u.broken && u.mesh) u.mesh.visible = inView(u.x, 0.45, u.z, 2.5);
    }
    for (let i = 0; i < this.kegs.length; i++) {
      const k = this.kegs[i];
      if (k && !k.blown && k.mesh) k.mesh.visible = inView(k.x, 0.5, k.z, 2.6);
    }
    for (let i = 0; i < this.blockers.length; i++) {
      const b = this.blockers[i];
      if (b && b.mesh) b.mesh.visible = inView(b.x, 0.6, b.z, 3.0);
    }
    for (let i = 0; i < this.tables.length; i++) {
      const tb = this.tables[i];
      if (tb && tb.mesh) tb.mesh.visible = inView(tb.x, 0.6, tb.z, 3.2);
    }
    for (let i = 0; i < this.goblins.length; i++) {
      const g = this.goblins[i];
      if (g && !g.dead && g.mesh) g.mesh.visible = inView(g.x, 0.8, g.z, 3.5);
    }
    if (this.thief && !this.thief.dead && this.thief.mesh) {
      this.thief.mesh.visible = inView(this.thief.x, 0.8, this.thief.z, 3.5);
    }
    if (this.boss && !this.boss.dead && this.boss.mesh) {
      this.boss.mesh.visible = inView(this.boss.x, 1.1, this.boss.z, 4.2);
    }
    const traps = this.traps?.traps;
    if (traps) {
      for (let i = 0; i < traps.length; i++) {
        const tr = traps[i];
        if (tr && tr.mesh) tr.mesh.visible = inView(tr.x, 0.3, tr.z, 2.8);
      }
    }
  }

  update(dt, time, controls, camera, frustum = null) {
    if (!this.player) return;
    this._elapsedTime = time;
    const stepTime = quantizeTime(time);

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

    const prevPX = this.player.x;
    const prevPZ = this.player.z;
    let next = this.dungeon.resolveCircleCollision(this.player.x + vx * dt, this.player.z + vz * dt, this.player.radius);
    next = this._resolveBlockerCollisions(next.x, next.z, this.player.radius);
    this.player.x = next.x;
    this.player.z = next.z;
    if (dt > 1e-4) {
      this.player.vx = (this.player.x - prevPX) / dt;
      this.player.vz = (this.player.z - prevPZ) / dt;
    } else {
      this.player.vx = 0;
      this.player.vz = 0;
    }
    this._markVisitedAround(this.player.x, this.player.z);
    this.player.moving = Math.hypot(vx, vz) > 0.35;
    if (this.player.moving) this.player.walkPhase += dt * 10.5;

    // 2. Twin-Stick Aiming (aiming & throwing ALWAYS work even when Pentagram-rooted!)
    const activePotionId = POTION_SPECS[controls.selectedPotion] ? controls.selectedPotion : 'ember';
    const activeSpec = POTION_SPECS[activePotionId];
    const stickAim = controls.getStickAim(activeSpec.maxRange);
    let wantsBounceThrow = Boolean(controls.consumeBounceFire?.());
    const leftClicked = Boolean(controls.consumeLeftClick?.());
    let wantsThrow = false;
    if (stickAim) {
      this.hoveredInteractTarget = null;
      const clampedDist = Math.min(activeSpec.maxRange, stickAim.dist);
      this.aimPos.set(
        this.player.x + stickAim.dirX * clampedDist,
        0,
        this.player.z + stickAim.dirZ * clampedDist,
      );
      wantsThrow = Boolean(stickAim.wantsThrow);
      if (stickAim.wantsBounce) wantsBounceThrow = true;
    } else if (controls.mouseNDC.active && !controls.uiBlocked && !controls.isGamepadMode?.()) {
      this._raycaster.setFromCamera(controls.mouseNDC, camera);
      if (this._raycaster.ray.intersectPlane(this._groundPlane, this._hitVec)) {
        const dx = this._hitVec.x - this.player.x;
        const dz = this._hitVec.z - this.player.z;
        const d = Math.hypot(dx, dz);
        if (d > activeSpec.maxRange) {
          this.aimPos.set(
            this.player.x + (dx / d) * activeSpec.maxRange,
            0,
            this.player.z + (dz / d) * activeSpec.maxRange,
          );
        } else {
          this.aimPos.set(this._hitVec.x, 0, this._hitVec.z);
        }
        this.hoveredInteractTarget = this._findHoveredInteractable(this._hitVec);
      } else {
        this.hoveredInteractTarget = null;
      }

      if (this.hoveredInteractTarget) {
        wantsThrow = false;
        if (leftClicked) {
          this._triggerInteractTarget(this.hoveredInteractTarget);
          controls.suppressMouseFireUntilRelease?.();
          this.hoveredInteractTarget = this._findHoveredInteractable(this._hitVec);
        } else {
          controls.wantsMouseFire();
        }
      } else {
        const mouseFire = controls.wantsMouseFire();
        if (mouseFire && controls.throwMode === 'bounce') {
          wantsBounceThrow = true;
          wantsThrow = false;
        } else {
          wantsThrow = mouseFire;
        }
      }
    } else {
      this.hoveredInteractTarget = null;
      controls.wantsMouseFire();
    }

    const aimDx = this.aimPos.x - this.player.x;
    const aimDz = this.aimPos.z - this.player.z;
    if (Math.hypot(aimDx, aimDz) > 0.15) {
      this.player.facing = Math.atan2(aimDx, aimDz);
    }

    if ((wantsBounceThrow || wantsThrow) && this.player.throwCooldown <= 0) {
      this._tryPlayerThrow(controls.selectedPotion, wantsBounceThrow);
    }

    // Update Alchemist transform & stepped 12-fps stop-motion limbs
    this.player.mesh.position.set(this.player.x, 0, this.player.z);
    this.player.mesh.rotation.y = this.player.facing;
    const blinkHide = this.player.invuln > 0 && Math.floor(time * 20) % 2 === 0;
    this.player.mesh.visible = !blinkHide;
    const playerSpeed = Math.hypot(vx, vz);
    const speedRatio = this.player.speed > 0 ? playerSpeed / this.player.speed : 1.0;
    if (this.player.animator) {
      this.player.animator.update(dt, {
        moving: this.player.moving,
        dashActive: this.player.dashTimer > 0,
        speedRatio: this.player.moving ? Math.max(0.4, Math.min(1.8, speedRatio)) : 1.0,
        time,
      });
    } else {
      this._animateCharacter(this.player.rig, this.player.mesh, this.player.moving ? quantizeSteps(this.player.walkPhase, 2) : 0, this.player.throwAnim > 0, this.player.dashTimer > 0);
    }

    // Update Aim Reticle & Reflected Wall-Bounce Arc Preview (or 3D Clay Hand Icon when hovering interactable)
    if (!this.cleanMode) {
      if (this.hoveredInteractTarget) {
        this.reticleGroup.visible = false;
        for (let i = 0; i < this.arcDots.length; i++) {
          this.arcDots[i].visible = false;
        }
        const { kind, ref } = this.hoveredInteractTarget;
        this.interactHandGroup.visible = true;
        this.interactHandGroup.position.set(ref.x, 0, ref.z);
        const { handPivot, fingersPivot, baseRing } = this.interactHandGroup.userData;
        const bob = Math.sin(stepTime * 5.2) * 0.09;
        const baseH = kind === 'station' ? 1.48 : (kind === 'trap' ? 0.96 : 1.32);
        handPivot.position.y = baseH + bob;
        handPivot.rotation.y = Math.atan2(camera.position.x - ref.x, camera.position.z - ref.z);
        fingersPivot.rotation.x = 0.28 + Math.sin(stepTime * 5.2) * 0.16;
        const ringBase = kind === 'station' ? 1.22 : (kind === 'trap' ? 1.30 : 1.0);
        baseRing.scale.setScalar(ringBase * (1 + Math.sin(stepTime * 5.2) * 0.06));
      } else {
        this.interactHandGroup.visible = false;
        this.reticleGroup.visible = true;
        for (let i = 0; i < this.arcDots.length; i++) {
          this.arcDots[i].visible = true;
        }
        const isBouncePreview = controls.throwMode === 'bounce';
        const effRadius = activeSpec.radius * (this.player.overcharged ? 1.25 : 1.0);
        let landed;
        let selfRisk;
        if (isBouncePreview) {
          const bouncePreview = this._simulateBouncePreview(activePotionId, activeSpec);
          landed = bouncePreview;
          selfRisk = Boolean(bouncePreview.selfRisk);
        } else {
          landed = this._simulateAimPreview(activeSpec);
          selfRisk = (activeSpec.selfDmg > 0 || activeSpec.palette === 'gas')
            && Math.hypot(landed.x - this.player.x, landed.z - this.player.z) < effRadius * 0.85;
        }
        const blastCol = selfRisk ? 0xff2c2c : (isBouncePreview ? 0xffd36b : activeSpec.color);
        const innerCol = isBouncePreview ? (selfRisk ? 0xff4a4a : 0xffd36b) : activeSpec.color;
        const activeSlot = this.player.potions?.[activePotionId];
        const aimMuted = Boolean(activeSlot && activeSlot.cooldown > 0 && (activeSlot.charges || 0) <= 0);
        this.reticleGroup.position.set(landed.x, 0, landed.z);
        const bouncePulse = isBouncePreview ? (0.94 + Math.sin(time * 9) * 0.06) : 1.0;
        this.reticleBlast.scale.setScalar((effRadius / 2.5) * (isBouncePreview ? 0.82 * bouncePulse : 1.0));
        if (aimMuted) {
          this._tmpAimCol.setHex(innerCol).lerp(this._mutedAimBase, 0.72).multiplyScalar(0.75);
          this.reticleInner.material.color.copy(this._tmpAimCol);
          this.reticleInner.material.opacity = 0.34;
          if (selfRisk) {
            this.reticleBlast.material.color.setHex(0xff2c2c).lerp(this._mutedAimBase, 0.72).multiplyScalar(0.75);
          } else {
            this.reticleBlast.material.color.copy(this._tmpAimCol);
          }
          this.reticleBlast.material.opacity = selfRisk ? 0.26 : 0.14;
          for (let i = 0; i < this.arcDots.length; i++) {
            this.arcDots[i].position.set(this._previewPts[i].x, Math.max(0.08, this._previewPts[i].y), this._previewPts[i].z);
            this.arcDots[i].material.color.copy(this._tmpAimCol);
            this.arcDots[i].material.opacity = 0.28;
          }
        } else {
          this.reticleInner.material.color.setHex(innerCol);
          this.reticleInner.material.opacity = isBouncePreview ? 0.94 : 0.85;
          this.reticleBlast.material.color.setHex(blastCol);
          this.reticleBlast.material.opacity = selfRisk ? 0.65 : (isBouncePreview ? 0.42 : 0.34);
          for (let i = 0; i < this.arcDots.length; i++) {
            this.arcDots[i].position.set(this._previewPts[i].x, Math.max(0.08, this._previewPts[i].y), this._previewPts[i].z);
            this.arcDots[i].material.color.setHex(activeSpec.color);
            this.arcDots[i].material.opacity = isBouncePreview ? 0.82 : 0.72;
          }
        }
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

    // 3b. Animate Floor 10 Throne Banners, Sovereign Anvil & Golden Relic (12-fps stop-motion!)
    for (const tb of this.throneBanners) {
      if (tb.clothNode) {
        tb.clothNode.rotation.x = Math.sin(stepTime * 3.8 + tb.phase) * 0.08;
        tb.clothNode.rotation.z = Math.cos(stepTime * 2.9 + tb.phase) * 0.04;
      }
    }
    if (this.sovereignAnvil) {
      if (this.sovereignAnvil.glowNode) {
        const s = this.sovereignAnvil.used ? 0.65 : (0.94 + Math.sin(stepTime * 9.0) * 0.14);
        this.sovereignAnvil.glowNode.scale.setScalar(s);
      }
    }
    if (this.goldenRelic && !this.goldenRelic.resolved) {
      this.goldenRelic.age += dt;
      if (this.goldenRelic.coreNode) {
        this.goldenRelic.coreNode.position.y = 0.58 + Math.sin(stepTime * 4.2) * 0.06;
        this.goldenRelic.coreNode.rotation.y = stepTime * 1.4;
      }
      if (this.goldenRelic.haloNode) {
        this.goldenRelic.haloNode.rotation.y = -stepTime * 2.4;
        this.goldenRelic.haloNode.rotation.z = Math.sin(stepTime * 3.1) * 0.18;
      }
      if (this.goldenRelic.glow) {
        this.goldenRelic.glow.material.opacity = 0.52 + Math.sin(stepTime * 6.0) * 0.16;
      }
    }

    // 4. Chests Lid Swing & [F] / Click Proximity Priority (Relic -> Anvil -> Chest -> Special -> Station -> Trap)
    let nearestChest = null;
    let nearestChestD = CHEST_INTERACT_DIST;
    for (const c of this.chests) {
      if (c.wobble > 0) {
        c.wobble = Math.max(0, c.wobble - dt);
        c.mesh.rotation.z = Math.sin(time * 38) * c.wobble * 0.35;
      } else {
        c.mesh.rotation.z = 0;
      }
      if (c.lidAnimating && c.lid) {
        c.lidAnim = Math.min(1, c.lidAnim + dt / c.lidDuration);
        const stepped = quantizeSteps(c.lidAnim, 4);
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
    let nearestStationD = STATION_INTERACT_DIST;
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

    const nearestSpecial = this.specialRooms.getNearestInteract(this.player.x, this.player.z);
    this.nearestInteractSpecial = nearestSpecial;

    const nearestTrap = this.player.wardKits > 0
      ? this.traps.getNearestArmedTrap(this.player.x, this.player.z, TRAP_INTERACT_DIST)
      : null;
    this.nearestInteractTrap = nearestTrap;

    const nearRelic = (this.goldenRelic && !this.goldenRelic.resolved && Math.hypot(this.player.x - this.goldenRelic.x, this.player.z - this.goldenRelic.z) < 2.2)
      ? this.goldenRelic
      : null;
    const nearAnvil = (this.sovereignAnvil && !this.sovereignAnvil.used && Math.hypot(this.player.x - this.sovereignAnvil.x, this.player.z - this.sovereignAnvil.z) < 2.15)
      ? this.sovereignAnvil
      : null;

    if (nearRelic) {
      this.nearestInteractTarget = { kind: 'relic', ref: nearRelic };
    } else if (nearAnvil) {
      this.nearestInteractTarget = { kind: 'anvil', ref: nearAnvil };
    } else if (nearestChest) {
      this.nearestInteractTarget = { kind: 'chest', ref: nearestChest };
    } else if (nearestSpecial) {
      this.nearestInteractTarget = nearestSpecial;
    } else if (nearestStation) {
      this.nearestInteractTarget = { kind: 'station', ref: nearestStation };
    } else if (nearestTrap) {
      this.nearestInteractTarget = { kind: 'trap', ref: nearestTrap };
    } else {
      this.nearestInteractTarget = null;
    }

    const promptTarget = this.hoveredInteractTarget || this.nearestInteractTarget;
    if (promptTarget) {
      const clickHint = this.hoveredInteractTarget ? ' / Click • ' : ' ';
      if (promptTarget.kind === 'relic') {
        this.onInteractPrompt?.({
          visible: true,
          kind: 'relic',
          text: `[F]${clickHint}Claim Golden Relic`,
          worldPos: { x: promptTarget.ref.x, y: 1.55, z: promptTarget.ref.z },
        });
      } else if (promptTarget.kind === 'anvil') {
        this.onInteractPrompt?.({
          visible: true,
          kind: 'anvil',
          text: `[F]${clickHint}Sovereign Tempering Anvil`,
          worldPos: { x: promptTarget.ref.x, y: 1.5, z: promptTarget.ref.z },
        });
      } else if (promptTarget.kind === 'chest') {
        this.onInteractPrompt?.({
          visible: true,
          kind: 'chest',
          text: `[F]${clickHint}Open Chest`,
          worldPos: { x: promptTarget.ref.x, y: 1.35, z: promptTarget.ref.z },
        });
      } else if (promptTarget.kind === 'special') {
        this.onInteractPrompt?.({
          visible: true,
          kind: 'special',
          text: promptTarget.text || `[F]${clickHint}Interact`,
          worldPos: promptTarget.worldPos,
        });
      } else if (promptTarget.kind === 'station') {
        this.onInteractPrompt?.({
          visible: true,
          kind: 'station',
          text: `[F]${clickHint}Alchemy Station`,
          worldPos: { x: promptTarget.ref.x, y: 1.45, z: promptTarget.ref.z },
        });
      } else if (promptTarget.kind === 'trap') {
        this.onInteractPrompt?.({
          visible: true,
          kind: 'trap',
          text: `[F]${clickHint}Disarm Trap`,
          worldPos: { x: promptTarget.ref.x, y: 1.15, z: promptTarget.ref.z },
        });
      }
    } else {
      this.onInteractPrompt?.(null);
    }

    if (controls.consumeInteract() && this.nearestInteractTarget) {
      this._triggerInteractTarget(this.nearestInteractTarget);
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

    // 7. Update Traps & Special Room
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
    this.specialRooms.update(dt, time, this.player, this.goblins);

    // 8. Update Gas Clouds
    for (let i = this.gasClouds.length - 1; i >= 0; i--) {
      const c = this.gasClouds[i];
      if (c.ignited) {
        this.scene.remove(c.glow);
        c.glow.material?.dispose?.();
        this.gasClouds.splice(i, 1);
        continue;
      }
      c.life -= dt;
      if (c.life <= 0) {
        this.scene.remove(c.glow);
        c.glow.material?.dispose?.();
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

    // 9. Update Ballistic & Bouncing-Mode Wall-Ricocheting Projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      let detonated = false;

      if (pr.bouncing) {
        detonated = this._stepBouncingProjectile(pr, dt);
      } else {
        pr.age += dt;
        const prevX = pr.x;
        const prevY = pr.y;
        const prevZ = pr.z;
        const vyBefore = pr.vy;
        const g = pr.gravity;
        const nyRaw = prevY + vyBefore * dt - 0.5 * g * dt * dt;
        const landingThisStep = nyRaw <= 0.02;
        let dtSub = dt;
        if (landingThisStep && prevY > 0.02) {
          const disc = Math.max(0, vyBefore * vyBefore + 2 * g * (prevY - 0.02));
          dtSub = Math.max(0, Math.min(dt, (vyBefore + Math.sqrt(disc)) / g));
        } else if (landingThisStep) {
          dtSub = 0;
        }
        const nx = prevX + pr.vx * dtSub;
        const nz = prevZ + pr.vz * dtSub;
        pr.vy = vyBefore - g * dtSub;
        const ny = landingThisStep ? 0.02 : nyRaw;

        const hit = this.dungeon.testProjectileWallHit?.(prevX, prevZ, nx, nz, 0.16);
        if (hit && hit.hit) {
          if (hit.kind === 'cracked_wall' || (pr.spec.breach && hit.kind === 'keystone') || pr.bounces >= 3) {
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
            this.audio.playPotionBounce?.(false);
            if (!pr.isEnemy && !pr.isClusterChild) {
              this._triggerBanter('wall_bounce', this.player);
            }
          }
        } else {
          pr.x = nx;
          pr.z = nz;
        }

        pr.y = ny;
        if (!detonated && (landingThisStep || pr.age >= pr.maxAge)) {
          detonated = true;
        }
      }

      if (detonated) {
        const dx = pr.x;
        const dz = pr.z;
        const rMult = (!pr.isEnemy && this.player.overcharged) ? 1.25 : 1.0;
        const emberDmgMult = (!pr.isEnemy && pr.potionId === 'ember' && this.player.temperBuff === 'ember_dmg') ? 1.25 : 1.0;
        this.group.remove(pr.mesh);
        this._disposeProjectileGlow(pr);
        this.projectiles.splice(i, 1);

        if (!pr.isEnemy) {
          this.specialRooms.onPotionLanded(dx, dz, pr.potionId);
        }

        if (pr.potionId === 'cluster' && !pr.isClusterChild && !pr.isEnemy) {
          this.detonateAt(dx, dz, 1.8 * rMult, 20, 'cluster', false, false, 1);
          const childCount = this.player.temperBuff === 'cluster_extra' ? 4 : 3;
          for (let k = 0; k < childCount; k++) {
            const ang = k * (Math.PI * 2 / childCount) + Math.random() * 0.5;
            this.spawnProjectile(dx, dz, 0.55, dx + Math.cos(ang) * 2.2, dz + Math.sin(ang) * 2.2, 'cluster', false, 0.36, 1.4, true);
          }
        } else if (pr.potionId === 'gas' && !pr.isEnemy) {
          this.detonateAt(dx, dz, pr.spec.radius * rMult, pr.spec.dmg, 'gas', false, false, 0);
          this._spawnGasCloud(dx, dz);
        } else {
          this.detonateAt(dx, dz, pr.spec.radius * rMult, pr.spec.dmg * emberDmgMult, pr.spec.palette, pr.spec.breach, pr.isEnemy, pr.isClusterChild ? 1 : pr.spec.selfDmg);
        }
        continue;
      }

      if (pr.bouncing) {
        pr.mesh.position.set(pr.x, Math.max(0.12, pr.y), pr.z);
        pr.mesh.rotation.x += dt * 13.0;
        pr.mesh.rotation.z += dt * 9.5;
        if (pr.squashTimer > 0) {
          const sq = Math.sin((pr.squashTimer / 0.14) * Math.PI) * 0.24;
          pr.mesh.scale.set(1.05 * (1 + sq), 1.05 * (1 - sq), 1.05 * (1 + sq));
        } else {
          pr.mesh.scale.setScalar(1.05);
        }
        if (pr.groundGlow) {
          pr.groundGlow.position.set(pr.x, 0.035, pr.z);
          pr.groundGlow.scale.setScalar(Math.max(0.55, 1.05 - pr.y * 0.35));
        }
      } else {
        pr.mesh.position.set(pr.x, Math.max(0.1, pr.y), pr.z);
        pr.mesh.rotation.x += dt * 9.5;
        pr.mesh.rotation.z += dt * 6.5;
      }
    }

    // 10. Sync navigation grid & update role-based Goblin AI (patrol -> alert -> chase -> return + Pentagram root!)
    this.navigator.sync(this.dungeon, this);
    const aiCtx = this._aiCtx;
    aiCtx.dungeon = this.dungeon;

    for (const g of this.goblins) {
      if (g.dead) continue;
      g.hurtTimer = Math.max(0, g.hurtTimer - dt);
      g.attackCooldown = Math.max(0, g.attackCooldown - dt);
      g.meleeAnimCooldown = Math.max(0, (g.meleeAnimCooldown || 0) - dt);
      g.panicCooldown = Math.max(0, g.panicCooldown - dt);
      g.hopTimer = Math.max(0, g.hopTimer - dt);
      g.rootedTimer = Math.max(0, (g.rootedTimer || 0) - dt);
      const gRooted = g.rootedTimer > 0;
      if (g.rootRing) {
        g.rootRing.visible = gRooted;
        if (gRooted) g.rootRing.scale.setScalar(0.94 + Math.sin(time * 16 + g.phase) * 0.08);
      }

      const aiRes = updateGoblinMovement(g, this.player, aiCtx, dt, time);
      const moveX = aiRes.moveX;
      const moveZ = aiRes.moveZ;

      if (gRooted) {
        g.vx = 0;
        g.vz = 0;
      } else {
        g.vx *= 1 - Math.min(1, dt * 8.0);
        g.vz *= 1 - Math.min(1, dt * 8.0);
      }

      const prevGX = g.x;
      const prevGZ = g.z;
      const stepDX = (moveX + g.vx) * dt;
      const stepDZ = (moveZ + g.vz) * dt;
      let nextG = this.dungeon.resolveCircleCollision(g.x + stepDX, g.z + stepDZ, g.radius);
      nextG = this._resolveBlockerCollisions(nextG.x, nextG.z, g.radius);
      g.x = nextG.x;
      g.z = nextG.z;

      const actualStep = Math.hypot(g.x - prevGX, g.z - prevGZ);
      const intendedStep = Math.hypot(stepDX, stepDZ);
      // Detect Brute bull-rush wall/pillar/blocker impact
      if (g.type === 'goblin_brute' && g.chargePhase === 'charge' && intendedStep > 0.02 && actualStep < intendedStep * 0.35) {
        g.chargePhase = 'recover';
        g.chargeTimer = 0.60;
        g.chargeCooldown = 4.6;
        g.moveVelX = 0;
        g.moveVelZ = 0;
        this._tmpVec.set(g.x, 0.2, g.z);
        this.effects.spawnDashDust?.(this._tmpVec);
      }

      const hopY = g.hopTimer > 0 ? Math.sin((g.hopTimer / 0.30) * Math.PI) * 0.38 : 0;
      g.mesh.position.set(g.x, hopY, g.z);
      g.mesh.rotation.y = g.facing;
      const actualSpeed = dt > 1e-4 ? actualStep / dt : Math.hypot(moveX, moveZ);
      const movingG = aiRes.moving && actualSpeed > 0.18 && !gRooted;
      if (movingG) g.phase += dt * 9.0;
      if (g.animator) {
        const gSpeedRatio = Math.max(0.45, Math.min(2.0, actualSpeed / Math.max(0.5, g.speed)));
        g.animator.update(dt, {
          moving: movingG,
          speedRatio: gSpeedRatio,
          hurt: g.hurtTimer > 0,
          chargeWindup: aiRes.chargeWindup,
          charging: aiRes.charging,
          roleStyle: aiRes.roleStyle,
        });
      } else {
        this._animateCharacter(g.rig, g.mesh, movingG ? quantizeSteps(g.phase, 2) : 0, g.hurtTimer > 0, false, movingG);
      }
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
          const goldMult = this.activeMutators?.glass_alchemist ? 2 : 1;
          this.stats.coins += l.value * goldMult;
          this.audio.playCoin();
        }
      }
    }

    // 13. Check Exit Descent Stairs Portal & portal_near banter
    this._lockedPortalToastCd = Math.max(0, (this._lockedPortalToastCd || 0) - dt);
    if (this.dungeon.exitPos) {
      const ed = Math.hypot(this.player.x - this.dungeon.exitPos.x, this.player.z - this.dungeon.exitPos.z);
      if (!this._portalBanterDone && ed < 9.0 && !this.dungeon.exitLocked) {
        this._portalBanterDone = true;
        this._triggerBanter('portal_near', this.player);
      }
      if (ed < 1.15) {
        if (this.dungeon.exitLocked) {
          if (this._lockedPortalToastCd <= 0) {
            this._lockedPortalToastCd = 2.6;
            const msg = this.finalBossDefeated
              ? 'Portal Sealed — Claim Barnaby’s Golden Relic [F] first!'
              : 'Portal Sealed — Defeat Kiln-King Krag in the Throne Arena!';
            this.onToast?.(msg);
          }
        } else if (this.onFloorExit) {
          this.onFloorExit();
        }
      }
    }

    // 14. Project Floating Entity / Keystone / Breach-Wall HP Bars
    this._updateHpBars(camera);
    if (frustum) this.applyFrustumCulling(frustum);
  }

  _updateBoss(dt, time) {
    const b = this.boss;
    if (!b || b.dead) return;
    b.hurtTimer = Math.max(0, b.hurtTimer - dt);
    b.rootedTimer = Math.max(0, (b.rootedTimer || 0) - dt);
    b.stunTimer = Math.max(0, (b.stunTimer || 0) - dt);
    b.cannonRecoil = Math.max(0, (b.cannonRecoil || 0) - dt);
    const bRooted = b.rootedTimer > 0;
    const bStunned = b.stunTimer > 0;
    if (b.rootRing) {
      b.rootRing.visible = bRooted;
      if (bRooted) b.rootRing.scale.setScalar(1.35 + Math.sin(time * 16) * 0.10);
    }

    const dx = this.player.x - b.x;
    const dz = this.player.z - b.z;
    const dist = Math.hypot(dx, dz);
    const slow = this.traps.getSpeedMultiplier(b.x, b.z) * this._gasSlowAt(b.x, b.z);

    if (!b.spotted && dist < (b.isFinalBoss ? 15.0 : 12.0)) {
      b.spotted = true;
      b.aiState = 'chase';
      this._triggerBanter(b.isFinalBoss ? 'king_spot' : 'boss_spot', b.isFinalBoss ? b : this.player);
    }

    let moveX = 0;
    let moveZ = 0;

    if (bStunned) {
      if (b.slamRing) b.slamRing.visible = false;
      b.slamWindup = 0;
    } else if (b.slamWindup > 0) {
      b.slamWindup -= dt;
      if (b.slamRing) {
        b.slamRing.visible = true;
        const maxW = b.isFinalBoss && b.bossPhase === 3 ? 0.52 : 0.65;
        const frac = Math.min(1, 1 - b.slamWindup / maxW);
        b.slamRing.scale.setScalar(1.0 + frac * (b.isFinalBoss ? 3.4 : 2.8));
      }
      b.facing = Math.atan2(dx, dz);
      if (b.slamWindup <= 0) {
        if (b.slamRing) b.slamRing.visible = false;
        this._tmpVec.set(b.x, b.height + 0.35, b.z);
        this.effects.spawnPopup(b.isFinalBoss ? 'SOVEREIGN SLAM!' : 'KILN SLAM!', this._tmpVec, '#ff8e3c');
        this.audio?.playBoss?.('boss_slam');
        this.detonateAt(b.x, b.z, b.isFinalBoss ? 4.4 : 3.8, b.isFinalBoss ? 40 : 36, 'ember', false, true);
        b.slamTimer = b.isFinalBoss ? (b.bossPhase === 3 ? 3.2 : 4.2) : 4.5;
      }
    } else if (b.aiState === 'chase') {
      b.slamTimer = Math.max(0, b.slamTimer - dt);

      if (b.isFinalBoss) {
        b.volleyTimer = Math.max(0, (b.volleyTimer ?? 3.4) - dt);
        b.tantrumTimer = Math.max(0, (b.tantrumTimer ?? 5.5) - dt);
        b.magmaOrbTimer = Math.max(0, (b.magmaOrbTimer ?? 2.8) - dt);
        b.summonCooldown = Math.max(0, (b.summonCooldown ?? 0) - dt);

        if (b.bossPhase <= 2 && b.volleyTimer <= 0 && dist > 4.2 && dist < 17.0) {
          b.volleyTimer = b.bossPhase === 2 ? 4.4 : 5.2;
          b.cannonRecoil = 0.45;
          b.facing = Math.atan2(dx, dz);
          for (let k = -1; k <= 1; k++) {
            const ang = Math.atan2(dz, dx) + k * 0.28;
            const r = Math.min(11.0, Math.max(4.5, dist + k * 0.9));
            const tx = b.x + Math.cos(ang) * r;
            const tz = b.z + Math.sin(ang) * r;
            this.spawnProjectile(b.x, b.z, 1.55, tx, tz, 'ember', true, 0.85, 2.4, false);
          }
          this._tmpVec.set(b.x, b.height + 0.4, b.z);
          this.effects.spawnPopup('MORTAR VOLLEY!', this._tmpVec, '#ffae42');
          this.audio.playThrow?.();
        }

        if (b.bossPhase === 2 && b.tantrumTimer <= 0) {
          b.tantrumTimer = 7.5;
          const aliveNonBoss = this.goblins.filter((g) => !g.dead).length;
          if (aliveNonBoss < 3 && b.summonCooldown <= 0) {
            b.summonCooldown = 14.0;
            const p1 = this.dungeon.resolveCircleCollision(b.x - 2.4, b.z - 1.8, 0.45);
            const p2 = this.dungeon.resolveCircleCollision(b.x - 2.4, b.z + 1.8, 0.45);
            const g1 = this.spawnExtraGoblin(p1.x, p1.z, 'goblin_bomber');
            const g2 = this.spawnExtraGoblin(p2.x, p2.z, 'goblin_grunt');
            if (g1) this._alertGoblin(g1, this.player.x, this.player.z, false);
            if (g2) this._alertGoblin(g2, this.player.x, this.player.z, false);
            this._tmpVec.set(b.x, b.height + 0.5, b.z);
            this.effects.spawnPopup('ROYAL GUARDS, ATTACK!', this._tmpVec, '#c6ff7a');
          }
        }

        if (b.bossPhase === 3 && b.magmaOrbTimer <= 0 && dist < 18.0) {
          b.magmaOrbTimer = 3.1;
          b.cannonRecoil = 0.5;
          b.facing = Math.atan2(dx, dz);
          for (const spread of [-0.22, 0.22]) {
            const ang = Math.atan2(dz, dx) + spread;
            this.spawnProjectile(b.x, b.z, 1.4, b.x + Math.cos(ang) * 8.0, b.z + Math.sin(ang) * 8.0, 'ember', true, 1.0, 2.2, true);
          }
          this._tmpVec.set(b.x, b.height + 0.45, b.z);
          this.effects.spawnPopup('RICOCHET MAGMA ORBS!', this._tmpVec, '#ff5959');
          this.audio.playThrow?.();
        }
      }

      if (b.slamTimer <= 0 && dist < (b.isFinalBoss ? 6.2 : 7.0)) {
        b.slamWindup = b.isFinalBoss && b.bossPhase === 3 ? 0.52 : 0.65;
        this.audio.playTrapClick?.();
      } else if (!bRooted && dist > b.radius + this.player.radius + 0.25) {
        const phaseMult = b.isFinalBoss ? (b.bossPhase === 3 ? 1.28 : (b.bossPhase === 2 ? 1.12 : 1.0)) : 1.0;
        const spd = b.speed * phaseMult * slow;
        const bp = updateBossPathing(b, this.player.x, this.player.z, spd, this._aiCtx, dt);
        moveX = bp.moveX;
        moveZ = bp.moveZ;
      } else if (dist <= b.radius + this.player.radius + 0.25 && this.player.invuln <= 0) {
        this.hurtPlayer(1);
        b.facing = Math.atan2(dx, dz);
      } else {
        b.facing = Math.atan2(dx, dz);
      }
    } else if (b.patrol && b.patrol.length > 0 && !bRooted) {
      const wp = b.patrol[b.patrolIdx % b.patrol.length];
      const wdx = wp.x - b.x;
      const wdz = wp.z - b.z;
      const wd = Math.hypot(wdx, wdz);
      if (wd < 0.7) {
        b.patrolIdx = (b.patrolIdx + 1) % b.patrol.length;
      } else {
        const spd = b.speed * 0.45 * slow;
        const bp = updateBossPathing(b, wp.x, wp.z, spd, this._aiCtx, dt);
        moveX = bp.moveX;
        moveZ = bp.moveZ;
      }
    }

    if (bRooted || bStunned) {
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
    const stepT = quantizeTime(time);

    if (b.isFinalBoss) {
      this._animateCharacter(b.rig, b.mesh, movingB ? quantizeSteps(b.phase, 2) : 0, b.hurtTimer > 0 || b.slamWindup > 0, false, movingB);
      if (b.slamWindup > 0 && b.rig) {
        if (b.rig.rArm) b.rig.rArm.rotation.x = -1.65;
        if (b.rig.lArm) b.rig.lArm.rotation.x = -1.25;
      } else if (b.cannonRecoil > 0 && b.rig?.lArm) {
        b.rig.lArm.rotation.x = -0.95;
      }
      if (bStunned && b.rig?.torso) {
        b.rig.torso.rotation.z = Math.sin(stepT * 18) * 0.14;
      } else if (b.rig?.torso) {
        b.rig.torso.rotation.z = 0;
      }
      if (b.crownNode) {
        b.crownNode.rotation.z = Math.sin(stepT * (bStunned ? 16 : 6.5)) * (bStunned ? 0.22 : 0.08);
        b.crownNode.position.y = 0.48 + Math.abs(Math.sin(stepT * 6.5)) * 0.03;
      }
      if (b.furnaceCore) {
        const coreRate = b.bossPhase === 3 ? 14.0 : (b.bossPhase === 2 ? 9.5 : 5.5);
        const coreScale = (b.bossPhase === 3 ? 1.16 : 1.0) + Math.sin(stepT * coreRate) * 0.10;
        b.furnaceCore.scale.setScalar(coreScale);
      }
      if (b.glazeShield && b.glazeShield.visible) {
        b.glazeShield.rotation.y = stepT * 0.45;
      }
      if (b.bossGlow) {
        b.bossGlow.material.color.setHex(b.bossPhase === 3 ? 0xd64eff : (b.bossPhase === 2 ? 0xff6224 : 0xffaa30));
        b.bossGlow.material.opacity = 0.36 + Math.sin(stepT * 8.0) * 0.12;
      }
    } else {
      this._animateCharacter(b.rig, b.mesh, movingB ? quantizeSteps(b.phase, 2) : 0, b.hurtTimer > 0 || b.slamWindup > 0, false, movingB);
    }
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
      const bLabel = this.boss.isFinalBoss
        ? `KILN-KING KRAG • PHASE ${this.boss.bossPhase === 3 ? 'III' : (this.boss.bossPhase === 2 ? 'II' : 'I')}`
        : 'KILN OVERSEER';
      syncBar(this.boss, this.boss.x, this.boss.height + 0.55, this.boss.z, this.boss.hp, this.boss.maxHp, bLabel, 'bar-boss');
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

    const thRes = updateThiefMovement(th, this.player, this._aiCtx, dt, time);
    const moveX = thRes.moveX;
    const moveZ = thRes.moveZ;

    if (!thRooted) {
      th.vx *= 1 - Math.min(1, dt * 8.0);
      th.vz *= 1 - Math.min(1, dt * 8.0);
    } else {
      th.vx = 0;
      th.vz = 0;
    }

    const prevTX = th.x;
    const prevTZ = th.z;
    let nextT = this.dungeon.resolveCircleCollision(th.x + (moveX + th.vx) * dt, th.z + (moveZ + th.vz) * dt, th.radius);
    nextT = this._resolveBlockerCollisions(nextT.x, nextT.z, th.radius);
    th.x = nextT.x;
    th.z = nextT.z;
    th.mesh.position.set(th.x, 0, th.z);
    th.mesh.rotation.y = th.facing;

    const actualThiefSpeed = dt > 1e-4 ? Math.hypot(th.x - prevTX, th.z - prevTZ) / dt : Math.hypot(moveX, moveZ);
    const movingT = thRes.moving && actualThiefSpeed > 0.18 && !thRooted;
    if (movingT) th.phase += dt * 13.0;
    if (th.animator) {
      th.animator.update(dt, {
        moving: movingT,
        speedRatio: Math.max(0.55, Math.min(2.0, actualThiefSpeed / Math.max(0.5, th.speed * 0.8))),
        hurt: th.hurtTimer > 0,
        roleStyle: thRes.roleStyle,
      });
    } else {
      this._animateCharacter(th.rig, th.mesh, movingT ? quantizeSteps(th.phase, 2) : 0, th.hurtTimer > 0, false, movingT);
    }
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
      c.glow.material?.dispose?.();
    }
    this.gasClouds = [];

    for (const c of this.chests) c.innerGlow?.material?.dispose?.();
    for (const b of this.blockers) b.glow?.material?.dispose?.();
    for (const tb of this.tables) {
      tb.glow?.material?.dispose?.();
      tb.mesh?.traverse?.((ch) => {
        if (ch.userData?.sharedGeo && ch.material?.blending === THREE.AdditiveBlending) {
          ch.material?.dispose?.();
        }
      });
    }
    this.healingPotion?.glow?.material?.dispose?.();
    for (const pk of this.potionPickups) pk.glow?.material?.dispose?.();
    for (const rk of this.reagentPickups) rk.glow?.material?.dispose?.();
    for (const l of this.loot) {
      l.glow?.material?.dispose?.();
      l.mesh?.traverse?.((ch) => {
        if (ch.userData?.sharedGeo && ch.material?.blending === THREE.AdditiveBlending) {
          ch.material?.dispose?.();
        }
      });
    }

    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
    this.traps.clear();
    this.specialRooms.clear();
    this._clearHpBars();
    if (this.player?.animator) {
      this.player.animator.dispose();
      this.player.animator = null;
    }
    for (const g of this.goblins) {
      if (g?.animator) {
        g.animator.dispose();
        g.animator = null;
      }
    }
    if (this.thief?.animator) {
      this.thief.animator.dispose();
      this.thief.animator = null;
    }
    this.sovereignAnvil?.glow?.material?.dispose?.();
    this.goldenRelic?.glow?.material?.dispose?.();
    this.boss?.bossGlow?.material?.dispose?.();
    this.goblins = [];
    this.boss = null;
    this.thief = null;
    this.sovereignAnvil = null;
    this.throneBanners = [];
    this.goldenRelic = null;
    this.relicOutcome = null;
    this.finalBossDefeated = false;
    this.healingPotion = null;
    this.potionPickups = [];
    this.reagentPickups = [];
    this.blockers = [];
    this.urns = [];
    this.chests = [];
    this.kegs = [];
    this.tables = [];
    for (const pr of this.projectiles) {
      this._disposeProjectileGlow(pr);
    }
    this.projectiles = [];
    this.loot = [];
    this.visitedTiles.clear();
    this.exitDiscovered = false;
    this.nearestInteractChest = null;
    this.nearestInteractSpecial = null;
    this.nearestInteractStation = null;
    this.nearestInteractTrap = null;
    this.nearestInteractTarget = null;
    this.hoveredInteractTarget = null;
    if (this.interactHandGroup) this.interactHandGroup.visible = false;
    this.onInteractPrompt?.(null);
  }
}
