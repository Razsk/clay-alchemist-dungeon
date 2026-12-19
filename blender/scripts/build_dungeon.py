"""
Builds all modular Claymation dungeon architecture GLBs (2.0m tile grid):
  - floor_tile_a.glb, floor_tile_b.glb, floor_cracked.glb (max_z == 0.0, cutaway slab down to -0.45m!)
  - wall_solid.glb, wall_half.glb, wall_corner.glb, wall_arch.glb, wall_cracked.glb (min_z == 0.0)
  - wall_broken_a.glb, wall_broken_b.glb, wall_broken_corner.glb (min_z == 0.0)
  - void_cap.glb, pillar_solid.glb, pillar_keystone.glb (min_z == 0.0)
  - rubble_chunk_a.glb, rubble_chunk_b.glb, timber_beam.glb (min_z == 0.0)
  - exit_stairs.glb (min_z == 0.0)
"""
import math
import os
import random
import sys
import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from common_clay import (
    clear_scene, add_prim, make_empty, make_clay_material,
    sculpt_clay, join_objects, ground_root, export_asset,
)


def make_mats():
    return {
        "flagstone": make_clay_material("mat_floor_stone", (0.40, 0.43, 0.48), roughness=0.88),
        "flagstone_alt": make_clay_material("mat_floor_stone_alt", (0.34, 0.37, 0.42), roughness=0.90),
        "mortar": make_clay_material("mat_mortar", (0.10, 0.09, 0.11), roughness=0.96),
        "wall_stone": make_clay_material("mat_wall_stone", (0.46, 0.41, 0.36), roughness=0.88),
        "wall_stone_alt": make_clay_material("mat_wall_stone_alt", (0.38, 0.34, 0.30), roughness=0.90),
        "wall_stone_warm": make_clay_material("mat_wall_stone_warm", (0.50, 0.42, 0.34), roughness=0.88),
        "wall_charred": make_clay_material("mat_wall_charred", (0.18, 0.16, 0.17), roughness=0.95),
        "void_earth": make_clay_material("mat_void_earth", (0.13, 0.11, 0.14), roughness=0.96),
        "moss": make_clay_material("mat_moss", (0.14, 0.24, 0.08), roughness=0.96),
        "wood": make_clay_material("mat_timber", (0.28, 0.18, 0.10), roughness=0.84),
        "iron": make_clay_material("mat_iron_arch", (0.12, 0.12, 0.14), roughness=0.68, metallic=0.22),
        "breach_stone": make_clay_material("mat_breach_stone", (0.24, 0.21, 0.24), roughness=0.88),
        "glow_crack": make_clay_material("mat_crack_glow", (1.0, 0.46, 0.08), roughness=0.35, emission_color=(1.0, 0.44, 0.06), emission_strength=2.6),
        "glow_violet": make_clay_material("mat_crack_violet", (0.76, 0.24, 1.0), roughness=0.35, emission_color=(0.74, 0.22, 1.0), emission_strength=2.4),
        "portal_teal": make_clay_material("mat_portal_teal", (0.18, 0.88, 0.82), roughness=0.25, emission_color=(0.18, 0.88, 0.80), emission_strength=2.0),
    }


