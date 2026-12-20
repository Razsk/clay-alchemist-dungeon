import * as THREE from 'three';

const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'XYZ');
const _worldMat = new THREE.Matrix4();
const _finalMat = new THREE.Matrix4();

/**
 * Lightweight multi-primitive THREE.InstancedMesh batch helper for cloned glTF dungeon
 * architecture (floor slabs, void caps, perimeter walls, corners, pillars, archways).
 * Never disposes shared AssetStore geometries or materials — only instancing buffers.
 */
export function createInstancedBatch(templateRoot, instances, options = {}) {
  const group = new THREE.Group();
  const count = instances.length;
  if (!templateRoot || count === 0) {
    return {
      group,
      count: 0,
      setVisible() {},
      setScaleY() {},
      setTransform() {},
      dispose() {},
    };
  }

  const {
    castShadow = null,
    receiveShadow = null,
    tintColor = null,
    tintCache = null,
  } = options;

  templateRoot.updateMatrixWorld(true);
  const invRoot = templateRoot.matrixWorld.clone().invert();

  const prims = [];
  templateRoot.traverse((c) => {
    if (!c.isMesh || !c.geometry) return;
    let mat = c.material;
    if (tintColor && mat && mat.isMeshStandardMaterial) {
      const mname = (mat.name || '').toLowerCase();
      const skipTint =
        mname.includes('crack') ||
        mname.includes('glow') ||
        mname.includes('flame') ||
        mname.includes('portal');
      if (!skipTint) {
        let tinted = tintCache ? tintCache.get(mat) : null;
        if (!tinted) {
          tinted = mat.clone();
          tinted.color.multiply(tintColor);
          if (tintCache) tintCache.set(mat, tinted);
        }
        mat = tinted;
      }
    }

    const localMatrix = invRoot.clone().multiply(c.matrixWorld);
    const im = new THREE.InstancedMesh(c.geometry, mat, count);
    im.count = count;
    im.frustumCulled = false;
    im.castShadow = castShadow !== null ? Boolean(castShadow) : Boolean(c.castShadow);
    im.receiveShadow = receiveShadow !== null ? Boolean(receiveShadow) : Boolean(c.receiveShadow);
    group.add(im);
    prims.push({ im, localMatrix });
  });

  // Normalized per-instance transform state for zero-alloc incremental updates
  const states = new Array(count);
  for (let i = 0; i < count; i++) {
    const src = instances[i];
    states[i] = {
      x: src.x || 0,
      y: src.y || 0,
      z: src.z || 0,
      rotY: src.rotY || 0,
      scaleX: src.scaleX !== undefined ? src.scaleX : 1,
      scaleY: src.scaleY !== undefined ? src.scaleY : 1,
      scaleZ: src.scaleZ !== undefined ? src.scaleZ : 1,
      visible: src.visible !== undefined ? Boolean(src.visible) : true,
    };
  }

  const writeInstance = (idx) => {
    const st = states[idx];
    _pos.set(st.x, st.y, st.z);
    if (!st.visible) {
      _quat.identity();
      _scale.set(0, 0, 0);
    } else {
      _euler.set(0, st.rotY, 0);
      _quat.setFromEuler(_euler);
      _scale.set(st.scaleX, st.scaleY, st.scaleZ);
    }
    _worldMat.compose(_pos, _quat, _scale);
    for (let p = 0; p < prims.length; p++) {
      const prim = prims[p];
      _finalMat.multiplyMatrices(_worldMat, prim.localMatrix);
      prim.im.setMatrixAt(idx, _finalMat);
      prim.im.instanceMatrix.needsUpdate = true;
    }
  };

  for (let i = 0; i < count; i++) {
    writeInstance(i);
  }

  return {
    group,
    count,
    setVisible(idx, visible) {
      if (idx < 0 || idx >= count) return;
      const next = Boolean(visible);
      if (states[idx].visible === next) return;
      states[idx].visible = next;
      writeInstance(idx);
    },
    setScaleY(idx, scaleY) {
      if (idx < 0 || idx >= count) return;
      if (Math.abs(states[idx].scaleY - scaleY) < 1e-4) return;
      states[idx].scaleY = scaleY;
      writeInstance(idx);
    },
    setTransform(idx, x, y, z, rotY, scaleX = 1, scaleY = 1, scaleZ = 1) {
      if (idx < 0 || idx >= count) return;
      const st = states[idx];
      st.x = x;
      st.y = y;
      st.z = z;
      st.rotY = rotY;
      st.scaleX = scaleX;
      st.scaleY = scaleY;
      st.scaleZ = scaleZ;
      writeInstance(idx);
    },
    dispose() {
      for (let p = 0; p < prims.length; p++) {
        prims[p].im.dispose();
      }
      prims.length = 0;
    },
  };
}
