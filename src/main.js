import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

import { AssetStore } from './game/assets.js';
import { ClayAudio } from './game/audio.js';
import { VoiceManager } from './game/voice.js';
import { BanterManager } from './game/banter.js';
import { PortalMusicManager } from './game/music.js';
import { RecipePreview3D } from './game/recipePreview3d.js';
import { MinimapOverlay } from './game/minimap.js';
import { createFloorLayout } from './game/dungeonLayouts.js';
import { createLightingRig } from './game/lighting.js';
import { TwinStickControls } from './game/controls.js';
import { EffectsManager } from './game/effects.js';
import { DungeonBuilder } from './game/dungeonBuilder.js';
import { EntityManager, CRAFT_RECIPES } from './game/entities.js';
import { attachDebugApi } from './game/debugApi.js';
import { setSmoothAnimation } from './game/animTiming.js';
import { PerfMonitor } from './game/perfMonitor.js';
import {
  detectCraftGridColumns,
  pickInitialAlchemyFocus,
  computeAlchemyNavNext,
} from './game/craftingNav.js';

const BASE_AUTO_TURN_SPEED = 0.65;

const INTRO_BEATS = [
  {
    chapter: 'CHAPTER I • THE STOLEN KILN',
    text: 'Deep beneath the pottery quarter, Alchemist Barnaby fires his wildest elixirs—until goblin powder-raiders made off with his golden relics.',
  },
  {
    chapter: 'CHAPTER II • VOLATILE MASONRY',
    text: 'Hurl Breach Mortars at glowing cracked walls to uncover secret vaults, or shatter a room’s Keystone Pillar to bring the whole chamber crashing down!',
  },
  {
    chapter: 'CHAPTER III • CAREFUL HANDS',
    text: 'Slip up to treasure chests and press [F] to pop the brass latch for full loot. Blasting them open spills half the sparkle!',
  },
  {
    chapter: 'CHAPTER IV • MIND THE TRAPS',
    text: 'Dodge spike plates, bake goo with Ember, snuff flame vents with Gas [4], break Pentagrams with Ward Kits [6], and catch the Lone Goblin Thief!',
  },
];

const EPILOGUE_BEATS_CLEAN = [
  {
    chapter: 'EPILOGUE I • THE SOVEREIGN FALLS',
    text: 'With a thunderous clatter of porcelain and brass, Kiln-King Krag’s gilded throne toppled into a sparkling mound of royal shards.',
  },
  {
    chapter: 'EPILOGUE II • CAREFUL HANDS',
    text: 'Barnaby lifted his Golden Crucible Relic without a single scorch mark—a triumph of precision alchemy over goblin chaos.',
  },
  {
    chapter: 'EPILOGUE III • THE POTTERY QUARTER CHEERS',
    text: 'Back above ground, the great kilns burned bright again. Yet far below Floor 10, an even hotter Overfired cavern still hums…',
  },
];

const EPILOGUE_BEATS_BLASTED = [
  {
    chapter: 'EPILOGUE I • THE SOVEREIGN FALLS',
    text: 'Kiln-King Krag’s porcelain mech shattered in a glorious multi-wave detonation that rattled every shelf in the Pottery Quarter.',
  },
  {
    chapter: 'EPILOGUE II • SLIGHTLY VAPORIZED',
    text: 'In the heat of celebration, Barnaby accidentally blasted his own Golden Crucible into forty-seven glittering souvenirs. Mostly intact!',
  },
  {
    chapter: 'EPILOGUE III • LEGEND OF THE BOOM-WIZARD',
    text: 'The guild voted unanimously to name him Grand Demolitionist—and strictly forbid him from brewing indoors ever again.',
  },
];

const MATERIAL_INFO = {
  reagent_sulfur: {
    title: 'Brimstone Sulfur',
    desc: 'Fiery golden-amber crystal found in volatile rooms, powder kegs, bombers, and urns. Powers Ember, Cluster, Breach & Overcharge.',
  },
  reagent_moss: {
    title: 'Glow-Moss',
    desc: 'Plush bioluminescent emerald-teal moss tucked in damp alcoves, urns, and chests. Brews Gas Clouds, Healing Elixirs & Overcharge.',
  },
  reagent_iron: {
    title: 'Iron Scrap',
    desc: 'Hammered clay iron cogwheels & brass wire salvaged from grunts, brutes, and chests. Forges Cluster, Breach, Ward Kits & Overcharge.',
  },
  reagent_aether: {
    title: 'Aether Shard',
    desc: 'Rare crimson-violet runic prism guarded inside Secret Vaults, Keystone Chambers, gilded chests & the Thief’s pack!',
  },
};

const SETTINGS_KEY = 'clay_alchemist_settings_v1';
const RECORDS_KEY = 'clay_alchemist_records_v1';

const SEED_WORDS = ['amber', 'kiln', 'clay', 'goblin', 'moss', 'vault', 'hearth', 'ember', 'ochre', 'plinth'];
function makeRandomSeed() {
  const w = SEED_WORDS[Math.floor(Math.random() * SEED_WORDS.length)];
  const n = Math.floor(1000 + Math.random() * 9000);
  return `${w}-${n}`;
}

function loadJsonStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return { ...fallback };
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? { ...fallback, ...parsed } : { ...fallback };
  } catch {
    return { ...fallback };
  }
}

function saveJsonStorage(key, obj) {
  try {
    localStorage.setItem(key, JSON.stringify(obj));
  } catch {
    // Ignore storage quota/privacy mode errors
  }
}

const canvas = document.getElementById('game-canvas');
const loadingScreen = document.getElementById('loading-screen');
const loadingBar = document.getElementById('loading-bar');
const loadingStatus = document.getElementById('loading-status');
const titleOverlay = document.getElementById('title-overlay');
const exitOverlay = document.getElementById('exit-overlay');
const introOverlay = document.getElementById('intro-overlay');
const introChapter = document.getElementById('intro-chapter');
const introText = document.getElementById('intro-text');
const introDots = document.getElementById('intro-dots');
const introVoIndicator = document.getElementById('intro-vo-indicator');
const pauseOverlay = document.getElementById('pause-overlay');
const helpModal = document.getElementById('help-modal');
const settingsModal = document.getElementById('settings-modal');
const perfModal = document.getElementById('perf-modal');
const alchemyModal = document.getElementById('alchemy-modal');
const specialModal = document.getElementById('special-modal');
const specialModalBadge = document.getElementById('special-modal-badge');
const specialModalTitle = document.getElementById('special-modal-title');
const specialModalSubtitle = document.getElementById('special-modal-subtitle');
const specialModalChoices = document.getElementById('special-modal-choices');
const hudEl = document.getElementById('hud');
const endOverlay = document.getElementById('end-overlay');
const endBadge = document.getElementById('end-badge');
const endTitle = document.getElementById('end-title');
const endRankWrap = document.getElementById('end-rank-wrap');
const endRankGrade = document.getElementById('end-rank-grade');
const endRankTitle = document.getElementById('end-rank-title');
const endRelicRibbon = document.getElementById('end-relic-ribbon');
const btnEndEndless = document.getElementById('btn-end-endless');
const endStats = document.getElementById('end-stats');
const bannerToast = document.getElementById('banner-toast');
const rootedBanner = document.getElementById('rooted-banner');
const compassArrow = document.getElementById('compass-arrow');
const portalNeedle = document.getElementById('portal-needle');
const interactPrompt = document.getElementById('interact-prompt');
const speechBubblesEl = document.getElementById('speech-bubbles');
const damageVignette = document.getElementById('damage-vignette');
const entityHpBarsEl = document.getElementById('entity-hp-bars');
const minimapCanvas = document.getElementById('minimap-canvas');
const minimapWrap = document.getElementById('minimap-wrap');
const dashPill = document.getElementById('dash-pill');
const dashFill = document.getElementById('dash-fill');
const dashKbd = document.getElementById('dash-kbd');
const throwModePill = document.getElementById('throw-mode-pill');
const btnModeLob = document.getElementById('btn-mode-lob');
const btnModeBounce = document.getElementById('btn-mode-bounce');
const throwModeKbd = document.getElementById('throw-mode-kbd');
const throwModeSub = document.getElementById('throw-mode-sub');
const potionCycleHint = document.getElementById('potion-cycle-hint');
const compassHint = document.getElementById('compass-hint');
const minimapHint = document.getElementById('minimap-hint');
const healHotkey = document.getElementById('heal-hotkey');
const wardHotkey = document.getElementById('ward-hotkey');
const interactKbd = document.getElementById('interact-kbd');
const titleControllerBadge = document.getElementById('title-controller-badge');
const btnIntroSkip = document.getElementById('btn-intro-skip');
const controllerStatusText = document.getElementById('controller-status-text');
const chkStickAutoThrow = document.getElementById('chk-stick-auto-throw');
const pauseSeed = document.getElementById('pause-seed');
const titleRecordsEl = document.getElementById('title-records');
const recTitleFloor = document.getElementById('rec-title-floor');
const recTitleGold = document.getElementById('rec-title-gold');
const recTitleRooms = document.getElementById('rec-title-rooms');
const recTitleWinsWrap = document.getElementById('rec-title-wins-wrap');
const recTitleWins = document.getElementById('rec-title-wins');
const recTitleRank = document.getElementById('rec-title-rank');
const titleMutatorsEl = document.getElementById('title-mutators');
const mutatorChipEls = Array.from(document.querySelectorAll('.mutator-chip[data-mutator]'));
const hudOverfired = document.getElementById('hud-overfired');
const hudOverfiredLabel = document.getElementById('hud-overfired-label');
const btnCraftSovereign = document.getElementById('btn-craft-sovereign');
const recEndFloor = document.getElementById('rec-end-floor');
const recEndGold = document.getElementById('rec-end-gold');
const recEndRooms = document.getElementById('rec-end-rooms');
const seedInput = document.getElementById('seed-input');
const chkSkipIntro = document.getElementById('chk-skip-intro');
const healSlot = document.getElementById('heal-slot');
const healCount = document.getElementById('heal-count');
const wardSlot = document.getElementById('ward-slot');
const wardCount = document.getElementById('ward-count');
const hudSeed = document.getElementById('hud-seed');
const hudCoins = document.getElementById('hud-coins');
const hudFloor = document.getElementById('hud-floor');
const hudRooms = document.getElementById('hud-rooms');
const hudSulfur = document.getElementById('hud-sulfur');
const hudMoss = document.getElementById('hud-moss');
const hudIron = document.getElementById('hud-iron');
const hudAether = document.getElementById('hud-aether');
const hudOvercharge = document.getElementById('hud-overcharge');
const alchemy3dStage = document.getElementById('alchemy-3d-stage');
const alchemyPreviewTitle = document.getElementById('alchemy-preview-title');
const alchemyPreviewDesc = document.getElementById('alchemy-preview-desc');
const alchemySulfur = document.getElementById('alchemy-sulfur');
const alchemyMoss = document.getElementById('alchemy-moss');
const alchemyIron = document.getElementById('alchemy-iron');
const alchemyAether = document.getElementById('alchemy-aether');
const alchemyGold = document.getElementById('alchemy-gold');
const refreshCostLabel = document.getElementById('refresh-cost-label');
const btnCraftRefresh = document.getElementById('btn-craft-refresh');
const recipe3dStage = document.getElementById('recipe-3d-stage');
const recipePreviewTitle = document.getElementById('recipe-preview-title');
const recipePreviewDesc = document.getElementById('recipe-preview-desc');
const voiceRosterList = document.getElementById('voice-roster-list');
const hpVialsEl = document.getElementById('hp-vials');
const btnMute = document.getElementById('btn-mute');

const sliderSfxVol = document.getElementById('slider-sfx-vol');
const valSfxVol = document.getElementById('val-sfx-vol');
const sliderMusicVol = document.getElementById('slider-music-vol');
const valMusicVol = document.getElementById('val-music-vol');
const sliderVoiceVol = document.getElementById('slider-voice-vol');
const valVoiceVol = document.getElementById('val-voice-vol');
const chkVoiceEnabled = document.getElementById('chk-voice-enabled');
const chkBanterEnabled = document.getElementById('chk-banter-enabled');
const sliderCooldownScale = document.getElementById('slider-cooldown-scale');
const valCooldownScale = document.getElementById('val-cooldown-scale');
const sliderGoblinSpawn = document.getElementById('slider-goblin-spawn');
const valGoblinSpawn = document.getElementById('val-goblin-spawn');
const roomSizeBtnEls = Array.from(document.querySelectorAll('#room-size-group .seg-btn[data-room-size]'));
const roomSizeHint = document.getElementById('room-size-hint');
const chkAutoTurnCamera = document.getElementById('chk-auto-turn-camera');
const rowAutoTurnSpeed = document.getElementById('row-auto-turn-speed');
const sliderAutoTurnSpeed = document.getElementById('slider-auto-turn-speed');
const valAutoTurnSpeed = document.getElementById('val-auto-turn-speed');
const btnAnimStopMotion = document.getElementById('btn-anim-stopmotion');
const btnAnimSmooth = document.getElementById('btn-anim-smooth');
const chkPerfHud = document.getElementById('chk-perf-hud');
const chkPerfAlerts = document.getElementById('chk-perf-alerts');
const btnSettingsPerf = document.getElementById('btn-settings-perf');
const fpsCapBtnEls = Array.from(document.querySelectorAll('#fps-cap-group .seg-btn[data-fps-cap]'));
const gfxQualityBtnEls = Array.from(document.querySelectorAll('#graphics-quality-group .seg-btn[data-gfx-quality]'));
const gfxQualityHint = document.getElementById('gfx-quality-hint');
const perfPill = document.getElementById('perf-pill');
const perfDot = document.getElementById('perf-dot');
const perfFpsEl = document.getElementById('perf-fps');
const perfModalTitle = document.getElementById('perf-modal-title');
const perfTriggerSummary = document.getElementById('perf-trigger-summary');
const perfStatFps = document.getElementById('perf-stat-fps');
const perfStatFrame = document.getElementById('perf-stat-frame');
const perfStatGpu = document.getElementById('perf-stat-gpu');
const perfStatMem = document.getElementById('perf-stat-mem');
const perfReportText = document.getElementById('perf-report-text');
const btnClosePerf = document.getElementById('btn-close-perf');
const btnCopyPerf = document.getElementById('btn-copy-perf');
const btnRefreshPerf = document.getElementById('btn-refresh-perf');
const btnMutePerfAlerts = document.getElementById('btn-mute-perf-alerts');
const btnResumePerf = document.getElementById('btn-resume-perf');

const potionSlotEls = Array.from(document.querySelectorAll('.potion-slot')).map((el) => ({
  el,
  id: el.dataset.potion,
  cdOverlay: el.querySelector('.cd-overlay'),
  cdText: el.querySelector('.cd-text'),
  chargeBadge: el.querySelector('.charge-badge'),
}));

const recipeMap = new Map(CRAFT_RECIPES.map((r) => [r.id, r]));
const recipeBtnEls = Array.from(document.querySelectorAll('button.craft-btn[data-recipe]'));

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.info.autoReset = false;
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;

let shadowDirty = true;
let lastShadowUpdateNow = -Infinity;
let staticFrameRendered = false;
let lastTitleRenderNow = -Infinity;

function markRenderDirty(updateShadow = false) {
  staticFrameRendered = false;
  if (updateShadow) shadowDirty = true;
}

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.2, 120);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(Math.max(1, Math.floor(window.innerWidth * 0.5)), Math.max(1, Math.floor(window.innerHeight * 0.5))),
  0.24,
  0.38,
  0.94,
);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

