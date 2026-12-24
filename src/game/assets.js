import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export const MODEL_LIST = [
  'alchemist', 'goblin_grunt', 'goblin_bomber', 'goblin_brute', 'goblin_thief',
  'potion_ember', 'potion_cluster', 'potion_breach', 'potion_heal', 'potion_gas',
  'trap_spikes', 'trap_flame', 'trap_goo', 'trap_pentagram',
  'sarcophagus', 'brazier', 'reagent_crystal',
  'reagent_sulfur', 'reagent_moss', 'reagent_iron', 'reagent_aether',
  'urn_tall', 'urn_round', 'urn_sealed', 'urn_shard_a', 'urn_shard_b',
  'chest_wood', 'chest_gilded', 'chest_plank',
  'coin_clay', 'gem_clay', 'powder_keg', 'torch_sconce', 'alchemy_table', 'clay_puff',
  'floor_tile_a', 'floor_tile_b', 'floor_cracked',
  'wall_solid', 'wall_half', 'wall_corner', 'wall_broken_a', 'wall_broken_b', 'wall_broken_corner', 'wall_arch', 'wall_cracked', 'void_cap',
  'pillar_solid', 'pillar_keystone',
  'rubble_chunk_a', 'rubble_chunk_b', 'timber_beam', 'exit_stairs', 'boss_kiln_golem',
  'kiln_furnace', 'clay_crucible', 'drying_rack',
  'wishing_well', 'moss_lantern',
  'weapon_rack', 'powder_crate_stack', 'banner_goblin',
  'planter_bed', 'glass_bell_jar', 'watering_can',
  'gear_floor_plate', 'pressure_obelisk', 'pendulum_arch',
  'dice_table', 'gold_pile', 'velvet_stool',
  'clay_orrery', 'star_mosaic_tile', 'scroll_pedestal',
  'sluice_gate', 'moss_basin', 'pipe_spout',
  'boss_kiln_king', 'golden_relic', 'sovereign_anvil', 'throne_banner',
];

const TEXTURE_KEYS = [
  'tex_clay_raw_stone',
  'tex_clay_stone_floor',
  'tex_clay_terracotta',
  'tex_clay_wood_chest',
  'tex_clay_cracked_breach',
  'tex_clay_goblin_skin',
  'tex_clay_robe_fabric',
];

