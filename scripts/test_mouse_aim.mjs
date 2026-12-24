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

let mockPads = [];

function installMocks() {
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
  Object.defineProperty(globalThis.navigator, 'getGamepads', {
    value: () => mockPads,
    configurable: true,
  });
  return { win, doc };
}

installMocks();

const { TwinStickControls } = await import('../src/game/controls.js');
const { EntityManager, POTION_SPECS } = await import('../src/game/entities.js');

function makePad({
  index = 0,
  id = 'Xbox Wireless Controller (STANDARD GAMEPAD)',
  mapping = 'standard',
  axes = [0, 0, 0, 0],
  pressedButtons = {},
} = {}) {
  const buttons = Array.from({ length: 18 }, (_, i) => {
    const val = pressedButtons[i];
    if (typeof val === 'number') {
      return { pressed: val > 0.5, value: val };
    }
    const down = Boolean(val);
    return { pressed: down, value: down ? 1 : 0 };
  });
  return {
    index,
    id,
    connected: true,
    mapping,
    axes: [...axes],
    buttons,
  };
}

function makeControls() {
  mockPads = [];
  const { win, doc } = installMocks();
  const dom = createEventTarget();
  const controls = new TwinStickControls(dom);
  return { controls, dom, win, doc };
}

function makeTestCamera() {
  const camera = new THREE.PerspectiveCamera(42, 800 / 600, 0.2, 120);
  camera.position.set(10, 12, 10);
  camera.lookAt(0, 0.55, 0);
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  return camera;
}

function projectGroundToNDC(camera, x, z) {
  const v = new THREE.Vector3(x, 0, z).project(camera);
  return { x: v.x, y: v.y };
}

function makeEntityManager({ wallHit = () => ({ hit: false }) } = {}) {
  const scene = new THREE.Scene();
  const explosions = [];
  const assets = { clone: () => new THREE.Group(), getAnimations: () => [] };
  const effects = {
    createContactShadow: () => new THREE.Group(),
    createGlowPool: () => new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial()),
    spawnExplosion: (pos) => { explosions.push({ x: pos.x, y: pos.y, z: pos.z }); },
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
    playDash: () => {},
    playExplosion: () => {},
    playEmberBlast: () => {},
    playClusterPop: () => {},
    playBreachBoom: () => {},
    playGasHiss: () => {},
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
    testProjectileWallHit: wallHit,
    resolveCircleCollision: (x, z) => ({ x, z }),
  };
  const em = new EntityManager(scene, assets, dungeon, effects, audio, { flashLight: null });
  em.player = {
    mesh: new THREE.Group(),
    rig: {},
    animator: null,
    rootRing: null,
    speakerId: 0,
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    facing: 0,
    radius: 0.42,
    height: 1.35,
    hp: 6,
    maxHp: 6,
    carriedHeal: false,
    wardKits: 1,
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
  };
  return { em, explosions };
}

test('window mousemove updates mouseNDC while uiBlocked and deduplicates bubbled events', () => {
  const { controls, dom, win } = makeControls();
  controls.setUiBlocked(true);
  const yawBefore = controls.targetYaw;
  controls.draggingCam = true;

  // Move over HUD / modal while uiBlocked -> mouseNDC updates, camera drag does not run
  win.dispatchEvent('mousemove', { clientX: 600, clientY: 150 });
  assert.equal(controls.mouseNDC.active, true);
  assert.ok(Math.abs(controls.mouseNDC.x - 0.5) < 1e-6);
  assert.ok(Math.abs(controls.mouseNDC.y - 0.5) < 1e-6);
  assert.equal(controls.targetYaw, yawBefore);

  // Event dispatched to both dom and window (bubbling) is processed only once
  controls.setUiBlocked(false);
  controls.draggingCam = true;
  controls.lastDragX = 600;
  controls.lastDragY = 150;
  const sharedEvent = { clientX: 620, clientY: 150, preventDefault() {} };
  dom.dispatchEvent('mousemove', sharedEvent);
  const yawAfterDom = controls.targetYaw;
  assert.ok(yawAfterDom < yawBefore);
  win.dispatchEvent('mousemove', sharedEvent);
  assert.equal(controls.targetYaw, yawAfterDom);

  // Resize refreshes mouseNDC cleanly using cached cursor coordinates
  const prevWidth = 800;
  dom.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1240, height: 600 });
  assert.notEqual(prevWidth, 1240);
  win.dispatchEvent('resize');
  assert.ok(Math.abs(controls.mouseNDC.x - ((620 / 1240) * 2 - 1)) < 1e-6);
});

test('window mousedown updates input mode and mouseNDC without firing or starting camera drag', () => {
  const { controls, win } = makeControls();
  mockPads = [makePad({ pressedButtons: { 0: true } })];
  controls.update(0.016);
  assert.equal(controls.inputMode, 'gamepad');
  assert.equal(controls.mouseNDC.active, false);

  win.dispatchEvent('mousedown', { button: 0, clientX: 200, clientY: 300 });
  assert.equal(controls.inputMode, 'kbm');
  assert.equal(controls.mouseNDC.active, true);
  assert.ok(Math.abs(controls.mouseNDC.x - (-0.5)) < 1e-6);
  assert.ok(Math.abs(controls.mouseNDC.y - 0.0) < 1e-6);
  assert.equal(controls.mouseDownL, false);
  assert.equal(controls.firePressed, false);
  assert.equal(controls.draggingCam, false);
});

