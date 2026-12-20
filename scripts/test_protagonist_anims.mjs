import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const ALCHEMIST_GLB = path.join(REPO_ROOT, 'public', 'models', 'alchemist.glb');

const REQUIRED_CLIPS = ['Idle', 'Walk', 'Throw'];
const REQUIRED_NODES = ['Torso', 'Head', 'LeftArm', 'RightArm', 'LeftLeg', 'RightLeg'];

const COMPONENT_SIZES = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
  MAT2: 4,
  MAT3: 9,
  MAT4: 16,
};

const COMPONENT_BYTES = {
  5120: { size: 1, read: (buf, off) => buf.readInt8(off) },
  5121: { size: 1, read: (buf, off) => buf.readUInt8(off) },
  5122: { size: 2, read: (buf, off) => buf.readInt16LE(off) },
  5123: { size: 2, read: (buf, off) => buf.readUInt16LE(off) },
  5125: { size: 4, read: (buf, off) => buf.readUInt32LE(off) },
  5126: { size: 4, read: (buf, off) => buf.readFloatLE(off) },
};

function parseGlb(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.ok(buf.length >= 28, `GLB too small: ${filePath}`);
  const magic = buf.readUInt32LE(0);
  const version = buf.readUInt32LE(4);
  assert.equal(magic, 0x46546c67, 'Invalid GLB magic header');
  assert.equal(version, 2, 'Expected glTF 2.0 GLB');

  const jsonLen = buf.readUInt32LE(12);
  const jsonType = buf.readUInt32LE(16);
  assert.equal(jsonType, 0x4e4f534a, 'First chunk must be JSON');
  const jsonStart = 20;
  const jsonEnd = jsonStart + jsonLen;
  const gltf = JSON.parse(buf.subarray(jsonStart, jsonEnd).toString('utf8'));

  let bin = Buffer.alloc(0);
  if (jsonEnd + 8 <= buf.length) {
    const binLen = buf.readUInt32LE(jsonEnd);
    const binType = buf.readUInt32LE(jsonEnd + 4);
    if (binType === 0x004e4942) {
      bin = buf.subarray(jsonEnd + 8, jsonEnd + 8 + binLen);
    }
  }
  return { gltf, bin };
}

function readAccessorValues(gltf, bin, accessorIndex) {
  const acc = gltf.accessors[accessorIndex];
  assert.ok(acc, `Missing accessor ${accessorIndex}`);
  const bv = gltf.bufferViews[acc.bufferView];
  assert.ok(bv, `Missing bufferView ${acc.bufferView}`);
  const compInfo = COMPONENT_BYTES[acc.componentType];
  assert.ok(compInfo, `Unsupported componentType ${acc.componentType}`);
  const numComps = COMPONENT_SIZES[acc.type];
  assert.ok(numComps, `Unsupported accessor type ${acc.type}`);

  const stride = bv.byteStride || compInfo.size * numComps;
  const baseOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const out = [];
  for (let i = 0; i < acc.count; i++) {
    const itemOffset = baseOffset + i * stride;
    if (numComps === 1) {
      out.push(compInfo.read(bin, itemOffset));
    } else {
      const tuple = [];
      for (let c = 0; c < numComps; c++) {
        tuple.push(compInfo.read(bin, itemOffset + c * compInfo.size));
      }
      out.push(tuple);
    }
  }
  return out;
}

