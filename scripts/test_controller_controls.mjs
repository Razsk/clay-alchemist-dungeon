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

function makeEntityManager() {
  const scene = new THREE.Scene();
  const assets = { clone: () => new THREE.Group(), getAnimations: () => [] };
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
    playDash: () => {},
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
    testProjectileWallHit(prevX, prevZ, nextX, nextZ, radius = 0.16) {
      const maxX = 4 - radius;
      if (nextX >= maxX && nextX > prevX) {
        return { hit: true, x: maxX, z: nextZ, nx: -1, nz: 0, kind: 'wall', ref: null };
      }
      return { hit: false };
    },
    resolveCircleCollision(x, z, r) {
      return {
        x: Math.max(-6 + r, Math.min(4 - r, x)),
        z: Math.max(-6 + r, Math.min(6 - r, z)),
      };
    },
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
    facing: Math.PI * 0.5,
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
  return em;
}

test('multi-gamepad selection prefers active or standard controller over idle phantom device', () => {
  const { controls } = makeControls();
  const phantom = makePad({ index: 0, id: 'Phantom Virtual HID', mapping: '' });
  const standard = makePad({ index: 1, id: 'Xbox Wireless Controller', mapping: 'standard' });
  mockPads = [phantom, standard];

  controls.update(0.016);
  assert.equal(controls.gamepadConnected, true);
  assert.equal(controls._activeGamepadIndex, 1);
  assert.equal(controls.gamepadName, 'Xbox Wireless Controller');

  // If another pad has active input, it takes priority
  const psPad = makePad({ index: 2, id: 'DualSense Wireless Controller', mapping: 'standard', pressedButtons: { 0: true } });
  mockPads = [phantom, standard, psPad];
  controls.update(0.016);
  assert.equal(controls._activeGamepadIndex, 2);
  assert.equal(controls.inputMode, 'gamepad');
});

test('input mode switches cleanly between gamepad and kbm with mouse jitter immunity', () => {
  const { controls, dom } = makeControls();
  const modes = [];
  controls.onInputModeChange = (mode) => modes.push(mode);

  // Move mouse to establish baseline position
  dom.dispatchEvent('mousemove', { clientX: 400, clientY: 300 });
  assert.equal(controls.inputMode, 'kbm');

  // Gamepad input enters gamepad mode and clears mouseNDC.active
  mockPads = [makePad({ pressedButtons: { 3: true } })];
  controls.update(0.016);
  assert.equal(controls.inputMode, 'gamepad');
  assert.equal(controls.mouseNDC.active, false);

  // Tiny mouse jitter (<= 10px) must NOT exit gamepad mode
  dom.dispatchEvent('mousemove', { clientX: 405, clientY: 304 });
  assert.equal(controls.inputMode, 'gamepad');
  assert.equal(controls.mouseNDC.active, false);

  // Deliberate mouse move (> 10px) switches back to kbm
  dom.dispatchEvent('mousemove', { clientX: 440, clientY: 300 });
  assert.equal(controls.inputMode, 'kbm');
  assert.equal(controls.mouseNDC.active, true);
  // First callback notifies connection change ('kbm', connected=true), then 'gamepad', then 'kbm'
  assert.deepEqual(modes, ['kbm', 'gamepad', 'kbm']);
});

test('right stick aims full potion range, respects stickAutoThrow, persists aim, and RT fires with neutral stick', () => {
  const { controls } = makeControls();
  const maxRange = POTION_SPECS.ember.maxRange;

  // Full right push with stickAutoThrow=false -> full range, NO auto-fire
  mockPads = [makePad({ axes: [0, 0, 1, 0] })];
  controls.update(0.016);
  let aim = controls.getStickAim(maxRange);
  assert.ok(aim);
  assert.ok(Math.abs(aim.dist - maxRange) < 0.05, `expected near ${maxRange}, got ${aim.dist}`);
  assert.equal(aim.wantsThrow, false);
  assert.equal(aim.wantsBounce, false);
  const savedDirX = aim.dirX;
  const savedDirZ = aim.dirZ;

  // Release stick -> direction persists, still no throw
  mockPads = [makePad({ axes: [0, 0, 0, 0] })];
  controls.update(0.016);
  aim = controls.getStickAim(maxRange);
  assert.ok(Math.abs(aim.dirX - savedDirX) < 1e-4);
  assert.ok(Math.abs(aim.dirZ - savedDirZ) < 1e-4);
  assert.equal(aim.wantsThrow, false);

  // Pull RT with neutral stick -> fires Lob along persisted direction
  mockPads = [makePad({ axes: [0, 0, 0, 0], pressedButtons: { 7: 0.85 } })];
  controls.update(0.016);
  aim = controls.getStickAim(maxRange);
  assert.equal(aim.wantsThrow, true);
  assert.equal(aim.mode, 'lob');

  // Enable stickAutoThrow -> pushing stick > 0.70 auto-throws
  controls.setStickAutoThrow(true);
  mockPads = [makePad({ axes: [0, 0, 0.9, 0] })];
  controls.update(0.016);
  aim = controls.getStickAim(maxRange);
  assert.equal(aim.wantsThrow, true);
});

