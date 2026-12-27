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

    // Wishing Well state
    this.well = null;
    this.lanterns = [];
    this.wishesUsed = 0;
    this.maxWishes = 3;
    this.lastOutcome = null;
    this._wishOffset = 0;

    // Goblin Armory state
    this.weaponRack = null;
    this.crates = [];
    this.banners = [];
    this.cratesDetonated = 0;
    this.armoryClaimed = false;

    // Apothecary Greenhouse state
    this.planters = [];
    this.bellJars = [];
    this.wateringCans = [];
    this.plantersHarvested = 0;
    this.plantersScorched = 0;
    this.bellJarsBroken = 0;

    // Clockwork Chamber state
    this.gearPlate = null;
    this.obelisk = null;
    this.pendulumArch = null;
    this.clockworkJammed = false;
    this.relicClaimed = false;
    this._clockTimer = 2.4;
    this._clockTelegraph = 0;
    this._clockRingGeo = new THREE.RingGeometry(0.92, 1.08, 32);
    this._clockRingGeo.rotateX(-Math.PI * 0.5);
    this._clockRingMat = new THREE.MeshBasicMaterial({
      color: 0xffa62e,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });

    // Goblin Casino state
    this.diceTable = null;
    this.goldPile = null;
    this.stools = [];
    this.casinoRollsUsed = 0;
    this.maxCasinoRolls = 3;
    this.lastDieRoll = null;
    this.stoolsBroken = 0;
    this._dieRollTimer = 0;
    this._dieBaseY = 0;

    // Shattered Orrery state
    this.orrery = null;
    this.starTile = null;
    this.scrollPedestal = null;
    this.resCrystals = [];
    this.crystalsBroken = 0;
    this.orreryHarmonized = false;
    this._orreryTimer = 3.0;
    this._orreryTelegraph = 0;
    this._orreryRingMat = new THREE.MeshBasicMaterial({
      color: 0xb04aff,
      transparent: true,
      opacity: 0.80,
      depthWrite: false,
    });
    this._safeRingMat = new THREE.MeshBasicMaterial({
      color: 0x62f5ff,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });

    // Sunken Floodgate state
    this.mossBasin = null;
    this.sluiceGate = null;
    this.pipeSpout = null;
    this.flooded = true;
    this.floodgateToggles = 0;
    this.drainLootClaimed = false;
    this._wheelSpin = 0;

    this._tmpVec = new THREE.Vector3();
  }

  spawn(layout) {
    this.clear();
    if (!layout || !layout.specialRoom) return;

    this.room = layout.specialRoom;
    const { toWorld } = layout;
    this.centerWorld = toWorld(this.room.centerTx, this.room.centerTz);
    this.audio?.preloadGroup?.(this.room.type);
    this.audio?.preloadGroup?.('ambience');

    if (this.room.type === 'master_kiln') {
      this._spawnMasterKiln(this.room, toWorld);
    } else if (this.room.type === 'wishing_well') {
      this._spawnWishingWell(this.room, toWorld);
    } else if (this.room.type === 'goblin_armory') {
      this._spawnGoblinArmory(this.room, toWorld);
    } else if (this.room.type === 'apothecary_greenhouse') {
      this._spawnApothecaryGreenhouse(this.room, toWorld);
    } else if (this.room.type === 'clockwork_chamber') {
      this._spawnClockworkChamber(this.room, toWorld);
    } else if (this.room.type === 'goblin_casino') {
      this._spawnGoblinCasino(this.room, toWorld);
    } else if (this.room.type === 'shattered_orrery') {
      this._spawnShatteredOrrery(this.room, toWorld);
    } else if (this.room.type === 'sunken_floodgate') {
      this._spawnSunkenFloodgate(this.room, toWorld);
    }
  }

  _spawnSunkenFloodgate(room, toWorld) {
    const rawProps = Array.isArray(room.props) ? room.props : [];
    let basinDef = rawProps.find((p) => (p.type || p.slug) === 'moss_basin');
    const gateDef = rawProps.find((p) => (p.type || p.slug) === 'sluice_gate');
    const spoutDef = rawProps.find((p) => (p.type || p.slug) === 'pipe_spout');

    if (!basinDef) {
      basinDef = { type: 'moss_basin', tx: room.centerTx, tz: room.centerTz, rotY: 0 };
    }

    // 1. Flat walkable Moss Basin (NO collider!)
    const bp = toWorld(basinDef.tx, basinDef.tz);
    const bMesh = this.assets.clone('moss_basin');
    bMesh.position.set(bp.x, 0, bp.z);
    bMesh.rotation.y = basinDef.rotY || 0;
    const bGlow = this.effects.createGlowPool(0x32e0d4, 1.32, 0.34);
    bGlow.position.set(0, 0.08, 0);
    bMesh.add(bGlow);
    this.group.add(bMesh);

    const waterNode = findNode(bMesh, 'BasinWater');
    this.mossBasin = {
      mesh: bMesh,
      waterNode,
      waterBaseY: waterNode ? waterNode.position.y : 0.1,
      glow: bGlow,
      x: bp.x,
      z: bp.z,
    };
    this.props.push(this.mossBasin);

    // 2. Sluice Gate with spoked ValveWheel
    if (gateDef) {
      const gp = toWorld(gateDef.tx, gateDef.tz);
      const gMesh = this.assets.clone('sluice_gate');
      gMesh.position.set(gp.x, 0, gp.z);
      const rotY = gateDef.rotY || 0;
      gMesh.rotation.y = rotY;
      gMesh.add(this.effects.createContactShadow(0.72, 0.90));
      this.group.add(gMesh);

      const rotated = Math.abs(Math.sin(rotY)) > 0.7;
      this.sluiceGate = {
        mesh: gMesh,
        wheelNode: findNode(gMesh, 'ValveWheel'),
        x: gp.x,
        z: gp.z,
      };
      this.props.push(this.sluiceGate);
      this.colliders.push({
        x: gp.x,
        z: gp.z,
        hx: rotated ? 0.32 : 0.50,
        hz: rotated ? 0.50 : 0.32,
      });
    }

    // 3. Gargoyle Pipe Spout pouring WaterRibbon
    if (spoutDef) {
      const sp = toWorld(spoutDef.tx, spoutDef.tz);
      const sMesh = this.assets.clone('pipe_spout');
      sMesh.position.set(sp.x, 0, sp.z);
      sMesh.rotation.y = spoutDef.rotY || 0;
      sMesh.add(this.effects.createContactShadow(0.50, 0.88));
      this.group.add(sMesh);

      this.pipeSpout = {
        mesh: sMesh,
        ribbonNode: findNode(sMesh, 'WaterRibbon'),
        x: sp.x,
        z: sp.z,
      };
      this.props.push(this.pipeSpout);
      this.colliders.push({ x: sp.x, z: sp.z, hx: 0.36, hz: 0.36 });
    }

    this.flooded = true;
    this._syncFloodgateVisuals();
    this.entities.traps?.snuffFlameAt?.(bp.x, bp.z, 4.5);
  }

  _syncFloodgateVisuals() {
    if (this.mossBasin) {
      if (this.mossBasin.waterNode) {
        this.mossBasin.waterNode.visible = this.flooded;
        this.mossBasin.waterNode.position.y = this.flooded ? this.mossBasin.waterBaseY : this.mossBasin.waterBaseY - 0.12;
      }
      if (this.mossBasin.glow) {
        this.mossBasin.glow.material.opacity = this.flooded ? 0.32 : 0.04;
      }
    }
    if (this.pipeSpout?.ribbonNode) {
      this.pipeSpout.ribbonNode.visible = this.flooded;
    }
  }

  _toggleFloodgate() {
    if (!this.mossBasin) return false;
    this.flooded = !this.flooded;
    this.floodgateToggles++;
    this._wheelSpin = 0.65;
    this._syncFloodgateVisuals();
    this.audio?.playSpecial?.('floodgate_valve_turn', { fallback: () => this.audio?.playTrapClick?.() });
    this.audio?.playSpecial?.(this.flooded ? 'floodgate_flood' : 'floodgate_drain', { fallback: () => this.audio?.playGooSquelch?.() });

    const bx = this.mossBasin.x;
    const bz = this.mossBasin.z;
    const player = this.entities.player;

    if (this.flooded) {
      this.entities.traps?.snuffFlameAt?.(bx, bz, 4.5);
      this._tmpVec.set(bx, 1.45, bz);
      this.effects.spawnPopup('BASIN FLOODED!', this._tmpVec, '#66f5ff');
      this.entities.banter?.trigger('special_floodgate_flood', player);
    } else {
      this._tmpVec.set(bx, 1.45, bz);
      this.effects.spawnPopup('BASIN DRAINED!', this._tmpVec, '#ffdf88');
      if (!this.drainLootClaimed) {
        this.drainLootClaimed = true;
        this.audio?.playChestOpen?.();
        this.entities._spawnSingleLoot(bx, bz, 'iron', 1, 2.0);
        this.entities._spawnSingleLoot(bx, bz, 'aether', 1, 2.2);
        for (let i = 0; i < 3; i++) {
          this.entities._spawnSingleLoot(bx, bz, 'coin', 5, 1.9);
        }
      }
      this.entities.banter?.trigger('special_floodgate_drain', player);
    }
    return true;
  }

  _spawnShatteredOrrery(room, toWorld) {
    const rawProps = Array.isArray(room.props) ? room.props : [];
    let orreryDef = rawProps.find((p) => (p.type || p.slug) === 'clay_orrery');
    let starDef = rawProps.find((p) => (p.type || p.slug) === 'star_mosaic_tile');
    const pedDef = rawProps.find((p) => (p.type || p.slug) === 'scroll_pedestal');
    const crystalDefs = rawProps.filter((p) => (p.type || p.slug) === 'reagent_aether');

    if (!orreryDef) {
      orreryDef = { type: 'clay_orrery', tx: room.centerTx, tz: room.centerTz, rotY: 0 };
    }
    if (!starDef) {
      starDef = { type: 'star_mosaic_tile', tx: orreryDef.tx, tz: orreryDef.tz, rotY: 0 };
    }

    // 1. Flat walkable Star Mosaic Tile (NO collider!)
    const sp = toWorld(starDef.tx, starDef.tz);
    const sMesh = this.assets.clone('star_mosaic_tile');
    sMesh.position.set(sp.x, 0, sp.z);
    sMesh.rotation.y = starDef.rotY || 0;
    this.group.add(sMesh);
    this.starTile = { mesh: sMesh, x: sp.x, z: sp.z };
    this.props.push(this.starTile);

    // 2. Centerpiece Clay Orrery
    const op = toWorld(orreryDef.tx, orreryDef.tz);
    const oMesh = this.assets.clone('clay_orrery');
    oMesh.position.set(op.x, 0, op.z);
    oMesh.rotation.y = orreryDef.rotY || 0;
    oMesh.add(this.effects.createContactShadow(0.86, 0.92));
    const oGlow = this.effects.createGlowPool(0xb04aff, 1.35, 0.36);
    oGlow.position.set(0, 0.09, 0);
    oMesh.add(oGlow);
    const warnRing = new THREE.Mesh(this._clockRingGeo, this._orreryRingMat);
    warnRing.position.set(0, 0.14, 0);
    warnRing.visible = false;
    oMesh.add(warnRing);
    this.group.add(oMesh);

    this.orrery = {
      mesh: oMesh,
      ringsNode: findNode(oMesh, 'OrreryRings'),
      glow: oGlow,
      warnRing,
      x: op.x,
      z: op.z,
    };
    this.props.push(this.orrery);
    this.colliders.push({ x: op.x, z: op.z, hx: 0.56, hz: 0.56 });

    // 3. Scroll Pedestal (safe zone 1.65m against root pulse)
    if (pedDef) {
      const pp = toWorld(pedDef.tx, pedDef.tz);
      const pMesh = this.assets.clone('scroll_pedestal');
      pMesh.position.set(pp.x, 0, pp.z);
      pMesh.rotation.y = pedDef.rotY || 0;
      pMesh.add(this.effects.createContactShadow(0.46, 0.90));
      const safeRing = new THREE.Mesh(this._clockRingGeo, this._safeRingMat);
      safeRing.position.set(0, 0.05, 0);
      safeRing.scale.setScalar(1.60);
      pMesh.add(safeRing);
      this.group.add(pMesh);
      this.scrollPedestal = { mesh: pMesh, safeRing, x: pp.x, z: pp.z };
      this.props.push(this.scrollPedestal);
      this.colliders.push({ x: pp.x, z: pp.z, hx: 0.30, hz: 0.30 });
    }

    // 4. Exactly 3 shatterable Resonance Crystals
    const chosenCoords = [];
    for (const cd of crystalDefs) {
      if (chosenCoords.length < 3) chosenCoords.push(toWorld(cd.tx, cd.tz));
    }
    const fallbackOffsets = [
      [2.2, 2.0],
      [-2.2, 2.0],
      [2.2, -2.0],
    ];
    let fi = 0;
    while (chosenCoords.length < 3 && fi < fallbackOffsets.length) {
      const [ox, oz] = fallbackOffsets[fi++];
      const res = this.dungeon.resolveCircleCollision(op.x + ox, op.z + oz, 0.32);
      chosenCoords.push({ x: res.x, z: res.z });
    }

    for (let i = 0; i < chosenCoords.length; i++) {
      const cp = chosenCoords[i];
      const cMesh = this.assets.clone('reagent_aether');
      cMesh.scale.setScalar(1.5);
      cMesh.position.set(cp.x, 0.14, cp.z);
      cMesh.add(this.effects.createContactShadow(0.38, 0.85));
      const cGlow = this.effects.createGlowPool(0xd64eff, 0.65, 0.38);
      cGlow.position.set(0, 0.02, 0);
      cMesh.add(cGlow);
      this.group.add(cMesh);
      const collider = { x: cp.x, z: cp.z, hx: 0.26, hz: 0.26, active: true };
      const rec = { mesh: cMesh, glow: cGlow, x: cp.x, z: cp.z, broken: false, collider, phase: i * 1.9 };
      this.resCrystals.push(rec);
      this.props.push(rec);
      this.colliders.push(collider);
    }
  }

  _spawnGoblinCasino(room, toWorld) {
    const rawProps = Array.isArray(room.props) ? room.props : [];
    let tableDef = rawProps.find((p) => (p.type || p.slug) === 'dice_table');
    const pileDef = rawProps.find((p) => (p.type || p.slug) === 'gold_pile');
    const stoolDefs = rawProps.filter((p) => (p.type || p.slug) === 'velvet_stool');

    if (!tableDef) {
      tableDef = { type: 'dice_table', tx: room.centerTx, tz: room.centerTz, rotY: 0 };
    }

    const tp = toWorld(tableDef.tx, tableDef.tz);
    const tMesh = this.assets.clone('dice_table');
    tMesh.position.set(tp.x, 0, tp.z);
    const rotY = tableDef.rotY || 0;
    tMesh.rotation.y = rotY;
    tMesh.add(this.effects.createContactShadow(0.84, 0.90));
    const tGlow = this.effects.createGlowPool(0xffd24a, 0.92, 0.24);
    tGlow.position.set(0, 0.04, 0);
    tMesh.add(tGlow);
    this.group.add(tMesh);

    const dieNode = findNode(tMesh, 'GiantDie');
    this._dieBaseY = dieNode ? dieNode.position.y : 0.85;
    const rotated = Math.abs(Math.sin(rotY)) > 0.7;
    this.diceTable = { mesh: tMesh, dieNode, glow: tGlow, x: tp.x, z: tp.z };
    this.props.push(this.diceTable);
    this.colliders.push({
      x: tp.x,
      z: tp.z,
      hx: rotated ? 0.42 : 0.62,
      hz: rotated ? 0.62 : 0.42,
    });

    if (pileDef) {
      const pp = toWorld(pileDef.tx, pileDef.tz);
      const pMesh = this.assets.clone('gold_pile');
      pMesh.position.set(pp.x, 0, pp.z);
      pMesh.rotation.y = pileDef.rotY || 0;
      pMesh.add(this.effects.createContactShadow(0.62, 0.92));
      const pGlow = this.effects.createGlowPool(0xffd84a, 0.76, 0.30);
      pGlow.position.set(0, 0.04, 0);
      pMesh.add(pGlow);
      this.group.add(pMesh);
      this.goldPile = { mesh: pMesh, glow: pGlow, x: pp.x, z: pp.z };
      this.props.push(this.goldPile);
      this.colliders.push({ x: pp.x, z: pp.z, hx: 0.38, hz: 0.38 });
    }

    for (const sd of stoolDefs) {
      const sp = toWorld(sd.tx, sd.tz);
      const sMesh = this.assets.clone('velvet_stool');
      sMesh.position.set(sp.x, 0, sp.z);
      sMesh.rotation.y = sd.rotY || 0;
      sMesh.add(this.effects.createContactShadow(0.32, 0.86));
      this.group.add(sMesh);
      const collider = { x: sp.x, z: sp.z, hx: 0.24, hz: 0.24, active: true };
      const rec = { mesh: sMesh, x: sp.x, z: sp.z, broken: false, collider };
      this.stools.push(rec);
      this.props.push(rec);
      this.colliders.push(collider);
    }

    // Gentle nice-to-have: nudge thief patrol toward the casino!
    if (this.entities.thief && !this.entities.thief.dead && Array.isArray(this.entities.thief.patrol)) {
      this.entities.thief.patrol.unshift({ x: tp.x + 1.4, z: tp.z + 1.1 });
      this.entities.thief.patrolIdx = 0;
    }
  }

  _spawnClockworkChamber(room, toWorld) {
    const rawProps = Array.isArray(room.props) ? room.props : [];
    let gearDef = rawProps.find((p) => (p.type || p.slug) === 'gear_floor_plate');
    const obeliskDef = rawProps.find((p) => (p.type || p.slug) === 'pressure_obelisk');
    const archDef = rawProps.find((p) => (p.type || p.slug) === 'pendulum_arch');

    if (!gearDef) {
      gearDef = { type: 'gear_floor_plate', tx: room.centerTx, tz: room.centerTz, rotY: 0 };
    }

    // 1. Flat walkable Gear Floor Plate (NO collider!)
    const gp = toWorld(gearDef.tx, gearDef.tz);
    const gMesh = this.assets.clone('gear_floor_plate');
    gMesh.position.set(gp.x, 0, gp.z);
    gMesh.rotation.y = gearDef.rotY || 0;
    const warnRing = new THREE.Mesh(this._clockRingGeo, this._clockRingMat);
    warnRing.position.set(0, 0.14, 0);
    warnRing.visible = false;
    gMesh.add(warnRing);
    this.group.add(gMesh);

    this.gearPlate = {
      mesh: gMesh,
      gearNode: findNode(gMesh, 'GearWheel'),
      warnRing,
      x: gp.x,
      z: gp.z,
    };
    this.props.push(this.gearPlate);

    // 2. Pressure Timing Obelisk (jam via Breach or [F] Ward Kit)
    if (obeliskDef) {
      const op = toWorld(obeliskDef.tx, obeliskDef.tz);
      const oMesh = this.assets.clone('pressure_obelisk');
      oMesh.position.set(op.x, 0, op.z);
      oMesh.rotation.y = obeliskDef.rotY || 0;
      oMesh.add(this.effects.createContactShadow(0.54, 0.92));
      const oGlow = this.effects.createGlowPool(0xff8e24, 0.72, 0.30);
      oGlow.position.set(0, 0.04, 0);
      oMesh.add(oGlow);
      this.group.add(oMesh);

      this.obelisk = {
        mesh: oMesh,
        glyphNode: findNode(oMesh, 'GlyphRings'),
        glow: oGlow,
        x: op.x,
        z: op.z,
      };
      this.props.push(this.obelisk);
      this.colliders.push({ x: op.x, z: op.z, hx: 0.36, hz: 0.36 });
    }

    // 3. Pendulum Relic Arch (claim +1 Max VIT & full heal + 2 charges!)
    if (archDef) {
      const ap = toWorld(archDef.tx, archDef.tz);
      const aMesh = this.assets.clone('pendulum_arch');
      aMesh.position.set(ap.x, 0, ap.z);
      const rotY = archDef.rotY || 0;
      aMesh.rotation.y = rotY;
      aMesh.add(this.effects.createContactShadow(0.78, 0.90));
      const aGlow = this.effects.createGlowPool(0xffd84a, 0.85, 0.32);
      aGlow.position.set(0, 0.04, 0);
      aMesh.add(aGlow);
      this.group.add(aMesh);

      const rotated = Math.abs(Math.sin(rotY)) > 0.7;
      this.pendulumArch = {
        mesh: aMesh,
        relicNode: findNode(aMesh, 'RelicCore'),
        glow: aGlow,
        x: ap.x,
        z: ap.z,
      };
      this.props.push(this.pendulumArch);
      this.colliders.push({
        x: ap.x,
        z: ap.z,
        hx: rotated ? 0.30 : 0.58,
        hz: rotated ? 0.58 : 0.30,
      });
    }
  }

  _spawnApothecaryGreenhouse(room, toWorld) {
    const rawProps = Array.isArray(room.props) ? room.props : [];
    let planterDefs = rawProps.filter((p) => (p.type || p.slug) === 'planter_bed');
    const bellDefs = rawProps.filter((p) => (p.type || p.slug) === 'glass_bell_jar');
    const canDefs = rawProps.filter((p) => (p.type || p.slug) === 'watering_can');

    if (planterDefs.length === 0) {
      planterDefs = [{ type: 'planter_bed', tx: room.centerTx, tz: room.centerTz, rotY: 0 }];
    }

    for (const pd of planterDefs) {
      const pp = toWorld(pd.tx, pd.tz);
      const pMesh = this.assets.clone('planter_bed');
      pMesh.position.set(pp.x, 0, pp.z);
      const rotY = pd.rotY || 0;
      pMesh.rotation.y = rotY;
      pMesh.add(this.effects.createContactShadow(0.76, 0.90));
      const pGlow = this.effects.createGlowPool(0x38e296, 0.85, 0.30);
      pGlow.position.set(0, 0.04, 0);
      pMesh.add(pGlow);
      this.group.add(pMesh);

      const rotated = Math.abs(Math.sin(rotY)) > 0.7;
      const rec = {
        mesh: pMesh,
        herbNode: findNode(pMesh, 'HerbCluster'),
        glow: pGlow,
        x: pp.x,
        z: pp.z,
        harvested: false,
        scorched: false,
        phase: Math.random() * 6,
      };
      this.planters.push(rec);
      this.props.push(rec);
      this.colliders.push({
        x: pp.x,
        z: pp.z,
        hx: rotated ? 0.36 : 0.58,
        hz: rotated ? 0.58 : 0.36,
      });
    }

    for (const bd of bellDefs) {
      const bp = toWorld(bd.tx, bd.tz);
      const bMesh = this.assets.clone('glass_bell_jar');
      bMesh.position.set(bp.x, 0, bp.z);
      bMesh.rotation.y = bd.rotY || 0;
      bMesh.add(this.effects.createContactShadow(0.42, 0.88));
      const bGlow = this.effects.createGlowPool(0xc966ff, 0.62, 0.28);
      bGlow.position.set(0, 0.04, 0);
      bMesh.add(bGlow);
      this.group.add(bMesh);
      const collider = { x: bp.x, z: bp.z, hx: 0.30, hz: 0.30, active: true };
      const rec = { mesh: bMesh, glow: bGlow, x: bp.x, z: bp.z, broken: false, collider };
      this.bellJars.push(rec);
      this.props.push(rec);
      this.colliders.push(collider);
    }

    for (const cd of canDefs) {
      const cp = toWorld(cd.tx, cd.tz);
      const cMesh = this.assets.clone('watering_can');
      cMesh.position.set(cp.x, 0, cp.z);
      cMesh.rotation.y = cd.rotY || 0;
      cMesh.add(this.effects.createContactShadow(0.38, 0.86));
      this.group.add(cMesh);
      const rec = { mesh: cMesh, x: cp.x, z: cp.z };
      this.wateringCans.push(rec);
      this.props.push(rec);
      this.colliders.push({ x: cp.x, z: cp.z, hx: 0.28, hz: 0.28 });
    }
  }

  _spawnGoblinArmory(room, toWorld) {
    const rawProps = Array.isArray(room.props) ? room.props : [];
    let rackDef = rawProps.find((p) => (p.type || p.slug) === 'weapon_rack');
    const crateDefs = rawProps.filter((p) => (p.type || p.slug) === 'powder_crate_stack');
    const bannerDefs = rawProps.filter((p) => (p.type || p.slug) === 'banner_goblin');

    if (!rackDef) {
      rackDef = { type: 'weapon_rack', tx: room.centerTx, tz: room.centerTz, rotY: 0 };
    }

    const rp = toWorld(rackDef.tx, rackDef.tz);
    const rMesh = this.assets.clone('weapon_rack');
    rMesh.position.set(rp.x, 0, rp.z);
    const rotY = rackDef.rotY || 0;
    rMesh.rotation.y = rotY;
    rMesh.add(this.effects.createContactShadow(0.75, 0.90));
    const rGlow = this.effects.createGlowPool(0xffcf58, 0.85, 0.24);
    rGlow.position.set(0, 0.04, 0);
    rMesh.add(rGlow);
    this.group.add(rMesh);

    const rotated = Math.abs(Math.sin(rotY)) > 0.7;
    this.weaponRack = { mesh: rMesh, glow: rGlow, x: rp.x, z: rp.z };
    this.props.push(this.weaponRack);
    this.colliders.push({
      x: rp.x,
      z: rp.z,
      hx: rotated ? 0.28 : 0.62,
      hz: rotated ? 0.62 : 0.28,
    });

    for (const cd of crateDefs) {
      const cp = toWorld(cd.tx, cd.tz);
      const cMesh = this.assets.clone('powder_crate_stack');
      cMesh.position.set(cp.x, 0, cp.z);
      cMesh.rotation.y = cd.rotY || 0;
      cMesh.add(this.effects.createContactShadow(0.62, 0.92));
      const cGlow = this.effects.createGlowPool(0xff5224, 0.68, 0.22);
      cGlow.position.set(0, 0.04, 0);
      cMesh.add(cGlow);
      this.group.add(cMesh);
      const collider = { x: cp.x, z: cp.z, hx: 0.42, hz: 0.42, active: true };
      const rec = { mesh: cMesh, x: cp.x, z: cp.z, blown: false, collider };
      this.crates.push(rec);
      this.props.push(rec);
      this.colliders.push(collider);
    }

    for (const bd of bannerDefs) {
      const bp = toWorld(bd.tx, bd.tz);
      const bMesh = this.assets.clone('banner_goblin');
      bMesh.position.set(bp.x, 0, bp.z);
      bMesh.rotation.y = bd.rotY || 0;
      bMesh.add(this.effects.createContactShadow(0.45, 0.88));
      this.group.add(bMesh);
      const rec = { mesh: bMesh, x: bp.x, z: bp.z, phase: Math.random() * 6 };
      this.banners.push(rec);
      this.props.push(rec);
    }
  }

  _spawnWishingWell(room, toWorld) {
    const rawProps = Array.isArray(room.props) ? room.props : [];
    let wellDef = rawProps.find((p) => (p.type || p.slug) === 'wishing_well');
    const lanternDefs = rawProps.filter((p) => (p.type || p.slug) === 'moss_lantern');

    if (!wellDef) {
      wellDef = { type: 'wishing_well', tx: room.centerTx, tz: room.centerTz, rotY: 0 };
    }

    const wp = toWorld(wellDef.tx, wellDef.tz);
    const wMesh = this.assets.clone('wishing_well');
    wMesh.position.set(wp.x, 0, wp.z);
    wMesh.rotation.y = wellDef.rotY || 0;
    wMesh.add(this.effects.createContactShadow(1.05, 0.94));
    const wGlow = this.effects.createGlowPool(0x32e0d4, 1.18, 0.38);
    wGlow.position.set(0, 0.04, 0);
    wMesh.add(wGlow);
    this.group.add(wMesh);

    this.well = {
      mesh: wMesh,
      waterNode: findNode(wMesh, 'WellWater'),
      glow: wGlow,
      x: wp.x,
      z: wp.z,
    };
    this.props.push(this.well);
    this.colliders.push({ x: wp.x, z: wp.z, hx: 0.64, hz: 0.64 });
    this._wishOffset = Math.abs((room.id || 0) + (room.centerTx || 0) + (room.centerTz || 0)) % 4;

    for (const ld of lanternDefs) {
      const lp = toWorld(ld.tx, ld.tz);
      const lMesh = this.assets.clone('moss_lantern');
      lMesh.position.set(lp.x, 0, lp.z);
      lMesh.rotation.y = ld.rotY || 0;
      lMesh.add(this.effects.createContactShadow(0.42, 0.90));
      const lGlow = this.effects.createGlowPool(0x45e8cf, 0.68, 0.28);
      lGlow.position.set(0, 0.04, 0);
      lMesh.add(lGlow);
      this.group.add(lMesh);
      const rec = { mesh: lMesh, glow: lGlow, x: lp.x, z: lp.z };
      this.lanterns.push(rec);
      this.props.push(rec);
      this.colliders.push({ x: lp.x, z: lp.z, hx: 0.28, hz: 0.28 });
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
      if (c.active === false) continue;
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

    if (this.well) {
      if (this.well.waterNode) {
        this.well.waterNode.rotation.y = stepT * 1.1;
        this.well.waterNode.position.y = Math.sin(stepT * 3.5) * 0.015;
      }
      if (this.well.glow) {
        const spent = this.wishesUsed >= this.maxWishes;
        const base = spent ? 0.14 : 0.36;
        this.well.glow.material.opacity = base + Math.sin(stepT * 4.5) * 0.08;
      }
    }
    for (let i = 0; i < this.lanterns.length; i++) {
      const l = this.lanterns[i];
      if (l.glow) {
        l.glow.material.opacity = 0.24 + Math.sin(stepT * 4.0 + i * 1.7) * 0.07;
      }
    }

    if (this.weaponRack && this.weaponRack.glow) {
      const base = this.armoryClaimed ? 0.08 : 0.26;
      this.weaponRack.glow.material.opacity = base + Math.sin(stepT * 4.2) * 0.07;
    }
    for (const b of this.banners) {
      b.mesh.rotation.z = Math.sin(stepT * 2.6 + b.phase) * 0.04;
    }

    for (const p of this.planters) {
      if (p.harvested || p.scorched) continue;
      if (p.glow) {
        p.glow.material.opacity = 0.24 + Math.sin(stepT * 4.0 + p.phase) * 0.08;
      }
      if (p.herbNode) {
        const hs = 0.96 + Math.sin(stepT * 3.8 + p.phase) * 0.05;
        p.herbNode.scale.set(hs, 1.0 + Math.cos(stepT * 4.2 + p.phase) * 0.06, hs);
      }
    }

    if (this.gearPlate) {
      if (!this.clockworkJammed) {
        if (this.gearPlate.gearNode) {
          this.gearPlate.gearNode.rotation.y = stepT * 0.65;
        } else {
          this.gearPlate.mesh.rotation.y = stepT * 0.35;
        }
        if (this.obelisk?.glyphNode) {
          this.obelisk.glyphNode.rotation.y = -stepT * 1.1;
        }
        if (this._clockTelegraph > 0) {
          this._clockTelegraph -= dt;
          const frac = Math.min(1, 1 - this._clockTelegraph / 0.7);
          if (this.gearPlate.warnRing) {
            this.gearPlate.warnRing.visible = true;
            this.gearPlate.warnRing.scale.setScalar(0.9 + frac * 1.75);
          }
          if (this.obelisk?.glow) {
            this.obelisk.glow.material.opacity = 0.45 + Math.sin(time * 26) * 0.20;
          }
          if (this._clockTelegraph <= 0) {
            if (this.gearPlate.warnRing) this.gearPlate.warnRing.visible = false;
            this._fireClockworkPulse();
            this._clockTimer = 3.6;
          }
        } else {
          this._clockTimer -= dt;
          if (this.obelisk?.glow) {
            this.obelisk.glow.material.opacity = 0.24 + Math.sin(stepT * 4.0) * 0.08;
          }
          if (this._clockTimer <= 0) {
            this._clockTelegraph = 0.7;
            this.audio?.playSpecial?.('clock_wind_telegraph', { fallback: () => this.audio?.playTrapClick?.() });
          }
        }
      } else {
        if (this.gearPlate.warnRing) this.gearPlate.warnRing.visible = false;
        if (this.obelisk?.glow) this.obelisk.glow.material.opacity = 0.06;
      }
    }

    if (this.pendulumArch && !this.relicClaimed) {
      if (this.pendulumArch.relicNode) {
        this.pendulumArch.relicNode.rotation.y = stepT * 2.2;
        this.pendulumArch.relicNode.position.y = Math.sin(stepT * 3.8) * 0.04;
      }
      if (this.pendulumArch.glow) {
        this.pendulumArch.glow.material.opacity = 0.30 + Math.sin(stepT * 4.5) * 0.08;
      }
    }

    if (this.diceTable) {
      if (this.diceTable.glow) {
        const base = this.casinoRollsUsed >= this.maxCasinoRolls ? 0.08 : 0.24;
        this.diceTable.glow.material.opacity = base + Math.sin(stepT * 4.0) * 0.07;
      }
      if (this._dieRollTimer > 0) {
        this._dieRollTimer -= dt;
        const frac = Math.max(0, this._dieRollTimer / 0.55);
        if (this.diceTable.dieNode) {
          this.diceTable.dieNode.position.y = this._dieBaseY + Math.sin(frac * Math.PI) * 0.55;
          this.diceTable.dieNode.rotation.x = stepT * 14.0;
          this.diceTable.dieNode.rotation.z = stepT * 11.0;
        }
        if (this._dieRollTimer <= 0) {
          if (this.diceTable.dieNode) {
            this.diceTable.dieNode.position.y = this._dieBaseY;
            this.diceTable.dieNode.rotation.set(0, (this.lastDieRoll || 1) * 0.5, 0);
          }
          this._resolveCasinoRoll();
        }
      }
    }
    if (this.goldPile?.glow) {
      this.goldPile.glow.material.opacity = 0.26 + Math.sin(stepT * 3.6) * 0.08;
    }

    if (this.orrery) {
      if (this.orrery.ringsNode) {
        this.orrery.ringsNode.rotation.y = stepT * (this.orreryHarmonized ? 0.55 : 1.15);
        this.orrery.ringsNode.rotation.z = Math.sin(stepT * 0.8) * 0.16;
      }
      if (!this.orreryHarmonized) {
        if (this._orreryTelegraph > 0) {
          this._orreryTelegraph -= dt;
          const frac = Math.min(1, 1 - this._orreryTelegraph / 0.7);
          if (this.orrery.warnRing) {
            this.orrery.warnRing.visible = true;
            this.orrery.warnRing.scale.setScalar(1.0 + frac * 2.25);
          }
          if (this.orrery.glow) this.orrery.glow.material.opacity = 0.50 + Math.sin(time * 24) * 0.18;
          if (this._orreryTelegraph <= 0) {
            if (this.orrery.warnRing) this.orrery.warnRing.visible = false;
            this._fireOrreryWave();
            this._orreryTimer = 4.5;
          }
        } else {
          this._orreryTimer -= dt;
          if (this.orrery.glow) this.orrery.glow.material.opacity = 0.30 + Math.sin(stepT * 4.0) * 0.09;
          if (this._orreryTimer <= 0) {
            this._orreryTelegraph = 0.7;
            this.audio?.playSpecial?.('orrery_telegraph', { fallback: () => this.audio?.playTrapClick?.() });
          }
        }
      } else {
        if (this.orrery.warnRing) this.orrery.warnRing.visible = false;
        if (this.orrery.glow) this.orrery.glow.material.opacity = 0.18 + Math.sin(stepT * 2.2) * 0.05;
      }
    }
    for (const c of this.resCrystals) {
      if (c.broken) continue;
      c.mesh.position.y = 0.14 + Math.sin(stepT * 3.8 + c.phase) * 0.08;
      c.mesh.rotation.y = stepT * 1.8 + c.phase;
      if (c.glow) c.glow.material.opacity = 0.32 + Math.sin(stepT * 4.8 + c.phase) * 0.12;
    }

    if (this.mossBasin && this.flooded && this.mossBasin.glow) {
      this.mossBasin.glow.material.opacity = 0.28 + Math.sin(stepT * 3.8) * 0.08;
    }
    if (this._wheelSpin > 0 && this.sluiceGate?.wheelNode) {
      this._wheelSpin = Math.max(0, this._wheelSpin - dt);
      this.sluiceGate.wheelNode.rotation.z += dt * 7.5;
    }
  }

  _inScrollSafeZone(x, z) {
    if (!this.scrollPedestal) return false;
    return Math.hypot(x - this.scrollPedestal.x, z - this.scrollPedestal.z) <= 1.65;
  }

  _fireOrreryWave() {
    if (!this.orrery) return;
    const ox = this.orrery.x;
    const oz = this.orrery.z;
    const r = 3.2;
    this.audio?.playSpecial?.('orrery_astral_wave', { fallback: () => this.audio?.playPentagramTrap?.() });
    this._tmpVec.set(ox, 0.35, oz);
    this.effects.spawnPentagramFlare(this._tmpVec, 6);

    const player = this.entities.player;
    if (player && Math.hypot(player.x - ox, player.z - oz) <= r && !this._inScrollSafeZone(player.x, player.z)) {
      this.entities._rootEntity?.(player, 1.5);
      this.entities.banter?.trigger('special_orrery_pulse', player);
    }
    for (const g of (this.entities.goblins || [])) {
      if (g.dead) continue;
      if (Math.hypot(g.x - ox, g.z - oz) <= r && !this._inScrollSafeZone(g.x, g.z)) {
        this.entities._rootEntity?.(g, 1.5);
      }
    }
    if (this.entities.thief && !this.entities.thief.dead && Math.hypot(this.entities.thief.x - ox, this.entities.thief.z - oz) <= r && !this._inScrollSafeZone(this.entities.thief.x, this.entities.thief.z)) {
      this.entities._rootEntity?.(this.entities.thief, 1.5);
    }
  }

  _resolveCasinoRoll() {
    if (!this.diceTable) return;
    const roll = this.lastDieRoll || 6;
    const tx = this.diceTable.x;
    const tz = this.diceTable.z;
    const player = this.entities.player;

    if (roll <= 2) {
      this.audio?.playExplosion?.(0.9);
      this.audio?.playGoblinSqueal?.();
      this._tmpVec.set(tx, 0.75, tz);
      this.effects.spawnExplosion(this._tmpVec, 2.2, 'ember');
      for (let i = 0; i < 2; i++) {
        const ang = i * Math.PI + 0.5;
        this.entities.spawnBonusGoblin?.(tx + Math.cos(ang) * 1.9, tz + Math.sin(ang) * 1.9, 'goblin_grunt', 'chase');
      }
      this._tmpVec.set(tx, 1.9, tz);
      this.effects.spawnPopup('SNAKE EYES! AMBUSH!', this._tmpVec, '#ff6e52');
      this.entities.banter?.trigger('special_casino_lose', player);
    } else if (roll <= 4) {
      this.entities.stats.coins += 20;
      if (player) {
        const keys = ['sulfur', 'moss', 'iron', 'aether'];
        let lowest = keys[0];
        let minVal = player.reagents[lowest] ?? 0;
        for (const k of keys) {
          const v = player.reagents[k] ?? 0;
          if (v < minVal) { minVal = v; lowest = k; }
        }
        player.reagents[lowest] = minVal + 1;
        this.entities._reagents = { ...player.reagents };
        this.entities.onReagentsChange?.(player.reagents, player.wardKits);
      }
      this.audio?.playReagentPickup?.();
      this._tmpVec.set(tx, 1.9, tz);
      this.effects.spawnPopup('PUSH! +1 REAGENT', this._tmpVec, '#75ffe8');
      this.entities.banter?.trigger('special_well_bless', player);
    } else {
      this.audio?.playSpecial?.('casino_jackpot', { fallback: () => this.audio?.playChestOpen?.() });
      this._tmpVec.set(tx, 0.9, tz);
      this.effects.spawnHealSparkles(this._tmpVec, 10);
      for (let i = 0; i < 10; i++) {
        this.entities._spawnSingleLoot(tx, tz, 'coin', 5, 2.6);
      }
      this.entities._spawnSingleLoot(tx, tz, 'gem', 50, 2.3);
      this._tmpVec.set(tx, 1.95, tz);
      this.effects.spawnPopup('JACKPOT! 50 GOLD!', this._tmpVec, '#ffe066');
      this.entities.banter?.trigger('special_casino_win', player);
    }
    this.entities.onPotionsChange?.(this.entities.getPotionsState());
  }

  _fireClockworkPulse() {
    if (!this.gearPlate) return;
    const gx = this.gearPlate.x;
    const gz = this.gearPlate.z;
    const r = 2.6;
    this.audio?.playSpecial?.('clock_gear_pulse', { fallback: () => this.audio?.playTrapSnap?.() });
    this._tmpVec.set(gx, 0.28, gz);
    this.effects.spawnFlameJetPuff(this._tmpVec, 6);

    const player = this.entities.player;
    if (player && player.dashTimer <= 0 && player.invuln <= 0 && Math.hypot(player.x - gx, player.z - gz) <= r) {
      this.entities.hurtPlayer(1, true);
    }
    for (const g of (this.entities.goblins || [])) {
      if (g.dead) continue;
      if (Math.hypot(g.x - gx, g.z - gz) <= r) {
        this.entities.damageGoblin(g, 22, g.x - gx, g.z - gz);
      }
    }
    if (this.entities.thief && !this.entities.thief.dead && Math.hypot(this.entities.thief.x - gx, this.entities.thief.z - gz) <= r) {
      this.entities.damageGoblin(this.entities.thief, 22, this.entities.thief.x - gx, this.entities.thief.z - gz);
    }
  }

  _jamClockwork() {
    if (this.clockworkJammed) return false;
    this.clockworkJammed = true;
    this._clockTelegraph = 0;
    if (this.gearPlate?.warnRing) this.gearPlate.warnRing.visible = false;
    if (this.obelisk?.glow) this.obelisk.glow.material.opacity = 0.06;
    this.audio?.playSpecial?.('clock_jam', { fallback: () => this.audio?.playTrapDisarm?.() });
    const ox = this.obelisk ? this.obelisk.x : this.centerWorld.x;
    const oz = this.obelisk ? this.obelisk.z : this.centerWorld.z;
    this._tmpVec.set(ox, 2.1, oz);
    this.effects.spawnPopup('CLOCKWORK JAMMED!', this._tmpVec, '#8cf5ff');
    this.entities.banter?.trigger('special_clockwork_jam', this.entities.player);
    return true;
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
    if (this.room.type === 'wishing_well' && this.well && this.wishesUsed < this.maxWishes) {
      const d = Math.hypot(px - this.well.x, pz - this.well.z);
      if (d < 2.25) {
        const left = this.maxWishes - this.wishesUsed;
        return {
          kind: 'special',
          roomType: 'wishing_well',
          text: `[F] Make a Wish (15g • ${left} left)`,
          worldPos: { x: this.well.x, y: 2.35, z: this.well.z },
          ref: this.well,
        };
      }
    }
    if (this.room.type === 'goblin_armory' && this.weaponRack && !this.armoryClaimed) {
      const d = Math.hypot(px - this.weaponRack.x, pz - this.weaponRack.z);
      if (d < 2.15) {
        return {
          kind: 'special',
          roomType: 'goblin_armory',
          text: '[F] Claim Armory Cache',
          worldPos: { x: this.weaponRack.x, y: 1.95, z: this.weaponRack.z },
          ref: this.weaponRack,
        };
      }
    }
    if (this.room.type === 'apothecary_greenhouse') {
      let best = null;
      let bestD = 2.15;
      for (const p of this.planters) {
        if (p.harvested || p.scorched) continue;
        const d = Math.hypot(px - p.x, pz - p.z);
        if (d < bestD) { bestD = d; best = p; }
      }
      if (best) {
        return {
          kind: 'special',
          roomType: 'apothecary_greenhouse',
          text: '[F] Harvest Herbs',
          worldPos: { x: best.x, y: 1.45, z: best.z },
          ref: best,
        };
      }
    }
    if (this.room.type === 'clockwork_chamber') {
      if (this.pendulumArch && !this.relicClaimed && Math.hypot(px - this.pendulumArch.x, pz - this.pendulumArch.z) < 2.2) {
        return {
          kind: 'special',
          roomType: 'clockwork_chamber',
          subKind: 'relic',
          text: '[F] Claim Clockwork Relic',
          worldPos: { x: this.pendulumArch.x, y: 1.95, z: this.pendulumArch.z },
          ref: this.pendulumArch,
        };
      }
      if (this.obelisk && !this.clockworkJammed && (this.entities.player?.wardKits || 0) > 0 && Math.hypot(px - this.obelisk.x, pz - this.obelisk.z) < 2.1) {
        return {
          kind: 'special',
          roomType: 'clockwork_chamber',
          subKind: 'jam',
          text: '[F] Jam Obelisk (1 Ward Kit)',
          worldPos: { x: this.obelisk.x, y: 2.15, z: this.obelisk.z },
          ref: this.obelisk,
        };
      }
    }
    if (this.room.type === 'goblin_casino' && this.diceTable && this.casinoRollsUsed < this.maxCasinoRolls && this._dieRollTimer <= 0) {
      if (Math.hypot(px - this.diceTable.x, pz - this.diceTable.z) < 2.2) {
        const left = this.maxCasinoRolls - this.casinoRollsUsed;
        return {
          kind: 'special',
          roomType: 'goblin_casino',
          text: `[F] Roll Dice (20g • ${left} left)`,
          worldPos: { x: this.diceTable.x, y: 1.65, z: this.diceTable.z },
          ref: this.diceTable,
        };
      }
    }
    if (this.room.type === 'shattered_orrery' && this.scrollPedestal) {
      if (Math.hypot(px - this.scrollPedestal.x, pz - this.scrollPedestal.z) < 2.0) {
        return {
          kind: 'special',
          roomType: 'shattered_orrery',
          text: this.orreryHarmonized ? '[F] Orrery Harmonized!' : '[F] Read Orrery Scroll',
          worldPos: { x: this.scrollPedestal.x, y: 1.75, z: this.scrollPedestal.z },
          ref: this.scrollPedestal,
        };
      }
    }
    if (this.room.type === 'sunken_floodgate' && this.sluiceGate) {
      if (Math.hypot(px - this.sluiceGate.x, pz - this.sluiceGate.z) < 2.2) {
        return {
          kind: 'special',
          roomType: 'sunken_floodgate',
          text: this.flooded ? '[F] Drain Floodgate' : '[F] Flood Basin',
          worldPos: { x: this.sluiceGate.x, y: 1.95, z: this.sluiceGate.z },
          ref: this.sluiceGate,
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
    if (this.room.type === 'wishing_well' && this.well && this.wishesUsed < this.maxWishes) {
      if (this.entities.stats.coins < 15) {
        this._tmpVec.set(this.well.x, 2.35, this.well.z);
        this.effects.spawnPopup('NEED 15 GOLD (OR TOSS A FLASK!)', this._tmpVec, '#ffdf88');
        return false;
      }
      this.entities.stats.coins -= 15;
      this.audio?.playSpecial?.('well_toss_splash', { fallback: () => this.audio?.playCoin?.() });
      this._triggerWish('coin');
      return true;
    }
    if (this.room.type === 'goblin_armory' && this.weaponRack && !this.armoryClaimed) {
      this.armoryClaimed = true;
      const player = this.entities.player;
      const intact = this.cratesDetonated === 0;
      this.audio?.playSpecial?.('armory_rack_claim', { fallback: () => this.audio?.playChestOpen?.() });
      if (intact) {
        if (player) {
          player.wardKits = (player.wardKits || 0) + 1;
          this.entities._wardKits = player.wardKits;
          player.reagents.iron = (player.reagents.iron || 0) + 1;
          this.entities._reagents = { ...player.reagents };
        }
        this.entities.stats.coins += 25;
        this._tmpVec.set(this.weaponRack.x, 1.9, this.weaponRack.z);
        this.effects.spawnHealSparkles(this._tmpVec, 8);
        this.effects.spawnPopup('ARMORY CACHE INTACT!', this._tmpVec, '#ffe066');
        this.entities.banter?.trigger('special_armory_clean', player);
      } else {
        if (player) {
          player.reagents.iron = (player.reagents.iron || 0) + 1;
          this.entities._reagents = { ...player.reagents };
        }
        this.entities.stats.coins += 15;
        this._tmpVec.set(this.weaponRack.x, 1.9, this.weaponRack.z);
        this.effects.spawnPopup('SCORCHED STASH', this._tmpVec, '#ffb066');
        this.entities.banter?.trigger('special_armory_blast', player);
      }
      if (player) {
        this.entities.onReagentsChange?.(player.reagents, player.wardKits);
        this.entities.onPotionsChange?.(this.entities.getPotionsState());
      }
      return true;
    }
    if (this.room.type === 'apothecary_greenhouse' && target.ref && !target.ref.harvested && !target.ref.scorched) {
      const p = target.ref;
      p.harvested = true;
      this.plantersHarvested++;
      if (p.herbNode) p.herbNode.visible = false;
      if (p.glow) p.glow.material.opacity = 0;

      const player = this.entities.player;
      if (player) {
        player.reagents.moss = (player.reagents.moss || 0) + 1;
        player.reagents.sulfur = (player.reagents.sulfur || 0) + 1;
        this.entities._reagents = { ...player.reagents };
        this.entities.onReagentsChange?.(player.reagents, player.wardKits);
        this.entities.onPotionsChange?.(this.entities.getPotionsState());
      }
      this.audio?.playSpecial?.('greenhouse_harvest', { fallback: () => this.audio?.playReagentPickup?.() });
      this._tmpVec.set(p.x, 0.85, p.z);
      this.effects.spawnHealSparkles(this._tmpVec, 7);
      this._tmpVec.set(p.x, 1.5, p.z);
      this.effects.spawnPopup('HERBS HARVESTED!', this._tmpVec, '#66f5b0');
      this.entities.banter?.trigger('special_greenhouse_harvest', player);
      return true;
    }
    if (this.room.type === 'clockwork_chamber') {
      const player = this.entities.player;
      if (target.subKind === 'jam' && !this.clockworkJammed && player && player.wardKits > 0) {
        player.wardKits--;
        this.entities._wardKits = player.wardKits;
        this.entities.stats.trapsDisarmed = (this.entities.stats.trapsDisarmed || 0) + 1;
        this._jamClockwork();
        this.entities.onReagentsChange?.(player.reagents, player.wardKits);
        this.entities.onPotionsChange?.(this.entities.getPotionsState());
        return true;
      }
      if (target.subKind === 'relic' && !this.relicClaimed && this.pendulumArch && player) {
        this.relicClaimed = true;
        if (this.pendulumArch.relicNode) this.pendulumArch.relicNode.visible = false;
        if (this.pendulumArch.glow) this.pendulumArch.glow.material.opacity = 0.06;
        player.maxHp += 1;
        player.hp = player.maxHp;
        const pids = ['ember', 'cluster', 'breach', 'gas'];
        for (let i = 0; i < 2; i++) {
          const id = pids[(Math.abs(this.room.id || 0) + i * 2) % pids.length];
          player.potions[id].charges += 1;
          this.entities._potionCharges[id] = player.potions[id].charges;
        }
        this.audio?.playSpecial?.('clock_relic_claim', {
          fallback: () => {
            this.audio?.playHeal?.();
            this.audio?.playChestOpen?.();
          },
        });
        this._tmpVec.set(this.pendulumArch.x, 1.1, this.pendulumArch.z);
        this.effects.spawnHealSparkles(this._tmpVec, 10);
        this._tmpVec.set(this.pendulumArch.x, 2.05, this.pendulumArch.z);
        this.effects.spawnPopup('CLOCKWORK RELIC CLAIMED!', this._tmpVec, '#ffe066');
        this.entities.banter?.trigger('special_clockwork_relic', player);
        this.entities.onPlayerHit?.(player.hp);
        this.entities.onPotionsChange?.(this.entities.getPotionsState());
        return true;
      }
    }
    if (this.room.type === 'goblin_casino' && this.diceTable && this.casinoRollsUsed < this.maxCasinoRolls && this._dieRollTimer <= 0) {
      if (this.entities.stats.coins < 20) {
        this._tmpVec.set(this.diceTable.x, 1.75, this.diceTable.z);
        this.effects.spawnPopup('NEED 20 GOLD TO ROLL!', this._tmpVec, '#ffdf88');
        return false;
      }
      this.entities.stats.coins -= 20;
      const rollCycle = [6, 3, 2, 5, 4, 1];
      this.lastDieRoll = rollCycle[(Math.abs(this.room.id || 0) + this.casinoRollsUsed) % rollCycle.length];
      this.casinoRollsUsed++;
      this._dieRollTimer = 0.55;
      this.audio?.playSpecial?.('casino_dice_roll', {
        fallback: () => {
          this.audio?.playTrapClick?.();
          this.audio?.playCoin?.();
        },
      });
      return true;
    }
    if (this.room.type === 'shattered_orrery' && this.scrollPedestal) {
      const msg = this.orreryHarmonized
        ? 'Orrery harmonized!'
        : `Shatter 3 resonance crystals! (${this.crystalsBroken}/3)`;
      this.entities.onToast?.(msg);
      this._tmpVec.set(this.scrollPedestal.x, 1.85, this.scrollPedestal.z);
      this.effects.spawnPopup(msg, this._tmpVec, '#d6a6ff');
      return true;
    }
    if (this.room.type === 'sunken_floodgate' && this.sluiceGate) {
      return this._toggleFloodgate();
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

    this.audio?.playSpecial?.('kiln_temper', { fallback: () => this.audio?.playCraft?.() });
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
    if (this.room?.type === 'goblin_armory') {
      const r = radius + 0.72;
      for (const c of this.crates) {
        if (c.blown) continue;
        if (Math.hypot(c.x - x, c.z - z) <= r) {
          c.blown = true;
          c.collider.active = false;
          this.group.remove(c.mesh);
          this.cratesDetonated++;
          this.audio?.playSpecial?.('armory_crate_boom');
          this._tmpVec.set(c.x, 0.55, c.z);
          this.effects.spawnDebris('chest_plank', this._tmpVec, 5, 6.8);
          this.entities._spawnSingleLoot(c.x, c.z, 'iron', 1, 2.1);
          this.entities._spawnSingleLoot(c.x, c.z, 'sulfur', 1, 2.3);
          const cx = c.x;
          const cz = c.z;
          this.entities._schedule?.(() => {
            this.entities.detonateAt(cx, cz, 3.2, 58, 'ember', false, false);
          }, 75);
          if (this.cratesDetonated === 1) {
            this.entities.banter?.trigger('special_armory_blast', this.entities.player);
          }
        }
      }
    }
    if (this.room?.type === 'apothecary_greenhouse') {
      if (palette === 'ember') {
        for (const p of this.planters) {
          if (p.harvested || p.scorched) continue;
          if (Math.hypot(p.x - x, p.z - z) <= radius + 0.85) {
            p.scorched = true;
            this.plantersScorched++;
            if (p.herbNode) p.herbNode.visible = false;
            if (p.glow) p.glow.material.opacity = 0;
            p.mesh.scale.set(1.0, 0.86, 1.0);
            this.audio?.playSpecial?.('greenhouse_scorch');
            this._tmpVec.set(p.x, 1.45, p.z);
            this.effects.spawnPopup('SCORCHED HERBS!', this._tmpVec, '#ff8e52');
            if (this.plantersScorched === 1) {
              this.entities.banter?.trigger('special_greenhouse_scorch', this.entities.player);
            }
          }
        }
      }
      for (const b of this.bellJars) {
        if (b.broken) continue;
        if (Math.hypot(b.x - x, b.z - z) <= radius + 0.65) {
          b.broken = true;
          b.collider.active = false;
          this.bellJarsBroken++;
          this.group.remove(b.mesh);
          this.audio?.playSpecial?.('greenhouse_belljar_break', { fallback: () => this.audio?.playUrnBreak?.() });
          this._tmpVec.set(b.x, 0.55, b.z);
          this.effects.spawnDebris('urn_shard_a', this._tmpVec, 3, 5.2);
          this.entities._spawnSingleLoot(b.x, b.z, 'aether', 1, 1.8);
          this.entities._spawnSingleLoot(b.x, b.z, 'moss', 1, 2.0);
        }
      }
    }
    if (this.room?.type === 'clockwork_chamber' && !this.clockworkJammed && this.obelisk && palette === 'breach') {
      if (Math.hypot(this.obelisk.x - x, this.obelisk.z - z) <= radius + 2.4) {
        this._jamClockwork();
      }
    }
    if (this.room?.type === 'goblin_casino') {
      for (const s of this.stools) {
        if (s.broken) continue;
        if (Math.hypot(s.x - x, s.z - z) <= radius + 0.55) {
          s.broken = true;
          s.collider.active = false;
          this.stoolsBroken++;
          this.group.remove(s.mesh);
          this.audio?.playSpecial?.('casino_stool_smash');
          this._tmpVec.set(s.x, 0.4, s.z);
          this.effects.spawnDebris('chest_plank', this._tmpVec, 3, 5.2);
          this.entities._spawnSingleLoot(s.x, s.z, 'coin', 5 + (this.stoolsBroken % 2) * 5, 1.9);
        }
      }
    }
    if (this.room?.type === 'shattered_orrery' && !this.orreryHarmonized) {
      for (const c of this.resCrystals) {
        if (c.broken) continue;
        if (Math.hypot(c.x - x, c.z - z) <= radius + 0.65) {
          c.broken = true;
          c.collider.active = false;
          this.crystalsBroken++;
          this.group.remove(c.mesh);
          this.audio?.playSpecial?.('orrery_crystal_shatter', {
            rate: 0.90 + this.crystalsBroken * 0.12,
            fallback: () => this.audio?.playUrnBreak?.(),
          });
          this._tmpVec.set(c.x, 0.45, c.z);
          this.effects.spawnPentagramFlare(this._tmpVec, 5);
          if (this.crystalsBroken >= 3) {
            this.orreryHarmonized = true;
            this._orreryTelegraph = 0;
            if (this.orrery?.warnRing) this.orrery.warnRing.visible = false;
            const player = this.entities.player;
            if (player) {
              player.overcharged = true;
              player.reagents.aether = (player.reagents.aether || 0) + 2;
              this.entities._reagents = { ...player.reagents };
              this.entities.onReagentsChange?.(player.reagents, player.wardKits);
              this.entities.onPotionsChange?.(this.entities.getPotionsState());
            }
            const ox = this.orrery ? this.orrery.x : this.centerWorld.x;
            const oz = this.orrery ? this.orrery.z : this.centerWorld.z;
            this.audio?.playSpecial?.('orrery_harmonize', { fallback: () => this.audio?.playCraft?.() });
            this._tmpVec.set(ox, 1.2, oz);
            this.effects.spawnHealSparkles(this._tmpVec, 12);
            this._tmpVec.set(ox, 2.35, oz);
            this.effects.spawnPopup('ORRERY HARMONIZED!', this._tmpVec, '#d6a6ff');
            this.entities.banter?.trigger('special_orrery_harmonize', player);
          }
        }
      }
    }
    if (this.room?.type === 'sunken_floodgate') {
      if (palette === 'breach' && this.sluiceGate && Math.hypot(this.sluiceGate.x - x, this.sluiceGate.z - z) <= radius + 1.8) {
        this._toggleFloodgate();
      } else if (!this.flooded && palette === 'gas' && this.mossBasin && Math.hypot(this.mossBasin.x - x, this.mossBasin.z - z) <= radius + 4.0) {
        this._tmpVec.set(this.mossBasin.x, 1.85, this.mossBasin.z);
        this.effects.spawnPopup('DRAINED GAS SURGE!', this._tmpVec, '#ffae42');
        this.audio?.playSpecial?.('floodgate_gas_surge', { fallback: () => this.audio?.playGasIgnite?.() });
        this.effects.spawnFlameJetPuff(this._tmpVec, 6);
        const bx = this.mossBasin.x;
        const bz = this.mossBasin.z;
        this.entities._schedule?.(() => {
          this.entities.detonateAt(bx, bz, 2.8, 34, 'ember', false, false);
        }, 90);
      }
    }
  }

  onPotionLanded(x, z, potionId) {
    if (this.room?.type === 'master_kiln' && !this.kilnIgnited && this.kiln && potionId === 'gas') {
      if (Math.hypot(x - this.kiln.x, z - this.kiln.z) <= 2.6) {
        this._igniteKiln();
      }
    }
    if (this.room?.type === 'wishing_well' && this.well && this.wishesUsed < this.maxWishes) {
      if (Math.hypot(x - this.well.x, z - this.well.z) <= 1.65) {
        this.audio?.playSpecial?.('well_toss_splash');
        this._triggerWish('flask');
      }
    }
  }

  _triggerWish() {
    if (!this.well || this.wishesUsed >= this.maxWishes) return false;
    const order = ['heal', 'reagents', 'gold', 'curse'];
    const outcome = order[(this._wishOffset + this.wishesUsed) % order.length];
    this.wishesUsed++;
    this.lastOutcome = outcome;

    const wx = this.well.x;
    const wz = this.well.z;
    this._tmpVec.set(wx, 0.9, wz);
    this.effects.spawnHealSparkles(this._tmpVec, 10);

    const player = this.entities.player;
    if (outcome === 'heal' && player) {
      player.hp = player.maxHp;
      player.carriedHeal = true;
      this.entities._carriedHeal = true;
      this.audio?.playSpecial?.('well_bless', { fallback: () => this.audio?.playHeal?.() });
      this._tmpVec.set(wx, 2.4, wz);
      this.effects.spawnPopup('BLESSED: FULL HEAL!', this._tmpVec, '#75ffe8');
      this.entities.banter?.trigger('special_well_bless', player);
      this.entities.onPlayerHit?.(player.hp);
      this.entities.onHealChange?.(true);
    } else if (outcome === 'reagents' && player) {
      const keys = ['sulfur', 'moss', 'iron', 'aether'];
      let lowest = keys[0];
      let minVal = player.reagents[lowest] ?? 0;
      for (const k of keys) {
        const v = player.reagents[k] ?? 0;
        if (v < minVal) { minVal = v; lowest = k; }
      }
      player.reagents[lowest] = minVal + 2;
      this.entities._reagents = { ...player.reagents };
      this.audio?.playReagentPickup?.();
      this._tmpVec.set(wx, 2.4, wz);
      this.effects.spawnPopup('BLESSED: +2 REAGENTS!', this._tmpVec, '#75ffe8');
      this.entities.banter?.trigger('special_well_bless', player);
      this.entities.onReagentsChange?.(player.reagents, player.wardKits);
    } else if (outcome === 'gold') {
      this.audio?.playChestOpen?.();
      for (let i = 0; i < 6; i++) {
        this.entities._spawnSingleLoot(wx, wz, 'coin', 5, 2.5);
      }
      this._tmpVec.set(wx, 2.4, wz);
      this.effects.spawnPopup('JACKPOT: 30 GOLD!', this._tmpVec, '#ffe066');
      this.entities.banter?.trigger('special_well_bless', player);
    } else {
      // Cheeky Curse: 2 lively grunts + 20 gold burst!
      this.audio?.playSpecial?.('well_curse', { fallback: () => this.audio?.playGoblinSqueal?.() });
      for (let i = 0; i < 4; i++) {
        this.entities._spawnSingleLoot(wx, wz, 'coin', 5, 2.4);
      }
      for (let i = 0; i < 2; i++) {
        const ang = i * Math.PI + 0.6;
        this.entities.spawnBonusGoblin?.(wx + Math.cos(ang) * 1.9, wz + Math.sin(ang) * 1.9, 'goblin_grunt', 'chase');
      }
      this._tmpVec.set(wx, 2.4, wz);
      this.effects.spawnPopup('CHEEKY CURSE!', this._tmpVec, '#c88cff');
      this.entities.banter?.trigger('special_well_curse', player);
    }

    this.entities.onPotionsChange?.(this.entities.getPotionsState());
    return true;
  }

  _igniteKiln() {
    if (this.kilnIgnited || !this.kiln) return;
    this.kilnIgnited = true;

    const kx = this.kiln.x;
    const kz = this.kiln.z;
    this._tmpVec.set(kx, 0.8, kz);
    this.effects.spawnExplosion(this._tmpVec, 3.6, 'ember', this.entities.lighting?.flashLight);
    this.effects.spawnDebris('rubble_chunk_a', this._tmpVec, 4, 6.2);
    this.audio?.playSpecial?.('kiln_grate_blast', {
      fallback: () => {
        this.audio?.playGasIgnite?.();
        this.audio?.playExplosion?.(1.3);
      },
    });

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

  getAmbienceState(px, pz) {
    if (!this.room || !Number.isFinite(px) || !Number.isFinite(pz)) return null;
    const ambMap = {
      master_kiln: 'amb_master_kiln',
      wishing_well: 'amb_wishing_well',
      goblin_armory: 'amb_armory',
      apothecary_greenhouse: 'amb_greenhouse',
      clockwork_chamber: 'amb_clockwork',
      goblin_casino: 'amb_casino',
      shattered_orrery: 'amb_orrery',
      sunken_floodgate: 'amb_floodgate',
    };
    const id = ambMap[this.room.type];
    if (!id) return null;

    // Live state reactivity
    if (this.room.type === 'clockwork_chamber' && this.clockworkJammed) return { id, intensity: 0 };
    if (this.room.type === 'sunken_floodgate' && !this.flooded) return { id, intensity: 0 };

    const anchor = this.kiln || this.well || this.weaponRack || this.planters[0] || this.gearPlate || this.diceTable || this.orrery || this.mossBasin || this.centerWorld;
    const dist = Math.hypot(px - anchor.x, pz - anchor.z);
    const far = 11.5;
    const near = 3.5;
    if (dist >= far) return { id, intensity: 0 };
    let u = dist <= near ? 1 : 1 - (dist - near) / (far - near);
    let intensity = u * u * (3 - 2 * u);
    if (this.room.type === 'shattered_orrery' && this.orreryHarmonized) intensity *= 0.55;
    return { id, intensity };
  }

  getDebugState() {
    if (!this.room) return null;
    const anchor = this.kiln || this.well || this.weaponRack || this.planters[0] || this.gearPlate || this.diceTable || this.orrery || this.mossBasin || this.centerWorld;
    return {
      type: this.room.type,
      name: this.room.name,
      id: this.room.id,
      centerTx: this.room.centerTx,
      centerTz: this.room.centerTz,
      worldX: anchor.x,
      worldZ: anchor.z,
      tempered: this.tempered,
      temperChoice: this.temperChoice,
      kilnIgnited: this.kilnIgnited,
      wishesUsed: this.wishesUsed,
      maxWishes: this.maxWishes,
      lastOutcome: this.lastOutcome,
      cratesTotal: this.crates.length,
      cratesDetonated: this.cratesDetonated,
      armoryClaimed: this.armoryClaimed,
      plantersTotal: this.planters.length,
      plantersHarvested: this.plantersHarvested,
      plantersScorched: this.plantersScorched,
      bellJarsBroken: this.bellJarsBroken,
      clockworkJammed: this.clockworkJammed,
      relicClaimed: this.relicClaimed,
      casinoRollsUsed: this.casinoRollsUsed,
      maxCasinoRolls: this.maxCasinoRolls,
      lastDieRoll: this.lastDieRoll,
      stoolsBroken: this.stoolsBroken,
      crystalsTotal: this.resCrystals.length,
      crystalsBroken: this.crystalsBroken,
      orreryHarmonized: this.orreryHarmonized,
      flooded: this.flooded,
      floodgateToggles: this.floodgateToggles,
      drainLootClaimed: this.drainLootClaimed,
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
    this.well = null;
    this.lanterns = [];
    this.wishesUsed = 0;
    this.lastOutcome = null;
    this.weaponRack = null;
    this.crates = [];
    this.banners = [];
    this.cratesDetonated = 0;
    this.armoryClaimed = false;
    this.planters = [];
    this.bellJars = [];
    this.wateringCans = [];
    this.plantersHarvested = 0;
    this.plantersScorched = 0;
    this.bellJarsBroken = 0;
    this.gearPlate = null;
    this.obelisk = null;
    this.pendulumArch = null;
    this.clockworkJammed = false;
    this.relicClaimed = false;
    this._clockTimer = 2.4;
    this._clockTelegraph = 0;
    this.diceTable = null;
    this.goldPile = null;
    this.stools = [];
    this.casinoRollsUsed = 0;
    this.lastDieRoll = null;
    this.stoolsBroken = 0;
    this._dieRollTimer = 0;
    this.orrery = null;
    this.starTile = null;
    this.scrollPedestal = null;
    this.resCrystals = [];
    this.crystalsBroken = 0;
    this.orreryHarmonized = false;
    this._orreryTimer = 3.0;
    this._orreryTelegraph = 0;
    this.mossBasin = null;
    this.sluiceGate = null;
    this.pipeSpout = null;
    this.flooded = true;
    this.floodgateToggles = 0;
    this.drainLootClaimed = false;
    this._wheelSpin = 0;
  }
}