const MAT_TO_TEX = {
  mat_floor_stone: { tex: 'tex_clay_stone_floor', fallbackTex: 'tex_clay_raw_stone', tint: 0xd4dae4, rough: 0.90, normScale: 1.16 },
  mat_floor_stone_alt: { tex: 'tex_clay_stone_floor', fallbackTex: 'tex_clay_raw_stone', tint: 0xb6becc, rough: 0.92, normScale: 1.16 },
  mat_wall_stone: { tex: 'tex_clay_raw_stone', tint: 0xb6a89a, rough: 0.91, normScale: 1.18 },
  mat_wall_stone_alt: { tex: 'tex_clay_raw_stone', tint: 0x94877c, rough: 0.93, normScale: 1.18 },
  mat_wall_stone_warm: { tex: 'tex_clay_raw_stone', tint: 0xc9af92, rough: 0.90, normScale: 1.18 },
  mat_wall_charred: { tex: 'tex_clay_raw_stone', tint: 0x5c5350, rough: 0.95, normScale: 1.38 },
  mat_void_earth: { tex: 'tex_clay_raw_stone', tint: 0x3b3540, rough: 0.96, normScale: 1.35 },
  mat_mortar: { tex: 'tex_clay_raw_stone', tint: 0x584f48, rough: 0.96, normScale: 1.45 },
  mat_breach_stone: { tex: 'tex_clay_cracked_breach', tint: 0xd0c6d4, rough: 0.89, normScale: 1.25, emissiveTex: true, emissiveIntensity: 1.65 },
  mat_terracotta: { tex: 'tex_clay_terracotta', tint: 0xf2c8b2, rough: 0.86, normScale: 0.92 },
  mat_terracotta_dark: { tex: 'tex_clay_terracotta', tint: 0xb87e64, rough: 0.88, normScale: 0.92 },
  mat_ochre: { tex: 'tex_clay_raw_stone', tint: 0xd9bf9a, rough: 0.90, normScale: 0.65 },
  mat_glazed_teal: { tex: 'tex_clay_raw_stone', tint: 0x5c96a2, rough: 0.78, normScale: 0.55 },
  mat_keg_red: { tex: 'tex_clay_wood_chest', tint: 0xa84638, rough: 0.86, normScale: 0.92 },
  mat_wood_chest: { tex: 'tex_clay_wood_chest', tint: 0xdcb898, rough: 0.84, normScale: 1.05 },
  mat_wood_clay: { tex: 'tex_clay_wood_chest', tint: 0xd2a884, rough: 0.84, normScale: 0.98 },
  mat_wood_light: { tex: 'tex_clay_wood_chest', tint: 0xf4d2aa, rough: 0.82, normScale: 0.92 },
  mat_timber: { tex: 'tex_clay_wood_chest', tint: 0xb89476, rough: 0.86, normScale: 1.0 },
  mat_goblin_skin: { tex: 'tex_clay_goblin_skin', tint: 0xcde494, rough: 0.82, normScale: 0.78 },
  mat_goblin_light: { tex: 'tex_clay_goblin_skin', tint: 0xe2f0b0, rough: 0.80, normScale: 0.72 },
  mat_goblin_sage: { tex: 'tex_clay_goblin_skin', tint: 0xb2d0a4, rough: 0.82, normScale: 0.78 },
  mat_goblin_dark: { tex: 'tex_clay_goblin_skin', tint: 0x627c44, rough: 0.86, normScale: 0.84 },
  mat_goblin_belly: { tex: 'tex_clay_goblin_skin', tint: 0xdce4a8, rough: 0.84, normScale: 0.74 },
  mat_lip_dark: { tex: 'tex_clay_goblin_skin', tint: 0x768a4d, rough: 0.82, normScale: 0.70 },
  mat_wood_dark: { tex: 'tex_clay_wood_chest', tint: 0x8d6346, rough: 0.88, normScale: 1.05 },
  mat_keg_stave: { tex: 'tex_clay_wood_chest', tint: 0x7a3428, rough: 0.88, normScale: 1.0 },
  mat_robe_indigo: { tex: 'tex_clay_robe_fabric', tint: 0xa29cf0, rough: 0.88, normScale: 0.86 },
  mat_robe_dark: { tex: 'tex_clay_robe_fabric', tint: 0x766eb8, rough: 0.90, normScale: 0.86 },
  mat_thief_hood: { tex: 'tex_clay_robe_fabric', tint: 0x52345e, rough: 0.90, normScale: 0.88 },
  mat_thief_hood_dark: { tex: 'tex_clay_robe_fabric', tint: 0x362040, rough: 0.92, normScale: 0.88 },
  mat_burlap: { tex: 'tex_clay_robe_fabric', tint: 0xc29e70, rough: 0.94, normScale: 1.05 },
  mat_burlap_dark: { tex: 'tex_clay_robe_fabric', tint: 0x94734a, rough: 0.95, normScale: 1.08 },
  mat_rope: { tex: 'tex_clay_robe_fabric', tint: 0xcfb284, rough: 0.96, normScale: 1.15 },
  mat_claw: { tex: 'tex_clay_raw_stone', tint: 0x6a5b48, rough: 0.76, normScale: 0.55 },
  mat_sarcophagus: { tex: 'tex_clay_raw_stone', tint: 0x9b96a0, rough: 0.92, normScale: 1.15 },
  mat_sarcophagus_dark: { tex: 'tex_clay_raw_stone', tint: 0x67616d, rough: 0.94, normScale: 1.25 },
  mat_pentagram_stone: { tex: 'tex_clay_raw_stone', tint: 0x3c3442, rough: 0.92, normScale: 1.18 },
  mat_leather_rag: { tex: 'tex_clay_raw_stone', tint: 0x9b6b46, rough: 0.92, normScale: 0.78 },
  mat_leather: { tex: 'tex_clay_raw_stone', tint: 0xb68454, rough: 0.88, normScale: 0.68 },
  mat_leather_dark: { tex: 'tex_clay_raw_stone', tint: 0x8e603c, rough: 0.88, normScale: 0.68 },
  mat_cork: { tex: 'tex_clay_raw_stone', tint: 0xb2895c, rough: 0.92, normScale: 0.65 },
  mat_scroll_paper: { tex: 'tex_clay_raw_stone', tint: 0xdfd0ad, rough: 0.92, normScale: 0.35 },
};