function computeMeshStats(gltf) {
  const meshes = gltf.meshes || [];
  const accessors = gltf.accessors || [];
  const nodes = gltf.nodes || [];

  let tris = 0;
  for (const mesh of meshes) {
    for (const prim of mesh.primitives || []) {
      const attrs = prim.attributes || {};
      if (prim.indices !== undefined) {
        tris += Math.floor(accessors[prim.indices].count / 3);
      } else if (attrs.POSITION !== undefined) {
        tris += Math.floor(accessors[attrs.POSITION].count / 3);
      }
    }
  }

  const parentOf = new Map();
  nodes.forEach((n, i) => {
    for (const c of n.children || []) parentOf.set(c, i);
  });

  function mat4Mul(a, b) {
    const out = new Array(16).fill(0);
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        let s = 0;
        for (let k = 0; k < 4; k++) s += a[r * 4 + k] * b[k * 4 + c];
        out[r * 4 + c] = s;
      }
    }
    return out;
  }

  function localMat(n) {
    if (n.matrix) {
      const m = n.matrix;
      return Array.from({ length: 16 }, (_, idx) => {
        const r = Math.floor(idx / 4);
        const c = idx % 4;
        return m[c * 4 + r];
      });
    }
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
  }

  const worldCache = new Map();
  function getWorld(idx) {
    if (worldCache.has(idx)) return worldCache.get(idx);
    const lm = localMat(nodes[idx]);
    const p = parentOf.get(idx);
    const wm = p !== undefined ? mat4Mul(getWorld(p), lm) : lm;
    worldCache.set(idx, wm);
    return wm;
  }

  let minY = Infinity;
  let maxY = -Infinity;
  nodes.forEach((n, i) => {
    if (n.mesh === undefined) return;
    const wm = getWorld(i);
    const mesh = meshes[n.mesh];
    for (const prim of mesh.primitives || []) {
      const posIdx = prim.attributes?.POSITION;
      if (posIdx === undefined) continue;
      const acc = accessors[posIdx];
      if (!acc.min || !acc.max) continue;
      for (const cx of [acc.min[0], acc.max[0]]) {
        for (const cy of [acc.min[1], acc.max[1]]) {
          for (const cz of [acc.min[2], acc.max[2]]) {
            const wy = wm[4] * cx + wm[5] * cy + wm[6] * cz + wm[7];
            if (wy < minY) minY = wy;
            if (wy > maxY) maxY = wy;
          }
        }
      }
    }
  });

  return { tris, minY, maxY };
}

function quatToEulerX(q) {
  const [x, y, z, w] = q;
  const sinrCosp = 2 * (w * x + y * z);
  const cosrCosp = 1 - 2 * (x * x + y * y);
  return Math.atan2(sinrCosp, cosrCosp);
}

function makeMockRig() {
  const root = new THREE.Group();
  root.name = 'Root';
  const torso = new THREE.Group();
  torso.name = 'Torso';
  const head = new THREE.Group();
  head.name = 'Head';
  const lArm = new THREE.Group();
  lArm.name = 'LeftArm';
  const rArm = new THREE.Group();
  rArm.name = 'RightArm';
  const lLeg = new THREE.Group();
  lLeg.name = 'LeftLeg';
  const rLeg = new THREE.Group();
  rLeg.name = 'RightLeg';
  torso.add(head, lArm, rArm);
  root.add(torso, lLeg, rLeg);
  return { root, torso, head, lArm, rArm, lLeg, rLeg };
}

function makeQuatTrack(nodeName, times, xAngles) {
  const vals = [];
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  for (const ang of xAngles) {
    e.set(ang, 0, 0, 'XYZ');
    q.setFromEuler(e);
    vals.push(q.x, q.y, q.z, q.w);
  }
  return new THREE.QuaternionKeyframeTrack(`${nodeName}.quaternion`, times, vals);
}

function makeMinimalClips() {
  const idle = new THREE.AnimationClip('Idle', 1.0, [
    new THREE.VectorKeyframeTrack('Torso.position', [0, 0.5, 1.0], [0, 0, 0, 0, 0.02, 0, 0, 0, 0]),
    makeQuatTrack('Head', [0, 0.5, 1.0], [0, 0.04, 0]),
    makeQuatTrack('LeftArm', [0, 0.5, 1.0], [0, 0.05, 0]),
    makeQuatTrack('RightArm', [0, 0.5, 1.0], [0, -0.05, 0]),
    makeQuatTrack('LeftLeg', [0, 1.0], [0, 0]),
    makeQuatTrack('RightLeg', [0, 1.0], [0, 0]),
  ]);

  const walk = new THREE.AnimationClip('Walk', 0.6667, [
    new THREE.VectorKeyframeTrack('Torso.position', [0, 0.1667, 0.3333, 0.5, 0.6667], [0, 0, 0, 0, 0.04, 0, 0, 0, 0, 0, 0.04, 0, 0, 0, 0]),
    makeQuatTrack('Head', [0, 0.3333, 0.6667], [0.03, -0.03, 0.03]),
    makeQuatTrack('LeftLeg', [0, 0.1667, 0.3333, 0.5, 0.6667], [-0.55, 0, 0.55, 0, -0.55]),
    makeQuatTrack('RightLeg', [0, 0.1667, 0.3333, 0.5, 0.6667], [0.55, 0, -0.55, 0, 0.55]),
    makeQuatTrack('LeftArm', [0, 0.1667, 0.3333, 0.5, 0.6667], [0.42, 0, -0.42, 0, 0.42]),
    makeQuatTrack('RightArm', [0, 0.1667, 0.3333, 0.5, 0.6667], [-0.42, 0, 0.42, 0, -0.42]),
  ]);

  const throwClip = new THREE.AnimationClip('Throw', 0.5, [
    makeQuatTrack('Torso', [0, 0.16, 0.28, 0.5], [0, 0.12, -0.18, 0]),
    makeQuatTrack('Head', [0, 0.16, 0.28, 0.5], [0, -0.08, 0.08, 0]),
    makeQuatTrack('LeftArm', [0, 0.16, 0.28, 0.5], [0, -0.4, 0.35, 0]),
    makeQuatTrack('RightArm', [0, 0.16, 0.28, 0.5], [0, 0.95, -1.25, 0]),
    makeQuatTrack('LeftLeg', [0, 0.5], [0, 0]),
    makeQuatTrack('RightLeg', [0, 0.5], [0, 0]),
  ]);

  return [idle, walk, throwClip];
}

