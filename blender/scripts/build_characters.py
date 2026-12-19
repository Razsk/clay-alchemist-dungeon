"""
Builds all articulated Claymation characters in Blender 4.0:
  - alchemist.glb     (1.45m tall, forward = -Y in Blender -> +Z in Three.js)
  - goblin_grunt.glb  (1.05m tall, wooden club)
  - goblin_bomber.glb (1.00m tall, goggles, bomb in hand)
  - goblin_brute.glb  (1.42m tall, strapped volatile powder keg)
Articulated hierarchy nodes use clean pivots for 12-fps stop-motion animation in Three.js.
"""
import math
import os
import sys
import bpy
from mathutils import Euler, Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from common_clay import (
    clear_scene, add_prim, make_empty, make_clay_material,
    sculpt_clay, join_objects, ground_root, export_asset,
)


def make_mats():
    return {
        "robe": make_clay_material("mat_robe_indigo", (0.22, 0.20, 0.44), roughness=0.80, subsurface=0.05),
        "robe_dark": make_clay_material("mat_robe_dark", (0.14, 0.12, 0.29), roughness=0.82),
        "leather": make_clay_material("mat_leather", (0.56, 0.36, 0.20), roughness=0.88),
        "leather_dark": make_clay_material("mat_leather_dark", (0.42, 0.27, 0.16), roughness=0.90),
        "leather_rag": make_clay_material("mat_leather_rag", (0.50, 0.34, 0.20), roughness=0.92),
        "skin": make_clay_material("mat_skin", (0.78, 0.54, 0.40), roughness=0.78, subsurface=0.06),
        "skin_nose": make_clay_material("mat_skin_nose", (0.86, 0.44, 0.36), roughness=0.74, subsurface=0.06),
        "beard": make_clay_material("mat_beard", (0.88, 0.84, 0.78), roughness=0.88),
        "brass": make_clay_material("mat_brass", (0.86, 0.64, 0.22), roughness=0.30, metallic=0.72),
        "lens": make_clay_material("mat_goggle_lens", (0.10, 0.32, 0.40), roughness=0.10, coat=0.9, emission_color=(0.08, 0.30, 0.38), emission_strength=0.22),
        "eye_black": make_clay_material("mat_eye_bead", (0.04, 0.04, 0.04), roughness=0.08, coat=0.95),
        "eye_amber": make_clay_material("mat_eye_amber", (0.94, 0.72, 0.14), roughness=0.18, coat=0.8),
        "eye_white": make_clay_material("mat_eye_white", (0.92, 0.88, 0.82), roughness=0.25),
        "vial_amber": make_clay_material("mat_vial_amber", (1.0, 0.52, 0.08), roughness=0.20, coat=0.6, emission_color=(1.0, 0.50, 0.08), emission_strength=1.1),
        "vial_violet": make_clay_material("mat_vial_violet", (0.72, 0.22, 0.98), roughness=0.20, coat=0.6, emission_color=(0.72, 0.22, 0.98), emission_strength=1.1),
        "vial_green": make_clay_material("mat_vial_green", (0.25, 0.86, 0.32), roughness=0.20, coat=0.6, emission_color=(0.25, 0.86, 0.32), emission_strength=1.0),
        "cork": make_clay_material("mat_cork", (0.62, 0.45, 0.26), roughness=0.90),
        "goblin": make_clay_material("mat_goblin_skin", (0.36, 0.48, 0.20), roughness=0.76, subsurface=0.06),
        "goblin_light": make_clay_material("mat_goblin_light", (0.44, 0.56, 0.26), roughness=0.76, subsurface=0.06),
        "goblin_sage": make_clay_material("mat_goblin_sage", (0.32, 0.46, 0.25), roughness=0.76, subsurface=0.06),
        "tooth": make_clay_material("mat_tooth", (0.86, 0.80, 0.64), roughness=0.65),
        "wood": make_clay_material("mat_wood_clay", (0.34, 0.20, 0.11), roughness=0.80),
        "iron": make_clay_material("mat_iron_clay", (0.16, 0.16, 0.19), roughness=0.66, metallic=0.22),
        "keg_red": make_clay_material("mat_keg_red", (0.44, 0.13, 0.09), roughness=0.86),
        "fuse": make_clay_material("mat_fuse_glow", (1.0, 0.45, 0.08), roughness=0.35, emission_color=(1.0, 0.42, 0.06), emission_strength=2.0),
        "mouth_dark": make_clay_material("mat_mouth_dark", (0.14, 0.05, 0.05), roughness=0.82),
        "soot": make_clay_material("mat_soot", (0.14, 0.13, 0.14), roughness=0.92),
        "thief_hood": make_clay_material("mat_thief_hood", (0.24, 0.11, 0.28), roughness=0.86, subsurface=0.03),
        "thief_hood_dark": make_clay_material("mat_thief_hood_dark", (0.16, 0.07, 0.19), roughness=0.88),
        "burlap": make_clay_material("mat_burlap", (0.62, 0.49, 0.31), roughness=0.94),
        "twine": make_clay_material("mat_twine", (0.72, 0.62, 0.42), roughness=0.92),
        "gold": make_clay_material("mat_gold", (0.90, 0.68, 0.16), roughness=0.28, metallic=0.80),
    }


