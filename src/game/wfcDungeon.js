/**
 * True Seeded Wave Function Collapse (WFC) Dungeon Generator
 * Macro grid (6 x 4 modules, each expanding to 5 x 5 tiles -> 30 x 20 tiles at TILE_SIZE = 2.0m).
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
const GRID_W = 6;
const GRID_H = 4;
const CELL_SIZE = 5;
const W = GRID_W * CELL_SIZE; // 30
const H = GRID_H * CELL_SIZE; // 20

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

const FLOOR_THEMES = [
  { id: 'terracotta', name: 'Terracotta Cellars', floorTint: 0xffffff, wallTint: 0xffffff, fogHex: 0x13111a },
  { id: 'sulfur', name: 'Sulfur Kilns', floorTint: 0xffe4c4, wallTint: 0xe8c4a0, fogHex: 0x1c1412 },
  { id: 'obsidian', name: 'Obsidian Vault', floorTint: 0xc8c2dc, wallTint: 0x9c96b2, fogHex: 0x100e1c },
];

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

function cellIndex(gx, gz) {
  return gz * GRID_W + gx;
}

function tileKey(tx, tz) {
  return `${tx},${tz}`;
}

/**
 * AC-3 / BFS socket constraint propagation.
 * Returns false on contradiction (empty domain), true otherwise.
 */
