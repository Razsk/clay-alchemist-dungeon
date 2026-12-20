import * as THREE from 'three';
import { quantizeSteps } from './animTiming.js';

const PUFF_PALETTES = {
  ember: [0xff9e2c, 0xd84814, 0x523442, 0x2e232a],
  cluster: [0xf0b83a, 0x3b9c46, 0x4c423a, 0x2a2626],
  breach: [0xf59028, 0x7e2ec2, 0x45284c, 0x281e2c],
  heal: [0xff6f98, 0xffd766, 0xffa6c4, 0xfff0c2],
  goo: [0x7cff38, 0x7c34c2, 0x475e2b, 0x2e1a3d],
  gas: [0xb8ff2e, 0x52d63a, 0x6c8f2b, 0x33471a],
  pentagram: [0xff2e63, 0xa82eff, 0x7a1238, 0x3d0d4f],
};

/**
 * Stop-motion clay explosion puffs (with pooled shared materials),
 * tumbling Blender debris physics, scorched crater decals, contact-shadow discs,
 * trauma camera shake, and floating popups.
 */
export class EffectsManager {
  constructor(scene, assets, popupContainer) {
    this.scene = scene;
    this.assets = assets;
    this.popupContainer = popupContainer;

    this.puffs = [];
    this.debris = [];
    this.scorches = [];
    this.popups = [];
    this.shakeTrauma = 0;
    this.flashPower = 0;
    this.hitstopTimer = 0;

    // Shared material cache keyed by `${palette}:${colorIndex}` — eliminates per-puff clone() GC & shader churn!
    this._puffMaterialCache = new Map();
    this._projVec = new THREE.Vector3();

    // Soft circular radial contact AO texture so grounded props sit flush & anchored!
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0, 'rgba(4, 2, 5, 0.95)');
    g.addColorStop(0.42, 'rgba(6, 3, 7, 0.72)');
    g.addColorStop(0.70, 'rgba(8, 4, 9, 0.34)');
    g.addColorStop(1, 'rgba(8, 4, 9, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    this.aoTex = new THREE.CanvasTexture(c);

    // Soft additive tinted glow pool texture for blown-glass flask light bounce
    const gc = document.createElement('canvas');
    gc.width = 64;
    gc.height = 64;
    const gctx = gc.getContext('2d');
    const gg = gctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    gg.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
    gg.addColorStop(0.45, 'rgba(255, 255, 255, 0.32)');
    gg.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
    gctx.fillStyle = gg;
    gctx.fillRect(0, 0, 64, 64);
    this.glowTex = new THREE.CanvasTexture(gc);

    // Scorch mark texture
    const sc = document.createElement('canvas');
    sc.width = 128;
    sc.height = 128;
    const sctx = sc.getContext('2d');
    const sg = sctx.createRadialGradient(64, 64, 8, 64, 64, 60);
    sg.addColorStop(0, 'rgba(18, 11, 14, 0.88)');
    sg.addColorStop(0.42, 'rgba(42, 22, 16, 0.56)');
    sg.addColorStop(0.75, 'rgba(20, 14, 16, 0.20)');
    sg.addColorStop(1, 'rgba(20, 14, 16, 0.0)');
    sctx.fillStyle = sg;
    sctx.fillRect(0, 0, 128, 128);
    this.scorchTex = new THREE.CanvasTexture(sc);

    // Shared unit plane geometry (2x2 scaled by radius) & static materials to eliminate per-instance GPU leaks
    this._unitPlaneGeo = new THREE.PlaneGeometry(2, 2);
    this._contactShadowMats = new Map();
    this._scorchMat = new THREE.MeshBasicMaterial({
      map: this.scorchTex,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
  }

  _getPuffMaterial(paletteKey, cIdx, sourceMat) {
    const key = PUFF_PALETTES[paletteKey] ? paletteKey : 'ember';
    const colors = PUFF_PALETTES[key];
    const idx = cIdx % colors.length;
    const cacheKey = `${key}:${idx}`;
    const existing = this._puffMaterialCache.get(cacheKey);
    if (existing) return existing;

    const hex = colors[idx];
    let mat;
    if (sourceMat && sourceMat.isMeshStandardMaterial) {
      mat = sourceMat.clone();
    } else {
      mat = new THREE.MeshStandardMaterial();
    }
    mat.color.setHex(hex);
    mat.metalness = 0.0;

    if (key === 'heal') {
      mat.roughness = 0.42;
      mat.emissive.setHex(hex);
      mat.emissiveIntensity = idx <= 1 ? 0.65 : 0.34;
    } else if (key === 'goo') {
      mat.roughness = 0.34;
      mat.emissive.setHex(hex);
      mat.emissiveIntensity = idx <= 1 ? 0.42 : 0.14;
    } else if (key === 'gas') {
      mat.roughness = 0.72;
      mat.emissive.setHex(hex);
      mat.emissiveIntensity = idx <= 1 ? 0.56 : 0.22;
    } else if (key === 'pentagram') {
      mat.roughness = 0.45;
      mat.emissive.setHex(hex);
      mat.emissiveIntensity = idx <= 1 ? 0.72 : 0.36;
    } else {
      mat.roughness = 0.90;
      if (idx <= 1) {
        mat.emissive.setHex(hex);
        mat.emissiveIntensity = idx === 0 ? 0.52 : 0.20;
      } else {
        mat.emissive.setHex(0x000000);
        mat.emissiveIntensity = 0;
      }
    }

    this._puffMaterialCache.set(cacheKey, mat);
    return mat;
  }

  _applyPuffMaterial(puff, paletteKey, cIdx) {
    puff.traverse((ch) => {
      if (ch.isMesh) {
        ch.material = this._getPuffMaterial(paletteKey, cIdx, ch.material);
        ch.castShadow = false;
        ch.receiveShadow = true;
      }
    });
  }

  createContactShadow(radius = 0.55, opacity = 0.82) {
    const key = Number(opacity).toFixed(2);
    let mat = this._contactShadowMats.get(key);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({
        map: this.aoTex,
        transparent: true,
        opacity: Number(key),
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -6,
        polygonOffsetUnits: -6,
      });
      this._contactShadowMats.set(key, mat);
    }
    const mesh = new THREE.Mesh(this._unitPlaneGeo, mat);
    mesh.scale.set(radius, radius, 1);
    mesh.rotation.x = -Math.PI * 0.5;
    mesh.position.y = 0.022;
    mesh.renderOrder = 2;
    mesh.userData.sharedGeo = true;
    return mesh;
  }

  createGlowPool(colorHex, radius = 0.24, opacity = 0.52) {
    const mat = new THREE.MeshBasicMaterial({
      map: this.glowTex,
      color: colorHex,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    const mesh = new THREE.Mesh(this._unitPlaneGeo, mat);
    mesh.scale.set(radius, radius, 1);
    mesh.rotation.x = -Math.PI * 0.5;
    mesh.renderOrder = 3;
    mesh.userData.sharedGeo = true;
    return mesh;
  }

  addScorch(x, z, radius = 1.6) {
    const mesh = new THREE.Mesh(this._unitPlaneGeo, this._scorchMat);
    mesh.scale.set(radius, radius, 1);
    mesh.rotation.x = -Math.PI * 0.5;
    mesh.position.set(x, 0.016, z);
    mesh.userData.sharedGeo = true;
    this.scene.add(mesh);
    this.scorches.push(mesh);
    if (this.scorches.length > 48) {
      const old = this.scorches.shift();
      this.scene.remove(old);
    }
  }

  spawnExplosion(pos, radius = 2.6, palette = 'ember', flashLight = null) {
    const palKey = PUFF_PALETTES[palette] ? palette : 'ember';
    const colors = PUFF_PALETTES[palKey];

    const count = Math.round(7 + radius * 2.2);
    for (let i = 0; i < count; i++) {
      const puff = this.assets.clone('clay_puff');
      const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.6;
      const dist = Math.random() * radius * 0.45;
      const py = 0.1 + Math.random() * 0.55;
      puff.position.set(pos.x + Math.cos(ang) * dist, py, pos.z + Math.sin(ang) * dist);
      puff.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      const baseScale = 0.55 + Math.random() * (radius * 0.28);
      puff.scale.setScalar(baseScale * 0.35);

      this._applyPuffMaterial(puff, palKey, i % colors.length);

      this.scene.add(puff);
      this.puffs.push({
        mesh: puff,
        vx: Math.cos(ang) * (1.2 + Math.random() * radius * 1.15),
        vy: 1.6 + Math.random() * 3.8,
        vz: Math.sin(ang) * (1.2 + Math.random() * radius * 1.15),
        baseScale,
        age: 0,
        life: 0.42 + Math.random() * 0.38,
        spinX: (Math.random() - 0.5) * 5,
        spinY: (Math.random() - 0.5) * 5,
        stepAccum: 0,
        colors,
      });
    }

    this.addScorch(pos.x, pos.z, radius * 0.65);
    this.shakeTrauma = Math.min(1.0, this.shakeTrauma + Math.min(0.75, radius * 0.16));
    this.flashPower = Math.max(this.flashPower, Math.min(1.5, radius * 0.38));
    if (flashLight) {
      flashLight.position.set(pos.x, 1.8, pos.z);
      flashLight.color.setHex(colors[1]);
    }
  }

  spawnHealSparkles(pos, count = 9) {
    const colors = PUFF_PALETTES.heal;
    for (let i = 0; i < count; i++) {
      const puff = this.assets.clone('clay_puff');
      const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
      const r = 0.18 + Math.random() * 0.48;
      puff.position.set(
        pos.x + Math.cos(ang) * r,
        (pos.y || 0.25) + Math.random() * 0.45,
        pos.z + Math.sin(ang) * r,
      );
      puff.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      const baseScale = 0.18 + Math.random() * 0.16;
      puff.scale.setScalar(baseScale * 0.4);
      this._applyPuffMaterial(puff, 'heal', i % colors.length);

      this.scene.add(puff);
      this.puffs.push({
        mesh: puff,
        vx: Math.cos(ang) * (0.55 + Math.random() * 0.8),
        vy: 1.9 + Math.random() * 1.9,
        vz: Math.sin(ang) * (0.55 + Math.random() * 0.8),
        baseScale,
        age: 0,
        life: 0.48 + Math.random() * 0.36,
        spinX: (Math.random() - 0.5) * 4,
        spinY: (Math.random() - 0.5) * 5,
        stepAccum: 0,
        colors,
      });
    }
  }

  spawnGooSplash(pos, count = 4) {
    const colors = PUFF_PALETTES.goo;
    for (let i = 0; i < count; i++) {
      const puff = this.assets.clone('clay_puff');
      const ang = Math.random() * Math.PI * 2;
      const dist = Math.random() * 0.32;
      puff.position.set(
        pos.x + Math.cos(ang) * dist,
        Math.max(0.12, pos.y || 0.18),
        pos.z + Math.sin(ang) * dist,
      );
      puff.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      const baseScale = 0.18 + Math.random() * 0.18;
      puff.scale.setScalar(baseScale * 0.45);
      this._applyPuffMaterial(puff, 'goo', i % colors.length);

      this.scene.add(puff);
      this.puffs.push({
        mesh: puff,
        vx: Math.cos(ang) * (0.65 + Math.random() * 1.25),
        vy: 1.2 + Math.random() * 1.8,
        vz: Math.sin(ang) * (0.65 + Math.random() * 1.25),
        baseScale,
        age: 0,
        life: 0.35 + Math.random() * 0.25,
        spinX: (Math.random() - 0.5) * 4,
        spinY: (Math.random() - 0.5) * 4,
        stepAccum: 0,
        colors,
      });
    }
  }

  spawnFlameJetPuff(pos, count = 2) {
    const colors = PUFF_PALETTES.ember;
    for (let i = 0; i < count; i++) {
      const puff = this.assets.clone('clay_puff');
      const ang = Math.random() * Math.PI * 2;
      const r = Math.random() * 0.28;
      puff.position.set(pos.x + Math.cos(ang) * r, (pos.y || 0.2) + Math.random() * 0.25, pos.z + Math.sin(ang) * r);
      puff.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      const baseScale = 0.28 + Math.random() * 0.26;
      puff.scale.setScalar(baseScale * 0.4);
      this._applyPuffMaterial(puff, 'ember', Math.random() < 0.65 ? 0 : 1);

      this.scene.add(puff);
      this.puffs.push({
        mesh: puff,
        vx: Math.cos(ang) * (0.4 + Math.random() * 0.7),
        vy: 3.1 + Math.random() * 2.4,
        vz: Math.sin(ang) * (0.4 + Math.random() * 0.7),
        baseScale,
        age: 0,
        life: 0.28 + Math.random() * 0.22,
        spinX: (Math.random() - 0.5) * 6,
        spinY: (Math.random() - 0.5) * 6,
        stepAccum: 0,
        colors,
      });
    }
  }

  spawnGasCloudPuff(pos, count = 2) {
    const colors = PUFF_PALETTES.gas;
    for (let i = 0; i < count; i++) {
      const puff = this.assets.clone('clay_puff');
      const ang = Math.random() * Math.PI * 2;
      const r = Math.random() * 2.3;
      puff.position.set(
        pos.x + Math.cos(ang) * r,
        (pos.y || 0.22) + Math.random() * 0.55,
        pos.z + Math.sin(ang) * r,
      );
      puff.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      const baseScale = 0.42 + Math.random() * 0.40;
      puff.scale.setScalar(baseScale * 0.35);
      this._applyPuffMaterial(puff, 'gas', i % colors.length);

      this.scene.add(puff);
      this.puffs.push({
        mesh: puff,
        vx: Math.cos(ang) * (0.25 + Math.random() * 0.45),
        vy: 0.55 + Math.random() * 0.85,
        vz: Math.sin(ang) * (0.25 + Math.random() * 0.45),
        baseScale,
        age: 0,
        life: 0.75 + Math.random() * 0.55,
        spinX: (Math.random() - 0.5) * 2.2,
        spinY: (Math.random() - 0.5) * 2.8,
        stepAccum: 0,
        colors,
      });
    }
  }

  spawnPentagramFlare(pos, count = 4) {
    const colors = PUFF_PALETTES.pentagram;
    for (let i = 0; i < count; i++) {
      const puff = this.assets.clone('clay_puff');
      const ang = (i / Math.max(1, count)) * Math.PI * 2 + Math.random() * 0.5;
      const r = 0.35 + Math.random() * 0.78;
      puff.position.set(
        pos.x + Math.cos(ang) * r,
        (pos.y || 0.16) + Math.random() * 0.28,
        pos.z + Math.sin(ang) * r,
      );
      puff.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      const baseScale = 0.20 + Math.random() * 0.20;
      puff.scale.setScalar(baseScale * 0.45);
      this._applyPuffMaterial(puff, 'pentagram', i % colors.length);

      this.scene.add(puff);
      this.puffs.push({
        mesh: puff,
        vx: Math.cos(ang) * (0.18 + Math.random() * 0.35),
        vy: 1.85 + Math.random() * 1.65,
        vz: Math.sin(ang) * (0.18 + Math.random() * 0.35),
        baseScale,
        age: 0,
        life: 0.45 + Math.random() * 0.30,
        spinX: (Math.random() - 0.5) * 5,
        spinY: (Math.random() - 0.5) * 6,
        stepAccum: 0,
        colors,
      });
    }
  }

  spawnDashDust(pos) {
    const colors = PUFF_PALETTES.cluster;
    for (let i = 0; i < 4; i++) {
      const puff = this.assets.clone('clay_puff');
      const ang = (i / 4) * Math.PI * 2 + (Math.random() - 0.5) * 0.6;
      const r = 0.14 + Math.random() * 0.22;
      puff.position.set(
        pos.x + Math.cos(ang) * r,
        0.10 + Math.random() * 0.12,
        pos.z + Math.sin(ang) * r,
      );
      puff.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      const baseScale = 0.20 + Math.random() * 0.14;
      puff.scale.setScalar(baseScale * 0.5);
      this._applyPuffMaterial(puff, 'cluster', 2);

      this.scene.add(puff);
      this.puffs.push({
        mesh: puff,
        vx: Math.cos(ang) * (0.9 + Math.random() * 0.9),
        vy: 0.65 + Math.random() * 0.75,
        vz: Math.sin(ang) * (0.9 + Math.random() * 0.9),
        baseScale,
        age: 0,
        life: 0.28 + Math.random() * 0.16,
        spinX: (Math.random() - 0.5) * 4,
        spinY: (Math.random() - 0.5) * 4,
        stepAccum: 0,
        colors,
      });
    }
  }

  spawnBounceSpark(pos, palette = 'ember') {
    const palKey = PUFF_PALETTES[palette] ? palette : 'ember';
    const colors = PUFF_PALETTES[palKey];
    for (let i = 0; i < 2; i++) {
      const puff = this.assets.clone('clay_puff');
      const ang = Math.random() * Math.PI * 2;
      const r = Math.random() * 0.12;
      puff.position.set(
        pos.x + Math.cos(ang) * r,
        Math.max(0.1, pos.y || 0.14) + Math.random() * 0.08,
        pos.z + Math.sin(ang) * r,
      );
      puff.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      const baseScale = 0.13 + Math.random() * 0.08;
      puff.scale.setScalar(baseScale * 0.45);
      this._applyPuffMaterial(puff, palKey, 0);

      this.scene.add(puff);
      this.puffs.push({
        mesh: puff,
        vx: Math.cos(ang) * (0.5 + Math.random() * 0.6),
        vy: 0.9 + Math.random() * 0.8,
        vz: Math.sin(ang) * (0.5 + Math.random() * 0.6),
        baseScale,
        age: 0,
        life: 0.20 + Math.random() * 0.10,
        spinX: (Math.random() - 0.5) * 5,
        spinY: (Math.random() - 0.5) * 5,
        stepAccum: 0,
        colors,
      });
    }
  }

  spawnDebris(slug, pos, count = 4, speed = 5.5, scaleRange = [0.8, 1.15]) {
    for (let i = 0; i < count; i++) {
      const m = this.assets.clone(slug);
      const ang = Math.random() * Math.PI * 2;
      const sp = speed * (0.45 + Math.random() * 0.75);
      m.position.set(
        pos.x + (Math.random() - 0.5) * 0.35,
        Math.max(0.18, pos.y + Math.random() * 0.35),
        pos.z + (Math.random() - 0.5) * 0.35,
      );
      const sc = scaleRange[0] + Math.random() * (scaleRange[1] - scaleRange[0]);
      m.scale.setScalar(sc);
      this.scene.add(m);
      this.debris.push({
        mesh: m,
        vx: Math.cos(ang) * sp,
        vy: 3.4 + Math.random() * (speed * 0.85),
        vz: Math.sin(ang) * sp,
        rx: (Math.random() - 0.5) * 10,
        ry: (Math.random() - 0.5) * 10,
        rz: (Math.random() - 0.5) * 10,
        age: 0,
        life: 6.5 + Math.random() * 4.5,
        bounces: 0,
      });
    }
    while (this.debris.length > 140) {
      const old = this.debris.shift();
      this.scene.remove(old.mesh);
    }
  }

  spawnPopup(text, worldPos, color = '#ffd875') {
    if (!this.popupContainer) return;
    const el = document.createElement('div');
    el.className = 'popup-text';
    el.textContent = text;
    el.style.color = color;
    this.popupContainer.appendChild(el);
    this.popups.push({
      el,
      pos: worldPos.clone(),
      age: 0,
      life: 1.05,
    });
  }

  update(dt, camera) {
    this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 1.9);
    this.flashPower = Math.max(0, this.flashPower - dt * 3.8);
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
    }

    // Update clay explosion puffs (12-fps stepped pose feeling)
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.scene.remove(p.mesh);
        this.puffs.splice(i, 1);
        continue;
      }
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.vx *= 1 - dt * 3.2;
      p.vz *= 1 - dt * 3.2;
      p.vy -= dt * 2.2;
      if (p.mesh.position.y < 0.08) p.mesh.position.y = 0.08;

      const t = quantizeSteps(p.age / p.life, 8); // Stop-motion puff quantization!
      const s = t < 0.25 ? p.baseScale * (0.4 + t * 3.4) : p.baseScale * (1.25 - (t - 0.25) * 1.45);
      p.mesh.scale.setScalar(Math.max(0.05, s));
      p.mesh.rotation.x += p.spinX * dt;
      p.mesh.rotation.y += p.spinY * dt;
    }

