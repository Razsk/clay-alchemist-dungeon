import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GoblinAnimator } from '../src/game/goblinAnimation.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const MODELS_DIR = path.join(REPO_ROOT, 'public', 'models');

const GOBLINS = [
  { slug: 'goblin_grunt', extraNodes: [] },
  { slug: 'goblin_bomber', extraNodes: [] },
  { slug: 'goblin_brute', extraNodes: [] },
  { slug: 'goblin_thief', extraNodes: ['LootBag'] },
];

const REQUIRED_CLIPS = ['Idle', 'Walk', 'Attack'];
const REQUIRED_NODES = ['Torso', 'Head', 'LeftArm', 'RightArm', 'LeftLeg', 'RightLeg'];

const COMPONENT_SIZES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const COMPONENT_BYTES = {
  5120: { size: 1, read: (b, o) => b.readInt8(o) },
  5121: { size: 1, read: (b, o) => b.readUInt8(o) },
  5122: { size: 2, read: (b, o) => b.readInt16LE(o) },
  5123: { size: 2, read: (b, o) => b.readUInt16LE(o) },
  5125: { size: 4, read: (b, o) => b.readUInt32LE(o) },
  5126: { size: 4, read: (b, o) => b.readFloatLE(o) },
};

function parseGlb(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.ok(buf.length >= 28, `GLB too small: ${filePath}`);
  assert.equal(buf.readUInt32LE(0), 0x46546c67, 'Invalid GLB magic');
  assert.equal(buf.readUInt32LE(4), 2, 'Expected glTF 2.0');
  const jsonLen = buf.readUInt32LE(12);
  assert.equal(buf.readUInt32LE(16), 0x4e4f534a, 'Expected JSON chunk');
  const jsonEnd = 20 + jsonLen;
  const gltf = JSON.parse(buf.subarray(20, jsonEnd).toString('utf8'));
  let bin = Buffer.alloc(0);
  if (jsonEnd + 8 <= buf.length && buf.readUInt32LE(jsonEnd + 4) === 0x004e4942) {
    const binLen = buf.readUInt32LE(jsonEnd);
    bin = buf.subarray(jsonEnd + 8, jsonEnd + 8 + binLen);
  }
  return { gltf, bin };
}

function readAccessorValues(gltf, bin, accessorIndex) {
  const acc = gltf.accessors[accessorIndex];
  const bv = gltf.bufferViews[acc.bufferView];
  const info = COMPONENT_BYTES[acc.componentType];
  const n = COMPONENT_SIZES[acc.type];
  const stride = bv.byteStride || info.size * n;
  const base = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const out = [];
  for (let i = 0; i < acc.count; i++) {
    const off = base + i * stride;
    if (n === 1) {
      out.push(info.read(bin, off));
    } else {
      const tuple = [];
      for (let c = 0; c < n; c++) tuple.push(info.read(bin, off + c * info.size));
      out.push(tuple);
    }
  }
  return out;
}

