"""
Modular Claymation Special Rooms GLB builder (Rooms 1-8).
Supports `-- --room <id>` to rebuild a single room in ~3 seconds, or omit to build all.
Follows Shared Coordinate Contract: 1 unit = 1m, forward = -Y (+Z Three.js), up = +Z (+Y Three.js),
standing assets min_z == 0.0, centered XY.
"""
import argparse
import math
import os
import random
import sys
import bpy
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from common_clay import (
    clear_scene, add_prim, make_empty, make_clay_material,
    sculpt_clay, join_objects, ground_root, export_asset,
)


def make_mats():
    return {
        "terracotta": make_clay_material("mat_terracotta", (0.62, 0.27, 0.14), roughness=0.80),
        "terracotta_dark": make_clay_material("mat_terracotta_dark", (0.40, 0.16, 0.09), roughness=0.85),
        "charred": make_clay_material("mat_wall_charred", (0.18, 0.16, 0.17), roughness=0.93),
        "stone": make_clay_material("mat_floor_stone", (0.42, 0.44, 0.48), roughness=0.88),
        "stone_alt": make_clay_material("mat_wall_stone_alt", (0.36, 0.32, 0.29), roughness=0.90),
        "mortar": make_clay_material("mat_mortar", (0.10, 0.09, 0.11), roughness=0.96),
        "iron": make_clay_material("mat_iron_arch", (0.15, 0.15, 0.18), roughness=0.58, metallic=0.42),
        "brass": make_clay_material("mat_brass", (0.84, 0.60, 0.20), roughness=0.34, metallic=0.72),
        "wood": make_clay_material("mat_timber", (0.32, 0.20, 0.11), roughness=0.84),
        "leather": make_clay_material("mat_leather", (0.52, 0.33, 0.18), roughness=0.88),
        "ochre": make_clay_material("mat_ochre", (0.62, 0.44, 0.24), roughness=0.88),
        "glow": make_clay_material("mat_crack_glow", (1.0, 0.48, 0.08), roughness=0.28, emission_color=(1.0, 0.44, 0.06), emission_strength=2.3),
        "flame_core": make_clay_material("mat_flame_core", (1.0, 0.78, 0.24), roughness=0.25, emission_color=(1.0, 0.72, 0.18), emission_strength=2.2),
        "portal_teal": make_clay_material("mat_portal_teal", (0.18, 0.88, 0.82), roughness=0.20, coat=0.85, emission_color=(0.18, 0.88, 0.80), emission_strength=1.9),
        "moss": make_clay_material("mat_moss", (0.14, 0.24, 0.08), roughness=0.96),
        "twine": make_clay_material("mat_twine", (0.70, 0.62, 0.44), roughness=0.92),
        "keg_red": make_clay_material("mat_keg_red", (0.48, 0.13, 0.09), roughness=0.84),
        "burlap": make_clay_material("mat_burlap", (0.62, 0.49, 0.31), roughness=0.94),
        "moss_bud": make_clay_material("mat_reagent_moss_bud", (0.14, 0.78, 0.44), roughness=0.26, coat=0.68, emission_color=(0.18, 0.86, 0.48), emission_strength=0.95),
        "reagent_aether": make_clay_material("mat_reagent_aether", (0.58, 0.06, 0.42), roughness=0.14, coat=0.95, emission_color=(0.74, 0.08, 0.54), emission_strength=1.10),
        "cloche_glass": make_clay_material("mat_goggle_lens", (0.52, 0.82, 0.80), roughness=0.08, coat=1.0),
        "gold": make_clay_material("mat_gold", (0.94, 0.72, 0.16), roughness=0.28, metallic=0.82),
        "ruby": make_clay_material("mat_gem_ruby", (0.88, 0.14, 0.26), roughness=0.18, coat=0.75, emission_color=(0.86, 0.14, 0.26), emission_strength=0.85),
        "pentagram_stone": make_clay_material("mat_pentagram_stone", (0.14, 0.13, 0.17), roughness=0.84),
        "crack_violet": make_clay_material("mat_crack_violet", (0.76, 0.24, 1.0), roughness=0.26, emission_color=(0.74, 0.22, 1.0), emission_strength=2.3),
        "paper": make_clay_material("mat_scroll_paper", (0.78, 0.68, 0.48), roughness=0.92),
    }


def build_kiln_furnace():
    """Oversized domed terracotta beehive kiln (~1.65 x 1.65 x 2.15m, <= 3200 tris) with named 'CoalCore' mesh."""
    clear_scene()
    m = make_mats()
    rng = random.Random(1101)
    root = make_empty("Root")

    parts = [
        # Chunky octagonal charred stone hearth plinth
        sculpt_clay(add_prim("HearthPlinth", 'cylinder', loc=(0, 0, 0.11), r1=0.82, r2=0.78, depth=0.22, segments=12, mat=m["charred"], parent=root), bevel_width=0.032, bevel_segments=1, subsurf=0, lump_amp=0.014, lump_freq=4.5, seed=1101),
        # Domed beehive kiln shell body
        sculpt_clay(add_prim("KilnDome", 'lathe', loc=(0, 0, 0.20), profile=[
            (0.72, 0.0), (0.76, 0.24), (0.74, 0.56), (0.64, 0.90),
            (0.46, 1.18), (0.28, 1.36), (0.22, 1.46)
        ], segments=14, cap_bottom=True, cap_top=True, mat=m["terracotta"], parent=root), subsurf=0, lump_amp=0.018, lump_freq=4.8, seed=1102),
        # Forged iron tension bands wrapping the beehive dome (placed cleanly above the hearth arch!)
        sculpt_clay(add_prim("BandLow", 'torus', loc=(0, 0, 0.72), major=0.755, minor=0.036, major_seg=14, min_seg=6, mat=m["iron"], parent=root), subsurf=0, lump_amp=0.004, seed=1103),
        sculpt_clay(add_prim("BandMid", 'torus', loc=(0, 0, 1.04), major=0.665, minor=0.034, major_seg=14, min_seg=6, mat=m["iron"], parent=root), subsurf=0, lump_amp=0.004, seed=1104),
        sculpt_clay(add_prim("BandTop", 'torus', loc=(0, 0, 1.32), major=0.520, minor=0.030, major_seg=14, min_seg=6, mat=m["iron"], parent=root), subsurf=0, lump_amp=0.004, seed=1105),
        # Tall forged iron flue chimney stack + flared damper collar + brass rim
        sculpt_clay(add_prim("FlueStack", 'cylinder', loc=(0, 0.06, 1.84), r1=0.22, r2=0.17, depth=0.62, segments=10, mat=m["iron"], parent=root), subsurf=0, lump_amp=0.008, seed=1106),
        sculpt_clay(add_prim("FlueCollar", 'torus', loc=(0, 0.06, 1.56), major=0.23, minor=0.032, major_seg=12, min_seg=6, mat=m["charred"], parent=root), subsurf=0, lump_amp=0.004, seed=1107),
        sculpt_clay(add_prim("FlueRim", 'torus', loc=(0, 0.06, 2.14), major=0.185, minor=0.028, major_seg=12, min_seg=6, mat=m["brass"], parent=root), subsurf=0, lump_amp=0.003, seed=1108),
    ]

    # Chunky beveled terracotta clay bricks wrapping lower front arch framing the hearth opening (-Y forward)
    arch_bricks = 7
    for i in range(arch_bricks):
        t = i / (arch_bricks - 1)
        ang = math.pi * (0.08 + 0.84 * t)
        bx = math.cos(ang) * 0.38
        bz = 0.34 + math.sin(ang) * 0.36
        mat = m["terracotta_dark"] if i % 2 == 0 else m["charred"]
        parts.append(sculpt_clay(add_prim(f"ArchBrick_{i}", 'box', loc=(bx, -0.68, bz), rot=(0, math.pi * 0.5 - ang, 0), size=(0.18, 0.24, 0.14), mat=mat, parent=root), bevel_width=0.020, bevel_segments=1, subsurf=0, lump_amp=0.008, seed=1110 + i))
    # Dark soot arch tunnel backing + short hearth loading lip
    parts.append(sculpt_clay(add_prim("HearthLip", 'box', loc=(0, -0.78, 0.20), size=(0.82, 0.32, 0.12), mat=m["charred"], parent=root), bevel_width=0.022, bevel_segments=1, subsurf=0, lump_amp=0.008, seed=1118))
    parts.append(sculpt_clay(add_prim("ArchRecess", 'cylinder', loc=(0, -0.64, 0.42), rot=(math.pi * 0.5, 0, 0), r1=0.30, r2=0.30, depth=0.16, segments=10, mat=m["mortar"], parent=root), subsurf=0, lump_amp=0.005, seed=1119))

    # Scatter a few embossed masonry clay bricks along dome sides for rich silhouette texture
    for bi in range(6):
        ang = bi * (2.0 * math.pi / 6.0) + 0.52
        if math.sin(ang) < -0.55:
            continue
        bx, by = math.cos(ang) * 0.72, math.sin(ang) * 0.72
        bz = 0.62 if bi % 2 == 0 else 1.02
        parts.append(sculpt_clay(add_prim(f"KilnBrick_{bi}", 'box', loc=(bx * (0.94 if bz > 0.9 else 1.0), by * (0.94 if bz > 0.9 else 1.0), bz), rot=(0, 0, ang), size=(0.12, 0.28, 0.16), mat=m["terracotta_dark"], parent=root), bevel_width=0.018, bevel_segments=1, subsurf=0, lump_amp=0.008, seed=1122 + bi))

    # Wooden leather bellows strapped onto the right side (+X) pumping air into the kiln
    parts.append(sculpt_clay(add_prim("BellowsNozzle", 'cylinder', loc=(0.66, -0.18, 0.34), rot=(0, math.pi * 0.5 - 0.18, 0.25), r1=0.045, r2=0.068, depth=0.28, segments=8, mat=m["iron"], parent=root), subsurf=0, lump_amp=0.004, seed=1130))
    parts.append(sculpt_clay(add_prim("BellowsBag", 'box', loc=(0.86, -0.12, 0.44), rot=(0.10, -0.45, 0.22), size=(0.30, 0.28, 0.20), mat=m["leather"], parent=root), bevel_width=0.032, bevel_segments=1, subsurf=0, lump_amp=0.012, seed=1131))
    parts.append(sculpt_clay(add_prim("BellowsPaddleTop", 'box', loc=(0.90, -0.12, 0.56), rot=(0.10, -0.58, 0.22), size=(0.36, 0.30, 0.055), mat=m["wood"], parent=root), bevel_width=0.010, bevel_segments=1, subsurf=0, lump_amp=0.005, seed=1132))
    parts.append(sculpt_clay(add_prim("BellowsPaddleBot", 'box', loc=(0.82, -0.12, 0.32), rot=(0.10, -0.32, 0.22), size=(0.36, 0.30, 0.055), mat=m["wood"], parent=root), bevel_width=0.010, bevel_segments=1, subsurf=0, lump_amp=0.005, seed=1133))
    parts.append(sculpt_clay(add_prim("BellowsHandle", 'cylinder', loc=(1.04, -0.10, 0.64), rot=(0, 0.98, 0.22), r1=0.030, r2=0.026, depth=0.22, segments=6, mat=m["wood"], parent=root), subsurf=0, lump_amp=0.003, seed=1134))

    join_objects(parts, "KilnFurnaceBodyMesh")

    # Separate named CoalCore mesh for pulsing ember animation in Three.js!
    coal_parts = [
        sculpt_clay(add_prim("CoalBed", 'sphere', loc=(0, -0.66, 0.36), scale=(0.24, 0.14, 0.13), u_seg=10, v_seg=7, mat=m["glow"], parent=root), subsurf=0, lump_amp=0.014, lump_freq=9.5, seed=1140),
        sculpt_clay(add_prim("CoalEmberA", 'icosphere', loc=(-0.10, -0.71, 0.39), sub=1, radius=0.072, mat=m["flame_core"], parent=root), subsurf=0, lump_amp=0.010, seed=1141),
        sculpt_clay(add_prim("CoalEmberB", 'icosphere', loc=(0.11, -0.70, 0.38), sub=1, radius=0.068, mat=m["flame_core"], parent=root), subsurf=0, lump_amp=0.010, seed=1142),
        sculpt_clay(add_prim("CoalEmberC", 'icosphere', loc=(0.0, -0.72, 0.44), sub=1, radius=0.078, mat=m["glow"], parent=root), subsurf=0, lump_amp=0.012, seed=1143),
    ]
    join_objects(coal_parts, "CoalCore")

    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("kiln_furnace", all_objs)


