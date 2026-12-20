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
const { EntityManager } = await import('../src/game/entities.js');

function makeControls() {
  const { win } = installDomMocks();
  const dom = createEventTarget();
  const controls = new TwinStickControls(dom);
  return { controls, dom, win };
}

function makeTestCamera() {
  const camera = new THREE.PerspectiveCamera(42, 800 / 600, 0.2, 120);
  camera.position.set(10, 12, 10);
  camera.lookAt(0, 0.55, 0);
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  return camera;
}

function worldToNDC(x, y, z, camera) {
  const v = new THREE.Vector3(x, y, z).project(camera);
  return { x: v.x, y: v.y };
}

function makeTestEnv() {
  const scene = new THREE.Scene();
  const camera = makeTestCamera();
  const prompts = [];
  const openedStations = [];
  const disarmedCalls = [];

  const assets = {
    clone: () => new THREE.Group(),
    getAnimations: () => [],
  };
  const effects = {
    createContactShadow: () => new THREE.Group(),
    createGlowPool: () => new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial()),
    spawnExplosion: () => {},
    spawnDebris: () => {},
    spawnPopup: () => {},
    spawnGasCloudPuff: () => {},
    spawnBounceSpark: () => {},
    shakeTrauma: 0,
  };
  const audio = {
    playThrow: () => {},
    playChestOpen: () => {},
    playChestClasp: () => {},
    playCoin: () => {},
    playPotionBounce: () => {},
    playTrapDisarm: () => {},
    playPotionCooldownDenied: () => {},
    playChargeBypass: () => {},
  };
  const dungeon = {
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
    testProjectileWallHit: () => ({ hit: false }),
    resolveCircleCollision: (x, z) => ({ x, z }),
  };

  const em = new EntityManager(scene, assets, dungeon, effects, audio, { flashLight: null });
  em.onInteractPrompt = (p) => prompts.push(p);
  em.onOpenAlchemyStation = (st) => openedStations.push(st);
  em.traps.disarmInRadius = (x, z, radius) => {
    let count = 0;
    for (const t of em.traps.traps) {
      if (t.disarmed) continue;
      if (Math.hypot(t.x - x, t.z - z) <= radius) {
        t.disarmed = true;
        t.state = 'disarmed';
        count++;
      }
    }
    disarmedCalls.push({ x, z, radius, count });
    return count;
  };

  em.player = {
    mesh: new THREE.Group(),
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
    wardKits: 2,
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

  const { controls, dom, win } = makeControls();
  const hoverWorld = (x, y, z) => {
    const ndc = worldToNDC(x, y, z, camera);
    controls.mouseNDC.x = ndc.x;
    controls.mouseNDC.y = ndc.y;
    controls.mouseNDC.active = true;
    return {
      clientX: (ndc.x * 0.5 + 0.5) * 800,
      clientY: (-ndc.y * 0.5 + 0.5) * 600,
    };
  };

  const step = (dt = 1 / 60, time = 0.2) => {
    em.update(dt, time, controls, camera);
  };

  return { em, controls, dom, win, camera, prompts, openedStations, disarmedCalls, hoverWorld, step };
}

test('TwinStickControls consumeLeftClick fires once and suppressMouseFireUntilRelease resets on mouseup', () => {
  const { controls, dom, win } = makeControls();

  dom.dispatchEvent('mousedown', { button: 0, clientX: 100, clientY: 100 });
  assert.equal(controls.consumeLeftClick(), true);
  assert.equal(controls.consumeLeftClick(), false);
  assert.equal(controls.wantsMouseFire(), true);

  controls.suppressMouseFireUntilRelease();
  assert.equal(controls.wantsMouseFire(), false);
  assert.equal(controls.consumeLeftClick(), false);

  win.dispatchEvent('mouseup', { button: 0, clientX: 100, clientY: 100 });
  assert.equal(controls.wantsMouseFire(), false);

  // Next press fires normally again
  dom.dispatchEvent('mousedown', { button: 0, clientX: 100, clientY: 100 });
  assert.equal(controls.consumeLeftClick(), true);
  assert.equal(controls.wantsMouseFire(), true);
});

