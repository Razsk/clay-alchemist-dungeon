import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

function createEventTarget() {
  const listeners = new Map();
  return {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatchEvent(type, event = {}) {
      const ev = {
        preventDefault() { ev.defaultPrevented = true; },
        defaultPrevented: false,
        ...event,
      };
      for (const fn of (listeners.get(type) || [])) {
        fn(ev);
      }
      return ev;
    },
    getBoundingClientRect() {
      return { left: 0, top: 0, width: 800, height: 600 };
    },
  };
}

// Lightweight browser global mocks for pure-Node execution
function installDomMocks() {
  const win = createEventTarget();
  win.innerWidth = 800;
  win.innerHeight = 600;
  const doc = createEventTarget();
  doc.hidden = false;
  doc.createElement = () => ({
    className: '',
    style: {},
    innerHTML: '',
    textContent: '',
    appendChild() {},
    remove() {},
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
  });
  globalThis.window = win;
  globalThis.document = doc;
  if (!globalThis.navigator) {
    globalThis.navigator = { getGamepads: () => [] };
  } else if (typeof globalThis.navigator.getGamepads !== 'function') {
    Object.defineProperty(globalThis.navigator, 'getGamepads', {
      value: () => [],
      configurable: true,
    });
  }
  return { win, doc };
}

installDomMocks();

const { TwinStickControls } = await import('../src/game/controls.js');
const { EntityManager, POTION_SPECS, pointToSegmentDistSq } = await import('../src/game/entities.js');
const { initGoblinAIState } = await import('../src/game/goblinAI.js');

function makeControls() {
  const win = createEventTarget();
  const doc = createEventTarget();
  doc.hidden = false;
  globalThis.window = win;
  globalThis.document = doc;
  const dom = createEventTarget();
  const controls = new TwinStickControls(dom);
  return { controls, dom, win, doc };
}

function makeDummyMesh() {
  const m = new THREE.Group();
  return m;
}

function makeTestDungeon({ wallMinX = -6, wallMaxX = 6, wallMinZ = -6, wallMaxZ = 6 } = {}) {
  return {
    layout: {
      W: 20,
      H: 20,
      tiles: Array.from({ length: 20 }, () => Array(20).fill(1)),
      rooms: [],
      toWorld: (tx, tz) => ({ x: (tx - 10 + 0.5) * 2, z: (tz - 10 + 0.5) * 2 }),
    },
    crackedWalls: [],
    keystones: [],
    torches: [],
    exitPos: null,
    testProjectileWallHit(prevX, prevZ, nextX, nextZ, radius = 0.16) {
      const minX = wallMinX + radius;
      const maxX = wallMaxX - radius;
      const minZ = wallMinZ + radius;
      const maxZ = wallMaxZ - radius;
      if (nextX <= minX && nextX < prevX) {
        return { hit: true, x: minX, z: nextZ, nx: 1, nz: 0, kind: 'wall', ref: null };
      }
      if (nextX >= maxX && nextX > prevX) {
        return { hit: true, x: maxX, z: nextZ, nx: -1, nz: 0, kind: 'wall', ref: null };
      }
      if (nextZ <= minZ && nextZ < prevZ) {
        return { hit: true, x: nextX, z: minZ, nx: 0, nz: 1, kind: 'wall', ref: null };
      }
      if (nextZ >= maxZ && nextZ > prevZ) {
        return { hit: true, x: nextX, z: maxZ, nx: 0, nz: -1, kind: 'wall', ref: null };
      }
      return { hit: false };
    },
    resolveCircleCollision(x, z, r) {
      return {
        x: Math.max(wallMinX + r, Math.min(wallMaxX - r, x)),
        z: Math.max(wallMinZ + r, Math.min(wallMaxZ - r, z)),
      };
    },
  };
}

