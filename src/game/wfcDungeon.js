/**
 * True Seeded Wave Function Collapse (WFC) Dungeon Generator
 * Classic mode: 6 x 4 macro modules (each 5 x 5 tiles -> 30 x 20 tiles at TILE_SIZE = 2.0m).
 * Varied mode:  7 x 5 macro modules (35 x 25 tiles) mixing smaller alcoves (2x2, 2x3, 3x2)
 *               and larger/merged grand halls (4x4 up to 7x6+).
 *
 * Socket grammar on module sides (N, E, S, W):
 *   - 'void'   : solid wall / negative space
 *   - 'open'   : walkable corridor / doorway opening at centered offset 2
 *   - 'secret' : sealed secret-vault doorway opening at centered offset 2 (wall_cracked)
 *
 * Guarantees via AC-3 constraint propagation + post-solve BFS validation (blocking 'secret' edges):
 *   1. playerSpawn reaches exitTile
 *   2. 1-2 SECRET_VAULT rooms attach to reachable cells via wall_cracked breach walls
 *   3. 1-2 VOLATILE_CHAMBER rooms with load-bearing keystones exist on every floor
 *   4. All 4 trap types ('spikes', 'flame', 'goo', 'pentagram') appear with staggered phases
 *   5. Exactly 1 healingPotion (>= 6 tiles from spawn) and exactly 1 goblin thief per floor
 *   6. Every goblin and the thief receive valid 2-4 tile walkable patrol waypoints
 *   7. Low cover blockers (2-4 sarcophagus, 2-4 brazier), 4-6 potionPickups, 2-3 Alchemy Stations
 */

const TILE_SIZE = 2.0;
const DEFAULT_GRID_W = 6;
const DEFAULT_GRID_H = 4;
const CELL_SIZE = 5;

const DIRS = [
  { key: 'N', dx: 0, dz: -1, opp: 'S' },
  { key: 'E', dx: 1, dz: 0, opp: 'W' },
  { key: 'S', dx: 0, dz: 1, opp: 'N' },
  { key: 'W', dx: -1, dz: 0, opp: 'E' },
];

const ROOM_NAMES_NORMAL = [
  'Goblin Brewery',
  'Urn Gallery',
  'Soot Foundry',
  'Cinder Pantry',
  'Mortar Cellar',
  'Bellows Hall',
  'Ash Repository',
  'Flask Cloister',
  'Clay Kiln Wing',
  'Tinker Nook',
];

const ROOM_NAMES_VOLATILE = [
  'Volatile Keystone Chamber',
  'Cracked Kiln Core',
  'Powder Fracture Hall',
  'Unstable Crucible',
];

const ROOM_NAMES_SECRET = [
  'Secret Vault',
  'Gilded Alcove',
  'Hidden Reliquary',
  'Alchemist Stash',
];

const ROOM_NAMES_SMALL = [
  'Tinker Alcove',
  'Kiln Cubby',
  'Mortar Nook',
  'Ash Closet',
  'Flask Pantry',
  'Glaze Cell',
];

const ROOM_NAMES_LARGE = [
  'Grand Foundry Hall',
  'Great Kiln Nave',
  'Soot Banquet Hall',
  'Colossal Crucible',
  'Vaulted Clay Arena',
  'Gilded Refectory',
];

const FLOOR_THEMES = [
  { id: 'terracotta', name: 'Terracotta Cellars', floorTint: 0xffffff, wallTint: 0xffffff, fogHex: 0x13111a },
  { id: 'sulfur', name: 'Sulfur Kilns', floorTint: 0xffe4c4, wallTint: 0xe8c4a0, fogHex: 0x1c1412 },
  { id: 'obsidian', name: 'Obsidian Vault', floorTint: 0xc8c2dc, wallTint: 0x9c96b2, fogHex: 0x100e1c },
];

const SOVEREIGN_THEME = {
  id: 'sovereign',
  name: 'The Sovereign Kiln',
  floorTint: 0xe2cfb4,
  wallTint: 0xc2a890,
  fogHex: 0x1b0f17,
};

export const SPECIAL_ROOM_TYPES = [
  'master_kiln',
  'wishing_well',
  'goblin_armory',
  'apothecary_greenhouse',
  'clockwork_chamber',
  'goblin_casino',
  'shattered_orrery',
  'sunken_floodgate',
];
export const SPECIAL_ROOM_NAMES = {
  master_kiln: 'The Master Kiln',
  wishing_well: 'The Wishing Well',
  goblin_armory: 'The Goblin Armory',
  apothecary_greenhouse: 'The Apothecary Greenhouse',
  clockwork_chamber: 'Clockwork Pendulum Chamber',
  goblin_casino: 'Goblin Casino',
  shattered_orrery: 'The Shattered Orrery',
  sunken_floodgate: 'The Sunken Floodgate',
};

/** Seeded mulberry32 PRNG */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Derive a deterministic per-floor seed string from a base run seed.
 * - Floor 1 returns the normalized base seed string.
 * - Floor N > 1 increments trailing digits if present (e.g. 'kiln-2410' -> 'kiln-2411',
 *   '3129080500' -> '3129080501'), or appends '-N' for pure word seeds ('alpha' -> 'alpha-2').
 */
export function incrementSeedForFloor(runSeed, floorNum = 1) {
  const f = Math.max(1, Math.floor(Number(floorNum) || 1));
  let base;
  if (runSeed === null || runSeed === undefined || String(runSeed).trim() === '') {
    base = String((Math.floor(Math.random() * 0xffffffff) ^ (Date.now() & 0xffffffff)) >>> 0);
  } else if (typeof runSeed === 'number' && Number.isFinite(runSeed)) {
    base = String(runSeed >>> 0);
  } else {
    base = String(runSeed).trim();
  }
  if (f === 1) return base;
  const delta = f - 1;
  const m = base.match(/^(.*?)(\d+)$/);
  if (m) {
    const prefix = m[1];
    const digits = m[2];
    const nextVal = BigInt(digits) + BigInt(delta);
    const padded = digits.startsWith('0') && digits.length > 1
      ? nextVal.toString().padStart(digits.length, '0')
      : nextVal.toString();
    return `${prefix}${padded}`;
  }
  return `${base}-${f}`;
}

function normalizeSeed(seed) {
  if (seed === null || seed === undefined || seed === '') {
    return (Math.floor(Math.random() * 0xffffffff) ^ (Date.now() & 0xffffffff)) >>> 0;
  }
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return (seed >>> 0);
  }
  const str = String(seed).trim();
  if (/^\d+$/.test(str)) {
    return (Number(str) >>> 0);
  }
  // FNV-1a 32-bit hash for arbitrary string seeds
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function rotateSockets(sockets, steps) {
  const order = ['N', 'E', 'S', 'W'];
  const out = { N: 'void', E: 'void', S: 'void', W: 'void' };
  for (let i = 0; i < 4; i++) {
    const src = order[i];
    const dst = order[(i + steps) & 3];
    out[dst] = sockets[src];
  }
  return out;
}

function socketSig(s) {
  return `${s.N}|${s.E}|${s.S}|${s.W}`;
}

/**
 * Build the complete set of rotated WFC module prototypes.
 * Includes VOID, CORRIDOR_I/L/T/X, CHAMBER_1/2S/2C/3/4, VOLATILE_CHAMBER,
 * SECRET_VAULT, and secret-door host variants so AC-3 natively solves 'secret' sockets.
 */
function buildPrototypes() {
  const raw = [
    // Negative space
    { base: 'VOID', kind: 'void', weight: 1.5, sockets: { N: 'void', E: 'void', S: 'void', W: 'void' } },

    // Corridors
    { base: 'CORRIDOR_I', kind: 'corridor', weight: 2.8, sockets: { N: 'open', E: 'void', S: 'open', W: 'void' } },
    { base: 'CORRIDOR_L', kind: 'corridor', weight: 2.6, sockets: { N: 'open', E: 'open', S: 'void', W: 'void' } },
    { base: 'CORRIDOR_T', kind: 'corridor', weight: 2.6, sockets: { N: 'open', E: 'open', S: 'open', W: 'void' } },
    { base: 'CORRIDOR_X', kind: 'corridor', weight: 1.8, sockets: { N: 'open', E: 'open', S: 'open', W: 'open' } },

    // Chambers
    { base: 'CHAMBER_1', kind: 'chamber', weight: 0.7, sockets: { N: 'open', E: 'void', S: 'void', W: 'void' } },
    { base: 'CHAMBER_2_STRAIGHT', kind: 'chamber', weight: 2.4, sockets: { N: 'open', E: 'void', S: 'open', W: 'void' } },
    { base: 'CHAMBER_2_CORNER', kind: 'chamber', weight: 2.4, sockets: { N: 'open', E: 'open', S: 'void', W: 'void' } },
    { base: 'CHAMBER_3', kind: 'chamber', weight: 2.5, sockets: { N: 'open', E: 'open', S: 'open', W: 'void' } },
    { base: 'CHAMBER_4', kind: 'chamber', weight: 1.7, sockets: { N: 'open', E: 'open', S: 'open', W: 'open' } },

    // Volatile destructible chambers (cracked floor + load-bearing keystones)
    { base: 'VOLATILE_2_STRAIGHT', kind: 'volatile', weight: 1.6, sockets: { N: 'open', E: 'void', S: 'open', W: 'void' } },
    { base: 'VOLATILE_2_CORNER', kind: 'volatile', weight: 1.6, sockets: { N: 'open', E: 'open', S: 'void', W: 'void' } },
    { base: 'VOLATILE_3', kind: 'volatile', weight: 1.9, sockets: { N: 'open', E: 'open', S: 'open', W: 'void' } },
    { base: 'VOLATILE_4', kind: 'volatile', weight: 1.1, sockets: { N: 'open', E: 'open', S: 'open', W: 'open' } },

    // Secret vault (strictly single 'secret' socket)
    { base: 'SECRET_VAULT', kind: 'secret', weight: 2.4, sockets: { N: 'void', E: 'void', S: 'secret', W: 'void' } },
  ];

  // Add secret-door host variants (replacing one 'void' socket with 'secret')
  const hostBases = [
    { base: 'CORRIDOR_T', kind: 'corridor', weight: 0.9, sockets: { N: 'open', E: 'open', S: 'open', W: 'secret' } },
    { base: 'CHAMBER_2_STRAIGHT', kind: 'chamber', weight: 1.1, sockets: { N: 'open', E: 'secret', S: 'open', W: 'void' } },
    { base: 'CHAMBER_2_CORNER', kind: 'chamber', weight: 1.1, sockets: { N: 'open', E: 'open', S: 'secret', W: 'void' } },
    { base: 'CHAMBER_3', kind: 'chamber', weight: 1.25, sockets: { N: 'open', E: 'open', S: 'open', W: 'secret' } },
    { base: 'VOLATILE_3', kind: 'volatile', weight: 0.65, sockets: { N: 'open', E: 'open', S: 'open', W: 'secret' } },
  ];
  raw.push(...hostBases);

  const protos = [];
  const seen = new Set();

  for (const def of raw) {
    for (let rot = 0; rot < 4; rot++) {
      const sockets = rotateSockets(def.sockets, rot);
      const sig = `${def.kind}:${def.base}:${socketSig(sockets)}`;
      if (seen.has(sig)) continue;
      seen.add(sig);
      const hasSecret = sockets.N === 'secret' || sockets.E === 'secret' || sockets.S === 'secret' || sockets.W === 'secret';
      const openCount = ['N', 'E', 'S', 'W'].filter((d) => sockets[d] === 'open').length;
      protos.push({
        id: protos.length,
        base: def.base,
        kind: def.kind,
        weight: def.weight,
        sockets,
        rot,
        hasSecret,
        openCount,
      });
    }
  }

  return protos;
}

const PROTOTYPES = buildPrototypes();
const ALL_PROTO_IDS = PROTOTYPES.map((p) => p.id);

function pickWeighted(ids, weights, rng) {
  let total = 0;
  for (let i = 0; i < ids.length; i++) total += weights[i];
  if (total <= 0) return ids[Math.floor(rng() * ids.length)];
  let r = rng() * total;
  for (let i = 0; i < ids.length; i++) {
    r -= weights[i];
    if (r <= 0) return ids[i];
  }
  return ids[ids.length - 1];
}

function cellIndex(gx, gz, gridW) {
  return gz * gridW + gx;
}

function tileKey(tx, tz) {
  return `${tx},${tz}`;
}

/**
 * AC-3 / BFS socket constraint propagation.
 * Returns false on contradiction (empty domain), true otherwise.
 */
function propagate(domains, startCells, gridW, gridH) {
  const queue = [...startCells];
  const inQueue = new Uint8Array(gridW * gridH);
  for (const idx of startCells) inQueue[idx] = 1;

  while (queue.length > 0) {
    const idx = queue.shift();
    inQueue[idx] = 0;
    const gx = idx % gridW;
    const gz = Math.floor(idx / gridW);
    const dom = domains[idx];
    if (dom.length === 0) return false;

    for (const d of DIRS) {
      const nx = gx + d.dx;
      const nz = gz + d.dz;
      if (nx < 0 || nx >= gridW || nz < 0 || nz >= gridH) continue;
      const nIdx = cellIndex(nx, nz, gridW);

      // Compute allowed socket types exposed by current cell in direction d.key
      let allowVoid = false;
      let allowOpen = false;
      let allowSecret = false;
      for (let i = 0; i < dom.length; i++) {
        const s = PROTOTYPES[dom[i]].sockets[d.key];
        if (s === 'void') allowVoid = true;
        else if (s === 'open') allowOpen = true;
        else if (s === 'secret') allowSecret = true;
      }

      const nDom = domains[nIdx];
      let changed = false;
      const filtered = [];
      for (let i = 0; i < nDom.length; i++) {
        const pid = nDom[i];
        const ns = PROTOTYPES[pid].sockets[d.opp];
        if (
          (ns === 'void' && allowVoid) ||
          (ns === 'open' && allowOpen) ||
          (ns === 'secret' && allowSecret)
        ) {
          filtered.push(pid);
        } else {
          changed = true;
        }
      }

      if (filtered.length === 0) return false;
      if (changed) {
        domains[nIdx] = filtered;
        if (!inQueue[nIdx]) {
          queue.push(nIdx);
          inQueue[nIdx] = 1;
        }
      }
    }
  }
  return true;
}

/**
 * Run a single WFC solve attempt on the macro grid.
 * Returns { grid, cleanSockets, entryPos, exitPos, reachable, keptSecrets, volatileCells } or null.
 */