def build_floor_tile(slug, seed=1, cracked=False):
    clear_scene()
    m = make_mats()
    rng = random.Random(seed)
    root = make_empty("Root")
    parts = []
    # Chunky beveled cutaway dark clay mortar slab (top at -0.04, bottom at -0.45)
    parts.append(sculpt_clay(add_prim("SlabBase", 'box', loc=(0, 0, -0.245), size=(1.98, 1.98, 0.41), mat=m["mortar"], parent=root), bevel_width=0.025, bevel_segments=1, subsurf=0, lump_amp=0.012, lump_freq=3.0, seed=seed))

    # 3x3 individually sculpted clay flagstones sitting flush with top at 0.0!
    step = 2.0 / 3.0
    for ix in range(3):
        for iy in range(3):
            cx = (ix - 1) * step + rng.uniform(-0.018, 0.018)
            cy = (iy - 1) * step + rng.uniform(-0.018, 0.018)
            w = step - 0.062 + rng.uniform(-0.012, 0.012)
            d = step - 0.062 + rng.uniform(-0.012, 0.012)
            h = 0.095 + rng.uniform(-0.008, 0.008)
            mat = m["breach_stone"] if cracked else (m["flagstone"] if (ix + iy + seed) % 2 == 0 else m["flagstone_alt"])
            rot_z = rng.uniform(-0.025, 0.025)
            if cracked and (ix == 1 or iy == 1):
                rot_z += rng.uniform(-0.07, 0.07)
            stone = add_prim(f"Stone_{ix}_{iy}", 'box', loc=(cx, cy, -0.045), rot=(rng.uniform(-0.015, 0.015), rng.uniform(-0.015, 0.015), rot_z), size=(w, d, h), mat=mat, parent=root)
            parts.append(sculpt_clay(stone, bevel_width=0.028, bevel_segments=1, subsurf=0, lump_amp=0.009, lump_freq=4.5, seed=seed * 20 + ix * 5 + iy, uv_scale=0.55))

    if cracked:
        # Subtle glowing alchemical fissures recessed deeply between crooked dark stones
        parts.append(sculpt_clay(add_prim("FissureA", 'box', loc=(0.0, 0.0, -0.032), rot=(0, 0, 0.62), size=(1.55, 0.042, 0.028), mat=m["glow_crack"], parent=root), subsurf=0, lump_amp=0.022, lump_freq=8.0, seed=seed + 90))
        parts.append(sculpt_clay(add_prim("FissureB", 'box', loc=(0.06, -0.04, -0.034), rot=(0, 0, -0.78), size=(1.25, 0.036, 0.026), mat=m["glow_violet"], parent=root), subsurf=0, lump_amp=0.022, lump_freq=8.0, seed=seed + 91))
    else:
        # Subtle hand-pinched deep forest-olive moss tufts tucked tightly inside mortar seams (keeps max_z <= 0.0!)
        moss_spots = [(-0.34, 0.33, 0.075, 0.055), (0.35, -0.32, 0.082, 0.060)] if seed == 1 else [(0.33, 0.34, 0.080, 0.058), (-0.34, -0.33, 0.074, 0.052)]
        for mi, (mx, my, sx, sy) in enumerate(moss_spots):
            parts.append(sculpt_clay(add_prim(f"MossTuft_{mi}", 'sphere', loc=(mx, my, -0.028), scale=(sx, sy, 0.018), u_seg=9, v_seg=5, mat=m["moss"], parent=root), subsurf=0, lump_amp=0.010, lump_freq=13.0, seed=seed * 31 + mi))

    join_objects(parts, f"{slug}Mesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='top', target_z=0.0, center_xy=True)
    export_asset(slug, all_objs)


def build_wall_solid():
    clear_scene()
    m = make_mats()
    rng = random.Random(11)
    root = make_empty("Root")
    parts = [
        # Recessed beveled dark clay mortar core (zero smooth-normal bright strips!)
        sculpt_clay(add_prim("Core", 'box', loc=(0, 0, 1.26), size=(1.96, 0.44, 2.50), mat=m["mortar"], parent=root), bevel_width=0.02, bevel_segments=1, subsurf=0, lump_amp=0.008, seed=11),
    ]
    # 5 staggered courses of chunky pillowy clay stone blocks
    courses = 5
    ch = 2.40 / courses
    stone_mats = [m["wall_stone"], m["wall_stone_alt"], m["wall_stone_warm"]]
    for r in range(courses):
        zc = 0.24 + r * ch
        n_blocks = 3 if r % 2 == 0 else 4
        bw = 2.0 / n_blocks
        for c in range(n_blocks):
            xc = -1.0 + bw * (c + 0.5)
            mat = stone_mats[(r * 2 + c) % 3]
            blk = add_prim(f"Blk_{r}_{c}", 'box', loc=(xc, rng.uniform(-0.02, 0.02), zc), size=(bw - 0.05, 0.58 + rng.uniform(-0.03, 0.04), ch - 0.045), mat=mat, parent=root)
            parts.append(sculpt_clay(blk, bevel_width=0.042, bevel_segments=1, subsurf=0, lump_amp=0.015, lump_freq=4.5, seed=100 + r * 7 + c, uv_scale=0.55))
    # Hand-chipped split coping stones along top (replaces flat single slab) + subtle crevice moss
    for ci, (cx, cw, ch_off) in enumerate([(-0.68, 0.66, 0.0), (0.0, 0.64, 0.012), (0.68, 0.66, -0.006)]):
        parts.append(sculpt_clay(add_prim(f"Cap_{ci}", 'box', loc=(cx, rng.uniform(-0.015, 0.015), 2.50 + ch_off), rot=(rng.uniform(-0.015, 0.015), rng.uniform(-0.02, 0.02), 0), size=(cw, 0.67, 0.145), mat=m["wall_stone_alt"] if ci != 1 else m["wall_stone"], parent=root), bevel_width=0.034, bevel_segments=1, subsurf=0, lump_amp=0.014, lump_freq=5.0, seed=150 + ci, uv_scale=0.55))
    # Subtle base & ledge moss patches tucked into stone seams
    parts.append(sculpt_clay(add_prim("WallMossA", 'sphere', loc=(-0.56, -0.29, 0.06), scale=(0.16, 0.075, 0.055), u_seg=8, v_seg=6, mat=m["moss"], parent=root), subsurf=0, lump_amp=0.012, lump_freq=9.5, seed=155))
    parts.append(sculpt_clay(add_prim("WallMossB", 'sphere', loc=(0.48, 0.28, 2.43), scale=(0.15, 0.08, 0.045), u_seg=8, v_seg=6, mat=m["moss"], parent=root), subsurf=0, lump_amp=0.010, lump_freq=10.0, seed=156))
    join_objects(parts, "WallSolidMesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("wall_solid", all_objs)


def build_wall_cracked():
    clear_scene()
    m = make_mats()
    rng = random.Random(22)
    root = make_empty("Root")
    parts = [
        # Solid dark mortar outer backing widened to seal flush into flanking alcove walls!
        sculpt_clay(add_prim("Core", 'box', loc=(0, 0.02, 1.26), size=(2.08, 0.48, 2.50), mat=m["mortar"], parent=root), bevel_width=0.02, bevel_segments=1, subsurf=0, lump_amp=0.008, seed=21),
        # Flush stone jamb pillars sealing left/right doorway seams completely
        sculpt_clay(add_prim("JambL", 'box', loc=(-0.92, -0.02, 1.26), size=(0.28, 0.64, 2.50), mat=m["wall_stone_alt"], parent=root), bevel_width=0.032, bevel_segments=1, subsurf=0, lump_amp=0.012, seed=24, uv_scale=0.55),
        sculpt_clay(add_prim("JambR", 'box', loc=(0.92, -0.02, 1.26), size=(0.28, 0.64, 2.50), mat=m["wall_stone_alt"], parent=root), bevel_width=0.032, bevel_segments=1, subsurf=0, lump_amp=0.012, seed=25, uv_scale=0.55),
        # Jagged organic glowing core pocket recessed deeply inside the broken center region
        sculpt_clay(add_prim("GlowCore", 'box', loc=(0.0, 0.02, 1.22), size=(1.18, 0.24, 1.44), mat=m["glow_crack"], parent=root), subsurf=0, lump_amp=0.045, lump_freq=5.5, seed=22),
        sculpt_clay(add_prim("GlowVein", 'box', loc=(0.04, 0.02, 1.20), rot=(0, 0.52, 0.12), size=(0.14, 0.22, 1.18), mat=m["glow_violet"], parent=root), subsurf=0, lump_amp=0.028, lump_freq=6.5, seed=23),
    ]
    courses = 5
    ch = 2.40 / courses
    for r in range(courses):
        zc = 0.24 + r * ch
        n_cols = 3
        for c in range(n_cols):
            xc = -0.66 + c * 0.66
            is_outer = (r == 0 or r == 4 or c == 0 or c == 2)
            if is_outer:
                # Tightly packed solid dark clay masonry framing the jagged breach center
                mat = m["wall_stone_alt"] if (r + c) % 2 == 0 else m["breach_stone"]
                blk = add_prim(f"CBlk_{r}_{c}", 'box', loc=(xc, rng.uniform(-0.04, 0.02), zc), rot=(rng.uniform(-0.02, 0.02), rng.uniform(-0.02, 0.02), 0), size=(0.68, 0.60, ch - 0.040), mat=mat, parent=root)
                parts.append(sculpt_clay(blk, bevel_width=0.038, bevel_segments=1, subsurf=0, lump_amp=0.016, lump_freq=4.5, seed=200 + r * 7 + c, uv_scale=0.55))
            else:
                # Broken irregular central chunks physically jittered in Y for rich miniature 3D rubble relief
                for sub_i in range(2):
                    ox = (-0.18 if sub_i == 0 else 0.19) + rng.uniform(-0.05, 0.05)
                    oz = rng.uniform(-0.06, 0.06)
                    if r == 2 and sub_i == 0:
                        ox -= 0.06
                    jy = -0.15 if (r + sub_i) % 2 == 0 else 0.06
                    jy += rng.uniform(-0.04, 0.04)
                    blk = add_prim(
                        f"CShard_{r}_{sub_i}", 'box',
                        loc=(xc + ox, jy, zc + oz),
                        rot=(rng.uniform(-0.22, 0.22), rng.uniform(-0.28, 0.28), rng.uniform(-0.16, 0.16)),
                        size=(rng.uniform(0.28, 0.38), 0.62, rng.uniform(0.28, 0.37)),
                        mat=m["breach_stone"], parent=root,
                    )
                    parts.append(sculpt_clay(blk, bevel_width=0.035, bevel_segments=1, subsurf=0, lump_amp=0.024, lump_freq=6.0, seed=230 + r * 11 + sub_i, uv_scale=0.55))
    parts.append(sculpt_clay(add_prim("Cap", 'box', loc=(0, 0, 2.50), size=(2.10, 0.68, 0.16), mat=m["wall_stone_alt"], parent=root), bevel_width=0.03, bevel_segments=1, subsurf=0, lump_amp=0.014, seed=250, uv_scale=0.55))
    join_objects(parts, "WallCrackedMesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("wall_cracked", all_objs)


def build_wall_corner():
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    parts = [
        sculpt_clay(add_prim("Plinth", 'box', loc=(0, 0, 0.16), size=(0.86, 0.86, 0.32), mat=m["wall_stone_alt"], parent=root), bevel_width=0.04, subsurf=0, lump_amp=0.016, seed=30),
        sculpt_clay(add_prim("Mid1", 'box', loc=(0, 0, 0.82), size=(0.74, 0.74, 0.98), mat=m["wall_stone"], parent=root), bevel_width=0.05, subsurf=0, lump_amp=0.018, seed=31),
        sculpt_clay(add_prim("Band", 'box', loc=(0, 0, 1.38), size=(0.82, 0.82, 0.18), mat=m["wall_stone_alt"], parent=root), bevel_width=0.035, subsurf=0, lump_amp=0.014, seed=32),
        sculpt_clay(add_prim("Mid2", 'box', loc=(0, 0, 2.02), size=(0.72, 0.72, 1.08), mat=m["wall_stone"], parent=root), bevel_width=0.05, subsurf=0, lump_amp=0.018, seed=33),
        sculpt_clay(add_prim("Cap", 'box', loc=(0, 0, 2.66), size=(0.88, 0.88, 0.22), mat=m["wall_stone_alt"], parent=root), bevel_width=0.04, subsurf=0, lump_amp=0.016, seed=34),
        sculpt_clay(add_prim("CMoss1", 'sphere', loc=(-0.34, -0.34, 1.48), scale=(0.13, 0.11, 0.055), u_seg=8, v_seg=6, mat=m["moss"], parent=root), subsurf=0, lump_amp=0.011, lump_freq=9.5, seed=35),
        sculpt_clay(add_prim("CMoss2", 'sphere', loc=(0.35, 0.32, 0.34), scale=(0.14, 0.10, 0.050), u_seg=8, v_seg=6, mat=m["moss"], parent=root), subsurf=0, lump_amp=0.010, lump_freq=10.0, seed=36),
    ]
    join_objects(parts, "WallCornerMesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("wall_corner", all_objs)


def build_wall_broken(slug, seed=91, variant=0):
    clear_scene()
    m = make_mats()
    rng = random.Random(seed)
    root = make_empty("Root")
    parts = []
    stone_mats = [m["wall_stone"], m["wall_stone_alt"], m["wall_stone_warm"]]

    # Asymmetric stepped core columns so broken wall roofline looks jagged and hand-blasted
    if variant == 0:
        core_cols = [
            (-0.68, 1.06, 0.62),
            (-0.08, 0.56, 0.56),
            (0.46, 0.72, 0.48),
            (0.80, 0.88, 0.38),
        ]
    else:
        core_cols = [
            (-0.70, 0.48, 0.58),
            (-0.14, 0.74, 0.52),
            (0.38, 0.96, 0.50),
            (0.76, 1.24, 0.46),
        ]

    for ci, (cx, ch, cw) in enumerate(core_cols):
        core = add_prim(
            f"BrokenCore_{ci}", 'box',
            loc=(cx, rng.uniform(-0.02, 0.02), ch * 0.5),
            rot=(rng.uniform(-0.03, 0.03), rng.uniform(-0.05, 0.05), 0),
            size=(cw, 0.44, ch),
            mat=m["mortar"], parent=root,
        )
        parts.append(sculpt_clay(core, bevel_width=0.026, bevel_segments=1, subsurf=0, lump_amp=0.014, lump_freq=4.5, seed=seed * 10 + ci, uv_scale=0.55))

    # Course 0 (bottom): solid/slightly tilted base blocks spanning the full 2.0m width
    n_base = 4
    bw = 2.0 / n_base
    for c in range(n_base):
        xc = -1.0 + bw * (c + 0.5)
        is_charred = (variant == 0 and c == 1) or (variant == 1 and c == 0)
        mat = m["wall_charred"] if is_charred else stone_mats[(c + variant) % 3]
        blk = add_prim(
            f"BaseBlk_{c}", 'box',
            loc=(xc, rng.uniform(-0.02, 0.02), 0.24),
            rot=(rng.uniform(-0.03, 0.03), rng.uniform(-0.04, 0.04), rng.uniform(-0.03, 0.03)),
            size=(bw - 0.04, 0.58 + rng.uniform(-0.02, 0.03), 0.44),
            mat=mat, parent=root,
        )
        parts.append(sculpt_clay(blk, bevel_width=0.04, bevel_segments=1, subsurf=0, lump_amp=0.018, lump_freq=4.5, seed=seed * 20 + c, uv_scale=0.55))

    # Upper jagged courses (variant 0: tall left shoulder ~1.35m -> dip ~0.62m -> tooth ~0.98m;
    #                       variant 1: low left gap ~0.54m -> wedged mid ~0.88m -> tower tooth ~1.44m)
    if variant == 0:
        upper_blocks = [
            # (loc, rot, size, mat)
            ((-0.70, 0.01, 0.72), (0.04, -0.06, 0.03), (0.58, 0.56, 0.44), m["wall_stone_alt"]),
            ((-0.68, -0.02, 1.14), (0.07, -0.14, -0.05), (0.50, 0.50, 0.42), m["wall_charred"]),
            ((-0.08, 0.03, 0.54), (-0.06, 0.10, 0.08), (0.54, 0.48, 0.26), m["wall_charred"]),
            ((0.46, -0.02, 0.66), (0.05, 0.08, -0.04), (0.50, 0.54, 0.36), m["wall_stone_warm"]),
            ((0.74, 0.02, 0.88), (-0.04, 0.16, 0.06), (0.44, 0.48, 0.36), m["wall_charred"]),
            # Chipped coping shard angled atop left peak
            ((-0.76, -0.03, 1.34), (0.08, -0.20, 0.04), (0.34, 0.40, 0.16), m["wall_stone"]),
        ]
        ember_spots = [
            ((-0.26, -0.19, 0.46), (0.0, 0.32, 0.12), (0.34, 0.06, 0.07)),
            ((0.28, 0.18, 0.52), (0.0, -0.28, -0.10), (0.28, 0.06, 0.06)),
        ]
        timber_spec = ((-0.38, -0.14, 0.84), (0.26, -0.46, 0.38), (0.76, 0.14, 0.12))
        rubble_spots = [
            (-0.78, -0.34, 0.12, (0.26, 0.22, 0.18), m["wall_stone_alt"]),
            (-0.22, -0.36, 0.10, (0.30, 0.24, 0.17), m["wall_charred"]),
            (0.28, 0.35, 0.11, (0.28, 0.22, 0.18), m["wall_stone_alt"]),
            (0.76, -0.33, 0.09, (0.24, 0.20, 0.15), m["wall_charred"]),
            (-0.04, 0.33, 0.09, (0.22, 0.18, 0.14), m["wall_stone_warm"]),
        ]
    else:
        upper_blocks = [
            ((-0.68, -0.01, 0.50), (-0.05, -0.10, 0.06), (0.50, 0.48, 0.22), m["wall_charred"]),
            ((-0.14, 0.02, 0.68), (0.08, -0.18, -0.10), (0.52, 0.50, 0.38), m["wall_stone_alt"]),
            ((0.36, -0.02, 0.78), (0.03, 0.08, 0.04), (0.52, 0.54, 0.44), m["wall_stone"]),
            ((0.72, 0.01, 1.04), (-0.05, 0.12, -0.04), (0.52, 0.52, 0.46), m["wall_stone_alt"]),
            ((0.74, -0.02, 1.34), (0.07, 0.20, 0.06), (0.44, 0.46, 0.30), m["wall_charred"]),
            # Chipped coping tooth perched on right peak
            ((0.80, 0.03, 1.44), (-0.08, 0.22, -0.06), (0.30, 0.38, 0.16), m["wall_stone_warm"]),
        ]
        ember_spots = [
            ((-0.36, 0.18, 0.44), (0.0, -0.25, 0.08), (0.32, 0.06, 0.06)),
            ((0.32, -0.19, 0.66), (0.0, 0.42, -0.12), (0.28, 0.06, 0.07)),
        ]
        timber_spec = ((0.30, -0.14, 0.92), (-0.22, 0.50, -0.34), (0.58, 0.13, 0.11))
        rubble_spots = [
            (-0.78, 0.33, 0.11, (0.28, 0.22, 0.17), m["wall_charred"]),
            (-0.34, -0.34, 0.10, (0.26, 0.22, 0.16), m["wall_stone_alt"]),
            (0.18, -0.36, 0.12, (0.30, 0.24, 0.19), m["wall_charred"]),
            (0.66, 0.34, 0.10, (0.24, 0.20, 0.16), m["wall_stone_alt"]),
            (-0.08, 0.35, 0.09, (0.22, 0.18, 0.14), m["wall_stone"]),
        ]

    for ui, (loc, rot, sz, mat) in enumerate(upper_blocks):
        ub = add_prim(f"UpBlk_{ui}", 'box', loc=loc, rot=rot, size=sz, mat=mat, parent=root)
        parts.append(sculpt_clay(ub, bevel_width=0.038, bevel_segments=1, subsurf=0, lump_amp=0.020, lump_freq=5.2, seed=seed * 30 + ui, uv_scale=0.55))

    # Subtle recessed smoldering ember slivers inside broken masonry core
    for ei, (loc, rot, sz) in enumerate(ember_spots):
        em = add_prim(f"EmberCrack_{ei}", 'box', loc=loc, rot=rot, size=sz, mat=m["glow_crack"], parent=root)
        parts.append(sculpt_clay(em, subsurf=0, lump_amp=0.012, lump_freq=8.5, seed=seed * 40 + ei))

    # Splintered wooden beam stub jutting out of ruined core
    t_loc, t_rot, t_sz = timber_spec
    beam = add_prim("SplinterBeam", 'box', loc=t_loc, rot=t_rot, size=t_sz, mat=m["wood"], parent=root)
    parts.append(sculpt_clay(beam, bevel_width=0.018, bevel_segments=1, subsurf=0, lump_amp=0.014, lump_freq=7.5, seed=seed * 50))

    # Fused rubble skirt chunks grounded along base
    for ri, (rx, ry, rz, rsz, rmat) in enumerate(rubble_spots):
        rk = add_prim(
            f"FootRubble_{ri}", 'box',
            loc=(rx, ry, rz),
            rot=(rng.uniform(-0.28, 0.28), rng.uniform(-0.28, 0.28), rng.uniform(-0.5, 0.5)),
            size=rsz, mat=rmat, parent=root,
        )
        parts.append(sculpt_clay(rk, bevel_width=0.032, bevel_segments=1, subsurf=0, lump_amp=0.018, lump_freq=6.5, seed=seed * 60 + ri, uv_scale=0.55))

    join_objects(parts, f"{slug}Mesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset(slug, all_objs)


def build_wall_broken_corner():
    clear_scene()
    m = make_mats()
    rng = random.Random(95)
    root = make_empty("Root")
    parts = [
        # Cracked plinth matching wall_corner.glb 0.86 x 0.86 footprint
        sculpt_clay(add_prim("Plinth", 'box', loc=(0, 0, 0.16), rot=(0.02, -0.02, 0.03), size=(0.86, 0.86, 0.32), mat=m["wall_stone_alt"], parent=root), bevel_width=0.04, bevel_segments=1, subsurf=0, lump_amp=0.018, seed=950),
        # Exposed mortar stump
        sculpt_clay(add_prim("MortarCore", 'box', loc=(-0.03, -0.03, 0.56), rot=(0.04, -0.05, 0.12), size=(0.56, 0.56, 0.54), mat=m["mortar"], parent=root), bevel_width=0.028, bevel_segments=1, subsurf=0, lump_amp=0.016, seed=951),
        # Fractured diagonal upper masonry blocks sheared by blast (~1.16m max height)
        sculpt_clay(add_prim("ShearA", 'box', loc=(-0.10, -0.08, 0.62), rot=(0.06, -0.10, 0.18), size=(0.58, 0.52, 0.44), mat=m["wall_stone"], parent=root), bevel_width=0.04, bevel_segments=1, subsurf=0, lump_amp=0.020, seed=952),
        sculpt_clay(add_prim("ShearB", 'box', loc=(-0.14, -0.12, 0.96), rot=(-0.10, -0.16, 0.32), size=(0.44, 0.40, 0.36), mat=m["wall_charred"], parent=root), bevel_width=0.036, bevel_segments=1, subsurf=0, lump_amp=0.020, seed=953),
        sculpt_clay(add_prim("ShearC", 'box', loc=(0.18, 0.16, 0.48), rot=(0.14, 0.18, -0.22), size=(0.38, 0.36, 0.30), mat=m["wall_charred"], parent=root), bevel_width=0.034, bevel_segments=1, subsurf=0, lump_amp=0.018, seed=954),
        # Tiny tucked ember fissure inside sheared corner
        sculpt_clay(add_prim("CornerEmber", 'box', loc=(0.08, 0.06, 0.52), rot=(0.12, -0.26, 0.58), size=(0.24, 0.06, 0.07), mat=m["glow_crack"], parent=root), subsurf=0, lump_amp=0.010, lump_freq=8.5, seed=955),
    ]
    for ri, (rx, ry, rz, rsz, rmat) in enumerate([
        (0.36, -0.34, 0.10, (0.24, 0.22, 0.16), m["wall_charred"]),
        (-0.38, 0.30, 0.09, (0.22, 0.20, 0.15), m["wall_stone_alt"]),
        (0.34, 0.36, 0.11, (0.26, 0.20, 0.17), m["wall_stone"]),
    ]):
        parts.append(sculpt_clay(add_prim(f"CRubble_{ri}", 'box', loc=(rx, ry, rz), rot=(rng.uniform(-0.24, 0.24), rng.uniform(-0.24, 0.24), rng.uniform(-0.5, 0.5)), size=rsz, mat=rmat, parent=root), bevel_width=0.03, bevel_segments=1, subsurf=0, lump_amp=0.016, lump_freq=6.5, seed=960 + ri))
    join_objects(parts, "WallBrokenCornerMesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("wall_broken_corner", all_objs)


def build_wall_arch():
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    parts = []
    # Side jambs (leaving wide 1.16m clear walkable opening!)
    for s in (-1, 1):
        parts.append(sculpt_clay(add_prim(f"JambPlinth_{s}", 'box', loc=(s * 0.78, 0, 0.14), size=(0.52, 0.78, 0.28), mat=m["wall_stone_alt"], parent=root), bevel_width=0.036, subsurf=0, lump_amp=0.013, seed=38 + s))
        parts.append(sculpt_clay(add_prim(f"JambBase_{s}", 'box', loc=(s * 0.78, 0, 0.96), size=(0.44, 0.70, 1.66), mat=m["wall_stone"], parent=root), bevel_width=0.045, subsurf=0, lump_amp=0.018, seed=40 + s))
        parts.append(sculpt_clay(add_prim(f"JambCap_{s}", 'box', loc=(s * 0.76, 0, 1.80), size=(0.54, 0.80, 0.19), mat=m["wall_stone_alt"], parent=root), bevel_width=0.035, subsurf=0, lump_amp=0.014, seed=42 + s))
    # Arch voussoir stones curving over doorway + carved iron keystone crest medallion
    n_arch = 7
    for i in range(n_arch):
        t = i / (n_arch - 1)
        ang = math.pi * (0.12 + 0.76 * t)
        rx = math.cos(ang) * 0.72
        rz = 1.84 + math.sin(ang) * 0.62
        is_key = (i == n_arch // 2)
        sz = (0.32, 0.78, 0.44) if is_key else (0.30, 0.70, 0.34)
        stone = add_prim(f"Voussoir_{i}", 'box', loc=(rx, 0, rz), rot=(0, math.pi * 0.5 - ang, 0), size=sz, mat=m["wall_stone_alt"] if is_key else m["wall_stone"], parent=root)
        parts.append(sculpt_clay(stone, bevel_width=0.04, subsurf=0, lump_amp=0.015, seed=50 + i))
        if is_key:
            for side_y in (-0.40, 0.40):
                parts.append(sculpt_clay(add_prim(f"KeyCrest_{side_y}", 'cylinder', loc=(rx, side_y, rz + 0.02), rot=(math.pi * 0.5, 0, 0), r1=0.095, r2=0.085, depth=0.04, segments=8, mat=m["iron"], parent=root), bevel_width=0.008, bevel_segments=1, subsurf=0, lump_amp=0.003, seed=59))
    parts.append(sculpt_clay(add_prim("ArchMoss", 'sphere', loc=(-0.58, -0.34, 1.92), scale=(0.14, 0.09, 0.055), u_seg=8, v_seg=6, mat=m["moss"], parent=root), subsurf=0, lump_amp=0.010, lump_freq=10.0, seed=58))
    join_objects(parts, "WallArchMesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("wall_arch", all_objs)


def build_pillar(slug, is_keystone=False):
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    mat_main = m["breach_stone"] if is_keystone else m["wall_stone"]
    mat_alt = m["breach_stone"] if is_keystone else m["wall_stone_alt"]
    parts = [
        sculpt_clay(add_prim("Base", 'box', loc=(0, 0, 0.18), size=(0.86 if is_keystone else 0.78, 0.86 if is_keystone else 0.78, 0.36), mat=mat_alt, parent=root), bevel_width=0.04, subsurf=0, lump_amp=0.016, seed=60),
        sculpt_clay(add_prim("Shaft", 'cylinder', loc=(0, 0, 1.38), r1=0.34 if is_keystone else 0.31, r2=0.30 if is_keystone else 0.28, depth=2.12, segments=10, mat=mat_main, parent=root), subsurf=0, lump_amp=0.020, lump_freq=4.5, seed=61),
        sculpt_clay(add_prim("Capital", 'box', loc=(0, 0, 2.55), size=(0.88 if is_keystone else 0.80, 0.88 if is_keystone else 0.80, 0.26), mat=mat_alt, parent=root), bevel_width=0.04, subsurf=0, lump_amp=0.016, seed=62),
    ]
    if is_keystone:
        # Unmistakable iron bands + forged corner bolts + glowing unstable amber/violet core crystal fissures
        for z in (0.78, 1.42, 2.02):
            parts.append(sculpt_clay(add_prim(f"Band_{z}", 'torus', loc=(0, 0, z), major=0.35, minor=0.042, major_seg=14, min_seg=8, mat=m["iron"], parent=root), subsurf=0, lump_amp=0.008, seed=64 + int(z * 10)))
            for bi in range(4):
                ang = bi * math.pi * 0.5 + 0.39
                parts.append(sculpt_clay(add_prim(f"KRivet_{z}_{bi}", 'sphere', loc=(math.cos(ang) * 0.39, math.sin(ang) * 0.39, z), radius=0.032, u_seg=7, v_seg=5, mat=m["iron"], parent=root), subsurf=0, lump_amp=0.002, seed=70 + bi))
        parts.append(sculpt_clay(add_prim("CoreAmber", 'box', loc=(0, 0, 1.12), rot=(0, 0, 0.3), size=(0.70, 0.14, 0.82), mat=m["glow_crack"], parent=root), subsurf=0, lump_amp=0.014, seed=68))
        parts.append(sculpt_clay(add_prim("CoreViolet", 'box', loc=(0, 0, 1.72), rot=(0, 0, -0.8), size=(0.68, 0.13, 0.72), mat=m["glow_violet"], parent=root), subsurf=0, lump_amp=0.014, seed=69))
    join_objects(parts, f"{slug}Mesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset(slug, all_objs)


def build_rubble():
    for slug, sz, seed in [("rubble_chunk_a", (0.46, 0.38, 0.32), 70), ("rubble_chunk_b", (0.36, 0.30, 0.24), 71)]:
        clear_scene()
        m = make_mats()
        root = make_empty("Root")
        sculpt_clay(add_prim("Chunk", 'box', loc=(0, 0, 0.2), rot=(0.18, 0.12, 0.25), size=sz, mat=m["wall_stone"], parent=root), bevel_width=0.045, subsurf=0, lump_amp=0.025, lump_freq=6.5, seed=seed)
        all_objs = list(bpy.context.scene.objects)
        ground_root(root, all_objs, mode='bottom', target_z=0.0)
        export_asset(slug, all_objs)

    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    sculpt_clay(add_prim("Beam", 'box', loc=(0, 0, 0.10), size=(1.04, 0.24, 0.18), mat=m["wood"], parent=root), bevel_width=0.028, subsurf=0, lump_amp=0.016, lump_freq=7.0, seed=72)
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0)
    export_asset("timber_beam", all_objs)


def build_exit_stairs():
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    parts = [
        # Outer rim curb framing glowing descent portal
        sculpt_clay(add_prim("RimBase", 'box', loc=(0, 0, 0.10), size=(1.94, 1.94, 0.20), mat=m["wall_stone_alt"], parent=root), bevel_width=0.03, subsurf=0, lump_amp=0.012, seed=80),
        # Stepped clay stairs stepping inward toward glowing portal
        sculpt_clay(add_prim("Step1", 'box', loc=(0, -0.58, 0.22), size=(1.36, 0.42, 0.16), mat=m["flagstone"], parent=root), bevel_width=0.025, subsurf=0, lump_amp=0.010, seed=81),
        sculpt_clay(add_prim("Step2", 'box', loc=(0, -0.22, 0.18), size=(1.26, 0.36, 0.12), mat=m["flagstone_alt"], parent=root), bevel_width=0.02, subsurf=0, lump_amp=0.008, seed=82),
        # Glowing turquoise descent portal well
        sculpt_clay(add_prim("PortalWell", 'cylinder', loc=(0, 0.22, 0.20), r1=0.66, r2=0.66, depth=0.08, segments=18, mat=m["portal_teal"], parent=root), subsurf=0, lump_amp=0.006, seed=83),
    ]
    # Crooked stone portal arch flanking the stairs
    for s in (-1, 1):
        parts.append(sculpt_clay(add_prim(f"Pillar_{s}", 'box', loc=(s * 0.72, 0.45, 0.98), size=(0.34, 0.38, 1.76), mat=m["wall_stone"], parent=root), bevel_width=0.035, subsurf=0, lump_amp=0.016, seed=84 + s))
    for i in range(5):
        t = i / 4.0
        ang = math.pi * (0.14 + 0.72 * t)
        rx = math.cos(ang) * 0.68
        rz = 1.66 + math.sin(ang) * 0.48
        parts.append(sculpt_clay(add_prim(f"TopArch_{i}", 'box', loc=(rx, 0.45, rz), rot=(0, math.pi * 0.5 - ang, 0), size=(0.28, 0.42, 0.28), mat=m["wall_stone_alt"], parent=root), bevel_width=0.03, subsurf=0, lump_amp=0.012, seed=86 + i))
    join_objects(parts, "ExitStairsMesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("exit_stairs", all_objs)


def build_wall_half():
    """Authentic chunky 2-course cutaway half-wall (2.00m x ~0.62m x ~1.06m, <= 900 tris)."""
    clear_scene()
    m = make_mats()
    rng = random.Random(17)
    root = make_empty("Root")
    parts = [
        # Recessed dark clay mortar core matching wall_solid width/depth
        sculpt_clay(add_prim("Core", 'box', loc=(0, 0, 0.46), size=(1.94, 0.44, 0.90), mat=m["mortar"], parent=root), bevel_width=0.018, bevel_segments=1, subsurf=0, lump_amp=0.007, seed=17),
    ]
    # 2 full-size staggered masonry courses (zero brick squashing!)
    ch = 0.44
    stone_mats = [m["wall_stone"], m["wall_stone_alt"], m["wall_stone_warm"]]
    for r in range(2):
        zc = 0.22 + r * ch
        n_blocks = 3 if r % 2 == 0 else 4
        bw = 2.0 / n_blocks
        for c in range(n_blocks):
            xc = -1.0 + bw * (c + 0.5)
            mat = stone_mats[(r * 2 + c) % 3]
            blk = add_prim(f"HBlk_{r}_{c}", 'box', loc=(xc, rng.uniform(-0.015, 0.015), zc), size=(bw - 0.05, 0.56 + rng.uniform(-0.02, 0.03), ch - 0.042), mat=mat, parent=root)
            parts.append(sculpt_clay(blk, bevel_width=0.036, bevel_segments=1, subsurf=0, lump_amp=0.012, lump_freq=4.8, seed=170 + r * 7 + c, uv_scale=0.55))
    # Split beveled coping cap stones crowning the half-wall cleanly (~1.06m total height)
    for ci, (cx, cw, ch_off) in enumerate([(-0.67, 0.66, 0.0), (0.0, 0.64, 0.010), (0.67, 0.66, -0.006)]):
        parts.append(sculpt_clay(add_prim(f"HCap_{ci}", 'box', loc=(cx, rng.uniform(-0.012, 0.012), 0.96 + ch_off), size=(cw, 0.62, 0.14), mat=m["wall_stone_alt"] if ci != 1 else m["wall_stone"], parent=root), bevel_width=0.028, bevel_segments=1, subsurf=0, lump_amp=0.011, lump_freq=5.0, seed=185 + ci, uv_scale=0.55))
    join_objects(parts, "WallHalfMesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("wall_half", all_objs)


def build_void_cap():
    """Sculpted subterranean dark earth/bedrock cutaway fill (2.00 x 2.00 x ~0.96m, <= 700 tris)."""
    clear_scene()
    m = make_mats()
    rng = random.Random(29)
    root = make_empty("Root")
    parts = [
        # Chunky matte dark earth bedrock block filling enclosed WFC void pockets
        sculpt_clay(add_prim("BedrockMain", 'box', loc=(0, 0, 0.44), size=(1.98, 1.98, 0.88), mat=m["void_earth"], parent=root), bevel_width=0.045, bevel_segments=1, subsurf=0, lump_amp=0.028, lump_freq=3.2, seed=290, uv_scale=0.50),
        # Subtle undulating upper earth crust layer
        sculpt_clay(add_prim("CrustA", 'box', loc=(-0.38, -0.34, 0.86), rot=(0.02, -0.03, 0.08), size=(1.08, 1.04, 0.14), mat=m["void_earth"], parent=root), bevel_width=0.036, bevel_segments=1, subsurf=0, lump_amp=0.022, lump_freq=4.2, seed=291, uv_scale=0.55),
        sculpt_clay(add_prim("CrustB", 'box', loc=(0.42, 0.36, 0.85), rot=(-0.03, 0.02, -0.10), size=(1.02, 1.08, 0.15), mat=m["void_earth"], parent=root), bevel_width=0.036, bevel_segments=1, subsurf=0, lump_amp=0.022, lump_freq=4.5, seed=292, uv_scale=0.55),
    ]
    # Embedded dark stone nodules so enclosed pockets read as carved earth/rock, not flat boxes
    nodules = [
        ((-0.52, 0.46, 0.88), (0.46, 0.38, 0.16), 293),
        ((0.48, -0.44, 0.87), (0.44, 0.36, 0.15), 294),
        ((0.02, 0.04, 0.90), (0.48, 0.40, 0.13), 295),
    ]
    for i, (loc, sz, sd) in enumerate(nodules):
        parts.append(sculpt_clay(add_prim(f"Rock_{i}", 'box', loc=loc, rot=(rng.uniform(-0.08, 0.08), rng.uniform(-0.08, 0.08), rng.uniform(-0.4, 0.4)), size=sz, mat=m["wall_charred"], parent=root), bevel_width=0.040, bevel_segments=1, subsurf=0, lump_amp=0.020, lump_freq=5.5, seed=sd, uv_scale=0.55))
    join_objects(parts, "VoidCapMesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("void_cap", all_objs)


if __name__ == "__main__":
    only = set()
    if "--" in sys.argv:
        args = sys.argv[sys.argv.index("--") + 1:]
        for a in args:
            only.add(a.strip())
    builders = {
        "floor_tile_a": lambda: build_floor_tile("floor_tile_a", seed=1, cracked=False),
        "floor_tile_b": lambda: build_floor_tile("floor_tile_b", seed=2, cracked=False),
        "floor_cracked": lambda: build_floor_tile("floor_cracked", seed=3, cracked=True),
        "wall_solid": build_wall_solid,
        "wall_half": build_wall_half,
        "wall_cracked": build_wall_cracked,
        "wall_corner": build_wall_corner,
        "wall_broken_a": lambda: build_wall_broken("wall_broken_a", seed=91, variant=0),
        "wall_broken_b": lambda: build_wall_broken("wall_broken_b", seed=92, variant=1),
        "wall_broken_corner": build_wall_broken_corner,
        "wall_arch": build_wall_arch,
        "void_cap": build_void_cap,
        "pillar_solid": lambda: build_pillar("pillar_solid", is_keystone=False),
        "pillar_keystone": lambda: build_pillar("pillar_keystone", is_keystone=True),
        "rubble": build_rubble,
        "exit_stairs": build_exit_stairs,
    }
    for k, fn in builders.items():
        if not only or k in only:
            fn()