test('alchemist.glb geometry budget and grounding', () => {
  assert.ok(fs.existsSync(ALCHEMIST_GLB), `Missing ${ALCHEMIST_GLB}`);
  const { gltf } = parseGlb(ALCHEMIST_GLB);
  const { tris, minY, maxY } = computeMeshStats(gltf);
  assert.ok(tris >= 10 && tris <= 14000, `Triangle count out of budget: ${tris}`);
  assert.ok(minY >= -0.035 && minY <= 0.035, `Grounding min_y out of [-0.035, 0.035]: ${minY.toFixed(4)}`);
  assert.ok(maxY > 1.0 && maxY < 2.2, `Unexpected protagonist height max_y=${maxY.toFixed(4)}`);
});

test('alchemist.glb contains valid Idle, Walk, Throw clips on all articulated nodes', () => {
  const { gltf, bin } = parseGlb(ALCHEMIST_GLB);
  assert.ok(Array.isArray(gltf.animations) && gltf.animations.length >= 3, 'Expected gltf.animations with Idle, Walk, Throw');

  const byName = new Map(gltf.animations.map((a) => [a.name, a]));
  for (const clipName of REQUIRED_CLIPS) {
    const anim = byName.get(clipName);
    assert.ok(anim, `Missing required animation clip: ${clipName} (found: ${[...byName.keys()].join(', ')})`);
    assert.ok(Array.isArray(anim.channels) && anim.channels.length > 0, `${clipName} has no channels`);
    assert.ok(Array.isArray(anim.samplers) && anim.samplers.length > 0, `${clipName} has no samplers`);

    const targetedNodes = new Set();
    let clipDuration = 0;

    for (const ch of anim.channels) {
      const nodeIdx = ch.target?.node;
      assert.ok(nodeIdx !== undefined && gltf.nodes[nodeIdx], `${clipName} channel targets invalid node`);
      targetedNodes.add(gltf.nodes[nodeIdx].name);

      const sampler = anim.samplers[ch.sampler];
      assert.ok(sampler, `${clipName} references missing sampler ${ch.sampler}`);

      const times = readAccessorValues(gltf, bin, sampler.input);
      const values = readAccessorValues(gltf, bin, sampler.output);
      assert.ok(times.length >= 2, `${clipName}:${gltf.nodes[nodeIdx].name} needs >= 2 keyframes`);
      assert.equal(times.length, values.length, `${clipName}:${gltf.nodes[nodeIdx].name} time/value count mismatch`);

      for (let i = 0; i < times.length; i++) {
        assert.ok(Number.isFinite(times[i]), `${clipName} has non-finite timestamp`);
        if (i > 0) assert.ok(times[i] >= times[i - 1], `${clipName} timestamps must be non-decreasing`);
        const v = values[i];
        if (Array.isArray(v)) {
          for (const comp of v) assert.ok(Number.isFinite(comp), `${clipName} has non-finite output value`);
        } else {
          assert.ok(Number.isFinite(v), `${clipName} has non-finite scalar output value`);
        }
      }
      clipDuration = Math.max(clipDuration, times[times.length - 1] - times[0]);
    }

    assert.ok(clipDuration > 0.1, `${clipName} duration must be > 0.1s (got ${clipDuration.toFixed(4)})`);
    const requiredForClip =
      clipName === 'Idle'
        ? ['Torso', 'Head', 'LeftArm', 'RightArm']
        : REQUIRED_NODES;
    for (const nodeName of requiredForClip) {
      assert.ok(
        targetedNodes.has(nodeName),
        `${clipName} missing channel targeting node "${nodeName}" (targeted: ${[...targetedNodes].join(', ')})`,
      );
    }
  }

  // Verify Walk clip actually alternates LeftLeg & RightLeg with opposite X rotation signs
  const walk = byName.get('Walk');
  const getRotSeries = (clip, nodeName) => {
    const ch = clip.channels.find(
      (c) => gltf.nodes[c.target?.node]?.name === nodeName && c.target?.path === 'rotation',
    );
    assert.ok(ch, `${clip.name} missing rotation channel for ${nodeName}`);
    const sampler = clip.samplers[ch.sampler];
    return {
      times: readAccessorValues(gltf, bin, sampler.input),
      angles: readAccessorValues(gltf, bin, sampler.output).map(quatToEulerX),
    };
  };
  const ll = getRotSeries(walk, 'LeftLeg');
  const rl = getRotSeries(walk, 'RightLeg');
  const maxL = Math.max(...ll.angles.map(Math.abs));
  const maxR = Math.max(...rl.angles.map(Math.abs));
  assert.ok(maxL > 0.15 && maxR > 0.15, `Walk leg swing too small: max|L|=${maxL.toFixed(3)}, max|R|=${maxR.toFixed(3)}`);
  let foundOpposite = false;
  for (let i = 0; i < Math.min(ll.angles.length, rl.angles.length); i++) {
    if (ll.angles[i] * rl.angles[i] < -0.02) {
      foundOpposite = true;
      break;
    }
  }
  assert.ok(foundOpposite, 'Walk clip LeftLeg and RightLeg never swing in opposite X-rotation signs');

  // Verify Throw clip rotates RightArm strongly forward & back
  const throwClip = byName.get('Throw');
  const ra = getRotSeries(throwClip, 'RightArm');
  const raMin = Math.min(...ra.angles);
  const raMax = Math.max(...ra.angles);
  assert.ok(raMax - raMin > 0.6, `Throw RightArm arc too small: [${raMin.toFixed(3)}, ${raMax.toFixed(3)}]`);
});