const urlParams = new URLSearchParams(window.location.search);
let debugJsonEl = null;
let lastBreachResult = null;
let lastDebugUpdate = 0;

function ensureDebugJsonEl() {
  if (debugJsonEl) return debugJsonEl;
  const el = document.createElement('pre');
  el.id = 'debug-json';
  el.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:9999;max-width:440px;max-height:260px;overflow:auto;margin:0;padding:8px 10px;border-radius:8px;border:1px solid rgba(180,150,220,0.45);background:rgba(14,11,22,0.86);color:#d7ffcf;font:11px/1.35 ui-monospace,Consolas,monospace;pointer-events:none;white-space:pre-wrap;word-break:break-word;';
  document.body.appendChild(el);
  debugJsonEl = el;
  return el;
}

function updateDebugJson(now) {
  if (!debugJsonEl) return;
  if (document.body.classList.contains('clean-capture')) {
    debugJsonEl.style.display = 'none';
    return;
  }
  if (now - lastDebugUpdate < 250) return;
  lastDebugUpdate = now;
  debugJsonEl.style.display = 'block';
  const state = window.__GAME_DEBUG__ ? window.__GAME_DEBUG__.getState() : {};
  if (lastBreachResult !== null) state.breachResult = lastBreachResult;
  debugJsonEl.textContent = JSON.stringify(state, null, 2);
}

let errCount = 0;
window.addEventListener('error', () => { errCount++; });
window.addEventListener('unhandledrejection', () => { errCount++; });

const assets = new AssetStore();
const audio = new ClayAudio();
const voice = new VoiceManager(audio);
const banter = new BanterManager(speechBubblesEl, voice);
const music = new PortalMusicManager(audio);
const minimap = new MinimapOverlay(minimapCanvas, minimapWrap);
let recipePreview = null;

const lighting = createLightingRig(scene, renderer);
const controls = new TwinStickControls(canvas);
const effects = new EffectsManager(scene, assets, document.getElementById('floating-popups'));
const dungeon = new DungeonBuilder(scene, assets, effects, audio);
const entities = new EntityManager(scene, assets, dungeon, effects, audio, lighting);
entities.banter = banter;
entities.setHpBarsContainer?.(entityHpBarsEl);

const GRAPHICS_PRESETS = {
  low: {
    label: 'Low: Bloom Off • Shadows Off • 75% Scale',
    bloom: false,
    shadowSize: 0,
    maxDpr: 1.0,
    scale: 0.75,
  },
  balanced: {
    label: 'Balanced: Bloom Off • 512px Shadows • 100% Scale',
    bloom: false,
    shadowSize: 512,
    maxDpr: 1.25,
    scale: 1.0,
  },
  high: {
    label: 'High: Bloom On • 1024px Shadows • 100% Scale',
    bloom: true,
    shadowSize: 1024,
    maxDpr: 1.5,
    scale: 1.0,
  },
};

function computeEffectivePixelRatio(quality) {
  const preset = GRAPHICS_PRESETS[quality] || GRAPHICS_PRESETS.high;
  return Math.max(0.5, Math.min(window.devicePixelRatio || 1, preset.maxDpr) * preset.scale);
}

let activeFpsCap = 60;
let activeGraphicsQuality = 'high';
let lastActiveRenderNow = -Infinity;

const ROOM_SIZE_HINTS = {
  classic: 'Classic: Uniform 3×3 rooms. Applies on next floor or restart.',
  varied: 'Varied: Compact alcoves (2×2 / 2×3) and grand halls (4×4 up to 7×6+) on a larger floor. Applies on next floor or restart.',
};

function normalizeRoomSizeMode(mode) {
  return mode === 'varied' ? 'varied' : 'classic';
}

function syncRoomSizeUi(mode) {
  const norm = normalizeRoomSizeMode(mode);
  for (const btn of roomSizeBtnEls) {
    const active = btn.dataset.roomSize === norm;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-checked', String(active));
  }
  if (roomSizeHint) roomSizeHint.textContent = ROOM_SIZE_HINTS[norm];
}

// Persistent settings & personal best records
const savedSettings = loadJsonStorage(SETTINGS_KEY, {
  sfxVol: 85,
  musicVol: 70,
  voiceVol: 85,
  voiceEnabled: true,
  banterEnabled: true,
  skipIntro: false,
  cooldownScale: 100,
  goblinsPerLevel: 8,
  roomSizeMode: 'classic',
  autoTurnCamera: false,
  autoTurnSpeed: 100,
  smoothAnimation: false,
  stickAutoThrow: false,
  fpsCap: 60,
  graphicsQuality: 'high',
  showPerfHud: true,
  perfAutoPopup: true,
});
const records = loadJsonStorage(RECORDS_KEY, {
  bestFloor: 1,
  bestGold: 0,
  bestRooms: 0,
  victories: 0,
  bestRank: '',
});

const activeMutators = {
  ricochet_only: false,
  glass_alchemist: false,
  volatile_dungeon: false,
  boss_practice: false,
};

const RANK_ORDER = { S: 4, A: 3, B: 2, C: 1 };

function romanNumeral(n) {
  const vals = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let rem = Math.max(1, Math.floor(n));
  let out = '';
  for (const [v, s] of vals) {
    while (rem >= v) { out += s; rem -= v; }
  }
  return out;
}

function computeMasteryRank(stats, relicOutcome = 'clean') {
  const cleanBonus = relicOutcome === 'clean' ? 350 : 120;
  const score =
    (stats.coins || 0) +
    (stats.roomsDestroyed || 0) * 90 +
    (stats.chestsClean || 0) * 60 +
    (stats.thiefCaught || 0) * 120 +
    (stats.trapsDisarmed || 0) * 45 +
    (stats.bossesDefeated || 0) * 140 +
    cleanBonus -
    (stats.friendlyFireHits || 0) * 55;
  const grade = score >= 1450 ? 'S' : (score >= 950 ? 'A' : (score >= 550 ? 'B' : 'C'));
  let epithet = 'Royal Kiln Alchemist';
  if (relicOutcome === 'blasted') {
    epithet = 'Grand Demolitionist';
  } else if ((stats.friendlyFireHits || 0) === 0 && (stats.chestsClean || 0) >= 4) {
    epithet = 'Gentleman Master Alchemist';
  } else if ((stats.roomsDestroyed || 0) >= 6) {
    epithet = 'Grand Demolition Architect';
  } else if ((stats.thiefCaught || 0) >= 3) {
    epithet = 'Scourge of the Goblin Guild';
  } else if (grade === 'S') {
    epithet = 'Sovereign Philosopher of Clay';
  }
  return { grade, epithet, score };
}

function syncMutatorsUi() {
  const unlocked = (records.victories || 0) > 0 || urlParams.get('unlockMutators') === '1';
  if (titleMutatorsEl) titleMutatorsEl.classList.toggle('hidden', !unlocked);
  for (const chip of mutatorChipEls) {
    const key = chip.dataset.mutator;
    const on = Boolean(activeMutators[key]);
    chip.classList.toggle('active', on);
    chip.setAttribute('aria-pressed', String(on));
  }
}

function persistSettings() {
  saveJsonStorage(SETTINGS_KEY, savedSettings);
}

function renderRecords() {
  if (recTitleFloor) recTitleFloor.textContent = String(records.bestFloor || 1);
  if (recTitleGold) recTitleGold.textContent = String(records.bestGold || 0);
  if (recTitleRooms) recTitleRooms.textContent = String(records.bestRooms || 0);
  if (recTitleWinsWrap && recTitleWins && recTitleRank) {
    const wins = records.victories || 0;
    recTitleWinsWrap.classList.toggle('hidden', wins <= 0);
    recTitleWins.textContent = String(wins);
    recTitleRank.textContent = records.bestRank || '—';
  }
  if (recEndFloor) recEndFloor.textContent = String(records.bestFloor || 1);
  if (recEndGold) recEndGold.textContent = String(records.bestGold || 0);
  if (recEndRooms) recEndRooms.textContent = String(records.bestRooms || 0);
  const hasAny = records.bestFloor > 1 || records.bestGold > 0 || records.bestRooms > 0 || (records.victories || 0) > 0;
  if (titleRecordsEl) titleRecordsEl.classList.toggle('hidden', !hasAny);
  syncMutatorsUi();
}

function checkAndSaveRecords() {
  let dirty = false;
  const fl = currentFloor || 1;
  const gold = entities.stats?.coins || 0;
  const rooms = entities.stats?.roomsDestroyed || 0;
  if (fl > (records.bestFloor || 1)) { records.bestFloor = fl; dirty = true; }
  if (gold > (records.bestGold || 0)) { records.bestGold = gold; dirty = true; }
  if (rooms > (records.bestRooms || 0)) { records.bestRooms = rooms; dirty = true; }
  if (dirty) {
    saveJsonStorage(RECORDS_KEY, records);
    renderRecords();
  }
}

function formatCooldownScale(pct) {
  const mult = pct / 100;
  return Number.isInteger(mult) ? `${mult.toFixed(1)}×` : `${Number(mult.toFixed(2))}×`;
}

function syncAutoTurnSpeedUi(enabled) {
  if (rowAutoTurnSpeed) rowAutoTurnSpeed.classList.toggle('is-disabled', !enabled);
  if (sliderAutoTurnSpeed) sliderAutoTurnSpeed.disabled = !enabled;
}

function syncAnimModeUi(smooth) {
  const isSmooth = Boolean(smooth);
  setSmoothAnimation(isSmooth);
  if (btnAnimStopMotion) {
    btnAnimStopMotion.classList.toggle('active', !isSmooth);
    btnAnimStopMotion.setAttribute('aria-checked', String(!isSmooth));
  }
  if (btnAnimSmooth) {
    btnAnimSmooth.classList.toggle('active', isSmooth);
    btnAnimSmooth.setAttribute('aria-checked', String(isSmooth));
  }
}

function syncFpsCapUi(cap) {
  const norm = cap === 30 ? 30 : (cap === 0 ? 0 : 60);
  activeFpsCap = norm;
  for (const btn of fpsCapBtnEls) {
    const active = Number(btn.dataset.fpsCap) === norm;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-checked', String(active));
  }
}

function applyGraphicsQuality(quality) {
  const key = GRAPHICS_PRESETS[quality] ? quality : 'high';
  const preset = GRAPHICS_PRESETS[key];
  activeGraphicsQuality = key;
  bloomPass.enabled = preset.bloom;

  const shadowsOn = preset.shadowSize > 0;
  renderer.shadowMap.enabled = shadowsOn;
  lighting.keyLight.castShadow = shadowsOn;
  if (shadowsOn && (lighting.keyLight.shadow.mapSize.x !== preset.shadowSize || !lighting.keyLight.shadow.map)) {
    lighting.keyLight.shadow.map?.dispose?.();
    lighting.keyLight.shadow.map = null;
    lighting.keyLight.shadow.mapSize.set(preset.shadowSize, preset.shadowSize);
  }

  renderer.setPixelRatio(computeEffectivePixelRatio(key));
  onResize();

  for (const btn of gfxQualityBtnEls) {
    const active = btn.dataset.gfxQuality === key;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-checked', String(active));
  }
  if (gfxQualityHint) gfxQualityHint.textContent = preset.label;
  markRenderDirty(true);
}

function applySavedSettings() {
  const sfx = Math.max(0, Math.min(100, Number(savedSettings.sfxVol ?? 85)));
  const mus = Math.max(0, Math.min(100, Number(savedSettings.musicVol ?? 70)));
  const voi = Math.max(0, Math.min(100, Number(savedSettings.voiceVol ?? 85)));
  const cdPct = Math.max(50, Math.min(300, Number(savedSettings.cooldownScale ?? 100)));
  const gob = Math.max(0, Math.min(24, Math.round(Number(savedSettings.goblinsPerLevel ?? 8))));
  const autoTurn = Boolean(savedSettings.autoTurnCamera);
  if (sliderSfxVol) sliderSfxVol.value = String(sfx);
  if (valSfxVol) valSfxVol.textContent = `${sfx}%`;
  audio.setSfxVolume?.(sfx / 100);
  if (sliderMusicVol) sliderMusicVol.value = String(mus);
  if (valMusicVol) valMusicVol.textContent = `${mus}%`;
  music.setVolume(mus / 100);
  if (sliderVoiceVol) sliderVoiceVol.value = String(voi);
  if (valVoiceVol) valVoiceVol.textContent = `${voi}%`;
  voice.setVolume(voi / 100);
  if (chkVoiceEnabled) chkVoiceEnabled.checked = Boolean(savedSettings.voiceEnabled);
  voice.setEnabled(Boolean(savedSettings.voiceEnabled));
  if (chkBanterEnabled) chkBanterEnabled.checked = Boolean(savedSettings.banterEnabled);
  banter.setEnabled(Boolean(savedSettings.banterEnabled));
  if (chkSkipIntro) chkSkipIntro.checked = Boolean(savedSettings.skipIntro);
  if (sliderCooldownScale) sliderCooldownScale.value = String(cdPct);
  if (valCooldownScale) valCooldownScale.textContent = formatCooldownScale(cdPct);
  entities.setCooldownMultiplier(cdPct / 100);
  if (sliderGoblinSpawn) sliderGoblinSpawn.value = String(gob);
  if (valGoblinSpawn) valGoblinSpawn.textContent = String(gob);
  syncRoomSizeUi(savedSettings.roomSizeMode);
  if (chkAutoTurnCamera) chkAutoTurnCamera.checked = autoTurn;
  controls.setAutoTurnCamera(autoTurn);
  const turnSpeedPct = Math.max(25, Math.min(250, Number(savedSettings.autoTurnSpeed ?? 100)));
  if (sliderAutoTurnSpeed) sliderAutoTurnSpeed.value = String(turnSpeedPct);
  if (valAutoTurnSpeed) valAutoTurnSpeed.textContent = `${turnSpeedPct}%`;
  controls.setAutoTurnSpeed((turnSpeedPct / 100) * BASE_AUTO_TURN_SPEED);
  syncAutoTurnSpeedUi(autoTurn);
  syncAnimModeUi(Boolean(savedSettings.smoothAnimation));
  const stickAuto = Boolean(savedSettings.stickAutoThrow);
  if (chkStickAutoThrow) chkStickAutoThrow.checked = stickAuto;
  controls.setStickAutoThrow?.(stickAuto);
  const showPerfHud = savedSettings.showPerfHud !== false;
  const perfAutoPopup = savedSettings.perfAutoPopup !== false;
  if (chkPerfHud) chkPerfHud.checked = showPerfHud;
  syncFpsCapUi(Number(savedSettings.fpsCap ?? 60));
  applyGraphicsQuality(savedSettings.graphicsQuality || 'high');
  if (perfPill) perfPill.classList.toggle('hidden', !showPerfHud);
  if (chkPerfAlerts) chkPerfAlerts.checked = perfAutoPopup;
}
applySavedSettings();
renderRecords();

let damageFlashTimer = 0;
function triggerDamageVignette(isFF = false) {
  if (!damageVignette || document.body.classList.contains('clean-capture')) return;
  damageVignette.classList.remove('hit-crimson', 'hit-ff');
  // Force reflow so rapid consecutive hits re-pulse crisply
  void damageVignette.offsetWidth;
  damageVignette.classList.add(isFF ? 'hit-ff' : 'hit-crimson');
  damageFlashTimer = 0.42;
}
entities.onDamageFlash = (isFF) => triggerDamageVignette(Boolean(isFF));