export class AssetStore {
  constructor() {
    this.models = new Map();
    this.animations = new Map();
    this.textures = new Map();
    this.thumbprintNormal = null;
    this.loadedNames = [];
  }

  async loadAll(onProgress, maxAnisotropy = 4) {
    const gltfLoader = new GLTFLoader();
    const texLoader = new THREE.TextureLoader();

    const totalSteps = TEXTURE_KEYS.length * 3 + 2 + MODEL_LIST.length;
    let done = 0;
    const tick = (label) => {
      done += 1;
      if (onProgress) onProgress(done / totalSteps, label);
    };

    const loadTex = (url, isSRGB = false) =>
      new Promise((resolve) => {
        texLoader.load(
          url,
          (t) => {
            t.wrapS = THREE.RepeatWrapping;
            t.wrapT = THREE.RepeatWrapping;
            t.anisotropy = Math.min(4, maxAnisotropy);
            t.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
            t.needsUpdate = true;
            resolve(t);
          },
          undefined,
          () => resolve(null),
        );
      });

    // Load universal thumbprint clay micro-normal map
    this.thumbprintNormal = await loadTex('./textures/clay_thumbprint_normal.png', false);
    if (this.thumbprintNormal) this.thumbprintNormal.repeat.set(2.2, 2.2);
    tick('clay_thumbprint_normal');

    const emissiveBreach = await loadTex('./textures/tex_clay_cracked_breach_emissive.png', true);
    tick('breach_emissive');

    for (const key of TEXTURE_KEYS) {
      const [albedo, normal, roughness] = await Promise.all([
        loadTex(`./textures/${key}_albedo.png`, true),
        loadTex(`./textures/${key}_normal.png`, false),
        loadTex(`./textures/${key}_roughness.png`, false),
      ]);
      this.textures.set(key, {
        albedo,
        normal,
        roughness,
        emissive: key === 'tex_clay_cracked_breach' ? emissiveBreach : null,
      });
      tick(key); tick(key); tick(key);
    }

    // Load all Blender GLBs
    for (const slug of MODEL_LIST) {
      const gltf = await new Promise((resolve, reject) => {
        gltfLoader.load(`./models/${slug}.glb`, resolve, undefined, reject);
      });
      this._enhanceClayMaterials(gltf.scene, slug);
      this.models.set(slug, gltf.scene);
      this.animations.set(slug, gltf.animations || []);
      this.loadedNames.push(slug);
      tick(slug);
    }
  }