function computeTrisAndMinY(gltf) {
  const meshes = gltf.meshes || [];
  const accessors = gltf.accessors || [];
  const nodes = gltf.nodes || [];
  let tris = 0;
  let hasPos = false;
  let hasNorm = false;
  let hasUv = false;
  for (const m of meshes) {
    for (const p of m.primitives || []) {
      const a = p.attributes || {};
      if ('POSITION' in a) hasPos = true;
      if ('NORMAL' in a) hasNorm = true;
      if ('TEXCOORD_0' in a) hasUv = true;
      if (p.indices !== undefined) tris += Math.floor(accessors[p.indices].count / 3);
      else if (a.POSITION !== undefined) tris += Math.floor(accessors[a.POSITION].count / 3);
    }
  }
  const parentOf = new Map();
  nodes.forEach((n, i) => (n.children || []).forEach((c) => parentOf.set(c, i)));
  const mul = (a, b) => {
    const o = new Array(16).fill(0);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) for (let k = 0; k < 4; k++) o[r * 4 + c] += a[r * 4 + k] * b[k * 4 + c];
    return o;
  };
  const local = (n) => {
    const [tx, ty, tz] = n.translation || [0, 0, 0];
    const [qx, qy, qz, qw] = n.rotation || [0, 0, 0, 1];
    const [sx, sy, sz] = n.scale || [1, 1, 1];
    const xx = qx * qx, yy = qy * qy, zz = qz * qz;
    const xy = qx * qy, xz = qx * qz, yz = qy * qz;
    const wx = qw * qx, wy = qw * qy, wz = qw * qz;
    return [
      (1 - 2 * (yy + zz)) * sx, 2 * (xy - wz) * sy, 2 * (xz + wy) * sz, tx,
      2 * (xy + wz) * sx, (1 - 2 * (xx + zz)) * sy, 2 * (yz - wx) * sz, ty,
      2 * (xz - wy) * sx, 2 * (yz + wx) * sy, (1 - 2 * (xx + yy)) * sz, tz,
      0, 0, 0, 1,
    ];
  };
  const cache = new Map();
  const world = (i) => {
    if (cache.has(i)) return cache.get(i);
    const p = parentOf.get(i);
    const m = p !== undefined ? mul(world(p), local(nodes[i])) : local(nodes[i]);
    cache.set(i, m);
    return m;
  };
  let minY = Infinity;
  nodes.forEach((n, i) => {
    if (n.mesh === undefined) return;
    const wm = world(i);
    for (const p of meshes[n.mesh].primitives || []) {
      const acc = accessors[p.attributes.POSITION];
      if (!acc?.min || !acc?.max) continue;
      for (const cx of [acc.min[0], acc.max[0]]) {
        for (const cy of [acc.min[1], acc.max[1]]) {
          for (const cz of [acc.min[2], acc.max[2]]) {
            const wy = wm[4] * cx + wm[5] * cy + wm[6] * cz + wm[7];
            if (wy < minY) minY = wy;
          }
        }
      }
    }
  });
  return { tris, hasPos, hasNorm, hasUv, minY };
}

for (const { slug, extraNodes } of GOBLINS) {
  test(`${slug}.glb geometry, rig nodes, and Idle/Walk/Attack clips`, () => {
    const filePath = path.join(MODELS_DIR, `${slug}.glb`);
    assert.ok(fs.existsSync(filePath), `Missing ${filePath}`);
    const { gltf, bin } = parseGlb(filePath);
    const stats = computeTrisAndMinY(gltf);

    assert.ok(stats.hasPos && stats.hasNorm && stats.hasUv, `${slug}: missing PNU attributes`);
    assert.ok(stats.tris >= 100 && stats.tris <= 14000, `${slug}: tri count ${stats.tris} out of budget`);
    assert.ok(stats.minY >= -0.035 && stats.minY <= 0.035, `${slug}: minY=${stats.minY} not grounded`);

    const nodeNames = new Set((gltf.nodes || []).map((n) => n.name));
    for (const req of [...REQUIRED_NODES, ...extraNodes]) {
      assert.ok(nodeNames.has(req), `${slug}: missing rig node ${req}`);
    }

    const anims = gltf.animations || [];
    const animMap = new Map(anims.map((a) => [a.name, a]));
    for (const clipName of REQUIRED_CLIPS) {
      const anim = animMap.get(clipName);
      assert.ok(anim, `${slug}: missing clip ${clipName}`);
      assert.ok(anim.channels.length > 0, `${slug}: clip ${clipName} has no channels`);

      let maxRotDelta = 0;
      let maxDuration = 0;
      for (const ch of anim.channels) {
        const targetNode = gltf.nodes[ch.target.node];
        if (slug === 'goblin_thief' && targetNode?.name === 'LootBag') {
          assert.notEqual(
            ch.target.path,
            'scale',
            `goblin_thief clip ${clipName} must NEVER animate LootBag.scale`,
          );
        }
        const sampler = anim.samplers[ch.sampler];
        const times = readAccessorValues(gltf, bin, sampler.input);
        if (times.length > 0) {
          maxDuration = Math.max(maxDuration, times[times.length - 1]);
        }
        if (ch.target.path === 'rotation' && sampler.output !== undefined) {
          const vals = readAccessorValues(gltf, bin, sampler.output);
          const first = vals[0];
          for (const v of vals) {
            const d = Math.hypot(v[0] - first[0], v[1] - first[1], v[2] - first[2], v[3] - first[3]);
            if (d > maxRotDelta) maxRotDelta = d;
          }
        }
      }
      const minRotThreshold = clipName === 'Idle' ? 0.025 : 0.20;
      assert.ok(maxDuration > 0.25, `${slug}: clip ${clipName} duration too short (${maxDuration})`);
      assert.ok(maxRotDelta > minRotThreshold, `${slug}: clip ${clipName} has no visible rotation motion (delta=${maxRotDelta.toFixed(4)})`);
    }
  });
}