function solveWfcOnce(rng, attempt, gridW, gridH, isVaried = false) {
  const entryGz = isVaried
    ? (1 + Math.floor(rng() * (gridH - 2)))
    : (rng() < 0.5 ? 1 : 2);
  const exitGz = isVaried
    ? (1 + Math.floor(rng() * (gridH - 2)))
    : (rng() < 0.5 ? 1 : 2);
  const entryIdx = cellIndex(0, entryGz, gridW);
  const exitIdx = cellIndex(gridW - 1, exitGz, gridW);

  // Initialize domains with outer border 'void' constraints
  const domains = new Array(gridW * gridH);
  for (let gz = 0; gz < gridH; gz++) {
    for (let gx = 0; gx < gridW; gx++) {
      const idx = cellIndex(gx, gz, gridW);
      domains[idx] = ALL_PROTO_IDS.filter((pid) => {
        const s = PROTOTYPES[pid].sockets;
        if (gz === 0 && s.N !== 'void') return false;
        if (gz === gridH - 1 && s.S !== 'void') return false;
        if (gx === 0 && s.W !== 'void') return false;
        if (gx === gridW - 1 && s.E !== 'void') return false;
        return true;
      });
    }
  }

  // Anchor Entry Antechamber (west edge, open East, non-secret, non-volatile)
  domains[entryIdx] = domains[entryIdx].filter((pid) => {
    const p = PROTOTYPES[pid];
    return p.kind === 'chamber' && !p.hasSecret && p.sockets.E === 'open' && p.openCount >= 1 && p.openCount <= 3;
  });

  // Anchor Exit Sanctum (east edge, open West, non-secret, non-volatile)
  domains[exitIdx] = domains[exitIdx].filter((pid) => {
    const p = PROTOTYPES[pid];
    return p.kind === 'chamber' && !p.hasSecret && p.sockets.W === 'open' && p.openCount >= 1 && p.openCount <= 3;
  });

  const initialChanged = [entryIdx, exitIdx];

  // After several unlucky pure-random attempts, add a soft interior anchor for 1 volatile chamber
  if (attempt >= 12) {
    const vx = isVaried
      ? (2 + Math.floor(rng() * Math.max(1, gridW - 4)))
      : (2 + Math.floor(rng() * 2)); // column 2 or 3
    const vz = isVaried
      ? (1 + Math.floor(rng() * Math.max(1, gridH - 2)))
      : (1 + Math.floor(rng() * 2)); // row 1 or 2
    const vIdx = cellIndex(vx, vz, gridW);
    const vFiltered = domains[vIdx].filter((pid) => PROTOTYPES[pid].kind === 'volatile');
    if (vFiltered.length > 0) {
      domains[vIdx] = vFiltered;
      initialChanged.push(vIdx);
    }
  }

  if (attempt >= 20) {
    // Also seed a secret vault along the top/bottom border adjacent to the interior
    const sx = 1 + Math.floor(rng() * (gridW - 2));
    const sz = rng() < 0.5 ? 0 : gridH - 1;
    const sIdx = cellIndex(sx, sz, gridW);
    const inward = sz === 0 ? 'S' : 'N';
    const sFiltered = domains[sIdx].filter((pid) => PROTOTYPES[pid].kind === 'secret' && PROTOTYPES[pid].sockets[inward] === 'secret');
    if (sFiltered.length > 0) {
      domains[sIdx] = sFiltered;
      initialChanged.push(sIdx);
    }
  }

  if (!propagate(domains, initialChanged, gridW, gridH)) return null;

  // Collapse loop: minimum-entropy cell selection + weighted draw + AC-3 propagation
  let volatileSoFar = 0;
  let secretSoFar = 0;
  const maxSteps = gridW * gridH + 4;

  for (let step = 0; step < maxSteps; step++) {
    let bestIdx = -1;
    let bestEntropy = Infinity;

    for (let idx = 0; idx < domains.length; idx++) {
      const len = domains[idx].length;
      if (len === 0) return null;
      if (len === 1) continue;
      const entropy = len + rng() * 0.25;
      if (entropy < bestEntropy) {
        bestEntropy = entropy;
        bestIdx = idx;
      }
    }

    if (bestIdx === -1) break; // Fully collapsed!

    const dom = domains[bestIdx];
    const weights = dom.map((pid) => {
      const p = PROTOTYPES[pid];
      let w = p.weight;
      if (isVaried && p.kind === 'chamber') {
        w *= 1.35;
      }
      if (p.kind === 'volatile') {
        if (volatileSoFar === 0) w *= 2.4;
        else if (volatileSoFar === 1) w *= 1.1;
        else w *= 0.2;
      }
      if (p.kind === 'secret') {
        if (secretSoFar === 0) w *= 2.8;
        else if (secretSoFar === 1) w *= 1.3;
        else w *= 0.05;
      }
      if (p.hasSecret && p.kind !== 'secret') {
        if (secretSoFar >= 2) w *= 0.05;
        else if (secretSoFar === 0) w *= 1.9;
      }
      if (p.kind === 'void') {
        // Keep central columns lively and connected
        const gx = bestIdx % gridW;
        if (gx >= 1 && gx <= gridW - 2) w *= isVaried ? 0.35 : 0.45;
      }
      return w;
    });

    const chosen = pickWeighted(dom, weights, rng);
    domains[bestIdx] = [chosen];
    const cp = PROTOTYPES[chosen];
    if (cp.kind === 'volatile') volatileSoFar++;
    if (cp.kind === 'secret') secretSoFar++;

    if (!propagate(domains, [bestIdx], gridW, gridH)) return null;
  }

  // Extract collapsed macro grid
  const grid = new Array(gridH);
  for (let gz = 0; gz < gridH; gz++) {
    grid[gz] = new Array(gridW);
    for (let gx = 0; gx < gridW; gx++) {
      grid[gz][gx] = PROTOTYPES[domains[cellIndex(gx, gz, gridW)][0]];
    }
  }

  // Validate reachability via BFS across ONLY 'open' edges (blocking 'secret' edges!)
  const reachable = new Set();
  const q = [{ gx: 0, gz: entryGz }];
  reachable.add(cellIndex(0, entryGz, gridW));
  while (q.length > 0) {
    const { gx, gz } = q.shift();
    const cell = grid[gz][gx];
    for (const d of DIRS) {
      if (cell.sockets[d.key] !== 'open') continue;
      const nx = gx + d.dx;
      const nz = gz + d.dz;
      if (nx < 0 || nx >= gridW || nz < 0 || nz >= gridH) continue;
      const nIdx = cellIndex(nx, nz, gridW);
      if (reachable.has(nIdx)) continue;
      const nCell = grid[nz][nx];
      if (nCell.kind === 'void' || nCell.kind === 'secret') continue;
      if (nCell.sockets[d.opp] !== 'open') continue;
      reachable.add(nIdx);
      q.push({ gx: nx, gz: nz });
    }
  }

  if (!reachable.has(exitIdx)) return null;
  if (reachable.size < (isVaried ? 12 : 7)) return null;

  // Count reachable volatile chambers and secret vaults attached to reachable cells
  const volatileCells = [];
  const attachedSecrets = [];
  let normalChamberCount = 0;
  let hasMergeablePair = false;
  for (let gz = 0; gz < gridH; gz++) {
    for (let gx = 0; gx < gridW; gx++) {
      const idx = cellIndex(gx, gz, gridW);
      const cell = grid[gz][gx];
      const isEntryOrExit = idx === entryIdx || idx === exitIdx;
      if (cell.kind === 'volatile' && reachable.has(idx)) {
        volatileCells.push({ gx, gz });
      }
      if (cell.kind === 'chamber' && reachable.has(idx) && !isEntryOrExit) {
        normalChamberCount++;
      }
      if (
        isVaried &&
        !hasMergeablePair &&
        reachable.has(idx) &&
        !isEntryOrExit &&
        cell.kind !== 'void' &&
        cell.kind !== 'secret'
      ) {
        for (const d of [DIRS[1], DIRS[2]]) {
          if (cell.sockets[d.key] !== 'open') continue;
          const nx = gx + d.dx;
          const nz = gz + d.dz;
          if (nx < 0 || nx >= gridW || nz < 0 || nz >= gridH) continue;
          const nIdx = cellIndex(nx, nz, gridW);
          if (!reachable.has(nIdx) || nIdx === entryIdx || nIdx === exitIdx) continue;
          const nCell = grid[nz][nx];
          if (nCell.kind === 'void' || nCell.kind === 'secret') continue;
          if (nCell.sockets[d.opp] !== 'open') continue;
          if (
            cell.kind === 'chamber' || cell.kind === 'volatile' ||
            nCell.kind === 'chamber' || nCell.kind === 'volatile'
          ) {
            hasMergeablePair = true;
            break;
          }
        }
      }
      if (cell.kind === 'secret') {
        for (const d of DIRS) {
          if (cell.sockets[d.key] !== 'secret') continue;
          const hx = gx + d.dx;
          const hz = gz + d.dz;
          if (hx < 0 || hx >= gridW || hz < 0 || hz >= gridH) continue;
          const hIdx = cellIndex(hx, hz, gridW);
          if (reachable.has(hIdx) && grid[hz][hx].sockets[d.opp] === 'secret') {
            attachedSecrets.push({ gx, gz, hostGx: hx, hostGz: hz, dirToHost: d });
            break;
          }
        }
      }
    }
  }

  if (volatileCells.length < 1) return null;
  if (attachedSecrets.length < 1) return null;
  if (isVaried && (normalChamberCount < 4 || !hasMergeablePair)) return null;

  // Cap kept secret vaults at 2 (prefer variety) and keep all reachable non-secret cells
  const keptSecrets = attachedSecrets.slice(0, 2);
  const keptSecretSet = new Set(keptSecrets.map((s) => cellIndex(s.gx, s.gz, gridW)));

  // Prune unreachable island cells and unkept secret vaults to VOID cleanly
  const voidProto = PROTOTYPES.find((p) => p.kind === 'void');
  for (let gz = 0; gz < gridH; gz++) {
    for (let gx = 0; gx < gridW; gx++) {
      const idx = cellIndex(gx, gz, gridW);
      if (!reachable.has(idx) && !keptSecretSet.has(idx)) {
        grid[gz][gx] = voidProto;
      }
    }
  }

  // Ensure sockets referencing pruned cells are treated as 'void'
  const cleanSockets = new Array(gridH);
  for (let gz = 0; gz < gridH; gz++) {
    cleanSockets[gz] = new Array(gridW);
    for (let gx = 0; gx < gridW; gx++) {
      const src = grid[gz][gx].sockets;
      const s = { ...src };
      for (const d of DIRS) {
        const nx = gx + d.dx;
        const nz = gz + d.dz;
        if (nx < 0 || nx >= gridW || nz < 0 || nz >= gridH || grid[nz][nx].kind === 'void') {
          s[d.key] = 'void';
        }
      }
      cleanSockets[gz][gx] = s;
    }
  }

  return {
    grid,
    cleanSockets,
    entryPos: { gx: 0, gz: entryGz },
    exitPos: { gx: gridW - 1, gz: exitGz },
    reachable,
    keptSecrets,
    volatileCells,
  };
}

/**
 * Deterministic fallback builder used only if all random WFC attempts hit contradictions
 * (practically never needed, guarantees 100% uptime for any seed).
 */
function buildDeterministicFallback(rng, gridW = DEFAULT_GRID_W, gridH = DEFAULT_GRID_H) {
  const voidProto = PROTOTYPES.find((p) => p.kind === 'void');
  const findProto = (kind, req) =>
    PROTOTYPES.find((p) =>
      p.kind === kind &&
      DIRS.every((d) => p.sockets[d.key] === (req[d.key] || 'void'))
    ) || PROTOTYPES.find((p) => p.kind === kind);

  const grid = Array.from({ length: gridH }, () => Array(gridW).fill(voidProto));

  if (gridW >= 7 && gridH >= 5) {
    const entryGz = 2;
    const exitGz = 2;
    grid[2][0] = findProto('chamber', { E: 'open' });
    grid[2][1] = findProto('chamber', { W: 'open', E: 'open', N: 'open', S: 'open' });
    grid[1][1] = findProto('chamber', { S: 'open', E: 'open' });
    grid[3][1] = findProto('chamber', { N: 'open', E: 'open' });

    // 2x2 connected cluster in columns 2..3, rows 1..2 with secret vault above (2,1)
    grid[0][2] = findProto('secret', { S: 'secret' });
    grid[1][2] = findProto('chamber', { W: 'open', E: 'open', S: 'open', N: 'secret' });
    grid[1][3] = findProto('chamber', { W: 'open', S: 'open', E: 'open' });
    grid[2][2] = findProto('chamber', { W: 'open', E: 'open', N: 'open', S: 'open' });
    grid[2][3] = findProto('volatile', { W: 'open', N: 'open', E: 'open', S: 'open' });

    grid[3][2] = findProto('chamber', { W: 'open', N: 'open', E: 'open' });
    grid[3][3] = findProto('corridor', { W: 'open', N: 'open', E: 'open' });

    grid[1][4] = findProto('corridor', { W: 'open', E: 'open', S: 'open' });
    grid[2][4] = findProto('chamber', { W: 'open', E: 'open', N: 'open', S: 'open' });
    grid[3][4] = findProto('chamber', { W: 'open', N: 'open', E: 'open' });

    grid[1][5] = findProto('chamber', { W: 'open', S: 'open' });
    grid[2][5] = findProto('corridor', { W: 'open', E: 'open', N: 'open', S: 'open' });
    grid[3][5] = findProto('chamber', { W: 'open', N: 'open' });

    grid[2][6] = findProto('chamber', { W: 'open' });

    const cleanSockets = grid.map((row) => row.map((cell) => ({ ...cell.sockets })));
    const reachable = new Set();
    for (let gz = 0; gz < gridH; gz++) {
      for (let gx = 0; gx < gridW; gx++) {
        if (grid[gz][gx].kind !== 'void' && grid[gz][gx].kind !== 'secret') {
          reachable.add(cellIndex(gx, gz, gridW));
        }
      }
    }
    return {
      grid,
      cleanSockets,
      entryPos: { gx: 0, gz: entryGz },
      exitPos: { gx: 6, gz: exitGz },
      reachable,
      keptSecrets: [{ gx: 2, gz: 0, hostGx: 2, hostGz: 1, dirToHost: DIRS[2] }],
      volatileCells: [{ gx: 3, gz: 2 }],
    };
  }

  const entryGz = rng() < 0.5 ? 1 : 2;
  const exitGz = entryGz === 1 ? 2 : 1;

  // Classic snaking dungeon across 6 x 4 with 1 volatile chamber and 1 secret vault
  grid[entryGz][0] = findProto('chamber', { E: 'open' });
  grid[entryGz][1] = findProto('chamber', { W: 'open', E: 'open', S: entryGz === 1 ? 'open' : 'void', N: entryGz === 2 ? 'open' : 'void' });
  grid[entryGz][2] = findProto('volatile', { W: 'open', E: 'open', N: entryGz === 1 ? 'secret' : 'void', S: entryGz === 2 ? 'secret' : 'void' });
  const secretGz = entryGz === 1 ? 0 : 3;
  grid[secretGz][2] = findProto('secret', { S: entryGz === 1 ? 'secret' : 'void', N: entryGz === 2 ? 'secret' : 'void' });
  grid[entryGz][3] = findProto('corridor', { W: 'open', E: 'open', S: entryGz === 1 ? 'open' : 'void', N: entryGz === 2 ? 'open' : 'void' });
  grid[exitGz][1] = findProto('corridor', { N: entryGz === 1 ? 'open' : 'void', S: entryGz === 2 ? 'open' : 'void', E: 'open' });
  grid[exitGz][2] = findProto('chamber', { W: 'open', E: 'open' });
  grid[exitGz][3] = findProto('corridor', { W: 'open', E: 'open', N: entryGz === 1 ? 'open' : 'void', S: entryGz === 2 ? 'open' : 'void' });
  grid[entryGz][4] = findProto('corridor', { W: 'open', S: entryGz === 1 ? 'open' : 'void', N: entryGz === 2 ? 'open' : 'void' });
  grid[exitGz][4] = findProto('chamber', { W: 'open', E: 'open', N: entryGz === 1 ? 'open' : 'void', S: entryGz === 2 ? 'open' : 'void' });
  grid[exitGz][5] = findProto('chamber', { W: 'open' });

  const cleanSockets = grid.map((row) => row.map((cell) => ({ ...cell.sockets })));
  const reachable = new Set();
  for (let gz = 0; gz < gridH; gz++) {
    for (let gx = 0; gx < gridW; gx++) {
      if (grid[gz][gx].kind !== 'void' && grid[gz][gx].kind !== 'secret') {
        reachable.add(cellIndex(gx, gz, gridW));
      }
    }
  }
  const dirToHost = entryGz === 1 ? DIRS[2] : DIRS[0]; // S or N
  return {
    grid,
    cleanSockets,
    entryPos: { gx: 0, gz: entryGz },
    exitPos: { gx: 5, gz: exitGz },
    reachable,
    keptSecrets: [{ gx: 2, gz: secretGz, hostGx: 2, hostGz: entryGz, dirToHost }],
    volatileCells: [{ gx: 2, gz: entryGz }],
  };
}

/**
 * Tile-level BFS returning Map<"tx,tz", distance> from start tile.
 */