function makeTestEntities(dungeonOpts = {}) {
  const scene = new THREE.Scene();
  const bounceEvents = [];
  const sparkEvents = [];
  const explosionEvents = [];
  const assets = {
    clone: () => makeDummyMesh(),
    getAnimations: () => [],
  };
  const effects = {
    createContactShadow: () => makeDummyMesh(),
    createGlowPool: () => new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial()),
    spawnExplosion: (pos, radius, palette) => {
      explosionEvents.push({ x: pos.x, y: pos.y, z: pos.z, radius, palette });
    },
    spawnDebris: () => {},
    spawnPopup: () => {},
    spawnGasCloudPuff: () => {},
    spawnBounceSpark: (pos, palette) => {
      sparkEvents.push({ x: pos.x, y: pos.y, z: pos.z, palette });
    },
    shakeTrauma: 0,
  };
  const audio = {
    playThrow: () => {},
    playPotionBounce: (isFloor = false) => {
      bounceEvents.push({ isFloor });
    },
    playEmberBlast: () => {},
    playClusterPop: () => {},
    playBreachBoom: () => {},
    playGasHiss: () => {},
    playGoblinSqueal: () => {},
    playUrnBreak: () => {},
    playChestOpen: () => {},
    playCoin: () => {},
    playPotionCooldownDenied: () => {},
    playChargeBypass: () => {},
  };
  const lighting = { flashLight: null };
  const dungeon = makeTestDungeon(dungeonOpts);
  const em = new EntityManager(scene, assets, dungeon, effects, audio, lighting);
  em.cleanMode = true;
  em.player = {
    mesh: makeDummyMesh(),
    rig: {},
    animator: null,
    rootRing: null,
    speakerId: 0,
    x: 0,
    z: 0,
    facing: Math.PI * 0.5,
    radius: 0.42,
    height: 1.35,
    hp: 6,
    maxHp: 6,
    carriedHeal: false,
    wardKits: 0,
    overcharged: false,
    reagents: { sulfur: 0, moss: 0, iron: 0, aether: 0 },
    potions: {
      ember: { cooldown: 0, charges: 0 },
      cluster: { cooldown: 0, charges: 0 },
      breach: { cooldown: 0, charges: 0 },
      gas: { cooldown: 0, charges: 0 },
    },
    speed: 6.4,
    invuln: 0,
    rootedTimer: 0,
    dashTimer: 0,
    dashCooldown: 0,
    dashDirX: 0,
    dashDirZ: 0,
    throwCooldown: 0,
    throwAnim: 0,
    walkPhase: 0,
    moving: false,
    vx: 0,
    vz: 0,
  };
  em.group.add(em.player.mesh);

  const mockControls = {
    selectedPotion: 'ember',
    uiBlocked: false,
    mouseNDC: { x: 0, y: 0, active: false },
    getMoveVector: () => ({ x: 0, z: 0 }),
    getStickAim: () => null,
    consumeDash: () => false,
    consumeInteract: () => false,
    consumeBounceFire: () => false,
    wantsMouseFire: () => false,
  };
  const camera = new THREE.PerspectiveCamera(42, 800 / 600, 0.2, 120);

  const step = (dt = 1 / 60, count = 1, timeStart = 0) => {
    for (let i = 0; i < count; i++) {
      em.update(dt, timeStart + i * dt, mockControls, camera);
    }
  };

  return { em, dungeon, bounceEvents, sparkEvents, explosionEvents, step, mockControls, camera };
}

// ---------- 1. TwinStickControls Tests ----------

test('clean middle click triggers bounce fire once without dragging or cycling potion', () => {
  const { controls, dom, win } = makeControls();
  const startPotion = controls.selectedPotion;

  const downEv = dom.dispatchEvent('mousedown', { button: 1, clientX: 200, clientY: 200 });
  assert.equal(downEv.defaultPrevented, true);
  assert.equal(controls.draggingCam, false);

  // Small jitter within 6px threshold should not become a drag
  dom.dispatchEvent('mousemove', { clientX: 203, clientY: 204 });
  assert.equal(controls.draggingCam, false);

  win.dispatchEvent('mouseup', { button: 1, clientX: 203, clientY: 204 });
  const auxEv = dom.dispatchEvent('auxclick', { button: 1 });
  assert.equal(auxEv.defaultPrevented, true);

  assert.equal(controls.selectedPotion, startPotion);
  assert.equal(controls.consumeBounceFire(), true);
  assert.equal(controls.consumeBounceFire(), false);
});