def build_alchemist():
    clear_scene()
    m = make_mats()
    root = make_empty("Root")

    # Torso pivot at hip height
    torso = make_empty("Torso", (0, 0, 0.36), parent=root)
    coat_parts = []
    # Stout pear-shaped tunic
    coat_parts.append(sculpt_clay(add_prim("Tunic", 'lathe', profile=[
        (0.32, 0.0), (0.34, 0.14), (0.32, 0.34), (0.27, 0.50), (0.20, 0.58), (0.14, 0.60)
    ], segments=14, cap_bottom=True, cap_top=True, mat=m["robe"], parent=torso), subsurf=0, lump_amp=0.012, lump_freq=4.5, seed=1, uv_scale=1.1))
    # Subtle soft tunic hem
    coat_parts.append(sculpt_clay(add_prim("Hem", 'torus', loc=(0, 0, 0.025), major=0.315, minor=0.024, major_seg=14, min_s=6, mat=m["robe_dark"], parent=torso), subsurf=0, lump_amp=0.008, lump_freq=6.0, seed=2))
    # Slim fitted leather belt + brass buckle + layered brass studs
    coat_parts.append(sculpt_clay(add_prim("Belt", 'torus', loc=(0, 0, 0.25), major=0.325, minor=0.022, major_seg=14, min_seg=6, mat=m["leather"], parent=torso), subsurf=0, lump_amp=0.004, seed=3))
    coat_parts.append(sculpt_clay(add_prim("Buckle", 'box', loc=(0, -0.345, 0.25), size=(0.095, 0.04, 0.085), mat=m["brass"], parent=torso), bevel_width=0.008, bevel_segments=1, subsurf=0, lump_amp=0.003, seed=4))
    for bi, ang in enumerate([-0.9, -0.45, 0.45, 0.9, 2.2, 3.14, 4.0]):
        coat_parts.append(sculpt_clay(add_prim(f"BeltStud_{bi}", 'sphere', loc=(math.sin(ang) * 0.342, -math.cos(ang) * 0.342, 0.25), radius=0.016, u_seg=7, v_seg=5, mat=m["brass"], parent=torso), subsurf=0, lump_amp=0.001, seed=25 + bi))
    # Brass alchemist star/crescent chest medallion hanging on front sash
    coat_parts.append(sculpt_clay(add_prim("Medallion", 'cylinder', loc=(0.14, -0.315, 0.40), rot=(math.pi * 0.5, 0, 0), r1=0.044, r2=0.040, depth=0.020, segments=6, mat=m["gold"], parent=torso), bevel_width=0.005, bevel_segments=1, subsurf=0, lump_amp=0.002, seed=29))
    # Slim diagonal potion bandolier + 3 tiny corked vials across front
    coat_parts.append(sculpt_clay(add_prim("Sash", 'torus', loc=(0, 0, 0.35), rot=(0.0, 0.62, 0.0), major=0.325, minor=0.017, major_seg=14, min_s=6, mat=m["leather"], parent=torso), subsurf=0, lump_amp=0.003, seed=5))
    for i, (vx, vz, vmat) in enumerate([(-0.13, 0.46, m["vial_amber"]), (0.0, 0.36, m["vial_violet"]), (0.13, 0.26, m["vial_green"])]):
        coat_parts.append(sculpt_clay(add_prim(f"BandVial_{i}", 'sphere', loc=(vx, -0.305, vz), scale=(0.032, 0.032, 0.044), u_seg=10, v_seg=8, mat=vmat, parent=torso), subsurf=0, lump_amp=0.002, seed=10 + i))
        coat_parts.append(sculpt_clay(add_prim(f"BandCork_{i}", 'cylinder', loc=(vx, -0.305, vz + 0.042), r1=0.017, r2=0.020, depth=0.024, segments=8, mat=m["cork"], parent=torso), subsurf=0, lump_amp=0.001, seed=20 + i))
    # Side leather pouch
    coat_parts.append(sculpt_clay(add_prim("Pouch", 'box', loc=(-0.33, -0.02, 0.18), rot=(0.1, 0.25, 0.1), size=(0.13, 0.17, 0.18), mat=m["leather_dark"], parent=torso), bevel_width=0.02, bevel_segments=1, subsurf=0, lump_amp=0.008, seed=6))
    coat_parts.append(sculpt_clay(add_prim("PouchFlap", 'box', loc=(-0.35, -0.02, 0.24), rot=(0, 0.3, 0), size=(0.13, 0.18, 0.07), mat=m["leather"], parent=torso), bevel_width=0.015, bevel_segments=1, subsurf=0, lump_amp=0.005, seed=7))
    # Draped soft shoulder capelet with slim tucked edge trim (zero tire-tube ring!)
    coat_parts.append(sculpt_clay(add_prim("Cape", 'lathe', profile=[
        (0.355, 0.43), (0.325, 0.52), (0.20, 0.59)
    ], segments=14, cap_bottom=True, cap_top=True, mat=m["robe_dark"], parent=torso), subsurf=0, lump_amp=0.008, lump_freq=6.0, seed=8))
    coat_parts.append(sculpt_clay(add_prim("CapeTrim", 'torus', loc=(0, 0, 0.435), major=0.352, minor=0.014, major_seg=14, min_s=6, mat=m["leather"], parent=torso), subsurf=0, lump_amp=0.003, seed=9))
    join_objects(coat_parts, "TorsoMesh")

    # Head pivot seated snugly onto shoulders/capelet
    head = make_empty("Head", (0, 0, 0.50), parent=torso)
    head_parts = []
    head_parts.append(sculpt_clay(add_prim("Skull", 'sphere', loc=(0, 0, 0.18), scale=(0.22, 0.21, 0.21), u_seg=14, v_seg=10, mat=m["skin"], parent=head), subsurf=0, lump_amp=0.006, lump_freq=5.5, seed=30))
    # Bulbous rosy clay nose
    head_parts.append(sculpt_clay(add_prim("Nose", 'sphere', loc=(0, -0.22, 0.17), scale=(0.068, 0.080, 0.060), u_seg=10, v_seg=8, mat=m["skin_nose"], parent=head), subsurf=0, lump_amp=0.004, seed=31))
    # Round ears
    for s in (-1, 1):
        head_parts.append(sculpt_clay(add_prim(f"Ear_{s}", 'sphere', loc=(s * 0.21, 0.0, 0.17), scale=(0.048, 0.044, 0.068), u_seg=8, v_seg=6, mat=m["skin"], parent=head), subsurf=0, lump_amp=0.003, seed=32 + s))
        # Bead eyes
        head_parts.append(sculpt_clay(add_prim(f"Eye_{s}", 'sphere', loc=(s * 0.082, -0.195, 0.22), radius=0.030, u_seg=8, v_seg=6, mat=m["eye_black"], parent=head), subsurf=0, lump_amp=0.0, seed=34))
        # Bushy white eyebrows
        head_parts.append(sculpt_clay(add_prim(f"Brow_{s}", 'box', loc=(s * 0.085, -0.205, 0.265), rot=(0, s * -0.18, 0), size=(0.11, 0.04, 0.04), mat=m["beard"], parent=head), bevel_width=0.012, bevel_segments=1, subsurf=0, lump_amp=0.004, seed=36 + s))
    # Fluffy sculpted clay beard & mustache overlapping chin & chest
    head_parts.append(sculpt_clay(add_prim("BeardMain", 'sphere', loc=(0, -0.15, 0.02), scale=(0.20, 0.14, 0.17), u_seg=12, v_seg=8, mat=m["beard"], parent=head), subsurf=0, lump_amp=0.014, lump_freq=8.0, seed=40))
    head_parts.append(sculpt_clay(add_prim("BeardTip", 'sphere', loc=(0, -0.17, -0.10), scale=(0.11, 0.085, 0.10), u_seg=8, v_seg=6, mat=m["beard"], parent=head), subsurf=0, lump_amp=0.010, lump_freq=9.0, seed=41))
    for s in (-1, 1):
        head_parts.append(sculpt_clay(add_prim(f"Mustache_{s}", 'sphere', loc=(s * 0.08, -0.22, 0.10), rot=(0, s * 0.25, 0), scale=(0.085, 0.046, 0.046), u_seg=8, v_seg=6, mat=m["beard"], parent=head), subsurf=0, lump_amp=0.005, seed=42 + s))

    # Crooked pointed wizard hat sitting snugly down over top third of skull
    hat_parts = []
    hat_parts.append(sculpt_clay(add_prim("HatBrim", 'cylinder', loc=(0, 0.01, 0.31), rot=(0.06, 0.03, 0.0), r1=0.40, r2=0.38, depth=0.06, segments=16, mat=m["robe"], parent=head), bevel_width=0.018, bevel_segments=1, subsurf=0, lump_amp=0.014, lump_freq=5.0, seed=50))
    hat_parts.append(sculpt_clay(add_prim("HatBand", 'torus', loc=(0, 0.01, 0.34), rot=(0.06, 0.03, 0.0), major=0.23, minor=0.024, major_seg=14, min_seg=6, mat=m["leather"], parent=head), subsurf=0, lump_amp=0.005, seed=51))
    hat_parts.append(sculpt_clay(add_prim("HatBuckle", 'box', loc=(-0.18, -0.15, 0.345), rot=(0.06, 0.03, -0.7), size=(0.065, 0.028, 0.052), mat=m["brass"], parent=head), bevel_width=0.006, bevel_segments=1, subsurf=0, lump_amp=0.002, seed=55))
    # Sculpted leather goggle strap wrapping around hat crown with brass rivets
    hat_parts.append(sculpt_clay(add_prim("GoggleStrap", 'torus', loc=(0, 0.01, 0.365), rot=(0.06, 0.03, 0.0), major=0.228, minor=0.016, major_seg=16, min_seg=6, mat=m["leather_dark"], parent=head), subsurf=0, lump_amp=0.003, seed=59))
    for s in (-1, 1):
        hat_parts.append(sculpt_clay(add_prim(f"GogRivet_{s}", 'sphere', loc=(s * 0.222, -0.05, 0.365), radius=0.016, u_seg=7, v_seg=5, mat=m["brass"], parent=head), subsurf=0, lump_amp=0.001, seed=59 + s))
    hat_parts.append(sculpt_clay(add_prim("HatCone1", 'cylinder', loc=(0, 0.03, 0.45), rot=(0.14, 0.08, 0.0), r1=0.23, r2=0.14, depth=0.26, segments=12, mat=m["robe"], parent=head), subsurf=0, lump_amp=0.012, lump_freq=6.0, seed=52))
    hat_parts.append(sculpt_clay(add_prim("HatCone2", 'cylinder', loc=(0.03, 0.11, 0.61), rot=(0.45, 0.25, 0.0), r1=0.14, r2=0.04, depth=0.26, segments=12, mat=m["robe"], parent=head), subsurf=0, lump_amp=0.011, lump_freq=7.0, seed=53))
    hat_parts.append(sculpt_clay(add_prim("HatTip", 'sphere', loc=(0.09, 0.22, 0.67), radius=0.044, u_seg=8, v_seg=6, mat=m["robe"], parent=head), subsurf=0, lump_amp=0.005, seed=54))
    # Brass goggles sitting over brow on hat rim
    for s in (-1, 1):
        hat_parts.append(sculpt_clay(add_prim(f"GoggleRim_{s}", 'torus', loc=(s * 0.092, -0.22, 0.36), rot=(math.pi * 0.5 - 0.12, 0, s * 0.15), major=0.070, minor=0.018, major_seg=12, min_s=6, mat=m["brass"], parent=head), subsurf=0, lump_amp=0.003, seed=56 + s))
        hat_parts.append(sculpt_clay(add_prim(f"GoggleLens_{s}", 'cylinder', loc=(s * 0.092, -0.225, 0.36), rot=(math.pi * 0.5 - 0.12, 0, s * 0.15), r1=0.058, r2=0.058, depth=0.022, segments=12, mat=m["lens"], parent=head), subsurf=0, lump_amp=0.0, seed=58 + s))
    join_objects(head_parts + hat_parts, "HeadMesh")

    # Left & Right Arms anchored cleanly inside capelet shoulders
    for side, name in [(-1, "LeftArm"), (1, "RightArm")]:
        arm_pivot = make_empty(name, (side * 0.28, 0.0, 0.44), parent=torso)
        arm_parts = [
            sculpt_clay(add_prim(f"{name}_Upper", 'cylinder', loc=(side * 0.06, -0.02, -0.09), rot=(0.35, side * -0.30, 0), r1=0.092, r2=0.078, depth=0.28, segments=10, mat=m["robe"], parent=arm_pivot), subsurf=0, lump_amp=0.008, seed=60 + side),
            sculpt_clay(add_prim(f"{name}_Cuff", 'torus', loc=(side * 0.10, -0.08, -0.19), rot=(0.45, side * -0.25, 0), major=0.086, minor=0.018, major_seg=10, min_s=6, mat=m["leather"], parent=arm_pivot), subsurf=0, lump_amp=0.004, seed=62 + side),
            sculpt_clay(add_prim(f"{name}_Hand", 'sphere', loc=(side * 0.12, -0.12, -0.255), scale=(0.066, 0.078, 0.058), u_seg=10, v_seg=8, mat=m["skin"], parent=arm_pivot), subsurf=0, lump_amp=0.003, seed=64 + side),
            sculpt_clay(add_prim(f"{name}_Thumb", 'sphere', loc=(side * 0.072, -0.175, -0.228), scale=(0.032, 0.044, 0.030), u_seg=8, v_seg=6, mat=m["skin"], parent=arm_pivot), subsurf=0, lump_amp=0.002, seed=65 + side),
            sculpt_clay(add_prim(f"{name}_Fingers", 'box', loc=(side * 0.125, -0.175, -0.268), rot=(0.35, 0, side * -0.2), size=(0.075, 0.048, 0.038), mat=m["skin"], parent=arm_pivot), bevel_width=0.012, bevel_segments=1, subsurf=0, lump_amp=0.002, seed=68 + side),
        ]
        if side == 1:
            arm_parts.append(sculpt_clay(add_prim("HeldFlask", 'sphere', loc=(0.14, -0.18, -0.22), scale=(0.080, 0.080, 0.088), u_seg=10, v_seg=8, mat=m["vial_amber"], parent=arm_pivot), subsurf=0, lump_amp=0.003, seed=66))
            arm_parts.append(sculpt_clay(add_prim("HeldNeck", 'cylinder', loc=(0.14, -0.18, -0.12), r1=0.034, r2=0.040, depth=0.065, segments=8, mat=m["cork"], parent=arm_pivot), subsurf=0, lump_amp=0.002, seed=67))
        join_objects(arm_parts, f"{name}Mesh")

    # Legs & chunky warm-brown cuffed boots
    for side, name in [(-1, "LeftLeg"), (1, "RightLeg")]:
        leg_pivot = make_empty(name, (side * 0.15, 0.0, 0.34), parent=root)
        leg_parts = [
            sculpt_clay(add_prim(f"{name}_Shin", 'cylinder', loc=(0, 0, -0.15), r1=0.095, r2=0.085, depth=0.22, segments=10, mat=m["leather_dark"], parent=leg_pivot), subsurf=0, lump_amp=0.006, seed=70 + side),
            sculpt_clay(add_prim(f"{name}_Cuff", 'torus', loc=(0, 0, -0.12), major=0.096, minor=0.020, major_seg=10, min_s=6, mat=m["leather"], parent=leg_pivot), subsurf=0, lump_amp=0.004, seed=72 + side),
            sculpt_clay(add_prim(f"{name}_Boot", 'box', loc=(0, -0.065, -0.275), size=(0.175, 0.255, 0.12), mat=m["leather_dark"], parent=leg_pivot), bevel_width=0.042, bevel_segments=1, subsurf=0, lump_amp=0.006, seed=74 + side),
        ]
        join_objects(leg_parts, f"{name}Mesh")

    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("alchemist", all_objs)


