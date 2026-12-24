import test from 'node:test';
import assert from 'node:assert/strict';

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
  globalThis.window = win;
  globalThis.document = doc;
  Object.defineProperty(globalThis.navigator, 'getGamepads', {
    value: () => mockPads,
    configurable: true,
  });
}

installMocks();

const { TwinStickControls } = await import('../src/game/controls.js');
const {
  detectCraftGridColumns,
  pickInitialAlchemyFocus,
  computeAlchemyNavNext,
} = await import('../src/game/craftingNav.js');

function makeBtn(id, { affordable = true, rect = null } = {}) {
  return {
    id,
    getAttribute(name) {
      if (name === 'aria-disabled') return affordable ? 'false' : 'true';
      return null;
    },
    getBoundingClientRect() {
      return rect || { top: 0, left: 0, width: 200, height: 50 };
    },
  };
}

function makePad({ pressedButtons = {}, axes = [0, 0, 0, 0] } = {}) {
  const buttons = Array.from({ length: 18 }, (_, i) => {
    const down = Boolean(pressedButtons[i]);
    return { pressed: down, value: down ? 1 : 0 };
  });
  return {
    index: 0,
    id: 'Xbox Wireless Controller (STANDARD GAMEPAD)',
    connected: true,
    mapping: 'standard',
    axes: [...axes],
    buttons,
  };
}

function makeAlchemyButtons(affordableFlags = Array(8).fill(true), refreshAffordable = true) {
  const names = [
    'ember', 'cluster',
    'breach', 'gas',
    'ward', 'heal',
    'overcharge', 'transmute',
  ];
  const refreshEl = makeBtn('refresh', { affordable: refreshAffordable });
  const closeEl = makeBtn('close', { affordable: true });
  const recipeEls = names.map((name, i) => makeBtn(name, {
    affordable: affordableFlags[i],
    rect: { top: Math.floor(i / 2) * 60, left: (i % 2) * 220, width: 200, height: 50 },
  }));
  return { refreshEl, closeEl, recipeEls };
}

test('detectCraftGridColumns detects 2-column and 1-column layouts', () => {
  const { recipeEls: twoCol } = makeAlchemyButtons();
  assert.equal(detectCraftGridColumns(twoCol), 2);

  const oneCol = [
    makeBtn('a', { rect: { top: 0, left: 0, width: 300, height: 50 } }),
    makeBtn('b', { rect: { top: 60, left: 0, width: 300, height: 50 } }),
  ];
  assert.equal(detectCraftGridColumns(oneCol), 1);
  assert.equal(detectCraftGridColumns([oneCol[0]]), 1);
});

test('2-column Up/Down moves vertically per column and wraps cleanly through Refresh without focusing close', () => {
  const { refreshEl, recipeEls } = makeAlchemyButtons();

  // Column 0 downward traversal: ember -> breach -> ward -> overcharge -> refresh -> ember
  let cur = recipeEls[0];
  let col = 0;
  const downSeqCol0 = [];
  for (let i = 0; i < 5; i++) {
    const res = computeAlchemyNavNext({
      actionType: 'down', activeEl: cur, refreshEl, recipeEls, cols: 2, rememberedCol: col,
    });
    assert.equal(res.moved, true);
    cur = res.element;
    col = res.col;
    downSeqCol0.push(cur.id);
  }
  assert.deepEqual(downSeqCol0, ['breach', 'ward', 'overcharge', 'refresh', 'ember']);

  // Column 1 upward traversal: transmute -> heal -> gas -> cluster -> refresh -> transmute
  cur = recipeEls[7];
  col = 1;
  const upSeqCol1 = [];
  for (let i = 0; i < 5; i++) {
    const res = computeAlchemyNavNext({
      actionType: 'up', activeEl: cur, refreshEl, recipeEls, cols: 2, rememberedCol: col,
    });
    assert.equal(res.moved, true);
    cur = res.element;
    col = res.col;
    upSeqCol1.push(cur.id);
  }
  assert.deepEqual(upSeqCol1, ['heal', 'gas', 'cluster', 'refresh', 'transmute']);
});