test('throw modes: RT fires active mode, LT fires alternate mode, B toggles Lob↔Bounce and swaps triggers', () => {
  const { controls } = makeControls();
  const modeEvents = [];
  controls.onThrowModeChange = (m) => modeEvents.push(m);

  // Default is lob: LT (6) rising-edge fires bounce
  mockPads = [makePad({ pressedButtons: { 6: 0.9 } })];
  controls.update(0.016);
  assert.equal(controls.consumeBounceFire(), true);
  assert.equal(controls.consumeBounceFire(), false);

  // Holding LT does not re-fire bounce
  controls.update(0.016);
  assert.equal(controls.consumeBounceFire(), false);

  // Release and press B (1) to toggle throwMode to 'bounce'
  mockPads = [makePad({ pressedButtons: { 1: true } })];
  controls.update(0.016);
  assert.equal(controls.throwMode, 'bounce');
  assert.deepEqual(modeEvents, ['bounce']);

  // Holding B does not toggle back
  controls.update(0.016);
  assert.equal(controls.throwMode, 'bounce');

  // In bounce mode: RT (7) fires bouncing throw (rising edge)
  mockPads = [makePad({ pressedButtons: { 7: 0.9 } })];
  controls.update(0.016);
  assert.equal(controls.consumeBounceFire(), true);
  let aim = controls.getStickAim(9.5);
  assert.equal(aim.wantsThrow, false);
  assert.equal(aim.mode, 'bounce');

  // Holding RT in bounce mode does not spam bounce
  controls.update(0.016);
  assert.equal(controls.consumeBounceFire(), false);

  // In bounce mode: LT (6) fires quick Lob once
  mockPads = [makePad({ pressedButtons: { 6: 0.9 } })];
  controls.update(0.016);
  assert.equal(controls.consumeBounceFire(), false);
  aim = controls.getStickAim(9.5);
  assert.equal(aim.wantsThrow, true);
  aim = controls.getStickAim(9.5);
  assert.equal(aim.wantsThrow, false);
});

test('EntityManager renders hopping bounce preview when throwMode is bounce and ignores stale hover in gamepad mode', () => {
  const { controls } = makeControls();
  const em = makeEntityManager();
  const camera = makeTestCamera();

  // Add a chest nearby (off the aim ray) to verify gamepad mode ignores stale mouse hover
  em.chests.push({ x: -0.9, z: 0.6, radius: 0.45, opened: false, mesh: new THREE.Group() });
  controls.mouseNDC = { x: -0.05, y: 0.0, active: true };

  // Enter gamepad mode and toggle bounce mode, aiming Right (+X, -Z at 45° default yaw)
  mockPads = [makePad({ axes: [0, 0, 1, 0], pressedButtons: { 1: true } })];
  controls.update(0.016);
  assert.equal(controls.inputMode, 'gamepad');
  assert.equal(controls.throwMode, 'bounce');

  em.update(0.016, 0.5, controls, camera);
  assert.equal(em.hoveredInteractTarget, null);
  assert.equal(em.reticleGroup.visible, true);

  // Verify bounce preview dots were populated along trajectory ahead of player and hop/bounce
  const maxDotDist = Math.max(...em.arcDots.map((d) => Math.hypot(d.position.x, d.position.z)));
  assert.ok(maxDotDist > 2.5, `expected bounce preview dots ahead of player, got maxDotDist=${maxDotDist}`);
  // Confirm bounce reticle lands within the arena (not shooting past wall at x=4)
  const maxDotX = Math.max(...em.arcDots.map((d) => d.position.x));
  assert.ok(maxDotX <= 4.0, `expected bounce preview to reflect off wall at x<=4, got maxDotX=${maxDotX}`);
});