def add_goblin_head(head, m, skin_mat, scale=1.0, seed=100, goggles=False):
    parts = []
    # Hunched bumpy goblin skull (clean mesh density for wireframe legibility)
    parts.append(sculpt_clay(add_prim("GSkull", 'sphere', loc=(0, -0.02 * scale, 0.15 * scale), scale=(0.19 * scale, 0.18 * scale, 0.17 * scale), u_seg=12, v_seg=9, mat=skin_mat, parent=head), subsurf=0, lump_amp=0.010 * scale, lump_freq=6.5, seed=seed))
    # Big crooked pointy clay ear blades
    for s in (-1, 1):
        parts.append(sculpt_clay(add_prim(f"GEar_{s}", 'cylinder', loc=(s * 0.24 * scale, 0.01 * scale, 0.19 * scale), rot=(0.06, s * 1.18, s * -0.18), scale=(1.0, 0.44, 0.90), r1=0.072 * scale, r2=0.018 * scale, depth=0.28 * scale, segments=8, mat=skin_mat, parent=head), subsurf=0, lump_amp=0.008 * scale, seed=seed + 2 + s))
    # Continuous smooth sculpted goblin hooked nose (no ball-on-stick!)
    parts.append(sculpt_clay(add_prim("GNose", 'lathe', loc=(0, -0.135 * scale, 0.15 * scale), rot=(1.55, 0, 0), profile=[
        (0.056 * scale, -0.02 * scale), (0.048 * scale, 0.04 * scale), (0.040 * scale, 0.095 * scale), (0.026 * scale, 0.125 * scale), (0.008 * scale, 0.135 * scale)
    ], segments=10, cap_bottom=True, cap_top=True, mat=m["goblin_light"], parent=head), subsurf=0, lump_amp=0.005 * scale, seed=seed + 5))
    # Mischievous grin mouth recess + 2 playful rounded clay fangs
    parts.append(sculpt_clay(add_prim("GMouth", 'box', loc=(0, -0.150 * scale, 0.062 * scale), size=(0.155 * scale, 0.058 * scale, 0.045 * scale), mat=m["mouth_dark"], parent=head), bevel_width=0.012 * scale, bevel_segments=1, subsurf=0, lump_amp=0.002 * scale, seed=seed + 6))
    for i, tx in enumerate([-0.048, 0.048]):
        parts.append(sculpt_clay(add_prim(f"GTooth_{i}", 'cylinder', loc=(tx * scale, -0.172 * scale, 0.075 * scale), r1=0.015 * scale, r2=0.006 * scale, depth=0.028 * scale, segments=6, mat=m["tooth"], parent=head), subsurf=0, lump_amp=0.0, seed=seed + 10 + i))
    # Glossy bead eyes + mischievous brow ridges
    for s in (-1, 1):
        parts.append(sculpt_clay(add_prim(f"GEye_{s}", 'sphere', loc=(s * 0.072 * scale, -0.148 * scale, 0.178 * scale), radius=0.036 * scale, u_seg=8, v_seg=6, mat=m["eye_amber"], parent=head), subsurf=0, lump_amp=0.0, seed=seed + 15))
        parts.append(sculpt_clay(add_prim(f"GPupil_{s}", 'sphere', loc=(s * 0.072 * scale, -0.174 * scale, 0.178 * scale), radius=0.019 * scale, u_seg=6, v_seg=5, mat=m["eye_black"], parent=head), subsurf=0, lump_amp=0.0, seed=seed + 16))
        parts.append(sculpt_clay(add_prim(f"GBrow_{s}", 'box', loc=(s * 0.074 * scale, -0.158 * scale, 0.228 * scale), rot=(0, s * -0.38, 0), size=(0.105 * scale, 0.045 * scale, 0.038 * scale), mat=skin_mat, parent=head), bevel_width=0.01 * scale, bevel_segments=1, subsurf=0, lump_amp=0.004 * scale, seed=seed + 17 + s))
        if goggles:
            parts.append(sculpt_clay(add_prim(f"BGogRim_{s}", 'torus', loc=(s * 0.080 * scale, -0.185 * scale, 0.19 * scale), rot=(math.pi * 0.5, 0, s * 0.12), major=0.056 * scale, minor=0.016 * scale, major_seg=10, min_s=6, mat=m["brass"], parent=head), subsurf=0, lump_amp=0.003 * scale, seed=seed + 22 + s))
    return parts