test('hovering and clicking nearby unopened chest shows 3D hand, hides arc, opens chest cleanly, and suppresses held throw', () => {
  const { em, dom, win, hoverWorld, step, prompts } = makeTestEnv();
  const chest = {
    mesh: new THREE.Group(), lid: null, padlock: null, innerGlow: null,
    x: 1.0, z: 0, type: 'chest_wood', hp: 24, radius: 0.54,
    opened: false, wobble: 0, lidAnim: 0, lidDuration: 0.3, lidAnimating: false, lidTarget: -1.95,
  };
  em.chests.push(chest);

  const pt = hoverWorld(1.0, 0.45, 0);
  step();

  assert.equal(em.interactHandGroup.visible, true);
  assert.equal(em.reticleGroup.visible, false);
  assert.ok(em.arcDots.every((d) => !d.visible));
  assert.ok(prompts.at(-1)?.text.includes('Click'));

  // Left-click to open chest
  dom.dispatchEvent('mousedown', { button: 0, clientX: pt.clientX, clientY: pt.clientY });
  step(1 / 60, 0.25);

  assert.equal(chest.opened, true);
  assert.equal(em.stats.chestsClean, 1);
  assert.equal(em.projectiles.length, 0);
  assert.equal(em.interactHandGroup.visible, false);
  assert.equal(em.reticleGroup.visible, true);
  assert.ok(em.arcDots.every((d) => d.visible));

  // Holding LMB on subsequent frames must NOT throw a potion
  step(1 / 60, 0.35);
  step(1 / 60, 0.55);
  assert.equal(em.projectiles.length, 0);

  win.dispatchEvent('mouseup', { button: 0, clientX: pt.clientX, clientY: pt.clientY });
});

test('hovering and clicking nearby alchemy table shows 3D hand, hides arc, and opens station without throwing', () => {
  const { em, dom, win, hoverWorld, step, openedStations } = makeTestEnv();
  const table = { mesh: new THREE.Group(), x: 1.2, z: 0.2, radius: 0.72, glow: null, freeRefreshUsed: false };
  em.tables.push(table);

  const pt = hoverWorld(1.2, 0.50, 0.2);
  step();

  assert.equal(em.interactHandGroup.visible, true);
  assert.equal(em.reticleGroup.visible, false);
  assert.ok(em.arcDots.every((d) => !d.visible));

  dom.dispatchEvent('mousedown', { button: 0, clientX: pt.clientX, clientY: pt.clientY });
  step(1 / 60, 0.25);

  assert.equal(openedStations.length, 1);
  assert.equal(openedStations[0], table);
  assert.equal(em.projectiles.length, 0);

  // Holding LMB must not throw
  step(1 / 60, 0.5);
  assert.equal(em.projectiles.length, 0);
  win.dispatchEvent('mouseup', { button: 0, clientX: pt.clientX, clientY: pt.clientY });
});

test('hovering and clicking nearby armed trap with ward kits shows 3D hand and disarms without throwing', () => {
  const { em, dom, win, hoverWorld, step } = makeTestEnv();
  const trap = { type: 'spikes', x: 1.0, z: 0, radius: 0.94, disarmed: false, state: 'armed' };
  em.traps.traps.push(trap);
  em.player.wardKits = 1;

  const pt = hoverWorld(1.0, 0.15, 0);
  step();

  assert.equal(em.interactHandGroup.visible, true);
  assert.equal(em.reticleGroup.visible, false);
  assert.ok(em.arcDots.every((d) => !d.visible));

  dom.dispatchEvent('mousedown', { button: 0, clientX: pt.clientX, clientY: pt.clientY });
  step(1 / 60, 0.25);

  assert.equal(trap.disarmed, true);
  assert.equal(em.player.wardKits, 0);
  assert.equal(em.projectiles.length, 0);
  assert.equal(em.interactHandGroup.visible, false);

  // Holding LMB on subsequent frames must NOT throw
  step(1 / 60, 0.55);
  assert.equal(em.projectiles.length, 0);
  win.dispatchEvent('mouseup', { button: 0, clientX: pt.clientX, clientY: pt.clientY });
});