function bfsTileDistances(tiles, startTx, startTz, blockedSet, W, H) {
  const dist = new Map();
  const sx = Math.round(startTx);
  const sz = Math.round(startTz);
  if (sz < 0 || sz >= H || sx < 0 || sx >= W || tiles[sz][sx] === 0) return dist;
  const startKey = tileKey(sx, sz);
  dist.set(startKey, 0);
  const q = [{ tx: sx, tz: sz, d: 0 }];
  while (q.length > 0) {
    const cur = q.shift();
    for (const d of DIRS) {
      const nx = cur.tx + d.dx;
      const nz = cur.tz + d.dz;
      if (nx < 0 || nx >= W || nz < 0 || nz >= H) continue;
      if (tiles[nz][nx] === 0) continue;
      const k = tileKey(nx, nz);
      if (dist.has(k) || (blockedSet && blockedSet.has(k))) continue;
      dist.set(k, cur.d + 1);
      q.push({ tx: nx, tz: nz, d: cur.d + 1 });
    }
  }
  return dist;
}

/**
 * Carve a single corridor macro cell into tiles (and optionally mark ownerGrid with -1).
 */
function carveCorridorCell(tiles, ownerGrid, ox, oz, cell, socks) {
  const mark = (tz, tx, val) => {
    tiles[tz][tx] = val;
    if (ownerGrid) ownerGrid[tz][tx] = -1;
  };
  mark(oz + 2, ox + 2, 1);
  if (cell.openCount >= 3) {
    for (const d of DIRS) {
      if (socks[d.key] === 'open' || socks[d.key] === 'secret') {
        mark(oz + 2 + d.dz, ox + 2 + d.dx, 1);
      }
    }
    if (cell.openCount === 4) {
      for (let dz = 1; dz <= 3; dz++) {
        for (let dx = 1; dx <= 3; dx++) {
          mark(oz + dz, ox + dx, 1);
        }
      }
    }
  }
  for (const d of DIRS) {
    if (socks[d.key] === 'void') continue;
    const armType = socks[d.key] === 'secret' ? 2 : 1;
    mark(oz + 2 + d.dz, ox + 2 + d.dx, armType);
    mark(oz + 2 + d.dz * 2, ox + 2 + d.dx * 2, armType);
  }
}

/**
 * Plan varied room footprints across the macro grid:
 *   Phase A: Multi-cell merged Grand Halls (2x2) & Long Halls (2x1 / 1x2)
 *   Phase B: Single-cell rooms with guaranteed compact alcoves (2x2, 2x3, 3x2)
 *   Phase C: 8-neighbor halo-guarded expansion into void space without touching corridors/necks/rooms
 */
function planVariedRooms(grid, cleanSockets, entryPos, exitPos, reachable, keptSecrets, gridW, gridH, W, H, rng) {
  const isEntryCell = (gx, gz) => gx === entryPos.gx && gz === entryPos.gz;
  const isExitCell = (gx, gz) => gx === exitPos.gx && gz === exitPos.gz;

  const mergedCellSet = new Set();
  const plans = [];

  const isCellMergeable = (gx, gz) => {
    if (gx < 0 || gx >= gridW || gz < 0 || gz >= gridH) return false;
    const idx = cellIndex(gx, gz, gridW);
    if (!reachable.has(idx) || mergedCellSet.has(idx)) return false;
    if (isEntryCell(gx, gz) || isExitCell(gx, gz)) return false;
    const k = grid[gz][gx].kind;
    return k !== 'void' && k !== 'secret';
  };

  const areCellsInternallyConnected = (cells) => {
    if (cells.length <= 1) return true;
    const memberSet = new Set(cells.map((c) => cellIndex(c.gx, c.gz, gridW)));
    const seen = new Set([cellIndex(cells[0].gx, cells[0].gz, gridW)]);
    const q = [cells[0]];
    while (q.length > 0) {
      const cur = q.shift();
      for (const d of DIRS) {
        if (cleanSockets[cur.gz][cur.gx][d.key] !== 'open') continue;
        const nx = cur.gx + d.dx;
        const nz = cur.gz + d.dz;
        if (nx < 0 || nx >= gridW || nz < 0 || nz >= gridH) continue;
        const nIdx = cellIndex(nx, nz, gridW);
        if (!memberSet.has(nIdx) || seen.has(nIdx)) continue;
        if (cleanSockets[nz][nx][d.opp] !== 'open') continue;
        seen.add(nIdx);
        q.push({ gx: nx, gz: nz });
      }
    }
    return seen.size === cells.length;
  };

  const wouldPreserveQuotas = (candidateCells, existingPlans) => {
    const candIdxSet = new Set(candidateCells.map((c) => cellIndex(c.gx, c.gz, gridW)));
    let remNormalChambers = 0;
    for (let gz = 0; gz < gridH; gz++) {
      for (let gx = 0; gx < gridW; gx++) {
        const idx = cellIndex(gx, gz, gridW);
        if (!reachable.has(idx) || mergedCellSet.has(idx) || candIdxSet.has(idx)) continue;
        if (isEntryCell(gx, gz) || isExitCell(gx, gz)) continue;
        if (grid[gz][gx].kind === 'chamber') remNormalChambers++;
      }
    }
    const candHasVolatile = candidateCells.some((c) => grid[c.gz][c.gx].kind === 'volatile');
    let mergedNonVolatileCount = existingPlans.filter((p) => !p.destructible).length;
    if (!candHasVolatile) mergedNonVolatileCount++;

    // Must keep at least 1 >=3x3 non-volatile Special Room candidate
    if (remNormalChambers + mergedNonVolatileCount < 1) return false;
    // Must leave at least 2 shrinkable single-cell rooms for smaller alcoves
    const shrinkableLeft = keptSecrets.length + remNormalChambers - (mergedNonVolatileCount === 0 ? 1 : 0);
    return shrinkableLeft >= 2;
  };

  // Phase A1: Try 1 2x2 Grand Hall merge
  const quadCandidates = [];
  for (let gz = 0; gz < gridH - 1; gz++) {
    for (let gx = 0; gx < gridW - 1; gx++) {
      const cells = [
        { gx, gz },
        { gx: gx + 1, gz },
        { gx, gz: gz + 1 },
        { gx: gx + 1, gz: gz + 1 },
      ];
      if (!cells.every((c) => isCellMergeable(c.gx, c.gz))) continue;
      if (!cells.some((c) => {
        const k = grid[c.gz][c.gx].kind;
        return k === 'chamber' || k === 'volatile';
      })) continue;
      if (!areCellsInternallyConnected(cells)) continue;
      quadCandidates.push({ gx, gz, cells });
    }
  }
  shuffleInPlace(quadCandidates, rng);

  let has2x2 = false;
  for (const qc of quadCandidates) {
    if (!wouldPreserveQuotas(qc.cells, plans)) continue;
    let leftPad = rng() < 0.5 ? 1 : 0;
    let rightPad = rng() < 0.5 ? 1 : 0;
    let topPad = rng() < 0.5 ? 1 : 0;
    let botPad = rng() < 0.5 ? 1 : 0;
    if (leftPad && rightPad && topPad && botPad) {
      const flip = Math.floor(rng() * 4);
      if (flip === 0) leftPad = 0;
      else if (flip === 1) rightPad = 0;
      else if (flip === 2) topPad = 0;
      else botPad = 0;
    }
    const x0 = qc.gx * CELL_SIZE + (leftPad ? 1 : 2);
    const x1 = (qc.gx + 1) * CELL_SIZE + (rightPad ? 3 : 2);
    const z0 = qc.gz * CELL_SIZE + (topPad ? 1 : 2);
    const z1 = (qc.gz + 1) * CELL_SIZE + (botPad ? 3 : 2);
    const destructible = qc.cells.some((c) => grid[c.gz][c.gx].kind === 'volatile');
    plans.push({
      id: 0,
      cells: qc.cells,
      x0, x1, z0, z1,
      kind: destructible ? 'volatile' : 'chamber',
      destructible,
      secret: false,
      isEntry: false,
      isExit: false,
      merged: true,
      allowExpand: false,
      isShrunk: false,
      expandAxis: null,
    });
    for (const c of qc.cells) mergedCellSet.add(cellIndex(c.gx, c.gz, gridW));
    has2x2 = true;
    break;
  }

  // Phase A2: Try 1-2 2x1 / 1x2 Long Hall merges
  const pairCandidates = [];
  for (let gz = 0; gz < gridH; gz++) {
    for (let gx = 0; gx < gridW; gx++) {
      if (!isCellMergeable(gx, gz)) continue;
      for (const d of [DIRS[1], DIRS[2]]) {
        const nx = gx + d.dx;
        const nz = gz + d.dz;
        if (!isCellMergeable(nx, nz)) continue;
        const cells = [{ gx, gz }, { gx: nx, gz: nz }];
        if (!cells.some((c) => {
          const k = grid[c.gz][c.gx].kind;
          return k === 'chamber' || k === 'volatile';
        })) continue;
        if (!areCellsInternallyConnected(cells)) continue;
        pairCandidates.push({ cells, horiz: d.key === 'E' });
      }
    }
  }
  shuffleInPlace(pairCandidates, rng);

  const targetPairs = has2x2 ? (rng() < 0.5 ? 1 : 2) : 2;
  let mergedPairs = 0;
  for (const pc of pairCandidates) {
    if (mergedPairs >= targetPairs) break;
    if (!pc.cells.every((c) => isCellMergeable(c.gx, c.gz))) continue;
    if (!wouldPreserveQuotas(pc.cells, plans)) continue;
    const c0 = pc.cells[0];
    const c1 = pc.cells[1];
    let x0, x1, z0, z1;
    if (pc.horiz) {
      const leftPad = rng() < 0.5 ? 1 : 0;
      const rightPad = rng() < 0.5 ? 1 : 0;
      x0 = c0.gx * CELL_SIZE + (leftPad ? 1 : 2);
      x1 = c1.gx * CELL_SIZE + (rightPad ? 3 : 2);
      z0 = c0.gz * CELL_SIZE + 1;
      z1 = c0.gz * CELL_SIZE + 3;
    } else {
      const topPad = rng() < 0.5 ? 1 : 0;
      const botPad = rng() < 0.5 ? 1 : 0;
      x0 = c0.gx * CELL_SIZE + 1;
      x1 = c0.gx * CELL_SIZE + 3;
      z0 = c0.gz * CELL_SIZE + (topPad ? 1 : 2);
      z1 = c1.gz * CELL_SIZE + (botPad ? 3 : 2);
    }
    const destructible = pc.cells.some((c) => grid[c.gz][c.gx].kind === 'volatile');
    plans.push({
      id: 0,
      cells: pc.cells,
      x0, x1, z0, z1,
      kind: destructible ? 'volatile' : 'chamber',
      destructible,
      secret: false,
      isEntry: false,
      isExit: false,
      merged: true,
      allowExpand: true,
      isShrunk: false,
      expandAxis: pc.horiz ? 'ns' : 'ew',
    });
    for (const c of pc.cells) mergedCellSet.add(cellIndex(c.gx, c.gz, gridW));
    mergedPairs++;
  }

  // Phase B: Single-cell rooms & guaranteed compact rooms (2x2, 2x3, 3x2)
  for (let gz = 0; gz < gridH; gz++) {
    for (let gx = 0; gx < gridW; gx++) {
      const idx = cellIndex(gx, gz, gridW);
      if (mergedCellSet.has(idx)) continue;
      const cell = grid[gz][gx];
      if (cell.kind === 'void' || cell.kind === 'corridor') continue;
      const ox = gx * CELL_SIZE;
      const oz = gz * CELL_SIZE;
      plans.push({
        id: 0,
        cells: [{ gx, gz }],
        x0: ox + 1,
        x1: ox + 3,
        z0: oz + 1,
        z1: oz + 3,
        kind: cell.kind,
        destructible: cell.kind === 'volatile',
        secret: cell.kind === 'secret',
        isEntry: isEntryCell(gx, gz),
        isExit: isExitCell(gx, gz),
        merged: false,
        allowExpand: true,
        isShrunk: false,
        expandAxis: 'both',
      });
    }
  }

  const shrinkable = plans.filter((p) => !p.merged && (p.secret || (!p.isEntry && !p.isExit && !p.destructible)));
  const hasMergedNonVolatile = plans.some((p) => p.merged && !p.destructible);
  if (!hasMergedNonVolatile) {
    const reserveIdx = shrinkable.findIndex((p) => !p.secret);
    if (reserveIdx !== -1) shrinkable.splice(reserveIdx, 1);
  }
  shuffleInPlace(shrinkable, rng);

  const targetSmall = Math.min(shrinkable.length, Math.max(2, Math.round(shrinkable.length * 0.55)));
  const extraShapes = ['2x2', '2x2', '2x3', '3x2'];
  for (let i = 0; i < targetSmall; i++) {
    const p = shrinkable[i];
    const ox = p.cells[0].gx * CELL_SIZE;
    const oz = p.cells[0].gz * CELL_SIZE;
    let shape;
    if (i === 0) shape = '2x2';
    else if (i === 1) shape = rng() < 0.5 ? '2x3' : '3x2';
    else shape = extraShapes[Math.floor(rng() * extraShapes.length)];

    if (shape === '2x2') {
      const dx0 = rng() < 0.5 ? 1 : 2;
      const dz0 = rng() < 0.5 ? 1 : 2;
      p.x0 = ox + dx0;
      p.x1 = ox + dx0 + 1;
      p.z0 = oz + dz0;
      p.z1 = oz + dz0 + 1;
    } else if (shape === '2x3') {
      const dx0 = rng() < 0.5 ? 1 : 2;
      p.x0 = ox + dx0;
      p.x1 = ox + dx0 + 1;
      p.z0 = oz + 1;
      p.z1 = oz + 3;
    } else {
      const dz0 = rng() < 0.5 ? 1 : 2;
      p.x0 = ox + 1;
      p.x1 = ox + 3;
      p.z0 = oz + dz0;
      p.z1 = oz + dz0 + 1;
    }
    p.isShrunk = true;
    p.allowExpand = false;
  }

  // Phase C: 8-neighbor halo-guarded expansion into void space
  const ownerGrid = Array.from({ length: H }, () => new Int16Array(W));
  const dummyTiles = Array.from({ length: H }, () => new Uint8Array(W));

  for (let gz = 0; gz < gridH; gz++) {
    for (let gx = 0; gx < gridW; gx++) {
      const idx = cellIndex(gx, gz, gridW);
      if (mergedCellSet.has(idx)) continue;
      const cell = grid[gz][gx];
      if (cell.kind !== 'corridor') continue;
      carveCorridorCell(dummyTiles, ownerGrid, gx * CELL_SIZE, gz * CELL_SIZE, cell, cleanSockets[gz][gx]);
    }
  }

  for (let i = 0; i < plans.length; i++) {
    const p = plans[i];
    p.id = i + 1;
    for (let tz = p.z0; tz <= p.z1; tz++) {
      for (let tx = p.x0; tx <= p.x1; tx++) {
        ownerGrid[tz][tx] = p.id;
      }
    }
  }

  // Mark exterior doorway necks as -2 so expansions never widen a doorway or break secret seals
  for (const p of plans) {
    const memberSet = new Set(p.cells.map((c) => cellIndex(c.gx, c.gz, gridW)));
    for (const c of p.cells) {
      const socks = cleanSockets[c.gz][c.gx];
      for (const d of DIRS) {
        if (socks[d.key] === 'void') continue;
        const ngX = c.gx + d.dx;
        const ngZ = c.gz + d.dz;
        if (ngX >= 0 && ngX < gridW && ngZ >= 0 && ngZ < gridH && memberSet.has(cellIndex(ngX, ngZ, gridW))) {
          continue;
        }
        let tx = c.gx * CELL_SIZE + 2 + d.dx * 2;
        let tz = c.gz * CELL_SIZE + 2 + d.dz * 2;
        while (tx >= 0 && tx < W && tz >= 0 && tz < H) {
          if (tx >= p.x0 && tx <= p.x1 && tz >= p.z0 && tz <= p.z1) break;
          ownerGrid[tz][tx] = -2;
          tx -= d.dx;
          tz -= d.dz;
        }
      }
    }
  }

  const tryExpandSide = (p, side) => {
    const curW = p.x1 - p.x0 + 1;
    const curH = p.z1 - p.z0 + 1;
    if (p.expandAxis === 'ns' && (side === 'W' || side === 'E')) return false;
    if (p.expandAxis === 'ew' && (side === 'N' || side === 'S')) return false;
    if ((side === 'W' || side === 'E') && curW >= 5) return false;
    if ((side === 'N' || side === 'S') && curH >= 5) return false;

    const strip = [];
    if (side === 'N') {
      const nz = p.z0 - 1;
      if (nz < 0) return false;
      for (let tx = p.x0; tx <= p.x1; tx++) strip.push({ tx, tz: nz });
    } else if (side === 'S') {
      const nz = p.z1 + 1;
      if (nz >= H) return false;
      for (let tx = p.x0; tx <= p.x1; tx++) strip.push({ tx, tz: nz });
    } else if (side === 'W') {
      const nx = p.x0 - 1;
      if (nx < 0) return false;
      for (let tz = p.z0; tz <= p.z1; tz++) strip.push({ tx: nx, tz });
    } else {
      const nx = p.x1 + 1;
      if (nx >= W) return false;
      for (let tz = p.z0; tz <= p.z1; tz++) strip.push({ tx: nx, tz });
    }

    for (const s of strip) {
      if (ownerGrid[s.tz][s.tx] !== 0) return false;
      for (let oz = -1; oz <= 1; oz++) {
        for (let ox = -1; ox <= 1; ox++) {
          const nx = s.tx + ox;
          const nz = s.tz + oz;
          if (nx < 0 || nx >= W || nz < 0 || nz >= H) continue;
          const val = ownerGrid[nz][nx];
          if (val !== 0 && val !== p.id) return false;
        }
      }
    }

    for (const s of strip) ownerGrid[s.tz][s.tx] = p.id;
    if (side === 'N') p.z0--;
    else if (side === 'S') p.z1++;
    else if (side === 'W') p.x0--;
    else p.x1++;
    return true;
  };

  const expandable = shuffleInPlace(plans.filter((p) => p.allowExpand), rng);
  let largeCount = plans.filter((p) => (p.x1 - p.x0 + 1) * (p.z1 - p.z0 + 1) > 9).length;

  for (const p of expandable) {
    const maxSteps = (p.isEntry || p.isExit)
      ? 1
      : (largeCount < 2 ? 2 : (rng() < 0.65 ? (1 + Math.floor(rng() * 2)) : 0));
    for (let s = 0; s < maxSteps; s++) {
      const wasLarge = (p.x1 - p.x0 + 1) * (p.z1 - p.z0 + 1) > 9;
      const sides = shuffleInPlace(['N', 'E', 'S', 'W'], rng);
      let expanded = false;
      for (const side of sides) {
        if (tryExpandSide(p, side)) {
          expanded = true;
          break;
        }
      }
      if (!expanded) break;
      if (!wasLarge && (p.x1 - p.x0 + 1) * (p.z1 - p.z0 + 1) > 9) {
        largeCount++;
      }
    }
  }

  return { plans, mergedCellSet };
}