def add_tattered_loincloth(torso, m, skin_mat, scale=1.0, seed=500):
    """Sculpted olive pelvis cap + hip belt + 7 thin tapered splayed matte clay leather rags."""
    parts = [
        sculpt_clay(add_prim(f"GPelvis_{seed}", 'sphere', loc=(0, 0.0, 0.06 * scale), scale=(0.18 * scale, 0.16 * scale, 0.12 * scale), u_seg=10, v_seg=7, mat=skin_mat, parent=torso), subsurf=0, lump_amp=0.008 * scale, seed=seed),
        sculpt_clay(add_prim(f"GBelt_{seed}", 'torus', loc=(0, 0.01 * scale, 0.12 * scale), major=0.185 * scale, minor=0.020 * scale, major_seg=12, min_seg=6, mat=m["leather_dark"], parent=torso), subsurf=0, lump_amp=0.005 * scale, seed=seed + 1),
        sculpt_clay(add_prim(f"GBuckle_{seed}", 'box', loc=(0, -0.178 * scale, 0.12 * scale), size=(0.072 * scale, 0.030 * scale, 0.060 * scale), mat=m["brass"], parent=torso), bevel_width=0.007 * scale, bevel_segments=1, subsurf=0, lump_amp=0.002 * scale, seed=seed + 2),
    ]
    n_flaps = 7
    lengths = [0.19, 0.14, 0.18, 0.15, 0.20, 0.14, 0.17]
    for i in range(n_flaps):
        ang = (i / n_flaps) * math.pi * 2.0 + 0.18
        r = 0.182 * scale
        fx = math.cos(ang) * r
        fy = math.sin(ang) * r
        fh = lengths[i] * scale
        fw = (0.125 + (i % 2) * 0.028) * scale
        tilt = 0.26 + (i % 3) * 0.05
        flap = add_prim(
            f"Flap_{seed}_{i}", 'box',
            loc=(fx, fy, (0.10 - fh * 0.36) * scale),
            rot=(math.sin(ang) * tilt, -math.cos(ang) * tilt, ang + math.pi * 0.5),
            size=(fw, 0.022 * scale, fh),
            mat=m["leather_rag"], parent=torso,
        )
        # Taper bottom hem asymmetrically so flaps read as torn clay leather rags, not thick blocks!
        for v in flap.data.vertices:
            if v.co.z < (0.10 - fh * 0.42) * scale:
                v.co.x = fx + (v.co.x - fx) * 0.62
                v.co.y = fy + (v.co.y - fy) * 0.62
        parts.append(sculpt_clay(flap, bevel_width=0.007 * scale, bevel_segments=1, subsurf=0, lump_amp=0.009 * scale, lump_freq=10.0, seed=seed + 10 + i))
    return parts


def build_goblin_grunt():
    clear_scene()
    m = make_mats()
    root = make_empty("Root")

    torso = make_empty("Torso", (0, 0, 0.28), parent=root)
    tp = [
        sculpt_clay(add_prim("GBelly", 'sphere', loc=(0, 0.02, 0.20), scale=(0.20, 0.18, 0.22), u_seg=12, v_seg=9, mat=m["goblin"], parent=torso), subsurf=0, lump_amp=0.011, seed=101),
    ] + add_tattered_loincloth(torso, m, m["goblin"], scale=1.0, seed=102)
    join_objects(tp, "TorsoMesh")

    head = make_empty("Head", (0, -0.04, 0.36), parent=torso)
    join_objects(add_goblin_head(head, m, m["goblin"], scale=1.0, seed=110), "HeadMesh")

    from mathutils import Euler, Vector

    for side, name in [(-1, "LeftArm"), (1, "RightArm")]:
        ap = make_empty(name, (side * 0.175, 0.0, 0.30), parent=torso)
        shld = Vector((side * -0.010, -0.005, -0.018))
        if side == 1:
            # Right arm angled outward-forward holding club clearly away from face/grin!
            hand = Vector((0.158, -0.128, -0.145))
        else:
            hand = Vector((-0.075, -0.115, -0.195))
        mid = (shld + hand) * 0.5
        arm_vec = hand - shld
        arm_rot = tuple(arm_vec.to_track_quat('Z', 'Y').to_euler('XYZ'))
        parts = [
            sculpt_clay(add_prim(f"{name}_Shld", 'sphere', loc=tuple(shld), radius=0.056, u_seg=8, v_seg=6, mat=m["goblin"], parent=ap), subsurf=0, lump_amp=0.004, seed=119 + side),
            sculpt_clay(add_prim(f"{name}_Limb", 'cylinder', loc=tuple(mid), rot=arm_rot, r1=0.054, r2=0.044, depth=arm_vec.length + 0.02, segments=8, mat=m["goblin"], parent=ap), subsurf=0, lump_amp=0.005, seed=120 + side),
            sculpt_clay(add_prim(f"{name}_Hand", 'sphere', loc=tuple(hand), radius=0.056, u_seg=8, v_seg=6, mat=m["goblin_light"], parent=ap), subsurf=0, lump_amp=0.004, seed=122 + side),
        ]
        if side == 1:
            # Club pitched/yawed 35-45 deg outward-forward so goblin snarl & fangs read clearly at low angle!
            club_rot = (0.54, 0.78, 0.0)
            grip_offset = Euler(club_rot, 'XYZ').to_matrix() @ Vector((0.0, 0.0, -0.14))
            club_loc = tuple(hand - grip_offset)
            club_obj = sculpt_clay(add_prim("Club", 'lathe', loc=club_loc, rot=club_rot, profile=[
                (0.032, -0.19), (0.042, -0.02), (0.068, 0.12), (0.086, 0.22), (0.058, 0.28)
            ], segments=10, cap_bottom=True, cap_top=True, mat=m["wood"], parent=ap), subsurf=0, lump_amp=0.008, lump_freq=10.0, seed=125)
            band_obj = sculpt_clay(add_prim("ClubBand", 'lathe', loc=club_loc, rot=club_rot, profile=[
                (0.072, 0.14), (0.088, 0.145), (0.090, 0.185), (0.076, 0.19)
            ], segments=10, cap_bottom=True, cap_top=True, mat=m["iron"], parent=ap), subsurf=0, lump_amp=0.003, seed=126)
            parts.extend([club_obj, band_obj])
        join_objects(parts, f"{name}Mesh")

    for side, name in [(-1, "LeftLeg"), (1, "RightLeg")]:
        lp = make_empty(name, (side * 0.12, 0.0, 0.28), parent=root)
        # Flat-soled grounded clay feet!
        parts = [
            sculpt_clay(add_prim(f"{name}_Leg", 'cylinder', loc=(0, 0, -0.12), r1=0.070, r2=0.056, depth=0.22, segments=8, mat=m["goblin"], parent=lp), subsurf=0, lump_amp=0.006, seed=130 + side),
            sculpt_clay(add_prim(f"{name}_Foot", 'box', loc=(0, -0.065, -0.245), size=(0.135, 0.225, 0.082), mat=m["goblin_light"], parent=lp), bevel_width=0.028, bevel_segments=1, subsurf=0, lump_amp=0.004, seed=132 + side),
        ]
        join_objects(parts, f"{name}Mesh")

    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("goblin_grunt", all_objs)