test('column memory persists across Refresh for both Down and Up wrap', () => {
  const { refreshEl, recipeEls } = makeAlchemyButtons();

  // From cluster (row 0, col 1) -> Up to refresh -> Down returns to cluster (col 1)
  const toRefresh = computeAlchemyNavNext({
    actionType: 'up', activeEl: recipeEls[1], refreshEl, recipeEls, cols: 2, rememberedCol: 1,
  });
  assert.equal(toRefresh.element, refreshEl);
  assert.equal(toRefresh.col, 1);

  const backDown = computeAlchemyNavNext({
    actionType: 'down', activeEl: refreshEl, refreshEl, recipeEls, cols: 2, rememberedCol: toRefresh.col,
  });
  assert.equal(backDown.element, recipeEls[1]);
  assert.equal(backDown.col, 1);

  // From refresh with rememberedCol=1 -> Up wraps to bottom of col 1 (transmute)
  const wrapUp = computeAlchemyNavNext({
    actionType: 'up', activeEl: refreshEl, refreshEl, recipeEls, cols: 2, rememberedCol: 1,
  });
  assert.equal(wrapUp.element, recipeEls[7]);
  assert.equal(wrapUp.col, 1);
});

test('2-column Left/Right toggles within the same row and is a no-op on Refresh', () => {
  const { refreshEl, recipeEls } = makeAlchemyButtons();

  // Row 1: breach (2) <-> gas (3)
  let res = computeAlchemyNavNext({ actionType: 'right', activeEl: recipeEls[2], refreshEl, recipeEls, cols: 2, rememberedCol: 0 });
  assert.equal(res.element, recipeEls[3]);
  assert.equal(res.col, 1);
  assert.equal(res.moved, true);

  res = computeAlchemyNavNext({ actionType: 'right', activeEl: recipeEls[3], refreshEl, recipeEls, cols: 2, rememberedCol: 1 });
  assert.equal(res.element, recipeEls[2]);
  assert.equal(res.col, 0);
  assert.equal(res.moved, true);

  res = computeAlchemyNavNext({ actionType: 'left', activeEl: recipeEls[2], refreshEl, recipeEls, cols: 2, rememberedCol: 0 });
  assert.equal(res.element, recipeEls[3]);
  assert.equal(res.col, 1);
  assert.equal(res.moved, true);

  // On Refresh: Left / Right are no-ops
  res = computeAlchemyNavNext({ actionType: 'left', activeEl: refreshEl, refreshEl, recipeEls, cols: 2, rememberedCol: 1 });
  assert.equal(res.element, refreshEl);
  assert.equal(res.moved, false);
  res = computeAlchemyNavNext({ actionType: 'right', activeEl: refreshEl, refreshEl, recipeEls, cols: 2, rememberedCol: 1 });
  assert.equal(res.element, refreshEl);
  assert.equal(res.moved, false);
});

test('1-column narrow layout traverses sequentially with Refresh wrap and ignores Left/Right', () => {
  const { refreshEl, recipeEls } = makeAlchemyButtons();

  let res = computeAlchemyNavNext({ actionType: 'left', activeEl: recipeEls[0], refreshEl, recipeEls, cols: 1, rememberedCol: 0 });
  assert.equal(res.moved, false);
  assert.equal(res.element, recipeEls[0]);

  res = computeAlchemyNavNext({ actionType: 'right', activeEl: recipeEls[3], refreshEl, recipeEls, cols: 1, rememberedCol: 0 });
  assert.equal(res.moved, false);
  assert.equal(res.element, recipeEls[3]);

  // Sequential down from last recipe -> refresh -> first recipe
  res = computeAlchemyNavNext({ actionType: 'down', activeEl: recipeEls[7], refreshEl, recipeEls, cols: 1, rememberedCol: 0 });
  assert.equal(res.element, refreshEl);
  assert.equal(res.moved, true);

  res = computeAlchemyNavNext({ actionType: 'down', activeEl: refreshEl, refreshEl, recipeEls, cols: 1, rememberedCol: 0 });
  assert.equal(res.element, recipeEls[0]);
  assert.equal(res.moved, true);

  res = computeAlchemyNavNext({ actionType: 'up', activeEl: refreshEl, refreshEl, recipeEls, cols: 1, rememberedCol: 0 });
  assert.equal(res.element, recipeEls[7]);
  assert.equal(res.moved, true);
});