/**
 * Build a 2-4 tile walkable patrol list centered around (spawnTx, spawnTz).
 */
function buildPatrol(spawnTx, spawnTz, walkableDist, blockedForPatrol, rng, maxLen = 3) {
  const sx = Math.round(spawnTx);
  const sz = Math.round(spawnTz);
  const patrol = [{ tx: sx, tz: sz }];
  const used = new Set([tileKey(sx, sz)]);

  const targetLen = 2 + Math.floor(rng() * (maxLen - 1)); // 2..maxLen (2..4)
  let cur = { tx: sx, tz: sz };

  for (let step = 0; step < targetLen - 1; step++) {
    // Prefer walkable neighbors 1-2 tiles away inside the same reachable space
    const candidates = [];
    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        const man = Math.abs(dx) + Math.abs(dz);
        if (man < 1 || man > 2) continue;
        const nx = cur.tx + dx;
        const nz = cur.tz + dz;
        const k = tileKey(nx, nz);
        if (used.has(k)) continue;
        if (!walkableDist.has(k)) continue;
        if (blockedForPatrol.has(k)) continue;
        // Verify direct intermediate tile for 2-tile steps
        if (man === 2) {
          const mx = cur.tx + Math.sign(dx);
          const mz = cur.tz + Math.sign(dz);
          const mk = tileKey(mx, mz);
          if (dx !== 0 && dz !== 0) {
            // Diagonal: allow if either L-corner is walkable
            const ok1 = walkableDist.has(tileKey(cur.tx + dx, cur.tz)) && !blockedForPatrol.has(tileKey(cur.tx + dx, cur.tz));
            const ok2 = walkableDist.has(tileKey(cur.tx, cur.tz + dz)) && !blockedForPatrol.has(tileKey(cur.tx, cur.tz + dz));
            if (!ok1 && !ok2) continue;
          } else if (!walkableDist.has(mk) || blockedForPatrol.has(mk)) {
            continue;
          }
        }
        candidates.push({ tx: nx, tz: nz });
      }
    }
    if (candidates.length === 0) break;
    const pick = candidates[Math.floor(rng() * candidates.length)];
    patrol.push(pick);
    used.add(tileKey(pick.tx, pick.tz));
    cur = pick;
  }

  // Ensure minimum length 2 by checking any immediate adjacent walkable tile
  if (patrol.length < 2) {
    for (const d of DIRS) {
      const nx = sx + d.dx;
      const nz = sz + d.dz;
      const k = tileKey(nx, nz);
      if (walkableDist.has(k) && !blockedForPatrol.has(k)) {
        patrol.push({ tx: nx, tz: nz });
        break;
      }
    }
  }
  return patrol;
}

function shuffleInPlace(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const WALL_DIRS_FOR_CHEST = [
  { key: 'n', dx: 0, dz: -1, rotY: 0, camPref: 2 },
  { key: 'w', dx: -1, dz: 0, rotY: Math.PI * 0.5, camPref: 2 },
  { key: 's', dx: 0, dz: 1, rotY: Math.PI, camPref: 1 },
  { key: 'e', dx: 1, dz: 0, rotY: -Math.PI * 0.5, camPref: 1 },
];

/**
 * Orient a chest so its back (hinge side, local -Z) faces an adjacent or nearby wall
 * (distance 1 or 2 tiles) while its front (padlock side, local +Z) opens into walkable floor.
 */
function orientChestAgainstWall(tx, tz, tiles, W, H, rng = null) {
  const isWallTile = (x, z) => x < 0 || z < 0 || x >= W || z >= H || tiles[z][x] === 0;
  const isFloorTile = (x, z) => x >= 0 && z >= 0 && x < W && z < H && tiles[z][x] > 0;

  for (const dist of [1, 2]) {
    const candidates = [];
    for (const wd of WALL_DIRS_FOR_CHEST) {
      const wx = tx + wd.dx * dist;
      const wz = tz + wd.dz * dist;
      if (!isWallTile(wx, wz)) continue;
      // For dist === 2, make sure the intermediate tile isn't already a wall
      if (dist === 2 && isWallTile(tx + wd.dx, tz + wd.dz)) continue;
      const frontOpen = isFloorTile(tx - wd.dx, tz - wd.dz);
      const score = (frontOpen ? 10 : 0) + wd.camPref + (rng ? rng() * 0.4 : 0);
      candidates.push({ rotY: wd.rotY, wallDir: wd.key, wallDist: dist, score });
    }
    if (candidates.length > 0) {
      candidates.sort((a, b) => b.score - a.score);
      const best = candidates[0];
      return { rotY: best.rotY, wallDir: best.wallDir, wallDist: best.wallDist };
    }
  }
  return { rotY: 0, wallDir: null, wallDist: 0 };
}

/**
 * Bespoke seeded Floor 10 Endgame layout: The Grand Sovereign Kiln.
 * Features:
 *   1. Prep Antechamber ("The Last Workbench") with Alchemy Station, Sovereign Tempering Anvil,
 *      Healing Elixir, and gilded supply chests.
 *   2. North Hoard Vault (behind wall_cracked) with Master Thief & Aether cache.
 *   3. South Powder Pantry (volatile room) with Breach charges & kegs.
 *   4. Grand Crucible Throne Arena (12x14) with 4 corner Kiln Keystones, throw-over cover,
 *      all 4 trap archetypes, Imperial Throne Banners, and Kiln-King Krag.
 *   5. Royal Ascension Alcove with the Golden Exit Portal (sealed until Boss + Relic resolved).
 */
function buildFloor10SovereignKiln(floorSeedStr, rng, options = {}) {
  const W = 30;
  const H = 20;
  const tiles = Array.from({ length: H }, () => Array(W).fill(0));
  const carveRect = (x0, z0, x1, z1, val = 1) => {
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        if (z >= 0 && z < H && x >= 0 && x < W) tiles[z][x] = val;
      }
    }
  };

  // 1. Entry Antechamber ("The Last Workbench")
  carveRect(1, 8, 5, 11, 1);
  // 2. Central Grand Corridor connecting Entry -> Throne Arena
  carveRect(6, 9, 12, 10, 1);
  // 3. North Secret Corridor + Hoard Vault (sealed behind cracked wall at (8,6))
  tiles[8][8] = 1;
  tiles[7][8] = 1;
  tiles[6][8] = 3;
  carveRect(6, 2, 10, 5, 3);
  // 4. South Corridor + Volatile Powder Pantry
  tiles[11][8] = 1;
  tiles[12][8] = 1;
  tiles[13][8] = 2;
  carveRect(6, 14, 10, 17, 2);
  // 5. The Crucible Throne Arena (12x14 grand arena)
  carveRect(13, 3, 24, 16, 1);
  // Cracked glowing floor pads under each of the 4 Corner Kiln Keystones
  const arenaKeystoneCoords = [
    { tx: 15, tz: 5 },
    { tx: 22, tz: 5 },
    { tx: 15, tz: 14 },
    { tx: 22, tz: 14 },
  ];
  for (const k of arenaKeystoneCoords) {
    carveRect(k.tx - 1, k.tz - 1, k.tx + 1, k.tz + 1, 2);
  }
  // 6. Royal Ascension Alcove behind the throne
  carveRect(25, 9, 25, 10, 1);
  carveRect(26, 8, 28, 11, 1);

  const rooms = [
    { id: 1, name: 'The Last Workbench', x0: 1, z0: 8, x1: 5, z1: 11, width: 5, height: 4, sizeClass: 'large', destructible: false, destroyed: false, secret: false, safeCenter: { tx: 3, tz: 9 }, special: null },
    { id: 2, name: 'The Hoard Vault', x0: 6, z0: 2, x1: 10, z1: 5, width: 5, height: 4, sizeClass: 'large', destructible: false, destroyed: false, secret: true, safeCenter: { tx: 8, tz: 3 }, special: null },
    { id: 3, name: 'The Powder Pantry', x0: 6, z0: 14, x1: 10, z1: 17, width: 5, height: 4, sizeClass: 'large', destructible: true, destroyed: false, secret: false, safeCenter: { tx: 8, tz: 15 }, special: null },
    { id: 4, name: 'The Crucible Throne Arena', x0: 13, z0: 3, x1: 24, z1: 16, width: 12, height: 14, sizeClass: 'grand', destructible: false, destroyed: false, secret: false, safeCenter: { tx: 19, tz: 9 }, special: null, isBossArena: true },
    { id: 5, name: 'Royal Ascension Sanctum', x0: 26, z0: 8, x1: 28, z1: 11, width: 3, height: 4, sizeClass: 'standard', destructible: false, destroyed: false, secret: false, safeCenter: { tx: 27, tz: 9 }, special: null },
  ];

  const playerSpawn = { tx: 2, tz: 9 };
  const exitTile = { tx: 27, tz: 9 };

  const archSpots = [
    { tx: 6, tz: 9, rotY: Math.PI * 0.5 },
    { tx: 12, tz: 9, rotY: Math.PI * 0.5 },
    { tx: 25, tz: 9, rotY: Math.PI * 0.5 },
  ];

  const crackedWalls = [
    { tx: 8, tz: 6, axis: 'x', dir: 'N', roomId: 2 },
  ];

  const pillars = [
    { tx: 14, tz: 4 },
    { tx: 23, tz: 4 },
    { tx: 14, tz: 15 },
    { tx: 23, tz: 15 },
  ];

  const keystones = [
    { tx: 7, tz: 16, roomId: 3 },
    ...arenaKeystoneCoords.map((k) => ({ tx: k.tx, tz: k.tz, roomId: 4, isArenaKeystone: true })),
  ];

  const chests = [
    { tx: 1, tz: 8, type: 'chest_gilded' },
    { tx: 1, tz: 11, type: 'chest_gilded' },
    { tx: 7, tz: 2, type: 'chest_gilded' },
    { tx: 9, tz: 2, type: 'chest_gilded' },
    { tx: 9, tz: 17, type: 'chest_gilded' },
  ].map((c) => ({ ...c, ...orientChestAgainstWall(c.tx, c.tz, tiles, W, H, rng) }));

  const tables = [
    { tx: 3, tz: 8, rotY: 0 },
  ];

  const sovereignAnvil = { tx: 4, tz: 11, rotY: Math.PI };

  const throneBanners = [
    { tx: 13, tz: 7, rotY: -Math.PI * 0.5 },
    { tx: 13, tz: 12, rotY: -Math.PI * 0.5 },
    { tx: 24, tz: 7, rotY: -Math.PI * 0.5 },
    { tx: 24, tz: 12, rotY: -Math.PI * 0.5 },
  ];

  const blockers = [
    { tx: 16, tz: 8, type: 'sarcophagus', rotY: 0 },
    { tx: 16, tz: 11, type: 'sarcophagus', rotY: 0 },
    { tx: 20, tz: 7, type: 'brazier', rotY: 0.4 },
    { tx: 20, tz: 12, type: 'brazier', rotY: 2.1 },
  ];

  const urns = [
    { tx: 4, tz: 8, type: 'urn_tall' },
    { tx: 6, tz: 3, type: 'urn_sealed' },
    { tx: 10, tz: 3, type: 'urn_sealed' },
    { tx: 6, tz: 16, type: 'urn_round' },
    { tx: 13, tz: 4, type: 'urn_tall' },
    { tx: 13, tz: 15, type: 'urn_tall' },
    { tx: 24, tz: 4, type: 'urn_sealed' },
    { tx: 24, tz: 15, type: 'urn_sealed' },
  ];

  const kegs = [
    { tx: 8, tz: 16 },
    { tx: 10, tz: 15 },
    { tx: 16, tz: 5 },
    { tx: 21, tz: 5 },
    { tx: 16, tz: 14 },
    { tx: 21, tz: 14 },
  ];
  if (options?.mutators?.volatile_dungeon) {
    kegs.push({ tx: 18, tz: 7 }, { tx: 18, tz: 12 });
  }

  const healingPotion = { tx: 2, tz: 11 };

  const potionPickups = [
    { tx: 7, tz: 14, type: 'breach' },
    { tx: 9, tz: 14, type: 'breach' },
    { tx: 14, tz: 6, type: 'ember' },
    { tx: 14, tz: 13, type: 'cluster' },
    { tx: 23, tz: 6, type: 'gas' },
    { tx: 23, tz: 13, type: 'breach' },
  ];

  const reagentPickups = [
    { tx: 7, tz: 4, kind: 'aether' },
    { tx: 9, tz: 4, kind: 'aether' },
    { tx: 7, tz: 15, kind: 'sulfur' },
    { tx: 9, tz: 16, kind: 'iron' },
    { tx: 18, tz: 3, kind: 'sulfur' },
    { tx: 18, tz: 16, kind: 'moss' },
    { tx: 23, tz: 9, kind: 'iron' },
    { tx: 23, tz: 10, kind: 'aether' },
  ];

  const traps = [
    { tx: 8, tz: 15, type: 'spikes', phase: 0.4 },
    { tx: 18, tz: 4, type: 'flame', phase: 0.2 },
    { tx: 18, tz: 15, type: 'flame', phase: 2.1 },
    { tx: 19, tz: 6, type: 'goo', phase: 0.8 },
    { tx: 19, tz: 13, type: 'goo', phase: 1.9 },
    { tx: 15, tz: 9, type: 'pentagram', phase: 1.1 },
    { tx: 20, tz: 10, type: 'pentagram', phase: 3.0 },
    { tx: 17, tz: 5, type: 'spikes', phase: 1.6 },
    { tx: 17, tz: 14, type: 'spikes', phase: 3.4 },
  ];

  const goblins = [
    { tx: 9, tz: 15, type: 'goblin_bomber', patrol: [{ tx: 9, tz: 15 }, { tx: 7, tz: 15 }] },
    { tx: 8, tz: 17, type: 'goblin_brute', patrol: [{ tx: 8, tz: 17 }, { tx: 6, tz: 15 }] },
  ];

  const boss = {
    tx: 21,
    tz: 9,
    type: 'boss_kiln_king',
    name: 'Kiln-King Krag',
    isFinalBoss: true,
    patrol: [
      { tx: 21, tz: 9 },
      { tx: 19, tz: 8 },
      { tx: 19, tz: 11 },
      { tx: 21, tz: 10 },
    ],
  };

  const thief = {
    tx: 8,
    tz: 3,
    isMasterThief: true,
    patrol: [
      { tx: 8, tz: 3 },
      { tx: 7, tz: 4 },
      { tx: 9, tz: 4 },
      { tx: 8, tz: 5 },
    ],
  };

  const toWorld = (tx, tz) => ({
    x: (tx - W / 2 + 0.5) * TILE_SIZE,
    z: (tz - H / 2 + 0.5) * TILE_SIZE,
  });

  return {
    W,
    H,
    floorNum: 10,
    isFinalFloor: true,
    floorTheme: SOVEREIGN_THEME,
    seed: floorSeedStr,
    tiles,
    rooms,
    specialRoom: null,
    sovereignAnvil,
    throneBanners,
    toWorld,
    playerSpawn,
    exitTile,
    archSpots,
    crackedWalls,
    pillars,
    keystones,
    urns,
    chests,
    kegs,
    tables,
    blockers,
    traps,
    potionPickups,
    reagentPickups,
    healingPotion,
    goblins,
    boss,
    thief,
    wfcMeta: {
      attempts: 1,
      gridW: 6,
      gridH: 4,
      roomCount: rooms.length,
      secretCount: 1,
      goblinsPerLevel: goblins.length,
      roomSizeMode: 'sovereign_finale',
      smallRoomCount: 0,
      largeRoomCount: 4,
      minRoomArea: 12,
      maxRoomArea: 168,
    },
  };
}