def build_goblin_bomber():
    clear_scene()
    m = make_mats()
    root = make_empty("Root")

    torso = make_empty("Torso", (0, 0, 0.26), parent=root)
    tp = [
        sculpt_clay(add_prim("BBody", 'sphere', loc=(0, 0.02, 0.18), scale=(0.18, 0.17, 0.20), u_seg=14, v_seg=12, mat=m["goblin_sage"], parent=torso), subsurf=0, lump_amp=0.011, seed=201),
        sculpt_clay(add_prim("BSatchel", 'box', loc=(-0.18, 0.04, 0.16), rot=(0, 0.2, 0.1), size=(0.10, 0.16, 0.18), mat=m["leather"], parent=torso), bevel_width=0.02, subsurf=0, lump_amp=0.007, seed=203),
    ] + add_tattered_loincloth(torso, m, m["goblin_sage"], scale=0.95, seed=204)
    join_objects(tp, "TorsoMesh")

    head = make_empty("Head", (0, -0.04, 0.33), parent=torso)
    join_objects(add_goblin_head(head, m, m["goblin_sage"], scale=0.98, seed=210, goggles=True), "HeadMesh")

    for side, name in [(-1, "LeftArm"), (1, "RightArm")]:
        ap = make_empty(name, (side * 0.17, 0.0, 0.29), parent=torso)
        shld = Vector((side * -0.010, -0.005, -0.018))
        hand = Vector((side * 0.06, -0.14, -0.18))
        mid = (shld + hand) * 0.5
        arm_vec = hand - shld
        arm_rot = tuple(arm_vec.to_track_quat('Z', 'Y').to_euler('XYZ'))
        parts = [
            sculpt_clay(add_prim(f"{name}_Shld", 'sphere', loc=tuple(shld), radius=0.056, u_seg=8, v_seg=6, mat=m["goblin_sage"], parent=ap), subsurf=0, lump_amp=0.004, seed=219 + side),
            sculpt_clay(add_prim(f"{name}_Limb", 'cylinder', loc=tuple(mid), rot=arm_rot, r1=0.054, r2=0.044, depth=arm_vec.length + 0.02, segments=8, mat=m["goblin_sage"], parent=ap), subsurf=0, lump_amp=0.005, seed=220 + side),
            sculpt_clay(add_prim(f"{name}_Hand", 'sphere', loc=tuple(hand), radius=0.056, u_seg=8, v_seg=6, mat=m["goblin_light"], parent=ap), subsurf=0, lump_amp=0.004, seed=222 + side),
        ]
        if side == 1:
            # Round smoking clay bomb held forward
            parts.append(sculpt_clay(add_prim("Bomb", 'sphere', loc=(-0.02, -0.24, -0.16), radius=0.125, u_seg=12, v_seg=10, mat=m["iron"], parent=ap), subsurf=0, lump_amp=0.008, seed=225))
            parts.append(sculpt_clay(add_prim("BombNeck", 'cylinder', loc=(-0.02, -0.24, -0.03), r1=0.042, r2=0.038, depth=0.05, segments=10, mat=m["brass"], parent=ap), subsurf=0, lump_amp=0.003, seed=226))
            parts.append(sculpt_clay(add_prim("BombSpark", 'sphere', loc=(-0.02, -0.26, 0.03), radius=0.038, u_seg=8, v_seg=6, mat=m["fuse"], parent=ap), subsurf=0, lump_amp=0.005, seed=227))
        join_objects(parts, f"{name}Mesh")

    for side, name in [(-1, "LeftLeg"), (1, "RightLeg")]:
        lp = make_empty(name, (side * 0.11, 0.0, 0.26), parent=root)
        parts = [
            sculpt_clay(add_prim(f"{name}_Leg", 'cylinder', loc=(0, 0, -0.12), r1=0.066, r2=0.054, depth=0.20, segments=8, mat=m["goblin_sage"], parent=lp), subsurf=0, lump_amp=0.006, seed=230 + side),
            sculpt_clay(add_prim(f"{name}_Foot", 'box', loc=(0, -0.06, -0.228), size=(0.130, 0.215, 0.078), mat=m["goblin_light"], parent=lp), bevel_width=0.026, bevel_segments=1, subsurf=0, lump_amp=0.004, seed=232 + side),
        ]
        join_objects(parts, f"{name}Mesh")

    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("goblin_bomber", all_objs)