let started = false;
let gameOver = false;
let paused = false;
let introActive = false;
let epilogueActive = false;
let activeStoryBeats = INTRO_BEATS;
let pendingVictoryOutcome = 'clean';
let introIndex = 0;
let introAutoTimer = null;
let introOrbitAngle = 0;
let currentFloor = 1;
let runBaseSeed = '';
let currentSeed = '';
let forcedSpecialRoom = null;
let forcedRoomSizeMode = null;
let toastTimer = 0;
let activePrompt = null;
let portalBanterPlayed = false;
let activeAlchemyStation = null;
let alchemyNavCol = 0;
let prevGamepadConnected = false;

function shortenControllerName(name) {
  const clean = String(name || 'Controller').trim();
  if (!clean) return 'Controller';
  const stripped = clean.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
  const base = stripped || clean;
  return base.length > 36 ? `${base.slice(0, 33)}…` : base;
}

function getActiveOverlayElement() {
  const order = [
    perfModal,
    specialModal,
    alchemyModal,
    helpModal,
    settingsModal,
    pauseOverlay,
    introOverlay,
    endOverlay,
    exitOverlay,
    titleOverlay,
  ];
  for (const el of order) {
    if (el && !el.classList.contains('hidden')) return el;
  }
  return null;
}

function isElementVisibleInOverlay(el, container) {
  if (!el || el.disabled) return false;
  if (el.getAttribute?.('aria-hidden') === 'true') return false;
  let cur = el;
  while (cur && cur !== container) {
    if (cur.classList?.contains('hidden')) return false;
    cur = cur.parentElement;
  }
  const rect = el.getBoundingClientRect?.();
  return !rect || (rect.width > 0 && rect.height > 0);
}

function getFocusableInOverlay(overlay) {
  if (!overlay) return [];
  const raw = Array.from(overlay.querySelectorAll(
    'button:not([disabled]), a[href], input:not([disabled]):not([type="hidden"]), [tabindex]:not([tabindex="-1"])',
  ));
  return raw.filter((el) => isElementVisibleInOverlay(el, overlay));
}

function autoFocusOverlayPrimary(overlay) {
  if (!controls.isGamepadMode?.()) return;
  const targetOverlay = overlay || getActiveOverlayElement();
  if (!targetOverlay) return;
  if (targetOverlay.contains(document.activeElement) && isElementVisibleInOverlay(document.activeElement, targetOverlay)) {
    return;
  }
  if (targetOverlay === alchemyModal) {
    const pick = pickInitialAlchemyFocus({
      refreshEl: btnCraftRefresh,
      recipeEls: recipeBtnEls,
      hasActiveCooldown: hasAnyPotionCooldown(),
    });
    alchemyNavCol = pick.col;
    if (pick.element) {
      pick.element.focus?.({ preventScroll: true });
      if (pick.element === btnCraftRefresh) {
        showAlchemyRefreshPreview();
      } else {
        showAlchemyPreview(pick.element.dataset?.recipe, pick.element.dataset?.previewSlug);
      }
    }
    return;
  }
  const focusables = getFocusableInOverlay(targetOverlay);
  if (!focusables.length) return;
  const preferred = focusables.find((el) => el.classList?.contains('primary'))
    || focusables.find((el) => !el.classList?.contains('clay-icon-btn'))
    || focusables[0];
  preferred?.focus?.({ preventScroll: true });
}

function syncThrowModeUi() {
  const isBounce = controls.throwMode === 'bounce';
  const isGp = Boolean(controls.isGamepadMode?.());
  if (throwModePill) {
    throwModePill.classList.toggle('is-bounce', isBounce);
    throwModePill.title = isGp
      ? (isBounce
        ? 'Bounce Mode Active (RT Bounce • LT Lob • Press B to toggle)'
        : 'Arc Lob Mode Active (RT Lob • LT Bounce • Press B to toggle)')
      : (isBounce
        ? 'Bounce Mode Active — Quick Right-Click, press B, or click Arc Lob to switch'
        : 'Arc Lob Mode Active — Quick Right-Click, press B, or click Bounce to switch');
  }
  if (btnModeLob) {
    btnModeLob.classList.toggle('active', !isBounce);
    btnModeLob.setAttribute('aria-pressed', String(!isBounce));
  }
  if (btnModeBounce) {
    btnModeBounce.classList.toggle('active', isBounce);
    btnModeBounce.setAttribute('aria-pressed', String(isBounce));
  }
  if (throwModeKbd) throwModeKbd.textContent = isGp ? 'B' : 'RMB';
  if (throwModeSub) throwModeSub.textContent = isGp ? 'Press B to switch' : 'Tap or B to switch';
}

function syncControllerUi() {
  const isGp = Boolean(controls.isGamepadMode?.());
  const connected = Boolean(controls.gamepadConnected);
  document.body.classList.toggle('gamepad-mode', isGp);

  if (dashKbd) dashKbd.textContent = isGp ? 'A' : 'Space';
  if (compassHint) compassHint.textContent = isGp ? 'LB/RB' : 'Q/E';
  if (minimapHint) minimapHint.textContent = isGp ? 'L3' : 'M';
  if (healHotkey) healHotkey.textContent = isGp ? '▲' : '5';
  if (wardHotkey) wardHotkey.textContent = isGp ? '▼' : '6';
  if (potionCycleHint) potionCycleHint.classList.toggle('hidden', !isGp);
  if (rootedBanner) {
    rootedBanner.textContent = isGp
      ? '✦ ROOTED! Aim, Throw, Elixir [▲] & Ward [▼] Active'
      : '✦ ROOTED! Aim, Throw, Elixir [5] & Ward [6] Active';
  }
  if (btnIntroSkip) {
    btnIntroSkip.textContent = isGp ? 'Skip Intro [B / Menu]' : 'Skip Intro [Space / Esc]';
  }
  if (titleControllerBadge) {
    titleControllerBadge.classList.toggle('hidden', !connected);
    titleControllerBadge.textContent = connected
      ? `🎮 ${shortenControllerName(controls.gamepadName)} — Press A to Enter`
      : '';
  }
  if (controllerStatusText) {
    if (connected) {
      controllerStatusText.textContent = `Connected: ${controls.gamepadName || 'Standard Gamepad'} (${isGp ? 'Controller mode active' : 'Press any button to switch to controller mode'}).`;
    } else {
      controllerStatusText.textContent = 'No controller detected — connect a gamepad and press any button.';
    }
  }
  syncThrowModeUi();
}