test('LB/RB (tabPrev/tabNext) cycle exclusively through affordable recipes and handle 0 or 1 gracefully', () => {
  // Only indices 1 (cluster), 4 (ward), 7 (transmute) affordable
  const { refreshEl, recipeEls } = makeAlchemyButtons([false, true, false, false, true, false, false, true]);

  let res = computeAlchemyNavNext({ actionType: 'tabNext', activeEl: refreshEl, refreshEl, recipeEls, cols: 2, rememberedCol: 0 });
  assert.equal(res.element, recipeEls[1]);
  assert.equal(res.moved, true);

  res = computeAlchemyNavNext({ actionType: 'tabNext', activeEl: recipeEls[1], refreshEl, recipeEls, cols: 2, rememberedCol: 1 });
  assert.equal(res.element, recipeEls[4]);
  assert.equal(res.col, 0);

  res = computeAlchemyNavNext({ actionType: 'tabNext', activeEl: recipeEls[4], refreshEl, recipeEls, cols: 2, rememberedCol: 0 });
  assert.equal(res.element, recipeEls[7]);
  assert.equal(res.col, 1);

  res = computeAlchemyNavNext({ actionType: 'tabNext', activeEl: recipeEls[7], refreshEl, recipeEls, cols: 2, rememberedCol: 1 });
  assert.equal(res.element, recipeEls[1]);

  res = computeAlchemyNavNext({ actionType: 'tabPrev', activeEl: recipeEls[1], refreshEl, recipeEls, cols: 2, rememberedCol: 1 });
  assert.equal(res.element, recipeEls[7]);

  // 1 affordable recipe
  const one = makeAlchemyButtons([false, false, true, false, false, false, false, false]);
  res = computeAlchemyNavNext({ actionType: 'tabNext', activeEl: one.recipeEls[2], refreshEl: one.refreshEl, recipeEls: one.recipeEls, cols: 2, rememberedCol: 0 });
  assert.equal(res.moved, false);
  assert.equal(res.element, one.recipeEls[2]);

  // 0 affordable recipes
  const none = makeAlchemyButtons(Array(8).fill(false));
  res = computeAlchemyNavNext({ actionType: 'tabNext', activeEl: none.recipeEls[0], refreshEl: none.refreshEl, recipeEls: none.recipeEls, cols: 2, rememberedCol: 0 });
  assert.equal(res.moved, false);
  assert.equal(res.element, null);
});

test('pickInitialAlchemyFocus prefers affordable Refresh on cooldown, else first affordable recipe, else first recipe', () => {
  const { refreshEl, recipeEls } = makeAlchemyButtons([false, false, true, true, false, false, false, false], true);
  assert.equal(pickInitialAlchemyFocus({ refreshEl, recipeEls, hasActiveCooldown: true }).element, refreshEl);
  assert.equal(pickInitialAlchemyFocus({ refreshEl, recipeEls, hasActiveCooldown: false }).element, recipeEls[2]);

  const unaffRefresh = makeAlchemyButtons([false, false, false, true, false, false, false, false], false);
  assert.equal(pickInitialAlchemyFocus({
    refreshEl: unaffRefresh.refreshEl, recipeEls: unaffRefresh.recipeEls, hasActiveCooldown: true,
  }).element, unaffRefresh.recipeEls[3]);

  const noneAff = makeAlchemyButtons(Array(8).fill(false), false);
  assert.equal(pickInitialAlchemyFocus({
    refreshEl: noneAff.refreshEl, recipeEls: noneAff.recipeEls, hasActiveCooldown: true,
  }).element, noneAff.recipeEls[0]);
});

test('TwinStickControls D-pad thumb-roll: holding Down while pressing Right emits right immediately', () => {
  mockPads = [];
  installMocks();
  const controls = new TwinStickControls(createEventTarget());
  const navEvents = [];
  controls.onUiNav = (a) => navEvents.push(a.type);
  controls.setUiBlocked(true);

  // Press Down (13)
  mockPads = [makePad({ pressedButtons: { 13: true } })];
  controls.update(0.016);
  // Thumb rolls onto Right (15) while Down (13) is still held
  mockPads = [makePad({ pressedButtons: { 13: true, 15: true } })];
  controls.update(0.016);
  // Release Down, keep Right held
  mockPads = [makePad({ pressedButtons: { 15: true } })];
  controls.update(0.016);

  assert.deepEqual(navEvents, ['down', 'right']);
});