test('middle click with wheel scroll does not trigger bounce fire and cycles potion', () => {
  const { controls, dom, win } = makeControls();
  assert.equal(controls.selectedPotion, 'ember');

  dom.dispatchEvent('mousedown', { button: 1, clientX: 200, clientY: 200 });
  dom.dispatchEvent('wheel', { deltaY: 120, deltaX: 0 });
  win.dispatchEvent('mouseup', { button: 1, clientX: 200, clientY: 200 });

  assert.equal(controls.selectedPotion, 'cluster');
  assert.equal(controls.consumeBounceFire(), false);
});

test('middle drag > 6px orbits camera and does not trigger bounce fire', () => {
  const { controls, dom, win } = makeControls();
  const yawBefore = controls.targetYaw;

  dom.dispatchEvent('mousedown', { button: 1, clientX: 200, clientY: 200 });
  dom.dispatchEvent('mousemove', { clientX: 220, clientY: 200 });
  assert.equal(controls.draggingCam, true);

  dom.dispatchEvent('mousemove', { clientX: 260, clientY: 200 });
  assert.notEqual(controls.targetYaw, yawBefore);

  win.dispatchEvent('mouseup', { button: 1, clientX: 260, clientY: 200 });
  assert.equal(controls.draggingCam, false);
  assert.equal(controls.consumeBounceFire(), false);
});

test('middle click when uiBlocked does not trigger bounce fire', () => {
  const { controls, dom, win } = makeControls();
  controls.setUiBlocked(true);

  dom.dispatchEvent('mousedown', { button: 1, clientX: 200, clientY: 200 });
  win.dispatchEvent('mouseup', { button: 1, clientX: 200, clientY: 200 });

  assert.equal(controls.consumeBounceFire(), false);
});

test('right-click drag orbits camera independently and does not disrupt middle click', () => {
  const { controls, dom, win } = makeControls();
  const yawBefore = controls.targetYaw;

  dom.dispatchEvent('mousedown', { button: 2, clientX: 100, clientY: 100 });
  assert.equal(controls.draggingCam, true);
  dom.dispatchEvent('mousemove', { clientX: 150, clientY: 100 });
  assert.notEqual(controls.targetYaw, yawBefore);

  // Release right button while middle is pressed -> should still allow clean middle click
  dom.dispatchEvent('mousedown', { button: 1, clientX: 150, clientY: 100 });
  win.dispatchEvent('mouseup', { button: 2, clientX: 150, clientY: 100 });
  assert.equal(controls.draggingCam, false);
  win.dispatchEvent('mouseup', { button: 1, clientX: 150, clientY: 100 });

  assert.equal(controls.consumeBounceFire(), true);
});

// ---------- 2. Pure Helper Test ----------

test('pointToSegmentDistSq computes accurate closest point and parameter', () => {
  const res = pointToSegmentDistSq(5, 3, 0, 0, 10, 0);
  assert.equal(res.t, 0.5);
  assert.equal(res.cx, 5);
  assert.equal(res.cz, 0);
  assert.equal(res.distSq, 9);
});

// ---------- 3. EntityManager Bouncing Mode Physics Tests ----------

test('bouncing potion hops on floor without detonating', () => {
  const { em, bounceEvents, explosionEvents, step } = makeTestEntities({
    wallMinX: -20, wallMaxX: 20, wallMinZ: -20, wallMaxZ: 20,
  });
  const pr = em.throwPotion(10, 0, 'ember', false, true);
  assert.equal(pr.bouncing, true);

  let minY = Infinity;
  for (let i = 0; i < 120; i++) {
    step(1 / 60, 1, i / 60);
    if (pr.y < minY) minY = pr.y;
  }

  assert.equal(em.projectiles.length, 1);
  assert.equal(explosionEvents.length, 0);
  assert.ok(minY >= 0.18 - 1e-6, `Expected y >= 0.18, got ${minY}`);
  assert.ok(bounceEvents.some((e) => e.isFloor), 'Expected at least one floor bounce audio event');
});