test('switching from gamepad back to kbm via keydown restores mouseNDC.active at last cursor position', () => {
  const { controls, dom, win } = makeControls();
  dom.dispatchEvent('mousemove', { clientX: 600, clientY: 300 });
  assert.equal(controls.mouseNDC.active, true);
  assert.ok(Math.abs(controls.mouseNDC.x - 0.5) < 1e-6);

  // Enter gamepad mode -> clears mouseNDC.active
  mockPads = [makePad({ pressedButtons: { 3: true } })];
  controls.update(0.016);
  assert.equal(controls.inputMode, 'gamepad');
  assert.equal(controls.mouseNDC.active, false);

  // Release gamepad and press a key -> switches back to kbm and restores mouseNDC.active
  mockPads = [];
  win.dispatchEvent('keydown', { code: 'KeyW', target: null });
  assert.equal(controls.inputMode, 'kbm');
  assert.equal(controls.mouseNDC.active, true);
  assert.ok(Math.abs(controls.mouseNDC.x - 0.5) < 1e-6);
  assert.ok(Math.abs(controls.mouseNDC.y - 0.0) < 1e-6);
});

test('right-stick drift in (0.18, 0.20] while in kbm mode does not hijack getStickAim or mouse aimPos', () => {
  const { controls, dom } = makeControls();
  const { em } = makeEntityManager();
  const camera = makeTestCamera();

  // Connected pad with right-stick drift of 0.19 (above 0.18 normalization deadzone, below 0.20 activation)
  mockPads = [makePad({ axes: [0, 0, 0.19, 0] })];
  dom.dispatchEvent('mousemove', { clientX: 300, clientY: 200 });
  controls.update(0.016);
  assert.equal(controls.inputMode, 'kbm');
  assert.equal(controls.getStickAim(POTION_SPECS.ember.maxRange), null);

  // Mouse aiming drives aimPos directly
  const target = { x: 2.5, z: -1.5 };
  const ndc = projectGroundToNDC(camera, target.x, target.z);
  controls.mouseNDC.x = ndc.x;
  controls.mouseNDC.y = ndc.y;
  controls.mouseNDC.active = true;
  em.update(0.016, 0.1, controls, camera);
  assert.ok(Math.hypot(em.aimPos.x - target.x, em.aimPos.z - target.z) < 0.02);
});

test('_simulateAimPreview lands within 0.01 units of aimPos, avoids phantom wall bounce, and updates at player center', () => {
  // Unobstructed accuracy across all 4 potions
  {
    const { em } = makeEntityManager();
    for (const [id, spec] of Object.entries(POTION_SPECS)) {
      for (const dist of [0.02, 2.0, 5.0, spec.maxRange]) {
        em.aimPos.set(dist, 0, 0);
        const landed = em._simulateAimPreview(spec);
        const err = Math.hypot(landed.x - dist, landed.z);
        assert.ok(err < 0.01, `${id} at dist=${dist} landed at (${landed.x.toFixed(4)}, ${landed.z.toFixed(4)}), err=${err.toFixed(4)}`);
      }
    }
  }

  // Wall slightly behind aimPos (0.08 units past cursor) must NOT cause a phantom bounce
  {
    const { em } = makeEntityManager({
      wallHit: (prevX, _prevZ, nextX, nextZ) => {
        const wallHitX = 5.08;
        if (nextX >= wallHitX && nextX > prevX) {
          return { hit: true, x: wallHitX, z: nextZ, nx: -1, nz: 0, kind: 'wall', ref: null };
        }
        return { hit: false };
      },
    });
    em.aimPos.set(5.0, 0, 0);
    const landed = em._simulateAimPreview(POTION_SPECS.ember);
    assert.ok(Math.hypot(landed.x - 5.0, landed.z) < 0.01, `expected no phantom bounce, got (${landed.x}, ${landed.z})`);
  }

  // Hovering directly over player (d <= 0.05) still updates aimPos instead of freezing
  {
    const { controls } = makeControls();
    const { em } = makeEntityManager();
    const camera = makeTestCamera();
    em.aimPos.set(6.0, 0, 0);
    const centerNDC = projectGroundToNDC(camera, 0.02, 0.01);
    controls.mouseNDC.x = centerNDC.x;
    controls.mouseNDC.y = centerNDC.y;
    controls.mouseNDC.active = true;
    em.update(0.016, 0.1, controls, camera);
    assert.ok(Math.hypot(em.aimPos.x - 0.02, em.aimPos.z - 0.01) < 0.02, `expected aimPos near player center, got (${em.aimPos.x}, ${em.aimPos.z})`);
  }
});

test('non-bouncing thrown projectile lands within 0.05 units of aimPos at 30 FPS and 60 FPS', () => {
  const camera = makeTestCamera();
  for (const fps of [30, 60]) {
    const dt = 1 / fps;
    for (const [id, spec] of Object.entries(POTION_SPECS)) {
      const { controls } = makeControls();
      const { em, explosions } = makeEntityManager();
      const targetX = Math.min(spec.maxRange, 6.2);
      const targetZ = -2.1;
      em.aimPos.set(targetX, 0, targetZ);
      em.throwPotion(targetX, targetZ, id, false, false);
      let t = 0;
      for (let i = 0; i < fps * 3 && explosions.length === 0; i++) {
        t += dt;
        em.update(dt, t, controls, camera);
      }
      assert.equal(explosions.length, 1, `${id} at ${fps}fps did not detonate`);
      const err = Math.hypot(explosions[0].x - targetX, explosions[0].z - targetZ);
      assert.ok(err < 0.05, `${id} at ${fps}fps landed err=${err.toFixed(4)} away from (${targetX}, ${targetZ})`);
    }
  }
});