test('negative cases keep throwing arc visible and throw potion on LMB click', () => {
  const cases = [
    {
      name: 'armed trap with 0 wardKits',
      setup(em) {
        em.player.wardKits = 0;
        em.traps.traps.push({ type: 'spikes', x: 1.0, z: 0, radius: 0.94, disarmed: false, state: 'armed' });
      },
      target: [1.0, 0.15, 0],
    },
    {
      name: 'already-opened chest',
      setup(em) {
        em.chests.push({
          mesh: new THREE.Group(), lid: null, padlock: null, innerGlow: null,
          x: 1.0, z: 0, type: 'chest_wood', hp: 24, radius: 0.54,
          opened: true, wobble: 0, lidAnim: 1, lidDuration: 0.3, lidAnimating: false, lidTarget: -1.95,
        });
      },
      target: [1.0, 0.45, 0],
    },
    {
      name: 'disarmed trap',
      setup(em) {
        em.player.wardKits = 2;
        em.traps.traps.push({ type: 'spikes', x: 1.0, z: 0, radius: 0.94, disarmed: true, state: 'disarmed' });
      },
      target: [1.0, 0.15, 0],
    },
    {
      name: 'out-of-range chest',
      setup(em) {
        em.chests.push({
          mesh: new THREE.Group(), lid: null, padlock: null, innerGlow: null,
          x: 3.5, z: 0, type: 'chest_wood', hp: 24, radius: 0.54,
          opened: false, wobble: 0, lidAnim: 0, lidDuration: 0.3, lidAnimating: false, lidTarget: -1.95,
        });
      },
      target: [3.5, 0.45, 0],
    },
    {
      name: 'hovering away from nearby chest',
      setup(em) {
        em.chests.push({
          mesh: new THREE.Group(), lid: null, padlock: null, innerGlow: null,
          x: 1.0, z: 0, type: 'chest_wood', hp: 24, radius: 0.54,
          opened: false, wobble: 0, lidAnim: 0, lidDuration: 0.3, lidAnimating: false, lidTarget: -1.95,
        });
      },
      target: [-4.0, 0.0, -3.0],
    },
  ];

  for (const tc of cases) {
    const { em, dom, win, hoverWorld, step } = makeTestEnv();
    tc.setup(em);
    const pt = hoverWorld(...tc.target);
    step();

    assert.equal(em.interactHandGroup.visible, false, `${tc.name}: hand should be hidden`);
    assert.equal(em.reticleGroup.visible, true, `${tc.name}: reticle should be visible`);
    assert.ok(em.arcDots.every((d) => d.visible), `${tc.name}: arcDots should be visible`);

    dom.dispatchEvent('mousedown', { button: 0, clientX: pt.clientX, clientY: pt.clientY });
    step(1 / 60, 0.25);
    assert.equal(em.projectiles.length, 1, `${tc.name}: should throw potion`);
    win.dispatchEvent('mouseup', { button: 0, clientX: pt.clientX, clientY: pt.clientY });
  }
});

test('3D hand mesh has valid geometry positioned above hovered object and hides in clean mode', () => {
  const { em, hoverWorld, step } = makeTestEnv();
  const chest = {
    mesh: new THREE.Group(), lid: null, padlock: null, innerGlow: null,
    x: 1.0, z: 0.5, type: 'chest_wood', hp: 24, radius: 0.54,
    opened: false, wobble: 0, lidAnim: 0, lidDuration: 0.3, lidAnimating: false, lidTarget: -1.95,
  };
  em.chests.push(chest);

  let meshCount = 0;
  em.interactHandGroup.traverse((o) => { if (o.isMesh && o.geometry) meshCount++; });
  assert.ok(meshCount >= 8, `Expected sculpted hand meshes, got ${meshCount}`);

  hoverWorld(1.0, 0.45, 0.5);
  step(1 / 60, 0.2);
  assert.equal(em.interactHandGroup.visible, true);
  assert.equal(em.interactHandGroup.position.x, 1.0);
  assert.equal(em.interactHandGroup.position.z, 0.5);
  assert.ok(em.interactHandGroup.userData.handPivot.position.y > 1.0);

  em.setCleanMode(true);
  assert.equal(em.interactHandGroup.visible, false);
});