  _enhanceClayMaterials(root, slug) {
    const noShadowSlug =
      slug.startsWith('floor_') ||
      slug === 'void_cap' ||
      slug === 'torch_sconce' ||
      slug === 'clay_puff' ||
      slug === 'coin_clay' ||
      slug === 'gem_clay' ||
      slug.startsWith('reagent_') ||
      slug === 'trap_pentagram' ||
      slug === 'trap_goo' ||
      slug === 'trap_spikes';
    const noReceiveSlug =
      slug === 'clay_puff' ||
      slug === 'coin_clay' ||
      slug === 'gem_clay' ||
      slug.startsWith('reagent_') ||
      slug.startsWith('potion_') ||
      slug === 'torch_sconce' ||
      slug === 'trap_pentagram' ||
      slug === 'trap_goo';
    const pruneTinyShadow = slug === 'alchemist' || slug.startsWith('goblin_') || slug.startsWith('chest_');
    const isEye = (matName) => matName.includes('eye_bead') || matName.includes('lens') || matName.includes('ruby');
    const isGlowing = (matName) =>
      matName.includes('potion_') || matName.includes('vial_') ||
      matName.includes('flame_') || matName.includes('ember') ||
      matName.includes('crack_') || matName.includes('fuse_') ||
      matName.includes('portal_') || matName.includes('heal') ||
      matName.includes('goo') || matName.includes('gas') ||
      matName.includes('pentagram') || matName.includes('crystal') ||
      matName.includes('sulfur') || matName.includes('moss_bud') ||
      matName.includes('aether') || matName.includes('gem_emerald');

    // Keep cached cloned materials per root so modifications don't leak globally
    const matCache = new Map();

    root.traverse((obj) => {
      if (!obj.isMesh) return;
      const matNameLower = (obj.material?.name || '').toLowerCase();
      let cast = !noShadowSlug && !isGlowing(matNameLower) && !isEye(matNameLower);
      if (cast && pruneTinyShadow && obj.geometry) {
        if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
        const bb = obj.geometry.boundingBox;
        if (bb) {
          const maxSpan = Math.max(bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z);
          if (maxSpan < 0.16) cast = false;
        }
      }
      obj.castShadow = cast;
      obj.receiveShadow = !noReceiveSlug && !isGlowing(matNameLower);

      const orig = obj.material;
      const key = orig.uuid;
      if (matCache.has(key)) {
        obj.material = matCache.get(key);
        return;
      }

      const name = orig.name || '';
      const spec = MAT_TO_TEX[name];
      const mat = orig.clone();

      if (spec) {
        let bundle = this.textures.get(spec.tex);
        if ((!bundle || !bundle.albedo) && spec.fallbackTex) {
          bundle = this.textures.get(spec.fallbackTex);
        }
        if (bundle && bundle.albedo) {
          mat.map = bundle.albedo;
          mat.color.setHex(spec.tint);
        }
        if (bundle && bundle.normal) {
          mat.normalMap = bundle.normal;
          mat.normalScale.set(spec.normScale, spec.normScale);
        }
        if (bundle && bundle.roughness) {
          mat.roughnessMap = bundle.roughness;
          mat.roughness = spec.rough;
        }
        if (spec.emissiveTex && bundle && bundle.emissive) {
          mat.emissiveMap = bundle.emissive;
          mat.emissive.setHex(0xffffff);
          mat.emissiveIntensity = spec.emissiveIntensity;
        }
      } else if (slug === 'glass_bell_jar' && name.includes('goggle_lens')) {
        mat.color.setHex(0xc8f2e8);
        mat.roughness = 0.14;
        mat.metalness = 0.08;
        mat.transparent = true;
        mat.opacity = 0.30;
        mat.depthWrite = false;
        mat.envMapIntensity = 0.9;
      } else if (name.includes('reagent_moss_bud')) {
        mat.color.setHex(0x5ef0a8);
        mat.emissive.setHex(0x3ce096);
        mat.emissiveIntensity = 0.82;
        mat.roughness = 0.42;
        mat.metalness = 0.02;
      } else if (name.includes('reagent_moss')) {
        mat.color.setHex(0x28b878);
        mat.emissive.setHex(0x1ea86e);
        mat.emissiveIntensity = 0.42;
        mat.roughness = 0.90;
        mat.metalness = 0.0;
        mat.envMapIntensity = 0.30;
        if (this.thumbprintNormal) {
          mat.normalMap = this.thumbprintNormal;
          mat.normalScale.set(0.28, 0.28);
        }
      } else if (name.includes('reagent_sulfur')) {
        mat.color.setHex(0xffb830);
        mat.emissive.setHex(0xff9414);
        mat.emissiveIntensity = 0.78;
        mat.roughness = 0.26;
        mat.metalness = 0.05;
        mat.envMapIntensity = 0.75;
      } else if (name.includes('reagent_iron')) {
        mat.color.setHex(0x3e444e);
        mat.roughness = 0.52;
        mat.metalness = 0.56;
        mat.envMapIntensity = 0.62;
        if (this.thumbprintNormal) {
          mat.normalMap = this.thumbprintNormal;
          mat.normalScale.set(0.18, 0.18);
        }
      } else if (name.includes('moss')) {
        mat.color.setHex(0x3f5e24);
        mat.roughness = 0.96;
        mat.metalness = 0.0;
        mat.envMapIntensity = 0.16;
        if (this.thumbprintNormal) {
          mat.normalMap = this.thumbprintNormal;
          mat.normalScale.set(0.35, 0.35);
        }
      } else if (name.includes('mortar')) {
        mat.color.setHex(0x26232a);
        mat.roughness = 0.96;
        mat.metalness = 0.0;
        mat.envMapIntensity = 0.22;
        if (this.thumbprintNormal) {
          mat.normalMap = this.thumbprintNormal;
          mat.normalScale.set(0.24, 0.24);
        }
      } else if (name.includes('chest_velvet')) {
        mat.color.setHex(0x5a1826);
        mat.roughness = 0.94;
        mat.metalness = 0.0;
        mat.envMapIntensity = 0.16;
        if (this.thumbprintNormal) {
          mat.normalMap = this.thumbprintNormal;
          mat.normalScale.set(0.28, 0.28);
        }
      } else if (name.includes('chest_gold_pile')) {
        mat.color.setHex(0xeba834);
        mat.roughness = 0.28;
        mat.metalness = 0.80;
        mat.envMapIntensity = 1.12;
      } else if (name.includes('porcelain_glaze')) {
        mat.color.setHex(0xeee7d8);
        mat.roughness = 0.34;
        mat.metalness = 0.06;
        mat.envMapIntensity = 0.92;
        if (this.thumbprintNormal) {
          mat.normalMap = this.thumbprintNormal;
          mat.normalScale.set(0.14, 0.14);
        }
      } else if (name.includes('porcelain_cobalt')) {
        mat.color.setHex(0x2d4da6);
        mat.roughness = 0.36;
        mat.metalness = 0.08;
        mat.envMapIntensity = 0.88;
        if (this.thumbprintNormal) {
          mat.normalMap = this.thumbprintNormal;
          mat.normalScale.set(0.14, 0.14);
        }
      } else if (name.includes('eye_bead_amber')) {
        mat.color.setHex(0xffc933);
        mat.emissive.setHex(0xffa818);
        mat.emissiveIntensity = 1.85;
        mat.roughness = 0.14;
      } else if (name.includes('brazier_iron')) {
        mat.color.setHex(0x28282d);
        mat.roughness = 0.58;
        mat.metalness = 0.38;
        mat.envMapIntensity = 0.48;
        if (this.thumbprintNormal) {
          mat.normalMap = this.thumbprintNormal;
          mat.normalScale.set(0.20, 0.20);
        }
      } else if (name.includes('trap_spike')) {
        mat.color.setHex(0x767c86);
        mat.roughness = 0.44;
        mat.metalness = 0.58;
        mat.envMapIntensity = 0.65;
        if (this.thumbprintNormal) {
          mat.normalMap = this.thumbprintNormal;
          mat.normalScale.set(0.14, 0.14);
        }
      } else if (name.includes('trap_iron')) {
        mat.color.setHex(0x3a3a42);
        mat.roughness = 0.62;
        mat.metalness = 0.36;
        mat.envMapIntensity = 0.45;
        if (this.thumbprintNormal) {
          mat.normalMap = this.thumbprintNormal;
          mat.normalScale.set(0.22, 0.22);
        }
      } else if (name.includes('iron_dark')) {
        mat.color.setHex(0x1b1b20);
        mat.roughness = 0.56;
        mat.metalness = 0.36;
        mat.envMapIntensity = 0.45;
      } else if (name.includes('iron')) {
        mat.color.setHex(0x28282d);
        mat.roughness = 0.68;
        mat.metalness = 0.22;
        mat.envMapIntensity = 0.36;
      } else if (name.includes('gem_emerald')) {
        mat.color.setHex(0x2be072);
        mat.emissive.setHex(0x1cb85c);
        mat.emissiveIntensity = 0.85;
        mat.roughness = 0.14;
        mat.metalness = 0.08;
        mat.envMapIntensity = 1.25;
      } else if (name.includes('fuse_tip')) {
        mat.color.setHex(0xffda44);
        mat.emissive.setHex(0xffcc22);
        mat.emissiveIntensity = 2.6;
        mat.roughness = 0.25;
      } else if (name.includes('brass')) {
        mat.color.setHex(0xd6a43e);
        mat.roughness = 0.32;
        mat.metalness = 0.72;
        mat.envMapIntensity = 1.05;
      } else if (name.includes('lens')) {
        mat.color.setHex(0x184e5e);
        mat.roughness = 0.10;
        mat.metalness = 0.15;
        mat.emissive.setHex(0x124452);
        mat.emissiveIntensity = 0.22;
        mat.envMapIntensity = 1.2;
      } else if (name.includes('skin') || name.includes('beard')) {
        if (this.thumbprintNormal) {
          mat.normalMap = this.thumbprintNormal;
          mat.normalScale.set(0.08, 0.08);
        }
        mat.roughness = Math.max(0.76, mat.roughness);
        mat.envMapIntensity = 0.32;
      } else if (!isEye(name) && !isGlowing(name) && !name.includes('table_') && this.thumbprintNormal && mat.isMeshStandardMaterial) {
        mat.normalMap = this.thumbprintNormal;
        mat.normalScale.set(0.24, 0.24);
        if (mat.metalness < 0.25) {
          mat.roughness = Math.max(0.76, mat.roughness);
        }
      }

      // Warm sculpted alchemical glow without blowing out into solid white!
      if (name.includes('crack_glow')) {
        mat.emissive.setHex(0xff6c16);
        mat.emissiveIntensity = 2.1;
      } else if (name.includes('crack_violet')) {
        mat.emissive.setHex(0xb442f0);
        mat.emissiveIntensity = 1.9;
      } else if (name.includes('flame_core')) {
        mat.emissive.setHex(0xffbc38);
        mat.emissiveIntensity = 1.55;
      } else if (name.includes('flame_outer')) {
        mat.emissive.setHex(0xf24e10);
        mat.emissiveIntensity = 1.35;
      } else if (name.includes('portal_teal')) {
        mat.emissive.setHex(0x28d8c4);
        mat.emissiveIntensity = 1.85;
      } else if (name.includes('table_amber') || name.includes('table_emerald') || name.includes('table_violet')) {
        const glassColor = name.includes('table_amber') ? 0xf27b14 : (name.includes('table_emerald') ? 0x22b84e : 0x9c2ce0);
        const glassMat = new THREE.MeshStandardMaterial({
          color: glassColor,
          emissive: glassColor,
          emissiveIntensity: 0.28,
          roughness: 0.12,
          metalness: 0.10,
          envMapIntensity: 1.5,
        });
        glassMat.name = name;
        matCache.set(key, glassMat);
        obj.material = glassMat;
        return;
      } else if (name.includes('vial_amber')) {
        mat.emissive.setHex(0xd96e14);
        mat.emissiveIntensity = 0.58;
      } else if (name.includes('vial_green')) {
        mat.emissive.setHex(0x28b848);
        mat.emissiveIntensity = 0.55;
      } else if (name.includes('vial_violet')) {
        mat.emissive.setHex(0x9a30cf);
        mat.emissiveIntensity = 0.60;
      } else if (name.includes('potion_amber')) {
        mat.emissive.setHex(0xff8418);
        mat.emissiveIntensity = 1.45;
      } else if (name.includes('potion_emerald')) {
        mat.emissive.setHex(0x36dc56);
        mat.emissiveIntensity = 1.40;
      } else if (name.includes('potion_gas_swirl')) {
        const gasSwirlMat = new THREE.MeshStandardMaterial({
          color: 0x2dd8a0,
          emissive: 0x22c896,
          emissiveIntensity: 1.55,
          roughness: 0.12,
          metalness: 0.08,
          envMapIntensity: 1.35,
        });
        gasSwirlMat.name = name;
        matCache.set(key, gasSwirlMat);
        obj.material = gasSwirlMat;
        return;
      } else if (name.includes('potion_gas')) {
        const gasMat = new THREE.MeshStandardMaterial({
          color: 0x8be836,
          emissive: 0x76d622,
          emissiveIntensity: 1.28,
          roughness: 0.14,
          metalness: 0.08,
          envMapIntensity: 1.3,
        });
        gasMat.name = name;
        matCache.set(key, gasMat);
        obj.material = gasMat;
        return;
      } else if (name.includes('reagent_aether')) {
        const aetherMat = new THREE.MeshStandardMaterial({
          color: 0xd636c8,
          emissive: 0xbf24b8,
          emissiveIntensity: 0.95,
          roughness: 0.14,
          metalness: 0.10,
          envMapIntensity: 1.4,
        });
        aetherMat.name = name;
        matCache.set(key, aetherMat);
        obj.material = aetherMat;
        return;
      } else if (name.includes('reagent_crystal')) {
        const crystalMat = new THREE.MeshStandardMaterial({
          color: 0x68e4ff,
          emissive: 0x32c8ff,
          emissiveIntensity: 1.45,
          roughness: 0.10,
          metalness: 0.12,
          envMapIntensity: 1.45,
        });
        crystalMat.name = name;
        matCache.set(key, crystalMat);
        obj.material = crystalMat;
        return;
      } else if (name.includes('trap_pentagram')) {
        mat.color.setHex(0xd636a8);
        mat.emissive.setHex(0xff288a);
        mat.emissiveIntensity = 1.85;
        mat.roughness = 0.25;
        mat.metalness = 0.08;
      } else if (name.includes('potion_heal')) {
        const healMat = new THREE.MeshStandardMaterial({
          color: 0xff3a6e,
          emissive: 0xff2860,
          emissiveIntensity: 1.45,
          roughness: 0.14,
          metalness: 0.08,
          envMapIntensity: 1.35,
        });
        healMat.name = name;
        matCache.set(key, healMat);
        obj.material = healMat;
        return;
      } else if (name.includes('trap_goo_bubble')) {
        const bubbleMat = new THREE.MeshStandardMaterial({
          color: 0x9b4ef5,
          emissive: 0xb45eff,
          emissiveIntensity: 0.96,
          roughness: 0.12,
          metalness: 0.08,
          envMapIntensity: 1.35,
        });
        bubbleMat.name = name;
        matCache.set(key, bubbleMat);
        obj.material = bubbleMat;
        return;
      } else if (name.includes('trap_goo')) {
        const gooMat = new THREE.MeshStandardMaterial({
          color: 0x3a9e48,
          emissive: 0x6f2ec4,
          emissiveIntensity: 0.58,
          roughness: 0.15,
          metalness: 0.08,
          envMapIntensity: 1.25,
        });
        gooMat.name = name;
        matCache.set(key, gooMat);
        obj.material = gooMat;
        return;
      } else if (name.includes('potion_violet')) {
        mat.emissive.setHex(0xc23af0);
        mat.emissiveIntensity = 1.50;
      }

      // Grounded matte clay — kill shiny plastic specular on rags, mortar, & leather!
      if (mat.isMeshStandardMaterial && !isEye(name) && !isGlowing(name) && !name.includes('table_') && !name.includes('brass') && mat.metalness < 0.3) {
        mat.envMapIntensity = name.includes('leather') || name.includes('mortar') ? 0.22 : 0.34;
      }

      mat.needsUpdate = true;
      matCache.set(key, mat);
      obj.material = mat;
    });
  }

  clone(slug) {
    const src = this.models.get(slug);
    if (!src) throw new Error(`Unknown model slug: ${slug}`);
    return src.clone(true);
  }

  getAnimations(slug) {
    return this.animations.get(slug) || [];
  }
}
