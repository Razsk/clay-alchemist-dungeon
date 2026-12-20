import * as THREE from 'three';
import { quantizeTime } from './animTiming.js';

/**
 * Lightweight single-renderer 3D stop-motion turntable preview shared by
 * the Alchemy Station modal and the Field Guide Recipes tab.
 */
export class RecipePreview3D {
  constructor(assets) {
    this.assets = assets;
    this.size = 164;
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.pivot = null;
    this.currentSlug = null;
    this.mountedEl = null;
    this._time = 0;
    this._bbox = new THREE.Box3();
    this._center = new THREE.Vector3();
    this._dims = new THREE.Vector3();
  }

  _ensureInit() {
    if (this.renderer) return true;
    try {
      const renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: 'low-power',
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(this.size, this.size);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;
      renderer.domElement.className = 'preview-3d-canvas';

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 20);
      camera.position.set(0, 1.05, 3.15);
      camera.lookAt(0, 0.1, 0);

      const hemi = new THREE.HemisphereLight(0xffe9cc, 0x3b3556, 0.95);
      const key = new THREE.DirectionalLight(0xffcf88, 2.0);
      key.position.set(2.4, 3.6, 2.6);
      const rim = new THREE.DirectionalLight(0x7ca2ff, 1.15);
      rim.position.set(-2.6, 1.8, -2.2);
      scene.add(hemi, key, rim);

      const pivot = new THREE.Group();
      scene.add(pivot);

      this.renderer = renderer;
      this.scene = scene;
      this.camera = camera;
      this.pivot = pivot;
      return true;
    } catch {
      return false;
    }
  }

  mountTo(containerEl) {
    if (!containerEl || !this._ensureInit()) return false;
    if (this.mountedEl === containerEl && this.renderer.domElement.parentNode === containerEl) {
      return true;
    }
    this.mountedEl = containerEl;
    containerEl.innerHTML = '';
    containerEl.appendChild(this.renderer.domElement);
    if (this.currentSlug) {
      this.renderer.render(this.scene, this.camera);
    }
    return true;
  }

  unmount() {
    if (this.renderer?.domElement?.parentNode) {
      this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
    }
    this.mountedEl = null;
  }

  showSlug(slug) {
    if (!slug || !this._ensureInit()) return false;
    if (this.currentSlug === slug && this.pivot.children.length > 0) return true;

    while (this.pivot.children.length) {
      this.pivot.remove(this.pivot.children[0]);
    }

    let model = null;
    try {
      model = this.assets?.clone?.(slug) || null;
    } catch {
      model = null;
    }
    if (!model) {
      this.currentSlug = null;
      return false;
    }

    this._bbox.setFromObject(model);
    this._bbox.getSize(this._dims);
    this._bbox.getCenter(this._center);

    const maxDim = Math.max(0.001, this._dims.x, this._dims.y, this._dims.z);
    const scale = 1.42 / maxDim;

    const wrapper = new THREE.Group();
    wrapper.add(model);
    model.position.set(-this._center.x, -this._center.y, -this._center.z);
    wrapper.scale.setScalar(scale);

    this.pivot.add(wrapper);
    this.currentSlug = slug;
    if (this.mountedEl) {
      this.renderer.render(this.scene, this.camera);
    }
    return true;
  }

  update(dt) {
    if (!this.mountedEl || !this.renderer || !this.pivot || this.pivot.children.length === 0) return;
    const step = Number.isFinite(dt) ? Math.max(0, Math.min(0.1, dt)) : 0;
    this._time += step;
    // 12-fps stop-motion turntable spin + subtle ceramic bob
    const snapped = quantizeTime(this._time);
    this.pivot.rotation.y = snapped * 1.15;
    this.pivot.position.y = Math.sin(snapped * 2.4) * 0.06;
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.unmount();
    if (this.pivot) {
      while (this.pivot.children.length) this.pivot.remove(this.pivot.children[0]);
    }
    if (this.renderer) {
      try {
        this.renderer.dispose();
      } catch {
        // Ignore WebGL context teardown quirks
      }
    }
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.pivot = null;
    this.currentSlug = null;
  }
}