/**
 * Main entry point: generate a complete playable floor layout matching the shared contract.
 */
export function generateWfcFloor(floorNum = 1, seed = null, options = {}) {
  const floorSeedStr = incrementSeedForFloor(seed, floorNum);
  const baseSeed = normalizeSeed(floorSeedStr);

  // Floor 10: Bespoke Grand Sovereign Kiln Finale (unless ?special= preview override is active)
  if (floorNum === 10 && !options?.forcedSpecialRoom) {
    const rng10 = mulberry32((baseSeed ^ 0x50e3e19a) >>> 0);
    return buildFloor10SovereignKiln(floorSeedStr, rng10, options);
  }

  const roomSizeMode = options?.roomSizeMode === 'varied' ? 'varied' : 'classic';
  const isVaried = roomSizeMode === 'varied';
  const gridW = isVaried ? 7 : DEFAULT_GRID_W;
  const gridH = isVaried ? 5 : DEFAULT_GRID_H;
  const W = gridW * CELL_SIZE; // 30 classic, 35 varied
  const H = gridH * CELL_SIZE; // 20 classic, 25 varied
  const maxAttempts = 60;
  let solved = null;
  let attempts = 0;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    attempts = attempt + 1;
    const attemptRng = mulberry32((baseSeed ^ Math.imul(attempt + 1, 0x9e3779b1)) >>> 0);
    const res = solveWfcOnce(attemptRng, attempt, gridW, gridH, isVaried);
    if (res) {
      solved = res;
      break;
    }
  }

  const rng = mulberry32((baseSeed ^ Math.imul(attempts + 7, 0x85ebca6b)) >>> 0);
  if (!solved) {
    solved = buildDeterministicFallback(rng, gridW, gridH);
  }

  const { grid, cleanSockets, entryPos, exitPos, reachable, keptSecrets } = solved;
  const tiles = Array.from({ length: H }, () => Array(W).fill(0));
  const rooms = [];
  const roomByCell = new Map();
  let nextRoomId = 1;

  const isEntryCell = (gx, gz) => gx === entryPos.gx && gz === entryPos.gz;
  const isExitCell = (gx, gz) => gx === exitPos.gx && gz === exitPos.gz;
  const doorwayClear = new Set(); // tiles kept strictly free of solid props & obstacles

  const roomSizeClass = (area) => (area < 9 ? 'small' : (area === 9 ? 'standard' : (area >= 20 ? 'grand' : 'large')));

  // 1. Expand macro modules into the tile grid
  if (!isVaried) {
    for (let gz = 0; gz < gridH; gz++) {
      for (let gx = 0; gx < gridW; gx++) {
        const cell = grid[gz][gx];
        if (cell.kind === 'void') continue;
        const socks = cleanSockets[gz][gx];
        const ox = gx * CELL_SIZE;
        const oz = gz * CELL_SIZE;

        if (cell.kind === 'corridor') {
          carveCorridorCell(tiles, null, ox, oz, cell, socks);
        } else {
          // Chamber, Volatile Chamber, or Secret Vault (3x3 interior + centered doorways)
          const floorType = cell.kind === 'secret' ? 3 : (cell.kind === 'volatile' ? 2 : 1);
          for (let dz = 1; dz <= 3; dz++) {
            for (let dx = 1; dx <= 3; dx++) {
              tiles[oz + dz][ox + dx] = floorType;
            }
          }
          for (const d of DIRS) {
            if (socks[d.key] === 'void') continue;
            const connType = socks[d.key] === 'secret' ? 2 : 1;
            tiles[oz + 2 + d.dz * 2][ox + 2 + d.dx * 2] = connType;
          }

          // Register room metadata
          let name = ROOM_NAMES_NORMAL[(nextRoomId + floorNum) % ROOM_NAMES_NORMAL.length];
          let destructible = false;
          let secret = false;
          if (isEntryCell(gx, gz)) {
            name = 'Entry Antechamber';
          } else if (isExitCell(gx, gz)) {
            name = 'Alchemical Sanctum';
          } else if (cell.kind === 'volatile') {
            name = ROOM_NAMES_VOLATILE[rooms.filter((r) => r.destructible).length % ROOM_NAMES_VOLATILE.length];
            destructible = true;
          } else if (cell.kind === 'secret') {
            name = ROOM_NAMES_SECRET[rooms.filter((r) => r.secret).length % ROOM_NAMES_SECRET.length];
            secret = true;
          }

          const room = {
            id: nextRoomId++,
            name,
            x0: ox + 1,
            z0: oz + 1,
            x1: ox + 3,
            z1: oz + 3,
            width: 3,
            height: 3,
            sizeClass: 'standard',
            destructible,
            destroyed: false,
            secret,
            safeCenter: destructible ? { x0: ox + 2, z0: oz + 2, x1: ox + 2, z1: oz + 2 } : null,
            _gx: gx,
            _gz: gz,
            _isEntry: isEntryCell(gx, gz),
            _isExit: isExitCell(gx, gz),
            _kind: cell.kind,
          };
          rooms.push(room);
          roomByCell.set(cellIndex(gx, gz, gridW), room);
        }
      }
    }
  } else {
    const { plans, mergedCellSet } = planVariedRooms(
      grid, cleanSockets, entryPos, exitPos, reachable, keptSecrets, gridW, gridH, W, H, rng,
    );

    // Carve unmerged corridors first
    for (let gz = 0; gz < gridH; gz++) {
      for (let gx = 0; gx < gridW; gx++) {
        if (mergedCellSet.has(cellIndex(gx, gz, gridW))) continue;
        const cell = grid[gz][gx];
        if (cell.kind !== 'corridor') continue;
        carveCorridorCell(tiles, null, gx * CELL_SIZE, gz * CELL_SIZE, cell, cleanSockets[gz][gx]);
      }
    }

    // Carve varied room plans & doorway necks
    for (const p of plans) {
      const floorType = p.secret ? 3 : (p.destructible ? 2 : 1);
      for (let tz = p.z0; tz <= p.z1; tz++) {
        for (let tx = p.x0; tx <= p.x1; tx++) {
          tiles[tz][tx] = floorType;
        }
      }

      const memberSet = new Set(p.cells.map((c) => cellIndex(c.gx, c.gz, gridW)));
      for (const c of p.cells) {
        const socks = cleanSockets[c.gz][c.gx];
        for (const d of DIRS) {
          const sockType = socks[d.key];
          if (sockType === 'void') continue;
          const ngX = c.gx + d.dx;
          const ngZ = c.gz + d.dz;
          if (ngX >= 0 && ngX < gridW && ngZ >= 0 && ngZ < gridH && memberSet.has(cellIndex(ngX, ngZ, gridW))) {
            continue;
          }
          let tx = c.gx * CELL_SIZE + 2 + d.dx * 2;
          let tz = c.gz * CELL_SIZE + 2 + d.dz * 2;
          let step = 0;
          while (tx >= 0 && tx < W && tz >= 0 && tz < H) {
            doorwayClear.add(tileKey(tx, tz));
            if (tx >= p.x0 && tx <= p.x1 && tz >= p.z0 && tz <= p.z1) break;
            tiles[tz][tx] = step === 0 ? (sockType === 'secret' ? 2 : 1) : (p.secret ? 3 : 1);
            tx -= d.dx;
            tz -= d.dz;
            step++;
          }
        }
      }

      const width = p.x1 - p.x0 + 1;
      const height = p.z1 - p.z0 + 1;
      const area = width * height;
      const sizeClass = roomSizeClass(area);

      let name;
      if (p.isEntry) {
        name = 'Entry Antechamber';
      } else if (p.isExit) {
        name = 'Alchemical Sanctum';
      } else if (p.destructible) {
        name = ROOM_NAMES_VOLATILE[rooms.filter((r) => r.destructible).length % ROOM_NAMES_VOLATILE.length];
      } else if (p.secret) {
        name = ROOM_NAMES_SECRET[rooms.filter((r) => r.secret).length % ROOM_NAMES_SECRET.length];
      } else if (sizeClass === 'small') {
        name = ROOM_NAMES_SMALL[rooms.filter((r) => r.sizeClass === 'small').length % ROOM_NAMES_SMALL.length];
      } else if (sizeClass === 'grand' || sizeClass === 'large') {
        name = ROOM_NAMES_LARGE[rooms.filter((r) => r.sizeClass === 'large' || r.sizeClass === 'grand').length % ROOM_NAMES_LARGE.length];
      } else {
        name = ROOM_NAMES_NORMAL[(nextRoomId + floorNum) % ROOM_NAMES_NORMAL.length];
      }

      const room = {
        id: nextRoomId++,
        name,
        x0: p.x0,
        z0: p.z0,
        x1: p.x1,
        z1: p.z1,
        width,
        height,
        sizeClass,
        destructible: p.destructible,
        destroyed: false,
        secret: p.secret,
        safeCenter: p.destructible
          ? {
              x0: Math.min(p.x1, p.x0 + 1),
              z0: Math.min(p.z1, p.z0 + 1),
              x1: Math.max(p.x0, p.x1 - 1),
              z1: Math.max(p.z0, p.z1 - 1),
            }
          : null,
        _gx: p.cells[0].gx,
        _gz: p.cells[0].gz,
        _isEntry: p.isEntry,
        _isExit: p.isExit,
        _kind: p.kind,
      };
      rooms.push(room);
      for (const c of p.cells) {
        roomByCell.set(cellIndex(c.gx, c.gz, gridW), room);
      }
    }
  }

  // 2. Place archSpots (room-to-corridor / room-to-room doorways) & crackedWalls (secret vault breaches)
  const archSpots = [];
  const crackedWalls = [];

  for (let gz = 0; gz < gridH; gz++) {
    for (let gx = 0; gx < gridW; gx++) {
      const cell = grid[gz][gx];
      if (cell.kind === 'void') continue;
      const socks = cleanSockets[gz][gx];
      const ox = gx * CELL_SIZE;
      const oz = gz * CELL_SIZE;
      const roomA = roomByCell.get(cellIndex(gx, gz, gridW)) || null;

      // Only check E and S neighbors to avoid duplicate doorway entries
      for (const d of [DIRS[1], DIRS[2]]) {
        const nx = gx + d.dx;
        const nz = gz + d.dz;
        if (nx < 0 || nx >= gridW || nz < 0 || nz >= gridH) continue;
        const nCell = grid[nz][nx];
        if (nCell.kind === 'void') continue;
        const sType = socks[d.key];
        if (sType === 'void') continue;

        const roomB = roomByCell.get(cellIndex(nx, nz, gridW)) || null;
        if (roomA && roomA === roomB) continue; // internal edge inside a merged hall

        const aConnX = ox + 2 + d.dx * 2;
        const aConnZ = oz + 2 + d.dz * 2;
        const bConnX = nx * CELL_SIZE + 2 - d.dx * 2;
        const bConnZ = nz * CELL_SIZE + 2 - d.dz * 2;
        const aInnerX = ox + 2 + d.dx;
        const aInnerZ = oz + 2 + d.dz;
        const bInnerX = nx * CELL_SIZE + 2 - d.dx;
        const bInnerZ = nz * CELL_SIZE + 2 - d.dz;

        doorwayClear.add(tileKey(aConnX, aConnZ));
        doorwayClear.add(tileKey(bConnX, bConnZ));
        doorwayClear.add(tileKey(aInnerX, aInnerZ));
        doorwayClear.add(tileKey(bInnerX, bInnerZ));

        if (sType === 'open') {
          const isChamberA = Boolean(roomA && !roomA.secret);
          const isChamberB = Boolean(roomB && !roomB.secret);
          if (isChamberA || isChamberB) {
            const tx = isChamberA ? aConnX : bConnX;
            const tz = isChamberA ? aConnZ : bConnZ;
            const rotY = (d.key === 'N' || d.key === 'S') ? 0 : Math.PI * 0.5;
            archSpots.push({ tx, tz, rotY });
          }
        } else if (sType === 'secret') {
          // Place cracked breach wall on the SECRET_VAULT side connector tile
          const aIsSecret = Boolean(roomA && roomA.secret);
          const tx = aIsSecret ? aConnX : bConnX;
          const tz = aIsSecret ? aConnZ : bConnZ;
          tiles[aConnZ][aConnX] = 2;
          tiles[bConnZ][bConnX] = 2;
          const orient = (d.key === 'N' || d.key === 'S') ? 'ns' : 'ew';
          crackedWalls.push({
            tx,
            tz,
            orient,
            roomPair: [
              aIsSecret ? (roomB ? roomB.id : 0) : (roomA ? roomA.id : 0),
              aIsSecret ? (roomA ? roomA.id : 0) : (roomB ? roomB.id : 0),
            ],
          });
        }
      }
    }
  }

  // 3. Determine playerSpawn (Entry center-west) and exitTile (Exit center-east)
  const entryOx = entryPos.gx * CELL_SIZE;
  const entryOz = entryPos.gz * CELL_SIZE;
  const playerSpawn = { tx: entryOx + 1, tz: entryOz + 2 };

  const exitOx = exitPos.gx * CELL_SIZE;
  const exitOz = exitPos.gz * CELL_SIZE;
  const exitTile = { tx: exitOx + 3, tz: exitOz + 2 };

  const occupied = new Set(); // tiles with solid props/keystones/pillars/chests/tables
  const reserve = (tx, tz) => occupied.add(tileKey(Math.round(tx), Math.round(tz)));
  const isReserved = (tx, tz) => occupied.has(tileKey(Math.round(tx), Math.round(tz))) || doorwayClear.has(tileKey(Math.round(tx), Math.round(tz)));

  reserve(playerSpawn.tx, playerSpawn.tz);
  reserve(exitTile.tx, exitTile.tz);

  // Tile-level BFS distance map (strictly blocking cracked walls so player reaches everything!)
  const crackedSet = new Set(crackedWalls.map((cw) => tileKey(cw.tx, cw.tz)));
  const distFromSpawn = bfsTileDistances(tiles, playerSpawn.tx, playerSpawn.tz, crackedSet, W, H);

  const distToSpawn = (tx, tz) => Math.hypot(tx - playerSpawn.tx, tz - playerSpawn.tz);
  const distToExit = (tx, tz) => Math.hypot(tx - exitTile.tx, tz - exitTile.tz);

  const cornerTilesOf = (r) => [
    { tx: r.x0, tz: r.z0 },
    { tx: r.x1, tz: r.z0 },
    { tx: r.x0, tz: r.z1 },
    { tx: r.x1, tz: r.z1 },
  ];

  const interiorTilesOf = (r) => {
    const out = [];
    for (let tz = r.z0; tz <= r.z1; tz++) {
      for (let tx = r.x0; tx <= r.x1; tx++) {
        out.push({ tx, tz });
      }
    }
    return out;
  };

  const roomArea = (r) => (r.x1 - r.x0 + 1) * (r.z1 - r.z0 + 1);

  // Keep compact/narrow rooms (<= 2 wide or <= 2 tall) navigable by verifying all doorways stay connected
  const canReserveInRoom = (r, tx, tz) => {
    const rw = r.x1 - r.x0 + 1;
    const rh = r.z1 - r.z0 + 1;
    if (rw > 2 && rh > 2) return true;
    const candKey = tileKey(Math.round(tx), Math.round(tz));
    const doorTiles = [];
    const freeTiles = [];
    for (let z = r.z0; z <= r.z1; z++) {
      for (let x = r.x0; x <= r.x1; x++) {
        const k = tileKey(x, z);
        if (k === candKey || occupied.has(k)) continue;
        freeTiles.push({ x, z, k });
        if (doorwayClear.has(k)) doorTiles.push({ x, z, k });
      }
    }
    if (freeTiles.length < Math.max(1, doorTiles.length)) return false;
    if (doorTiles.length <= 1) return true;
    const freeSet = new Set(freeTiles.map((t) => t.k));
    const visited = new Set([doorTiles[0].k]);
    const q = [doorTiles[0]];
    while (q.length > 0) {
      const cur = q.shift();
      for (const d of DIRS) {
        const nx = cur.x + d.dx;
        const nz = cur.z + d.dz;
        const nk = tileKey(nx, nz);
        if (!freeSet.has(nk) || visited.has(nk)) continue;
        visited.add(nk);
        q.push({ x: nx, z: nz, k: nk });
      }
    }
    return doorTiles.every((dt) => visited.has(dt.k));
  };

  // 4. Keystones (1-3 per VOLATILE_CHAMBER scaled by area)
  const keystones = [];
  for (const r of rooms) {
    if (!r.destructible) continue;
    const corners = shuffleInPlace(cornerTilesOf(r), rng);
    const want = Math.min(roomArea(r) >= 24 ? 3 : 2, corners.length);
    for (const c of corners) {
      if (keystones.filter((k) => k.roomId === r.id).length >= want) break;
      if (isReserved(c.tx, c.tz) || !canReserveInRoom(r, c.tx, c.tz)) continue;
      keystones.push({ tx: c.tx, tz: c.tz, roomId: r.id });
      reserve(c.tx, c.tz);
    }
    // Guarantee at least 1 keystone even in unusual room shapes, avoiding doorway tiles first
    if (keystones.filter((k) => k.roomId === r.id).length === 0) {
      const freeNonDoor = interiorTilesOf(r).find((t) => !isReserved(t.tx, t.tz) && !crackedSet.has(tileKey(t.tx, t.tz)));
      if (freeNonDoor) {
        keystones.push({ tx: freeNonDoor.tx, tz: freeNonDoor.tz, roomId: r.id });
        reserve(freeNonDoor.tx, freeNonDoor.tz);
      } else {
        for (const t of interiorTilesOf(r)) {
          if (!occupied.has(tileKey(t.tx, t.tz)) && !crackedSet.has(tileKey(t.tx, t.tz))) {
            keystones.push({ tx: t.tx, tz: t.tz, roomId: r.id });
            reserve(t.tx, t.tz);
            break;
          }
        }
      }
    }
  }

  // 4b. Special Room Framework (exactly 1 unique non-entry, non-exit, non-secret, non-destructible chamber per floor)
  const forcedSpecial = options && options.forcedSpecialRoom;
  let specialType = null;
  if (forcedSpecial && SPECIAL_ROOM_TYPES.includes(forcedSpecial)) {
    specialType = forcedSpecial;
  } else if (SPECIAL_ROOM_TYPES.length > 0) {
    // Deterministic shuffled bag keyed to the base run seed so consecutive floors cycle without repeats
    const bagBase = String(seed === null || seed === undefined || seed === '' ? floorSeedStr : seed)
      .replace(/-\d+$/, '');
    const bagRng = mulberry32(normalizeSeed(bagBase) ^ 0x51a7f3c9);
    const bag = shuffleInPlace([...SPECIAL_ROOM_TYPES], bagRng);
    specialType = bag[(Math.max(1, floorNum) - 1) % bag.length];
  }

  let specialTargetRoom = null;
  let specialCenter = null;
  const specialProps = [];
  if (specialType) {
    let eligible = rooms.filter((r) =>
      !r._isEntry && !r._isExit && !r.secret && !r.destructible &&
      (r.x1 - r.x0 + 1) >= 3 && (r.z1 - r.z0 + 1) >= 3
    );
    if (eligible.length === 0) {
      eligible = rooms.filter((r) => !r._isEntry && !r._isExit && !r.secret && !r.destructible);
    }
    if (eligible.length === 0) {
      eligible = rooms.filter((r) => !r._isEntry && !r._isExit && !r.secret);
    }
    const reachableEligible = eligible.filter((r) => {
      const cx = Math.round((r.x0 + r.x1) * 0.5);
      const cz = Math.round((r.z0 + r.z1) * 0.5);
      return distFromSpawn.has(tileKey(cx, cz));
    });
    const pickPool = reachableEligible.length > 0 ? reachableEligible : eligible;
    if (pickPool.length > 0) {
      const targetDist = isVaried ? 14 : 11;
      pickPool.sort((a, b) => {
        const aCx = (a.x0 + a.x1) * 0.5;
        const aCz = (a.z0 + a.z1) * 0.5;
        const bCx = (b.x0 + b.x1) * 0.5;
        const bCz = (b.z0 + b.z1) * 0.5;
        const aArea = roomArea(a);
        const bArea = roomArea(b);
        const aMidBonus = isVaried && aArea >= 9 && aArea <= 25 ? -3 : 0;
        const bMidBonus = isVaried && bArea >= 9 && bArea <= 25 ? -3 : 0;
        const aScore = Math.abs(distToSpawn(aCx, aCz) - targetDist) + aMidBonus;
        const bScore = Math.abs(distToSpawn(bCx, bCz) - targetDist) + bMidBonus;
        return aScore - bScore;
      });
      specialTargetRoom = pickPool[0];
      specialTargetRoom.special = specialType;
      specialTargetRoom.name = SPECIAL_ROOM_NAMES[specialType];

      const cx = Math.round((specialTargetRoom.x0 + specialTargetRoom.x1) * 0.5);
      const cz = Math.round((specialTargetRoom.z0 + specialTargetRoom.z1) * 0.5);
      specialCenter = { tx: cx, tz: cz };
      reserve(cx, cz);

      const srArea = roomArea(specialTargetRoom);
      let propSpots;
      if (srArea > 9) {
        const candidates = shuffleInPlace(
          interiorTilesOf(specialTargetRoom).filter((t) =>
            !isReserved(t.tx, t.tz) &&
            (t.tx !== cx || t.tz !== cz) &&
            distFromSpawn.has(tileKey(t.tx, t.tz))
          ),
          rng,
        );
        candidates.sort((a, b) => {
          const da = Math.hypot(a.tx - cx, a.tz - cz);
          const db = Math.hypot(b.tx - cx, b.tz - cz);
          const aPref = da >= 1.2 && da <= 2.6 ? 0 : 1;
          const bPref = db >= 1.2 && db <= 2.6 ? 0 : 1;
          if (aPref !== bPref) return aPref - bPref;
          return Math.abs(da - 1.8) - Math.abs(db - 1.8);
        });
        propSpots = candidates;
      } else {
        const freeCorners = shuffleInPlace(
          cornerTilesOf(specialTargetRoom).filter((t) => !isReserved(t.tx, t.tz) && distFromSpawn.has(tileKey(t.tx, t.tz))),
          rng,
        );
        const freeOther = shuffleInPlace(
          interiorTilesOf(specialTargetRoom).filter((t) => !isReserved(t.tx, t.tz) && (t.tx !== cx || t.tz !== cz)),
          rng,
        );
        propSpots = [...freeCorners, ...freeOther];
      }

      if (specialType === 'master_kiln') {
        specialProps.push({ slug: 'kiln_furnace', tx: cx, tz: cz, rotY: 0, role: 'furnace' });
        if (propSpots[0]) {
          const p = propSpots[0];
          reserve(p.tx, p.tz);
          specialProps.push({ slug: 'clay_crucible', tx: p.tx, tz: p.tz, rotY: 0, role: 'crucible' });
        }
        if (propSpots[1]) {
          const p = propSpots[1];
          reserve(p.tx, p.tz);
          const rotY = p.tz === specialTargetRoom.z0 ? 0 : (p.tz === specialTargetRoom.z1 ? Math.PI : Math.PI * 0.5);
          specialProps.push({ slug: 'drying_rack', tx: p.tx, tz: p.tz, rotY, role: 'rack' });
        }
      } else if (specialType === 'wishing_well') {
        specialProps.push({ slug: 'wishing_well', tx: cx, tz: cz, rotY: 0, role: 'well' });
        for (let i = 0; i < 2 && i < propSpots.length; i++) {
          const p = propSpots[i];
          reserve(p.tx, p.tz);
          specialProps.push({ slug: 'moss_lantern', tx: p.tx, tz: p.tz, rotY: i * Math.PI * 0.5, role: 'lantern' });
        }
      } else if (specialType === 'goblin_armory') {
        specialProps.push({ slug: 'weapon_rack', tx: cx, tz: cz, rotY: 0, role: 'rack' });
        for (let i = 0; i < 2 && i < propSpots.length; i++) {
          const p = propSpots[i];
          reserve(p.tx, p.tz);
          specialProps.push({ slug: 'powder_crate_stack', tx: p.tx, tz: p.tz, rotY: i * Math.PI * 0.5, role: 'crate' });
        }
        if (propSpots[2]) {
          const p = propSpots[2];
          reserve(p.tx, p.tz);
          specialProps.push({ slug: 'banner_goblin', tx: p.tx, tz: p.tz, rotY: 0, role: 'banner' });
        }
      } else if (specialType === 'apothecary_greenhouse') {
        specialProps.push({ slug: 'planter_bed', tx: cx, tz: cz, rotY: 0, role: 'planter' });
        if (propSpots[0]) {
          const p = propSpots[0];
          reserve(p.tx, p.tz);
          specialProps.push({ slug: 'planter_bed', tx: p.tx, tz: p.tz, rotY: Math.PI * 0.5, role: 'planter' });
        }
        if (propSpots[1]) {
          const p = propSpots[1];
          reserve(p.tx, p.tz);
          specialProps.push({ slug: 'glass_bell_jar', tx: p.tx, tz: p.tz, rotY: 0, role: 'bell_jar' });
        }
        if (propSpots[2]) {
          const p = propSpots[2];
          reserve(p.tx, p.tz);
          specialProps.push({ slug: 'watering_can', tx: p.tx, tz: p.tz, rotY: 0.6, role: 'watering_can' });
        }
      } else if (specialType === 'clockwork_chamber') {
        specialProps.push({ slug: 'gear_floor_plate', tx: cx, tz: cz, rotY: 0, role: 'gear_plate' });
        if (propSpots[0]) {
          const p = propSpots[0];
          reserve(p.tx, p.tz);
          specialProps.push({ slug: 'pressure_obelisk', tx: p.tx, tz: p.tz, rotY: 0, role: 'obelisk' });
        }
        if (propSpots[1]) {
          const p = propSpots[1];
          reserve(p.tx, p.tz);
          const rotY = p.tz === specialTargetRoom.z0 ? 0 : (p.tz === specialTargetRoom.z1 ? Math.PI : Math.PI * 0.5);
          specialProps.push({ slug: 'pendulum_arch', tx: p.tx, tz: p.tz, rotY, role: 'relic_arch' });
        }
      } else if (specialType === 'goblin_casino') {
        specialProps.push({ slug: 'dice_table', tx: cx, tz: cz, rotY: 0, role: 'dice_table' });
        if (propSpots[0]) {
          const p = propSpots[0];
          reserve(p.tx, p.tz);
          specialProps.push({ slug: 'gold_pile', tx: p.tx, tz: p.tz, rotY: 0, role: 'gold_pile' });
        }
        for (let i = 1; i <= 2 && i < propSpots.length; i++) {
          const p = propSpots[i];
          reserve(p.tx, p.tz);
          specialProps.push({ slug: 'velvet_stool', tx: p.tx, tz: p.tz, rotY: i * 0.8, role: 'stool' });
        }
      } else if (specialType === 'shattered_orrery') {
        specialProps.push({ slug: 'star_mosaic_tile', tx: cx, tz: cz, rotY: 0, role: 'mosaic' });
        specialProps.push({ slug: 'clay_orrery', tx: cx, tz: cz, rotY: 0, role: 'orrery' });
        if (propSpots[0]) {
          const p = propSpots[0];
          reserve(p.tx, p.tz);
          specialProps.push({ slug: 'scroll_pedestal', tx: p.tx, tz: p.tz, rotY: 0, role: 'pedestal' });
        }
      } else if (specialType === 'sunken_floodgate') {
        specialProps.push({ slug: 'moss_basin', tx: cx, tz: cz, rotY: 0, role: 'basin' });
        if (propSpots[0]) {
          const p = propSpots[0];
          reserve(p.tx, p.tz);
          const rotY = p.tz === specialTargetRoom.z0 ? 0 : (p.tz === specialTargetRoom.z1 ? Math.PI : Math.PI * 0.5);
          specialProps.push({ slug: 'sluice_gate', tx: p.tx, tz: p.tz, rotY, role: 'sluice' });
        }
        if (propSpots[1]) {
          const p = propSpots[1];
          reserve(p.tx, p.tz);
          const rotY = p.tz === specialTargetRoom.z0 ? 0 : (p.tz === specialTargetRoom.z1 ? Math.PI : Math.PI * 0.5);
          specialProps.push({ slug: 'pipe_spout', tx: p.tx, tz: p.tz, rotY, role: 'spout' });
        }
      }
    }
  }

  // 5. Solid Decorative Pillars (scaled by room area; none in compact rooms)
  const pillars = [];
  for (const r of rooms) {
    if (r._isEntry || r._isExit || r.destructible || r.secret || r.special) continue;
    const area = roomArea(r);
    const rw = r.x1 - r.x0 + 1;
    const rh = r.z1 - r.z0 + 1;
    if (area < 9) continue;

    if (area >= 24 && rw >= 5 && rh >= 5) {
      // Symmetrical interior colonnade for grand halls
      const colonnade = [
        { tx: r.x0 + 1, tz: r.z0 + 1 },
        { tx: r.x1 - 1, tz: r.z0 + 1 },
        { tx: r.x0 + 1, tz: r.z1 - 1 },
        { tx: r.x1 - 1, tz: r.z1 - 1 },
      ];
      for (const c of colonnade) {
        if (isReserved(c.tx, c.tz)) continue;
        pillars.push({ tx: c.tx, tz: c.tz });
        reserve(c.tx, c.tz);
      }
    } else if (area >= 12) {
      const corners = shuffleInPlace(cornerTilesOf(r), rng);
      const want = 1 + (rng() < 0.65 ? 1 : 0);
      let placed = 0;
      for (const c of corners) {
        if (placed >= want) break;
        if (isReserved(c.tx, c.tz)) continue;
        pillars.push({ tx: c.tx, tz: c.tz });
        reserve(c.tx, c.tz);
        placed++;
      }
    } else {
      const corners = shuffleInPlace(cornerTilesOf(r), rng);
      let placed = 0;
      for (const c of corners) {
        if (placed >= 1) break;
        if (isReserved(c.tx, c.tz)) continue;
        if (rng() < 0.45) {
          pillars.push({ tx: c.tx, tz: c.tz });
          reserve(c.tx, c.tz);
          placed++;
        }
      }
    }
  }

  // 6. Treasure Chests (gilded in secret vaults & volatile chambers; back placed against nearby walls!)
  const chests = [];
  const pushChest = (tx, tz, type) => {
    const orient = orientChestAgainstWall(tx, tz, tiles, W, H, null);
    chests.push({ tx, tz, type, ...orient });
    reserve(tx, tz);
  };
  for (const r of rooms) {
    const area = roomArea(r);
    const shuffled = shuffleInPlace(interiorTilesOf(r).filter((t) => !isReserved(t.tx, t.tz)), rng);
    // Prefer tiles directly adjacent to a wall (wallDist === 1), then close to a wall (2), then interior
    const free = shuffled
      .map((t) => ({ ...t, _wd: orientChestAgainstWall(t.tx, t.tz, tiles, W, H, null).wallDist || 9 }))
      .sort((a, b) => a._wd - b._wd);
    if (r.secret) {
      const maxSecretChests = area <= 4 ? 1 : 2;
      let placed = 0;
      for (const t of free) {
        if (placed >= maxSecretChests) break;
        if (!canReserveInRoom(r, t.tx, t.tz)) continue;
        pushChest(t.tx, t.tz, 'chest_gilded');
        placed++;
      }
    } else if (r.destructible && free.length > 0) {
      const spot = free.find((t) => canReserveInRoom(r, t.tx, t.tz));
      if (spot) {
        pushChest(spot.tx, spot.tz, 'chest_gilded');
      }
    } else if (r._isEntry) {
      // 1 welcoming wooden chest tucked against a wall in Entry Antechamber
      const corner = free.find((t) => distToSpawn(t.tx, t.tz) >= 1.2 && canReserveInRoom(r, t.tx, t.tz));
      if (corner) {
        pushChest(corner.tx, corner.tz, 'chest_wood');
      }
    } else if (area <= 4) {
      if (free.length >= 2 && rng() < 0.55) {
        const spot = free.find((t) => canReserveInRoom(r, t.tx, t.tz));
        if (spot) {
          const cType = rng() < 0.42 ? 'chest_gilded' : 'chest_wood';
          pushChest(spot.tx, spot.tz, cType);
        }
      }
    } else if (area >= 24) {
      let placed = 0;
      for (const t of free) {
        if (placed >= 2) break;
        const cType = placed === 0 ? 'chest_gilded' : 'chest_wood';
        pushChest(t.tx, t.tz, cType);
        placed++;
      }
    } else if (free.length > 0 && rng() < 0.78) {
      const spot = free.find((t) => canReserveInRoom(r, t.tx, t.tz));
      if (spot) {
        const cType = rng() < 0.42 ? 'chest_gilded' : 'chest_wood';
        pushChest(spot.tx, spot.tz, cType);
      }
    }
  }

  // 7. Alchemy Stations (2-3 reachable across Entry / Mid / Sanctum)
  const tables = [];
  const entryRoom = rooms.find((r) => r._isEntry);
  const exitRoom = rooms.find((r) => r._isExit);
  const midRoomCandidates = rooms.filter((r) => !r._isEntry && !r._isExit && !r.secret && !r.special);
  midRoomCandidates.sort((a, b) => {
    if (isVaried) {
      const aOk = roomArea(a) >= 9 ? 1 : 0;
      const bOk = roomArea(b) >= 9 ? 1 : 0;
      if (aOk !== bOk) return bOk - aOk;
    }
    const aCx = (a.x0 + a.x1) * 0.5;
    const aCz = (a.z0 + a.z1) * 0.5;
    const bCx = (b.x0 + b.x1) * 0.5;
    const bCz = (b.z0 + b.z1) * 0.5;
    const aScore = Math.min(distToSpawn(aCx, aCz), distToExit(aCx, aCz));
    const bScore = Math.min(distToSpawn(bCx, bCz), distToExit(bCx, bCz));
    return bScore - aScore;
  });
  const tableTargets = [entryRoom, midRoomCandidates[0], exitRoom].filter(Boolean);
  for (const r of tableTargets) {
    const free = interiorTilesOf(r).filter((t) =>
      !isReserved(t.tx, t.tz) &&
      distToSpawn(t.tx, t.tz) >= 1.3 &&
      distToExit(t.tx, t.tz) >= 1.3 &&
      canReserveInRoom(r, t.tx, t.tz)
    );
    if (free.length > 0) {
      const pick = free[Math.floor(rng() * free.length)];
      tables.push({ tx: pick.tx, tz: pick.tz, rotY: r._isExit ? Math.PI * 0.5 : 0 });
      reserve(pick.tx, pick.tz);
    }
  }
  // Ensure at least 2 reachable Alchemy Stations if one target room was completely full
  if (tables.length < 2) {
    for (const r of midRoomCandidates.slice(1)) {
      if (tables.length >= 2) break;
      const free = interiorTilesOf(r).filter((t) =>
        !isReserved(t.tx, t.tz) &&
        distToSpawn(t.tx, t.tz) >= 1.3 &&
        distToExit(t.tx, t.tz) >= 1.3 &&
        canReserveInRoom(r, t.tx, t.tz)
      );
      if (free.length > 0) {
        tables.push({ tx: free[0].tx, tz: free[0].tz, rotY: 0 });
        reserve(free[0].tx, free[0].tz);
      }
    }
  }

  // 7b. Low Cover Blockers ('sarcophagus' and 'brazier') with strict doorway/spawn/exit clearance
  const blockers = [];
  const wantSarc = (isVaried ? 3 : 2) + Math.floor(rng() * 3); // 2..4 classic, 3..5 varied
  const wantBraz = (isVaried ? 3 : 2) + Math.floor(rng() * 3); // 2..4 classic, 3..5 varied
  const blockerRoomPool = shuffleInPlace(rooms.filter((r) => !r._isEntry && !r.secret && (!isVaried || roomArea(r) > 4)), rng);
  const blockerCandidates = [];
  for (const r of blockerRoomPool) {
    const free = shuffleInPlace(
      interiorTilesOf(r).filter((t) =>
        !isReserved(t.tx, t.tz) &&
        distToSpawn(t.tx, t.tz) >= 2.2 &&
        distToExit(t.tx, t.tz) >= 1.6 &&
        distFromSpawn.has(tileKey(t.tx, t.tz))
      ),
      rng,
    );
    for (const t of free) blockerCandidates.push({ tx: t.tx, tz: t.tz, isExit: !!r._isExit, room: r });
  }
  // Fallback pool: any reachable non-entry, non-secret, non-doorway free tile
  const blockerFallback = [];
  for (const [k, d] of distFromSpawn.entries()) {
    if (d < 2 || crackedSet.has(k) || doorwayClear.has(k) || occupied.has(k)) continue;
    const [tx, tz] = k.split(',').map(Number);
    if (tiles[tz][tx] === 0 || tiles[tz][tx] === 3) continue;
    if (entryRoom && tx >= entryRoom.x0 && tx <= entryRoom.x1 && tz >= entryRoom.z0 && tz <= entryRoom.z1) continue;
    if (distToExit(tx, tz) < 1.6) continue;
    const room = rooms.find((r) => tx >= r.x0 && tx <= r.x1 && tz >= r.z0 && tz <= r.z1) || null;
    if (isVaried && room && roomArea(room) <= 4) continue;
    blockerFallback.push({ tx, tz, isExit: false, room });
  }
  shuffleInPlace(blockerFallback, rng);
  const allBlockerSpots = [...blockerCandidates, ...blockerFallback];

  let placedSarc = 0;
  let placedBraz = 0;
  for (const spot of allBlockerSpots) {
    if (placedSarc >= wantSarc && placedBraz >= wantBraz) break;
    if (isReserved(spot.tx, spot.tz)) continue;
    if (spot.room && !canReserveInRoom(spot.room, spot.tx, spot.tz)) continue;
    if (placedSarc < wantSarc) {
      blockers.push({ tx: spot.tx, tz: spot.tz, type: 'sarcophagus', rotY: Math.floor(rng() * 4) * Math.PI * 0.5 });
      reserve(spot.tx, spot.tz);
      placedSarc++;
    } else if (placedBraz < wantBraz) {
      blockers.push({ tx: spot.tx, tz: spot.tz, type: 'brazier', rotY: rng() * Math.PI * 2 });
      reserve(spot.tx, spot.tz);
      placedBraz++;
    }
  }

  // 8. Urns (scaled by room area, sealed urns in secret vaults!)
  const urns = [];
  const urnTypes = ['urn_tall', 'urn_round', 'urn_sealed'];
  for (const r of rooms) {
    const area = roomArea(r);
    const free = shuffleInPlace(interiorTilesOf(r).filter((t) => !isReserved(t.tx, t.tz) && distToSpawn(t.tx, t.tz) >= 1.4 && distToExit(t.tx, t.tz) >= 1.4), rng);
    let maxUrns;
    if (area <= 4) maxUrns = 1;
    else if (area === 6) maxUrns = r.secret ? 2 : 1;
    else if (area === 9) maxUrns = 2;
    else if (area < 24) maxUrns = 3;
    else maxUrns = area >= 35 ? 5 : 4;

    let placed = 0;
    for (const t of free) {
      if (placed >= maxUrns) break;
      if (!canReserveInRoom(r, t.tx, t.tz)) continue;
      const uType = r.secret ? 'urn_sealed' : urnTypes[Math.floor(rng() * urnTypes.length)];
      urns.push({ tx: t.tx, tz: t.tz, type: uType });
      reserve(t.tx, t.tz);
      placed++;
    }
  }

  // 9. Volatile Powder Kegs (near keystones and mid chambers, safely away from spawn)
  const kegs = [];
  for (const r of rooms) {
    if (r._isEntry || r.secret) continue;
    const area = roomArea(r);
    if (area <= 4) continue;
    const free = shuffleInPlace(interiorTilesOf(r).filter((t) => !isReserved(t.tx, t.tz) && distToSpawn(t.tx, t.tz) >= 3.0 && distToExit(t.tx, t.tz) >= 1.6), rng);
    let want;
    if (area >= 16) want = r.destructible ? 3 : (rng() < 0.7 ? 2 : 1);
    else want = r.destructible ? 2 : (rng() < 0.55 ? 1 : 0);
    if (options?.mutators?.volatile_dungeon) want += 1;
    let placed = 0;
    for (const t of free) {
      if (placed >= want) break;
      if (!canReserveInRoom(r, t.tx, t.tz)) continue;
      kegs.push({ tx: t.tx, tz: t.tz });
      reserve(t.tx, t.tz);
      placed++;
    }
  }

  // 10. Healing Potion: EXACTLY ONE per floor in a reachable mid-dungeon room/alcove (>= 6 tiles from spawn)
  const reachableFreeMid = [];
  const reachableFallback = [];
  for (const [k, d] of distFromSpawn.entries()) {
    const [tx, tz] = k.split(',').map(Number);
    if (tiles[tz][tx] === 0 || tiles[tz][tx] === 3) continue;
    if (crackedSet.has(k)) continue;
    if (distToExit(tx, tz) < 1.2) continue;
    if (!occupied.has(k)) {
      if (d >= 6) reachableFreeMid.push({ tx, tz, d });
      if (d >= 4) reachableFallback.push({ tx, tz, d });
    }
  }
  shuffleInPlace(reachableFreeMid, rng);
  // Prefer tiles in a non-entry room interior around mid-distance
  const inRoom = (tx, tz) => rooms.some((r) => !r.secret && !r._isEntry && tx >= r.x0 && tx <= r.x1 && tz >= r.z0 && tz <= r.z1);
  const healMaxPrefDist = isVaried ? 24 : 18;
  reachableFreeMid.sort((a, b) => {
    const aScore = (inRoom(a.tx, a.tz) ? 10 : 0) + (a.d >= 7 && a.d <= healMaxPrefDist ? 4 : 0);
    const bScore = (inRoom(b.tx, b.tz) ? 10 : 0) + (b.d >= 7 && b.d <= healMaxPrefDist ? 4 : 0);
    return bScore - aScore;
  });
  let healingPotion;
  if (reachableFreeMid.length > 0) {
    healingPotion = { tx: reachableFreeMid[0].tx, tz: reachableFreeMid[0].tz };
  } else if (reachableFallback.length > 0) {
    reachableFallback.sort((a, b) => b.d - a.d);
    healingPotion = { tx: reachableFallback[0].tx, tz: reachableFallback[0].tz };
  } else {
    healingPotion = { tx: Math.round((playerSpawn.tx + exitTile.tx) * 0.5), tz: exitTile.tz };
  }
  const healKey = tileKey(healingPotion.tx, healingPotion.tz);
  reserve(healingPotion.tx, healingPotion.tz);

  // 10b. Extra Potion Pickups (4-6 classic, 5-7 varied across chambers/alcoves: 'ember'|'cluster'|'breach'|'gas')
  const potionPickups = [];
  const wantPickups = (isVaried ? 5 : 4) + Math.floor(rng() * 3); // 4..6 classic, 5..7 varied
  const pickupTypes = ['ember', 'cluster', 'breach', 'gas'];
  const pickupQueue = shuffleInPlace([...pickupTypes], rng);
  while (pickupQueue.length < wantPickups) {
    pickupQueue.push(pickupTypes[Math.floor(rng() * pickupTypes.length)]);
  }
  const pickupCandidates = [];
  for (const [k, d] of distFromSpawn.entries()) {
    if (d < 2 || k === healKey || crackedSet.has(k) || occupied.has(k)) continue;
    const [tx, tz] = k.split(',').map(Number);
    if (tiles[tz][tx] === 0 || tiles[tz][tx] === 3) continue;
    if (distToExit(tx, tz) < 1.2) continue;
    pickupCandidates.push({ tx, tz, inRoom: inRoom(tx, tz), doorway: doorwayClear.has(k) });
  }
  shuffleInPlace(pickupCandidates, rng);
  pickupCandidates.sort((a, b) => (b.inRoom ? 10 : 0) - (a.inRoom ? 10 : 0) + (a.doorway ? -5 : 0) - (b.doorway ? -5 : 0));
  for (let i = 0; i < pickupQueue.length && i < pickupCandidates.length; i++) {
    const p = pickupCandidates[i];
    potionPickups.push({ tx: p.tx, tz: p.tz, type: pickupQueue[i] });
    reserve(p.tx, p.tz);
  }

  // 11. Traps: balanced mix of ALL 4 types ('spikes', 'flame', 'goo', 'pentagram'), at least 2 of each, staggered phase
  const traps = [];
  const trapUsed = new Set([tileKey(playerSpawn.tx, playerSpawn.tz), tileKey(exitTile.tx, exitTile.tz), healKey]);
  const trapCandidatesPrimary = [];
  const trapCandidatesSecondary = [];

  for (const [k, d] of distFromSpawn.entries()) {
    if (d < 3 || trapUsed.has(k) || crackedSet.has(k)) continue;
    const [tx, tz] = k.split(',').map(Number);
    if (tiles[tz][tx] === 0 || tiles[tz][tx] === 3) continue;
    if (entryRoom && tx >= entryRoom.x0 && tx <= entryRoom.x1 && tz >= entryRoom.z0 && tz <= entryRoom.z1) continue;
    if (occupied.has(k)) continue;
    if (!doorwayClear.has(k)) trapCandidatesPrimary.push({ tx, tz });
    else trapCandidatesSecondary.push({ tx, tz });
  }
  shuffleInPlace(trapCandidatesPrimary, rng);
  shuffleInPlace(trapCandidatesSecondary, rng);
  const trapPool = [...trapCandidatesPrimary, ...trapCandidatesSecondary];

  // Guarantee 2 of each of the 4 types + extra scaled by floorNum (and +2 in varied mode)
  const extraTraps = Math.min(4, Math.max(0, floorNum - 1)) + (isVaried ? 2 : 0);
  const allTypes = ['spikes', 'flame', 'goo', 'pentagram'];
  const trapQueue = ['spikes', 'flame', 'goo', 'pentagram', 'spikes', 'flame', 'goo', 'pentagram'];
  for (let i = 0; i < extraTraps; i++) {
    trapQueue.push(allTypes[Math.floor(rng() * allTypes.length)]);
  }

  for (let i = 0; i < trapQueue.length && i < trapPool.length; i++) {
    const t = trapPool[i];
    const phase = Number(((i * 0.67 + rng() * 0.45) % 4.45).toFixed(2));
    traps.push({ tx: t.tx, tz: t.tz, type: trapQueue[i], phase });
    trapUsed.add(tileKey(t.tx, t.tz));
  }

  // 11b. Thematic 3D Reagent Floor Pickups (6-9 classic, 8-11 varied per floor: 'sulfur' | 'moss' | 'iron' | 'aether')
  // Guarantees >= 1 of each kind reachable without breaching secret walls, plus bonus aether in secret vaults.
  const reagentPickups = [];
  const wantReagents = (isVaried ? 8 : 6) + Math.floor(rng() * 4); // 6..9 classic, 8..11 varied
  const reagentKinds = ['sulfur', 'moss', 'iron', 'aether'];
  const reagentUsed = new Set([tileKey(playerSpawn.tx, playerSpawn.tz), tileKey(exitTile.tx, exitTile.tz), healKey]);

  const isReagentSpotOk = (tx, tz, allowSecret = false) => {
    const k = tileKey(tx, tz);
    if (tiles[tz][tx] === 0) return false;
    if (!allowSecret && (tiles[tz][tx] === 3 || !distFromSpawn.has(k))) return false;
    if (crackedSet.has(k) || occupied.has(k) || trapUsed.has(k) || reagentUsed.has(k)) return false;
    if (distToSpawn(tx, tz) < 1.5 || distToExit(tx, tz) < 1.2) return false;
    return true;
  };

  const roomsWithKegs = new Set();
  for (const kg of kegs) {
    for (const r of rooms) {
      if (kg.tx >= r.x0 && kg.tx <= r.x1 && kg.tz >= r.z0 && kg.tz <= r.z1) roomsWithKegs.add(r.id);
    }
  }

  const pickReagentSpot = (kind, allowSecret = false) => {
    const preferred = [];
    const secondary = [];
    const doorwayFallback = [];

    const checkTile = (tx, tz, prefFlag) => {
      if (!isReagentSpotOk(tx, tz, allowSecret)) return;
      const k = tileKey(tx, tz);
      if (doorwayClear.has(k)) {
        doorwayFallback.push({ tx, tz });
      } else if (prefFlag) {
        preferred.push({ tx, tz });
      } else {
        secondary.push({ tx, tz });
      }
    };

    if (allowSecret) {
      for (const r of rooms) {
        if (!r.secret) continue;
        for (const t of interiorTilesOf(r)) checkTile(t.tx, t.tz, true);
      }
    }

    for (const [k] of distFromSpawn.entries()) {
      const [tx, tz] = k.split(',').map(Number);
      const room = rooms.find((r) => tx >= r.x0 && tx <= r.x1 && tz >= r.z0 && tz <= r.z1);
      let isPref = false;
      if (kind === 'sulfur') {
        isPref = Boolean(room && (room.destructible || roomsWithKegs.has(room.id)));
      } else if (kind === 'moss') {
        isPref = Boolean(room && !room.destructible && !room.secret && !room._isEntry);
      } else if (kind === 'iron') {
        isPref = Boolean(!room || (!room.destructible && !room.secret));
      } else if (kind === 'aether') {
        isPref = Boolean(room && (room.destructible || room.secret));
      }
      checkTile(tx, tz, isPref);
    }

    const bucket = preferred.length > 0 ? preferred : (secondary.length > 0 ? secondary : doorwayFallback);
    if (bucket.length === 0) return null;
    return bucket[Math.floor(rng() * bucket.length)];
  };

  // Guarantee at least 1 reachable pickup of each of the 4 reagent kinds
  for (const kind of reagentKinds) {
    const spot = pickReagentSpot(kind, false);
    if (spot) {
      reagentPickups.push({ tx: spot.tx, tz: spot.tz, kind });
      const k = tileKey(spot.tx, spot.tz);
      reagentUsed.add(k);
      occupied.add(k);
    }
  }

  // Optional bonus aether crystal inside a Secret Vault!
  if (reagentPickups.length < wantReagents) {
    const vaultSpot = pickReagentSpot('aether', true);
    if (vaultSpot) {
      const inSecret = rooms.some((r) => r.secret && vaultSpot.tx >= r.x0 && vaultSpot.tx <= r.x1 && vaultSpot.tz >= r.z0 && vaultSpot.tz <= r.z1);
      if (inSecret) {
        reagentPickups.push({ tx: vaultSpot.tx, tz: vaultSpot.tz, kind: 'aether' });
        const k = tileKey(vaultSpot.tx, vaultSpot.tz);
        reagentUsed.add(k);
        occupied.add(k);
      }
    }
  }

  // Fill remaining reagent slots up to wantReagents (6..9) with thematic variety
  const extraQueue = shuffleInPlace([...reagentKinds, 'sulfur', 'moss', 'iron'], rng);
  for (let i = 0; i < extraQueue.length && reagentPickups.length < wantReagents; i++) {
    const kind = extraQueue[i];
    const spot = pickReagentSpot(kind, false);
    if (spot) {
      reagentPickups.push({ tx: spot.tx, tz: spot.tz, kind });
      const k = tileKey(spot.tx, spot.tz);
      reagentUsed.add(k);
      occupied.add(k);
    }
  }

  // Build blocked set for patrol validation (solid pillars + keystones + cracked walls)
  const solidStatic = new Set([...crackedSet]);
  for (const p of pillars) solidStatic.add(tileKey(p.tx, p.tz));
  for (const ks of keystones) solidStatic.add(tileKey(ks.tx, ks.tz));

  // 12. Goblins (Grunts, Bombers, Brutes scaled by floorNum) with valid 2-4 tile patrols
  // Issue #4: Never spawn goblins inside Entry Antechamber or within 4.5 tiles of playerSpawn!
  const goblins = [];
  const goblinUsed = new Set([tileKey(playerSpawn.tx, playerSpawn.tz), tileKey(exitTile.tx, exitTile.tz), healKey]);
  const inEntryRoom = (tx, tz) => Boolean(entryRoom && tx >= entryRoom.x0 && tx <= entryRoom.x1 && tz >= entryRoom.z0 && tz <= entryRoom.z1);
  const isGoblinSpotOk = (tx, tz, minDist = 4.5) => {
    const k = tileKey(tx, tz);
    if (!distFromSpawn.has(k)) return false;
    if (tiles[tz][tx] === 0 || tiles[tz][tx] === 3) return false;
    if (inEntryRoom(tx, tz)) return false;
    if (solidStatic.has(k) || occupied.has(k) || trapUsed.has(k) || goblinUsed.has(k)) return false;
    if (distToSpawn(tx, tz) < minDist) return false;
    return true;
  };

  // Collect candidate spawn tiles across non-secret, non-entry reachable rooms & corridors
  const goblinRoomSpots = [];
  const goblinCorridorSpots = [];
  for (const [k, d] of distFromSpawn.entries()) {
    const [tx, tz] = k.split(',').map(Number);
    if (!isGoblinSpotOk(tx, tz, 4.5)) continue;
    if (d < 4) continue;
    if (inRoom(tx, tz)) goblinRoomSpots.push({ tx, tz });
    else goblinCorridorSpots.push({ tx, tz });
  }
  shuffleInPlace(goblinRoomSpots, rng);
  shuffleInPlace(goblinCorridorSpots, rng);
  const goblinPool = [...goblinRoomSpots, ...goblinCorridorSpots];

  const rawGoblinsPerLevel = Number(options?.goblinsPerLevel);
  const configuredBase = Number.isFinite(rawGoblinsPerLevel)
    ? Math.max(0, Math.min(24, Math.round(rawGoblinsPerLevel)))
    : 8;
  const perFloorExtra = configuredBase > 0 ? Math.max(1, Math.round(configuredBase * 0.25)) : 0;
  const extraCap = configuredBase > 0 ? Math.max(3, Math.round(configuredBase * 0.75)) : 0;
  const baseGoblins = configuredBase + Math.min(extraCap, Math.max(0, floorNum - 1) * perFloorExtra);
  const goblinRoles = [
    'goblin_grunt',
    'goblin_bomber',
    'goblin_brute',
    'goblin_grunt',
    'goblin_bomber',
    'goblin_grunt',
    'goblin_brute',
    'goblin_bomber',
  ];

  for (let i = 0; i < goblinPool.length && goblins.length < baseGoblins; i++) {
    const spot = goblinPool[i];
    if (goblinUsed.has(tileKey(spot.tx, spot.tz))) continue;
    const type = goblinRoles[i % goblinRoles.length];
    const patrol = buildPatrol(spot.tx, spot.tz, distFromSpawn, solidStatic, rng, 4);
    goblins.push({ tx: spot.tx, tz: spot.tz, type, patrol });
    goblinUsed.add(tileKey(spot.tx, spot.tz));
  }

  // 12b. Mini-boss: Kiln Overseer on every 3rd floor (floorNum % 3 === 0)
  let boss = null;
  if (floorNum % 3 === 0) {
    const bossCandidates = [];
    for (const r of rooms) {
      if (r._isEntry || r.secret || roomArea(r) < 9) continue;
      const roomFree = interiorTilesOf(r).filter((t) => {
        const k = tileKey(t.tx, t.tz);
        if (!distFromSpawn.has(k) || tiles[t.tz][t.tx] === 0 || tiles[t.tz][t.tx] === 3) return false;
        if (solidStatic.has(k) || occupied.has(k) || trapUsed.has(k) || k === healKey) return false;
        if (distToSpawn(t.tx, t.tz) < 6 || distToExit(t.tx, t.tz) < 1.2) return false;
        return true;
      });
      if (roomFree.length > 0) {
        const score = (r.destructible ? 20 : 0) + (r._isExit ? -4 : 10) + roomFree.length;
        bossCandidates.push({ room: r, tiles: roomFree, score });
      }
    }
    bossCandidates.sort((a, b) => b.score - a.score);
    let bossSpot = null;
    if (bossCandidates.length > 0) {
      const picked = bossCandidates[0].tiles;
      bossSpot = picked[Math.floor(rng() * picked.length)];
    } else {
      for (const [k, d] of distFromSpawn.entries()) {
        if (d < 6 || solidStatic.has(k) || occupied.has(k) || trapUsed.has(k) || k === healKey) continue;
        const [tx, tz] = k.split(',').map(Number);
        if (tiles[tz][tx] === 0 || tiles[tz][tx] === 3 || inEntryRoom(tx, tz)) continue;
        bossSpot = { tx, tz };
        break;
      }
    }
    if (bossSpot) {
      const bk = tileKey(bossSpot.tx, bossSpot.tz);
      goblinUsed.add(bk);
      boss = {
        tx: bossSpot.tx,
        tz: bossSpot.tz,
        type: 'boss_kiln_golem',
        name: 'Kiln Overseer',
        patrol: buildPatrol(bossSpot.tx, bossSpot.tz, distFromSpawn, solidStatic, rng, 3),
      };
    }
  }

  // 13. Lone Goblin Thief: EXACTLY ONE per floor in a mid-dungeon room with valid patrol
  let thiefSpot = null;
  const thiefCandidates = [];
  for (const [k, d] of distFromSpawn.entries()) {
    if (d < 6 || solidStatic.has(k) || occupied.has(k) || trapUsed.has(k) || k === healKey) continue;
    const [tx, tz] = k.split(',').map(Number);
    if (tiles[tz][tx] === 0 || tiles[tz][tx] === 3) continue;
    if (distToExit(tx, tz) < 1.5) continue;
    if (goblinUsed.has(k)) continue;
    thiefCandidates.push({ tx, tz, inRoom: inRoom(tx, tz), d });
  }
  shuffleInPlace(thiefCandidates, rng);
  thiefCandidates.sort((a, b) => (b.inRoom ? 10 : 0) - (a.inRoom ? 10 : 0));
  if (thiefCandidates.length > 0) {
    thiefSpot = { tx: thiefCandidates[0].tx, tz: thiefCandidates[0].tz };
  } else {
    // Fallback to any walkable non-secret tile farthest from spawn
    let best = { tx: exitTile.tx, tz: exitTile.tz, d: -1 };
    for (const [k, d] of distFromSpawn.entries()) {
      if (solidStatic.has(k) || k === healKey) continue;
      const [tx, tz] = k.split(',').map(Number);
      if (tiles[tz][tx] === 0 || tiles[tz][tx] === 3) continue;
      if (d > best.d) best = { tx, tz, d };
    }
    thiefSpot = { tx: best.tx, tz: best.tz };
  }
  const thief = {
    tx: thiefSpot.tx,
    tz: thiefSpot.tz,
    patrol: buildPatrol(thiefSpot.tx, thiefSpot.tz, distFromSpawn, solidStatic, rng, 4),
  };

  // Strip internal underscore fields from public room objects
  const publicRooms = rooms.map(({ id, name, x0, z0, x1, z1, width, height, sizeClass, destructible, destroyed, secret, safeCenter, special }) => ({
    id, name, x0, z0, x1, z1, width: width ?? (x1 - x0 + 1), height: height ?? (z1 - z0 + 1), sizeClass: sizeClass || 'standard',
    destructible, destroyed, secret, safeCenter, special: special || null,
  }));

  const specialRoom = specialTargetRoom
    ? {
        id: specialTargetRoom.id,
        type: specialType,
        name: SPECIAL_ROOM_NAMES[specialType],
        room: publicRooms.find((pr) => pr.id === specialTargetRoom.id) || null,
        centerTx: specialCenter.tx,
        centerTz: specialCenter.tz,
        props: specialProps,
      }
    : null;

  const toWorld = (tx, tz) => ({
    x: (tx - W / 2 + 0.5) * TILE_SIZE,
    z: (tz - H / 2 + 0.5) * TILE_SIZE,
  });

  const secretCount = publicRooms.filter((r) => r.secret).length;
  const roomAreas = publicRooms.map((r) => r.width * r.height);
  const smallRoomCount = roomAreas.filter((a) => a < 9).length;
  const largeRoomCount = roomAreas.filter((a) => a > 9).length;
  const minRoomArea = roomAreas.length > 0 ? Math.min(...roomAreas) : 0;
  const maxRoomArea = roomAreas.length > 0 ? Math.max(...roomAreas) : 0;
  const floorTheme = FLOOR_THEMES[(Math.max(1, floorNum) - 1) % FLOOR_THEMES.length];

  return {
    W,
    H,
    floorNum,
    floorTheme,
    seed: floorSeedStr,
    tiles,
    rooms: publicRooms,
    specialRoom,
    toWorld,
    playerSpawn,
    exitTile,
    archSpots,
    crackedWalls,
    pillars,
    keystones,
    urns,
    chests,
    kegs,
    tables,
    blockers,
    traps,
    potionPickups,
    reagentPickups,
    healingPotion,
    goblins,
    boss,
    thief,
    wfcMeta: {
      attempts,
      gridW,
      gridH,
      roomCount: publicRooms.length,
      secretCount,
      goblinsPerLevel: configuredBase,
      roomSizeMode,
      smallRoomCount,
      largeRoomCount,
      minRoomArea,
      maxRoomArea,
    },
  };
}
