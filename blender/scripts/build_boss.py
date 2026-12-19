"""
Builds the Clay Kiln Overseer mini-boss GLB (~1.85m tall, min_z == 0.0, center_xy=True, <= 7000 tris).
Exact named animation rig nodes: Torso, Head, LeftArm, RightArm, LeftLeg, RightLeg
so Three.js findAnimRig() animates walk/idle/smash cycles natively.
"""
import math
import os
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
        "terracotta": make_clay_material("mat_terracotta", (0.58, 0.24, 0.13), roughness=0.82),
        "terracotta_dark": make_clay_material("mat_terracotta_dark", (0.36, 0.14, 0.08), roughness=0.86),
        "stone_dark": make_clay_material("mat_wall_charred", (0.18, 0.16, 0.17), roughness=0.92),
        "iron": make_clay_material("mat_iron_arch", (0.14, 0.14, 0.17), roughness=0.58, metallic=0.45),
        "brass": make_clay_material("mat_brass", (0.86, 0.62, 0.20), roughness=0.32, metallic=0.74),
        "furnace": make_clay_material("mat_crack_glow", (1.0, 0.48, 0.08), roughness=0.28, emission_color=(1.0, 0.44, 0.06), emission_strength=2.4),
        "eye_core": make_clay_material("mat_flame_core", (1.0, 0.80, 0.24), roughness=0.25, emission_color=(1.0, 0.74, 0.18), emission_strength=2.5),
    }