function setHelpControlsView(view = 'kbm') {
  const mode = view === 'gamepad' ? 'gamepad' : 'kbm';
  const kbmPanel = document.getElementById('controls-sub-kbm');
  const gpPanel = document.getElementById('controls-sub-gamepad');
  if (kbmPanel) kbmPanel.classList.toggle('hidden', mode !== 'kbm');
  if (gpPanel) gpPanel.classList.toggle('hidden', mode !== 'gamepad');
  helpModal.querySelectorAll('.controls-sub-btn').forEach((btn) => {
    const active = btn.dataset.controlsView === mode;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
}

function handleControllerUiNav(action) {
  if (!action) return;
  const overlay = getActiveOverlayElement();
  if (!overlay) return;

  if (overlay === introOverlay) {
    if (action.type === 'confirm' || action.type === 'alt' || action.type === 'right') {
      audio.playUiClick?.();
      playIntroBeat(introIndex + 1);
    } else if (action.type === 'back') {
      audio.playUiClick?.();
      finishIntro();
    }
    return;
  }

  if (overlay === helpModal && (action.type === 'tabPrev' || action.type === 'tabNext')) {
    const tabs = Array.from(helpModal.querySelectorAll('.help-tab'));
    if (tabs.length) {
      const idx = Math.max(0, tabs.findIndex((t) => t.classList.contains('active')));
      const dir = action.type === 'tabNext' ? 1 : -1;
      const nextTab = tabs[(idx + dir + tabs.length) % tabs.length];
      if (nextTab?.dataset?.tab) {
        audio.playUiClick?.();
        openHelpTab(nextTab.dataset.tab);
      }
    }
    return;
  }

  if (action.type === 'scroll') {
    const delta = (Number(action.y) || 0) * 420 * (Number(action.dt) || 0.016);
    overlay.scrollTop += delta;
    return;
  }

  if (action.type === 'back') {
    if (overlay === titleOverlay) return;
    if (overlay === perfModal) {
      audio.playUiClick?.();
      closePerfModal();
    } else if (overlay === specialModal) {
      audio.playUiClick?.();
      closeSpecialModal();
    } else if (overlay === alchemyModal) {
      closeAlchemyModal();
    } else if (overlay === helpModal) {
      audio.playUiClick?.();
      helpModal.classList.add('hidden');
      unmountPreviewIfIdle();
      syncUiBlocked();
    } else if (overlay === settingsModal) {
      closeSettings();
    } else if (overlay === pauseOverlay) {
      audio.playUiClick?.();
      setPause(false);
    } else if (overlay === endOverlay) {
      audio.playUiClick?.();
      quitToTitle();
    } else if (overlay === exitOverlay) {
      document.getElementById('btn-reopen-workshop')?.click();
    }
    return;
  }

  if (overlay === alchemyModal && ['up', 'down', 'left', 'right', 'tabPrev', 'tabNext'].includes(action.type)) {
    const active = overlay.contains(document.activeElement) && isElementVisibleInOverlay(document.activeElement, overlay)
      ? document.activeElement
      : null;
    const res = computeAlchemyNavNext({
      actionType: action.type,
      activeEl: active,
      refreshEl: btnCraftRefresh,
      recipeEls: recipeBtnEls,
      cols: detectCraftGridColumns(recipeBtnEls),
      rememberedCol: alchemyNavCol,
    });
    alchemyNavCol = res.col;
    if (res.moved && res.element) {
      res.element.focus({ preventScroll: true });
      res.element.scrollIntoView?.({ block: 'nearest' });
      audio.playUiClick?.();
    }
    return;
  }

  const focusables = getFocusableInOverlay(overlay);
  if (!focusables.length) return;
  let active = overlay.contains(document.activeElement) && isElementVisibleInOverlay(document.activeElement, overlay)
    ? document.activeElement
    : null;

  if (action.type === 'up' || action.type === 'down' || action.type === 'left' || action.type === 'right') {
    if (active && active.tagName === 'INPUT' && active.type === 'range' && (action.type === 'left' || action.type === 'right')) {
      const step = Number(active.step) || 5;
      const min = Number(active.min ?? 0);
      const max = Number(active.max ?? 100);
      const cur = Number(active.value ?? min);
      const next = Math.max(min, Math.min(max, cur + (action.type === 'right' ? step : -step)));
      if (next !== cur) {
        active.value = String(next);
        active.dispatchEvent(new Event('input', { bubbles: true }));
        audio.playUiClick?.();
      }
      return;
    }

    if (!active) {
      autoFocusOverlayPrimary(overlay);
      audio.playUiClick?.();
      return;
    }

    const idx = focusables.indexOf(active);
    const dir = (action.type === 'down' || action.type === 'right') ? 1 : -1;
    const nextEl = focusables[(idx + dir + focusables.length) % focusables.length];
    if (nextEl) {
      nextEl.focus({ preventScroll: true });
      nextEl.scrollIntoView?.({ block: 'nearest' });
      audio.playUiClick?.();
    }
    return;
  }

  if (action.type === 'confirm') {
    if (!active) {
      autoFocusOverlayPrimary(overlay);
      active = overlay.contains(document.activeElement) ? document.activeElement : focusables[0];
    }
    if (!active) return;
    if (active.tagName === 'INPUT' && active.type === 'checkbox') {
      active.checked = !active.checked;
      active.dispatchEvent(new Event('change', { bubbles: true }));
      audio.playUiClick?.();
    } else if (typeof active.click === 'function') {
      active.click();
    }
  }
}

// Frame-time spike diagnostics
let maxFrameDtMs = 0;
let lastBreachFrameMs = 0;
let frameCount = 0;
let lastPerfPillUpdate = 0;
let lastPerfPillText = '';
let lastPerfPillStatus = '';
let perfCopyTimer = null;

function countScenePointLights() {
  let total = 0;
  let visible = 0;
  scene.traverse((obj) => {
    if (obj.isPointLight) {
      total++;
      if (obj.visible) visible++;
    }
  });
  return { total, visible };
}

function getGameModeLabel() {
  if (!loadingScreen.classList.contains('hidden')) return 'loading';
  if (exitOverlay && !exitOverlay.classList.contains('hidden')) return 'exit';
  if (!titleOverlay.classList.contains('hidden')) return 'title';
  if (introActive) return 'intro';
  if (gameOver) return 'gameOver';
  if (paused) return 'paused';
  if (isModalPaused()) return 'modal';
  return started ? 'gameplay' : 'title';
}

function getPerfContextSnapshot() {
  const pl = countScenePointLights();
  const gobs = entities.goblins || [];
  const boss = entities.boss || null;
  const thief = entities.thief || null;
  const ft = dungeon.layout?.floorTheme;
  const floorTheme = typeof ft === 'string' ? ft : (ft?.name || ft?.id || null);
  return {
    mode: getGameModeLabel(),
    floor: currentFloor,
    seed: currentSeed,
    floorTheme,
    roomSizeMode: dungeon.layout?.wfcMeta?.roomSizeMode || normalizeRoomSizeMode(savedSettings.roomSizeMode),
    smoothAnimation: Boolean(savedSettings.smoothAnimation),
    fpsCap: activeFpsCap,
    graphicsQuality: activeGraphicsQuality,
    bloomEnabled: Boolean(bloomPass?.enabled),
    shadowEnabled: Boolean(renderer.shadowMap?.enabled),
    shadowMapSize: renderer.shadowMap?.enabled ? (lighting.keyLight.shadow.mapSize?.x || null) : null,
    pointLightsTotal: pl.total,
    pointLightsVisible: pl.visible,
    goblinsTotal: gobs.length,
    goblinsAlive: gobs.filter((g) => !g.dead).length,
    bossAlive: Boolean(boss && !boss.dead),
    thiefAlive: Boolean(thief && !thief.dead),
    projectiles: entities.projectiles?.length || 0,
    gasClouds: entities.gasClouds?.length || 0,
    puffs: effects.puffs?.length || 0,
    debris: effects.debris?.length || 0,
    traps: entities.traps?.traps?.length || 0,
    chests: entities.chests?.length || 0,
    blockers: entities.blockers?.length || 0,
    reagentPickups: (entities.reagentPickups || []).filter((r) => !r.picked).length,
    activeBubbles: banter.getActiveCount?.() ?? 0,
    torches: dungeon.torches?.length || 0,
    crackedWalls: dungeon.crackedWalls?.length || 0,
    consoleErrors: errCount,
    lastBreachFrameMs,
  };
}

const perfMonitor = new PerfMonitor({
  renderer,
  canvas,
  getContextSnapshot: getPerfContextSnapshot,
  onIssueDetected: (report) => {
    openPerfModal(report);
  },
});
perfMonitor.setAlertsEnabled(savedSettings.perfAutoPopup !== false);
perfMonitor.setFpsCap(activeFpsCap);

document.addEventListener('visibilitychange', () => {
  perfMonitor.notifyVisibilityChange(document.hidden);
});
canvas.addEventListener('webglcontextlost', () => {
  perfMonitor.notifyWebGLContextLost();
});

function syncPerfMuteButton() {
  if (!btnMutePerfAlerts) return;
  btnMutePerfAlerts.textContent = perfMonitor.alertsMuted
    ? 'Alerts Muted (Unmute)'
    : 'Mute Alerts This Run';
}

function renderPerfModalReport(report) {
  if (!report) return;
  const { trigger, status, likelyCause, metrics, promptText } = report;
  if (perfModalTitle) {
    perfModalTitle.textContent = trigger?.title || 'Performance Report';
  }
  if (perfTriggerSummary) {
    perfTriggerSummary.classList.remove('is-warn', 'is-critical');
    if (trigger?.code === 'webgl_context_lost' || status === 'critical' || trigger?.code === 'sustained_low_fps' || trigger?.code === 'severe_stutter') {
      perfTriggerSummary.classList.add('is-critical');
    } else if (status === 'warn' || (trigger?.code && trigger.code !== 'manual')) {
      perfTriggerSummary.classList.add('is-warn');
    }
    perfTriggerSummary.textContent = `${trigger?.detail || 'Live diagnostic snapshot.'} Likely cause: ${likelyCause}`;
  }
  if (perfStatFps) {
    perfStatFps.textContent = `${metrics.avgFps} / ${metrics.fps1PctLow}`;
  }
  if (perfStatFrame) {
    perfStatFrame.textContent = `${metrics.avgIntervalMs} / ${metrics.avgWorkMs}ms`;
  }
  if (perfStatGpu) {
    const triK = metrics.triangles >= 1000 ? `${(metrics.triangles / 1000).toFixed(1)}k` : String(metrics.triangles);
    perfStatGpu.textContent = `${metrics.drawCalls} / ${triK}`;
  }
  if (perfStatMem) {
    const memPart = metrics.heapUsedMB !== null ? `${Math.round(metrics.heapUsedMB)}MB` : 'N/A';
    const deltaSign = metrics.geoDelta >= 0 ? '+' : '';
    perfStatMem.textContent = `${memPart} (${deltaSign}${metrics.geoDelta}g)`;
  }
  if (perfReportText) {
    perfReportText.value = promptText || '';
    perfReportText.scrollTop = 0;
  }
  syncPerfMuteButton();
}

function openPerfModal(reportOrReason = null) {
  if (!perfModal) return;
  if (document.body.classList.contains('clean-capture')) return;
  const report = (reportOrReason && typeof reportOrReason === 'object' && typeof reportOrReason.promptText === 'string')
    ? reportOrReason
    : perfMonitor.buildReport(
        typeof reportOrReason === 'string'
          ? { code: 'manual', title: 'Performance Snapshot', detail: reportOrReason }
          : { code: 'manual', title: 'Performance Snapshot', detail: 'Captured manually by player.' },
      );
  perfMonitor.setSuspended(true);
  renderPerfModalReport(report);
  perfModal.classList.remove('hidden');
  helpModal.classList.add('hidden');
  settingsModal.classList.add('hidden');
  alchemyModal?.classList.add('hidden');
  unmountPreviewIfIdle();
  markRenderDirty(true);
  syncUiBlocked();
  autoFocusOverlayPrimary(perfModal);
}

function closePerfModal() {
  if (!perfModal) return;
  perfModal.classList.add('hidden');
  perfMonitor.setSuspended(false);
  markRenderDirty(true);
  syncUiBlocked();
}

function isPerfModalOpen() {
  return Boolean(perfModal && !perfModal.classList.contains('hidden'));
}

function updatePerfPill(now) {
  if (!perfPill || !perfFpsEl || !perfDot) return;
  if (savedSettings.showPerfHud === false || document.body.classList.contains('clean-capture')) {
    return;
  }
  if (now - lastPerfPillUpdate < 250) return;
  lastPerfPillUpdate = now;
  const hud = perfMonitor.getHudSummary();
  const text = hud.fps > 0 ? `${hud.fps} FPS` : '-- FPS';
  if (text !== lastPerfPillText) {
    lastPerfPillText = text;
    perfFpsEl.textContent = text;
  }
  if (hud.status !== lastPerfPillStatus) {
    lastPerfPillStatus = hud.status;
    perfDot.className = `perf-dot ${hud.status}`;
  }
}

// Cached HUD values so DOM never thrashes
const hudCache = {
  hp: -1,
  maxHp: -1,
  coins: -1,
  floor: -1,
  rooms: -1,
  seed: '',
  carriedHeal: null,
  wardKits: -1,
  sulfur: -1,
  moss: -1,
  iron: -1,
  aether: -1,
  overcharged: null,
  rooted: null,
  yawDeg: NaN,
  potionSig: '',
};

function ensureRecipePreview() {
  if (!recipePreview && assets.loadedNames.length > 0) {
    recipePreview = new RecipePreview3D(assets);
  }
  return recipePreview;
}

function unmountPreviewIfIdle() {
  const alchemyOpen = alchemyModal && !alchemyModal.classList.contains('hidden');
  const recipesPanel = document.getElementById('help-panel-recipes');
  const recipesOpen = !helpModal.classList.contains('hidden') && recipesPanel && !recipesPanel.classList.contains('hidden');
  if (!alchemyOpen && !recipesOpen) {
    recipePreview?.unmount();
  }
}

function hasAnyPotionCooldown() {
  return Object.values(entities.player?.potions || {}).some((s) => (s?.cooldown || 0) > 0.05);
}

function showAlchemyRefreshPreview() {
  const rp = ensureRecipePreview();
  if (!rp || !alchemy3dStage) return;
  rp.mountTo(alchemy3dStage);
  rp.showSlug('potion_ember');
  const st = activeAlchemyStation || entities.nearestInteractStation;
  const r = entities.player?.reagents || { sulfur: 0, iron: 0 };
  const freeAvail = Boolean(st && !st.freeRefreshUsed);
  const canPay = freeAvail || (r.sulfur || 0) >= 1 || (r.iron || 0) >= 1;
  const onCooldown = hasAnyPotionCooldown();
  if (alchemyPreviewTitle) alchemyPreviewTitle.textContent = 'Refresh All Potion Cooldowns';
  if (alchemyPreviewDesc) {
    if (!canPay) {
      alchemyPreviewDesc.textContent = 'Instantly clears all active flask cooldowns. Needs 1 Sulfur or 1 Iron (free refresh already used at this station).';
    } else if (freeAvail) {
      alchemyPreviewDesc.textContent = onCooldown
        ? 'Free once per Alchemy Station — clears all active flask cooldowns right now!'
        : 'Free once per Alchemy Station — clears all active flask cooldowns (all flasks are currently ready).';
    } else {
      const costText = (r.sulfur || 0) >= 1 ? '1 Sulfur' : '1 Iron';
      alchemyPreviewDesc.textContent = onCooldown
        ? `Spend ${costText} to instantly clear all active flask cooldowns.`
        : `Spend ${costText} to clear active flask cooldowns (all flasks are currently ready).`;
    }
  }
}

function showAlchemyPreview(recipeId, fallbackSlug = 'potion_ember') {
  const rp = ensureRecipePreview();
  if (!rp || !alchemy3dStage) return;
  const r = recipeMap.get(recipeId);
  const slug = r?.previewSlug || fallbackSlug;
  rp.mountTo(alchemy3dStage);
  rp.showSlug(slug);
  if (alchemyPreviewTitle && r) alchemyPreviewTitle.textContent = r.name;
  if (alchemyPreviewDesc && r) {
    const st = getRecipeStatus(r);
    alchemyPreviewDesc.textContent = st.ok ? r.desc : `${r.desc} (${st.reasonText})`;
  }
}

function showMaterialPreview(slug) {
  const rp = ensureRecipePreview();
  if (!rp || !recipe3dStage) return;
  const info = MATERIAL_INFO[slug] || MATERIAL_INFO.reagent_sulfur;
  rp.mountTo(recipe3dStage);
  rp.showSlug(slug);
  if (recipePreviewTitle) recipePreviewTitle.textContent = info.title;
  if (recipePreviewDesc) recipePreviewDesc.textContent = info.desc;
}

function isModalPaused() {
  return (
    !helpModal.classList.contains('hidden') ||
    !settingsModal.classList.contains('hidden') ||
    Boolean(perfModal && !perfModal.classList.contains('hidden')) ||
    Boolean(alchemyModal && !alchemyModal.classList.contains('hidden')) ||
    Boolean(specialModal && !specialModal.classList.contains('hidden'))
  );
}

function syncUiBlocked() {
  const modalOpen = isModalPaused();
  const anyOverlayOpen =
    !titleOverlay.classList.contains('hidden') ||
    (exitOverlay && !exitOverlay.classList.contains('hidden')) ||
    !introOverlay.classList.contains('hidden') ||
    !pauseOverlay.classList.contains('hidden') ||
    modalOpen ||
    !endOverlay.classList.contains('hidden') ||
    !loadingScreen.classList.contains('hidden');
  if (typeof controls.setUiBlocked === 'function') {
    controls.setUiBlocked(anyOverlayOpen);
  } else {
    controls.uiBlocked = anyOverlayOpen;
  }
  document.body.classList.toggle('modal-open', modalOpen);
  if (modalOpen) {
    bannerToast.classList.add('hidden');
  }
  if (anyOverlayOpen) {
    interactPrompt.classList.add('hidden');
  }
}

function showToast(msg) {
  bannerToast.textContent = msg;
  bannerToast.classList.remove('hidden');
  toastTimer = 2.8;
}

function clearIntroTimer() {
  if (introAutoTimer !== null) {
    clearTimeout(introAutoTimer);
    introAutoTimer = null;
  }
}

function renderIntroDots() {
  introDots.innerHTML = '';
  for (let i = 0; i < activeStoryBeats.length; i++) {
    const dot = document.createElement('span');
    dot.className = 'intro-dot' + (i === introIndex ? ' active' : i < introIndex ? ' done' : '');
    introDots.appendChild(dot);
  }
}

function playIntroBeat(idx) {
  clearIntroTimer();
  introIndex = idx;
  if (introIndex >= activeStoryBeats.length) {
    finishIntro();
    return;
  }
  const beat = activeStoryBeats[introIndex];
  const beatStart = performance.now();
  introChapter.textContent = beat.chapter;
  introText.textContent = beat.text;
  renderIntroDots();
  introVoIndicator.classList.add('speaking');

  voice.speak(beat.text, 'narrator', {
    priority: 3,
    onEnd: () => {
      if (!introActive || introIndex !== idx) return;
      introVoIndicator.classList.remove('speaking');
      const elapsedMs = performance.now() - beatStart;
      const wait = Math.max(650, 4200 - elapsedMs);
      introAutoTimer = setTimeout(() => {
        if (introActive && introIndex === idx) {
          playIntroBeat(idx + 1);
        }
      }, wait);
    },
  });
}

function startIntro() {
  clearIntroTimer();
  voice.stop();
  epilogueActive = false;
  activeStoryBeats = INTRO_BEATS;
  introActive = true;
  paused = false;
  introOrbitAngle = 0;
  titleOverlay.classList.add('hidden');
  exitOverlay?.classList.add('hidden');
  pauseOverlay.classList.add('hidden');
  helpModal.classList.add('hidden');
  settingsModal.classList.add('hidden');
  perfModal?.classList.add('hidden');
  alchemyModal?.classList.add('hidden');
  specialModal?.classList.add('hidden');
  endOverlay.classList.add('hidden');
  hudEl.classList.add('hidden');
  unmountPreviewIfIdle();
  perfMonitor.setSuspended(false);
  if (!document.body.classList.contains('clean-capture')) {
    introOverlay.classList.remove('hidden');
  }
  markRenderDirty(true);
  syncUiBlocked();
  playIntroBeat(0);
}

function startEpilogue(relicOutcome = 'clean') {
  clearIntroTimer();
  voice.stop();
  epilogueActive = true;
  pendingVictoryOutcome = relicOutcome === 'blasted' ? 'blasted' : 'clean';
  activeStoryBeats = pendingVictoryOutcome === 'blasted' ? EPILOGUE_BEATS_BLASTED : EPILOGUE_BEATS_CLEAN;
  introActive = true;
  paused = false;
  introOrbitAngle = 0;
  hudEl.classList.add('hidden');
  interactPrompt.classList.add('hidden');
  rootedBanner?.classList.add('hidden');
  alchemyModal?.classList.add('hidden');
  specialModal?.classList.add('hidden');
  unmountPreviewIfIdle();
  music.playVictoryFanfare?.();
  if (!document.body.classList.contains('clean-capture')) {
    introOverlay.classList.remove('hidden');
  }
  markRenderDirty(true);
  syncUiBlocked();
  playIntroBeat(0);
}

function showVictoryScreen(relicOutcome = 'clean') {
  gameOver = true;
  paused = false;
  epilogueActive = false;
  introActive = false;
  introOverlay.classList.add('hidden');
  hudEl.classList.add('hidden');
  interactPrompt.classList.add('hidden');
  rootedBanner?.classList.add('hidden');
  alchemyModal?.classList.add('hidden');
  specialModal?.classList.add('hidden');
  unmountPreviewIfIdle();

  const { grade, epithet } = computeMasteryRank(entities.stats, relicOutcome);
  records.victories = (records.victories || 0) + 1;
  if (!records.bestRank || (RANK_ORDER[grade] || 0) > (RANK_ORDER[records.bestRank] || 0)) {
    records.bestRank = grade;
  }
  checkAndSaveRecords();
  saveJsonStorage(RECORDS_KEY, records);
  renderRecords();

  if (endBadge) endBadge.textContent = 'FLOOR 10 • SOVEREIGN VICTORY';
  endTitle.textContent = relicOutcome === 'blasted' ? 'Kiln-King Toppled (Oops!)' : 'Sovereign Kiln Conquered!';
  if (endRankWrap) endRankWrap.classList.remove('hidden');
  if (endRankGrade) endRankGrade.textContent = grade;
  if (endRankTitle) endRankTitle.textContent = epithet;
  if (endRelicRibbon) {
    endRelicRibbon.textContent = relicOutcome === 'blasted'
      ? '💥 Golden Crucible Vaporized into 47 Souvenirs'
      : '👑 Golden Crucible Reclaimed Intact (+250G)';
  }
  if (btnEndEndless) btnEndEndless.classList.remove('hidden');

  endStats.innerHTML = [
    ['Coins', entities.stats.coins],
    ['Goblins', entities.stats.goblinsKilled],
    ['Clean Chests', entities.stats.chestsClean || 0],
    ['Rooms Blown Up', entities.stats.roomsDestroyed],
    ['Thief Caught', entities.stats.thiefCaught || 0],
    ['Friendly Fire', entities.stats.friendlyFireHits || 0],
  ].map(([l, v]) => `<div class="end-stat"><div class="val">${v}</div><div class="lbl">${l}</div></div>`).join('');

  endOverlay.classList.remove('hidden');
  syncUiBlocked();
  autoFocusOverlayPrimary(endOverlay);
}

function finishIntro() {
  clearIntroTimer();
  voice.stop();
  introVoIndicator.classList.remove('speaking');
  introActive = false;
  introOverlay.classList.add('hidden');
  if (epilogueActive) {
    showVictoryScreen(pendingVictoryOutcome);
    return;
  }
  enterActiveGameplay();
}

function enterActiveGameplay() {
  started = true;
  gameOver = false;
  paused = false;
  titleOverlay.classList.add('hidden');
  exitOverlay?.classList.add('hidden');
  introOverlay.classList.add('hidden');
  pauseOverlay.classList.add('hidden');
  helpModal.classList.add('hidden');
  settingsModal.classList.add('hidden');
  perfModal?.classList.add('hidden');
  alchemyModal?.classList.add('hidden');
  specialModal?.classList.add('hidden');
  endOverlay.classList.add('hidden');
  unmountPreviewIfIdle();
  perfMonitor.setSuspended(false);
  if (!document.body.classList.contains('clean-capture')) {
    hudEl.classList.remove('hidden');
  }
  markRenderDirty(true);
  syncUiBlocked();
  updateHud(true);
  if (currentFloor === 10) {
    showToast('FLOOR 10: THE GRAND SOVEREIGN KILN!');
    banter.trigger('floor10_start', entities.player, { floor: 10 });
  } else {
    showToast(`FLOOR ${currentFloor}: THE ALCHEMIST’S TRIAL`);
    banter.trigger('floor_start', entities.player, { floor: currentFloor });
  }
}

function quitToTitle() {
  clearIntroTimer();
  voice.stop();
  banter.clear();
  music.setPaused(true);
  started = false;
  gameOver = false;
  paused = false;
  introActive = false;
  activeAlchemyStation = null;
  currentFloor = 1;
  entities.resetStats();
  if (runBaseSeed) {
    loadFloor(1, runBaseSeed);
  }
  introOverlay.classList.add('hidden');
  pauseOverlay.classList.add('hidden');
  helpModal.classList.add('hidden');
  settingsModal.classList.add('hidden');
  perfModal?.classList.add('hidden');
  alchemyModal?.classList.add('hidden');
  specialModal?.classList.add('hidden');
  endOverlay.classList.add('hidden');
  exitOverlay?.classList.add('hidden');
  hudEl.classList.add('hidden');
  interactPrompt.classList.add('hidden');
  rootedBanner?.classList.add('hidden');
  unmountPreviewIfIdle();
  perfMonitor.setSuspended(false);
  if (!document.body.classList.contains('clean-capture')) {
    titleOverlay.classList.remove('hidden');
  }
  markRenderDirty(true);
  syncUiBlocked();
  autoFocusOverlayPrimary(titleOverlay);
}

function exitToDesktop() {
  clearIntroTimer();
  voice.stop();
  banter.clear();
  music.setPaused(true);
  audio.setMuted(true);
  paused = true;
  introActive = false;
  try {
    if (window.electronAPI?.quit) {
      window.electronAPI.quit();
    }
  } catch {
    // No desktop bridge — graceful Workshop Closed card shown below.
  }
  titleOverlay.classList.add('hidden');
  introOverlay.classList.add('hidden');
  pauseOverlay.classList.add('hidden');
  helpModal.classList.add('hidden');
  settingsModal.classList.add('hidden');
  perfModal?.classList.add('hidden');
  alchemyModal?.classList.add('hidden');
  specialModal?.classList.add('hidden');
  endOverlay.classList.add('hidden');
  hudEl.classList.add('hidden');
  interactPrompt.classList.add('hidden');
  rootedBanner?.classList.add('hidden');
  unmountPreviewIfIdle();
  perfMonitor.setSuspended(true);
  if (!document.body.classList.contains('clean-capture')) {
    exitOverlay?.classList.remove('hidden');
  }
  markRenderDirty(true);
  syncUiBlocked();
}

function renderVoiceRoster() {
  if (!voiceRosterList) return;
  const assigns = voice.getVoiceAssignments?.() || {};
  const entries = Object.entries(assigns);
  if (!entries.length) {
    voiceRosterList.textContent = 'Warm male formant synth active (OS voices loading).';
    return;
  }
  voiceRosterList.innerHTML = entries
    .map(([role, name]) => `<span class="voice-chip"><b>${role}:</b> ${name}</span>`)
    .join('');
}

function openHelpTab(tabName = 'controls') {
  const tabs = helpModal.querySelectorAll('.help-tab');
  const panels = helpModal.querySelectorAll('.help-panel');
  tabs.forEach((t) => {
    const active = t.dataset.tab === tabName;
    t.classList.toggle('active', active);
    t.setAttribute('aria-selected', String(active));
  });
  panels.forEach((p) => {
    const active = p.dataset.panel === tabName;
    p.classList.toggle('active', active);
    p.classList.toggle('hidden', !active);
  });
  helpModal.classList.remove('hidden');
  settingsModal.classList.add('hidden');
  perfModal?.classList.add('hidden');
  alchemyModal?.classList.add('hidden');
  specialModal?.classList.add('hidden');
  perfMonitor.setSuspended(false);
  if (tabName === 'controls') {
    setHelpControlsView(controls.isGamepadMode?.() ? 'gamepad' : 'kbm');
  }
  if (tabName === 'recipes') {
    showMaterialPreview('reagent_sulfur');
  } else {
    unmountPreviewIfIdle();
  }
  markRenderDirty(true);
  syncUiBlocked();
  autoFocusOverlayPrimary(helpModal);
}

function toggleHelp() {
  audio.playUiClick?.();
  if (!helpModal.classList.contains('hidden')) {
    helpModal.classList.add('hidden');
    unmountPreviewIfIdle();
  } else {
    openHelpTab('controls');
  }
  syncUiBlocked();
}

function openSettings() {
  audio.playUiClick?.();
  renderVoiceRoster();
  settingsModal.classList.remove('hidden');
  helpModal.classList.add('hidden');
  perfModal?.classList.add('hidden');
  alchemyModal?.classList.add('hidden');
  specialModal?.classList.add('hidden');
  perfMonitor.setSuspended(false);
  unmountPreviewIfIdle();
  markRenderDirty(true);
  syncUiBlocked();
  autoFocusOverlayPrimary(settingsModal);
}

function closeSettings() {
  audio.playUiClick?.();
  settingsModal.classList.add('hidden');
  markRenderDirty(true);
  syncUiBlocked();
}

const REAGENT_DISPLAY_NAMES = {
  sulfur: 'Sulfur',
  moss: 'Glow-Moss',
  iron: 'Iron Scrap',
  aether: 'Aether Shard',
  gold: 'Gold',
};

function getRecipeStatus(rec) {
  if (!rec) return { ok: false, reasonKind: 'missing', reasonText: 'Unknown recipe' };
  const r = entities.player?.reagents || {};
  const coins = Number(entities.stats?.coins || 0);
  if (rec.id === 'overcharge' && entities.player?.overcharged) {
    return { ok: false, reasonKind: 'already_overcharged', reasonText: 'Already active on this floor' };
  }
  if (rec.id === 'heal_elixir' && entities.player?.carriedHeal && entities.player.hp >= entities.player.maxHp) {
    return { ok: false, reasonKind: 'heal_full', reasonText: 'Full VIT & Elixir already pocketed' };
  }
  const missing = [];
  for (const [k, amt] of Object.entries(rec.cost || {})) {
    const have = k === 'gold' ? coins : Number(r[k] || 0);
    if (have < amt) {
      missing.push(`${amt - have} ${REAGENT_DISPLAY_NAMES[k] || k} (${have}/${amt})`);
    }
  }
  if (missing.length > 0) {
    return { ok: false, reasonKind: 'missing', reasonText: `Missing: ${missing.join(', ')}` };
  }
  return { ok: true, reasonKind: 'ok', reasonText: 'Ready to craft' };
}

function syncAlchemyInventory() {
  const r = entities.player?.reagents || { sulfur: 0, moss: 0, iron: 0, aether: 0 };
  if (alchemySulfur) alchemySulfur.textContent = String(r.sulfur || 0);
  if (alchemyMoss) alchemyMoss.textContent = String(r.moss || 0);
  if (alchemyIron) alchemyIron.textContent = String(r.iron || 0);
  if (alchemyAether) alchemyAether.textContent = String(r.aether || 0);
  if (alchemyGold) alchemyGold.textContent = String(entities.stats?.coins || 0);

  const st = activeAlchemyStation || entities.nearestInteractStation;
  const freeAvail = Boolean(st && !st.freeRefreshUsed);
  const canPayRefresh = freeAvail || (r.sulfur || 0) >= 1 || (r.iron || 0) >= 1;
  if (refreshCostLabel) {
    refreshCostLabel.textContent = freeAvail ? 'Free' : ((r.sulfur || 0) >= 1 ? '1 Sulfur' : '1 Iron');
  }
  if (btnCraftRefresh) {
    btnCraftRefresh.setAttribute('aria-disabled', String(!canPayRefresh));
    btnCraftRefresh.classList.toggle('cant-afford', !canPayRefresh);
  }

  if (btnCraftSovereign) {
    btnCraftSovereign.classList.toggle('hidden', currentFloor < 10);
  }
  for (const btn of recipeBtnEls) {
    const id = btn.dataset.recipe;
    const rec = recipeMap.get(id);
    if (!rec) continue;
    const status = getRecipeStatus(rec);
    btn.setAttribute('aria-disabled', String(!status.ok));
    btn.classList.toggle('cant-afford', status.reasonKind === 'missing');
    btn.classList.toggle('already-active', status.reasonKind === 'already_overcharged' || status.reasonKind === 'heal_full');
    btn.title = status.ok ? `${rec.name} — Click to craft` : `${rec.name} — ${status.reasonText}`;
  }
}

function openAlchemyModal(station = null) {
  if (!alchemyModal || gameOver) return;
  activeAlchemyStation = station || activeAlchemyStation || entities.nearestInteractStation || null;
  audio.playUiClick?.();
  syncAlchemyInventory();
  alchemyModal.classList.remove('hidden');
  helpModal.classList.add('hidden');
  settingsModal.classList.add('hidden');
  perfModal?.classList.add('hidden');
  specialModal?.classList.add('hidden');
  perfMonitor.setSuspended(false);
  const initialPick = pickInitialAlchemyFocus({
    refreshEl: btnCraftRefresh,
    recipeEls: recipeBtnEls,
    hasActiveCooldown: hasAnyPotionCooldown(),
  });
  alchemyNavCol = initialPick.col;
  if (initialPick.element === btnCraftRefresh) {
    showAlchemyRefreshPreview();
  } else {
    showAlchemyPreview(
      initialPick.element?.dataset?.recipe || 'ember_pack',
      initialPick.element?.dataset?.previewSlug || 'potion_ember',
    );
  }
  markRenderDirty(true);
  syncUiBlocked();
  autoFocusOverlayPrimary(alchemyModal);
}

function closeAlchemyModal() {
  if (!alchemyModal) return;
  audio.playUiClick?.();
  if (alchemyModal.contains(document.activeElement)) {
    document.activeElement.blur?.();
  }
  alchemyModal.classList.add('hidden');
  unmountPreviewIfIdle();
  markRenderDirty(true);
  syncUiBlocked();
}

function openSpecialModal(payload = {}) {
  if (!specialModal || gameOver) return;
  const { title = 'Special Chamber', badge = 'SPECIAL CHAMBER', subtitle = '', choices = [], onChoose = null } = payload;
  audio.playUiClick?.();
  if (specialModalBadge) specialModalBadge.textContent = badge;
  if (specialModalTitle) specialModalTitle.textContent = title;
  if (specialModalSubtitle) {
    specialModalSubtitle.textContent = subtitle;
    specialModalSubtitle.classList.toggle('hidden', !subtitle);
  }
  if (specialModalChoices) {
    specialModalChoices.innerHTML = '';
    for (const c of choices) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'special-choice-btn';
      btn.dataset.choiceId = String(c.id ?? '');
      if (c.icon) {
        const iconEl = document.createElement('span');
        iconEl.className = 'special-choice-icon';
        iconEl.textContent = String(c.icon);
        btn.appendChild(iconEl);
      }
      const titleEl = document.createElement('span');
      titleEl.className = 'special-choice-title';
      titleEl.textContent = String(c.label || c.title || c.id || 'Choose');
      btn.appendChild(titleEl);
      if (c.desc) {
        const descEl = document.createElement('span');
        descEl.className = 'special-choice-desc';
        descEl.textContent = String(c.desc);
        btn.appendChild(descEl);
      }
      btn.addEventListener('click', () => {
        audio.playUiClick?.();
        if (typeof onChoose === 'function') onChoose(c.id);
        closeSpecialModal();
        updateHud(true);
      });
      specialModalChoices.appendChild(btn);
    }
  }
  specialModal.classList.remove('hidden');
  helpModal.classList.add('hidden');
  settingsModal.classList.add('hidden');
  perfModal?.classList.add('hidden');
  alchemyModal?.classList.add('hidden');
  unmountPreviewIfIdle();
  markRenderDirty(true);
  syncUiBlocked();
  autoFocusOverlayPrimary(specialModal);
}

function closeSpecialModal() {
  if (!specialModal) return;
  specialModal.classList.add('hidden');
  markRenderDirty(true);
  syncUiBlocked();
}

function setPause(flag) {
  if (!started || gameOver || introActive) return;
  paused = Boolean(flag);
  pauseOverlay.classList.toggle('hidden', !paused);
  if (paused) {
    helpModal.classList.add('hidden');
    settingsModal.classList.add('hidden');
    perfModal?.classList.add('hidden');
    alchemyModal?.classList.add('hidden');
    specialModal?.classList.add('hidden');
    unmountPreviewIfIdle();
  }
  perfMonitor.setSuspended(paused);
  markRenderDirty(true);
  syncUiBlocked();
  if (paused) autoFocusOverlayPrimary(pauseOverlay);
}

function descendFloor() {
  if (gameOver) return null;
  currentFloor++;
  loadFloor(currentFloor, runBaseSeed);
  if (currentFloor === 10) {
    showToast('FLOOR 10: THE GRAND SOVEREIGN KILN!');
    banter.trigger('floor10_start', entities.player, { floor: 10 });
  } else if (currentFloor > 10) {
    const heat = romanNumeral(currentFloor - 10);
    showToast(`OVERFIRED ${heat} • FLOOR ${currentFloor}! (${currentSeed})`);
    banter.trigger('endless_start', entities.player, { floor: currentFloor });
  } else {
    showToast(`DESCENDED TO FLOOR ${currentFloor}! (${currentSeed})`);
    banter.trigger('floor_start', entities.player, { floor: currentFloor });
  }
  return { floor: currentFloor, seed: currentSeed, runBaseSeed };
}

entities.onToast = showToast;
entities.onHealChange = () => updateHud(true);
entities.onPotionsChange = () => updateHud(true);
entities.onReagentsChange = () => {
  syncAlchemyInventory();
  updateHud(true);
};
entities.onOpenAlchemyStation = (station) => openAlchemyModal(station);
entities.onOpenSpecialModal = (payload) => openSpecialModal(payload);
entities.onInteractPrompt = (info) => {
  activePrompt = info && info.visible ? info : null;
  if (!activePrompt) {
    interactPrompt.classList.add('hidden');
  }
};

entities.onPlayerHit = (hp) => {
  updateHud(true);
  if (hp <= 0 && !gameOver) {
    gameOver = true;
    paused = false;
    checkAndSaveRecords();
    hudEl.classList.add('hidden');
    interactPrompt.classList.add('hidden');
    rootedBanner?.classList.add('hidden');
    alchemyModal?.classList.add('hidden');
    specialModal?.classList.add('hidden');
    unmountPreviewIfIdle();
    renderRecords();
    if (endBadge) endBadge.textContent = 'RUN COMPLETE';
    endTitle.textContent = 'Alchemist Toppled!';
    if (endRankWrap) endRankWrap.classList.add('hidden');
    if (btnEndEndless) btnEndEndless.classList.add('hidden');
    endStats.innerHTML = [
      ['Coins', entities.stats.coins],
      ['Goblins', entities.stats.goblinsKilled],
      ['Clean Chests', entities.stats.chestsClean || 0],
      ['Rooms Blown Up', entities.stats.roomsDestroyed],
      ['Thief Caught', entities.stats.thiefCaught || 0],
      ['Gold Recovered', entities.stats.goldRecovered || 0],
    ].map(([l, v]) => `<div class="end-stat"><div class="val">${v}</div><div class="lbl">${l}</div></div>`).join('');
    endOverlay.classList.remove('hidden');
    syncUiBlocked();
    autoFocusOverlayPrimary(endOverlay);
  }
};

entities.onRelicResolved = (outcome) => {
  music.playVictoryFanfare?.();
  showToast(
    outcome === 'blasted'
      ? 'Relic Vaporized! Step into the East Portal to claim Victory!'
      : 'Golden Relic Reclaimed! Step into the East Portal to Ascend!',
  );
};

entities.onFloorExit = () => {
  if (currentFloor === 10 && dungeon.layout?.isFinalFloor) {
    startEpilogue(entities.relicOutcome || 'clean');
    return;
  }
  descendFloor();
};

controls.onInteract = () => audio.unlock();
controls.onPotionChange = (id) => {
  for (const s of potionSlotEls) {
    s.el.classList.toggle('active', s.id === id);
  }
};
controls.onHealUse = () => {
  if (entities.useCarriedHeal()) {
    updateHud(true);
  }
};
controls.onWardUse = () => {
  if (entities.useWardKit?.()) {
    updateHud(true);
  }
};
controls.onPauseToggle = () => {
  if (introActive) {
    audio.playUiClick?.();
    finishIntro();
    return;
  }
  if (isPerfModalOpen()) {
    audio.playUiClick?.();
    closePerfModal();
    return;
  }
  if (specialModal && !specialModal.classList.contains('hidden')) {
    audio.playUiClick?.();
    closeSpecialModal();
    return;
  }
  if (alchemyModal && !alchemyModal.classList.contains('hidden')) {
    closeAlchemyModal();
    return;
  }
  if (!helpModal.classList.contains('hidden')) {
    audio.playUiClick?.();
    helpModal.classList.add('hidden');
    unmountPreviewIfIdle();
    syncUiBlocked();
    return;
  }
  if (!settingsModal.classList.contains('hidden')) {
    closeSettings();
    return;
  }
  if (started && !gameOver) {
    audio.playUiClick?.();
    setPause(!paused);
  }
};
controls.onHelpToggle = () => {
  if (introActive || !loadingScreen.classList.contains('hidden')) return;
  toggleHelp();
};
controls.onMinimapToggle = () => {
  if (!started || gameOver) return;
  minimap.toggle();
  audio.playUiClick?.();
};
controls.onThrowModeChange = (mode) => {
  if (activeMutators.ricochet_only && mode !== 'bounce') {
    controls.throwMode = 'bounce';
    syncThrowModeUi();
    if (started && !gameOver) showToast('Ricochet Only Mutator Active — Bounce Mode Locked!');
    return;
  }
  audio.playUiClick?.();
  syncThrowModeUi();
  if (started && !gameOver && !paused) {
    showToast(mode === 'bounce' ? 'BOUNCE MODE • Potions ricochet off walls!' : 'ARC LOB MODE • Potions lob over cover!');
  }
};
controls.onInputModeChange = (mode, connected, name) => {
  syncControllerUi();
  const loadingVisible = !loadingScreen.classList.contains('hidden');
  const cleanMode = document.body.classList.contains('clean-capture');
  if (!loadingVisible && !cleanMode && connected !== prevGamepadConnected) {
    prevGamepadConnected = connected;
    showToast(connected
      ? `🎮 Controller connected: ${shortenControllerName(name)}`
      : 'Controller disconnected — switched to Keyboard & Mouse');
  } else {
    prevGamepadConnected = connected;
  }
  if (mode === 'gamepad') {
    autoFocusOverlayPrimary();
  }
};
controls.onUiNav = (action) => handleControllerUiNav(action);
syncControllerUi();

window.addEventListener('keydown', (e) => {
  const tag = e.target?.tagName;
  const typing = tag === 'INPUT' || tag === 'TEXTAREA';
  if (introActive && (e.code === 'Space' || e.code === 'Enter')) {
    e.preventDefault();
    audio.playUiClick?.();
    finishIntro();
    return;
  }
  if (!typing && e.code === 'KeyM' && started && !gameOver) {
    minimap.toggle();
    audio.playUiClick?.();
  }
  if (e.code === 'F3') {
    e.preventDefault();
    audio.playUiClick?.();
    if (isPerfModalOpen()) {
      closePerfModal();
    } else {
      openPerfModal();
    }
  }
});

for (const s of potionSlotEls) {
  s.el.addEventListener('click', () => {
    if (controls.uiBlocked) return;
    audio.unlock();
    controls.setPotion(s.id);
  });
}

healSlot?.addEventListener('click', () => {
  if (controls.uiBlocked) return;
  audio.unlock();
  if (entities.useCarriedHeal()) updateHud(true);
});

wardSlot?.addEventListener('click', () => {
  if (controls.uiBlocked) return;
  audio.unlock();
  if (entities.useWardKit?.()) updateHud(true);
});

btnModeLob?.addEventListener('click', (e) => {
  e.stopPropagation();
  if (controls.uiBlocked) return;
  if (activeMutators.ricochet_only) {
    showToast('Ricochet Only Mutator Active — Bounce Mode Locked!');
    return;
  }
  audio.unlock();
  controls.setThrowMode?.('lob');
});

btnModeBounce?.addEventListener('click', (e) => {
  e.stopPropagation();
  if (controls.uiBlocked) return;
  audio.unlock();
  controls.setThrowMode?.('bounce');
});

throwModePill?.addEventListener('click', () => {
  if (controls.uiBlocked) return;
  if (activeMutators.ricochet_only) {
    showToast('Ricochet Only Mutator Active — Bounce Mode Locked!');
    return;
  }
  audio.unlock();
  controls.toggleThrowMode?.();
});

for (const chip of mutatorChipEls) {
  chip.addEventListener('click', () => {
    audio.playUiClick?.();
    const key = chip.dataset.mutator;
    if (key in activeMutators) {
      activeMutators[key] = !activeMutators[key];
      syncMutatorsUi();
    }
  });
}

btnEndEndless?.addEventListener('click', () => {
  audio.playUiClick?.();
  endOverlay.classList.add('hidden');
  gameOver = false;
  paused = false;
  if (!document.body.classList.contains('clean-capture')) {
    hudEl.classList.remove('hidden');
  }
  syncUiBlocked();
  descendFloor();
});

// Alchemy Station modal wiring (8 recipes + hover/focus 3D preview via pointerover delegation + free/paid refresh)
document.getElementById('btn-close-alchemy')?.addEventListener('click', closeAlchemyModal);
document.getElementById('btn-close-special')?.addEventListener('click', () => {
  audio.playUiClick?.();
  closeSpecialModal();
});
btnCraftRefresh?.addEventListener('focus', showAlchemyRefreshPreview);
btnCraftRefresh?.addEventListener('pointerenter', showAlchemyRefreshPreview);
btnCraftRefresh?.addEventListener('click', () => {
  showAlchemyRefreshPreview();
  if (btnCraftRefresh.getAttribute('aria-disabled') === 'true') {
    audio.playPotionCooldownDenied?.();
    return;
  }
  entities.refreshPotionTimers?.(activeAlchemyStation);
  syncAlchemyInventory();
  updateHud(true);
});

const craftGridEl = alchemyModal?.querySelector('.craft-grid');
craftGridEl?.addEventListener('pointerover', (e) => {
  const btn = e.target.closest('button.craft-btn[data-recipe]');
  if (btn) showAlchemyPreview(btn.dataset.recipe, btn.dataset.previewSlug);
});

for (const btn of recipeBtnEls) {
  const rId = btn.dataset.recipe;
  const slug = btn.dataset.previewSlug;
  btn.addEventListener('focus', () => {
    const idx = recipeBtnEls.indexOf(btn);
    if (idx !== -1) alchemyNavCol = idx % detectCraftGridColumns(recipeBtnEls);
    showAlchemyPreview(rId, slug);
  });
  btn.addEventListener('click', () => {
    syncAlchemyInventory();
    const rec = recipeMap.get(rId);
    const status = getRecipeStatus(rec);
    showAlchemyPreview(rId, slug);
    if (!status.ok) {
      audio.playPotionCooldownDenied?.();
      return;
    }
    entities.craftRecipe?.(rId, activeAlchemyStation);
    syncAlchemyInventory();
    showAlchemyPreview(rId, slug);
    updateHud(true);
  });
}

// Field Guide 5th tab clickable & focusable 3D material cards
document.querySelectorAll('.mat-card[data-preview-slug]').forEach((card) => {
  card.addEventListener('click', () => {
    audio.playUiClick?.();
    showMaterialPreview(card.dataset.previewSlug);
  });
  card.addEventListener('focus', () => {
    showMaterialPreview(card.dataset.previewSlug);
  });
});

// Field Guide Controls scheme switcher (Keyboard & Mouse vs Controller)
helpModal.querySelectorAll('.controls-sub-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.playUiClick?.();
    setHelpControlsView(btn.dataset.controlsView);
  });
});

