/**
 * Repeatable GLB retopology / simplification pass using @gltf-transform + meshoptimizer.
 *
 * Preserves:
 *   - All node names & parent-child rig hierarchy (no flatten / join!)
 *   - All material names & assignments (no material merging!)
 *   - All animation clips & tracks
 *   - Standard glTF 2.0 buffers (no EXT_meshopt_compression, so Three.js loads natively)
 *
 * Usage:
 *   node scripts/optimize_glbs.mjs                         # optimize configured heavy GLBs in place
 *   node scripts/optimize_glbs.mjs --dry-run               # measure savings without overwriting
 *   node scripts/optimize_glbs.mjs --backup-dir <dir>      # save originals before overwriting
 *   node scripts/optimize_glbs.mjs --restore <dir>         # restore originals from backup dir
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { weld, simplify, dedup, prune } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const MODELS_DIR = path.join(REPO_ROOT, 'public', 'models');

// Careful per-asset budgets (preserving silhouettes, joints, eyes, and named rig nodes)
const TARGETS = [
  // Heavy chests (15+ per floor -> huge shadow + main-pass win)
  { file: 'chest_wood.glb', ratio: 0.25, error: 0.03 },
  { file: 'chest_gilded.glb', ratio: 0.25, error: 0.03 },

  // Articulated characters (~9k-12k tris each -> target ~4.5k-5.5k)
  { file: 'alchemist.glb', ratio: 0.30, error: 0.03 },
  { file: 'goblin_grunt.glb', ratio: 0.30, error: 0.03 },
  { file: 'goblin_bomber.glb', ratio: 0.30, error: 0.03 },
  { file: 'goblin_brute.glb', ratio: 0.30, error: 0.03 },
  { file: 'goblin_thief.glb', ratio: 0.30, error: 0.03 },

  // Heavy boss, traps & centerpiece props (>= ~1.9k tris)
  { file: 'boss_kiln_golem.glb', ratio: 0.40, error: 0.025 },
  { file: 'trap_spikes.glb', ratio: 0.35, error: 0.02 },
  { file: 'trap_goo.glb', ratio: 0.35, error: 0.02 },
  { file: 'trap_flame.glb', ratio: 0.38, error: 0.02 },
  { file: 'trap_pentagram.glb', ratio: 0.42, error: 0.02 },
  { file: 'wishing_well.glb', ratio: 0.38, error: 0.02 },
  { file: 'alchemy_table.glb', ratio: 0.40, error: 0.02 },
  { file: 'potion_heal.glb', ratio: 0.35, error: 0.02 },
  { file: 'kiln_furnace.glb', ratio: 0.40, error: 0.02 },

  // Pass 2: Repeated instanced dungeon tiles, props & Floor 2/Special Room centerpieces
  { file: 'wall_solid.glb', ratio: 0.55, error: 0.015 },
  { file: 'wall_arch.glb', ratio: 0.45, error: 0.02 },
  { file: 'wall_cracked.glb', ratio: 0.55, error: 0.015 },
  { file: 'wall_corner.glb', ratio: 0.55, error: 0.015 },
  { file: 'floor_tile_a.glb', ratio: 0.55, error: 0.015 },
  { file: 'floor_tile_b.glb', ratio: 0.55, error: 0.015 },
  { file: 'torch_sconce.glb', ratio: 0.55, error: 0.015 },
  { file: 'pillar_keystone.glb', ratio: 0.45, error: 0.02 },
  { file: 'brazier.glb', ratio: 0.45, error: 0.02 },
  { file: 'powder_keg.glb', ratio: 0.50, error: 0.02 },
  { file: 'urn_tall.glb', ratio: 0.50, error: 0.02 },
  { file: 'planter_bed.glb', ratio: 0.45, error: 0.02 },
  { file: 'clay_orrery.glb', ratio: 0.45, error: 0.02 },
  { file: 'weapon_rack.glb', ratio: 0.45, error: 0.02 },
  { file: 'gear_floor_plate.glb', ratio: 0.45, error: 0.02 },
  { file: 'clay_crucible.glb', ratio: 0.45, error: 0.02 },
  { file: 'dice_table.glb', ratio: 0.45, error: 0.02 },
  { file: 'reagent_moss.glb', ratio: 0.45, error: 0.02 },
  { file: 'reagent_iron.glb', ratio: 0.45, error: 0.02 },
  { file: 'potion_breach.glb', ratio: 0.45, error: 0.02 },
  { file: 'potion_gas.glb', ratio: 0.45, error: 0.02 },
];

function parseArgs(argv) {
  const args = { dryRun: false, backupDir: null, restoreDir: null, only: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--dry-run') args.dryRun = true;
    else if (argv[i] === '--backup-dir' && argv[i + 1]) args.backupDir = argv[++i];
    else if (argv[i] === '--restore' && argv[i + 1]) args.restoreDir = argv[++i];
    else if (argv[i] === '--only' && argv[i + 1]) {
      args.only = new Set(argv[++i].split(',').map((s) => s.trim()).filter(Boolean));
    }
  }
  return args;
}

function readGlbStats(buf) {
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  let prims = 0;
  let tris = 0;
  let hasNorm = false;
  let hasUv = false;
  for (const m of gltf.meshes || []) {
    for (const p of m.primitives || []) {
      prims++;
      if (p.attributes?.NORMAL != null) hasNorm = true;
      if (p.attributes?.TEXCOORD_0 != null) hasUv = true;
      if (p.indices != null) tris += Math.floor((gltf.accessors[p.indices]?.count || 0) / 3);
      else if (p.attributes?.POSITION != null) tris += Math.floor((gltf.accessors[p.attributes.POSITION]?.count || 0) / 3);
    }
  }
  const nodeNames = (gltf.nodes || []).map((n) => n.name || '').filter(Boolean);
  const animNames = (gltf.animations || []).map((a) => a.name || '').filter(Boolean);
  const matNames = (gltf.materials || []).map((m) => m.name || '').filter(Boolean);
  return {
    bytes: buf.length,
    prims,
    tris,
    hasNorm,
    hasUv,
    nodeCount: (gltf.nodes || []).length,
    animCount: (gltf.animations || []).length,
    nodeNames,
    animNames,
    matNames,
  };
}

function fmtPct(before, after) {
  if (!before) return '0.0%';
  const pct = ((after - before) / before) * 100;
  return `${pct > 0 ? '+' : ''}${pct.toFixed(1)}%`;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args.restoreDir) {
    const dir = path.resolve(args.restoreDir);
    let restored = 0;
    for (const t of TARGETS) {
      const src = path.join(dir, t.file);
      const dst = path.join(MODELS_DIR, t.file);
      if (fs.existsSync(src)) {
        fs.copyFileSync(src, dst);
        restored++;
      }
    }
    console.log(`Restored ${restored} GLBs from ${dir}`);
    return;
  }

  await MeshoptSimplifier.ready;
  const io = new NodeIO();

  if (args.backupDir && !args.dryRun) {
    fs.mkdirSync(path.resolve(args.backupDir), { recursive: true });
  }

  const rows = [];
  let totalOldTris = 0;
  let totalNewTris = 0;
  let totalOldBytes = 0;
  let totalNewBytes = 0;

  const selected = args.only ? TARGETS.filter((t) => args.only.has(t.file)) : TARGETS;
  for (const target of selected) {
    const filePath = path.join(MODELS_DIR, target.file);
    if (!fs.existsSync(filePath)) {
      console.warn(`SKIP missing: ${target.file}`);
      continue;
    }

    const oldBuf = fs.readFileSync(filePath);
    const oldStats = readGlbStats(oldBuf);

    // Back up original once if requested and not already backed up
    if (args.backupDir && !args.dryRun) {
      const bakPath = path.join(path.resolve(args.backupDir), target.file);
      if (!fs.existsSync(bakPath)) {
        fs.copyFileSync(filePath, bakPath);
      }
    }

    const doc = await io.readBinary(oldBuf);

    await doc.transform(
      weld({ tolerance: 0.0001 }),
      simplify({
        simplifier: MeshoptSimplifier,
        ratio: target.ratio,
        error: target.error,
        lockBorder: false,
      }),
      dedup(),
      // keepAttributes: true is CRITICAL because assets.js assigns clay PBR textures by material name at runtime!
      prune({ keepLeaves: true, keepAttributes: true }),
    );

    const newBuf = Buffer.from(await io.writeBinary(doc));
    const newStats = readGlbStats(newBuf);

    // Safety guard: verify named nodes, animation clips, and UV/normal attributes survived
    const missingNodes = oldStats.nodeNames.filter((n) => !newStats.nodeNames.includes(n));
    const missingAnims = oldStats.animNames.filter((a) => !newStats.animNames.includes(a));
    if (missingNodes.length > 0 || missingAnims.length > 0) {
      throw new Error(
        `Safety check failed for ${target.file}: missingNodes=${JSON.stringify(missingNodes)} missingAnims=${JSON.stringify(missingAnims)}`,
      );
    }
    if (oldStats.hasUv && !newStats.hasUv) {
      throw new Error(`Safety check failed for ${target.file}: TEXCOORD_0 stripped!`);
    }
    if (oldStats.hasNorm && !newStats.hasNorm) {
      throw new Error(`Safety check failed for ${target.file}: NORMAL stripped!`);
    }

    if (!args.dryRun) {
      fs.writeFileSync(filePath, newBuf);
    }

    totalOldTris += oldStats.tris;
    totalNewTris += newStats.tris;
    totalOldBytes += oldStats.bytes;
    totalNewBytes += newStats.bytes;

    rows.push({
      model: target.file,
      oldTris: oldStats.tris,
      newTris: newStats.tris,
      triDelta: fmtPct(oldStats.tris, newStats.tris),
      oldKB: +(oldStats.bytes / 1024).toFixed(1),
      newKB: +(newStats.bytes / 1024).toFixed(1),
      sizeDelta: fmtPct(oldStats.bytes, newStats.bytes),
      prims: `${oldStats.prims}->${newStats.prims}`,
      anims: `${oldStats.animCount}/${newStats.animCount}`,
    });
  }

  console.log(args.dryRun ? '\n=== GLB OPTIMIZATION DRY-RUN ===' : '\n=== GLB OPTIMIZATION RESULTS ===');
  console.table(rows);
  console.log(
    `TOTAL TRIS: ${totalOldTris.toLocaleString()} -> ${totalNewTris.toLocaleString()} (${fmtPct(totalOldTris, totalNewTris)})`,
  );
  console.log(
    `TOTAL SIZE: ${(totalOldBytes / 1024).toFixed(1)} KB -> ${(totalNewBytes / 1024).toFixed(1)} KB (${fmtPct(totalOldBytes, totalNewBytes)})`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