def build_boss_kiln_golem():
    clear_scene()
    m = make_mats()
    root = make_empty("Root")

    # Hulking domed kiln furnace torso (forward = -Y in Blender -> +Z in Three.js)
    torso = make_empty("Torso", (0, 0, 0.56), parent=root)
    tp = [
        # Barrel-chested clay kiln shell
        sculpt_clay(add_prim("KilnBody", 'lathe', loc=(0, 0, 0.0), profile=[
            (0.36, 0.0), (0.48, 0.18), (0.56, 0.46), (0.52, 0.76), (0.40, 0.92), (0.28, 0.98)
        ], segments=14, cap_bottom=True, cap_top=True, mat=m["terracotta"], parent=torso), subsurf=0, lump_amp=0.018, lump_freq=4.5, seed=1001),
        # Thick stone/iron belly grate standing cleanly PROUD of the glowing furnace core!
        sculpt_clay(add_prim("FurnaceCore", 'sphere', loc=(0, -0.43, 0.44), scale=(0.27, 0.12, 0.24), u_seg=12, v_seg=8, mat=m["furnace"], parent=torso), subsurf=0, lump_amp=0.010, lump_freq=8.0, seed=1002),
        sculpt_clay(add_prim("GrateRing", 'torus', loc=(0, -0.525, 0.44), rot=(math.pi * 0.5, 0, 0), major=0.27, minor=0.044, major_seg=14, min_seg=6, mat=m["iron"], parent=torso), subsurf=0, lump_amp=0.005, seed=1003),
        sculpt_clay(add_prim("GrateBarL", 'box', loc=(-0.10, -0.560, 0.44), size=(0.048, 0.048, 0.48), mat=m["iron"], parent=torso), bevel_width=0.008, bevel_segments=1, subsurf=0, lump_amp=0.003, seed=1004),
        sculpt_clay(add_prim("GrateBarR", 'box', loc=(0.10, -0.560, 0.44), size=(0.048, 0.048, 0.48), mat=m["iron"], parent=torso), bevel_width=0.008, bevel_segments=1, subsurf=0, lump_amp=0.003, seed=1005),
        sculpt_clay(add_prim("GrateCross", 'box', loc=(0.0, -0.560, 0.44), size=(0.48, 0.048, 0.050), mat=m["iron"], parent=torso), bevel_width=0.008, bevel_segments=1, subsurf=0, lump_amp=0.003, seed=1006),
        # Forged iron boiler hoop bands with brass rivets around chest & waist
        sculpt_clay(add_prim("ChestBand", 'torus', loc=(0, 0, 0.68), major=0.52, minor=0.040, major_seg=16, min_seg=6, mat=m["iron"], parent=torso), subsurf=0, lump_amp=0.005, seed=1007),
        sculpt_clay(add_prim("WaistBand", 'torus', loc=(0, 0, 0.16), major=0.47, minor=0.038, major_seg=16, min_seg=6, mat=m["iron"], parent=torso), subsurf=0, lump_amp=0.005, seed=1008),
        sculpt_clay(add_prim("WaistBuckle", 'box', loc=(0, -0.50, 0.16), size=(0.18, 0.07, 0.14), mat=m["brass"], parent=torso), bevel_width=0.015, bevel_segments=1, subsurf=0, lump_amp=0.004, seed=1009),
        # Terracotta armor chest plates standing proud of chest curvature
        sculpt_clay(add_prim("ChestPlateL", 'box', loc=(-0.29, -0.43, 0.74), rot=(0.18, -0.22, -0.35), size=(0.28, 0.11, 0.22), mat=m["terracotta_dark"], parent=torso), bevel_width=0.025, bevel_segments=1, subsurf=0, lump_amp=0.008, seed=1010),
        sculpt_clay(add_prim("ChestPlateR", 'box', loc=(0.29, -0.43, 0.74), rot=(0.18, 0.22, 0.35), size=(0.28, 0.11, 0.22), mat=m["terracotta_dark"], parent=torso), bevel_width=0.025, bevel_segments=1, subsurf=0, lump_amp=0.008, seed=1011),
        sculpt_clay(add_prim("StackL", 'cylinder', loc=(-0.26, 0.36, 0.92), rot=(-0.18, -0.10, 0), r1=0.11, r2=0.085, depth=0.44, segments=10, mat=m["stone_dark"], parent=torso), subsurf=0, lump_amp=0.008, seed=1012),
        sculpt_clay(add_prim("StackRimL", 'torus', loc=(-0.28, 0.40, 1.12), rot=(-0.18, -0.10, 0), major=0.095, minor=0.022, major_seg=10, min_seg=6, mat=m["brass"], parent=torso), subsurf=0, lump_amp=0.003, seed=1013),
        sculpt_clay(add_prim("StackR", 'cylinder', loc=(0.26, 0.36, 0.92), rot=(-0.18, 0.10, 0), r1=0.11, r2=0.085, depth=0.44, segments=10, mat=m["stone_dark"], parent=torso), subsurf=0, lump_amp=0.008, seed=1014),
        sculpt_clay(add_prim("StackRimR", 'torus', loc=(0.28, 0.40, 1.12), rot=(-0.18, 0.10, 0), major=0.095, minor=0.022, major_seg=10, min_seg=6, mat=m["brass"], parent=torso), subsurf=0, lump_amp=0.003, seed=1015),
    ]
    for s in (-1, 1):
        # Heavy forged iron shoulder rings
        tp.append(sculpt_clay(add_prim(f"ShoulderRing_{s}", 'torus', loc=(s * 0.56, 0.0, 0.72), rot=(0, math.pi * 0.5 + s * 0.25, 0), major=0.23, minor=0.045, major_seg=14, min_seg=6, mat=m["iron"], parent=torso), subsurf=0, lump_amp=0.005, seed=1020 + s))
        tp.append(sculpt_clay(add_prim(f"PauldronCap_{s}", 'sphere', loc=(s * 0.58, 0.0, 0.78), scale=(0.22, 0.25, 0.17), u_seg=10, v_seg=7, mat=m["terracotta_dark"], parent=torso), subsurf=0, lump_amp=0.010, seed=1022 + s))
    join_objects(tp, "TorsoMesh")

    # Armored kiln-visor head with blazing furnace slit eyes & horned brass crest
    head = make_empty("Head", (0, -0.06, 0.96), parent=torso)
    hp = [
        sculpt_clay(add_prim("Helmet", 'cylinder', loc=(0, 0, 0.14), r1=0.24, r2=0.20, depth=0.30, segments=12, mat=m["iron"], parent=head), bevel_width=0.028, bevel_segments=1, subsurf=0, lump_amp=0.009, seed=1030),
        sculpt_clay(add_prim("VisorGlow", 'box', loc=(0, -0.20, 0.14), size=(0.26, 0.06, 0.085), mat=m["eye_core"], parent=head), subsurf=0, lump_amp=0.004, seed=1031),
        sculpt_clay(add_prim("VisorBridge", 'box', loc=(0, -0.228, 0.14), size=(0.048, 0.04, 0.11), mat=m["iron"], parent=head), subsurf=0, lump_amp=0.002, seed=1032),
        sculpt_clay(add_prim("BrowCrest", 'box', loc=(0, -0.18, 0.24), rot=(0.18, 0, 0), size=(0.34, 0.12, 0.075), mat=m["brass"], parent=head), bevel_width=0.012, bevel_segments=1, subsurf=0, lump_amp=0.004, seed=1033),
        sculpt_clay(add_prim("CrownCap", 'sphere', loc=(0, 0.02, 0.29), scale=(0.20, 0.20, 0.11), u_seg=10, v_seg=6, mat=m["terracotta"], parent=head), subsurf=0, lump_amp=0.008, seed=1034),
        sculpt_clay(add_prim("HornL", 'cylinder', loc=(-0.22, -0.02, 0.26), rot=(0.25, -0.95, 0.1), r1=0.055, r2=0.014, depth=0.22, segments=7, mat=m["brass"], parent=head), subsurf=0, lump_amp=0.004, seed=1035),
        sculpt_clay(add_prim("HornR", 'cylinder', loc=(0.22, -0.02, 0.26), rot=(0.25, 0.95, -0.1), r1=0.055, r2=0.014, depth=0.22, segments=7, mat=m["brass"], parent=head), subsurf=0, lump_amp=0.004, seed=1036),
    ]
    join_objects(hp, "HeadMesh")

    # Massive iron-banded smash arms & heavy terracotta gauntlet fists
    for side, name in [(-1, "LeftArm"), (1, "RightArm")]:
        ap = make_empty(name, (side * 0.62, 0.0, 0.68), parent=torso)
        arm_parts = [
            sculpt_clay(add_prim(f"{name}_Upper", 'cylinder', loc=(side * 0.08, -0.02, -0.22), rot=(0.18, side * -0.16, 0), r1=0.145, r2=0.125, depth=0.44, segments=10, mat=m["terracotta"], parent=ap), subsurf=0, lump_amp=0.012, seed=1040 + side),
            sculpt_clay(add_prim(f"{name}_Band", 'torus', loc=(side * 0.12, -0.05, -0.36), rot=(0.22, side * -0.12, 0), major=0.155, minor=0.032, major_seg=12, min_seg=6, mat=m["iron"], parent=ap), subsurf=0, lump_amp=0.004, seed=1042 + side),
            # Oversized heavy smash gauntlet fist with glowing knuckle crack!
            sculpt_clay(add_prim(f"{name}_Fist", 'box', loc=(side * 0.15, -0.12, -0.60), rot=(0.25, side * -0.10, 0), size=(0.30, 0.30, 0.30), mat=m["stone_dark"], parent=ap), bevel_width=0.058, bevel_segments=1, subsurf=0, lump_amp=0.014, seed=1044 + side),
            sculpt_clay(add_prim(f"{name}_KnuckleGlow", 'box', loc=(side * 0.15, -0.275, -0.62), rot=(0.25, side * -0.10, 0), size=(0.20, 0.035, 0.075), mat=m["furnace"], parent=ap), subsurf=0, lump_amp=0.004, seed=1046 + side),
            sculpt_clay(add_prim(f"{name}_Wrist", 'torus', loc=(side * 0.14, -0.08, -0.47), rot=(0.22, side * -0.12, 0), major=0.145, minor=0.028, major_seg=12, min_seg=5, mat=m["brass"], parent=ap), subsurf=0, lump_amp=0.003, seed=1048 + side),
        ]
        join_objects(arm_parts, f"{name}Mesh")

    # Pillar-thick grounded stone/iron legs
    for side, name in [(-1, "LeftLeg"), (1, "RightLeg")]:
        lp = make_empty(name, (side * 0.28, 0.0, 0.56), parent=root)
        leg_parts = [
            sculpt_clay(add_prim(f"{name}_Shin", 'cylinder', loc=(0, 0, -0.26), r1=0.185, r2=0.155, depth=0.44, segments=10, mat=m["terracotta_dark"], parent=lp), subsurf=0, lump_amp=0.012, seed=1050 + side),
            sculpt_clay(add_prim(f"{name}_KneeBand", 'torus', loc=(0, 0, -0.20), major=0.175, minor=0.028, major_seg=12, min_seg=5, mat=m["iron"], parent=lp), subsurf=0, lump_amp=0.004, seed=1052 + side),
            sculpt_clay(add_prim(f"{name}_Foot", 'box', loc=(0, -0.08, -0.49), size=(0.30, 0.42, 0.16), mat=m["stone_dark"], parent=lp), bevel_width=0.042, bevel_segments=1, subsurf=0, lump_amp=0.008, seed=1054 + side),
        ]
        join_objects(leg_parts, f"{name}Mesh")

    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("boss_kiln_golem", all_objs)


if __name__ == "__main__":
    build_boss_kiln_golem()