// Quit & Exit to Desktop buttons
document.getElementById('btn-title-exit')?.addEventListener('click', exitToDesktop);
document.getElementById('btn-pause-quit')?.addEventListener('click', quitToTitle);
document.getElementById('btn-pause-exit')?.addEventListener('click', exitToDesktop);
document.getElementById('btn-end-quit')?.addEventListener('click', quitToTitle);
document.getElementById('btn-end-exit')?.addEventListener('click', exitToDesktop);
document.getElementById('btn-reopen-workshop')?.addEventListener('click', () => {
  audio.setMuted(false);
  btnMute.textContent = '♪';
  exitOverlay?.classList.add('hidden');
  quitToTitle();
});

// Settings voice preview buttons
document.getElementById('btn-test-alchemist-voice')?.addEventListener('click', () => {
  audio.unlock();
  voice.previewVoice?.('alchemist');
});
document.getElementById('btn-test-goblin-voice')?.addEventListener('click', () => {
  audio.unlock();
  voice.previewVoice?.('goblin');
});
document.getElementById('btn-test-brute-voice')?.addEventListener('click', () => {
  audio.unlock();
  voice.previewVoice?.('brute');
});

document.getElementById('btn-help').addEventListener('click', toggleHelp);
document.getElementById('btn-title-help').addEventListener('click', () => openHelpTab('controls'));
document.getElementById('btn-pause-help').addEventListener('click', () => openHelpTab('controls'));
document.getElementById('btn-close-help').addEventListener('click', () => {
  audio.playUiClick?.();
  helpModal.classList.add('hidden');
  unmountPreviewIfIdle();
  syncUiBlocked();
});