def build_goblin_brute():
    clear_scene()
    m = make_mats()
    root = make_empty("Root")

    torso = make_empty("Torso", (0, 0, 0.36), parent=root)
    tp = [
        sculpt_clay(add_prim("BrBody", 'sphere', loc=(0, 0.02, 0.28), scale=(0.33, 0.29, 0.32), u_seg=16, v_seg=12, mat=m["goblin"], parent=torso), subsurf=0, lump_amp=0.020, seed=301),
        # Brass shoulder pauldrons with forged rivets
        sculpt_clay(add_prim("PauldronL", 'sphere', loc=(-0.34, 0.0, 0.44), scale=(0.14, 0.17, 0.14), u_seg=12, v_seg=8, mat=m["brass"], parent=torso), subsurf=0, lump_amp=0.010, seed=303),
        sculpt_clay(add_prim("PauldronR", 'sphere', loc=(0.34, 0.0, 0.44), scale=(0.14, 0.17, 0.14), u_seg=12, v_seg=8, mat=m["brass"], parent=torso), subsurf=0, lump_amp=0.010, seed=304),
        sculpt_clay(add_prim("PRivetL", 'sphere', loc=(-0.45, -0.06, 0.46), radius=0.026, u_seg=7, v_seg=5, mat=m["iron"], parent=torso), subsurf=0, lump_amp=0.002, seed=312),
        sculpt_clay(add_prim("PRivetR", 'sphere', loc=(0.45, -0.06, 0.46), radius=0.026, u_seg=7, v_seg=5, mat=m["iron"], parent=torso), subsurf=0, lump_amp=0.002, seed=313),
        # Crossed leather harness straps hugging chest cleanly around keg
        sculpt_clay(add_prim("KegStrapL", 'torus', loc=(-0.10, 0.14, 0.34), rot=(0.35, 0.55, 0), major=0.295, minor=0.018, major_seg=14, min_seg=6, mat=m["leather_dark"], parent=torso), subsurf=0, lump_amp=0.003, seed=314),
        sculpt_clay(add_prim("KegStrapR", 'torus', loc=(0.10, 0.14, 0.34), rot=(0.35, -0.55, 0), major=0.295, minor=0.018, major_seg=14, min_seg=6, mat=m["leather_dark"], parent=torso), subsurf=0, lump_amp=0.003, seed=315),
        # Massive strapped volatile powder keg on back!
        sculpt_clay(add_prim("KegBody", 'lathe', loc=(0, 0.34, 0.42), rot=(0.22, 0, 0), profile=[
            (0.20, -0.32), (0.28, -0.16), (0.30, 0.0), (0.28, 0.16), (0.20, 0.32)
        ], segments=16, cap_bottom=True, cap_top=True, mat=m["keg_red"], parent=torso), subsurf=0, lump_amp=0.012, seed=305),
        sculpt_clay(add_prim("KegHoop1", 'torus', loc=(0, 0.30, 0.25), rot=(0.22, 0, 0), major=0.26, minor=0.025, major_seg=16, min_s=7, mat=m["iron"], parent=torso), subsurf=0, lump_amp=0.005, seed=306),
        sculpt_clay(add_prim("KegHoop2", 'torus', loc=(0, 0.38, 0.58), rot=(0.22, 0, 0), major=0.26, minor=0.025, major_seg=16, min_s=7, mat=m["iron"], parent=torso), subsurf=0, lump_amp=0.005, seed=307),
        sculpt_clay(add_prim("KegFuse", 'sphere', loc=(0, 0.42, 0.78), radius=0.068, u_seg=10, v_seg=8, mat=m["fuse"], parent=torso), subsurf=0, lump_amp=0.010, seed=308),
    ] + add_tattered_loincloth(torso, m, m["goblin"], scale=1.48, seed=309)
    join_objects(tp, "TorsoMesh")

    head = make_empty("Head", (0, -0.06, 0.50), parent=torso)
    hp = add_goblin_head(head, m, m["goblin"], scale=1.24, seed=310)
    # Chunky tusks
    for s in (-1, 1):
        hp.append(sculpt_clay(add_prim(f"Tusk_{s}", 'cylinder', loc=(s * 0.09, -0.24, 0.08), rot=(-0.3, s * 0.2, 0), r1=0.024, r2=0.006, depth=0.09, segments=8, mat=m["tooth"], parent=head), subsurf=0, lump_amp=0.003, seed=318 + s))
    join_objects(hp, "HeadMesh")

    for side, name in [(-1, "LeftArm"), (1, "RightArm")]:
        ap = make_empty(name, (side * 0.32, 0.0, 0.38), parent=torso)
        parts = [
            sculpt_clay(add_prim(f"{name}_Limb", 'cylinder', loc=(side * 0.06, -0.04, -0.15), rot=(0.3, side * -0.22, 0), r1=0.105, r2=0.088, depth=0.36, segments=12, mat=m["goblin"], parent=ap), subsurf=0, lump_amp=0.012, seed=320 + side),
            sculpt_clay(add_prim(f"{name}_Fist", 'sphere', loc=(side * 0.10, -0.10, -0.34), radius=0.10, u_seg=10, v_seg=8, mat=m["goblin_light"], parent=ap), subsurf=0, lump_amp=0.009, seed=322 + side),
        ]
        join_objects(parts, f"{name}Mesh")

    for side, name in [(-1, "LeftLeg"), (1, "RightLeg")]:
        lp = make_empty(name, (side * 0.19, 0.0, 0.36), parent=root)
        parts = [
            sculpt_clay(add_prim(f"{name}_Leg", 'cylinder', loc=(0, 0, -0.16), r1=0.112, r2=0.094, depth=0.28, segments=10, mat=m["goblin"], parent=lp), subsurf=0, lump_amp=0.010, seed=330 + side),
            sculpt_clay(add_prim(f"{name}_Foot", 'box', loc=(0, -0.085, -0.312), size=(0.195, 0.30, 0.115), mat=m["goblin_light"], parent=lp), bevel_width=0.036, bevel_segments=1, subsurf=0, lump_amp=0.006, seed=332 + side),
        ]
        join_objects(parts, f"{name}Mesh")

    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("goblin_brute", all_objs)