def build_clay_crucible():
    """Squat bubbling stone/iron crucible vat (~0.88 x 0.88 x 0.82m, <= 1800 tris) with named 'MoltenGlaze' mesh."""
    clear_scene()
    m = make_mats()
    root = make_empty("Root")

    parts = [
        # Heavy stone base ring with 4 squat stubby legs
        sculpt_clay(add_prim("CrucibleBase", 'cylinder', loc=(0, 0, 0.08), r1=0.40, r2=0.38, depth=0.16, segments=12, mat=m["charred"], parent=root), bevel_width=0.022, bevel_segments=1, subsurf=0, lump_amp=0.010, seed=1150),
        # Squat rounded iron/stone cauldron vat belly
        sculpt_clay(add_prim("VatBody", 'lathe', loc=(0, 0, 0.14), profile=[
            (0.32, 0.0), (0.43, 0.16), (0.44, 0.36), (0.39, 0.54), (0.43, 0.62), (0.35, 0.64), (0.32, 0.50), (0.14, 0.40)
        ], segments=14, cap_bottom=True, cap_top=True, mat=m["iron"], parent=root), subsurf=0, lump_amp=0.012, lump_freq=5.5, seed=1151),
        # Forged brass collar hoop & twin chunky side lifting lugs
        sculpt_clay(add_prim("VatHoop", 'torus', loc=(0, 0, 0.46), major=0.435, minor=0.028, major_seg=14, min_seg=6, mat=m["brass"], parent=root), subsurf=0, lump_amp=0.004, seed=1152),
        sculpt_clay(add_prim("VatLip", 'torus', loc=(0, 0, 0.74), major=0.395, minor=0.036, major_seg=14, min_seg=6, mat=m["stone_alt"], parent=root), subsurf=0, lump_amp=0.006, seed=1153),
    ]
    for s in (-1, 1):
        parts.append(sculpt_clay(add_prim(f"Lug_{s}", 'torus', loc=(s * 0.44, 0, 0.56), rot=(0, math.pi * 0.5, 0), major=0.088, minor=0.024, major_seg=10, min_seg=5, mat=m["iron"], parent=root), subsurf=0, lump_amp=0.003, seed=1155 + s))
    join_objects(parts, "ClayCrucibleBodyMesh")

    # Named MoltenGlaze mesh overflowing the lip with bubbling glaze drips!
    glaze_parts = [
        sculpt_clay(add_prim("GlazePool", 'cylinder', loc=(0, 0, 0.72), r1=0.35, r2=0.36, depth=0.08, segments=14, mat=m["glow"], parent=root), subsurf=0, lump_amp=0.012, lump_freq=6.5, seed=1160),
        sculpt_clay(add_prim("GlazeBubbleA", 'sphere', loc=(-0.12, -0.06, 0.78), radius=0.082, u_seg=10, v_seg=7, mat=m["flame_core"], parent=root), subsurf=0, lump_amp=0.006, seed=1161),
        sculpt_clay(add_prim("GlazeBubbleB", 'sphere', loc=(0.14, 0.08, 0.77), radius=0.064, u_seg=9, v_seg=6, mat=m["flame_core"], parent=root), subsurf=0, lump_amp=0.005, seed=1162),
        sculpt_clay(add_prim("GlazeBubbleC", 'sphere', loc=(0.02, -0.18, 0.765), radius=0.048, u_seg=8, v_seg=6, mat=m["glow"], parent=root), subsurf=0, lump_amp=0.004, seed=1163),
        # Overflowing molten glaze drips creeping down outer stone lip
        sculpt_clay(add_prim("GlazeDripA", 'sphere', loc=(0.06, -0.40, 0.67), scale=(0.065, 0.042, 0.13), u_seg=8, v_seg=6, mat=m["glow"], parent=root), subsurf=0, lump_amp=0.006, seed=1164),
        sculpt_clay(add_prim("GlazeDripB", 'sphere', loc=(-0.22, -0.34, 0.69), scale=(0.052, 0.036, 0.10), u_seg=8, v_seg=6, mat=m["glow"], parent=root), subsurf=0, lump_amp=0.005, seed=1165),
    ]
    join_objects(glaze_parts, "MoltenGlaze")

    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("clay_crucible", all_objs)