helpModal.querySelectorAll('.help-tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    audio.playUiClick?.();
    openHelpTab(tab.dataset.tab);
  });
});

document.getElementById('btn-title-settings').addEventListener('click', openSettings);
document.getElementById('btn-pause-settings').addEventListener('click', openSettings);
document.getElementById('btn-close-settings').addEventListener('click', closeSettings);

sliderSfxVol?.addEventListener('input', (e) => {
  const v = Number(e.target.value);
  valSfxVol.textContent = `${v}%`;
  audio.setSfxVolume?.(v / 100);
  savedSettings.sfxVol = v;
  persistSettings();
});
sliderMusicVol?.addEventListener('input', (e) => {
  const v = Number(e.target.value);
  if (valMusicVol) valMusicVol.textContent = `${v}%`;
  music.setVolume(v / 100);
  savedSettings.musicVol = v;
  persistSettings();
});
sliderVoiceVol?.addEventListener('input', (e) => {
  const v = Number(e.target.value);
  valVoiceVol.textContent = `${v}%`;
  voice.setVolume(v / 100);
  savedSettings.voiceVol = v;
  persistSettings();
});
chkVoiceEnabled?.addEventListener('change', (e) => {
  voice.setEnabled(e.target.checked);
  savedSettings.voiceEnabled = Boolean(e.target.checked);
  persistSettings();
});
chkBanterEnabled?.addEventListener('change', (e) => {
  banter.setEnabled(e.target.checked);
  savedSettings.banterEnabled = Boolean(e.target.checked);
  persistSettings();
});
sliderCooldownScale?.addEventListener('input', (e) => {
  const v = Math.max(50, Math.min(300, Number(e.target.value)));
  if (valCooldownScale) valCooldownScale.textContent = formatCooldownScale(v);
  entities.setCooldownMultiplier(v / 100);
  savedSettings.cooldownScale = v;
  persistSettings();
  updateHud(true);
});
sliderGoblinSpawn?.addEventListener('input', (e) => {
  const v = Math.max(0, Math.min(24, Math.round(Number(e.target.value))));
  if (valGoblinSpawn) valGoblinSpawn.textContent = String(v);
  savedSettings.goblinsPerLevel = v;
  persistSettings();
});
for (const btn of roomSizeBtnEls) {
  btn.addEventListener('click', () => {
    audio.playUiClick?.();
    const mode = normalizeRoomSizeMode(btn.dataset.roomSize);
    forcedRoomSizeMode = null;
    savedSettings.roomSizeMode = mode;
    syncRoomSizeUi(mode);
    persistSettings();
    if (!started && !introActive && runBaseSeed) {
      loadFloor(1, runBaseSeed);
    }
  });
}
chkAutoTurnCamera?.addEventListener('change', (e) => {
  const enabled = Boolean(e.target.checked);
  controls.setAutoTurnCamera(enabled);
  syncAutoTurnSpeedUi(enabled);
  savedSettings.autoTurnCamera = enabled;
  persistSettings();
});
sliderAutoTurnSpeed?.addEventListener('input', (e) => {
  const v = Math.max(25, Math.min(250, Number(e.target.value)));
  if (valAutoTurnSpeed) valAutoTurnSpeed.textContent = `${v}%`;
  controls.setAutoTurnSpeed((v / 100) * BASE_AUTO_TURN_SPEED);
  savedSettings.autoTurnSpeed = v;
  persistSettings();
});
btnAnimStopMotion?.addEventListener('click', () => {
  audio.playUiClick?.();
  savedSettings.smoothAnimation = false;
  syncAnimModeUi(false);
  persistSettings();
});
btnAnimSmooth?.addEventListener('click', () => {
  audio.playUiClick?.();
  savedSettings.smoothAnimation = true;
  syncAnimModeUi(true);
  persistSettings();
});
chkStickAutoThrow?.addEventListener('change', (e) => {
  const enabled = Boolean(e.target.checked);
  savedSettings.stickAutoThrow = enabled;
  controls.setStickAutoThrow?.(enabled);
  persistSettings();
});
for (const btn of fpsCapBtnEls) {
  btn.addEventListener('click', () => {
    audio.playUiClick?.();
    const cap = Number(btn.dataset.fpsCap);
    syncFpsCapUi(cap);
    perfMonitor.setFpsCap(activeFpsCap);
    savedSettings.fpsCap = activeFpsCap;
    persistSettings();
  });
}
for (const btn of gfxQualityBtnEls) {
  btn.addEventListener('click', () => {
    audio.playUiClick?.();
    const q = btn.dataset.gfxQuality;
    applyGraphicsQuality(q);
    savedSettings.graphicsQuality = activeGraphicsQuality;
    persistSettings();
  });
}
chkPerfHud?.addEventListener('change', (e) => {
  const show = Boolean(e.target.checked);
  savedSettings.showPerfHud = show;
  if (perfPill) perfPill.classList.toggle('hidden', !show);
  persistSettings();
});
chkPerfAlerts?.addEventListener('change', (e) => {
  const enabled = Boolean(e.target.checked);
  savedSettings.perfAutoPopup = enabled;
  perfMonitor.setAlertsEnabled(enabled);
  persistSettings();
});
btnSettingsPerf?.addEventListener('click', () => {
  audio.playUiClick?.();
  openPerfModal('Opened from Settings.');
});
perfPill?.addEventListener('click', () => {
  audio.playUiClick?.();
  openPerfModal('Opened from HUD FPS pill.');
});
btnClosePerf?.addEventListener('click', () => {
  audio.playUiClick?.();
  closePerfModal();
});
btnResumePerf?.addEventListener('click', () => {
  audio.playUiClick?.();
  closePerfModal();
});
btnRefreshPerf?.addEventListener('click', () => {
  audio.playUiClick?.();
  perfMonitor.setSuspended(false);
  const report = perfMonitor.buildReport({
    code: 'manual',
    title: 'Performance Snapshot',
    detail: 'Refreshed manually by player.',
  });
  perfMonitor.setSuspended(true);
  renderPerfModalReport(report);
});
btnMutePerfAlerts?.addEventListener('click', () => {
  audio.playUiClick?.();
  perfMonitor.setAlertsMuted(!perfMonitor.alertsMuted);
  syncPerfMuteButton();
});
btnCopyPerf?.addEventListener('click', async () => {
  audio.playUiClick?.();
  const text = perfReportText?.value || '';
  if (!text) return;
  let copied = false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      copied = true;
    }
  } catch {
    copied = false;
  }
  if (!copied && perfReportText) {
    try {
      perfReportText.focus();
      perfReportText.select();
      copied = document.execCommand('copy');
    } catch {
      copied = false;
    }
  }
  if (btnCopyPerf) {
    btnCopyPerf.textContent = copied ? 'Copied! Paste in Chat' : 'Select Text & Press Ctrl+C';
    if (perfCopyTimer !== null) clearTimeout(perfCopyTimer);
    perfCopyTimer = setTimeout(() => {
      btnCopyPerf.textContent = 'Copy Report for Chat';
      perfCopyTimer = null;
    }, 2200);
  }
});
chkSkipIntro?.addEventListener('change', (e) => {
  savedSettings.skipIntro = Boolean(e.target.checked);
  persistSettings();
});