test('potion switching (Y, D-Pad Left/Right) and consumables (D-Pad Up/Down) fire cleanly on rising edge', () => {
  const { controls } = makeControls();
  let heals = 0;
  let wards = 0;
  controls.onHealUse = () => { heals++; };
  controls.onWardUse = () => { wards++; };

  assert.equal(controls.selectedPotion, 'ember');

  // Y cycles forward (ember -> cluster) and holding does not spam
  mockPads = [makePad({ pressedButtons: { 3: true } })];
  controls.update(0.016);
  controls.update(0.016);
  assert.equal(controls.selectedPotion, 'cluster');

  // D-Pad Right (15) cycles forward (cluster -> breach)
  mockPads = [makePad({ pressedButtons: { 15: true } })];
  controls.update(0.016);
  assert.equal(controls.selectedPotion, 'breach');

  // D-Pad Left (14) cycles back (breach -> cluster)
  mockPads = [makePad({ pressedButtons: { 14: true } })];
  controls.update(0.016);
  assert.equal(controls.selectedPotion, 'cluster');

  // D-Pad Up (12) -> heal once
  mockPads = [makePad({ pressedButtons: { 12: true } })];
  controls.update(0.016);
  controls.update(0.016);
  assert.equal(heals, 1);

  // D-Pad Down (13) -> ward once
  mockPads = [makePad({ pressedButtons: { 13: true } })];
  controls.update(0.016);
  controls.update(0.016);
  assert.equal(wards, 1);
});

test('dash (A), interact (X), camera orbit (LB/RB), R3 reset, and L3 minimap toggle work with edge detection', () => {
  const { controls } = makeControls();
  let minimapToggles = 0;
  controls.onMinimapToggle = () => { minimapToggles++; };

  // A dash rising edge only
  mockPads = [makePad({ pressedButtons: { 0: true } })];
  controls.update(0.016);
  assert.equal(controls.consumeDash(), true);
  controls.update(0.016);
  assert.equal(controls.consumeDash(), false);

  // X interact rising edge only
  mockPads = [makePad({ pressedButtons: { 2: true } })];
  controls.update(0.016);
  assert.equal(controls.consumeInteract(), true);
  controls.update(0.016);
  assert.equal(controls.consumeInteract(), false);

  // LB (4) orbits camera left
  const yawStart = controls.targetYaw;
  mockPads = [makePad({ pressedButtons: { 4: true } })];
  controls.update(0.1);
  assert.ok(controls.targetYaw > yawStart);

  // RB (5) orbits camera right
  const yawMid = controls.targetYaw;
  mockPads = [makePad({ pressedButtons: { 5: true } })];
  controls.update(0.2);
  assert.ok(controls.targetYaw < yawMid);

  // R3 (11) resets camera to defaultYaw
  mockPads = [makePad({ pressedButtons: { 11: true } })];
  controls.update(0.016);
  assert.equal(controls.targetYaw, controls.defaultYaw);

  // L3 (10) toggles minimap once
  mockPads = [makePad({ pressedButtons: { 10: true } })];
  controls.update(0.016);
  controls.update(0.016);
  assert.equal(minimapToggles, 1);
});

test('uiBlocked still routes Menu/View/UI navigation and prevents ghost Dash/Toggle on modal close', () => {
  const { controls } = makeControls();
  const events = [];
  controls.onPauseToggle = () => events.push('pause');
  controls.onHelpToggle = () => events.push('help');
  controls.onUiNav = (a) => events.push(`nav:${a.type}`);

  controls.setUiBlocked(true);

  // Menu (9) & View (8) fire while uiBlocked
  mockPads = [makePad({ pressedButtons: { 9: true } })];
  controls.update(0.016);
  mockPads = [makePad({ pressedButtons: { 8: true } })];
  controls.update(0.016);

  // UI confirm (A=0) fires while uiBlocked
  mockPads = [makePad({ pressedButtons: { 0: true } })];
  controls.update(0.016);

  // Closing modal while A is STILL held must NOT ghost-trigger gameplay dash
  controls.setUiBlocked(false);
  controls.update(0.016);
  assert.equal(controls.consumeDash(), false);

  // Same for B (1) back -> must NOT ghost-toggle throwMode
  controls.setUiBlocked(true);
  mockPads = [makePad({ pressedButtons: { 1: true } })];
  controls.update(0.016);
  controls.setUiBlocked(false);
  controls.update(0.016);
  assert.equal(controls.throwMode, 'lob');

  assert.deepEqual(events, ['pause', 'help', 'nav:confirm', 'nav:back']);
});