test('GoblinAnimator state machine transitions and LootBag scale preservation', () => {
  const root = new THREE.Group();
  const torso = new THREE.Group(); torso.name = 'Torso'; root.add(torso);
  const head = new THREE.Group(); head.name = 'Head'; torso.add(head);
  const lArm = new THREE.Group(); lArm.name = 'LeftArm'; torso.add(lArm);
  const rArm = new THREE.Group(); rArm.name = 'RightArm'; torso.add(rArm);
  const lLeg = new THREE.Group(); lLeg.name = 'LeftLeg'; root.add(lLeg);
  const rLeg = new THREE.Group(); rLeg.name = 'RightLeg'; root.add(rLeg);
  const lootBag = new THREE.Group(); lootBag.name = 'LootBag'; torso.add(lootBag);

  const mkQuatTrack = (name, times, angles) => {
    const vals = [];
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    for (const a of angles) {
      e.set(a, 0, 0);
      q.setFromEuler(e);
      vals.push(q.x, q.y, q.z, q.w);
    }
    return new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times, vals);
  };

  const clips = [
    new THREE.AnimationClip('Idle', 1.0, [
      mkQuatTrack('Torso', [0, 0.5, 1.0], [0, 0.05, 0]),
    ]),
    new THREE.AnimationClip('Walk', 0.667, [
      mkQuatTrack('LeftLeg', [0, 0.33, 0.667], [-0.4, 0.4, -0.4]),
      mkQuatTrack('RightLeg', [0, 0.33, 0.667], [0.4, -0.4, 0.4]),
      mkQuatTrack('RightArm', [0, 0.33, 0.667], [-0.3, 0.3, -0.3]),
    ]),
    new THREE.AnimationClip('Attack', 0.583, [
      mkQuatTrack('RightArm', [0, 0.25, 0.583], [0, -1.2, 0]),
      new THREE.VectorKeyframeTrack('LootBag.scale', [0, 0.583], [1, 1, 1, 2, 2, 2]), // should be stripped!
    ]),
  ];

  const animator = new GoblinAnimator(root, clips);
  assert.equal(animator.mode, 'mixer');
  assert.deepEqual(animator.clipsLoaded, ['Idle', 'Walk', 'Attack']);

  lootBag.scale.set(1.42, 1.42, 1.42);
  let s = animator.update(0.1, { moving: false });
  assert.equal(s.state, 'idle');

  s = animator.update(0.1, { moving: true });
  assert.equal(s.state, 'walk');

  animator.triggerAttack(0.5);
  s = animator.update(0.1, { moving: false });
  assert.equal(s.state, 'attack');
  assert.equal(lootBag.scale.x, 1.42, 'LootBag.scale must never be overwritten by GoblinAnimator');

  s = animator.update(0.15, { moving: true });
  assert.equal(s.state, 'walk_attack');
  assert.equal(lootBag.scale.x, 1.42, 'LootBag.scale must stay preserved during walk_attack');

  s = animator.update(0.5, { moving: false });
  assert.equal(s.state, 'idle');

  animator.dispose();
  assert.equal(animator.mixer, null);
});