def build_drying_rack():
    """Wooden workshop shelf (~1.25 x 0.56 x 1.25m, <= 1800 tris) holding unfired clay flasks, pots & molds."""
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    parts = []

    # 4 sturdy upright corner posts
    for sx in (-0.56, 0.56):
        for sy in (-0.22, 0.22):
            parts.append(sculpt_clay(add_prim(f"Post_{sx}_{sy}", 'box', loc=(sx, sy, 0.62), size=(0.088, 0.088, 1.24), mat=m["wood"], parent=root), bevel_width=0.014, bevel_segments=1, subsurf=0, lump_amp=0.005, seed=1170))
    # 3 wooden plank shelves + diagonal back brace
    for si, sz in enumerate((0.18, 0.62, 1.06)):
        parts.append(sculpt_clay(add_prim(f"Shelf_{si}", 'box', loc=(0, 0, sz), size=(1.24, 0.54, 0.064), mat=m["wood"], parent=root), bevel_width=0.014, bevel_segments=1, subsurf=0, lump_amp=0.006, seed=1172 + si))
    parts.append(sculpt_clay(add_prim("BackBrace", 'box', loc=(0, 0.24, 0.62), rot=(0, 0.72, 0), size=(1.32, 0.044, 0.065), mat=m["wood"], parent=root), bevel_width=0.008, bevel_segments=1, subsurf=0, lump_amp=0.004, seed=1176))

    # Row of unfired clay flasks, pots & stone molds across all 3 shelves
    # Bottom shelf (z top ~0.21): large unfired ochre/stone pots & mold block
    parts.append(sculpt_clay(add_prim("PotBigA", 'lathe', loc=(-0.34, 0.0, 0.21), profile=[
        (0.09, 0.0), (0.145, 0.12), (0.12, 0.25), (0.075, 0.30), (0.095, 0.34)
    ], segments=10, cap_bottom=True, cap_top=True, mat=m["ochre"], parent=root), subsurf=0, lump_amp=0.006, seed=1180))
    parts.append(sculpt_clay(add_prim("PotBigB", 'lathe', loc=(0.04, 0.02, 0.21), profile=[
        (0.10, 0.0), (0.155, 0.10), (0.135, 0.21), (0.11, 0.26)
    ], segments=10, cap_bottom=True, cap_top=True, mat=m["stone"], parent=root), subsurf=0, lump_amp=0.006, seed=1181))
    parts.append(sculpt_clay(add_prim("MoldBlock", 'box', loc=(0.36, -0.02, 0.30), size=(0.24, 0.26, 0.18), mat=m["stone"], parent=root), bevel_width=0.018, bevel_segments=1, subsurf=0, lump_amp=0.005, seed=1182))

    # Middle shelf (z top ~0.65): 4 unfired terracotta/ochre round flasks
    for i, (fx, fm, sc) in enumerate([(-0.40, m["terracotta"], 1.0), (-0.14, m["ochre"], 0.88), (0.14, m["terracotta"], 0.94), (0.39, m["stone"], 0.86)]):
        parts.append(sculpt_clay(add_prim(f"MidFlask_{i}", 'lathe', loc=(fx, (i % 2 - 0.5) * 0.06, 0.65), profile=[
            (0.06 * sc, 0.0), (0.10 * sc, 0.09 * sc), (0.085 * sc, 0.18 * sc), (0.038 * sc, 0.25 * sc), (0.052 * sc, 0.29 * sc)
        ], segments=9, cap_bottom=True, cap_top=True, mat=fm, parent=root), subsurf=0, lump_amp=0.004, seed=1184 + i))

    # Top shelf (z top ~1.09): 3 drying clay bowls/jars
    for i, (tx, tm) in enumerate([(-0.34, m["ochre"]), (0.0, m["terracotta"]), (0.34, m["ochre"])]):
        parts.append(sculpt_clay(add_prim(f"TopJar_{i}", 'lathe', loc=(tx, 0.0, 1.09), profile=[
            (0.075, 0.0), (0.115, 0.06), (0.105, 0.14), (0.085, 0.16)
        ], segments=10, cap_bottom=True, cap_top=True, mat=tm, parent=root), subsurf=0, lump_amp=0.004, seed=1190 + i))

    join_objects(parts, "DryingRackMesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("drying_rack", all_objs)


def build_wishing_well():
    """Circular mossy stone wishing well (~1.48 x 1.48 x 2.18m, <= 2800 tris) with named 'WellWater' disc."""
    clear_scene()
    m = make_mats()
    rng = random.Random(1201)
    root = make_empty("Root")
    parts = [
        # Solid dark well base plinth + recessed dark shaft wall
        sculpt_clay(add_prim("WellBase", 'cylinder', loc=(0, 0, 0.06), r1=0.74, r2=0.72, depth=0.12, segments=14, mat=m["stone_alt"], parent=root), bevel_width=0.022, bevel_segments=1, subsurf=0, lump_amp=0.010, seed=1201),
        sculpt_clay(add_prim("WellShaft", 'cylinder', loc=(0, 0, 0.31), r1=0.62, r2=0.60, depth=0.46, segments=14, mat=m["mortar"], parent=root), subsurf=0, lump_amp=0.008, seed=1202),
    ]
    # 2 rings of chunky beveled curved masonry blocks around the circular well wall
    for course, zc in enumerate((0.28, 0.56)):
        n_blk = 10
        ang_off = course * (math.pi / n_blk)
        for i in range(n_blk):
            ang = i * (2.0 * math.pi / n_blk) + ang_off
            bx, by = math.cos(ang) * 0.62, math.sin(ang) * 0.62
            bm = m["stone"] if (i + course) % 2 == 0 else m["stone_alt"]
            parts.append(sculpt_clay(add_prim(f"WBlk_{course}_{i}", 'box', loc=(bx, by, zc), rot=(0, 0, ang), size=(0.24, 0.38, 0.25), mat=bm, parent=root), bevel_width=0.028, bevel_segments=1, subsurf=0, lump_amp=0.012, seed=1210 + course * 15 + i))
    # Coping stone rim torus + lush forest-olive moss cushions
    parts.append(sculpt_clay(add_prim("WellRim", 'torus', loc=(0, 0, 0.72), major=0.62, minor=0.085, major_seg=16, min_seg=6, mat=m["stone"], parent=root), subsurf=0, lump_amp=0.010, seed=1240))
    for mi, (mx, my, mz) in enumerate([(-0.56, -0.34, 0.74), (0.52, 0.38, 0.76), (-0.18, 0.62, 0.73), (0.44, -0.44, 0.20)]):
        parts.append(sculpt_clay(add_prim(f"WellMoss_{mi}", 'sphere', loc=(mx, my, mz), scale=(0.16, 0.13, 0.068), u_seg=8, v_seg=5, mat=m["moss"], parent=root), subsurf=0, lump_amp=0.014, lump_freq=9.5, seed=1242 + mi))

    # Two crooked timber roof posts + crossbeams
    for s in (-1, 1):
        tilt = 0.04 * s
        parts.append(sculpt_clay(add_prim(f"Post_{s}", 'box', loc=(s * 0.66, 0.0, 1.24), rot=(0.03 * s, tilt, 0), size=(0.11, 0.11, 1.12), mat=m["wood"], parent=root), bevel_width=0.015, bevel_segments=1, subsurf=0, lump_amp=0.008, seed=1250 + s))
        parts.append(sculpt_clay(add_prim(f"PostCap_{s}", 'box', loc=(s * 0.66, 0.0, 0.76), size=(0.16, 0.16, 0.08), mat=m["iron"], parent=root), bevel_width=0.01, bevel_segments=1, subsurf=0, lump_amp=0.004, seed=1252 + s))

    # Hand-pitched terracotta shingle gable roof slopes + ridge beam + moss clump
    for s in (-1, 1):
        parts.append(sculpt_clay(add_prim(f"RoofSlope_{s}", 'box', loc=(0, s * 0.32, 1.94), rot=(s * -0.68, 0.02, 0), size=(1.54, 0.78, 0.12), mat=m["terracotta"] if s < 0 else m["terracotta_dark"], parent=root), bevel_width=0.024, bevel_segments=1, subsurf=0, lump_amp=0.014, lump_freq=5.5, seed=1256 + s))
        # Cute overlapping scalloped clay shingle rows standing proud of roof slope!
        for xi in (-0.48, 0.0, 0.48):
            parts.append(sculpt_clay(add_prim(f"Shingle_{s}_{xi}", 'box', loc=(xi, s * 0.46, 1.90), rot=(s * -0.68, rng.uniform(-0.04, 0.04), 0), size=(0.40, 0.32, 0.070), mat=m["terracotta_dark"] if s < 0 else m["terracotta"], parent=root), bevel_width=0.014, bevel_segments=1, subsurf=0, lump_amp=0.008, seed=1260 + int(xi * 10) + s))
    parts.append(sculpt_clay(add_prim("RoofRidge", 'cylinder', loc=(0, 0, 2.15), rot=(0, math.pi * 0.5, 0), r1=0.085, r2=0.085, depth=1.58, segments=8, mat=m["terracotta_dark"], parent=root), subsurf=0, lump_amp=0.010, seed=1270))
    parts.append(sculpt_clay(add_prim("RoofMoss", 'sphere', loc=(-0.38, -0.18, 2.08), scale=(0.20, 0.15, 0.07), u_seg=8, v_seg=5, mat=m["moss"], parent=root), subsurf=0, lump_amp=0.014, seed=1271))

    # Iron crank winch + coiled twine rope + hanging wooden bucket
    parts.append(sculpt_clay(add_prim("WinchAxle", 'cylinder', loc=(0, 0, 1.38), rot=(0, math.pi * 0.5, 0), r1=0.042, r2=0.042, depth=1.34, segments=8, mat=m["iron"], parent=root), subsurf=0, lump_amp=0.003, seed=1274))
    parts.append(sculpt_clay(add_prim("RopeSpool", 'cylinder', loc=(0, 0, 1.38), rot=(0, math.pi * 0.5, 0), r1=0.088, r2=0.088, depth=0.30, segments=10, mat=m["twine"], parent=root), subsurf=0, lump_amp=0.006, seed=1275))
    parts.append(sculpt_clay(add_prim("CrankArm", 'box', loc=(0.76, -0.09, 1.38), size=(0.045, 0.22, 0.055), mat=m["iron"], parent=root), bevel_width=0.008, bevel_segments=1, subsurf=0, lump_amp=0.002, seed=1276))
    parts.append(sculpt_clay(add_prim("CrankGrip", 'cylinder', loc=(0.82, -0.19, 1.38), rot=(0, math.pi * 0.5, 0), r1=0.028, r2=0.028, depth=0.14, segments=7, mat=m["wood"], parent=root), subsurf=0, lump_amp=0.002, seed=1277))
    parts.append(sculpt_clay(add_prim("HangRope", 'cylinder', loc=(0, 0, 1.14), r1=0.016, r2=0.016, depth=0.46, segments=6, mat=m["twine"], parent=root), subsurf=0, lump_amp=0.002, seed=1278))
    parts.append(sculpt_clay(add_prim("Bucket", 'lathe', loc=(0, 0, 0.80), profile=[
        (0.11, 0.0), (0.145, 0.20), (0.155, 0.22), (0.13, 0.22), (0.115, 0.16)
    ], segments=10, cap_bottom=True, cap_top=True, mat=m["wood"], parent=root), subsurf=0, lump_amp=0.005, seed=1279))
    parts.append(sculpt_clay(add_prim("BucketBand", 'torus', loc=(0, 0, 0.90), major=0.135, minor=0.013, major_seg=10, min_seg=5, mat=m["iron"], parent=root), subsurf=0, lump_amp=0.002, seed=1280))

    join_objects(parts, "WishingWellBodyMesh")

    # Named swirling glowing turquoise WellWater disc sitting cleanly inside the mossy rim!
    water_parts = [
        sculpt_clay(add_prim("WaterDisc", 'cylinder', loc=(0, 0, 0.65), r1=0.55, r2=0.55, depth=0.06, segments=16, mat=m["portal_teal"], parent=root), subsurf=0, lump_amp=0.008, lump_freq=6.0, seed=1285),
        sculpt_clay(add_prim("WaterRipple", 'torus', loc=(0, 0, 0.688), major=0.28, minor=0.020, major_seg=16, min_seg=5, mat=m["portal_teal"], parent=root), subsurf=0, lump_amp=0.004, seed=1286),
    ]
    join_objects(water_parts, "WellWater")

    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("wishing_well", all_objs)


def build_moss_lantern():
    """Chunky stone garden bollard (~0.52 x 0.52 x 0.88m, <= 900 tris) with moss cap & glowing teal pane."""
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    parts = [
        sculpt_clay(add_prim("Foot", 'box', loc=(0, 0, 0.08), size=(0.50, 0.50, 0.16), mat=m["stone_alt"], parent=root), bevel_width=0.028, bevel_segments=1, subsurf=0, lump_amp=0.010, seed=1290),
        sculpt_clay(add_prim("Pillar", 'box', loc=(0, 0, 0.34), size=(0.34, 0.34, 0.38), mat=m["stone"], parent=root), bevel_width=0.026, bevel_segments=1, subsurf=0, lump_amp=0.010, seed=1291),
        # Recessed glowing teal lantern glass core framed by 4 chunky iron corner posts
        sculpt_clay(add_prim("LanternCore", 'box', loc=(0, 0, 0.62), size=(0.24, 0.24, 0.22), mat=m["portal_teal"], parent=root), bevel_width=0.012, bevel_segments=1, subsurf=0, lump_amp=0.004, seed=1292),
        *[
            sculpt_clay(add_prim(f"CagePost_{sx}_{sy}", 'box', loc=(sx * 0.145, sy * 0.145, 0.62), size=(0.055, 0.055, 0.26), mat=m["iron"], parent=root), bevel_width=0.008, bevel_segments=1, subsurf=0, lump_amp=0.002, seed=1293 + idx)
            for idx, (sx, sy) in enumerate([(-1, -1), (1, -1), (-1, 1), (1, 1)])
        ],
        # Sloped mossy stone lantern cap
        sculpt_clay(add_prim("Cap", 'box', loc=(0, 0, 0.78), size=(0.48, 0.48, 0.10), mat=m["stone_alt"], parent=root), bevel_width=0.026, bevel_segments=1, subsurf=0, lump_amp=0.010, seed=1298),
        sculpt_clay(add_prim("CapPeak", 'box', loc=(0, 0, 0.85), size=(0.30, 0.30, 0.08), mat=m["stone"], parent=root), bevel_width=0.020, bevel_segments=1, subsurf=0, lump_amp=0.008, seed=1299),
        sculpt_clay(add_prim("MossCap", 'sphere', loc=(-0.12, -0.10, 0.84), scale=(0.15, 0.13, 0.055), u_seg=8, v_seg=5, mat=m["moss"], parent=root), subsurf=0, lump_amp=0.011, seed=1300),
    ]
    join_objects(parts, "MossLanternMesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("moss_lantern", all_objs)


def build_weapon_rack():
    """Timber goblin armory rack (~1.28 x 0.56 x 1.32m, <= 1800 tris) with clubs, helmets & shields."""
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    parts = []
    # Sturdy A-frame timber rack posts & horizontal rail bars
    for s in (-1, 1):
        parts.append(sculpt_clay(add_prim(f"BaseFoot_{s}", 'box', loc=(s * 0.54, 0, 0.055), size=(0.14, 0.54, 0.11), mat=m["wood"], parent=root), bevel_width=0.015, bevel_segments=1, subsurf=0, lump_amp=0.006, seed=1310 + s))
        parts.append(sculpt_clay(add_prim(f"PostF_{s}", 'box', loc=(s * 0.54, -0.10, 0.66), rot=(-0.10, 0, 0), size=(0.09, 0.09, 1.22), mat=m["wood"], parent=root), bevel_width=0.012, bevel_segments=1, subsurf=0, lump_amp=0.005, seed=1312 + s))
        parts.append(sculpt_clay(add_prim(f"PostB_{s}", 'box', loc=(s * 0.54, 0.14, 0.60), rot=(0.12, 0, 0), size=(0.08, 0.08, 1.12), mat=m["wood"], parent=root), bevel_width=0.012, bevel_segments=1, subsurf=0, lump_amp=0.005, seed=1314 + s))
    for rz, ry in ((0.38, -0.06), (0.98, 0.02)):
        parts.append(sculpt_clay(add_prim(f"Rail_{rz}", 'box', loc=(0, ry, rz), size=(1.24, 0.09, 0.08), mat=m["wood"], parent=root), bevel_width=0.012, bevel_segments=1, subsurf=0, lump_amp=0.005, seed=1318 + int(rz * 10)))
    # Top iron pot helmets perched on wooden pegs
    for i, hx in enumerate((-0.34, 0.0, 0.34)):
        parts.append(sculpt_clay(add_prim(f"Helm_{i}", 'sphere', loc=(hx, 0.02, 1.14), scale=(0.14, 0.14, 0.13), u_seg=8, v_seg=5, mat=m["iron"], parent=root), subsurf=0, lump_amp=0.008, seed=1322 + i))
        parts.append(sculpt_clay(add_prim(f"HelmBrim_{i}", 'torus', loc=(hx, 0.02, 1.07), major=0.14, minor=0.022, major_seg=8, min_seg=5, mat=m["iron"], parent=root), subsurf=0, lump_amp=0.004, seed=1326 + i))
        if i == 1:
            parts.append(sculpt_clay(add_prim("HelmHorn", 'cylinder', loc=(hx, -0.08, 1.24), rot=(0.35, 0, 0), r1=0.036, r2=0.010, depth=0.14, segments=6, mat=m["brass"], parent=root), subsurf=0, lump_amp=0.002, seed=1329))
    # Two chunky iron-banded goblin clubs leaning slightly forward
    for i, (cx, tilt) in enumerate([(-0.42, 0.06), (0.42, -0.06)]):
        parts.append(sculpt_clay(add_prim(f"Club_{i}", 'lathe', loc=(cx, -0.17, 0.10), rot=(-0.18, tilt, 0), profile=[
            (0.032, 0.0), (0.042, 0.30), (0.088, 0.62), (0.105, 0.78), (0.068, 0.88)
        ], segments=8, cap_bottom=True, cap_top=True, mat=m["wood"], parent=root), subsurf=0, lump_amp=0.008, seed=1332 + i))
        parts.append(sculpt_clay(add_prim(f"ClubBand_{i}", 'torus', loc=(cx + tilt * 0.66, -0.048, 0.72), rot=(-0.18, tilt, 0), major=0.095, minor=0.018, major_seg=8, min_seg=5, mat=m["iron"], parent=root), subsurf=0, lump_amp=0.003, seed=1335 + i))
    # Two cracked painted crimson shields strapped across center front
    for i, (sx, sy, rot_z) in enumerate([(-0.14, -0.16, 0.12), (0.16, -0.19, -0.15)]):
        parts.append(sculpt_clay(add_prim(f"Shield_{i}", 'cylinder', loc=(sx, sy, 0.56), rot=(math.pi * 0.5 - 0.16, rot_z, 0), r1=0.22, r2=0.22, depth=0.055, segments=10, mat=m["keg_red"], parent=root), bevel_width=0.010, bevel_segments=1, subsurf=0, lump_amp=0.007, seed=1340 + i))
        parts.append(sculpt_clay(add_prim(f"ShieldRim_{i}", 'torus', loc=(sx, sy - 0.01, 0.56), rot=(math.pi * 0.5 - 0.16, rot_z, 0), major=0.215, minor=0.022, major_seg=10, min_seg=5, mat=m["brass"], parent=root), subsurf=0, lump_amp=0.004, seed=1344 + i))
        parts.append(sculpt_clay(add_prim(f"ShieldBoss_{i}", 'sphere', loc=(sx, sy - 0.04, 0.56), scale=(0.068, 0.040, 0.068), u_seg=7, v_seg=5, mat=m["brass"], parent=root), subsurf=0, lump_amp=0.002, seed=1348 + i))
    join_objects(parts, "WeaponRackMesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("weapon_rack", all_objs)


def build_powder_crate_stack():
    """Nailed wooden hazard crate stack (~0.88 x 0.88 x 1.06m, <= 1500 tris) with iron straps & powder pouch."""
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    parts = [
        # Lower big crate
        sculpt_clay(add_prim("CrateBot", 'box', loc=(0, 0, 0.28), size=(0.82, 0.80, 0.56), mat=m["wood"], parent=root), bevel_width=0.024, bevel_segments=1, subsurf=0, lump_amp=0.010, seed=1350),
        sculpt_clay(add_prim("CrateBotBand", 'box', loc=(0, 0, 0.28), size=(0.85, 0.83, 0.14), mat=m["keg_red"], parent=root), bevel_width=0.014, bevel_segments=1, subsurf=0, lump_amp=0.005, seed=1351),
        # Iron corner straps on lower crate
        *[
            sculpt_clay(add_prim(f"CBStrap_{sx}_{sy}", 'box', loc=(sx * 0.40, sy * 0.39, 0.28), size=(0.08, 0.08, 0.56), mat=m["iron"], parent=root), bevel_width=0.010, bevel_segments=1, subsurf=0, lump_amp=0.003, seed=1352 + idx)
            for idx, (sx, sy) in enumerate([(-1, -1), (1, -1), (-1, 1), (1, 1)])
        ],
        # Skull warning medallion on front face (-Y)
        sculpt_clay(add_prim("SkullBadge", 'sphere', loc=(0, -0.43, 0.28), scale=(0.095, 0.04, 0.105), u_seg=8, v_seg=6, mat=m["brass"], parent=root), subsurf=0, lump_amp=0.004, seed=1358),
        # Smaller tilted upper powder crate + hazard red rim
        sculpt_clay(add_prim("CrateTop", 'box', loc=(-0.06, 0.02, 0.78), rot=(0, 0, 0.22), size=(0.56, 0.54, 0.46), mat=m["wood"], parent=root), bevel_width=0.022, bevel_segments=1, subsurf=0, lump_amp=0.009, seed=1360),
        sculpt_clay(add_prim("CrateTopBand", 'box', loc=(-0.06, 0.02, 0.78), rot=(0, 0, 0.22), size=(0.59, 0.57, 0.11), mat=m["keg_red"], parent=root), bevel_width=0.012, bevel_segments=1, subsurf=0, lump_amp=0.005, seed=1361),
        # Leaking dark black powder sack slumping over corner + spilled ash mound
        sculpt_clay(add_prim("PowderBag", 'sphere', loc=(0.24, -0.18, 0.66), rot=(0.2, 0.35, 0), scale=(0.17, 0.15, 0.16), u_seg=10, v_seg=7, mat=m["charred"], parent=root), subsurf=0, lump_amp=0.014, lump_freq=8.5, seed=1364),
        sculpt_clay(add_prim("PowderTie", 'torus', loc=(0.28, -0.22, 0.78), rot=(0.3, 0.3, 0), major=0.055, minor=0.013, major_seg=10, min_seg=5, mat=m["twine"], parent=root), subsurf=0, lump_amp=0.002, seed=1365),
        sculpt_clay(add_prim("PowderSpill", 'sphere', loc=(0.28, -0.34, 0.58), scale=(0.14, 0.11, 0.045), u_seg=8, v_seg=5, mat=m["charred"], parent=root), subsurf=0, lump_amp=0.008, seed=1366),
    ]
    join_objects(parts, "PowderCrateStackMesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("powder_crate_stack", all_objs)


def build_banner_goblin():
    """Bent iron spear pole (~0.52 x 0.42 x 2.10m, <= 1100 tris) with ragged burlap/crimson war-banner."""
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    parts = [
        # Chunky stone anchor base
        sculpt_clay(add_prim("Base", 'cylinder', loc=(0, 0, 0.08), r1=0.26, r2=0.22, depth=0.16, segments=9, mat=m["stone_alt"], parent=root), bevel_width=0.022, bevel_segments=1, subsurf=0, lump_amp=0.010, seed=1370),
        # Bent forged iron spear pole + spear tip blade
        sculpt_clay(add_prim("PoleLow", 'cylinder', loc=(0, 0, 0.62), rot=(0.03, 0.04, 0), r1=0.042, r2=0.036, depth=1.08, segments=8, mat=m["iron"], parent=root), subsurf=0, lump_amp=0.004, seed=1371),
        sculpt_clay(add_prim("PoleHigh", 'cylinder', loc=(0.04, 0.03, 1.52), rot=(-0.05, 0.08, 0), r1=0.036, r2=0.030, depth=0.84, segments=8, mat=m["iron"], parent=root), subsurf=0, lump_amp=0.004, seed=1372),
        sculpt_clay(add_prim("SpearTip", 'cylinder', loc=(0.09, 0.01, 2.00), rot=(-0.05, 0.08, 0), r1=0.068, r2=0.008, depth=0.26, segments=4, mat=m["brass"], parent=root), subsurf=0, lump_amp=0.004, seed=1373),
        # Crossbar rod holding the banner
        sculpt_clay(add_prim("Crossbar", 'cylinder', loc=(0.05, -0.02, 1.72), rot=(0, math.pi * 0.5, 0.15), r1=0.028, r2=0.028, depth=0.72, segments=7, mat=m["wood"], parent=root), subsurf=0, lump_amp=0.004, seed=1374),
        # Ragged stitched burlap & crimson war-banner cloth slabs
        sculpt_clay(add_prim("BannerMain", 'box', loc=(0.05, -0.06, 1.28), rot=(0.08, 0.06, 0.15), size=(0.56, 0.036, 0.84), mat=m["burlap"], parent=root), bevel_width=0.010, bevel_segments=1, subsurf=0, lump_amp=0.014, lump_freq=8.0, seed=1376),
        sculpt_clay(add_prim("BannerStripe", 'box', loc=(0.05, -0.082, 1.32), rot=(0.08, 0.06, 0.15), size=(0.44, 0.022, 0.56), mat=m["keg_red"], parent=root), bevel_width=0.006, bevel_segments=1, subsurf=0, lump_amp=0.008, seed=1377),
        sculpt_clay(add_prim("BannerCrest", 'cylinder', loc=(0.05, -0.10, 1.36), rot=(math.pi * 0.5 + 0.08, 0.06, 0.15), r1=0.11, r2=0.11, depth=0.026, segments=6, mat=m["brass"], parent=root), subsurf=0, lump_amp=0.004, seed=1378),
        # Torn ragged lower swallowtail cloth tabs tucked snugly into lower hem
        sculpt_clay(add_prim("TailL", 'box', loc=(-0.11, -0.09, 0.85), rot=(0.08, -0.08, 0.15), size=(0.18, 0.032, 0.24), mat=m["burlap"], parent=root), bevel_width=0.008, bevel_segments=1, subsurf=0, lump_amp=0.010, seed=1379),
        sculpt_clay(add_prim("TailR", 'box', loc=(0.18, -0.10, 0.87), rot=(0.08, 0.10, 0.15), size=(0.18, 0.032, 0.20), mat=m["keg_red"], parent=root), bevel_width=0.008, bevel_segments=1, subsurf=0, lump_amp=0.010, seed=1380),
    ]
    join_objects(parts, "BannerGoblinMesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("banner_goblin", all_objs)


def build_planter_bed():
    """Raised chunky brick soil bed (~1.22 x 0.80 x 0.72m, <= 1600 tris) with named 'HerbCluster' node."""
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    parts = [
        # Recessed dark mortar & soil bed slab
        sculpt_clay(add_prim("BedCore", 'box', loc=(0, 0, 0.19), size=(1.12, 0.70, 0.38), mat=m["mortar"], parent=root), bevel_width=0.020, bevel_segments=1, subsurf=0, lump_amp=0.008, seed=1400),
        # Overflowing lumpy dark clay soil mound
        sculpt_clay(add_prim("SoilMound", 'box', loc=(0, 0, 0.39), size=(1.04, 0.62, 0.12), mat=m["leather"], parent=root), bevel_width=0.032, bevel_segments=1, subsurf=0, lump_amp=0.016, lump_freq=6.0, seed=1401),
    ]
    # 2 courses of chunky terracotta/stone rim bricks framing the raised planter
    for cz in (0.11, 0.29):
        for sx in (-0.42, 0.0, 0.42):
            for sy in (-0.36, 0.36):
                bm = m["terracotta"] if (int(sx * 10) + int(cz * 10)) % 2 == 0 else m["terracotta_dark"]
                parts.append(sculpt_clay(add_prim(f"BrkX_{cz}_{sx}_{sy}", 'box', loc=(sx, sy, cz), size=(0.40, 0.12, 0.16), mat=bm, parent=root), bevel_width=0.020, bevel_segments=1, subsurf=0, lump_amp=0.008, seed=1405 + int(sx * 10)))
        for sx in (-0.56, 0.56):
            for sy in (-0.18, 0.18):
                parts.append(sculpt_clay(add_prim(f"BrkY_{cz}_{sx}_{sy}", 'box', loc=(sx, sy, cz), size=(0.12, 0.34, 0.16), mat=m["stone_alt"], parent=root), bevel_width=0.018, bevel_segments=1, subsurf=0, lump_amp=0.008, seed=1412 + int(sy * 10)))
    # Forest-olive fern fronds draped along planter corners (stay even if herbs are harvested/scorched)
    for fi, (fx, fy, rot_z) in enumerate([(-0.42, -0.22, 0.4), (0.44, -0.20, -0.5), (-0.40, 0.22, 2.2), (0.42, 0.20, -2.1)]):
        parts.append(sculpt_clay(add_prim(f"Fern_{fi}", 'sphere', loc=(fx, fy, 0.46), rot=(0.2, 0.15, rot_z), scale=(0.16, 0.09, 0.06), u_seg=7, v_seg=5, mat=m["moss"], parent=root), subsurf=0, lump_amp=0.012, seed=1420 + fi))
    join_objects(parts, "PlanterBedBodyMesh")

    # Separate named HerbCluster mesh: glowing teal/emerald Glow-Moss buds hidden on harvest/scorch!
    herb_parts = []
    spots = [
        (-0.24, -0.06, 0.58, 0.072, 0.16),
        (0.0, 0.04, 0.64, 0.088, 0.22),
        (0.24, -0.05, 0.59, 0.076, 0.17),
        (-0.10, 0.12, 0.55, 0.058, 0.14),
        (0.14, 0.13, 0.56, 0.060, 0.15),
    ]
    for i, (hx, hy, hz, r, sh) in enumerate(spots):
        herb_parts.append(sculpt_clay(add_prim(f"HStem_{i}", 'cylinder', loc=(hx, hy, hz - sh * 0.5), r1=0.024, r2=0.016, depth=sh, segments=6, mat=m["moss"], parent=root), subsurf=0, lump_amp=0.004, seed=1430 + i))
        herb_parts.append(sculpt_clay(add_prim(f"HBud_{i}", 'sphere', loc=(hx, hy, hz), scale=(r, r, r * 0.85), u_seg=8, v_seg=6, mat=m["moss_bud"] if i % 2 == 0 else m["portal_teal"], parent=root), subsurf=0, lump_amp=0.005, seed=1440 + i))
    join_objects(herb_parts, "HerbCluster")

    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("planter_bed", all_objs)


def build_glass_bell_jar():
    """Blown-glass cloche bell dome (~0.64 x 0.64 x 0.92m, <= 1200 tris) sheltering crystal mushroom."""
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    parts = [
        # Chunky wooden plinth base + brass collar trim
        sculpt_clay(add_prim("Plinth", 'cylinder', loc=(0, 0, 0.08), r1=0.33, r2=0.31, depth=0.16, segments=14, mat=m["wood"], parent=root), bevel_width=0.020, bevel_segments=1, subsurf=0, lump_amp=0.007, seed=1450),
        sculpt_clay(add_prim("BrassTrim", 'torus', loc=(0, 0, 0.16), major=0.305, minor=0.022, major_seg=14, min_seg=6, mat=m["brass"], parent=root), subsurf=0, lump_amp=0.003, seed=1451),
        # Glowing crystal mushroom sheltered inside (prominent silhouette!)
        sculpt_clay(add_prim("ShroomStem", 'cylinder', loc=(0, 0, 0.34), r1=0.068, r2=0.044, depth=0.30, segments=8, mat=m["ochre"], parent=root), subsurf=0, lump_amp=0.005, seed=1454),
        sculpt_clay(add_prim("ShroomCap", 'sphere', loc=(0, 0, 0.50), scale=(0.19, 0.19, 0.125), u_seg=10, v_seg=7, mat=m["reagent_aether"], parent=root), subsurf=0, lump_amp=0.008, seed=1455),
        sculpt_clay(add_prim("ShroomSpotA", 'sphere', loc=(-0.09, -0.08, 0.56), radius=0.032, u_seg=7, v_seg=5, mat=m["portal_teal"], parent=root), subsurf=0, lump_amp=0.002, seed=1456),
        sculpt_clay(add_prim("ShroomSpotB", 'sphere', loc=(0.08, -0.05, 0.58), radius=0.026, u_seg=7, v_seg=5, mat=m["portal_teal"], parent=root), subsurf=0, lump_amp=0.002, seed=1457),
        # Blown-glass cloche rim arch + sleek top finial knob (kept open/thin so inner crystal mushroom gleams!)
        sculpt_clay(add_prim("ClocheDome", 'lathe', loc=(0, 0, 0.16), profile=[
            (0.285, 0.0), (0.280, 0.40), (0.245, 0.54), (0.165, 0.65), (0.06, 0.70), (0.02, 0.71)
        ], segments=14, cap_bottom=False, cap_top=True, mat=m["cloche_glass"], parent=root), subsurf=0, lump_amp=0.004, seed=1458),
        sculpt_clay(add_prim("Finial", 'sphere', loc=(0, 0, 0.89), radius=0.052, u_seg=8, v_seg=6, mat=m["brass"], parent=root), subsurf=0, lump_amp=0.003, seed=1459),
    ]
    # Make cloche glass semi-transparent in Blender material Principled BSDF Alpha
    glass_mat = m["cloche_glass"]
    bsdf = glass_mat.node_tree.nodes.get("Principled BSDF")
    if bsdf and "Alpha" in bsdf.inputs:
        bsdf.inputs["Alpha"].default_value = 0.28
    if hasattr(glass_mat, 'blend_method'):
        glass_mat.blend_method = 'BLEND'
    join_objects(parts, "GlassBellJarMesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("glass_bell_jar", all_objs)


def build_watering_can():
    """Chunky terracotta clay watering can (~0.68 x 0.44 x 0.56m, <= 1000 tris) with brass rose."""
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    parts = [
        # Squat rounded terracotta belly body
        sculpt_clay(add_prim("CanBody", 'lathe', loc=(-0.05, 0, 0.0), profile=[
            (0.16, 0.0), (0.21, 0.14), (0.20, 0.34), (0.14, 0.42), (0.16, 0.45)
        ], segments=12, cap_bottom=True, cap_top=True, mat=m["terracotta"], parent=root), subsurf=0, lump_amp=0.009, seed=1470),
        sculpt_clay(add_prim("CanBand", 'torus', loc=(-0.05, 0, 0.24), major=0.205, minor=0.020, major_seg=12, min_seg=5, mat=m["brass"], parent=root), subsurf=0, lump_amp=0.003, seed=1471),
        # Long curved angled pouring spout reaching right (+X)
        sculpt_clay(add_prim("Spout", 'cylinder', loc=(0.20, 0, 0.28), rot=(0, 0.92, 0), r1=0.056, r2=0.032, depth=0.38, segments=8, mat=m["terracotta_dark"], parent=root), subsurf=0, lump_amp=0.005, seed=1472),
        # Flared perforated brass sprinkler rose tip
        sculpt_clay(add_prim("RoseHead", 'cylinder', loc=(0.35, 0, 0.40), rot=(0, 0.92, 0), r1=0.034, r2=0.088, depth=0.085, segments=10, mat=m["brass"], parent=root), subsurf=0, lump_amp=0.003, seed=1473),
        # Chunky arched carrying handle on back/top
        sculpt_clay(add_prim("Handle", 'torus', loc=(-0.23, 0, 0.26), rot=(math.pi * 0.5, 0, 0), major=0.14, minor=0.026, major_seg=12, min_seg=5, mat=m["brass"], parent=root), subsurf=0, lump_amp=0.004, seed=1474),
        sculpt_clay(add_prim("TopArc", 'torus', loc=(-0.05, 0, 0.44), rot=(math.pi * 0.5, 0, 0), major=0.13, minor=0.022, major_seg=10, min_seg=5, mat=m["terracotta_dark"], parent=root), subsurf=0, lump_amp=0.003, seed=1475),
    ]
    join_objects(parts, "WateringCanMesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("watering_can", all_objs)


def build_gear_floor_plate():
    """Chunky circular brass-and-iron cogwheel floor plate (~1.92 x 1.92 x 0.12m, min_z==0, <= 1600 tris)."""
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    base_parts = [
        # Recessed dark iron circular bed sitting flush at z=0.0
        sculpt_clay(add_prim("BedDisc", 'cylinder', loc=(0, 0, 0.032), r1=0.95, r2=0.92, depth=0.064, segments=20, mat=m["charred"], parent=root), subsurf=0, lump_amp=0.005, seed=1500),
        sculpt_clay(add_prim("OuterRim", 'torus', loc=(0, 0, 0.064), major=0.90, minor=0.055, major_seg=20, min_seg=6, mat=m["iron"], parent=root), subsurf=0, lump_amp=0.004, seed=1501),
    ]
    join_objects(base_parts, "GearPlateBaseMesh")

    # Separate named GearWheel rotating center disc/spokes/teeth!
    gear_parts = [
        sculpt_clay(add_prim("GearHub", 'cylinder', loc=(0, 0, 0.072), r1=0.22, r2=0.20, depth=0.092, segments=12, mat=m["brass"], parent=root), bevel_width=0.012, bevel_segments=1, subsurf=0, lump_amp=0.003, seed=1504),
        sculpt_clay(add_prim("GearRing", 'torus', loc=(0, 0, 0.076), major=0.60, minor=0.048, major_seg=18, min_seg=6, mat=m["brass"], parent=root), subsurf=0, lump_amp=0.003, seed=1505),
        sculpt_clay(add_prim("HubGlow", 'cylinder', loc=(0, 0, 0.118), r1=0.095, r2=0.085, depth=0.022, segments=10, mat=m["glow"], parent=root), subsurf=0, lump_amp=0.002, seed=1506),
    ]
    # 6 brass radial spokes
    for i in range(6):
        ang = i * (math.pi / 3.0)
        gear_parts.append(sculpt_clay(add_prim(f"Spoke_{i}", 'box', loc=(math.cos(ang) * 0.39, math.sin(ang) * 0.39, 0.074), rot=(0, 0, ang), size=(0.40, 0.095, 0.054), mat=m["iron"], parent=root), bevel_width=0.010, bevel_segments=1, subsurf=0, lump_amp=0.002, seed=1510 + i))
    # 12 outer cogwheel teeth around gear ring
    for i in range(12):
        ang = i * (math.pi / 6.0)
        gear_parts.append(sculpt_clay(add_prim(f"Tooth_{i}", 'box', loc=(math.cos(ang) * 0.72, math.sin(ang) * 0.72, 0.074), rot=(0, 0, ang), size=(0.18, 0.125, 0.058), mat=m["brass"] if i % 2 == 0 else m["iron"], parent=root), bevel_width=0.010, bevel_segments=1, subsurf=0, lump_amp=0.002, seed=1520 + i))
    join_objects(gear_parts, "GearWheel")

    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("gear_floor_plate", all_objs)


def build_pressure_obelisk():
    """Tall stone timing totem (~0.76 x 0.76 x 1.96m, <= 1400 tris) with named 'GlyphRings' node."""
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    parts = [
        sculpt_clay(add_prim("Base", 'box', loc=(0, 0, 0.13), size=(0.76, 0.76, 0.26), mat=m["stone_alt"], parent=root), bevel_width=0.032, bevel_segments=1, subsurf=0, lump_amp=0.012, seed=1540),
        sculpt_clay(add_prim("Shaft", 'cylinder', loc=(0, 0, 0.94), r1=0.28, r2=0.19, depth=1.42, segments=6, mat=m["stone"], parent=root), bevel_width=0.020, bevel_segments=1, subsurf=0, lump_amp=0.012, seed=1541),
        sculpt_clay(add_prim("Apex", 'cylinder', loc=(0, 0, 1.80), r1=0.20, r2=0.02, depth=0.34, segments=6, mat=m["iron"], parent=root), subsurf=0, lump_amp=0.006, seed=1542),
        # Forged brass collar brackets
        sculpt_clay(add_prim("CollarLow", 'torus', loc=(0, 0, 0.30), major=0.29, minor=0.032, major_seg=12, min_seg=5, mat=m["brass"], parent=root), subsurf=0, lump_amp=0.003, seed=1543),
        sculpt_clay(add_prim("CollarTop", 'torus', loc=(0, 0, 1.62), major=0.21, minor=0.028, major_seg=12, min_seg=5, mat=m["brass"], parent=root), subsurf=0, lump_amp=0.003, seed=1544),
    ]
    join_objects(parts, "ObeliskBodyMesh")

    # Separate named GlyphRings mesh: 3 glowing timing glyph bands!
    glyph_parts = [
        sculpt_clay(add_prim("Glyph_0", 'torus', loc=(0, 0, 0.62), major=0.285, minor=0.028, major_seg=16, min_seg=6, mat=m["glow"], parent=root), subsurf=0, lump_amp=0.003, seed=1550),
        sculpt_clay(add_prim("Glyph_1", 'torus', loc=(0, 0, 1.00), major=0.258, minor=0.026, major_seg=16, min_seg=6, mat=m["flame_core"], parent=root), subsurf=0, lump_amp=0.003, seed=1551),
        sculpt_clay(add_prim("Glyph_2", 'torus', loc=(0, 0, 1.36), major=0.232, minor=0.024, major_seg=16, min_seg=6, mat=m["glow"], parent=root), subsurf=0, lump_amp=0.003, seed=1552),
    ]
    join_objects(glyph_parts, "GlyphRings")

    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("pressure_obelisk", all_objs)


def build_pendulum_arch():
    """Iron & stone gantry arch (~1.62 x 0.72 x 1.72m, <= 1600 tris) framing dais & 'RelicCore'."""
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    parts = [
        # Raised stepped stone dais base
        sculpt_clay(add_prim("DaisBase", 'box', loc=(0, 0, 0.12), size=(1.58, 0.72, 0.24), mat=m["stone_alt"], parent=root), bevel_width=0.028, bevel_segments=1, subsurf=0, lump_amp=0.010, seed=1560),
        sculpt_clay(add_prim("Pedestal", 'cylinder', loc=(0, 0, 0.38), r1=0.26, r2=0.22, depth=0.30, segments=10, mat=m["brass"], parent=root), bevel_width=0.016, bevel_segments=1, subsurf=0, lump_amp=0.004, seed=1561),
    ]
    # Twin iron & stone gantry pillars framing the dais
    for s in (-1, 1):
        parts.append(sculpt_clay(add_prim(f"GantryPillar_{s}", 'box', loc=(s * 0.62, 0, 0.86), size=(0.24, 0.34, 1.28), mat=m["iron"], parent=root), bevel_width=0.024, bevel_segments=1, subsurf=0, lump_amp=0.007, seed=1562 + s))
        parts.append(sculpt_clay(add_prim(f"PillarBand_{s}", 'box', loc=(s * 0.62, 0, 0.88), size=(0.28, 0.38, 0.14), mat=m["brass"], parent=root), bevel_width=0.014, bevel_segments=1, subsurf=0, lump_amp=0.003, seed=1564 + s))
    # Overhead stone & brass gantry lintel arch + clock gear emblem
    parts.append(sculpt_clay(add_prim("ArchLintel", 'box', loc=(0, 0, 1.56), size=(1.60, 0.42, 0.26), mat=m["stone_alt"], parent=root), bevel_width=0.028, bevel_segments=1, subsurf=0, lump_amp=0.010, seed=1568))
    parts.append(sculpt_clay(add_prim("ArchGear", 'torus', loc=(0, -0.22, 1.56), rot=(math.pi * 0.5, 0, 0), major=0.18, minor=0.032, major_seg=12, min_seg=5, mat=m["brass"], parent=root), subsurf=0, lump_amp=0.003, seed=1569))
    parts.append(sculpt_clay(add_prim("ArchKey", 'cylinder', loc=(0, 0, 1.66), rot=(math.pi * 0.5, 0, 0), r1=0.16, r2=0.14, depth=0.46, segments=8, mat=m["iron"], parent=root), subsurf=0, lump_amp=0.004, seed=1570))
    join_objects(parts, "PendulumArchBodyMesh")

    # Separate named RelicCore glowing brass/amber clockwork relic perched cleanly inside!
    relic_parts = [
        sculpt_clay(add_prim("RelicOctaTop", 'cylinder', loc=(0, 0, 0.84), r1=0.16, r2=0.02, depth=0.26, segments=6, mat=m["flame_core"], parent=root), subsurf=0, lump_amp=0.004, seed=1580),
        sculpt_clay(add_prim("RelicOctaBot", 'cylinder', loc=(0, 0, 0.64), r1=0.02, r2=0.16, depth=0.16, segments=6, mat=m["glow"], parent=root), subsurf=0, lump_amp=0.004, seed=1581),
        sculpt_clay(add_prim("RelicHalo", 'torus', loc=(0, 0, 0.74), rot=(0.42, -0.28, 0), major=0.22, minor=0.020, major_seg=16, min_seg=5, mat=m["brass"], parent=root), subsurf=0, lump_amp=0.002, seed=1582),
    ]
    join_objects(relic_parts, "RelicCore")

    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("pendulum_arch", all_objs)


def build_dice_table():
    """Felt-topped oak dice table (~1.28 x 0.88 x 0.78m, <= 1600 tris) with named 'GiantDie' node."""
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    parts = [
        # Chunky oak table apron + raised brass rim
        sculpt_clay(add_prim("TableTop", 'box', loc=(0, 0, 0.62), size=(1.28, 0.88, 0.12), mat=m["wood"], parent=root), bevel_width=0.024, bevel_segments=1, subsurf=0, lump_amp=0.008, seed=1600),
        # Inlaid dark emerald-moss felt playing surface
        sculpt_clay(add_prim("FeltTop", 'box', loc=(0, 0, 0.682), size=(1.10, 0.70, 0.026), mat=m["moss"], parent=root), bevel_width=0.008, bevel_segments=1, subsurf=0, lump_amp=0.003, seed=1601),
        # Raised brass edge rails around felt pit
        sculpt_clay(add_prim("RailN", 'box', loc=(0, 0.39, 0.71), size=(1.26, 0.08, 0.07), mat=m["brass"], parent=root), bevel_width=0.012, bevel_segments=1, subsurf=0, lump_amp=0.003, seed=1602),
        sculpt_clay(add_prim("RailS", 'box', loc=(0, -0.39, 0.71), size=(1.26, 0.08, 0.07), mat=m["brass"], parent=root), bevel_width=0.012, bevel_segments=1, subsurf=0, lump_amp=0.003, seed=1603),
        sculpt_clay(add_prim("RailE", 'box', loc=(0.59, 0, 0.71), size=(0.08, 0.72, 0.07), mat=m["brass"], parent=root), bevel_width=0.012, bevel_segments=1, subsurf=0, lump_amp=0.003, seed=1604),
        sculpt_clay(add_prim("RailW", 'box', loc=(-0.59, 0, 0.71), size=(0.08, 0.72, 0.07), mat=m["brass"], parent=root), bevel_width=0.012, bevel_segments=1, subsurf=0, lump_amp=0.003, seed=1605),
    ]
    # 4 sturdy timber legs + cross stretcher
    for sx in (-0.50, 0.50):
        for sy in (-0.31, 0.31):
            parts.append(sculpt_clay(add_prim(f"Leg_{sx}_{sy}", 'box', loc=(sx, sy, 0.30), size=(0.12, 0.12, 0.60), mat=m["wood"], parent=root), bevel_width=0.016, bevel_segments=1, subsurf=0, lump_amp=0.006, seed=1608))
    parts.append(sculpt_clay(add_prim("Stretcher", 'box', loc=(0, 0, 0.20), size=(1.00, 0.09, 0.08), mat=m["wood"], parent=root), bevel_width=0.010, bevel_segments=1, subsurf=0, lump_amp=0.004, seed=1610))
    # Stacked clay gold coins beside the die
    for stack_i, (cx, cy, count) in enumerate([(-0.36, -0.14, 4), (-0.28, 0.14, 3), (0.36, 0.10, 5)]):
        for k in range(count):
            parts.append(sculpt_clay(add_prim(f"Coin_{stack_i}_{k}", 'cylinder', loc=(cx + (k % 2) * 0.006, cy, 0.708 + k * 0.026), r1=0.056, r2=0.056, depth=0.022, segments=9, mat=m["gold"], parent=root), subsurf=0, lump_amp=0.001, seed=1615 + stack_i * 7 + k))
    join_objects(parts, "DiceTableBodyMesh")

    # Separate named GiantDie node (chunky cream/ochre clay d6 with dark recessed pips!)
    die_pivot = make_empty("GiantDie", (0.04, -0.02, 0.805), parent=root)
    die_parts = [
        sculpt_clay(add_prim("DieCube", 'box', loc=(0, 0, 0), size=(0.22, 0.22, 0.22), mat=m["ochre"], parent=die_pivot), bevel_width=0.030, bevel_segments=1, subsurf=0, lump_amp=0.004, seed=1640),
    ]
    # Top face (6 pips), front face (1 pip), right face (2 pips)
    for px in (-0.052, 0.052):
        for py in (-0.056, 0.0, 0.056):
            die_parts.append(sculpt_clay(add_prim(f"PipT_{px}_{py}", 'sphere', loc=(px, py, 0.112), scale=(0.022, 0.022, 0.010), u_seg=6, v_seg=4, mat=m["mortar"], parent=die_pivot), subsurf=0, lump_amp=0.0, seed=1645))
    die_parts.append(sculpt_clay(add_prim("PipF_0", 'sphere', loc=(0, -0.112, 0), scale=(0.030, 0.010, 0.030), u_seg=7, v_seg=4, mat=m["keg_red"], parent=die_pivot), subsurf=0, lump_amp=0.0, seed=1646))
    for pz in (-0.048, 0.048):
        die_parts.append(sculpt_clay(add_prim(f"PipR_{pz}", 'sphere', loc=(0.112, pz, pz), scale=(0.010, 0.024, 0.024), u_seg=6, v_seg=4, mat=m["mortar"], parent=die_pivot), subsurf=0, lump_amp=0.0, seed=1647))
    join_objects(die_parts, "GiantDieMesh")

    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("dice_table", all_objs)


def build_gold_pile():
    """Glittering mound of oversized clay gold coins & glowing gems (~0.92 x 0.92 x 0.46m, <= 1400 tris)."""
    clear_scene()
    m = make_mats()
    rng = random.Random(1650)
    root = make_empty("Root")
    parts = [
        sculpt_clay(add_prim("Mound", 'sphere', loc=(0, 0, 0.08), scale=(0.43, 0.42, 0.21), u_seg=10, v_seg=7, mat=m["gold"], parent=root), subsurf=0, lump_amp=0.018, lump_freq=8.5, seed=1650),
    ]
    # 16 oversized tilted clay gold coins carpeting the outer surface of the mound (<= 1400 tris!)
    for i in range(16):
        ang = i * 2.399  # golden angle
        rr = 0.08 + 0.34 * math.sqrt((i + 0.5) / 16.0)
        cx, cy = math.cos(ang) * rr, math.sin(ang) * rr
        cz = max(0.045, 0.30 * (1.0 - (rr / 0.48) ** 2) + 0.05)
        parts.append(sculpt_clay(add_prim(f"PileCoin_{i}", 'cylinder', loc=(cx, cy, cz), rot=(rng.uniform(-0.32, 0.32), rng.uniform(-0.32, 0.32), ang), r1=0.102, r2=0.102, depth=0.030, segments=9, mat=m["gold"], parent=root), subsurf=0, lump_amp=0.002, seed=1655 + i))
    # Glowing emerald & ruby gems crowned across the glittering pile
    gems = [
        ((0.0, 0.0, 0.39), (0.12, 0.2, 0.4), m["ruby"], 0.088),
        ((-0.18, -0.10, 0.30), (-0.3, 0.25, 0.1), m["moss_bud"], 0.074),
        ((0.17, 0.08, 0.29), (0.28, -0.3, 0.8), m["moss_bud"], 0.072),
        ((0.08, -0.20, 0.24), (0.4, 0.15, 0.2), m["ruby"], 0.064),
    ]
    for gi, (loc, rot, gm, gr) in enumerate(gems):
        parts.append(sculpt_clay(add_prim(f"Gem_{gi}", 'icosphere', loc=loc, rot=rot, sub=1, radius=gr, mat=gm, parent=root), subsurf=0, lump_amp=0.004, seed=1675 + gi))
    join_objects(parts, "GoldPileMesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("gold_pile", all_objs)


def build_velvet_stool():
    """Crooked miniature tavern stool (~0.48 x 0.48 x 0.56m, <= 800 tris) with crimson cushion."""
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    parts = [
        # Timber seat disc + plush crimson velvet cushion + brass studs
        sculpt_clay(add_prim("SeatWood", 'cylinder', loc=(0, 0, 0.45), r1=0.22, r2=0.23, depth=0.065, segments=12, mat=m["wood"], parent=root), bevel_width=0.012, bevel_segments=1, subsurf=0, lump_amp=0.005, seed=1680),
        sculpt_clay(add_prim("Cushion", 'sphere', loc=(0, 0, 0.505), scale=(0.22, 0.22, 0.082), u_seg=12, v_seg=7, mat=m["keg_red"], parent=root), subsurf=0, lump_amp=0.006, seed=1681),
    ]
    for i in range(6):
        ang = i * (math.pi / 3.0)
        parts.append(sculpt_clay(add_prim(f"Stud_{i}", 'sphere', loc=(math.cos(ang) * 0.228, math.sin(ang) * 0.228, 0.455), radius=0.018, u_seg=6, v_seg=4, mat=m["brass"], parent=root), subsurf=0, lump_amp=0.0, seed=1684 + i))
    # 4 splayed crooked timber legs + circular foot ring
    for i in range(4):
        ang = i * (math.pi * 0.5) + math.pi * 0.25
        lx, ly = math.cos(ang) * 0.16, math.sin(ang) * 0.16
        parts.append(sculpt_clay(add_prim(f"Leg_{i}", 'cylinder', loc=(lx, ly, 0.22), rot=(math.sin(ang) * 0.14, -math.cos(ang) * 0.14, 0), r1=0.034, r2=0.028, depth=0.46, segments=7, mat=m["wood"], parent=root), subsurf=0, lump_amp=0.004, seed=1690 + i))
    parts.append(sculpt_clay(add_prim("FootRing", 'torus', loc=(0, 0, 0.18), major=0.165, minor=0.018, major_seg=12, min_seg=5, mat=m["brass"], parent=root), subsurf=0, lump_amp=0.002, seed=1695))
    join_objects(parts, "VelvetStoolMesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("velvet_stool", all_objs)


def build_clay_orrery():
    """Stepped arcane stone/brass orrery (~1.26 x 1.26 x 2.15m, <= 2600 tris) with 'OrreryRings' pivot."""
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    parts = [
        # Stepped arcane dark stone & brass pedestal base
        sculpt_clay(add_prim("BaseLow", 'cylinder', loc=(0, 0, 0.10), r1=0.62, r2=0.58, depth=0.20, segments=12, mat=m["pentagram_stone"], parent=root), bevel_width=0.024, bevel_segments=1, subsurf=0, lump_amp=0.008, seed=1700),
        sculpt_clay(add_prim("BaseMid", 'cylinder', loc=(0, 0, 0.28), r1=0.46, r2=0.38, depth=0.18, segments=12, mat=m["stone_alt"], parent=root), bevel_width=0.020, bevel_segments=1, subsurf=0, lump_amp=0.007, seed=1701),
        sculpt_clay(add_prim("BaseRing", 'torus', loc=(0, 0, 0.20), major=0.54, minor=0.032, major_seg=16, min_seg=6, mat=m["brass"], parent=root), subsurf=0, lump_amp=0.003, seed=1702),
        sculpt_clay(add_prim("Column", 'cylinder', loc=(0, 0, 0.60), r1=0.14, r2=0.10, depth=0.52, segments=10, mat=m["brass"], parent=root), subsurf=0, lump_amp=0.004, seed=1703),
        sculpt_clay(add_prim("Fork", 'torus', loc=(0, 0, 1.38), rot=(math.pi * 0.5, 0, 0), major=0.60, minor=0.034, major_seg=18, min_seg=6, mat=m["iron"], parent=root), subsurf=0, lump_amp=0.004, seed=1704),
        # Central glowing violet Aether core sphere
        sculpt_clay(add_prim("AetherSun", 'icosphere', loc=(0, 0, 1.38), sub=2, radius=0.17, mat=m["crack_violet"], parent=root), subsurf=0, lump_amp=0.008, seed=1705),
    ]
    join_objects(parts, "ClayOrreryBaseMesh")

    # Rotating OrreryRings Empty pivot centered at the glowing core (0, 0, 1.38)
    rings_pivot = make_empty("OrreryRings", (0, 0, 1.38), parent=root)
    rp = [
        sculpt_clay(add_prim("GimbalOut", 'torus', loc=(0, 0, 0), rot=(0.28, 0.16, 0), major=0.50, minor=0.026, major_seg=20, min_seg=5, mat=m["brass"], parent=rings_pivot), subsurf=0, lump_amp=0.003, seed=1710),
        sculpt_clay(add_prim("GimbalMid", 'torus', loc=(0, 0, 0), rot=(-0.48, 0.35, 0.4), major=0.38, minor=0.022, major_seg=18, min_seg=5, mat=m["gold"], parent=rings_pivot), subsurf=0, lump_amp=0.002, seed=1711),
        sculpt_clay(add_prim("GimbalIn", 'torus', loc=(0, 0, 0), rot=(0.95, -0.40, 0.2), major=0.27, minor=0.018, major_seg=16, min_seg=5, mat=m["brass"], parent=rings_pivot), subsurf=0, lump_amp=0.002, seed=1712),
        # Painted clay planets orbiting cleanly on the concentric brass rings
        sculpt_clay(add_prim("PlanetTerra", 'sphere', loc=(0.48, 0.0, 0.08), radius=0.088, u_seg=10, v_seg=7, mat=m["terracotta"], parent=rings_pivot), subsurf=0, lump_amp=0.005, seed=1714),
        sculpt_clay(add_prim("PlanetTeal", 'sphere', loc=(-0.34, 0.12, -0.14), radius=0.076, u_seg=10, v_seg=7, mat=m["portal_teal"], parent=rings_pivot), subsurf=0, lump_amp=0.004, seed=1715),
        sculpt_clay(add_prim("PlanetTealRing", 'torus', loc=(-0.34, 0.12, -0.14), rot=(0.4, -0.3, 0), major=0.115, minor=0.012, major_seg=12, min_seg=4, mat=m["brass"], parent=rings_pivot), subsurf=0, lump_amp=0.001, seed=1716),
        sculpt_clay(add_prim("PlanetOchre", 'sphere', loc=(0.06, -0.26, 0.12), radius=0.064, u_seg=9, v_seg=6, mat=m["ochre"], parent=rings_pivot), subsurf=0, lump_amp=0.004, seed=1717),
    ]
    join_objects(rp, "OrreryRingsMesh")

    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("clay_orrery", all_objs)


def build_star_mosaic_tile():
    """Low dark-indigo constellation mosaic slab (~1.88 x 1.88 x 0.08m, min_z==0, <= 900 tris)."""
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    parts = [
        sculpt_clay(add_prim("Slab", 'cylinder', loc=(0, 0, 0.032), r1=0.94, r2=0.92, depth=0.064, segments=16, mat=m["pentagram_stone"], parent=root), subsurf=0, lump_amp=0.004, seed=1730),
        sculpt_clay(add_prim("OuterGoldRing", 'torus', loc=(0, 0, 0.062), major=0.84, minor=0.022, major_seg=20, min_seg=5, mat=m["brass"], parent=root), subsurf=0, lump_amp=0.002, seed=1731),
        sculpt_clay(add_prim("InnerVioletRing", 'torus', loc=(0, 0, 0.064), major=0.52, minor=0.018, major_seg=18, min_seg=5, mat=m["crack_violet"], parent=root), subsurf=0, lump_amp=0.002, seed=1732),
        sculpt_clay(add_prim("CenterStar", 'cylinder', loc=(0, 0, 0.066), r1=0.18, r2=0.16, depth=0.020, segments=8, mat=m["gold"], parent=root), subsurf=0, lump_amp=0.002, seed=1733),
    ]
    # 8 radial brass compass lines + 4 glowing star pips
    for i in range(8):
        ang = i * (math.pi / 4.0)
        parts.append(sculpt_clay(add_prim(f"Ray_{i}", 'box', loc=(math.cos(ang) * 0.56, math.sin(ang) * 0.56, 0.065), rot=(0, 0, ang), size=(0.50, 0.034, 0.018), mat=m["brass"] if i % 2 == 0 else m["crack_violet"], parent=root), subsurf=0, lump_amp=0.001, seed=1740 + i))
        if i % 2 == 0:
            parts.append(sculpt_clay(add_prim(f"StarPip_{i}", 'sphere', loc=(math.cos(ang + 0.39) * 0.68, math.sin(ang + 0.39) * 0.68, 0.068), scale=(0.044, 0.044, 0.018), u_seg=6, v_seg=4, mat=m["gold"], parent=root), subsurf=0, lump_amp=0.0, seed=1750 + i))
    join_objects(parts, "StarMosaicTileMesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("star_mosaic_tile", all_objs)


def build_scroll_pedestal():
    """Sculpted stone & oak lectern (~0.66 x 0.60 x 1.18m, <= 1200 tris) holding open glowing grimoire."""
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    parts = [
        sculpt_clay(add_prim("Foot", 'box', loc=(0, 0, 0.08), size=(0.64, 0.58, 0.16), mat=m["pentagram_stone"], parent=root), bevel_width=0.024, bevel_segments=1, subsurf=0, lump_amp=0.008, seed=1760),
        sculpt_clay(add_prim("Pillar", 'cylinder', loc=(0, 0, 0.54), r1=0.16, r2=0.13, depth=0.78, segments=10, mat=m["stone_alt"], parent=root), subsurf=0, lump_amp=0.008, seed=1761),
        sculpt_clay(add_prim("BrassCollar", 'torus', loc=(0, 0, 0.90), major=0.15, minor=0.022, major_seg=12, min_seg=5, mat=m["brass"], parent=root), subsurf=0, lump_amp=0.002, seed=1762),
        # Angled oak lectern desk top facing forward (-Y)
        sculpt_clay(add_prim("DeskSlab", 'box', loc=(0, 0, 1.00), rot=(0.45, 0, 0), size=(0.64, 0.48, 0.068), mat=m["wood"], parent=root), bevel_width=0.012, bevel_segments=1, subsurf=0, lump_amp=0.005, seed=1763),
        sculpt_clay(add_prim("DeskLip", 'box', loc=(0, -0.21, 0.91), rot=(0.45, 0, 0), size=(0.64, 0.045, 0.065), mat=m["brass"], parent=root), bevel_width=0.006, bevel_segments=1, subsurf=0, lump_amp=0.002, seed=1764),
        # Open leather-bound parchment grimoire with glowing violet rune glyph
        sculpt_clay(add_prim("BookCover", 'box', loc=(0, 0, 1.04), rot=(0.45, 0, 0), size=(0.48, 0.34, 0.036), mat=m["leather"], parent=root), bevel_width=0.006, bevel_segments=1, subsurf=0, lump_amp=0.003, seed=1765),
        sculpt_clay(add_prim("PageL", 'box', loc=(-0.115, 0.01, 1.068), rot=(0.45, 0.08, 0), size=(0.21, 0.30, 0.030), mat=m["paper"], parent=root), bevel_width=0.005, bevel_segments=1, subsurf=0, lump_amp=0.003, seed=1766),
        sculpt_clay(add_prim("PageR", 'box', loc=(0.115, 0.01, 1.068), rot=(0.45, -0.08, 0), size=(0.21, 0.30, 0.030), mat=m["paper"], parent=root), bevel_width=0.005, bevel_segments=1, subsurf=0, lump_amp=0.003, seed=1767),
        sculpt_clay(add_prim("RuneGlyph", 'torus', loc=(-0.11, -0.01, 1.095), rot=(0.45, 0.08, 0), major=0.064, minor=0.010, major_seg=12, min_seg=4, mat=m["crack_violet"], parent=root), subsurf=0, lump_amp=0.001, seed=1768),
        sculpt_clay(add_prim("RuneDot", 'sphere', loc=(0.11, -0.01, 1.095), scale=(0.046, 0.046, 0.014), u_seg=7, v_seg=4, mat=m["crack_violet"], parent=root), subsurf=0, lump_amp=0.0, seed=1769),
    ]
    join_objects(parts, "ScrollPedestalMesh")
    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("scroll_pedestal", all_objs)


def build_sluice_gate():
    """Heavy stone-and-iron canal frame (~1.24 x 0.72 x 1.62m, <= 1800 tris) with 'ValveWheel' pivot."""
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    parts = [
        # Heavy stone base sill & twin canal frame piers
        sculpt_clay(add_prim("Sill", 'box', loc=(0, 0, 0.11), size=(1.22, 0.68, 0.22), mat=m["stone_alt"], parent=root), bevel_width=0.026, bevel_segments=1, subsurf=0, lump_amp=0.009, seed=1800),
        sculpt_clay(add_prim("PierL", 'box', loc=(-0.44, 0, 0.86), size=(0.28, 0.50, 1.32), mat=m["stone"], parent=root), bevel_width=0.026, bevel_segments=1, subsurf=0, lump_amp=0.010, seed=1801),
        sculpt_clay(add_prim("PierR", 'box', loc=(0.44, 0, 0.86), size=(0.28, 0.50, 1.32), mat=m["stone"], parent=root), bevel_width=0.026, bevel_segments=1, subsurf=0, lump_amp=0.010, seed=1802),
        # Stone arch lintel & mossy crest
        sculpt_clay(add_prim("Lintel", 'box', loc=(0, 0, 1.50), size=(1.24, 0.56, 0.24), mat=m["stone_alt"], parent=root), bevel_width=0.026, bevel_segments=1, subsurf=0, lump_amp=0.010, seed=1803),
        sculpt_clay(add_prim("GateMoss", 'sphere', loc=(-0.38, -0.22, 1.62), scale=(0.18, 0.12, 0.06), u_seg=8, v_seg=5, mat=m["moss"], parent=root), subsurf=0, lump_amp=0.012, seed=1804),
        # Iron sluice shutter door plate with teal damp sheen bar
        sculpt_clay(add_prim("Shutter", 'box', loc=(0, 0.04, 0.72), size=(0.64, 0.12, 1.06), mat=m["iron"], parent=root), bevel_width=0.014, bevel_segments=1, subsurf=0, lump_amp=0.006, seed=1806),
        sculpt_clay(add_prim("WaterLine", 'box', loc=(0, -0.03, 0.42), size=(0.58, 0.04, 0.12), mat=m["portal_teal"], parent=root), subsurf=0, lump_amp=0.004, seed=1807),
        # Valve axle housing projecting cleanly forward (-Y)
        sculpt_clay(add_prim("Axle", 'cylinder', loc=(0, -0.20, 0.98), rot=(math.pi * 0.5, 0, 0), r1=0.075, r2=0.068, depth=0.34, segments=10, mat=m["iron"], parent=root), subsurf=0, lump_amp=0.003, seed=1808),
    ]
    join_objects(parts, "SluiceGateBodyMesh")

    # Separate named ValveWheel Empty pivot centered on the wheel axle (0, -0.36, 0.98)
    wheel_pivot = make_empty("ValveWheel", (0, -0.36, 0.98), parent=root)
    wp = [
        sculpt_clay(add_prim("WheelRim", 'torus', loc=(0, 0, 0), rot=(math.pi * 0.5, 0, 0), major=0.32, minor=0.036, major_seg=18, min_seg=6, mat=m["brass"], parent=wheel_pivot), subsurf=0, lump_amp=0.003, seed=1812),
        sculpt_clay(add_prim("WheelHub", 'cylinder', loc=(0, 0, 0), rot=(math.pi * 0.5, 0, 0), r1=0.088, r2=0.088, depth=0.095, segments=10, mat=m["iron"], parent=wheel_pivot), subsurf=0, lump_amp=0.002, seed=1813),
    ]
    for i in range(6):
        ang = i * (math.pi / 3.0)
        wp.append(sculpt_clay(add_prim(f"WSpoke_{i}", 'box', loc=(math.cos(ang) * 0.17, 0, math.sin(ang) * 0.17), rot=(0, -ang, 0), size=(0.28, 0.045, 0.045), mat=m["brass"] if i % 2 == 0 else m["iron"], parent=wheel_pivot), subsurf=0, lump_amp=0.002, seed=1815 + i))
    join_objects(wp, "ValveWheelMesh")

    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("sluice_gate", all_objs)


def build_moss_basin():
    """Low walkable stone trough basin (~1.88 x 1.88 x 0.14m, min_z==0, <= 1200 tris) with 'BasinWater'."""
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    parts = [
        # Recessed dark wet basin bed sitting flush at z=0.0
        sculpt_clay(add_prim("BasinBed", 'box', loc=(0, 0, 0.025), size=(1.76, 1.76, 0.05), mat=m["mortar"], parent=root), subsurf=0, lump_amp=0.004, seed=1830),
    ]
    # 4 low beveled mossy stone curb walls framing the trough
    for name, loc, sz in [
        ("CurbN", (0, 0.86, 0.07), (1.88, 0.18, 0.14)),
        ("CurbS", (0, -0.86, 0.07), (1.88, 0.18, 0.14)),
        ("CurbE", (0.86, 0, 0.07), (0.18, 1.56, 0.14)),
        ("CurbW", (-0.86, 0, 0.07), (0.18, 1.56, 0.14)),
    ]:
        parts.append(sculpt_clay(add_prim(name, 'box', loc=loc, size=sz, mat=m["stone_alt"], parent=root), bevel_width=0.024, bevel_segments=1, subsurf=0, lump_amp=0.009, seed=1832 + hash(name) % 17))
    # 4 flat walkable stepping stones rising gently inside the trough
    for i, (sx, sy, sw, sd) in enumerate([(-0.36, -0.32, 0.42, 0.36), (0.34, -0.28, 0.40, 0.38), (-0.28, 0.34, 0.44, 0.36), (0.36, 0.34, 0.38, 0.36)]):
        parts.append(sculpt_clay(add_prim(f"StepStone_{i}", 'box', loc=(sx, sy, 0.068), rot=(0, 0, 0.12 * (i - 1.5)), size=(sw, sd, 0.105), mat=m["stone"], parent=root), bevel_width=0.022, bevel_segments=1, subsurf=0, lump_amp=0.007, seed=1840 + i))
    # Forest-olive moss tufts on curb corners
    for mi, (mx, my) in enumerate([(-0.78, -0.78), (0.78, 0.78), (-0.78, 0.74), (0.76, -0.76)]):
        parts.append(sculpt_clay(add_prim(f"BMoss_{mi}", 'sphere', loc=(mx, my, 0.135), scale=(0.15, 0.13, 0.05), u_seg=7, v_seg=4, mat=m["moss"], parent=root), subsurf=0, lump_amp=0.010, seed=1846 + mi))
    join_objects(parts, "MossBasinBodyMesh")

    # Named BasinWater glowing teal sheet raised/lowered in Three.js when flooded vs drained!
    water_parts = [
        sculpt_clay(add_prim("WaterSheet", 'box', loc=(0, 0, 0.095), size=(1.58, 1.58, 0.036), mat=m["portal_teal"], parent=root), subsurf=0, lump_amp=0.006, lump_freq=5.0, seed=1852),
        sculpt_clay(add_prim("WaterRing", 'torus', loc=(0, 0, 0.115), major=0.40, minor=0.018, major_seg=16, min_seg=4, mat=m["portal_teal"], parent=root), subsurf=0, lump_amp=0.003, seed=1853),
    ]
    join_objects(water_parts, "BasinWater")

    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("moss_basin", all_objs)


def build_pipe_spout():
    """Chunky carved stone gargoyle drain spout (~0.68 x 0.86 x 1.18m, <= 1200 tris) with 'WaterRibbon'."""
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    parts = [
        sculpt_clay(add_prim("Pedestal", 'box', loc=(0, 0.10, 0.50), size=(0.64, 0.56, 1.00), mat=m["stone_alt"], parent=root), bevel_width=0.032, bevel_segments=1, subsurf=0, lump_amp=0.012, seed=1860),
        sculpt_clay(add_prim("Cap", 'box', loc=(0, 0.10, 1.06), size=(0.72, 0.64, 0.16), mat=m["stone"], parent=root), bevel_width=0.026, bevel_segments=1, subsurf=0, lump_amp=0.010, seed=1861),
        # Stylized carved stone gargoyle spout head & open iron pipe mouth facing forward (-Y)
        sculpt_clay(add_prim("GargHead", 'box', loc=(0, -0.22, 0.86), size=(0.40, 0.36, 0.28), mat=m["stone"], parent=root), bevel_width=0.028, bevel_segments=1, subsurf=0, lump_amp=0.012, seed=1862),
        sculpt_clay(add_prim("PipeMouth", 'torus', loc=(0, -0.40, 0.82), rot=(math.pi * 0.5, 0, 0), major=0.11, minor=0.032, major_seg=12, min_seg=5, mat=m["iron"], parent=root), subsurf=0, lump_amp=0.004, seed=1863),
        sculpt_clay(add_prim("GargEarL", 'cylinder', loc=(-0.20, -0.18, 1.00), rot=(0.2, -0.5, 0), r1=0.055, r2=0.015, depth=0.18, segments=6, mat=m["stone_alt"], parent=root), subsurf=0, lump_amp=0.005, seed=1864),
        sculpt_clay(add_prim("GargEarR", 'cylinder', loc=(0.20, -0.18, 1.00), rot=(0.2, 0.5, 0), r1=0.055, r2=0.015, depth=0.18, segments=6, mat=m["stone_alt"], parent=root), subsurf=0, lump_amp=0.005, seed=1865),
        sculpt_clay(add_prim("SpoutMoss", 'sphere', loc=(0.16, 0.02, 1.15), scale=(0.16, 0.13, 0.055), u_seg=8, v_seg=5, mat=m["moss"], parent=root), subsurf=0, lump_amp=0.011, seed=1866),
        sculpt_clay(add_prim("SplashBowl", 'cylinder', loc=(0, -0.36, 0.07), r1=0.34, r2=0.30, depth=0.14, segments=12, mat=m["stone_alt"], parent=root), bevel_width=0.020, bevel_segments=1, subsurf=0, lump_amp=0.008, seed=1867),
    ]
    join_objects(parts, "PipeSpoutBodyMesh")

    # Separate named WaterRibbon sculpted teal stream (hidden cleanly when drained!)
    ribbon_parts = [
        sculpt_clay(add_prim("StreamArch", 'cylinder', loc=(0, -0.48, 0.48), rot=(0.26, 0, 0), r1=0.075, r2=0.095, depth=0.72, segments=10, mat=m["portal_teal"], parent=root), subsurf=0, lump_amp=0.009, lump_freq=7.0, seed=1872),
        sculpt_clay(add_prim("StreamPool", 'cylinder', loc=(0, -0.42, 0.135), r1=0.26, r2=0.26, depth=0.04, segments=12, mat=m["portal_teal"], parent=root), subsurf=0, lump_amp=0.006, seed=1873),
    ]
    join_objects(ribbon_parts, "WaterRibbon")

    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("pipe_spout", all_objs)


ROOMS = {
    "master_kiln": [build_kiln_furnace, build_clay_crucible, build_drying_rack],
    "wishing_well": [build_wishing_well, build_moss_lantern],
    "goblin_armory": [build_weapon_rack, build_powder_crate_stack, build_banner_goblin],
    "apothecary_greenhouse": [build_planter_bed, build_glass_bell_jar, build_watering_can],
    "clockwork_chamber": [build_gear_floor_plate, build_pressure_obelisk, build_pendulum_arch],
    "goblin_casino": [build_dice_table, build_gold_pile, build_velvet_stool],
    "shattered_orrery": [build_clay_orrery, build_star_mosaic_tile, build_scroll_pedestal],
    "sunken_floodgate": [build_sluice_gate, build_moss_basin, build_pipe_spout],
}


def main():
    parser = argparse.ArgumentParser(add_help=False)
    parser.add_argument("--room", default=None)
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    args, _ = parser.parse_known_args(argv)
    if args.room:
        if args.room not in ROOMS:
            print(f"Unknown room '{args.room}'. Available: {sorted(ROOMS)}")
            sys.exit(1)
        for fn in ROOMS[args.room]:
            fn()
    else:
        for fns in ROOMS.values():
            for fn in fns:
                fn()


if __name__ == "__main__":
    main()