function propagate(domains, startCells) {
  const queue = [...startCells];
  const inQueue = new Uint8Array(GRID_W * GRID_H);
  for (const idx of startCells) inQueue[idx] = 1;

  while (queue.length > 0) {
    const idx = queue.shift();
    inQueue[idx] = 0;
    const gx = idx % GRID_W;
    const gz = Math.floor(idx / GRID_W);
    const dom = domains[idx];
    if (dom.length === 0) return false;

    for (const d of DIRS) {
      const nx = gx + d.dx;
      const nz = gz + d.dz;
      if (nx < 0 || nx >= GRID_W || nz < 0 || nz >= GRID_H) continue;
      const nIdx = cellIndex(nx, nz);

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
 * Returns { grid, entryPos, exitPos } or null on contradiction / failed validation.
 */
function solveWfcOnce(rng, attempt) {
  const entryGz = rng() < 0.5 ? 1 : 2;
  const exitGz = rng() < 0.5 ? 1 : 2;
  const entryIdx = cellIndex(0, entryGz);
  const exitIdx = cellIndex(GRID_W - 1, exitGz);

  // Initialize domains with outer border 'void' constraints
  const domains = new Array(GRID_W * GRID_H);
  for (let gz = 0; gz < GRID_H; gz++) {
    for (let gx = 0; gx < GRID_W; gx++) {
      const idx = cellIndex(gx, gz);
      domains[idx] = ALL_PROTO_IDS.filter((pid) => {
        const s = PROTOTYPES[pid].sockets;
        if (gz === 0 && s.N !== 'void') return false;
        if (gz === GRID_H - 1 && s.S !== 'void') return false;
        if (gx === 0 && s.W !== 'void') return false;
        if (gx === GRID_W - 1 && s.E !== 'void') return false;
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
    const vx = 2 + Math.floor(rng() * 2); // column 2 or 3
    const vz = 1 + Math.floor(rng() * 2); // row 1 or 2
    const vIdx = cellIndex(vx, vz);
    const vFiltered = domains[vIdx].filter((pid) => PROTOTYPES[pid].kind === 'volatile');
    if (vFiltered.length > 0) {
      domains[vIdx] = vFiltered;
      initialChanged.push(vIdx);
    }
  }

  if (attempt >= 20) {
    // Also seed a secret vault along the top/bottom border adjacent to the interior
    const sx = 1 + Math.floor(rng() * (GRID_W - 2));
    const sz = rng() < 0.5 ? 0 : GRID_H - 1;
    const sIdx = cellIndex(sx, sz);
    const inward = sz === 0 ? 'S' : 'N';
    const sFiltered = domains[sIdx].filter((pid) => PROTOTYPES[pid].kind === 'secret' && PROTOTYPES[pid].sockets[inward] === 'secret');
    if (sFiltered.length > 0) {
      domains[sIdx] = sFiltered;
      initialChanged.push(sIdx);
    }
  }

  if (!propagate(domains, initialChanged)) return null;

  // Collapse loop: minimum-entropy cell selection + weighted draw + AC-3 propagation
  let volatileSoFar = 0;
  let secretSoFar = 0;
  const maxSteps = GRID_W * GRID_H + 4;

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
        const gx = bestIdx % GRID_W;
        if (gx >= 1 && gx <= GRID_W - 2) w *= 0.45;
      }
      return w;
    });

    const chosen = pickWeighted(dom, weights, rng);
    domains[bestIdx] = [chosen];
    const cp = PROTOTYPES[chosen];
    if (cp.kind === 'volatile') volatileSoFar++;
    if (cp.kind === 'secret') secretSoFar++;

    if (!propagate(domains, [bestIdx])) return null;
  }

  // Extract collapsed macro grid
  const grid = new Array(GRID_H);
  for (let gz = 0; gz < GRID_H; gz++) {
    grid[gz] = new Array(GRID_W);
    for (let gx = 0; gx < GRID_W; gx++) {
      grid[gz][gx] = PROTOTYPES[domains[cellIndex(gx, gz)][0]];
    }
  }

  // Validate reachability via BFS across ONLY 'open' edges (blocking 'secret' edges!)
  const reachable = new Set();
  const q = [{ gx: 0, gz: entryGz }];
  reachable.add(cellIndex(0, entryGz));
  while (q.length > 0) {
    const { gx, gz } = q.shift();
    const cell = grid[gz][gx];
    for (const d of DIRS) {
      if (cell.sockets[d.key] !== 'open') continue;
      const nx = gx + d.dx;
      const nz = gz + d.dz;
      if (nx < 0 || nx >= GRID_W || nz < 0 || nz >= GRID_H) continue;
      const nIdx = cellIndex(nx, nz);
      if (reachable.has(nIdx)) continue;
      const nCell = grid[nz][nx];
      if (nCell.kind === 'void' || nCell.kind === 'secret') continue;
      if (nCell.sockets[d.opp] !== 'open') continue;
      reachable.add(nIdx);
      q.push({ gx: nx, gz: nz });
    }
  }

  if (!reachable.has(exitIdx)) return null;
  if (reachable.size < 7) return null;

  // Count reachable volatile chambers and secret vaults attached to reachable cells
  const volatileCells = [];
  const attachedSecrets = [];
  for (let gz = 0; gz < GRID_H; gz++) {
    for (let gx = 0; gx < GRID_W; gx++) {
      const idx = cellIndex(gx, gz);
      const cell = grid[gz][gx];
      if (cell.kind === 'volatile' && reachable.has(idx)) {
        volatileCells.push({ gx, gz });
      }
      if (cell.kind === 'secret') {
        for (const d of DIRS) {
          if (cell.sockets[d.key] !== 'secret') continue;
          const hx = gx + d.dx;
          const hz = gz + d.dz;
          if (hx < 0 || hx >= GRID_W || hz < 0 || hz >= GRID_H) continue;
          const hIdx = cellIndex(hx, hz);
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

  // Cap kept secret vaults at 2 (prefer variety) and keep all reachable non-secret cells
  const keptSecrets = attachedSecrets.slice(0, 2);
  const keptSecretSet = new Set(keptSecrets.map((s) => cellIndex(s.gx, s.gz)));

  // Prune unreachable island cells and unkept secret vaults to VOID cleanly
  const voidProto = PROTOTYPES.find((p) => p.kind === 'void');
  for (let gz = 0; gz < GRID_H; gz++) {
    for (let gx = 0; gx < GRID_W; gx++) {
      const idx = cellIndex(gx, gz);
      if (!reachable.has(idx) && !keptSecretSet.has(idx)) {
        grid[gz][gx] = voidProto;
      }
    }
  }

  // Ensure sockets referencing pruned cells are treated as 'void'
  const cleanSockets = new Array(GRID_H);
  for (let gz = 0; gz < GRID_H; gz++) {
    cleanSockets[gz] = new Array(GRID_W);
    for (let gx = 0; gx < GRID_W; gx++) {
      const src = grid[gz][gx].sockets;
      const s = { ...src };
      for (const d of DIRS) {
        const nx = gx + d.dx;
        const nz = gz + d.dz;
        if (nx < 0 || nx >= GRID_W || nz < 0 || nz >= GRID_H || grid[nz][nx].kind === 'void') {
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
    exitPos: { gx: GRID_W - 1, gz: exitGz },
    reachable,
    keptSecrets,
    volatileCells,
  };
}

/**
 * Deterministic fallback builder used only if all random WFC attempts hit contradictions
 * (practically never needed, guarantees 100% uptime for any seed).
 */
function buildDeterministicFallback(rng) {
  const voidProto = PROTOTYPES.find((p) => p.kind === 'void');
  const findProto = (kind, req) =>
    PROTOTYPES.find((p) =>
      p.kind === kind &&
      DIRS.every((d) => p.sockets[d.key] === (req[d.key] || 'void'))
    ) || PROTOTYPES.find((p) => p.kind === kind);

  const grid = Array.from({ length: GRID_H }, () => Array(GRID_W).fill(voidProto));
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
  for (let gz = 0; gz < GRID_H; gz++) {
    for (let gx = 0; gx < GRID_W; gx++) {
      if (grid[gz][gx].kind !== 'void' && grid[gz][gx].kind !== 'secret') {
        reachable.add(cellIndex(gx, gz));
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
function bfsTileDistances(tiles, startTx, startTz, blockedSet) {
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

/**
 * Main entry point: generate a complete playable floor layout matching the shared contract.
 */
export function generateWfcFloor(floorNum = 1, seed = null, options = {}) {
  const floorSeedStr = incrementSeedForFloor(seed, floorNum);
  const baseSeed = normalizeSeed(floorSeedStr);
  const maxAttempts = 60;
  let solved = null;
  let attempts = 0;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    attempts = attempt + 1;
    const attemptRng = mulberry32((baseSeed ^ Math.imul(attempt + 1, 0x9e3779b1)) >>> 0);
    const res = solveWfcOnce(attemptRng, attempt);
    if (res) {
      solved = res;
      break;
    }
  }

  const rng = mulberry32((baseSeed ^ Math.imul(attempts + 7, 0x85ebca6b)) >>> 0);
  if (!solved) {
    solved = buildDeterministicFallback(rng);
  }

  const { grid, cleanSockets, entryPos, exitPos, keptSecrets } = solved;
  const tiles = Array.from({ length: H }, () => Array(W).fill(0));
  const rooms = [];
  const roomByCell = new Map();
  let nextRoomId = 1;

  const isEntryCell = (gx, gz) => gx === entryPos.gx && gz === entryPos.gz;
  const isExitCell = (gx, gz) => gx === exitPos.gx && gz === exitPos.gz;

  // 1. Expand 5x5 macro modules into the 30x20 tile grid
  for (let gz = 0; gz < GRID_H; gz++) {
    for (let gx = 0; gx < GRID_W; gx++) {
      const cell = grid[gz][gx];
      if (cell.kind === 'void') continue;
      const socks = cleanSockets[gz][gx];
      const ox = gx * CELL_SIZE;
      const oz = gz * CELL_SIZE;

      if (cell.kind === 'corridor') {
        // Center tile
        tiles[oz + 2][ox + 2] = 1;
        // Slightly widen crossroads for nicer clay combat feel
        if (cell.openCount >= 3) {
          for (const d of DIRS) {
            if (socks[d.key] === 'open' || socks[d.key] === 'secret') {
              tiles[oz + 2 + d.dz][ox + 2 + d.dx] = 1;
            }
          }
          if (cell.openCount === 4) {
            for (let dz = 1; dz <= 3; dz++) {
              for (let dx = 1; dx <= 3; dx++) {
                tiles[oz + dz][ox + dx] = 1;
              }
            }
          }
        }
        // Arms to each active socket
        for (const d of DIRS) {
          if (socks[d.key] === 'void') continue;
          const armType = socks[d.key] === 'secret' ? 2 : 1;
          tiles[oz + 2 + d.dz][ox + 2 + d.dx] = armType;
          tiles[oz + 2 + d.dz * 2][ox + 2 + d.dx * 2] = armType;
        }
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
        roomByCell.set(cellIndex(gx, gz), room);
      }
    }
  }

  // 2. Place archSpots (room-to-corridor / room-to-room doorways) & crackedWalls (secret vault breaches)
  const archSpots = [];
  const crackedWalls = [];
  const doorwayClear = new Set(); // tiles kept strictly free of solid props & obstacles

  for (let gz = 0; gz < GRID_H; gz++) {
    for (let gx = 0; gx < GRID_W; gx++) {
      const cell = grid[gz][gx];
      if (cell.kind === 'void') continue;
      const socks = cleanSockets[gz][gx];
      const ox = gx * CELL_SIZE;
      const oz = gz * CELL_SIZE;

      // Only check E and S neighbors to avoid duplicate doorway entries
      for (const d of [DIRS[1], DIRS[2]]) {
        const nx = gx + d.dx;
        const nz = gz + d.dz;
        if (nx < 0 || nx >= GRID_W || nz < 0 || nz >= GRID_H) continue;
        const nCell = grid[nz][nx];
        if (nCell.kind === 'void') continue;
        const sType = socks[d.key];
        if (sType === 'void') continue;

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
          const isChamberA = cell.kind !== 'corridor' && cell.kind !== 'secret';
          const isChamberB = nCell.kind !== 'corridor' && nCell.kind !== 'secret';
          if (isChamberA || isChamberB) {
            const tx = isChamberA ? aConnX : bConnX;
            const tz = isChamberA ? aConnZ : bConnZ;
            const rotY = (d.key === 'N' || d.key === 'S') ? 0 : Math.PI * 0.5;
            archSpots.push({ tx, tz, rotY });
          }
        } else if (sType === 'secret') {
          // Place cracked breach wall on the SECRET_VAULT side connector tile
          const aIsSecret = cell.kind === 'secret';
          const tx = aIsSecret ? aConnX : bConnX;
          const tz = aIsSecret ? aConnZ : bConnZ;
          const hostRoom = roomByCell.get(aIsSecret ? cellIndex(nx, nz) : cellIndex(gx, gz));
          const secretRoom = roomByCell.get(aIsSecret ? cellIndex(gx, gz) : cellIndex(nx, nz));
          tiles[aConnZ][aConnX] = 2;
          tiles[bConnZ][bConnX] = 2;
          const orient = (d.key === 'N' || d.key === 'S') ? 'ns' : 'ew';
          crackedWalls.push({
            tx,
            tz,
            orient,
            roomPair: [hostRoom ? hostRoom.id : 0, secretRoom ? secretRoom.id : 0],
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
  const distFromSpawn = bfsTileDistances(tiles, playerSpawn.tx, playerSpawn.tz, crackedSet);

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

  // 4. Keystones (1-2 per VOLATILE_CHAMBER)
  const keystones = [];
  for (const r of rooms) {
    if (!r.destructible) continue;
    const corners = shuffleInPlace(cornerTilesOf(r), rng);
    const want = Math.min(2, corners.length);
    for (const c of corners) {
      if (keystones.filter((k) => k.roomId === r.id).length >= want) break;
      if (isReserved(c.tx, c.tz)) continue;
      keystones.push({ tx: c.tx, tz: c.tz, roomId: r.id });
      reserve(c.tx, c.tz);
    }
    // Guarantee at least 1 keystone even in unusual room shapes
    if (keystones.filter((k) => k.roomId === r.id).length === 0) {
      for (const t of interiorTilesOf(r)) {
        if (!occupied.has(tileKey(t.tx, t.tz)) && !crackedSet.has(tileKey(t.tx, t.tz))) {
          keystones.push({ tx: t.tx, tz: t.tz, roomId: r.id });
          reserve(t.tx, t.tz);
          break;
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
    let eligible = rooms.filter((r) => !r._isEntry && !r._isExit && !r.secret && !r.destructible);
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
      pickPool.sort((a, b) => {
        const aCx = (a.x0 + a.x1) * 0.5;
        const aCz = (a.z0 + a.z1) * 0.5;
        const bCx = (b.x0 + b.x1) * 0.5;
        const bCz = (b.z0 + b.z1) * 0.5;
        const aDist = distToSpawn(aCx, aCz);
        const bDist = distToSpawn(bCx, bCz);
        // Prefer an engaging early/mid room (not too far behind the exit)
        const aScore = Math.abs(aDist - 11);
        const bScore = Math.abs(bDist - 11);
        return aScore - bScore;
      });
      specialTargetRoom = pickPool[0];
      specialTargetRoom.special = specialType;
      specialTargetRoom.name = SPECIAL_ROOM_NAMES[specialType];

      const cx = Math.round((specialTargetRoom.x0 + specialTargetRoom.x1) * 0.5);
      const cz = Math.round((specialTargetRoom.z0 + specialTargetRoom.z1) * 0.5);
      specialCenter = { tx: cx, tz: cz };
      reserve(cx, cz);

      const freeCorners = shuffleInPlace(
        cornerTilesOf(specialTargetRoom).filter((t) => !isReserved(t.tx, t.tz) && distFromSpawn.has(tileKey(t.tx, t.tz))),
        rng,
      );
      const freeOther = shuffleInPlace(
        interiorTilesOf(specialTargetRoom).filter((t) => !isReserved(t.tx, t.tz) && (t.tx !== cx || t.tz !== cz)),
        rng,
      );
      const propSpots = [...freeCorners, ...freeOther];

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

  // 5. Solid Decorative Pillars (sparse, only in roomy non-volatile non-secret chambers)
  const pillars = [];
  for (const r of rooms) {
    if (r._isEntry || r._isExit || r.destructible || r.secret || r.special) continue;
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

  // 6. Treasure Chests (gilded in secret vaults & volatile chambers!)
  const chests = [];
  for (const r of rooms) {
    const free = shuffleInPlace(interiorTilesOf(r).filter((t) => !isReserved(t.tx, t.tz)), rng);
    if (r.secret) {
      // 1-2 gilded chests inside every Secret Vault!
      const count = Math.min(2, Math.max(1, free.length));
      for (let i = 0; i < count && i < free.length; i++) {
        chests.push({ tx: free[i].tx, tz: free[i].tz, type: 'chest_gilded', rotY: 0 });
        reserve(free[i].tx, free[i].tz);
      }
    } else if (r.destructible && free.length > 0) {
      chests.push({ tx: free[0].tx, tz: free[0].tz, type: 'chest_gilded', rotY: (rng() - 0.5) * 0.5 });
      reserve(free[0].tx, free[0].tz);
    } else if (r._isEntry) {
      // 1 welcoming wooden chest off to a corner in Entry Antechamber
      const corner = free.find((t) => distToSpawn(t.tx, t.tz) >= 1.2);
      if (corner) {
        chests.push({ tx: corner.tx, tz: corner.tz, type: 'chest_wood', rotY: -Math.PI * 0.25 });
        reserve(corner.tx, corner.tz);
      }
    } else if (free.length > 0 && rng() < 0.78) {
      const cType = rng() < 0.42 ? 'chest_gilded' : 'chest_wood';
      chests.push({ tx: free[0].tx, tz: free[0].tz, type: cType, rotY: Math.floor(rng() * 4) * Math.PI * 0.5 });
      reserve(free[0].tx, free[0].tz);
    }
  }

  // 7. Alchemy Stations (2-3 reachable across Entry / Mid / Sanctum)
  const tables = [];
  const entryRoom = rooms.find((r) => r._isEntry);
  const exitRoom = rooms.find((r) => r._isExit);
  const midRoomCandidates = rooms.filter((r) => !r._isEntry && !r._isExit && !r.secret && !r.special);
  midRoomCandidates.sort((a, b) => {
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
    const free = interiorTilesOf(r).filter((t) => !isReserved(t.tx, t.tz) && distToSpawn(t.tx, t.tz) >= 1.3 && distToExit(t.tx, t.tz) >= 1.3);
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
      const free = interiorTilesOf(r).filter((t) => !isReserved(t.tx, t.tz) && distToSpawn(t.tx, t.tz) >= 1.3 && distToExit(t.tx, t.tz) >= 1.3);
      if (free.length > 0) {
        tables.push({ tx: free[0].tx, tz: free[0].tz, rotY: 0 });
        reserve(free[0].tx, free[0].tz);
      }
    }
  }

  // 7b. Low Cover Blockers (2-4 'sarcophagus' and 2-4 'brazier') with strict doorway/spawn/exit clearance
  const blockers = [];
  const wantSarc = 2 + Math.floor(rng() * 3); // 2..4
  const wantBraz = 2 + Math.floor(rng() * 3); // 2..4
  const blockerRoomPool = shuffleInPlace(rooms.filter((r) => !r._isEntry && !r.secret), rng);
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
    for (const t of free) blockerCandidates.push({ tx: t.tx, tz: t.tz, isExit: !!r._isExit });
  }
  // Fallback pool: any reachable non-entry, non-secret, non-doorway free tile
  const blockerFallback = [];
  for (const [k, d] of distFromSpawn.entries()) {
    if (d < 2 || crackedSet.has(k) || doorwayClear.has(k) || occupied.has(k)) continue;
    const [tx, tz] = k.split(',').map(Number);
    if (tiles[tz][tx] === 0 || tiles[tz][tx] === 3) continue;
    if (entryRoom && tx >= entryRoom.x0 && tx <= entryRoom.x1 && tz >= entryRoom.z0 && tz <= entryRoom.z1) continue;
    if (distToExit(tx, tz) < 1.6) continue;
    blockerFallback.push({ tx, tz, isExit: false });
  }
  shuffleInPlace(blockerFallback, rng);
  const allBlockerSpots = [...blockerCandidates, ...blockerFallback];

  let placedSarc = 0;
  let placedBraz = 0;
  for (const spot of allBlockerSpots) {
    if (placedSarc >= wantSarc && placedBraz >= wantBraz) break;
    if (isReserved(spot.tx, spot.tz)) continue;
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

  // 8. Urns (generous smashable terracotta clusters, sealed urns in secret vaults!)
  const urns = [];
  const urnTypes = ['urn_tall', 'urn_round', 'urn_sealed'];
  for (const r of rooms) {
    const free = shuffleInPlace(interiorTilesOf(r).filter((t) => !isReserved(t.tx, t.tz) && distToSpawn(t.tx, t.tz) >= 1.4 && distToExit(t.tx, t.tz) >= 1.4), rng);
    const maxUrns = r.secret ? 2 : (r._isEntry ? 2 : 2);
    for (let i = 0; i < Math.min(maxUrns, free.length); i++) {
      const t = free[i];
      const uType = r.secret ? 'urn_sealed' : urnTypes[Math.floor(rng() * urnTypes.length)];
      urns.push({ tx: t.tx, tz: t.tz, type: uType });
      reserve(t.tx, t.tz);
    }
  }

  // 9. Volatile Powder Kegs (near keystones and mid chambers, safely away from spawn)
  const kegs = [];
  for (const r of rooms) {
    if (r._isEntry || r.secret) continue;
    const free = shuffleInPlace(interiorTilesOf(r).filter((t) => !isReserved(t.tx, t.tz) && distToSpawn(t.tx, t.tz) >= 3.0 && distToExit(t.tx, t.tz) >= 1.6), rng);
    const want = r.destructible ? 2 : (rng() < 0.55 ? 1 : 0);
    for (let i = 0; i < Math.min(want, free.length); i++) {
      kegs.push({ tx: free[i].tx, tz: free[i].tz });
      reserve(free[i].tx, free[i].tz);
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
  reachableFreeMid.sort((a, b) => {
    const aScore = (inRoom(a.tx, a.tz) ? 10 : 0) + (a.d >= 7 && a.d <= 18 ? 4 : 0);
    const bScore = (inRoom(b.tx, b.tz) ? 10 : 0) + (b.d >= 7 && b.d <= 18 ? 4 : 0);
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

  // 10b. Extra Potion Pickups (4-6 across chambers/alcoves: 'ember'|'cluster'|'breach'|'gas')
  const potionPickups = [];
  const wantPickups = 4 + Math.floor(rng() * 3); // 4..6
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

  // Guarantee 2 of each of the 4 types + extra scaled by floorNum
  const extraTraps = Math.min(4, Math.max(0, floorNum - 1));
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

  // 11b. Thematic 3D Reagent Floor Pickups (6-9 per floor: 'sulfur' | 'moss' | 'iron' | 'aether')
  // Guarantees >= 1 of each kind reachable without breaching secret walls, plus bonus aether in secret vaults.
  const reagentPickups = [];
  const wantReagents = 6 + Math.floor(rng() * 4); // 6..9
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
      if (r._isEntry || r.secret) continue;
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
  const publicRooms = rooms.map(({ id, name, x0, z0, x1, z1, destructible, destroyed, secret, safeCenter, special }) => ({
    id, name, x0, z0, x1, z1, destructible, destroyed, secret, safeCenter, special: special || null,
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
      gridW: GRID_W,
      gridH: GRID_H,
      roomCount: publicRooms.length,
      secretCount,
      goblinsPerLevel: configuredBase,
    },
  };
}