btnMute.addEventListener('click', (e) => {
  const m = !audio.muted;
  audio.setMuted(m);
  if (m) voice.stop();
  e.currentTarget.textContent = m ? '✕' : '♪';
});

document.getElementById('btn-pause').addEventListener('click', () => {
  audio.playUiClick?.();
  setPause(!paused);
});
document.getElementById('btn-resume').addEventListener('click', () => {
  audio.playUiClick?.();
  setPause(false);
});
document.getElementById('btn-replay-intro').addEventListener('click', () => {
  audio.playUiClick?.();
  startIntro();
});
document.getElementById('btn-random-seed').addEventListener('click', () => {
  audio.unlock();
  audio.playUiClick?.();
  const s = makeRandomSeed();
  seedInput.value = s;
});
document.getElementById('btn-intro-next').addEventListener('click', () => {
  audio.playUiClick?.();
  playIntroBeat(introIndex + 1);
});
document.getElementById('btn-intro-skip').addEventListener('click', () => {
  audio.playUiClick?.();
  finishIntro();
});

function resolveRequestedSeed() {
  const raw = (seedInput?.value || '').trim();
  return raw || makeRandomSeed();
}

function applyActiveMutatorsForRunStart() {
  entities.setMutators(activeMutators);
  if (activeMutators.ricochet_only) {
    controls.throwMode = 'bounce';
    syncThrowModeUi();
  }
}

function startFromTitle() {
  audio.unlock();
  audio.playUiClick?.();
  const reqSeed = resolveRequestedSeed();
  if (seedInput && !seedInput.value.trim()) seedInput.value = reqSeed;
  runBaseSeed = reqSeed;
  currentFloor = activeMutators.boss_practice ? 10 : 1;
  maxFrameDtMs = 0;
  lastBreachFrameMs = 0;
  entities.resetStats();
  applyActiveMutatorsForRunStart();
  if (activeMutators.boss_practice) {
    entities.grantFinalePracticeKit();
  }
  loadFloor(currentFloor, runBaseSeed);
  if (activeMutators.boss_practice || (chkSkipIntro && chkSkipIntro.checked)) {
    enterActiveGameplay();
  } else {
    startIntro();
  }
}

function startGame() {
  audio.unlock();
  if (introActive) {
    finishIntro();
    return;
  }
  enterActiveGameplay();
}

function restartRun() {
  audio.unlock();
  audio.playUiClick?.();
  const reqSeed = resolveRequestedSeed();
  if (seedInput && !seedInput.value.trim()) seedInput.value = reqSeed;
  runBaseSeed = reqSeed;
  currentFloor = activeMutators.boss_practice ? 10 : 1;
  maxFrameDtMs = 0;
  lastBreachFrameMs = 0;
  entities.resetStats();
  applyActiveMutatorsForRunStart();
  if (activeMutators.boss_practice) {
    entities.grantFinalePracticeKit();
  }
  loadFloor(currentFloor, runBaseSeed);
  enterActiveGameplay();
}

document.getElementById('start-btn').addEventListener('click', startFromTitle);
document.getElementById('restart-btn').addEventListener('click', restartRun);
document.getElementById('btn-pause-restart').addEventListener('click', restartRun);

function loadFloor(floorNum, seed = null, opts = null) {
  effects.clearAll();
  banter.clear();
  activePrompt = null;
  activeAlchemyStation = null;
  portalBanterPlayed = false;
  interactPrompt.classList.add('hidden');
  const loadT0 = performance.now();
  const layoutOpts = {
    goblinsPerLevel: savedSettings.goblinsPerLevel,
    roomSizeMode: normalizeRoomSizeMode(opts?.roomSizeMode ?? forcedRoomSizeMode ?? savedSettings.roomSizeMode),
    mutators: activeMutators,
  };
  const activeSpecial = opts?.forcedSpecialRoom ?? (floorNum === 1 ? forcedSpecialRoom : null);
  if (activeSpecial) layoutOpts.forcedSpecialRoom = activeSpecial;
  const layout = createFloorLayout(floorNum, seed, layoutOpts);
  currentSeed = String(layout.seed ?? seed ?? '');
  dungeon.build(layout);
  entities.spawnFloor(layout);
  const loadMs = performance.now() - loadT0;
  perfMonitor.notifyFloorLoaded(loadMs, floorNum);
  minimap.reset(layout);
  syncAlchemyInventory();
  checkAndSaveRecords();
  markRenderDirty(true);
  updateHud(true);
}

function updateHud(force = false) {
  if (!entities.player) return;

  const hp = entities.player.hp;
  const maxHp = entities.player.maxHp;
  if (force || hp !== hudCache.hp || maxHp !== hudCache.maxHp) {
    hudCache.hp = hp;
    hudCache.maxHp = maxHp;
    hpVialsEl.innerHTML = '';
    for (let i = 0; i < maxHp; i++) {
      const pip = document.createElement('span');
      pip.className = 'hp-pip' + (i >= hp ? ' empty' : '');
      hpVialsEl.appendChild(pip);
    }
  }

  const coins = entities.stats.coins;
  if (force || coins !== hudCache.coins) {
    hudCache.coins = coins;
    hudCoins.textContent = String(coins);
  }

  if (force || currentFloor !== hudCache.floor) {
    hudCache.floor = currentFloor;
    hudFloor.textContent = String(currentFloor);
    if (hudOverfired && hudOverfiredLabel) {
      const isOverfired = currentFloor > 10;
      hudOverfired.classList.toggle('hidden', !isOverfired);
      if (isOverfired) {
        hudOverfiredLabel.textContent = `OVERFIRED ${romanNumeral(currentFloor - 10)}`;
      }
    }
  }

  const rooms = entities.stats.roomsDestroyed;
  if (force || rooms !== hudCache.rooms) {
    hudCache.rooms = rooms;
    hudRooms.textContent = String(rooms);
  }

  if (force || currentSeed !== hudCache.seed) {
    hudCache.seed = currentSeed;
    if (hudSeed) hudSeed.textContent = currentSeed || '—';
    if (pauseSeed) pauseSeed.textContent = currentSeed || '—';
  }
  if (coins > (records.bestGold || 0) || rooms > (records.bestRooms || 0)) {
    checkAndSaveRecords();
  }

  const r = entities.player.reagents || {};
  const sulfur = r.sulfur ?? 0;
  const moss = r.moss ?? 0;
  const iron = r.iron ?? 0;
  const aether = r.aether ?? 0;
  if (force || sulfur !== hudCache.sulfur) {
    hudCache.sulfur = sulfur;
    if (hudSulfur) hudSulfur.textContent = String(sulfur);
  }
  if (force || moss !== hudCache.moss) {
    hudCache.moss = moss;
    if (hudMoss) hudMoss.textContent = String(moss);
  }
  if (force || iron !== hudCache.iron) {
    hudCache.iron = iron;
    if (hudIron) hudIron.textContent = String(iron);
  }
  if (force || aether !== hudCache.aether) {
    hudCache.aether = aether;
    if (hudAether) hudAether.textContent = String(aether);
  }

  const overcharged = Boolean(entities.player.overcharged);
  if (force || overcharged !== hudCache.overcharged) {
    hudCache.overcharged = overcharged;
    if (hudOvercharge) hudOvercharge.classList.toggle('hidden', !overcharged);
  }

  const carried = Boolean(entities.player.carriedHeal);
  if (force || carried !== hudCache.carriedHeal) {
    hudCache.carriedHeal = carried;
    if (healSlot) healSlot.classList.toggle('ready', carried);
    if (healCount) healCount.textContent = carried ? '1' : '0';
  }

  const wards = entities.player.wardKits ?? 0;
  if (force || wards !== hudCache.wardKits) {
    hudCache.wardKits = wards;
    if (wardSlot) wardSlot.classList.toggle('ready', wards > 0);
    if (wardCount) wardCount.textContent = String(wards);
  }

  const isRooted = Boolean(entities.player.rootedTimer > 0 && started && !gameOver && !paused && !introActive);
  if (force || isRooted !== hudCache.rooted) {
    hudCache.rooted = isRooted;
    if (rootedBanner) rootedBanner.classList.toggle('hidden', !isRooted);
  }

  const pState = entities.getPotionsState ? entities.getPotionsState() : null;
  if (pState) {
    const sig = potionSlotEls.map((s) => {
      const ps = pState[s.id];
      return `${ps ? ps.cooldown.toFixed(1) : 0}:${ps ? ps.charges : 0}`;
    }).join('|');
    if (force || sig !== hudCache.potionSig) {
      hudCache.potionSig = sig;
      for (const s of potionSlotEls) {
        const ps = pState[s.id];
        const cd = ps ? Math.max(0, ps.cooldown) : 0;
        const maxCd = ps ? Math.max(0.01, ps.maxCooldown) : 1;
        const charges = ps ? (ps.charges || 0) : 0;
        if (s.cdOverlay) {
          s.cdOverlay.style.height = cd > 0 ? `${Math.min(100, (cd / maxCd) * 100).toFixed(1)}%` : '0%';
        }
        if (s.cdText) {
          s.cdText.textContent = cd > 0 ? `${cd.toFixed(1)}s` : '';
        }
        if (s.chargeBadge) {
          if (charges > 0) {
            s.chargeBadge.textContent = `+${charges}`;
            s.chargeBadge.style.display = '';
          } else {
            s.chargeBadge.textContent = '';
            s.chargeBadge.style.display = 'none';
          }
        }
        s.el.classList.toggle('on-cooldown', cd > 0 && charges <= 0);
      }
    }
  }

  const yawDeg = Math.round((controls.cameraYaw * 180) / Math.PI);
  if (compassArrow && (force || yawDeg !== hudCache.yawDeg)) {
    hudCache.yawDeg = yawDeg;
    compassArrow.style.transform = `rotate(${yawDeg}deg)`;
  }

  // Portal needle pointing toward discovered exit portal relative to camera yaw
  if (portalNeedle) {
    if (minimap.isPortalDiscovered() && dungeon.exitPos && entities.player) {
      const dx = dungeon.exitPos.x - entities.player.x;
      const dz = dungeon.exitPos.z - entities.player.z;
      const worldAngle = Math.atan2(dx, -dz);
      const relDeg = ((worldAngle + controls.cameraYaw) * 180) / Math.PI;
      portalNeedle.style.transform = `rotate(${relDeg.toFixed(1)}deg)`;
      portalNeedle.classList.remove('hidden');
    } else {
      portalNeedle.classList.add('hidden');
    }
  }

  // Dash HUD cooldown fill pill
  if (dashPill && dashFill) {
    const ds = entities.getDashState?.() || null;
    if (ds) {
      const maxCd = Math.max(0.01, Number(ds.maxCooldown ?? ds.maxCd ?? 1.0));
      const cd = Math.max(0, Number(ds.cooldown ?? ds.cd ?? 0));
      const ready = ds.ready !== undefined ? Boolean(ds.ready) : cd <= 0.01;
      const frac = Number.isFinite(ds.fraction) ? Math.max(0, Math.min(1, ds.fraction)) : Math.max(0, Math.min(1, 1 - cd / maxCd));
      dashFill.style.width = `${Math.round(frac * 100)}%`;
      dashPill.classList.toggle('ready', ready);
    } else {
      dashFill.style.width = '100%';
      dashPill.classList.add('ready');
    }
  }
}

const _promptVec = new THREE.Vector3();
function updateInteractPrompt() {
  if (!activePrompt || !started || gameOver || paused || introActive || controls.uiBlocked || document.body.classList.contains('clean-capture')) {
    interactPrompt.classList.add('hidden');
    return;
  }
  const wp = activePrompt.worldPos;
  if (!wp) {
    interactPrompt.classList.add('hidden');
    return;
  }
  _promptVec.set(wp.x, (wp.y ?? 0) + 1.35, wp.z).project(camera);
  if (_promptVec.z > 1) {
    interactPrompt.classList.add('hidden');
    return;
  }
  const sx = (_promptVec.x * 0.5 + 0.5) * window.innerWidth;
  const sy = (-_promptVec.y * 0.5 + 0.5) * window.innerHeight;
  interactPrompt.style.left = `${Math.round(sx)}px`;
  interactPrompt.style.top = `${Math.round(sy)}px`;
  const isGp = Boolean(controls.isGamepadMode?.());
  if (interactKbd) interactKbd.textContent = isGp ? 'X' : 'F';
  const span = interactPrompt.querySelector('span');
  if (span && activePrompt.text) {
    let label = String(activePrompt.text).replace(/^\[F\]\s*/, '');
    if (isGp) label = label.replace(/^\/\s*Click\s*•\s*/, '');
    span.textContent = label;
  }
  interactPrompt.classList.remove('hidden');
}