async function runAnimatorSuite(label, provideClips) {
  const { PlayerAnimator } = await import('../src/game/playerAnimation.js');
  const rig = makeMockRig();
  const clips = provideClips ? makeMinimalClips() : [];
  const anim = new PlayerAnimator(rig.root, clips);

  // 1. IDLE
  anim.update(0.05, { moving: false, dashActive: false, time: 0.05 });
  const sIdle = anim.getState();
  assert.equal(sIdle.state, 'idle', `[${label}] expected idle state`);
  assert.ok(Math.abs(rig.lLeg.rotation.x) < 0.08, `[${label}] idle left leg should be near rest`);
  assert.ok(Math.abs(rig.rLeg.rotation.x) < 0.08, `[${label}] idle right leg should be near rest`);

  // 2. WALK: legs alternate opposite signs & arms counter-swing
  let seenPosLeftLeg = false;
  let seenNegLeftLeg = false;
  let oppositeLegFrames = 0;
  let counterArmFrames = 0;
  for (let i = 1; i <= 18; i++) {
    anim.update(1 / 24, { moving: true, dashActive: false, speedRatio: 1, time: i / 24 });
    const st = anim.getState();
    assert.equal(st.state, 'walk', `[${label}] expected walk state during movement`);
    const lx = rig.lLeg.rotation.x;
    const rx = rig.rLeg.rotation.x;
    const lax = rig.lArm.rotation.x;
    const rax = rig.rArm.rotation.x;
    if (lx > 0.08) seenPosLeftLeg = true;
    if (lx < -0.08) seenNegLeftLeg = true;
    if (lx * rx < -0.01) oppositeLegFrames++;
    if (lx * lax < -0.005 || rx * rax < -0.005) counterArmFrames++;
  }
  assert.ok(seenPosLeftLeg && seenNegLeftLeg, `[${label}] walk LeftLeg must alternate positive and negative`);
  assert.ok(oppositeLegFrames >= 4, `[${label}] walk legs must swing in opposite signs (got ${oppositeLegFrames} frames)`);
  assert.ok(counterArmFrames >= 4, `[${label}] walk arms must counter-swing opposite legs (got ${counterArmFrames} frames)`);

  // 3. THROW (standing): wind-up -> release -> follow-through -> returns to idle
  anim.update(0.05, { moving: false, dashActive: false, time: 1.0 });
  anim.triggerThrow(0.42);
  let rArmMin = Infinity;
  let rArmMax = -Infinity;
  let sawThrowState = false;
  for (let i = 0; i < 16; i++) {
    anim.update(0.04, { moving: false, dashActive: false, time: 1.04 + i * 0.04 });
    const st = anim.getState();
    if (st.state === 'throw') sawThrowState = true;
    if (rig.rArm.rotation.x < rArmMin) rArmMin = rig.rArm.rotation.x;
    if (rig.rArm.rotation.x > rArmMax) rArmMax = rig.rArm.rotation.x;
  }
  assert.ok(sawThrowState, `[${label}] triggerThrow must enter throw state`);
  assert.ok(rArmMax - rArmMin > 0.8, `[${label}] throw RightArm sweep too small: [${rArmMin.toFixed(3)}, ${rArmMax.toFixed(3)}]`);
  assert.ok(rArmMin < -0.4, `[${label}] throw must whip RightArm forward (negative X), min=${rArmMin.toFixed(3)}`);
  assert.equal(anim.getState().state, 'idle', `[${label}] throw must return to idle after completing`);

  // 4. WALK_THROW: legs keep striding while right arm whips!
  anim.triggerThrow(0.42);
  let legAnglesDuringWalkThrow = [];
  let rArmAnglesDuringWalkThrow = [];
  let sawWalkThrow = false;
  for (let i = 0; i < 12; i++) {
    anim.update(0.04, { moving: true, dashActive: false, speedRatio: 1, time: 2.0 + i * 0.04 });
    const st = anim.getState();
    if (st.state === 'walk_throw') {
      sawWalkThrow = true;
      legAnglesDuringWalkThrow.push(rig.lLeg.rotation.x);
      rArmAnglesDuringWalkThrow.push(rig.rArm.rotation.x);
    }
  }
  assert.ok(sawWalkThrow, `[${label}] moving + throwing must enter walk_throw state`);
  const legSpread = Math.max(...legAnglesDuringWalkThrow) - Math.min(...legAnglesDuringWalkThrow);
  const armSpread = Math.max(...rArmAnglesDuringWalkThrow) - Math.min(...rArmAnglesDuringWalkThrow);
  assert.ok(legSpread > 0.15, `[${label}] legs must keep striding during walk_throw (spread=${legSpread.toFixed(3)})`);
  assert.ok(armSpread > 0.6, `[${label}] RightArm must whip during walk_throw (spread=${armSpread.toFixed(3)})`);

  // 5. DASH: squash-and-stretch active
  anim.update(0.04, { moving: true, dashActive: true, speedRatio: 1.5, time: 3.0 });
  assert.equal(anim.getState().state, 'dash', `[${label}] expected dash state`);
  assert.ok(rig.root.scale.x > 1.05 && rig.root.scale.y < 0.92, `[${label}] dash squash-and-stretch not active: scale=(${rig.root.scale.x.toFixed(2)}, ${rig.root.scale.y.toFixed(2)}, ${rig.root.scale.z.toFixed(2)})`);

  // 6. 12-fps stepped quantization check (no sub-1/12 jitter within a single step!)
  const rigQ = makeMockRig();
  const animQ = new PlayerAnimator(rigQ.root, clips);
  animQ.update(0.01, { moving: true, dashActive: false, speedRatio: 1, time: 0.01 });
  const snapLeg = rigQ.lLeg.rotation.x;
  const snapArm = rigQ.rArm.rotation.x;
  const snapWalkTime = animQ.getState().walkTime;
  // Advance several tiny sub-steps staying inside the first 1/12s bucket (< 0.0833s)
  for (let k = 0; k < 4; k++) {
    animQ.update(0.01, { moving: true, dashActive: false, speedRatio: 1, time: 0.02 + k * 0.01 });
    assert.equal(rigQ.lLeg.rotation.x, snapLeg, `[${label}] LeftLeg must not jitter within a 1/12s step`);
    assert.equal(rigQ.rArm.rotation.x, snapArm, `[${label}] RightArm must not jitter within a 1/12s step`);
  }
  assert.ok(animQ.getState().walkTime > snapWalkTime, `[${label}] walkTime should accumulate continuously`);
  // Now cross the 1/12s boundary -> pose must step cleanly!
  animQ.update(0.05, { moving: true, dashActive: false, speedRatio: 1, time: 0.1 });
  assert.notEqual(rigQ.lLeg.rotation.x, snapLeg, `[${label}] LeftLeg must advance across 1/12s boundary`);
  assert.notEqual(rigQ.rArm.rotation.x, snapArm, `[${label}] RightArm must advance across 1/12s boundary`);

  anim.dispose();
  animQ.dispose();
}

test('PlayerAnimator handles all 5 states + 12-fps quantization with glTF clips', async () => {
  await runAnimatorSuite('clips', true);
});

test('PlayerAnimator handles all 5 states + 12-fps quantization with procedural fallback', async () => {
  await runAnimatorSuite('fallback', false);
});