test('bouncing potion ricochets off walls more than 5 times without detonating and preserves horizontal speed', () => {
  const { em, bounceEvents, sparkEvents, explosionEvents, step } = makeTestEntities({
    wallMinX: -2.5, wallMaxX: 2.5, wallMinZ: -5, wallMaxZ: 5,
  });
  // Place player safely out of line of bounce (different z)
  em.player.x = 0;
  em.player.z = 3.5;

  const pr = em.spawnProjectile(0, 0, 0.95, 2, 0, 'ember', false, null, null, false, true);
  const expectedSpeed = pr.bounceSpeed;
  assert.ok(expectedSpeed > 0);

  step(1 / 60, 240);

  assert.equal(em.projectiles.length, 1);
  assert.equal(explosionEvents.length, 0);
  assert.ok(pr.bounces > 5, `Expected > 5 wall bounces, got ${pr.bounces}`);
  assert.ok(bounceEvents.filter((e) => !e.isFloor).length > 5);
  assert.ok(sparkEvents.length > 5);
  const curSpeed = Math.hypot(pr.vx, pr.vz);
  assert.ok(Math.abs(curSpeed - expectedSpeed) < 1e-4, `Expected speed ${expectedSpeed}, got ${curSpeed}`);
});

test('bouncing potion does not explode on protagonist immediately upon throw', () => {
  const { em, explosionEvents, step } = makeTestEntities();
  em.player.x = 0;
  em.player.z = 0;
  const pr = em.throwPotion(4, 0, 'ember', false, true);
  assert.equal(pr.canHitPlayer, false);

  step(1 / 60, 4);

  assert.equal(em.projectiles.length, 1);
  assert.equal(explosionEvents.length, 0);
  assert.equal(em.player.hp, 6);
});

test('bouncing potion detonates on protagonist when rebounding off a wall and deals friendly-fire damage', () => {
  const { em, explosionEvents, step } = makeTestEntities({
    wallMinX: -5, wallMaxX: 3.0, wallMinZ: -5, wallMaxZ: 5,
  });
  em.player.x = 0;
  em.player.z = 0;
  em.player.invuln = 0;
  em.player.dashTimer = 0;

  em.throwPotion(3, 0, 'ember', false, true);
  step(1 / 60, 90);

  assert.equal(em.projectiles.length, 0);
  assert.equal(explosionEvents.length, 1);
  assert.equal(em.player.hp, 5);
});

test('bouncing potion detonates on goblin, thief, boss, unbroken urn, and chest', () => {
  // Goblin
  {
    const { em, explosionEvents, step } = makeTestEntities();
    const gob = {
      mesh: makeDummyMesh(), rig: {}, x: 3.5, z: 0, hp: 40, maxHp: 40,
      radius: 0.36, height: 1.15, speed: 3, facing: 0, phase: 0,
      attackCooldown: 1, hurtTimer: 0, rootedTimer: 0, vx: 0, vz: 0,
      dead: false, aiState: 'patrol', patrol: [{ x: 3.5, z: 0 }], patrolIdx: 0,
      waitTimer: 99, loseSightTimer: 0, alertTimer: 0, hopTimer: 0,
      panicCooldown: 0, patrolBanterTimer: 99, type: 'goblin_grunt',
    };
    initGoblinAIState(gob);
    em.goblins.push(gob);
    em.throwPotion(3.5, 0, 'ember', false, true);
    step(1 / 60, 40);
    assert.equal(explosionEvents.length, 1);
    assert.equal(em.projectiles.length, 0);
  }

  // Thief
  {
    const { em, explosionEvents, step } = makeTestEntities();
    em.thief = {
      mesh: makeDummyMesh(), rig: {}, x: 3.5, z: 0, hp: 48, maxHp: 48,
      radius: 0.36, height: 1.05, speed: 4, facing: 0, phase: 0,
      hurtTimer: 0, rootedTimer: 0, vx: 0, vz: 0, dead: false, isThief: true,
      active: false, aiState: 'patrol', stolenLoot: [], patrol: [{ x: 3.5, z: 0 }],
      patrolIdx: 0, waitTimer: 99, fleeCooldown: 99, stealBanterCooldown: 99,
      type: 'goblin_thief',
    };
    initGoblinAIState(em.thief);
    em.throwPotion(3.5, 0, 'ember', false, true);
    step(1 / 60, 40);
    assert.equal(explosionEvents.length, 1);
    assert.equal(em.projectiles.length, 0);
  }

  // Boss
  {
    const { em, explosionEvents, step } = makeTestEntities();
    em.boss = {
      mesh: makeDummyMesh(), rig: {}, x: 4.0, z: 0, hp: 300, maxHp: 300,
      radius: 0.85, height: 2.05, speed: 2.3, facing: 0, phase: 0,
      hurtTimer: 0, rootedTimer: 0, vx: 0, vz: 0, dead: false, isBoss: true,
      spotted: false, aiState: 'patrol', patrol: [{ x: 4.0, z: 0 }],
      patrolIdx: 0, slamTimer: 99, slamWindup: 0, type: 'boss_kiln_golem',
    };
    initGoblinAIState(em.boss);
    em.throwPotion(4.0, 0, 'ember', false, true);
    step(1 / 60, 40);
    assert.equal(explosionEvents.length, 1);
    assert.equal(em.projectiles.length, 0);
  }

  // Unbroken urn
  {
    const { em, explosionEvents, step } = makeTestEntities();
    em.urns.push({ mesh: makeDummyMesh(), x: 3.0, z: 0, type: 'urn_tall', hp: 20, radius: 0.36, broken: false });
    em.throwPotion(3.0, 0, 'ember', false, true);
    step(1 / 60, 40);
    assert.equal(explosionEvents.length, 1);
    assert.equal(em.urns[0].broken, true);
  }

  // Chest
  {
    const { em, explosionEvents, step } = makeTestEntities();
    em.chests.push({
      mesh: makeDummyMesh(), lid: null, padlock: null, innerGlow: null,
      x: 3.0, z: 0, type: 'chest_wood', hp: 24, radius: 0.54,
      opened: false, wobble: 0, lidAnim: 0, lidDuration: 0.3, lidAnimating: false, lidTarget: -1.95,
    });
    em.throwPotion(3.0, 0, 'ember', false, true);
    step(1 / 60, 40);
    assert.equal(explosionEvents.length, 1);
    assert.equal(em.chests[0].opened, true);
  }
});