    // Update flying physical Blender debris
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.age += dt;
      if (d.age >= d.life) {
        this.scene.remove(d.mesh);
        this.debris.splice(i, 1);
        continue;
      }
      if (d.bounces < 4) {
        d.vy -= 17.5 * dt;
        d.mesh.position.x += d.vx * dt;
        d.mesh.position.y += d.vy * dt;
        d.mesh.position.z += d.vz * dt;
        d.mesh.rotation.x += d.rx * dt;
        d.mesh.rotation.y += d.ry * dt;
        d.mesh.rotation.z += d.rz * dt;
        if (d.mesh.position.y <= 0.08) {
          d.mesh.position.y = 0.08;
          d.vy = -d.vy * 0.40;
          d.vx *= 0.62;
          d.vz *= 0.62;
          d.rx *= 0.55;
          d.ry *= 0.55;
          d.rz *= 0.55;
          d.bounces++;
        }
      }
      if (d.age > d.life - 1.0) {
        const f = Math.max(0.01, d.life - d.age);
        d.mesh.scale.multiplyScalar(0.94 + f * 0.05);
      }
    }

    // Update floating 2D world-projected popups (reusing cached _projVec)
    if (camera) {
      const proj = this._projVec;
      const w = window.innerWidth;
      const h = window.innerHeight;
      for (let i = this.popups.length - 1; i >= 0; i--) {
        const pp = this.popups[i];
        pp.age += dt;
        if (pp.age >= pp.life) {
          pp.el.remove();
          this.popups.splice(i, 1);
          continue;
        }
        pp.pos.y += dt * 1.45;
        proj.copy(pp.pos).project(camera);
        if (proj.z > 1) {
          pp.el.style.opacity = '0';
          continue;
        }
        pp.el.style.left = `${(proj.x * 0.5 + 0.5) * w}px`;
        pp.el.style.top = `${(-proj.y * 0.5 + 0.5) * h}px`;
        pp.el.style.opacity = String(Math.max(0, 1 - Math.pow(pp.age / pp.life, 1.8)));
      }
    }
  }

  getShakeOffset() {
    const mag = this.shakeTrauma * this.shakeTrauma * 0.48;
    return {
      x: (Math.random() - 0.5) * 2 * mag,
      y: (Math.random() - 0.5) * 2 * mag,
    };
  }

  clearAll() {
    this.puffs.forEach((p) => this.scene.remove(p.mesh));
    this.debris.forEach((d) => this.scene.remove(d.mesh));
    this.scorches.forEach((s) => this.scene.remove(s));
    this.popups.forEach((p) => p.el.remove());
    this.puffs = [];
    this.debris = [];
    this.scorches = [];
    this.popups = [];
    this.shakeTrauma = 0;
    this.flashPower = 0;
  }
}
