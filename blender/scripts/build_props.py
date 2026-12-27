"""
Builds all Claymation props, potions, urns, treasure chests, loot, powder kegs, torches, and debris GLBs:
  - potion_ember.glb, potion_cluster.glb, potion_breach.glb
  - urn_tall.glb, urn_round.glb, urn_sealed.glb, urn_shard_a.glb, urn_shard_b.glb
  - chest_wood.glb, chest_gilded.glb (with separate 'Lid' node!), chest_plank.glb
  - coin_clay.glb, gem_clay.glb, powder_keg.glb, torch_sconce.glb (with 'Flame' node)
  - alchemy_table.glb, clay_puff.glb
"""
import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from common_clay import (
    clear_scene, add_prim, make_empty, make_clay_material,
    sculpt_clay, join_objects, ground_root, export_asset,
)


def make_mats():
    return {
        "terracotta": make_clay_material("mat_terracotta", (0.64, 0.28, 0.16), roughness=0.80),
        "terracotta_dark": make_clay_material("mat_terracotta_dark", (0.45, 0.18, 0.10), roughness=0.84),
        "ochre": make_clay_material("mat_ochre", (0.56, 0.36, 0.20), roughness=0.90),
        "glazed_teal": make_clay_material("mat_glazed_teal", (0.22, 0.34, 0.34), roughness=0.74, coat=0.08),
        "wood": make_clay_material("mat_wood_chest", (0.28, 0.16, 0.09), roughness=0.78),
        "wood_light": make_clay_material("mat_wood_light", (0.42, 0.26, 0.14), roughness=0.78),
        "iron": make_clay_material("mat_iron", (0.12, 0.12, 0.14), roughness=0.68, metallic=0.22),
        "gold": make_clay_material("mat_gold", (0.86, 0.64, 0.16), roughness=0.34, metallic=0.75),
        "brass": make_clay_material("mat_brass", (0.72, 0.52, 0.18), roughness=0.38, metallic=0.68),
        "cork": make_clay_material("mat_cork", (0.56, 0.40, 0.23), roughness=0.92),
        "twine": make_clay_material("mat_twine", (0.70, 0.62, 0.44), roughness=0.92),
        "amber": make_clay_material("mat_potion_amber", (0.98, 0.50, 0.08), roughness=0.22, coat=0.65, emission_color=(0.98, 0.48, 0.08), emission_strength=1.5),
        "emerald": make_clay_material("mat_potion_emerald", (0.22, 0.85, 0.34), roughness=0.22, coat=0.65, emission_color=(0.20, 0.85, 0.32), emission_strength=1.4),
        "violet": make_clay_material("mat_potion_violet", (0.74, 0.22, 0.96), roughness=0.22, coat=0.65, emission_color=(0.72, 0.22, 0.96), emission_strength=1.6),
        "table_amber": make_clay_material("mat_table_amber", (0.95, 0.52, 0.12), roughness=0.20, coat=0.75, emission_color=(0.95, 0.52, 0.12), emission_strength=0.45),
        "table_emerald": make_clay_material("mat_table_emerald", (0.24, 0.72, 0.36), roughness=0.20, coat=0.75, emission_color=(0.24, 0.72, 0.36), emission_strength=0.42),
        "table_violet": make_clay_material("mat_table_violet", (0.64, 0.26, 0.82), roughness=0.20, coat=0.75, emission_color=(0.64, 0.26, 0.82), emission_strength=0.45),
        "ruby": make_clay_material("mat_gem_ruby", (0.88, 0.14, 0.26), roughness=0.18, coat=0.7, emission_color=(0.86, 0.14, 0.26), emission_strength=0.75),
        "keg_red": make_clay_material("mat_keg_red", (0.40, 0.11, 0.08), roughness=0.86),
        "flame_core": make_clay_material("mat_flame_core", (1.0, 0.76, 0.22), roughness=0.35, emission_color=(1.0, 0.72, 0.18), emission_strength=1.55),
        "flame_outer": make_clay_material("mat_flame_outer", (0.96, 0.32, 0.06), roughness=0.45, emission_color=(0.96, 0.30, 0.05), emission_strength=1.35),
        "puff_clay": make_clay_material("mat_puff_clay", (0.96, 0.62, 0.22), roughness=0.88),
        "paper": make_clay_material("mat_scroll_paper", (0.75, 0.64, 0.45), roughness=0.92),
        "wax": make_clay_material("mat_wax_red", (0.58, 0.12, 0.12), roughness=0.68),
        "heal": make_clay_material("mat_potion_heal", (0.94, 0.18, 0.36), roughness=0.16, coat=0.88, subsurface=0.10, emission_color=(0.95, 0.20, 0.42), emission_strength=1.35),
        "chest_velvet": make_clay_material("mat_chest_velvet", (0.34, 0.05, 0.09), roughness=0.95),
        "chest_gold_pile": make_clay_material("mat_chest_gold_pile", (0.94, 0.72, 0.18), roughness=0.28, metallic=0.82, emission_color=(0.45, 0.30, 0.04), emission_strength=0.18),
        "potion_gas": make_clay_material("mat_potion_gas", (0.52, 0.88, 0.20), roughness=0.18, coat=0.85, subsurface=0.08, emission_color=(0.44, 0.86, 0.24), emission_strength=1.30),
        "potion_gas_swirl": make_clay_material("mat_potion_gas_swirl", (0.14, 0.68, 0.62), roughness=0.20, coat=0.80, emission_color=(0.16, 0.78, 0.70), emission_strength=1.10),
        "sarcophagus": make_clay_material("mat_sarcophagus", (0.44, 0.41, 0.39), roughness=0.90),
        "sarcophagus_dark": make_clay_material("mat_sarcophagus_dark", (0.28, 0.26, 0.27), roughness=0.93),
        "brazier_iron": make_clay_material("mat_brazier_iron", (0.16, 0.15, 0.18), roughness=0.60, metallic=0.42),
        "reagent_crystal": make_clay_material("mat_reagent_crystal", (0.30, 0.84, 0.96), roughness=0.14, coat=0.95, emission_color=(0.24, 0.78, 0.98), emission_strength=1.55),
        "reagent_sulfur": make_clay_material("mat_reagent_sulfur", (0.98, 0.50, 0.04), roughness=0.20, coat=0.78, emission_color=(1.0, 0.40, 0.02), emission_strength=0.52),
        "reagent_moss": make_clay_material("mat_reagent_moss", (0.05, 0.42, 0.22), roughness=0.74, subsurface=0.14, emission_color=(0.06, 0.50, 0.28), emission_strength=0.34),
        "reagent_moss_bud": make_clay_material("mat_reagent_moss_bud", (0.14, 0.78, 0.44), roughness=0.26, coat=0.68, emission_color=(0.18, 0.86, 0.48), emission_strength=0.52),
        "reagent_iron": make_clay_material("mat_reagent_iron", (0.24, 0.25, 0.29), roughness=0.46, metallic=0.72),
        "reagent_aether": make_clay_material("mat_reagent_aether", (0.58, 0.06, 0.42), roughness=0.14, coat=0.95, emission_color=(0.74, 0.08, 0.54), emission_strength=0.56),
        "pentagram_stone": make_clay_material("mat_pentagram_stone", (0.14, 0.13, 0.17), roughness=0.84),
        "stone_chip": make_clay_material("mat_wall_stone_alt", (0.36, 0.32, 0.28), roughness=0.90),
    }


def add_half_arch(name, x_len, r_outer, r_inner, loc=(0, 0, 0), segs=14, mat=None, parent=None):
    """Create a true HOLLOW upper half-cylinder arch (angle 0..PI, strictly z >= 0 local) extruded along X."""
    mesh = bpy.data.meshes.new(name + "_mesh")
    bm = bmesh.new()
    hx = x_len * 0.5
    outer_l, outer_r, inner_l, inner_r = [], [], [], []
    for i in range(segs + 1):
        ang = math.pi * (i / segs)
        cy = math.cos(ang)
        sz = max(0.0, math.sin(ang))
        outer_l.append(bm.verts.new((-hx, r_outer * cy, r_outer * sz)))
        outer_r.append(bm.verts.new((hx, r_outer * cy, r_outer * sz)))
        inner_l.append(bm.verts.new((-hx, r_inner * cy, r_inner * sz)))
        inner_r.append(bm.verts.new((hx, r_inner * cy, r_inner * sz)))
    for i in range(segs):
        # Outer curved shell
        bm.faces.new((outer_l[i], outer_r[i], outer_r[i + 1], outer_l[i + 1]))
        # Inner curved underside shell (facing inward)
        bm.faces.new((inner_l[i + 1], inner_r[i + 1], inner_r[i], inner_l[i]))
        # Left crescent endcap
        bm.faces.new((outer_l[i + 1], inner_l[i + 1], inner_l[i], outer_l[i]))
        # Right crescent endcap
        bm.faces.new((outer_r[i], inner_r[i], inner_r[i + 1], outer_r[i + 1]))
    # Bottom flat rim lips (back ang=0 and front ang=PI) closing the shell watertight!
    bm.faces.new((outer_l[0], inner_l[0], inner_r[0], outer_r[0]))
    bm.faces.new((outer_r[segs], inner_r[segs], inner_l[segs], outer_l[segs]))
    bm.normal_update()
    bmesh.ops.transform(bm, matrix=Matrix.Translation(Vector(loc)), verts=bm.verts)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if mat is not None:
        obj.data.materials.append(mat)
    if parent is not None:
        obj.parent = parent
    return obj