def build_goblin_thief():
    """Crouched agile goblin thief (~0.76 x 0.64 x 1.02m) with plum burglar hood & LootBag child."""
    clear_scene()
    m = make_mats()
    root = make_empty("Root")

    # Crouched forward-leaning torso pivot
    torso = make_empty("Torso", (0, 0, 0.27), parent=root)
    tp = [
        # Hunched agile burglar body wearing dark plum vest
        sculpt_clay(add_prim("TBody", 'sphere', loc=(0, 0.01, 0.19), rot=(0.24, 0, 0), scale=(0.18, 0.17, 0.22), u_seg=12, v_seg=9, mat=m["thief_hood"], parent=torso), subsurf=0, lump_amp=0.010, seed=401),
        sculpt_clay(add_prim("TChestSkin", 'sphere', loc=(0, -0.06, 0.24), scale=(0.11, 0.08, 0.10), u_seg=10, v_seg=7, mat=m["goblin_sage"], parent=torso), subsurf=0, lump_amp=0.005, seed=402),
        # Slim burglar shoulder collar + wrap scarf
        sculpt_clay(add_prim("TCollar", 'torus', loc=(0, -0.01, 0.34), rot=(0.26, 0, 0), major=0.17, minor=0.028, major_seg=14, min_seg=6, mat=m["thief_hood_dark"], parent=torso), subsurf=0, lump_amp=0.006, seed=403),
        # Crossed leather strap holding loot bag + brass buckle belt
        sculpt_clay(add_prim("TSash", 'torus', loc=(0, 0.01, 0.20), rot=(0.18, 0.62, 0), major=0.19, minor=0.016, major_seg=14, min_seg=6, mat=m["leather_dark"], parent=torso), subsurf=0, lump_amp=0.003, seed=404),
        sculpt_clay(add_prim("TBelt", 'torus', loc=(0, 0.0, 0.10), rot=(0.10, 0, 0), major=0.185, minor=0.022, major_seg=14, min_seg=6, mat=m["leather"], parent=torso), subsurf=0, lump_amp=0.004, seed=405),
        sculpt_clay(add_prim("TBuckle", 'box', loc=(0, -0.195, 0.10), size=(0.075, 0.032, 0.062), mat=m["brass"], parent=torso), bevel_width=0.008, bevel_segments=1, subsurf=0, lump_amp=0.002, seed=406),
        # Side hip coin pouch spilling gleaming gold coins
        sculpt_clay(add_prim("HipPouch", 'sphere', loc=(-0.205, -0.05, 0.085), scale=(0.072, 0.082, 0.086), u_seg=10, v_seg=7, mat=m["leather"], parent=torso), subsurf=0, lump_amp=0.005, seed=408),
        sculpt_clay(add_prim("HipCoin0", 'cylinder', loc=(-0.225, -0.08, 0.155), rot=(0.4, 0.5, 0.2), r1=0.028, r2=0.028, depth=0.012, segments=10, mat=m["gold"], parent=torso), subsurf=0, lump_amp=0.001, seed=409),
        sculpt_clay(add_prim("HipCoin1", 'cylinder', loc=(-0.195, -0.04, 0.165), rot=(-0.3, -0.4, 0.5), r1=0.026, r2=0.026, depth=0.012, segments=10, mat=m["gold"], parent=torso), subsurf=0, lump_amp=0.001, seed=409),
        # Tiny iron burglar prybar tucked into right back belt
        sculpt_clay(add_prim("Prybar", 'cylinder', loc=(0.18, 0.09, 0.08), rot=(0.42, 0.35, -0.2), r1=0.016, r2=0.012, depth=0.26, segments=6, mat=m["iron"], parent=torso), subsurf=0, lump_amp=0.002, seed=426),
        # Small tattered waist cloak/skirt hem
        sculpt_clay(add_prim("TSkirt", 'lathe', loc=(0, 0.01, -0.02), profile=[
            (0.215, 0.0), (0.195, 0.08), (0.165, 0.14)
        ], segments=12, cap_bottom=True, cap_top=True, mat=m["thief_hood_dark"], parent=torso), subsurf=0, lump_amp=0.010, lump_freq=8.0, seed=407),
    ]
    join_objects(tp, "TorsoMesh")

    # Separate LootBag child node slung high over the thief's shoulder under Torso (bold front 3/4 silhouette!)
    loot_bag = make_empty("LootBag", (0.19, 0.14, 0.30), parent=torso)
    bag_parts = [
        # Plump bulging burlap sack angled over the shoulder
        sculpt_clay(add_prim("BagBulge", 'sphere', loc=(0.04, 0.05, -0.02), rot=(-0.22, 0.36, 0.12), scale=(0.20, 0.18, 0.22), u_seg=14, v_seg=10, mat=m["burlap"], parent=loot_bag), subsurf=0, lump_amp=0.017, lump_freq=7.5, seed=440),
        sculpt_clay(add_prim("BagNeck", 'cylinder', loc=(-0.01, 0.01, 0.19), rot=(-0.18, 0.32, 0.08), r1=0.095, r2=0.072, depth=0.11, segments=12, mat=m["burlap"], parent=loot_bag), subsurf=0, lump_amp=0.007, seed=441),
        sculpt_clay(add_prim("BagRuffle", 'lathe', loc=(-0.02, -0.01, 0.24), rot=(-0.18, 0.32, 0.08), profile=[
            (0.068, 0.0), (0.115, 0.048), (0.128, 0.082), (0.078, 0.088)
        ], segments=12, cap_bottom=False, cap_top=True, mat=m["burlap"], parent=loot_bag), subsurf=0, lump_amp=0.010, lump_freq=10.0, seed=442),
        # Twine rope tie around neck + bow knot
        sculpt_clay(add_prim("BagTwine", 'torus', loc=(-0.01, 0.01, 0.195), rot=(-0.18, 0.32, 0.08), major=0.086, minor=0.017, major_seg=14, min_seg=6, mat=m["twine"], parent=loot_bag), subsurf=0, lump_amp=0.003, seed=443),
        sculpt_clay(add_prim("BagKnot", 'sphere', loc=(-0.01, 0.095, 0.205), radius=0.028, u_seg=8, v_seg=6, mat=m["twine"], parent=loot_bag), subsurf=0, lump_amp=0.003, seed=444),
        # 5 bold gleaming gold coins spilling out the open drawstring mouth!
        sculpt_clay(add_prim("PeekCoin0", 'cylinder', loc=(-0.055, -0.03, 0.300), rot=(0.55, 0.35, 0.2), r1=0.058, r2=0.058, depth=0.022, segments=12, mat=m["gold"], parent=loot_bag), bevel_width=0.005, bevel_segments=1, subsurf=0, lump_amp=0.001, seed=445),
        sculpt_clay(add_prim("PeekCoin1", 'cylinder', loc=(0.035, -0.02, 0.312), rot=(-0.48, 0.58, 0.1), r1=0.056, r2=0.056, depth=0.022, segments=12, mat=m["gold"], parent=loot_bag), bevel_width=0.005, bevel_segments=1, subsurf=0, lump_amp=0.001, seed=446),
        sculpt_clay(add_prim("PeekCoin2", 'cylinder', loc=(-0.008, -0.055, 0.328), rot=(0.72, -0.22, 0.4), r1=0.054, r2=0.054, depth=0.022, segments=12, mat=m["gold"], parent=loot_bag), bevel_width=0.005, bevel_segments=1, subsurf=0, lump_amp=0.001, seed=447),
        sculpt_clay(add_prim("PeekCoin3", 'cylinder', loc=(0.068, 0.015, 0.292), rot=(0.35, 0.85, -0.2), r1=0.050, r2=0.050, depth=0.020, segments=12, mat=m["gold"], parent=loot_bag), bevel_width=0.004, bevel_segments=1, subsurf=0, lump_amp=0.001, seed=448),
        sculpt_clay(add_prim("PeekCoin4", 'cylinder', loc=(-0.072, 0.020, 0.285), rot=(-0.30, -0.65, 0.3), r1=0.048, r2=0.048, depth=0.020, segments=12, mat=m["gold"], parent=loot_bag), bevel_width=0.004, bevel_segments=1, subsurf=0, lump_amp=0.001, seed=449),
        # Stitched patch on sack side
        sculpt_clay(add_prim("BagPatch", 'box', loc=(0.185, 0.04, -0.04), rot=(0.15, 0.35, 0.25), size=(0.026, 0.105, 0.095), mat=m["leather"], parent=loot_bag), bevel_width=0.008, bevel_segments=1, subsurf=0, lump_amp=0.003, seed=448),
    ]
    join_objects(bag_parts, "LootBagMesh")

    # Head pivot pushed slightly forward in a sneaky crouch
    head = make_empty("Head", (0, -0.075, 0.33), parent=torso)
    hp = [
        # Goblin head skull
        sculpt_clay(add_prim("ThSkull", 'sphere', loc=(0, -0.01, 0.15), scale=(0.185, 0.175, 0.165), u_seg=12, v_seg=9, mat=m["goblin_sage"], parent=head), subsurf=0, lump_amp=0.008, lump_freq=6.0, seed=410),
        # Pointy ears poking out the sides of the burglar hood
        sculpt_clay(add_prim("ThEarL", 'cylinder', loc=(-0.235, 0.01, 0.17), rot=(0.06, -1.16, 0.22), scale=(1.0, 0.42, 0.90), r1=0.066, r2=0.016, depth=0.25, segments=8, mat=m["goblin_sage"], parent=head), subsurf=0, lump_amp=0.007, seed=411),
        sculpt_clay(add_prim("ThEarR", 'cylinder', loc=(0.235, 0.01, 0.17), rot=(0.06, 1.16, -0.22), scale=(1.0, 0.42, 0.90), r1=0.066, r2=0.016, depth=0.25, segments=8, mat=m["goblin_sage"], parent=head), subsurf=0, lump_amp=0.007, seed=412),
        # Gleaming amber bead eyes peeking clearly under raised hood brow
        sculpt_clay(add_prim("ThEyeL", 'sphere', loc=(-0.072, -0.158, 0.180), radius=0.043, u_seg=10, v_seg=8, mat=m["eye_amber"], parent=head), subsurf=0, lump_amp=0.0, seed=413),
        sculpt_clay(add_prim("ThEyeR", 'sphere', loc=(0.072, -0.158, 0.180), radius=0.043, u_seg=10, v_seg=8, mat=m["eye_amber"], parent=head), subsurf=0, lump_amp=0.0, seed=414),
        sculpt_clay(add_prim("ThPupilL", 'sphere', loc=(-0.070, -0.192, 0.180), radius=0.019, u_seg=8, v_seg=6, mat=m["eye_black"], parent=head), subsurf=0, lump_amp=0.0, seed=415),
        sculpt_clay(add_prim("ThPupilR", 'sphere', loc=(0.070, -0.192, 0.180), radius=0.019, u_seg=8, v_seg=6, mat=m["eye_black"], parent=head), subsurf=0, lump_amp=0.0, seed=416),
        # Hooked sneaky nose peeking right over the bandana rim
        sculpt_clay(add_prim("ThNose", 'lathe', loc=(0, -0.140, 0.142), rot=(1.60, 0, 0), profile=[
            (0.046, -0.02), (0.040, 0.04), (0.032, 0.088), (0.018, 0.118), (0.007, 0.125)
        ], segments=10, cap_bottom=True, cap_top=True, mat=m["goblin_light"], parent=head), subsurf=0, lump_amp=0.004, seed=417),
        # Dark plum burglar hood draped over crown with raised brow & floppy back point
        sculpt_clay(add_prim("HoodDome", 'sphere', loc=(0, 0.03, 0.232), rot=(-0.18, 0, 0), scale=(0.212, 0.218, 0.172), u_seg=14, v_seg=10, mat=m["thief_hood"], parent=head), subsurf=0, lump_amp=0.010, lump_freq=6.0, seed=418),
        sculpt_clay(add_prim("HoodBrim", 'torus', loc=(0, -0.018, 0.258), rot=(0.08, 0, 0), major=0.186, minor=0.028, major_seg=14, min_seg=6, mat=m["thief_hood_dark"], parent=head), subsurf=0, lump_amp=0.005, seed=419),
        sculpt_clay(add_prim("HoodTail", 'cylinder', loc=(0, 0.22, 0.255), rot=(1.15, 0, 0), r1=0.115, r2=0.024, depth=0.28, segments=10, mat=m["thief_hood"], parent=head), subsurf=0, lump_amp=0.010, seed=420),
        sculpt_clay(add_prim("HoodTip", 'sphere', loc=(0, 0.34, 0.195), radius=0.026, u_seg=8, v_seg=6, mat=m["thief_hood_dark"], parent=head), subsurf=0, lump_amp=0.004, seed=421),
        # Lower-face bandit bandana mask with subtle fold ridge + dangling knot tails in back
        sculpt_clay(add_prim("Bandana", 'lathe', loc=(0, -0.015, 0.028), profile=[
            (0.145, 0.0), (0.192, 0.052), (0.184, 0.098)
        ], segments=14, cap_bottom=True, cap_top=True, mat=m["thief_hood_dark"], parent=head), subsurf=0, lump_amp=0.009, lump_freq=7.0, seed=422),
        sculpt_clay(add_prim("MaskFold", 'torus', loc=(0, -0.022, 0.068), rot=(0.08, 0, 0), major=0.174, minor=0.014, major_seg=14, min_seg=5, mat=m["thief_hood"], parent=head), subsurf=0, lump_amp=0.005, seed=427),
        sculpt_clay(add_prim("BandanaKnot", 'sphere', loc=(0, 0.175, 0.095), radius=0.036, u_seg=8, v_seg=6, mat=m["thief_hood"], parent=head), subsurf=0, lump_amp=0.005, seed=423),
        sculpt_clay(add_prim("TieL", 'box', loc=(-0.038, 0.225, 0.045), rot=(0.55, -0.25, 0.20), size=(0.042, 0.018, 0.12), mat=m["thief_hood"], parent=head), bevel_width=0.006, bevel_segments=1, subsurf=0, lump_amp=0.004, seed=424),
        sculpt_clay(add_prim("TieR", 'box', loc=(0.040, 0.220, 0.052), rot=(0.48, 0.30, -0.22), size=(0.040, 0.018, 0.105), mat=m["thief_hood"], parent=head), bevel_width=0.006, bevel_segments=1, subsurf=0, lump_amp=0.004, seed=425),
    ]
    join_objects(hp, "HeadMesh")

    # Agile grabbing arms leaning forward/outward ready to snatch coins
    for side, name in [(-1, "LeftArm"), (1, "RightArm")]:
        ap = make_empty(name, (side * 0.17, -0.02, 0.29), parent=torso)
        shld = Vector((side * -0.008, 0.0, -0.012))
        hand = Vector((side * 0.115, -0.175, -0.155))
        mid = (shld + hand) * 0.5
        arm_vec = hand - shld
        arm_rot = tuple(arm_vec.to_track_quat('Z', 'Y').to_euler('XYZ'))
        parts = [
            sculpt_clay(add_prim(f"{name}_Shld", 'sphere', loc=tuple(shld), radius=0.054, u_seg=8, v_seg=6, mat=m["thief_hood"], parent=ap), subsurf=0, lump_amp=0.004, seed=428 + side),
            sculpt_clay(add_prim(f"{name}_Limb", 'cylinder', loc=tuple(mid), rot=arm_rot, r1=0.048, r2=0.038, depth=arm_vec.length + 0.02, segments=8, mat=m["goblin_sage"], parent=ap), subsurf=0, lump_amp=0.004, seed=430 + side),
            sculpt_clay(add_prim(f"{name}_Glove", 'sphere', loc=tuple(hand), radius=0.052, u_seg=8, v_seg=6, mat=m["leather_dark"], parent=ap), subsurf=0, lump_amp=0.003, seed=432 + side),
            sculpt_clay(add_prim(f"{name}_Cuff", 'torus', loc=tuple(hand - arm_vec.normalized() * 0.038), rot=arm_rot, major=0.044, minor=0.013, major_seg=10, min_seg=5, mat=m["leather"], parent=ap), subsurf=0, lump_amp=0.002, seed=434 + side),
        ]
        join_objects(parts, f"{name}Mesh")

    # Agile crouched legs & soft burglar boots
    for side, name in [(-1, "LeftLeg"), (1, "RightLeg")]:
        lp = make_empty(name, (side * 0.115, 0.0, 0.27), parent=root)
        parts = [
            sculpt_clay(add_prim(f"{name}_Thigh", 'cylinder', loc=(0, -0.02, -0.11), rot=(0.24, 0, 0), r1=0.064, r2=0.052, depth=0.22, segments=8, mat=m["thief_hood_dark"], parent=lp), subsurf=0, lump_amp=0.005, seed=450 + side),
            sculpt_clay(add_prim(f"{name}_Boot", 'box', loc=(0, -0.075, -0.232), size=(0.128, 0.220, 0.078), mat=m["leather_dark"], parent=lp), bevel_width=0.026, bevel_segments=1, subsurf=0, lump_amp=0.004, seed=452 + side),
        ]
        join_objects(parts, f"{name}Mesh")

    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("goblin_thief", all_objs)


if __name__ == "__main__":
    only = set()
    if "--" in sys.argv:
        args = sys.argv[sys.argv.index("--") + 1:]
        for a in args:
            only.add(a.strip())
    builders = {
        "alchemist": build_alchemist,
        "goblin_grunt": build_goblin_grunt,
        "goblin_bomber": build_goblin_bomber,
        "goblin_brute": build_goblin_brute,
        "goblin_thief": build_goblin_thief,
    }
    for k, fn in builders.items():
        if not only or k in only:
            fn()