test('bouncing potion ignores low cover blockers, dead goblins, and already-broken urns', () => {
  const { em, explosionEvents, step } = makeTestEntities({
    wallMinX: -12, wallMaxX: 12, wallMinZ: -12, wallMaxZ: 12,
  });
  em.blockers.push({ mesh: makeDummyMesh(), type: 'sarcophagus', x: 2.5, z: 0, radius: 0.72 });
  em.goblins.push({
    mesh: makeDummyMesh(), rig: {}, x: 3.5, z: 0, hp: 0, maxHp: 40,
    radius: 0.36, dead: true, type: 'goblin_grunt',
  });
  em.urns.push({ mesh: makeDummyMesh(), x: 4.5, z: 0, type: 'urn_tall', hp: 0, radius: 0.36, broken: true });

  em.throwPotion(6, 0, 'ember', false, true);
  step(1 / 60, 35);

  assert.equal(explosionEvents.length, 0);
  assert.equal(em.projectiles.length, 1);
});

test('normal non-bouncing potion still detonates on floor and respects 3-wall-bounce limit', () => {
  // Floor detonation
  {
    const { em, explosionEvents, step } = makeTestEntities({
      wallMinX: -20, wallMaxX: 20, wallMinZ: -20, wallMaxZ: 20,
    });
    const pr = em.throwPotion(4, 0, 'ember', false, false);
    assert.equal(pr.bouncing, false);
    step(1 / 60, 90);
    assert.equal(em.projectiles.length, 0);
    assert.equal(explosionEvents.length, 1);
  }

  // 3-wall-bounce cap
  {
    const { em, explosionEvents, step } = makeTestEntities({
      wallMinX: -1.0, wallMaxX: 1.0, wallMinZ: -5, wallMaxZ: 5,
    });
    // High upward velocity so it hits walls before hitting floor
    const pr = em.spawnProjectile(0, 0, 1.0, 9, 0, 'ember', false, 2.0, 8.0, false, false);
    pr.vx = 25;
    pr.vz = 0;
    pr.vy = 20;
    step(1 / 60, 60);
    assert.equal(em.projectiles.length, 0);
    assert.equal(explosionEvents.length, 1);
    assert.equal(pr.bounces, 3);
  }
});