def build_potion_ember():
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    parts = [
        sculpt_clay(add_prim("Bulb", 'sphere', loc=(0, 0, 0.16), scale=(0.16, 0.16, 0.165), u_seg=16, v_seg=12, mat=m["amber"], parent=root), subsurf=0, lump_amp=0.008, seed=1),
        sculpt_clay(add_prim("Collar", 'torus', loc=(0, 0, 0.29), major=0.065, minor=0.022, major_seg=14, min_s=8, mat=m["twine"], parent=root), subsurf=0, lump_amp=0.004, seed=2),
        sculpt_clay(add_prim("Neck", 'cylinder', loc=(0, 0, 0.33), r1=0.056, r2=0.066, depth=0.09, segments=12, mat=m["amber"], parent=root), subsurf=0, lump_amp=0.004, seed=3),
        sculpt_clay(add_prim("Cork", 'cylinder', loc=(0, 0, 0.39), r1=0.044, r2=0.056, depth=0.075, segments=12, mat=m["cork"], parent=root), subsurf=0, lump_amp=0.004, seed=4),
        sculpt_clay(add_prim("FuseTip", 'sphere', loc=(0.03, -0.02, 0.45), radius=0.032, u_seg=8, v_seg=6, mat=m["flame_core"], parent=root), subsurf=0, lump_amp=0.004, seed=5),
    ]
    join_objects(parts, "PotionEmberMesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0)
    export_asset("potion_ember", all_objs)


def build_potion_cluster():
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    parts = []
    for i in range(3):
        a = i * 2.0 * math.pi / 3.0
        ox, oy = math.cos(a) * 0.088, math.sin(a) * 0.088
        parts.append(sculpt_clay(add_prim(f"Sub_{i}", 'sphere', loc=(ox, oy, 0.14), scale=(0.105, 0.105, 0.13), u_seg=12, v_seg=10, mat=m["emerald"], parent=root), subsurf=0, lump_amp=0.006, seed=10 + i))
        parts.append(sculpt_clay(add_prim(f"SubCork_{i}", 'cylinder', loc=(ox, oy, 0.29), r1=0.032, r2=0.040, depth=0.06, segments=10, mat=m["cork"], parent=root), subsurf=0, lump_amp=0.003, seed=20 + i))
    parts.append(sculpt_clay(add_prim("Bind", 'torus', loc=(0, 0, 0.15), major=0.14, minor=0.024, major_seg=16, min_s=8, mat=m["twine"], parent=root), subsurf=0, lump_amp=0.005, seed=30))
    join_objects(parts, "PotionClusterMesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0)
    export_asset("potion_cluster", all_objs)


def build_potion_breach():
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    parts = [
        sculpt_clay(add_prim("Jug", 'sphere', loc=(0, 0, 0.20), scale=(0.20, 0.20, 0.20), u_seg=16, v_seg=12, mat=m["violet"], parent=root), subsurf=0, lump_amp=0.010, seed=40),
        sculpt_clay(add_prim("Cage1", 'torus', loc=(0, 0, 0.20), rot=(0, 0, 0), major=0.205, minor=0.022, major_seg=16, min_s=8, mat=m["iron"], parent=root), subsurf=0, lump_amp=0.005, seed=41),
        sculpt_clay(add_prim("Cage2", 'torus', loc=(0, 0, 0.20), rot=(math.pi * 0.5, 0, 0), major=0.205, minor=0.020, major_seg=16, min_s=8, mat=m["iron"], parent=root), subsurf=0, lump_amp=0.004, seed=42),
        sculpt_clay(add_prim("Cage3", 'torus', loc=(0, 0, 0.20), rot=(math.pi * 0.5, 0, math.pi * 0.5), major=0.205, minor=0.020, major_seg=16, min_s=8, mat=m["iron"], parent=root), subsurf=0, lump_amp=0.004, seed=43),
        sculpt_clay(add_prim("Neck", 'cylinder', loc=(0, 0, 0.38), r1=0.075, r2=0.095, depth=0.10, segments=12, mat=m["iron"], parent=root), subsurf=0, lump_amp=0.005, seed=44),
        sculpt_clay(add_prim("Plug", 'cylinder', loc=(0, 0, 0.44), r1=0.056, r2=0.068, depth=0.07, segments=10, mat=m["cork"], parent=root), subsurf=0, lump_amp=0.004, seed=45),
        sculpt_clay(add_prim("Spark", 'sphere', loc=(0.04, 0, 0.50), radius=0.040, u_seg=8, v_seg=6, mat=m["flame_core"], parent=root), subsurf=0, lump_amp=0.005, seed=46),
    ]
    join_objects(parts, "PotionBreachMesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0)
    export_asset("potion_breach", all_objs)


def build_urn_tall():
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    parts = [
        sculpt_clay(add_prim("Body", 'lathe', profile=[
            (0.14, 0.0), (0.20, 0.08), (0.29, 0.34), (0.27, 0.56),
            (0.16, 0.74), (0.14, 0.84), (0.20, 0.92), (0.16, 0.95)
        ], segments=18, cap_bottom=True, cap_top=True, mat=m["terracotta"], parent=root), subsurf=0, lump_amp=0.015, lump_freq=5.5, seed=50),
        sculpt_clay(add_prim("Stripe", 'torus', loc=(0, 0, 0.44), major=0.268, minor=0.020, major_seg=20, min_s=8, mat=m["ochre"], parent=root), subsurf=0, lump_amp=0.011, seed=51),
    ]
    for s in (-1, 1):
        parts.append(sculpt_clay(add_prim(f"Handle_{s}", 'torus', loc=(s * 0.24, 0, 0.65), rot=(math.pi * 0.5, 0.25 * s, 0), major=0.115, minor=0.032, major_seg=14, min_s=8, mat=m["terracotta_dark"], parent=root), subsurf=0, lump_amp=0.008, seed=52 + s))
    join_objects(parts, "UrnTallMesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0)
    export_asset("urn_tall", all_objs)


def build_urn_round():
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    parts = [
        sculpt_clay(add_prim("Body", 'lathe', profile=[
            (0.18, 0.0), (0.28, 0.12), (0.34, 0.32), (0.30, 0.52),
            (0.19, 0.64), (0.23, 0.70), (0.18, 0.72)
        ], segments=22, cap_bottom=True, cap_top=True, mat=m["terracotta"], parent=root), subsurf=0, lump_amp=0.011, lump_freq=5.0, seed=60),
        sculpt_clay(add_prim("Band", 'torus', loc=(0, 0, 0.34), major=0.318, minor=0.020, major_seg=22, min_s=8, mat=m["ochre"], parent=root), subsurf=0, lump_amp=0.011, seed=61),
    ]
    join_objects(parts, "UrnRoundMesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0)
    export_asset("urn_round", all_objs)


def build_urn_sealed():
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    parts = [
        sculpt_clay(add_prim("Body", 'lathe', profile=[
            (0.15, 0.0), (0.24, 0.10), (0.29, 0.32), (0.25, 0.56),
            (0.15, 0.68), (0.19, 0.76), (0.15, 0.78)
        ], segments=18, cap_bottom=True, cap_top=True, mat=m["glazed_teal"], parent=root), subsurf=0, lump_amp=0.013, lump_freq=5.5, seed=70),
        sculpt_clay(add_prim("BaseRing", 'torus', loc=(0, 0, 0.12), major=0.24, minor=0.028, major_seg=16, min_s=8, mat=m["terracotta"], parent=root), subsurf=0, lump_amp=0.006, seed=71),
        sculpt_clay(add_prim("CorkPlug", 'cylinder', loc=(0, 0, 0.81), r1=0.11, r2=0.14, depth=0.10, segments=12, mat=m["cork"], parent=root), subsurf=0, lump_amp=0.006, seed=72),
    ]
    join_objects(parts, "UrnSealedMesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0)
    export_asset("urn_sealed", all_objs)


def build_urn_shards():
    for slug, sz, seed in [("urn_shard_a", (0.28, 0.22, 0.06), 81), ("urn_shard_b", (0.22, 0.16, 0.05), 82)]:
        clear_scene()
        m = make_mats()
        root = make_empty("Root")
        s = sculpt_clay(add_prim("Shard", 'box', loc=(0, 0, 0.04), rot=(0.25, 0.15, 0.3), size=sz, mat=m["terracotta"], parent=root), bevel_width=0.012, subsurf=1, lump_amp=0.018, lump_freq=10.0, seed=seed)
        all_objs = list(bpy.context.scene.objects)
        ground_root(root, all_objs, mode='bottom', target_z=0.0)
        export_asset(slug, all_objs)


def build_chest(slug, is_gilded=False):
    clear_scene()
    m = make_mats()
    trim = m["gold"] if is_gilded else m["iron"]
    lock = m["ruby"] if is_gilded else m["brass"]
    root = make_empty("Root")

    # Hollow lower chest box: thick bottom floor + 4 perimeter walls + velvet lining + gold coin mound!
    wall_t = 0.085
    base_parts = [
        # Solid bottom base floor
        sculpt_clay(add_prim("ChestFloor", 'box', loc=(0, 0, 0.055), size=(1.02, 0.68, 0.11), mat=m["wood"], parent=root), bevel_width=0.02, subsurf=0, lump_amp=0.006, seed=90),
        # 4 thick perimeter walls framing an unmistakable hollow interior cavity!
        sculpt_clay(add_prim("WallFront", 'box', loc=(0, -0.34 + wall_t * 0.5, 0.285), size=(1.02, wall_t, 0.39), mat=m["wood"], parent=root), bevel_width=0.018, subsurf=0, lump_amp=0.007, seed=85),
        sculpt_clay(add_prim("WallBack", 'box', loc=(0, 0.34 - wall_t * 0.5, 0.285), size=(1.02, wall_t, 0.39), mat=m["wood"], parent=root), bevel_width=0.018, subsurf=0, lump_amp=0.007, seed=86),
        sculpt_clay(add_prim("WallLeft", 'box', loc=(-0.51 + wall_t * 0.5, 0, 0.285), size=(wall_t, 0.68 - wall_t * 1.4, 0.39), mat=m["wood"], parent=root), bevel_width=0.018, subsurf=0, lump_amp=0.007, seed=87),
        sculpt_clay(add_prim("WallRight", 'box', loc=(0.51 - wall_t * 0.5, 0, 0.285), size=(wall_t, 0.68 - wall_t * 1.4, 0.39), mat=m["wood"], parent=root), bevel_width=0.018, subsurf=0, lump_amp=0.007, seed=88),
        # Dark plush velvet inner floor lining (leaves deep hollow cavity once Treasure is emptied!)
        sculpt_clay(add_prim("VelvetFloor", 'box', loc=(0, 0, 0.125), size=(0.84, 0.50, 0.04), mat=m["chest_velvet"], parent=root), subsurf=0, lump_amp=0.004, seed=111),
        # Lower metal base trim frame
        sculpt_clay(add_prim("TrimBot", 'box', loc=(0, 0, 0.048), size=(1.06, 0.72, 0.092), mat=trim, parent=root), bevel_width=0.018, subsurf=0, lump_amp=0.005, seed=91),
    ]

    # Separate Treasure sibling node under Root so Three.js empties the chest when opened or blown up!
    treasure_pivot = make_empty("Treasure", (0, 0, 0), parent=root)
    treasure_parts = []
    pile_h = 0.18 if is_gilded else 0.14
    treasure_parts.append(sculpt_clay(add_prim("GoldMound", 'sphere', loc=(0, 0, 0.28 + (0.03 if is_gilded else 0.0)), scale=(0.40, 0.24, pile_h * 0.65), u_seg=14, v_seg=10, mat=m["chest_gold_pile"], parent=treasure_pivot), subsurf=0, lump_amp=0.018, lump_freq=10.5, seed=113))
    coin_offsets = [
        (-0.24, -0.10, 0.425, 0.32, 0.24), (-0.10, 0.08, 0.450, -0.25, 0.40), (0.05, -0.06, 0.460, 0.20, -0.35),
        (0.18, 0.07, 0.445, -0.38, -0.20), (0.28, -0.09, 0.420, 0.45, 0.18), (-0.02, 0.0, 0.472, 0.12, 0.22),
        (-0.18, 0.12, 0.425, 0.50, -0.30), (0.12, -0.14, 0.428, -0.40, 0.30), (0.0, 0.13, 0.435, 0.30, 0.10),
        (-0.30, 0.02, 0.410, -0.20, 0.52), (0.31, 0.04, 0.415, 0.25, -0.48), (-0.09, -0.12, 0.442, 0.18, -0.22),
    ]
    for ci, (cx, cy, cz, rx, ry) in enumerate(coin_offsets):
        treasure_parts.append(sculpt_clay(add_prim(f"PileCoin_{ci}", 'cylinder', loc=(cx, cy, cz if is_gilded else cz - 0.03), rot=(rx, ry, ci * 0.4), r1=0.060, r2=0.060, depth=0.022, segments=10, mat=m["gold"], parent=treasure_pivot), bevel_width=0.005, bevel_segments=1, subsurf=0, lump_amp=0.001, seed=114 + ci))
    if is_gilded:
        treasure_parts.append(sculpt_clay(add_prim("PileGemA", 'icosphere', loc=(-0.14, -0.02, 0.475), sub=1, radius=0.052, mat=m["ruby"], parent=treasure_pivot), subsurf=0, lump_amp=0.003, seed=128))
        treasure_parts.append(sculpt_clay(add_prim("PileGemB", 'icosphere', loc=(0.15, 0.02, 0.468), sub=1, radius=0.046, mat=m["reagent_crystal"], parent=treasure_pivot), subsurf=0, lump_amp=0.003, seed=129))
    join_objects(treasure_parts, "TreasureMesh")

    # Horizontal sculpted plank groove slats along front & back
    for pz in (0.16, 0.31):
        for py in (-0.348, 0.348):
            base_parts.append(sculpt_clay(add_prim(f"PlankSeam_{pz}_{py}", 'box', loc=(0, py, pz), size=(0.98, 0.026, 0.030), mat=m["wood_light"], parent=root), bevel_width=0.005, bevel_segments=1, subsurf=0, lump_amp=0.003, seed=99 + int(pz * 10)))
    # Forged corner brackets + raised rivets
    for cx in (-0.50, 0.50):
        for cy in (-0.33, 0.33):
            base_parts.append(sculpt_clay(add_prim(f"CornerBrk_{cx}_{cy}", 'box', loc=(cx, cy, 0.26), size=(0.09, 0.09, 0.44), mat=trim, parent=root), bevel_width=0.014, subsurf=0, lump_amp=0.004, seed=101))
            for rz in (0.14, 0.28, 0.41):
                base_parts.append(sculpt_clay(add_prim(f"CRivet_{cx}_{cy}_{rz}", 'sphere', loc=(cx * 1.07, cy * 1.07, rz), radius=0.023, u_seg=7, v_seg=5, mat=trim, parent=root), subsurf=0, lump_amp=0.001, seed=102))
    # Side carry handle rings
    for sx in (-0.53, 0.53):
        base_parts.append(sculpt_clay(add_prim(f"HandlePlate_{sx}", 'box', loc=(sx, 0, 0.30), size=(0.04, 0.16, 0.10), mat=trim, parent=root), bevel_width=0.008, subsurf=0, lump_amp=0.002, seed=103))
        base_parts.append(sculpt_clay(add_prim(f"HandleRing_{sx}", 'torus', loc=(sx + (0.04 if sx > 0 else -0.04), 0, 0.24), rot=(0, math.pi * 0.5, 0), major=0.075, minor=0.018, major_seg=12, min_seg=6, mat=trim, parent=root), subsurf=0, lump_amp=0.003, seed=104))
    # External vertical iron/gold straps (front & back ONLY so they never bridge across the open cavity!)
    for sx in (-0.34, 0.34):
        for sy in (-0.345, 0.345):
            base_parts.append(sculpt_clay(add_prim(f"Strap_{sx}_{sy}", 'box', loc=(sx, sy, 0.255), size=(0.11, 0.042, 0.45), mat=trim, parent=root), bevel_width=0.012, subsurf=0, lump_amp=0.004, seed=92 + int(sx * 10)))
        for rz in (0.14, 0.28, 0.41):
            base_parts.append(sculpt_clay(add_prim(f"SRivet_{sx}_{rz}", 'sphere', loc=(sx, -0.372, rz), radius=0.022, u_seg=7, v_seg=5, mat=m["brass"] if is_gilded else m["iron"], parent=root), subsurf=0, lump_amp=0.001, seed=105))
        # Back hinge barrels along (x = ±0.34, y = +0.34, z = 0.48)
        base_parts.append(sculpt_clay(add_prim(f"Hinge_{sx}", 'cylinder', loc=(sx, 0.355, 0.48), rot=(0, math.pi * 0.5, 0), r1=0.036, r2=0.036, depth=0.125, segments=10, mat=trim, parent=root), subsurf=0, lump_amp=0.002, seed=130))
    # Fixed front lockplate backing mounted on front wall
    base_parts.append(sculpt_clay(add_prim("LockPlate", 'box', loc=(0, -0.365, 0.38), size=(0.24, 0.055, 0.22), mat=trim, parent=root), bevel_width=0.015, subsurf=0, lump_amp=0.004, seed=94))
    join_objects(base_parts, "ChestBaseMesh")

    # Separate Padlock sibling node under Root so Three.js can pop/hide it on open!
    padlock_pivot = make_empty("Padlock", (0, -0.415, 0.36), parent=root)
    pad_parts = [
        sculpt_clay(add_prim("PadShackle", 'torus', loc=(0, 0.0, 0.078), rot=(math.pi * 0.5, 0, 0), major=0.062, minor=0.020, major_seg=14, min_seg=7, mat=m["brass"] if not is_gilded else m["gold"], parent=padlock_pivot), subsurf=0, lump_amp=0.002, seed=106),
        sculpt_clay(add_prim("PadBody", 'box', loc=(0, -0.006, 0.0), size=(0.135, 0.068, 0.135), mat=m["brass"] if not is_gilded else m["gold"], parent=padlock_pivot), bevel_width=0.018, subsurf=0, lump_amp=0.003, seed=109),
        sculpt_clay(add_prim("LockJewel", 'sphere', loc=(0, -0.042, 0.0), radius=0.044, u_seg=10, v_seg=8, mat=lock, parent=padlock_pivot), subsurf=0, lump_amp=0.003, seed=95),
    ]
    join_objects(pad_parts, "PadlockMesh")

    # Separate TRUE HOLLOW HALF-ARCH Lid node pivoted at back hinge (0, +0.34, 0.48), strictly z >= 0 local!
    # Rotating Lid around +X by NEGATIVE radians (e.g. -1.92 rad = -110 deg) swings front cleanly UP & BACKWARD!
    lid_pivot = make_empty("Lid", (0, 0.34, 0.48), parent=root)
    lid_parts = [
        sculpt_clay(add_half_arch("LidShell", 1.04, 0.345, 0.270, loc=(0, -0.34, 0.0), segs=14, mat=m["wood"], parent=lid_pivot), subsurf=0, lump_amp=0.008, lump_freq=5.5, seed=96),
        # Soft velvet ceiling lining nestled snugly inside the hollow underside
        sculpt_clay(add_half_arch("LidVelvet", 0.88, 0.268, 0.244, loc=(0, -0.34, 0.0), segs=12, mat=m["chest_velvet"], parent=lid_pivot), subsurf=0, lump_amp=0.004, seed=132),
        # Front lip latch hasp sitting cleanly at z >= 0.0 above hinge line
        sculpt_clay(add_prim("LidHasp", 'box', loc=(0, -0.695, 0.055), size=(0.105, 0.042, 0.11), mat=trim, parent=lid_pivot), bevel_width=0.008, subsurf=0, lump_amp=0.002, seed=107),
    ]
    # Curved half-arch metal straps + raised rivets strictly along upper arch (z >= 0)
    for sx in (-0.34, 0.34):
        lid_parts.append(sculpt_clay(add_half_arch(f"LidBand_{sx}", 0.115, 0.370, 0.335, loc=(sx, -0.34, 0.0), segs=14, mat=trim, parent=lid_pivot), subsurf=0, lump_amp=0.004, seed=97 + int(sx * 10)))
        for ang in (0.35, 0.95, 1.57, 2.19, 2.79):
            ry = -0.34 + math.cos(ang) * 0.374
            rz = math.sin(ang) * 0.374
            lid_parts.append(sculpt_clay(add_prim(f"LidRiv_{sx}_{ang:.2f}", 'sphere', loc=(sx, ry, rz), radius=0.022, u_seg=7, v_seg=5, mat=m["brass"] if is_gilded else m["iron"], parent=lid_pivot), subsurf=0, lump_amp=0.001, seed=108))
    join_objects(lid_parts, "ChestLidMesh")

    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0)
    export_asset(slug, all_objs)


def build_chest_plank():
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    sculpt_clay(add_prim("Plank", 'box', loc=(0, 0, 0.04), size=(0.56, 0.18, 0.065), mat=m["wood"], parent=root), bevel_width=0.015, subsurf=1, lump_amp=0.010, lump_freq=9.0, seed=111)
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0)
    export_asset("chest_plank", all_objs)


def build_loot():
    # coin_clay
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    cp = [
        sculpt_clay(add_prim("Disc", 'cylinder', loc=(0, 0, 0.035), r1=0.13, r2=0.13, depth=0.06, segments=16, mat=m["gold"], parent=root), bevel_width=0.012, subsurf=0, lump_amp=0.005, seed=120),
        sculpt_clay(add_prim("Rim", 'torus', loc=(0, 0, 0.035), major=0.115, minor=0.018, major_seg=16, min_s=6, mat=m["gold"], parent=root), subsurf=0, lump_amp=0.003, seed=121),
    ]
    join_objects(cp, "CoinMesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0)
    export_asset("coin_clay", all_objs)

    # gem_clay
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    gp = [
        sculpt_clay(add_prim("GemTop", 'cylinder', loc=(0, 0, 0.22), r1=0.12, r2=0.02, depth=0.18, segments=6, mat=m["ruby"], parent=root), subsurf=0, lump_amp=0.005, seed=125),
        sculpt_clay(add_prim("GemBot", 'cylinder', loc=(0, 0, 0.08), r1=0.02, r2=0.12, depth=0.14, segments=6, mat=m["ruby"], parent=root), subsurf=0, lump_amp=0.005, seed=126),
    ]
    join_objects(gp, "GemMesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0)
    export_asset("gem_clay", all_objs)


def build_powder_keg():
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    parts = [
        sculpt_clay(add_prim("Barrel", 'lathe', profile=[
            (0.28, 0.0), (0.35, 0.18), (0.37, 0.40), (0.35, 0.62), (0.28, 0.80)
        ], segments=16, cap_bottom=True, cap_top=True, mat=m["keg_red"], parent=root), subsurf=0, lump_amp=0.014, lump_freq=6.0, seed=130),
        sculpt_clay(add_prim("HoopBot", 'torus', loc=(0, 0, 0.14), major=0.34, minor=0.030, major_seg=16, min_s=8, mat=m["iron"], parent=root), subsurf=0, lump_amp=0.006, seed=131),
        sculpt_clay(add_prim("HoopMid", 'torus', loc=(0, 0, 0.40), major=0.372, minor=0.032, major_seg=16, min_s=8, mat=m["iron"], parent=root), subsurf=0, lump_amp=0.006, seed=132),
        sculpt_clay(add_prim("HoopTop", 'torus', loc=(0, 0, 0.66), major=0.34, minor=0.030, major_seg=16, min_s=8, mat=m["iron"], parent=root), subsurf=0, lump_amp=0.006, seed=133),
        sculpt_clay(add_prim("Cap", 'cylinder', loc=(0, 0, 0.80), r1=0.25, r2=0.25, depth=0.04, segments=14, mat=m["wood"], parent=root), subsurf=0, lump_amp=0.005, seed=134),
        sculpt_clay(add_prim("Spark", 'sphere', loc=(0.04, -0.02, 0.87), radius=0.060, u_seg=8, v_seg=6, mat=m["flame_core"], parent=root), subsurf=0, lump_amp=0.008, seed=135),
    ]
    join_objects(parts, "PowderKegMesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0)
    export_asset("powder_keg", all_objs)


def build_torch_sconce():
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    bracket = [
        sculpt_clay(add_prim("Plate", 'box', loc=(0, 0.08, 0.22), size=(0.20, 0.06, 0.34), mat=m["iron"], parent=root), bevel_width=0.015, subsurf=0, lump_amp=0.006, seed=140),
        sculpt_clay(add_prim("Arm", 'box', loc=(0, -0.06, 0.22), rot=(0.35, 0, 0), size=(0.07, 0.28, 0.06), mat=m["iron"], parent=root), bevel_width=0.012, subsurf=0, lump_amp=0.005, seed=141),
        sculpt_clay(add_prim("Handle", 'cylinder', loc=(0, -0.18, 0.36), rot=(-0.22, 0, 0), r1=0.048, r2=0.072, depth=0.40, segments=10, mat=m["wood"], parent=root), subsurf=0, lump_amp=0.008, seed=142),
        sculpt_clay(add_prim("Cup", 'cylinder', loc=(0, -0.22, 0.54), rot=(-0.22, 0, 0), r1=0.075, r2=0.11, depth=0.10, segments=10, mat=m["iron"], parent=root), subsurf=0, lump_amp=0.006, seed=143),
    ]
    join_objects(bracket, "SconceMesh")

    flame_pivot = make_empty("Flame", (0, -0.24, 0.58), parent=root)
    fp = [
        sculpt_clay(add_prim("Outer", 'lathe', loc=(0.01, -0.01, 0), rot=(0.08, -0.06, 0.14), profile=[
            (0.08, 0.0), (0.125, 0.09), (0.095, 0.21), (0.045, 0.31), (0.010, 0.37)
        ], segments=12, cap_bottom=True, cap_top=True, mat=m["flame_outer"], parent=flame_pivot), subsurf=0, lump_amp=0.016, lump_freq=9.5, seed=144),
        sculpt_clay(add_prim("Inner", 'sphere', loc=(0.01, -0.01, 0.12), rot=(0.06, 0, 0.10), scale=(0.056, 0.056, 0.095), u_seg=10, v_seg=8, mat=m["flame_core"], parent=flame_pivot), subsurf=0, lump_amp=0.008, seed=145),
    ]
    join_objects(fp, "FlameMesh")

    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=False)
    export_asset("torch_sconce", all_objs)


def build_alchemy_table():
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    parts = [
        sculpt_clay(add_prim("Top", 'box', loc=(0, 0, 0.68), size=(1.44, 0.72, 0.10), mat=m["wood_light"], parent=root), bevel_width=0.02, subsurf=0, lump_amp=0.012, seed=150),
    ]
    for sx in (-0.56, 0.56):
        for sy in (-0.24, 0.24):
            parts.append(sculpt_clay(add_prim(f"Leg_{sx}_{sy}", 'box', loc=(sx, sy, 0.32), size=(0.12, 0.12, 0.64), mat=m["wood"], parent=root), bevel_width=0.015, subsurf=0, lump_amp=0.008, seed=151))
    # Forged iron corner brackets + lower wooden cross-stretchers for handcrafted workbench silhouette
    for sx in (-0.56, 0.56):
        parts.append(sculpt_clay(add_prim(f"CrossSide_{sx}", 'box', loc=(sx, 0, 0.18), size=(0.07, 0.48, 0.07), mat=m["wood"], parent=root), bevel_width=0.01, subsurf=0, lump_amp=0.004, seed=152))
    parts.append(sculpt_clay(add_prim("CrossMain", 'box', loc=(0, 0, 0.18), size=(1.12, 0.08, 0.08), mat=m["wood"], parent=root), bevel_width=0.01, subsurf=0, lump_amp=0.004, seed=153))
    for cx in (-0.68, 0.68):
        for cy in (-0.33, 0.33):
            parts.append(sculpt_clay(add_prim(f"TblBrk_{cx}_{cy}", 'box', loc=(cx, cy, 0.68), size=(0.09, 0.09, 0.115), mat=m["iron"], parent=root), bevel_width=0.01, subsurf=0, lump_amp=0.003, seed=154))
    # Tiny sculpted stone mortar & pestle resting on tabletop corner
    parts.append(sculpt_clay(add_prim("MortarBowl", 'lathe', loc=(0.46, -0.16, 0.73), profile=[(0.06, 0.0), (0.095, 0.04), (0.10, 0.095), (0.075, 0.10)], segments=10, cap_bottom=True, cap_top=True, mat=m["iron"], parent=root), subsurf=0, lump_amp=0.003, seed=168))
    parts.append(sculpt_clay(add_prim("Pestle", 'cylinder', loc=(0.49, -0.14, 0.83), rot=(0.25, -0.45, 0.1), r1=0.016, r2=0.022, depth=0.14, segments=8, mat=m["cork"], parent=root), subsurf=0, lump_amp=0.002, seed=169))
    # 3 real sculpted miniature corked alchemy flasks (bulb + neck + lip + cork stopper!)
    for idx, (fx, fy, bulb_r, mat_f) in enumerate([
        (-0.40, -0.06, 0.092, m["table_amber"]),
        (-0.14, 0.08, 0.082, m["table_emerald"]),
        (0.18, -0.04, 0.102, m["table_violet"]),
    ]):
        parts.append(sculpt_clay(add_prim(f"FBulb_{idx}", 'lathe', loc=(fx, fy, 0.73), profile=[
            (bulb_r * 0.62, 0.0), (bulb_r, 0.06), (bulb_r * 0.94, 0.13), (bulb_r * 0.42, 0.19),
            (bulb_r * 0.36, 0.24), (bulb_r * 0.50, 0.26), (bulb_r * 0.36, 0.27)
        ], segments=12, cap_bottom=True, cap_top=True, mat=mat_f, parent=root), subsurf=0, lump_amp=0.003, seed=155 + idx))
        parts.append(sculpt_clay(add_prim(f"FCork_{idx}", 'cylinder', loc=(fx, fy, 1.015), r1=bulb_r * 0.28, r2=bulb_r * 0.36, depth=0.055, segments=10, mat=m["cork"], parent=root), subsurf=0, lump_amp=0.002, seed=160 + idx))
    # Aged parchment scroll with dark wooden end spirals & red wax ribbon band
    parts.append(sculpt_clay(add_prim("Scroll", 'cylinder', loc=(0.45, 0.04, 0.77), rot=(0, math.pi * 0.5, 0.25), r1=0.044, r2=0.044, depth=0.34, segments=12, mat=m["paper"], parent=root), subsurf=0, lump_amp=0.004, seed=158))
    parts.append(sculpt_clay(add_prim("ScrollBand", 'torus', loc=(0.45, 0.04, 0.77), rot=(0, math.pi * 0.5, 0.25), major=0.046, minor=0.011, major_seg=12, min_s=6, mat=m["wax"], parent=root), subsurf=0, lump_amp=0.002, seed=159))
    for s in (-1, 1):
        parts.append(sculpt_clay(add_prim(f"ScrollEnd_{s}", 'cylinder', loc=(0.45 + s * 0.17 * math.cos(0.25), 0.04 + s * 0.17 * math.sin(0.25), 0.77), rot=(0, math.pi * 0.5, 0.25), r1=0.032, r2=0.032, depth=0.018, segments=10, mat=m["wood"], parent=root), subsurf=0, lump_amp=0.001, seed=164 + s))
    join_objects(parts, "AlchemyTableMesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0)
    export_asset("alchemy_table", all_objs)


def build_clay_puff():
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    lobes = [
        ((0, 0, 0.36), 0.30, 161),
        ((0.22, 0.08, 0.30), 0.21, 162),
        ((-0.20, 0.12, 0.32), 0.22, 163),
        ((0.05, -0.22, 0.34), 0.21, 164),
        ((-0.08, 0.14, 0.54), 0.20, 165),
        ((0.18, -0.10, 0.48), 0.18, 166),
    ]
    parts = [
        sculpt_clay(add_prim(f"Lobe_{i}", 'icosphere', loc=loc, sub=2, radius=r, mat=m["puff_clay"], parent=root), subsurf=0, lump_amp=0.028, lump_freq=6.5, seed=s)
        for i, (loc, r, s) in enumerate(lobes)
    ]
    join_objects(parts, "ClayPuffMesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0)
    export_asset("clay_puff", all_objs)


def build_potion_heal():
    """Heart-fluted rose-ruby healing elixir bottle (~0.38 x 0.36 x 0.48m)."""
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    parts = [
        # Sculpted heart-shaped double-lobe glass body with fluted waist & rounded bottom cushion
        sculpt_clay(add_prim("BaseCup", 'lathe', loc=(0, 0, 0.0), profile=[
            (0.085, 0.0), (0.128, 0.032), (0.118, 0.070), (0.148, 0.140), (0.125, 0.215)
        ], segments=16, cap_bottom=True, cap_top=True, mat=m["heal"], parent=root), subsurf=0, lump_amp=0.005, lump_freq=6.0, seed=170),
        sculpt_clay(add_prim("HeartLobeL", 'sphere', loc=(-0.068, 0.0, 0.214), scale=(0.102, 0.106, 0.108), u_seg=14, v_seg=10, mat=m["heal"], parent=root), subsurf=0, lump_amp=0.004, lump_freq=6.5, seed=171),
        sculpt_clay(add_prim("HeartLobeR", 'sphere', loc=(0.068, 0.0, 0.214), scale=(0.102, 0.106, 0.108), u_seg=14, v_seg=10, mat=m["heal"], parent=root), subsurf=0, lump_amp=0.004, lump_freq=6.5, seed=172),
        sculpt_clay(add_prim("HeartCenter", 'sphere', loc=(0.0, 0.0, 0.155), scale=(0.130, 0.118, 0.118), u_seg=14, v_seg=10, mat=m["heal"], parent=root), subsurf=0, lump_amp=0.004, lump_freq=6.0, seed=173),
        # Fluted vertical glass ribs around front/back for tactile clay craftsmanship
        sculpt_clay(add_prim("FluteF", 'cylinder', loc=(0.0, -0.112, 0.155), rot=(0.08, 0, 0), r1=0.020, r2=0.026, depth=0.14, segments=8, mat=m["heal"], parent=root), subsurf=0, lump_amp=0.002, seed=174),
        sculpt_clay(add_prim("FluteB", 'cylinder', loc=(0.0, 0.112, 0.155), rot=(-0.08, 0, 0), r1=0.020, r2=0.026, depth=0.14, segments=8, mat=m["heal"], parent=root), subsurf=0, lump_amp=0.002, seed=175),
        # Subtle gold pedestal foot ring
        sculpt_clay(add_prim("GoldBase", 'torus', loc=(0, 0, 0.030), major=0.118, minor=0.017, major_seg=16, min_seg=7, mat=m["gold"], parent=root), subsurf=0, lump_amp=0.003, seed=176),
        # Tapered bottle neck + chunky gold collar ring + flared glass lip
        sculpt_clay(add_prim("Neck", 'cylinder', loc=(0, 0, 0.305), r1=0.056, r2=0.048, depth=0.115, segments=14, mat=m["heal"], parent=root), subsurf=0, lump_amp=0.003, seed=177),
        sculpt_clay(add_prim("GoldNeckRing", 'torus', loc=(0, 0, 0.320), major=0.058, minor=0.018, major_seg=16, min_seg=7, mat=m["gold"], parent=root), subsurf=0, lump_amp=0.002, seed=178),
        sculpt_clay(add_prim("GoldLip", 'torus', loc=(0, 0, 0.362), major=0.056, minor=0.014, major_seg=16, min_seg=6, mat=m["gold"], parent=root), subsurf=0, lump_amp=0.002, seed=179),
        # Sculpted tapered cork stopper
        sculpt_clay(add_prim("Cork", 'cylinder', loc=(0, 0, 0.415), r1=0.038, r2=0.050, depth=0.088, segments=12, mat=m["cork"], parent=root), subsurf=0, lump_amp=0.004, seed=180),
        # Chunky red wax seal medallion sitting cleanly proud of the front rose belly + raised crimson heart emblem!
        sculpt_clay(add_prim("SealCord", 'torus', loc=(0, 0, 0.295), major=0.062, minor=0.012, major_seg=14, min_seg=6, mat=m["twine"], parent=root), subsurf=0, lump_amp=0.002, seed=181),
        sculpt_clay(add_prim("WaxDrip", 'sphere', loc=(0, -0.072, 0.270), scale=(0.022, 0.018, 0.036), u_seg=8, v_seg=6, mat=m["wax"], parent=root), subsurf=0, lump_amp=0.003, seed=182),
        sculpt_clay(add_prim("WaxSeal", 'cylinder', loc=(0, -0.140, 0.195), rot=(math.pi * 0.5, 0, 0), r1=0.048, r2=0.044, depth=0.028, segments=14, mat=m["gold"], parent=root), bevel_width=0.006, bevel_segments=1, subsurf=0, lump_amp=0.003, seed=183),
        sculpt_clay(add_prim("HeartEmbL", 'sphere', loc=(-0.014, -0.158, 0.204), scale=(0.020, 0.012, 0.020), u_seg=8, v_seg=6, mat=m["wax"], parent=root), subsurf=0, lump_amp=0.001, seed=184),
        sculpt_clay(add_prim("HeartEmbR", 'sphere', loc=(0.014, -0.158, 0.204), scale=(0.020, 0.012, 0.020), u_seg=8, v_seg=6, mat=m["wax"], parent=root), subsurf=0, lump_amp=0.001, seed=185),
        sculpt_clay(add_prim("HeartEmbB", 'sphere', loc=(0.0, -0.158, 0.186), scale=(0.022, 0.012, 0.022), u_seg=8, v_seg=6, mat=m["wax"], parent=root), subsurf=0, lump_amp=0.001, seed=186),
    ]
    join_objects(parts, "PotionHealMesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0)
    export_asset("potion_heal", all_objs)


def build_potion_gas():
    """Chartreuse/toxic-teal swirled round alchemical gas bomb (~0.38 x 0.36 x 0.48m)."""
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    parts = [
        sculpt_clay(add_prim("GasBulb", 'sphere', loc=(0, 0, 0.165), scale=(0.168, 0.168, 0.162), u_seg=16, v_seg=12, mat=m["potion_gas"], parent=root), subsurf=0, lump_amp=0.007, lump_freq=6.0, seed=801),
        # Coiled toxic-teal vapor swirls hugging the outer bulb
        sculpt_clay(add_prim("SwirlA", 'torus', loc=(0, 0, 0.165), rot=(0.45, 0.25, 0.0), major=0.162, minor=0.024, major_seg=18, min_seg=7, mat=m["potion_gas_swirl"], parent=root), subsurf=0, lump_amp=0.006, seed=802),
        sculpt_clay(add_prim("SwirlB", 'torus', loc=(0, 0, 0.175), rot=(-0.55, -0.35, 0.4), major=0.158, minor=0.020, major_seg=18, min_seg=7, mat=m["potion_gas_swirl"], parent=root), subsurf=0, lump_amp=0.005, seed=803),
        # Coiled twine & iron neck + cork + bubbling vapor puff tip
        sculpt_clay(add_prim("Neck", 'cylinder', loc=(0, 0, 0.32), r1=0.056, r2=0.068, depth=0.10, segments=12, mat=m["potion_gas"], parent=root), subsurf=0, lump_amp=0.004, seed=804),
        sculpt_clay(add_prim("Coil1", 'torus', loc=(0, 0, 0.285), major=0.066, minor=0.018, major_seg=14, min_seg=6, mat=m["twine"], parent=root), subsurf=0, lump_amp=0.003, seed=805),
        sculpt_clay(add_prim("Coil2", 'torus', loc=(0, 0, 0.318), major=0.068, minor=0.015, major_seg=14, min_seg=6, mat=m["iron"], parent=root), subsurf=0, lump_amp=0.002, seed=806),
        sculpt_clay(add_prim("Cork", 'cylinder', loc=(0, 0, 0.39), r1=0.042, r2=0.056, depth=0.075, segments=12, mat=m["cork"], parent=root), subsurf=0, lump_amp=0.004, seed=807),
        sculpt_clay(add_prim("VaporTipA", 'sphere', loc=(0.035, -0.02, 0.448), radius=0.030, u_seg=8, v_seg=6, mat=m["potion_gas_swirl"], parent=root), subsurf=0, lump_amp=0.004, seed=808),
        sculpt_clay(add_prim("VaporTipB", 'sphere', loc=(-0.020, 0.025, 0.468), radius=0.020, u_seg=8, v_seg=6, mat=m["potion_gas"], parent=root), subsurf=0, lump_amp=0.003, seed=809),
    ]
    join_objects(parts, "PotionGasMesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0)
    export_asset("potion_gas", all_objs)


def build_sarcophagus():
    """Weathered clay stone coffin (~1.55 x 0.85 x 0.78m) low throw-over cover blocker."""
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    parts = [
        # Stepped weathered base plinth
        sculpt_clay(add_prim("BasePlinth", 'box', loc=(0, 0, 0.07), size=(1.55, 0.85, 0.14), mat=m["sarcophagus_dark"], parent=root), bevel_width=0.032, bevel_segments=1, subsurf=0, lump_amp=0.014, lump_freq=4.5, seed=820),
        # Lower coffin trough slightly recessed
        sculpt_clay(add_prim("Body", 'box', loc=(0, 0, 0.34), size=(1.40, 0.72, 0.42), mat=m["sarcophagus"], parent=root), bevel_width=0.030, bevel_segments=1, subsurf=0, lump_amp=0.016, lump_freq=4.8, seed=821),
        # Dark seam hint underneath crooked lid
        sculpt_clay(add_prim("InnerCrevice", 'box', loc=(0, 0, 0.56), size=(1.28, 0.62, 0.05), mat=m["brazier_iron"], parent=root), subsurf=0, lump_amp=0.004, seed=822),
        # Subtle carved corner pillars
        *[
            sculpt_clay(add_prim(f"Pillar_{sx}_{sy}", 'box', loc=(sx * 0.66, sy * 0.33, 0.34), size=(0.14, 0.14, 0.46), mat=m["sarcophagus_dark"], parent=root), bevel_width=0.022, bevel_segments=1, subsurf=0, lump_amp=0.008, seed=823 + idx)
            for idx, (sx, sy) in enumerate([(-1, -1), (1, -1), (-1, 1), (1, 1)])
        ],
        # Crooked heavy carved stone lid shifted slightly awry
        sculpt_clay(add_prim("LidSlab", 'box', loc=(0.04, -0.04, 0.63), rot=(0.02, -0.015, 0.085), size=(1.50, 0.80, 0.14), mat=m["sarcophagus"], parent=root), bevel_width=0.032, bevel_segments=1, subsurf=0, lump_amp=0.015, lump_freq=5.0, seed=830),
        sculpt_clay(add_prim("LidRidge", 'box', loc=(0.04, -0.04, 0.72), rot=(0.02, -0.015, 0.085), size=(1.22, 0.42, 0.09), mat=m["sarcophagus_dark"], parent=root), bevel_width=0.028, bevel_segments=1, subsurf=0, lump_amp=0.012, seed=831),
        # Glowing cyan-teal ancient rune strips etched along front/back sides & lid cross
        sculpt_clay(add_prim("RuneCrossA", 'box', loc=(0.04, -0.04, 0.772), rot=(0.02, -0.015, 0.085), size=(0.82, 0.055, 0.022), mat=m["reagent_crystal"], parent=root), subsurf=0, lump_amp=0.003, seed=832),
        sculpt_clay(add_prim("RuneCrossB", 'box', loc=(-0.18, -0.06, 0.772), rot=(0.02, -0.015, 0.085), size=(0.060, 0.28, 0.022), mat=m["reagent_crystal"], parent=root), subsurf=0, lump_amp=0.003, seed=833),
        sculpt_clay(add_prim("SideRuneF", 'box', loc=(0.0, -0.37, 0.36), size=(0.76, 0.026, 0.055), mat=m["reagent_crystal"], parent=root), subsurf=0, lump_amp=0.003, seed=834),
        sculpt_clay(add_prim("SideRuneB", 'box', loc=(0.0, 0.37, 0.36), size=(0.76, 0.026, 0.055), mat=m["reagent_crystal"], parent=root), subsurf=0, lump_amp=0.003, seed=835),
    ]
    join_objects(parts, "SarcophagusMesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0)
    export_asset("sarcophagus", all_objs)


def build_brazier():
    """Hammered iron tripod fire bowl (~0.78 x 0.78 x 0.92m) with glowing 'EmberCore' node."""
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    base_parts = []
    # 3 splayed hammered iron tripod legs + clawed foot pads + cross brace ring
    for i in range(3):
        ang = i * 2.0 * math.pi / 3.0 + 0.35
        fx, fy = math.cos(ang) * 0.32, math.sin(ang) * 0.32
        mx, my = math.cos(ang) * 0.24, math.sin(ang) * 0.24
        base_parts.append(sculpt_clay(add_prim(f"Leg_{i}", 'cylinder', loc=(mx, my, 0.30), rot=(math.sin(ang) * 0.24, -math.cos(ang) * 0.24, 0), r1=0.044, r2=0.036, depth=0.62, segments=8, mat=m["brazier_iron"], parent=root), subsurf=0, lump_amp=0.005, seed=840 + i))
        base_parts.append(sculpt_clay(add_prim(f"Foot_{i}", 'box', loc=(fx, fy, 0.032), rot=(0, 0, ang), size=(0.14, 0.11, 0.064), mat=m["brazier_iron"], parent=root), bevel_width=0.014, bevel_segments=1, subsurf=0, lump_amp=0.004, seed=845 + i))
    base_parts.append(sculpt_clay(add_prim("LegBrace", 'torus', loc=(0, 0, 0.32), major=0.22, minor=0.022, major_seg=14, min_seg=6, mat=m["brazier_iron"], parent=root), subsurf=0, lump_amp=0.004, seed=849))
    # Deep hammered iron fire bowl + flared riveted rim
    base_parts.append(sculpt_clay(add_prim("Bowl", 'lathe', loc=(0, 0, 0.44), profile=[
        (0.08, 0.0), (0.24, 0.05), (0.34, 0.16), (0.38, 0.28), (0.34, 0.30), (0.28, 0.18), (0.10, 0.09)
    ], segments=14, cap_bottom=True, cap_top=True, mat=m["brazier_iron"], parent=root), subsurf=0, lump_amp=0.008, lump_freq=6.5, seed=850))
    base_parts.append(sculpt_clay(add_prim("BowlRim", 'torus', loc=(0, 0, 0.72), major=0.365, minor=0.030, major_seg=16, min_seg=7, mat=m["brass"], parent=root), subsurf=0, lump_amp=0.004, seed=851))
    for i in range(6):
        ang = i * math.pi / 3.0
        base_parts.append(sculpt_clay(add_prim(f"BRivet_{i}", 'sphere', loc=(math.cos(ang) * 0.385, math.sin(ang) * 0.385, 0.71), radius=0.024, u_seg=7, v_seg=5, mat=m["brazier_iron"], parent=root), subsurf=0, lump_amp=0.002, seed=852 + i))
    join_objects(base_parts, "BrazierBaseMesh")

    # Separate EmberCore node so Three.js can flicker dark coals & multi-tongue clay fire!
    ember_pivot = make_empty("EmberCore", (0, 0, 0.65), parent=root)
    ep = [
        sculpt_clay(add_prim("AshBed", 'cylinder', loc=(0, 0, 0.01), r1=0.30, r2=0.28, depth=0.06, segments=12, mat=m["brazier_iron"], parent=ember_pivot), subsurf=0, lump_amp=0.014, lump_freq=10.0, seed=859),
        sculpt_clay(add_prim("CoalA", 'icosphere', loc=(-0.11, -0.08, 0.05), sub=1, radius=0.082, mat=m["flame_outer"], parent=ember_pivot), subsurf=0, lump_amp=0.014, lump_freq=11.0, seed=860),
        sculpt_clay(add_prim("CoalB", 'icosphere', loc=(0.12, 0.06, 0.05), sub=1, radius=0.078, mat=m["flame_outer"], parent=ember_pivot), subsurf=0, lump_amp=0.014, lump_freq=11.0, seed=863),
        sculpt_clay(add_prim("CoalC", 'icosphere', loc=(-0.06, 0.11, 0.045), sub=1, radius=0.070, mat=m["flame_outer"], parent=ember_pivot), subsurf=0, lump_amp=0.012, lump_freq=11.0, seed=864),
        sculpt_clay(add_prim("FlameMid", 'lathe', loc=(0, 0, 0.05), rot=(0.06, -0.05, 0.1), profile=[
            (0.11, 0.0), (0.14, 0.08), (0.09, 0.18), (0.035, 0.25), (0.008, 0.29)
        ], segments=10, cap_bottom=True, cap_top=True, mat=m["flame_outer"], parent=ember_pivot), subsurf=0, lump_amp=0.020, lump_freq=11.0, seed=861),
        sculpt_clay(add_prim("FlameTongueL", 'lathe', loc=(-0.09, -0.02, 0.05), rot=(0.15, -0.25, 0.3), profile=[
            (0.06, 0.0), (0.075, 0.06), (0.035, 0.15), (0.008, 0.19)
        ], segments=8, cap_bottom=True, cap_top=True, mat=m["flame_outer"], parent=ember_pivot), subsurf=0, lump_amp=0.012, seed=865),
        sculpt_clay(add_prim("FlameCore", 'sphere', loc=(0.01, -0.01, 0.11), scale=(0.075, 0.075, 0.105), u_seg=10, v_seg=8, mat=m["flame_core"], parent=ember_pivot), subsurf=0, lump_amp=0.010, seed=862),
    ]
    join_objects(ep, "EmberCoreMesh")

    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("brazier", all_objs)


def build_reagent_crystal():
    """Faceted glowing clay crystal cluster (~0.28 x 0.28 x 0.34m)."""
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    parts = [
        sculpt_clay(add_prim("BaseRock", 'icosphere', loc=(0, 0, 0.045), sub=1, radius=0.115, mat=m["stone_chip"], parent=root), subsurf=0, lump_amp=0.014, lump_freq=8.0, seed=870),
    ]
    # 5 angled faceted hexagonal crystal spires
    spires = [
        ((0.0, 0.0, 0.175), (0.05, -0.06, 0.2), 0.062, 0.012, 0.29),
        ((0.068, -0.032, 0.135), (0.34, 0.28, 0.5), 0.044, 0.010, 0.22),
        ((-0.072, 0.025, 0.125), (-0.28, -0.32, 0.8), 0.042, 0.010, 0.20),
        ((0.025, 0.072, 0.115), (-0.38, 0.18, 0.1), 0.036, 0.009, 0.17),
        ((-0.042, -0.066, 0.105), (0.32, -0.26, 0.9), 0.034, 0.008, 0.15),
    ]
    for i, (loc, rot, r1, r2, d) in enumerate(spires):
        parts.append(sculpt_clay(add_prim(f"Crystal_{i}", 'cylinder', loc=loc, rot=rot, r1=r1, r2=r2, depth=d, segments=6, mat=m["reagent_crystal"], parent=root), subsurf=0, lump_amp=0.003, lump_freq=10.0, seed=872 + i))
    join_objects(parts, "ReagentCrystalMesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("reagent_crystal", all_objs)


def build_reagent_sulfur():
    """Brimstone Sulfur: jagged fiery golden-amber crystal cluster on dark slag base."""
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    parts = [
        sculpt_clay(add_prim("SlagBase", 'cylinder', loc=(0, 0, 0.045), r1=0.155, r2=0.135, depth=0.09, segments=9, mat=m["brazier_iron"], parent=root), subsurf=0, lump_amp=0.018, lump_freq=9.0, seed=940),
        sculpt_clay(add_prim("SlagRim", 'icosphere', loc=(-0.05, 0.04, 0.06), sub=1, radius=0.088, mat=m["brazier_iron"], parent=root), subsurf=0, lump_amp=0.012, seed=941),
    ]
    spires = [
        ((0.0, 0.0, 0.195), (0.04, -0.05, 0.2), 0.072, 0.010, 0.29),
        ((0.078, -0.036, 0.155), (0.38, 0.32, 0.5), 0.054, 0.008, 0.24),
        ((-0.076, 0.032, 0.148), (-0.34, -0.36, 0.7), 0.052, 0.008, 0.23),
        ((0.022, 0.080, 0.135), (-0.42, 0.18, 0.1), 0.046, 0.008, 0.20),
        ((-0.046, -0.072, 0.125), (0.36, -0.28, 0.9), 0.044, 0.007, 0.18),
        ((0.060, 0.060, 0.115), (-0.32, 0.44, 0.3), 0.038, 0.007, 0.16),
    ]
    for i, (loc, rot, r1, r2, d) in enumerate(spires):
        parts.append(sculpt_clay(add_prim(f"Sulfur_{i}", 'cylinder', loc=loc, rot=rot, r1=r1, r2=r2, depth=d, segments=5, mat=m["reagent_sulfur"], parent=root), subsurf=0, lump_amp=0.004, lump_freq=10.0, seed=942 + i))
    join_objects(parts, "ReagentSulfurMesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("reagent_sulfur", all_objs)


def build_reagent_moss():
    """Glow-Moss: plush bioluminescent emerald-teal moss cushions on damp cobble."""
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    parts = [
        sculpt_clay(add_prim("CobbleBase", 'box', loc=(0, 0, 0.048), size=(0.28, 0.25, 0.095), mat=m["stone_chip"], parent=root), bevel_width=0.028, bevel_segments=1, subsurf=0, lump_amp=0.012, lump_freq=7.0, seed=950),
    ]
    cushions = [
        ((0.0, 0.0, 0.125), (0.125, 0.115, 0.078)),
        ((-0.078, -0.052, 0.105), (0.088, 0.080, 0.062)),
        ((0.080, -0.040, 0.112), (0.084, 0.078, 0.066)),
        ((-0.055, 0.072, 0.108), (0.082, 0.076, 0.060)),
        ((0.066, 0.065, 0.102), (0.076, 0.070, 0.058)),
        ((0.0, -0.085, 0.092), (0.068, 0.062, 0.048)),
        ((-0.098, 0.018, 0.095), (0.064, 0.060, 0.052)),
    ]
    for i, (loc, scl) in enumerate(cushions):
        parts.append(sculpt_clay(add_prim(f"MossCushion_{i}", 'sphere', loc=loc, scale=scl, u_seg=10, v_seg=7, mat=m["reagent_moss"], parent=root), subsurf=0, lump_amp=0.011, lump_freq=11.0, seed=952 + i))
    # Cute glowing spore stalk buds rising from the cushions
    buds = [
        ((0.0, 0.0, 0.225), 0.044, 0.11),
        ((-0.068, -0.032, 0.195), 0.032, 0.095),
        ((0.068, 0.025, 0.205), 0.035, 0.10),
        ((0.020, 0.072, 0.185), 0.028, 0.085),
        ((-0.032, -0.075, 0.172), 0.026, 0.080),
    ]
    for i, ((bx, by, bz), br, stem_h) in enumerate(buds):
        parts.append(sculpt_clay(add_prim(f"Stem_{i}", 'cylinder', loc=(bx, by, bz - stem_h * 0.5), r1=0.014, r2=0.010, depth=stem_h, segments=7, mat=m["reagent_moss"], parent=root), subsurf=0, lump_amp=0.002, seed=962 + i))
        parts.append(sculpt_clay(add_prim(f"Bud_{i}", 'sphere', loc=(bx, by, bz), scale=(br, br, br * 0.85), u_seg=9, v_seg=7, mat=m["reagent_moss_bud"], parent=root), subsurf=0, lump_amp=0.003, seed=968 + i))
    join_objects(parts, "ReagentMossMesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("reagent_moss", all_objs)


def build_reagent_iron():
    """Iron Scrap: hammered dark clay iron cogwheel, hex bolts & brass wire wrap."""
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    parts = [
        # Upright slightly tilted chunky forged iron cogwheel rim
        sculpt_clay(add_prim("CogRing", 'torus', loc=(-0.02, 0.0, 0.185), rot=(math.pi * 0.5 - 0.18, 0.0, 0.25), major=0.115, minor=0.034, major_seg=16, min_seg=7, mat=m["reagent_iron"], parent=root), subsurf=0, lump_amp=0.004, seed=970),
        sculpt_clay(add_prim("CogHub", 'cylinder', loc=(-0.02, 0.0, 0.185), rot=(math.pi * 0.5 - 0.18, 0.0, 0.25), r1=0.055, r2=0.055, depth=0.072, segments=10, mat=m["reagent_iron"], parent=root), bevel_width=0.006, bevel_segments=1, subsurf=0, lump_amp=0.003, seed=971),
        sculpt_clay(add_prim("AxleCap", 'cylinder', loc=(-0.02, 0.0, 0.185), rot=(math.pi * 0.5 - 0.18, 0.0, 0.25), r1=0.028, r2=0.028, depth=0.088, segments=6, mat=m["brass"], parent=root), subsurf=0, lump_amp=0.001, seed=972),
    ]
    # 8 chunky cogwheel teeth around outer rim
    cog_rot = Euler((math.pi * 0.5 - 0.18, 0.0, 0.25), 'XYZ').to_matrix()
    center = Vector((-0.02, 0.0, 0.185))
    for i in range(8):
        ang = i * math.pi / 4.0
        local_p = Vector((math.cos(ang) * 0.155, math.sin(ang) * 0.155, 0.0))
        wp = center + (cog_rot @ local_p)
        t_rot = (cog_rot @ Euler((0, 0, ang), 'XYZ').to_matrix()).to_euler('XYZ')
        parts.append(sculpt_clay(add_prim(f"Tooth_{i}", 'box', loc=tuple(wp), rot=tuple(t_rot), size=(0.052, 0.044, 0.062), mat=m["reagent_iron"], parent=root), bevel_width=0.008, bevel_segments=1, subsurf=0, lump_amp=0.002, seed=974 + i))
    # Gleaming coiled brass wire wrapping through the cogwheel opening!
    parts.append(sculpt_clay(add_prim("BrassWireA", 'torus', loc=(0.04, -0.02, 0.135), rot=(0.45, 0.65, 0.2), major=0.072, minor=0.013, major_seg=16, min_seg=6, mat=m["brass"], parent=root), subsurf=0, lump_amp=0.002, seed=984))
    parts.append(sculpt_clay(add_prim("BrassWireB", 'torus', loc=(0.06, 0.02, 0.105), rot=(-0.25, 0.35, 0.6), major=0.064, minor=0.012, major_seg=16, min_seg=6, mat=m["brass"], parent=root), subsurf=0, lump_amp=0.002, seed=985))
    # 2 oversized forged hex bolts resting beside base
    parts.append(sculpt_clay(add_prim("BoltA_Shaft", 'cylinder', loc=(0.10, -0.07, 0.045), rot=(1.35, 0.2, 0.55), r1=0.022, r2=0.022, depth=0.14, segments=6, mat=m["reagent_iron"], parent=root), subsurf=0, lump_amp=0.001, seed=986))
    parts.append(sculpt_clay(add_prim("BoltA_Head", 'cylinder', loc=(0.135, -0.125, 0.055), rot=(1.35, 0.2, 0.55), r1=0.042, r2=0.042, depth=0.036, segments=6, mat=m["reagent_iron"], parent=root), bevel_width=0.006, bevel_segments=1, subsurf=0, lump_amp=0.001, seed=987))
    parts.append(sculpt_clay(add_prim("BoltB_Head", 'cylinder', loc=(-0.10, -0.09, 0.036), rot=(0.1, 0.15, 0.4), r1=0.040, r2=0.040, depth=0.036, segments=6, mat=m["brass"], parent=root), bevel_width=0.006, bevel_segments=1, subsurf=0, lump_amp=0.001, seed=988))
    join_objects(parts, "ReagentIronMesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("reagent_iron", all_objs)


def build_reagent_aether():
    """Aether Shard: faceted crimson-violet runic prism over dark carved rune chip."""
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    parts = [
        # Dark carved obsidian-slate rune chip base
        sculpt_clay(add_prim("RuneChip", 'cylinder', loc=(0, 0, 0.038), r1=0.145, r2=0.130, depth=0.076, segments=8, mat=m["pentagram_stone"], parent=root), bevel_width=0.012, bevel_segments=1, subsurf=0, lump_amp=0.006, seed=990),
        sculpt_clay(add_prim("RuneRim", 'torus', loc=(0, 0, 0.072), major=0.118, minor=0.012, major_seg=16, min_seg=6, mat=m["reagent_aether"], parent=root), subsurf=0, lump_amp=0.002, seed=991),
        # Tall faceted double-pyramid crimson-violet prism floating slightly above base
        sculpt_clay(add_prim("PrismTop", 'cylinder', loc=(0, 0, 0.275), r1=0.088, r2=0.008, depth=0.185, segments=6, mat=m["reagent_aether"], parent=root), subsurf=0, lump_amp=0.003, seed=992),
        sculpt_clay(add_prim("PrismBot", 'cylinder', loc=(0, 0, 0.138), r1=0.008, r2=0.088, depth=0.095, segments=6, mat=m["reagent_aether"], parent=root), subsurf=0, lump_amp=0.003, seed=993),
        # Orbiting angled brass rune halo ring + 2 mini side shards
        sculpt_clay(add_prim("HaloRing", 'torus', loc=(0, 0, 0.195), rot=(0.48, -0.32, 0.1), major=0.132, minor=0.011, major_seg=20, min_seg=6, mat=m["brass"], parent=root), subsurf=0, lump_amp=0.002, seed=994),
        sculpt_clay(add_prim("SideShardL", 'cylinder', loc=(-0.098, -0.025, 0.165), rot=(0.2, -0.45, 0.3), r1=0.032, r2=0.006, depth=0.14, segments=5, mat=m["reagent_aether"], parent=root), subsurf=0, lump_amp=0.002, seed=995),
        sculpt_clay(add_prim("SideShardR", 'cylinder', loc=(0.096, 0.032, 0.155), rot=(-0.22, 0.42, -0.2), r1=0.028, r2=0.006, depth=0.125, segments=5, mat=m["reagent_aether"], parent=root), subsurf=0, lump_amp=0.002, seed=996),
    ]
    join_objects(parts, "ReagentAetherMesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("reagent_aether", all_objs)


if __name__ == "__main__":
    only = set()
    if "--" in sys.argv:
        args = sys.argv[sys.argv.index("--") + 1:]
        for a in args:
            only.add(a.strip())
    builders = {
        "potion_ember": build_potion_ember,
        "potion_cluster": build_potion_cluster,
        "potion_breach": build_potion_breach,
        "potion_heal": build_potion_heal,
        "potion_gas": build_potion_gas,
        "urn_tall": build_urn_tall,
        "urn_round": build_urn_round,
        "urn_sealed": build_urn_sealed,
        "urn_shards": build_urn_shards,
        "chest_wood": lambda: build_chest("chest_wood", is_gilded=False),
        "chest_gilded": lambda: build_chest("chest_gilded", is_gilded=True),
        "chest_plank": build_chest_plank,
        "sarcophagus": build_sarcophagus,
        "brazier": build_brazier,
        "reagent_crystal": build_reagent_crystal,
        "reagent_sulfur": build_reagent_sulfur,
        "reagent_moss": build_reagent_moss,
        "reagent_iron": build_reagent_iron,
        "reagent_aether": build_reagent_aether,
        "loot": build_loot,
        "powder_keg": build_powder_keg,
        "torch_sconce": build_torch_sconce,
        "alchemy_table": build_alchemy_table,
        "clay_puff": build_clay_puff,
    }
    for k, fn in builders.items():
        if not only or k in only:
            fn()
