import * as THREE from 'three';
import { quantizeTime } from './animTiming.js';

/**
 * Stop-motion tabletop studio lighting rig + subtle UnrealBloom post-processing.
 * Warm golden torch key + cool twilight dungeon fill + crisp rim light sculpting clay silhouettes.
 */
export function createLightingRig(scene, renderer) {
  scene.background = new THREE.Color(0x13111a);
  scene.fog = new THREE.FogExp2(0x13111a, 0.022);

  // Build soft studio softbox environment map via PMREMGenerator (zero external HDR needed)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x1c1926);
  const warmPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 14),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.2, 1.35) }),
  );
  warmPanel.position.set(10, 8, 9);
  warmPanel.lookAt(0, 0, 0);
  envScene.add(warmPanel);
  const coolPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(16, 12),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.95, 1.15, 1.95) }),
  );
  coolPanel.position.set(-11, 7, -8);
  coolPanel.lookAt(0, 0, 0);
  envScene.add(coolPanel);
  const topPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(12, 12),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.85, 0.80, 1.05) }),
  );
  topPanel.position.set(0, 14, 0);
  topPanel.lookAt(0, 0, 0);
  envScene.add(topPanel);
  scene.environment = pmrem.fromScene(envScene, 0.05).texture;
  pmrem.dispose();

  // Twilight hemisphere fill (cool slate-indigo overhead vs warm terracotta ground bounce!)
  const hemi = new THREE.HemisphereLight(0x6b88d6, 0x463022, 0.82);
  scene.add(hemi);

  // Warm golden directional studio key casting crisp soft shadows centered on Alchemist
  const keyLight = new THREE.DirectionalLight(0xffd699, 2.35);
  keyLight.position.set(14, 22, 12);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 2;
  keyLight.shadow.camera.far = 56;
  const d = 16;
  keyLight.shadow.camera.left = -d;
  keyLight.shadow.camera.right = d;
  keyLight.shadow.camera.top = d;
  keyLight.shadow.camera.bottom = -d;
  keyLight.shadow.bias = -0.00025;
  keyLight.shadow.normalBias = 0.012;
  scene.add(keyLight);
  scene.add(keyLight.target);

  // Crisp cool blue-violet silhouette rim light separating dark clay hat & goblin ears from backdrop
  const rimLight = new THREE.DirectionalLight(0x8aaeff, 1.35);
  rimLight.position.set(-16, 12, -14);
  scene.add(rimLight);

  // Warm golden-amber bounce light opposite rim to sculpt terracotta & wood grain
  const bounceLight = new THREE.DirectionalLight(0xffb46e, 0.72);
  bounceLight.position.set(8, 5, -18);
  scene.add(bounceLight);

  // Dynamic pooled explosion flash light (ALWAYS visible=true; control strictly via intensity!)
  const flashLight = new THREE.PointLight(0xffa040, 0, 22, 1.4);
  flashLight.position.set(0, 2, 0);
  flashLight.visible = true;
  scene.add(flashLight);

  // Pooled local torch point lights (4 closest — cuts per-pixel point-light cost significantly!)
  // CRITICAL: Keep all PointLights permanently in scene with visible=true so NUM_POINT_LIGHTS never changes!
  const torchLights = [];
  for (let i = 0; i < 4; i++) {
    const tl = new THREE.PointLight(0xff8e2c, 0, 13.5, 1.45);
    tl.visible = true;
    scene.add(tl);
    torchLights.push(tl);
  }

  // Pooled breach-wall glow point lights (eliminates WebGL shader recompilation on secret-wall breach!)
  const breachLights = [];
  for (let i = 0; i < 2; i++) {
    const bl = new THREE.PointLight(0xff761e, 0, 9.6, 1.45);
    bl.visible = true;
    scene.add(bl);
    breachLights.push(bl);
  }

  // Pre-allocated top-N selection arrays for zero per-frame allocations
  const _topTorches = [];
  const _topTorchesD2 = [];
  const _topBreach = [];
  const _topBreachD2 = [];
  const _torchMaxDist2 = 26 * 26;
  const _breachMaxDist2 = 28 * 28;

  const insertTopN = (items, dists, maxN, item, d2) => {
    let len = items.length;
    if (len === maxN && d2 >= dists[len - 1]) return;
    let pos = len;
    while (pos > 0 && d2 < dists[pos - 1]) {
      pos--;
    }
    if (len < maxN) {
      items.push(item);
      dists.push(d2);
      len++;
    }
    for (let j = len - 1; j > pos; j--) {
      items[j] = items[j - 1];
      dists[j] = dists[j - 1];
    }
    items[pos] = item;
    dists[pos] = d2;
  };

  return {
    hemi,
    keyLight,
    rimLight,
    bounceLight,
    flashLight,
    torchLights,
    breachLights,
    update(focusPos, time, activeTorches, flashPower, activeBreachWalls = []) {
      // Track shadow frustum smoothly around player/camera focus to prevent clipping or shimmer
      keyLight.position.set(focusPos.x + 14, 22, focusPos.z + 12);
      keyLight.target.position.set(focusPos.x, 0, focusPos.z);
      keyLight.target.updateMatrixWorld();

      // Update closest 6 torches with subtle 12-fps stop-motion flicker (intensity=0 when inactive)
      const stepTime = quantizeTime(time);
      _topTorches.length = 0;
      _topTorchesD2.length = 0;
      if (activeTorches && activeTorches.length > 0) {
        const fx = focusPos.x;
        const fz = focusPos.z;
        for (let i = 0; i < activeTorches.length; i++) {
          const t = activeTorches[i];
          if (!t || t.destroyed) continue;
          const dx = t.pos.x - fx;
          const dz = t.pos.z - fz;
          const d2 = dx * dx + dz * dz;
          if (d2 < _torchMaxDist2) {
            insertTopN(_topTorches, _topTorchesD2, torchLights.length, t, d2);
          }
        }
      }
      for (let i = 0; i < torchLights.length; i++) {
        const tl = torchLights[i];
        if (i < _topTorches.length) {
          const tr = _topTorches[i];
          tl.position.set(tr.lightPos.x, tr.lightPos.y, tr.lightPos.z);
          const flicker = 0.88 + Math.sin(stepTime * 11.3 + i * 2.1) * 0.12 + Math.cos(stepTime * 19.7 + i) * 0.06;
          tl.intensity = 4.6 * flicker;
        } else {
          tl.intensity = 0;
        }
      }

      // Update closest 4 non-destroyed cracked breach walls (intensity=0 when inactive or breached)
      _topBreach.length = 0;
      _topBreachD2.length = 0;
      if (activeBreachWalls && activeBreachWalls.length > 0) {
        const fx = focusPos.x;
        const fz = focusPos.z;
        for (let i = 0; i < activeBreachWalls.length; i++) {
          const cw = activeBreachWalls[i];
          if (!cw || cw.destroyed || !cw.lightPos) continue;
          const dx = cw.lightPos.x - fx;
          const dz = cw.lightPos.z - fz;
          const d2 = dx * dx + dz * dz;
          if (d2 < _breachMaxDist2) {
            insertTopN(_topBreach, _topBreachD2, breachLights.length, cw, d2);
          }
        }
      }
      for (let i = 0; i < breachLights.length; i++) {
        const bl = breachLights[i];
        if (i < _topBreach.length) {
          const cw = _topBreach[i];
          bl.position.set(cw.lightPos.x, cw.lightPos.y, cw.lightPos.z);
          const flicker = 0.90 + Math.sin(stepTime * 9.7 + i * 2.9) * 0.10 + Math.cos(stepTime * 16.3 + i * 1.4) * 0.05;
          bl.intensity = 6.5 * flicker;
        } else {
          bl.intensity = 0;
        }
      }

      flashLight.intensity = flashPower * 22.0;
    },
  };
}