const debugCtrl = attachDebugApi({
  scene,
  camera,
  renderer,
  assets,
  dungeon,
  entities,
  effects,
  controls,
  lighting,
  banter,
  voice,
  music,
  minimap,
  startGame,
  descendFloor,
  openAlchemyModal,
  exitToDesktop,
  quitToTitle,
  skipIntro: () => { if (introActive) finishIntro(); },
  setPause,
  openHelpTab,
  triggerVictory: (outcome = 'clean') => {
    showVictoryScreen(outcome);
    return true;
  },
  setFloor: (n) => {
    const fl = Math.max(1, parseInt(n, 10) || 1);
    currentFloor = fl;
    loadFloor(currentFloor, runBaseSeed);
    return { floor: currentFloor, seed: currentSeed, floorTheme: dungeon.layout?.floorTheme || null };
  },
  loadSeed: (seed) => {
    runBaseSeed = String(seed);
    currentFloor = 1;
    if (seedInput) seedInput.value = runBaseSeed;
    entities.resetStats();
    loadFloor(1, runBaseSeed);
    return currentSeed;
  },
  setCleanModeExtra: (flag) => {
    perfMonitor.setCleanCapture(flag);
    if (flag) {
      interactPrompt.classList.add('hidden');
      rootedBanner?.classList.add('hidden');
      exitOverlay?.classList.add('hidden');
      perfModal?.classList.add('hidden');
    }
    markRenderDirty(true);
    syncUiBlocked();
  },
  markRenderDirty,
  perfMonitor,
  openPerfModal,
  isPerfModalOpen,
  simulatePerfIssue: (code = 'sustained_low_fps') => {
    const report = perfMonitor.buildReport({
      code,
      title: 'Simulated Performance Issue',
      detail: `Manual simulation trigger (${code}).`,
    });
    openPerfModal(report);
    return report;
  },
  getStarted: () => started,
  getIntroActive: () => introActive,
  getPaused: () => paused,
  getModalPaused: () => isModalPaused(),
  getExitActive: () => Boolean(exitOverlay && !exitOverlay.classList.contains('hidden')),
  getRunBaseSeed: () => runBaseSeed,
  getSeed: () => currentSeed,
  getRoomSizeMode: () => normalizeRoomSizeMode(forcedRoomSizeMode ?? savedSettings.roomSizeMode),
  setRoomSizeMode: (mode, reload = false) => {
    const norm = normalizeRoomSizeMode(mode);
    forcedRoomSizeMode = null;
    savedSettings.roomSizeMode = norm;
    syncRoomSizeUi(norm);
    persistSettings();
    if (reload) {
      loadFloor(currentFloor || 1, runBaseSeed || currentSeed || makeRandomSeed());
    }
    return norm;
  },
  getPerfMetrics: () => ({ maxFrameMs: maxFrameDtMs, lastBreachFrameMs }),
  recordBreachFrameMs: (ms) => { lastBreachFrameMs = ms; },
  errorCount: () => errCount,
});

function onResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(computeEffectivePixelRatio(activeGraphicsQuality));
  renderer.setSize(w, h);
  composer.setSize(w, h);
  const scale = (GRAPHICS_PRESETS[activeGraphicsQuality] || GRAPHICS_PRESETS.high).scale;
  bloomPass.setSize(
    Math.max(1, Math.floor(w * 0.5 * scale)),
    Math.max(1, Math.floor(h * 0.5 * scale)),
  );
  markRenderDirty(true);
}
window.addEventListener('resize', onResize);

let lastTime = performance.now();
let elapsed = 0;
const camTarget = new THREE.Vector3();
const _introTarget = new THREE.Vector3();
const _focusPos = new THREE.Vector3();
const _frustum = new THREE.Frustum();
const _projScreenMat = new THREE.Matrix4();

function animate(now) {
  requestAnimationFrame(animate);
  const frameStart = performance.now();
  const modalPaused = isModalPaused();
  const simPaused = paused || modalPaused;
  const override = debugCtrl.getOverrideCam();
  const isTitleIdle = !started && !introActive && !override && !simPaused && !gameOver;

  // Throttle title screen diorama to ~15 FPS so it never burns GPU/CPU while idling
  if (isTitleIdle && now - lastTitleRenderNow < 66) {
    const idleDt = Math.min(0.05, (now - lastTime) / 1000);
    controls.update(idleDt);
    return;
  }

  // Respect user-selected FPS cap (30 / 60 / Uncapped) to reduce GPU heat & fan noise
  if (!isTitleIdle && !simPaused && activeFpsCap > 0) {
    const minIntervalMs = 1000 / activeFpsCap - 1.5;
    if (now - lastActiveRenderNow < minIntervalMs) {
      return;
    }
  }

  const rawDt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  if (isTitleIdle) lastTitleRenderNow = now;
  else if (!simPaused) lastActiveRenderNow = now;

  // Always poll gamepad & controls on executed frames
  controls.update(rawDt);

  const dt = simPaused ? 0 : (effects.hitstopTimer > 0 ? rawDt * 0.15 : rawDt);
  elapsed += simPaused ? 0 : rawDt;

  perfMonitor.setIdleThrottled(simPaused || isTitleIdle);

  if (simPaused) {
    recipePreview?.update(rawDt);
    updatePerfPill(now);
    updateDebugJson(now);
    if (!staticFrameRendered) {
      renderer.info.reset();
      if (debugCtrl.isWireframeMode()) {
        renderer.shadowMap.needsUpdate = false;
        renderer.render(scene, camera);
      } else {
        renderer.shadowMap.needsUpdate = shadowDirty;
        shadowDirty = false;
        composer.render();
      }
      staticFrameRendered = true;
    }
    return;
  }
  staticFrameRendered = false;

  if (damageFlashTimer > 0) {
    damageFlashTimer -= rawDt;
    if (damageFlashTimer <= 0 && damageVignette) {
      damageVignette.classList.remove('hit-crimson', 'hit-ff');
    }
  }

  if (toastTimer > 0 && !simPaused) {
    toastTimer -= rawDt;
    if (toastTimer <= 0) bannerToast.classList.add('hidden');
  }

  // Camera follow (debug preset > intro orbital pan > gameplay follow)
  if (entities.player) {
    _focusPos.set(entities.player.x, 0, entities.player.z);
  } else {
    _focusPos.set(0, 0, 0);
  }
  let activeCamTarget = camTarget;

  if (override) {
    camera.position.copy(override.pos);
    camera.lookAt(override.target);
    activeCamTarget = override.target;
  } else if (introActive) {
    introOrbitAngle += rawDt * 0.18;
    const radius = 19.5;
    const cx = Math.sin(introOrbitAngle) * radius * 0.72;
    const cz = Math.cos(introOrbitAngle) * radius * 0.56 + 3.5;
    _introTarget.set(Math.sin(introOrbitAngle * 0.6) * 3.5, 0.7, 0);
    camera.position.set(cx, 11.2, cz);
    camera.lookAt(_introTarget);
    activeCamTarget = _introTarget;
  } else {
    const shake = effects.getShakeOffset();
    const dist = controls.zoomDist;
    const hDist = Math.cos(controls.cameraPitch) * dist;
    const vDist = Math.sin(controls.cameraPitch) * dist;
    camTarget.lerp(_focusPos, 1 - Math.exp(-9 * rawDt));
    camera.position.set(
      camTarget.x + Math.sin(controls.cameraYaw) * hDist + shake.x,
      camTarget.y + vDist + shake.y,
      camTarget.z + Math.cos(controls.cameraYaw) * hDist,
    );
    camera.lookAt(camTarget.x, 0.55, camTarget.z);
    activeCamTarget = camTarget;
  }

  camera.updateMatrixWorld();
  _projScreenMat.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  _frustum.setFromProjectionMatrix(_projScreenMat);

  let phDungeon = 0;
  let phEntities = 0;
  let phEffects = 0;
  const tD = performance.now();
  dungeon.update(dt, elapsed, camera.position, activeCamTarget, _frustum);
  phDungeon = performance.now() - tD;
  if (started && !gameOver) {
    const tE = performance.now();
    const prevPx = entities.player ? entities.player.x : 0;
    const prevPz = entities.player ? entities.player.z : 0;
    entities.update(dt, elapsed, controls, camera, _frustum);
    if (dt > 0 && entities.player && entities.player.moving && entities.player.rootedTimer <= 0 && entities.player.dashTimer <= 0) {
      const moveDx = entities.player.x - prevPx;
      const moveDz = entities.player.z - prevPz;
      if (Math.hypot(moveDx, moveDz) > 0.002) {
        controls.applyWalkCameraTurn(moveDx / dt, moveDz / dt, dt);
      }
    }
    phEntities = performance.now() - tE;
  } else {
    entities.applyFrustumCulling?.(_frustum);
  }
  const tFx = performance.now();
  effects.update(dt, camera);
  phEffects = performance.now() - tFx;

  const tL = performance.now();
  lighting.update(activeCamTarget, elapsed, dungeon.torches, effects.flashPower, dungeon.crackedWalls);
  const phLighting = performance.now() - tL;

  // Portal proximity music + active-trap tension cue + once-per-floor banter
  const distToPortal = entities.player && dungeon.exitPos
    ? Math.hypot(entities.player.x - dungeon.exitPos.x, entities.player.z - dungeon.exitPos.z)
    : 999;
  const nearestTrap = (entities.player && entities.traps?.getNearestActiveTrap)
    ? entities.traps.getNearestActiveTrap(entities.player.x, entities.player.z)
    : null;
  const activeBossPhase = (entities.boss && !entities.boss.dead && entities.boss.spotted)
    ? (entities.boss.isFinalBoss ? (entities.boss.bossPhase || 1) : 1)
    : 0;
  music.setPaused(introActive || gameOver || !started);
  music.update(rawDt, distToPortal, nearestTrap, activeBossPhase);
  const ambState = (entities.player && entities.specialRooms?.getAmbienceState)
    ? entities.specialRooms.getAmbienceState(entities.player.x, entities.player.z)
    : null;
  audio.updateSpecialAmbience?.(ambState?.id || null, ambState?.intensity || 0, introActive || gameOver || !started);
  if (!portalBanterPlayed && started && !gameOver && !introActive && distToPortal < 12.5) {
    portalBanterPlayed = true;
    banter.trigger('portal_near', entities.player);
  }

  const tUi = performance.now();
  minimap.update(rawDt, dungeon.layout, entities, dungeon, controls);
  recipePreview?.update(rawDt);
  banter.update(dt, camera);
  updateInteractPrompt();
  if (started && !gameOver) updateHud(false);
  updatePerfPill(now);
  const phUi = performance.now() - tUi;

  const tR = performance.now();
  renderer.info.reset();
  if (debugCtrl.isWireframeMode()) {
    renderer.shadowMap.needsUpdate = false;
    renderer.render(scene, camera);
  } else {
    // Update shadow map at ~30 Hz (wall-clock, not frame-count) so Uncapped 144/165Hz monitors
    // don't burn GPU re-baking shadow maps 72-82 times/sec; still updates immediately when marked dirty.
    if (renderer.shadowMap.enabled && !isTitleIdle && now - lastShadowUpdateNow >= 33) {
      shadowDirty = true;
    }
    const doShadowUpdate = renderer.shadowMap.enabled && shadowDirty;
    renderer.shadowMap.needsUpdate = doShadowUpdate;
    if (doShadowUpdate) lastShadowUpdateNow = now;
    shadowDirty = false;
    composer.render();
  }
  const phRender = performance.now() - tR;

  updateDebugJson(now);

  perfMonitor.recordFrame(now, frameStart, {
    dungeon: phDungeon,
    entities: phEntities,
    effects: phEffects,
    lighting: phLighting,
    ui: phUi,
    render: phRender,
  });

  const frameMs = performance.now() - frameStart;
  frameCount++;
  if (frameCount > 4 && started && !paused && frameMs > maxFrameDtMs) {
    maxFrameDtMs = frameMs;
  }
}

(async function boot() {
  try {
    await assets.loadAll((frac, label) => {
      loadingBar.style.width = `${Math.round(frac * 100)}%`;
      loadingStatus.textContent = `Loading ${label}...`;
    }, renderer.capabilities.getMaxAnisotropy());
    const paramSeed = (urlParams.get('seed') || '').trim();
    const initialSeed = paramSeed || makeRandomSeed();
    const paramFloor = Math.max(1, parseInt(urlParams.get('floor') || '1', 10) || 1);
    const paramSpecial = (urlParams.get('special') || '').trim();
    forcedSpecialRoom = paramSpecial || null;
    const paramRooms = (urlParams.get('rooms') || urlParams.get('roomsize') || '').trim().toLowerCase();
    if (paramRooms === 'classic' || paramRooms === 'varied') {
      forcedRoomSizeMode = paramRooms;
      syncRoomSizeUi(forcedRoomSizeMode);
    }
    runBaseSeed = initialSeed;
    currentFloor = paramFloor;
    if (seedInput) seedInput.value = initialSeed;
    loadFloor(currentFloor, runBaseSeed, forcedSpecialRoom ? { forcedSpecialRoom } : null);
    loadingScreen.classList.add('hidden');

    const wantAutostart = urlParams.get('autostart') === '1';
    const wantSkipIntro = urlParams.get('skipintro') === '1';
    const wantClean = urlParams.get('clean') === '1';
    const paramCam = (urlParams.get('cam') || '').trim();
    const wantBreach = urlParams.get('breach') === '1';
    const wantBlastRoom = urlParams.get('blastroom') === '1';
    const wantOpenChest = urlParams.get('openchest') === '1';
    const wantNextFloor = urlParams.get('nextfloor') === '1';
    const wantTestGas = urlParams.get('testgas') === '1';
    const wantAlchemy = urlParams.get('alchemy') === '1';
    const wantRecipes = urlParams.get('recipes') === '1';
    const wantPause = urlParams.get('pause') === '1';
    const wantExit = urlParams.get('exit') === '1';
    const wantDebug = urlParams.get('debug') === '1';

    if (wantDebug) ensureDebugJsonEl();
    if (wantClean) window.__GAME_DEBUG__?.setCleanMode(true);

    if (wantAutostart) {
      if (wantSkipIntro) {
        if (chkSkipIntro) chkSkipIntro.checked = true;
        enterActiveGameplay();
      } else {
        startIntro();
      }
    } else if (!wantClean) {
      titleOverlay.classList.remove('hidden');
    }

    if (wantNextFloor) {
      descendFloor();
    }
    if (wantBreach) {
      lastBreachResult = window.__GAME_DEBUG__?.breachFirstSecretWall() || null;
    }
    if (wantBlastRoom) {
      window.__GAME_DEBUG__?.triggerRoomCollapse();
    }
    if (wantOpenChest) {
      window.__GAME_DEBUG__?.openNearestChest();
    }
    if (wantTestGas) {
      window.__GAME_DEBUG__?.throwGasTest();
    }
    if (wantAlchemy) {
      openAlchemyModal();
    }
    if (wantRecipes) {
      openHelpTab('recipes');
    }
    if (wantPause) {
      if (!started) enterActiveGameplay();
      setPause(true);
    }
    if (wantExit) {
      exitToDesktop();
    }
    if (paramCam) {
      window.__GAME_DEBUG__?.setCameraPreset(paramCam);
    }
    if (wantDebug) {
      lastDebugUpdate = 0;
      updateDebugJson(performance.now());
    }

    syncUiBlocked();
    requestAnimationFrame(animate);
  } catch (err) {
    console.error(err);
    errCount++;
    loadingStatus.textContent = `Failed to load assets: ${err.message}`;
  }
})();
