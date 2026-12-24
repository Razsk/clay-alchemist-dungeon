"""
Builds the 4 Floor 10 Endgame Stop-Motion Clay GLBs:
  1. boss_kiln_king.glb   — Kiln-King Krag & The Gilded Sovereign Crucible (~2.55m tall)
                            Rig nodes: Torso, Head, LeftArm, RightArm, LeftLeg, RightLeg
                            Sub-nodes: GlazeShield, FurnaceCore, CrownNode
  2. golden_relic.glb     — Barnaby's Stolen Golden Crucible Relic (~1.05m tall)
                            Sub-nodes: RelicHalo, RelicCore
  3. sovereign_anvil.glb  — Royal Tempering Anvil & Brazier (~1.15m tall)
                            Sub-nodes: AnvilGlow
  4. throne_banner.glb    — Imperial Goblin Kiln Standard (~2.15m tall)
                            Sub-nodes: BannerCloth

Follows PLAN.md Shared Coordinate Contract:
  - 1 unit = 1 meter, forward = -Y (Three.js +Z), up = +Z (Three.js +Y)
  - min_z == 0.0, center_xy=True, <= 14,000 tris, PNU vertex attributes
"""
import math
import os
import sys
import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from common_clay import (
    clear_scene, add_prim, make_empty, make_clay_material,
    sculpt_clay, join_objects, ground_root, export_asset,
)


def make_endgame_mats():
    return {
        "porcelain": make_clay_material("mat_porcelain_glaze", (0.90, 0.86, 0.78), roughness=0.38, coat=0.45),
        "porcelain_blue": make_clay_material("mat_porcelain_cobalt", (0.20, 0.32, 0.62), roughness=0.40, coat=0.40),
        "terracotta": make_clay_material("mat_terracotta", (0.58, 0.24, 0.13), roughness=0.82),
        "terracotta_dark": make_clay_material("mat_terracotta_dark", (0.36, 0.14, 0.08), roughness=0.86),
        "stone_dark": make_clay_material("mat_wall_charred", (0.18, 0.16, 0.17), roughness=0.92),
        "iron": make_clay_material("mat_iron_arch", (0.15, 0.15, 0.19), roughness=0.56, metallic=0.48),
        "brass": make_clay_material("mat_brass", (0.90, 0.68, 0.22), roughness=0.28, metallic=0.78),
        "gold": make_clay_material("mat_chest_gold_pile", (0.96, 0.76, 0.24), roughness=0.24, metallic=0.84),
        "velvet": make_clay_material("mat_chest_velvet", (0.48, 0.10, 0.18), roughness=0.92),
        "goblin_skin": make_clay_material("mat_goblin_skin", (0.46, 0.56, 0.26), roughness=0.80),
        "goblin_light": make_clay_material("mat_goblin_light", (0.58, 0.68, 0.34), roughness=0.78),
        "eye_bead": make_clay_material("mat_eye_bead_amber", (1.0, 0.78, 0.18), roughness=0.14, emission_color=(1.0, 0.72, 0.12), emission_strength=2.2),
        "furnace": make_clay_material("mat_crack_glow", (1.0, 0.48, 0.08), roughness=0.26, emission_color=(1.0, 0.44, 0.06), emission_strength=2.5),
        "aether_core": make_clay_material("mat_crack_violet", (0.78, 0.30, 1.0), roughness=0.22, emission_color=(0.74, 0.26, 0.98), emission_strength=2.2),
        "relic_teal": make_clay_material("mat_portal_teal", (0.20, 0.90, 0.80), roughness=0.20, emission_color=(0.18, 0.86, 0.78), emission_strength=2.1),
        "wood": make_clay_material("mat_wood_chest", (0.38, 0.24, 0.15), roughness=0.84),
    }


def build_boss_kiln_king():
    clear_scene()
    m = make_endgame_mats()
    root = make_empty("Root")

    # 1. TORSO: Towering Gilded Sovereign Crucible Mech Body
    torso = make_empty("Torso", (0, 0, 0.72), parent=root)
    tp = [
        # Ornate amphora-crucible royal boiler body
        sculpt_clay(add_prim("SovereignBody", 'lathe', loc=(0, 0, 0.0), profile=[
            (0.42, 0.0), (0.58, 0.22), (0.68, 0.56), (0.62, 0.92), (0.48, 1.12), (0.38, 1.20)
        ], segments=16, cap_bottom=True, cap_top=True, mat=m["terracotta_dark"], parent=torso), subsurf=0, lump_amp=0.018, lump_freq=4.0, seed=4001),
        # Gilded royal waist & chest hoops
        sculpt_clay(add_prim("GoldChestBand", 'torus', loc=(0, 0, 0.84), major=0.63, minor=0.048, major_seg=18, min_seg=6, mat=m["gold"], parent=torso), subsurf=0, lump_amp=0.005, seed=4002),
        sculpt_clay(add_prim("GoldWaistBand", 'torus', loc=(0, 0, 0.22), major=0.57, minor=0.045, major_seg=18, min_seg=6, mat=m["gold"], parent=torso), subsurf=0, lump_amp=0.005, seed=4003),
        sculpt_clay(add_prim("RoyalBuckle", 'box', loc=(0, -0.60, 0.22), size=(0.24, 0.09, 0.18), mat=m["brass"], parent=torso), bevel_width=0.018, bevel_segments=1, subsurf=0, lump_amp=0.004, seed=4004),
        # Iron furnace grate framing the glowing core
        sculpt_clay(add_prim("GrateRing", 'torus', loc=(0, -0.63, 0.54), rot=(math.pi * 0.5, 0, 0), major=0.31, minor=0.048, major_seg=16, min_seg=6, mat=m["iron"], parent=torso), subsurf=0, lump_amp=0.005, seed=4005),
        sculpt_clay(add_prim("GrateBarL", 'box', loc=(-0.11, -0.665, 0.54), size=(0.048, 0.048, 0.56), mat=m["iron"], parent=torso), bevel_width=0.008, bevel_segments=1, subsurf=0, lump_amp=0.003, seed=4006),
        sculpt_clay(add_prim("GrateBarR", 'box', loc=(0.11, -0.665, 0.54), size=(0.048, 0.048, 0.56), mat=m["iron"], parent=torso), bevel_width=0.008, bevel_segments=1, subsurf=0, lump_amp=0.003, seed=4007),
        sculpt_clay(add_prim("GrateCross", 'box', loc=(0.0, -0.665, 0.54), size=(0.56, 0.048, 0.052), mat=m["iron"], parent=torso), bevel_width=0.008, bevel_segments=1, subsurf=0, lump_amp=0.003, seed=4008),
        # Plush crimson velvet throne collar & backrest behind King Krag
        sculpt_clay(add_prim("ThroneCollar", 'torus', loc=(0, 0.0, 1.18), major=0.40, minor=0.085, major_seg=16, min_seg=7, mat=m["velvet"], parent=torso), subsurf=0, lump_amp=0.010, seed=4009),
        sculpt_clay(add_prim("ThroneBack", 'box', loc=(0, 0.38, 1.48), rot=(-0.12, 0, 0), size=(0.66, 0.14, 0.62), mat=m["velvet"], parent=torso), bevel_width=0.032, bevel_segments=1, subsurf=0, lump_amp=0.012, seed=4010),
        sculpt_clay(add_prim("ThroneBackRim", 'box', loc=(0, 0.42, 1.50), rot=(-0.12, 0, 0), size=(0.74, 0.10, 0.68), mat=m["gold"], parent=torso), bevel_width=0.024, bevel_segments=1, subsurf=0, lump_amp=0.006, seed=4011),
        # Twin ornate royal kiln chimneys
        sculpt_clay(add_prim("StackL", 'cylinder', loc=(-0.38, 0.42, 1.18), rot=(-0.20, -0.14, 0), r1=0.13, r2=0.10, depth=0.62, segments=10, mat=m["stone_dark"], parent=torso), subsurf=0, lump_amp=0.009, seed=4012),
        sculpt_clay(add_prim("StackRimL", 'torus', loc=(-0.42, 0.48, 1.47), rot=(-0.20, -0.14, 0), major=0.115, minor=0.028, major_seg=12, min_seg=6, mat=m["gold"], parent=torso), subsurf=0, lump_amp=0.003, seed=4013),
        sculpt_clay(add_prim("StackR", 'cylinder', loc=(0.38, 0.42, 1.18), rot=(-0.20, 0.14, 0), r1=0.13, r2=0.10, depth=0.62, segments=10, mat=m["stone_dark"], parent=torso), subsurf=0, lump_amp=0.009, seed=4014),
        sculpt_clay(add_prim("StackRimR", 'torus', loc=(0.42, 0.48, 1.47), rot=(-0.20, 0.14, 0), major=0.115, minor=0.028, major_seg=12, min_seg=6, mat=m["gold"], parent=torso), subsurf=0, lump_amp=0.003, seed=4015),
    ]
    for s in (-1, 1):
        # Ornate gilded porcelain shoulder pauldrons
        tp.append(sculpt_clay(add_prim(f"ShoulderRing_{s}", 'torus', loc=(s * 0.65, 0.0, 0.87), rot=(0, math.pi * 0.5 + s * 0.25, 0), major=0.23, minor=0.044, major_seg=14, min_seg=6, mat=m["gold"], parent=torso), subsurf=0, lump_amp=0.005, seed=4020 + s))
        tp.append(sculpt_clay(add_prim(f"PauldronDome_{s}", 'sphere', loc=(s * 0.72, 0.0, 0.96), scale=(0.27, 0.30, 0.23), u_seg=12, v_seg=8, mat=m["porcelain"], parent=torso), subsurf=0, lump_amp=0.010, seed=4022 + s))
        tp.append(sculpt_clay(add_prim(f"PauldronTrim_{s}", 'sphere', loc=(s * 0.75, -0.10, 0.98), scale=(0.12, 0.14, 0.12), u_seg=10, v_seg=6, mat=m["porcelain_blue"], parent=torso), subsurf=0, lump_amp=0.006, seed=4024 + s))
    join_objects(tp, "TorsoMesh")

    # Separate animated FurnaceCore node (pulses & shifts intensity across phases!)
    core_node = make_empty("FurnaceCore", (0, -0.52, 0.54), parent=torso)
    core_parts = [
        sculpt_clay(add_prim("CoreOrb", 'sphere', loc=(0, 0, 0), scale=(0.30, 0.16, 0.28), u_seg=12, v_seg=8, mat=m["furnace"], parent=core_node), subsurf=0, lump_amp=0.012, lump_freq=8.0, seed=4030),
        sculpt_clay(add_prim("CoreAether", 'icosphere', loc=(0, -0.06, 0.0), sub=1, radius=0.14, mat=m["aether_core"], parent=core_node), subsurf=0, lump_amp=0.006, seed=4031),
    ]
    join_objects(core_parts, "FurnaceCoreMesh")

    # Separate animated GlazeShield node (porcelain armor plates that crack & drop off in Phase 1!)
    shield_node = make_empty("GlazeShield", (0, 0, 0.56), parent=torso)
    sp = []
    for idx in range(4):
        ang = idx * math.pi * 0.5 + math.pi * 0.25
        px = math.sin(ang) * 0.74
        py = -math.cos(ang) * 0.74
        sp.append(sculpt_clay(add_prim(f"ShieldPlate_{idx}", 'box', loc=(px, py, 0.0), rot=(0, 0, ang), size=(0.46, 0.11, 0.62), mat=m["porcelain"], parent=shield_node), bevel_width=0.028, bevel_segments=1, subsurf=0, lump_amp=0.010, seed=4040 + idx))
        sp.append(sculpt_clay(add_prim(f"ShieldRune_{idx}", 'box', loc=(px * 1.05, py * 1.05, 0.0), rot=(0, 0, ang), size=(0.20, 0.06, 0.36), mat=m["porcelain_blue"], parent=shield_node), bevel_width=0.012, bevel_segments=1, subsurf=0, lump_amp=0.004, seed=4044 + idx))
    join_objects(sp, "GlazeShieldMesh")

    # 2. HEAD: Smug Goblin Monarch Kiln-King Krag perched in the turret!
    head = make_empty("Head", (0, -0.04, 1.22), parent=torso)
    hp = [
        # Royal capelet shoulders
        sculpt_clay(add_prim("KingCape", 'cylinder', loc=(0, 0.02, 0.08), r1=0.32, r2=0.22, depth=0.18, segments=12, mat=m["velvet"], parent=head), subsurf=0, lump_amp=0.010, seed=4050),
        # Expressive lumpy goblin king head
        sculpt_clay(add_prim("KingSkull", 'sphere', loc=(0, -0.02, 0.30), scale=(0.24, 0.22, 0.22), u_seg=12, v_seg=10, mat=m["goblin_skin"], parent=head), subsurf=0, lump_amp=0.014, seed=4051),
        # Jutting smug chin & big hooked nose
        sculpt_clay(add_prim("KingChin", 'sphere', loc=(0, -0.18, 0.20), scale=(0.14, 0.10, 0.09), u_seg=10, v_seg=6, mat=m["goblin_light"], parent=head), subsurf=0, lump_amp=0.008, seed=4052),
        sculpt_clay(add_prim("KingNose", 'cylinder', loc=(0, -0.25, 0.30), rot=(1.35, 0, 0), r1=0.06, r2=0.024, depth=0.18, segments=8, mat=m["goblin_light"], parent=head), subsurf=0, lump_amp=0.006, seed=4053),
        # Long pointed royal goblin ears
        sculpt_clay(add_prim("KingEarL", 'cylinder', loc=(-0.28, -0.02, 0.33), rot=(0.15, -1.25, 0.2), r1=0.065, r2=0.015, depth=0.28, segments=8, mat=m["goblin_skin"], parent=head), subsurf=0, lump_amp=0.006, seed=4054),
        sculpt_clay(add_prim("KingEarR", 'cylinder', loc=(0.28, -0.02, 0.33), rot=(0.15, 1.25, -0.2), r1=0.065, r2=0.015, depth=0.28, segments=8, mat=m["goblin_skin"], parent=head), subsurf=0, lump_amp=0.006, seed=4055),
        # Glowing amber monarch eyes
        sculpt_clay(add_prim("KingEyeL", 'sphere', loc=(-0.09, -0.20, 0.35), scale=(0.05, 0.04, 0.045), u_seg=8, v_seg=6, mat=m["eye_bead"], parent=head), subsurf=0, lump_amp=0.002, seed=4056),
        sculpt_clay(add_prim("KingEyeR", 'sphere', loc=(0.09, -0.20, 0.35), scale=(0.05, 0.04, 0.045), u_seg=8, v_seg=6, mat=m["eye_bead"], parent=head), subsurf=0, lump_amp=0.002, seed=4057),
        # Furrowed brow ridge
        sculpt_clay(add_prim("KingBrow", 'box', loc=(0, -0.20, 0.41), rot=(0.12, 0, 0), size=(0.26, 0.07, 0.055), mat=m["goblin_skin"], parent=head), bevel_width=0.012, bevel_segments=1, subsurf=0, lump_amp=0.005, seed=4058),
    ]
    join_objects(hp, "HeadMesh")

    # Separate animated CrownNode (lopsided oversized golden glaze crown!)
    crown_node = make_empty("CrownNode", (0, -0.02, 0.48), parent=head)
    cp = [
        sculpt_clay(add_prim("CrownBand", 'torus', loc=(0, 0, 0.04), rot=(0.08, 0.14, 0), major=0.21, minor=0.045, major_seg=14, min_seg=6, mat=m["gold"], parent=crown_node), subsurf=0, lump_amp=0.005, seed=4060),
        sculpt_clay(add_prim("CrownVelvet", 'sphere', loc=(0, 0, 0.09), rot=(0.08, 0.14, 0), scale=(0.18, 0.18, 0.11), u_seg=10, v_seg=6, mat=m["velvet"], parent=crown_node), subsurf=0, lump_amp=0.006, seed=4061),
    ]
    for k in range(5):
        a = k * (2 * math.pi / 5)
        cp.append(sculpt_clay(add_prim(f"CrownSpike_{k}", 'cylinder', loc=(math.sin(a) * 0.20, -math.cos(a) * 0.20, 0.14), rot=(0.08, 0.14, 0), r1=0.045, r2=0.012, depth=0.18, segments=6, mat=m["gold"], parent=crown_node), subsurf=0, lump_amp=0.003, seed=4062 + k))
    cp.append(sculpt_clay(add_prim("CrownGem", 'icosphere', loc=(0, -0.23, 0.10), sub=1, radius=0.055, mat=m["relic_teal"], parent=crown_node), subsurf=0, lump_amp=0.002, seed=4069))
    join_objects(cp, "CrownMesh")

    # 3. LEFT ARM: Bellows-Cannon Gauntlet (fires Mortar Volleys & Bouncing Magma Orbs!)
    l_arm = make_empty("LeftArm", (-0.76, 0.0, 0.86), parent=torso)
    la_parts = [
        sculpt_clay(add_prim("LA_Upper", 'cylinder', loc=(-0.10, -0.02, -0.26), rot=(0.20, 0.16, 0), r1=0.16, r2=0.14, depth=0.50, segments=10, mat=m["porcelain"], parent=l_arm), subsurf=0, lump_amp=0.012, seed=4070),
        sculpt_clay(add_prim("LA_Band", 'torus', loc=(-0.14, -0.08, -0.44), rot=(0.25, 0.12, 0), major=0.17, minor=0.036, major_seg=12, min_seg=6, mat=m["gold"], parent=l_arm), subsurf=0, lump_amp=0.004, seed=4071),
        # Flared brass kiln-cannon barrel (cleanly aligned axis)
        sculpt_clay(add_prim("LA_Cannon", 'cylinder', loc=(-0.18, -0.26, -0.68), rot=(1.35, 0.0, 0), r1=0.18, r2=0.24, depth=0.46, segments=12, mat=m["iron"], parent=l_arm), subsurf=0, lump_amp=0.009, seed=4072),
        sculpt_clay(add_prim("LA_MuzzleRim", 'torus', loc=(-0.18, -0.48, -0.73), rot=(1.35, 0.0, 0), major=0.23, minor=0.040, major_seg=14, min_seg=6, mat=m["brass"], parent=l_arm), subsurf=0, lump_amp=0.004, seed=4073),
        sculpt_clay(add_prim("LA_MuzzleGlow", 'sphere', loc=(-0.18, -0.45, -0.72), scale=(0.15, 0.12, 0.15), u_seg=10, v_seg=6, mat=m["furnace"], parent=l_arm), subsurf=0, lump_amp=0.005, seed=4074),
    ]
    join_objects(la_parts, "LeftArmMesh")

    # 4. RIGHT ARM: Gilded Kiln-Scepter Smash Hammer
    r_arm = make_empty("RightArm", (0.76, 0.0, 0.86), parent=torso)
    ra_parts = [
        sculpt_clay(add_prim("RA_Upper", 'cylinder', loc=(0.10, -0.02, -0.26), rot=(0.20, -0.16, 0), r1=0.16, r2=0.14, depth=0.50, segments=10, mat=m["porcelain"], parent=r_arm), subsurf=0, lump_amp=0.012, seed=4080),
        sculpt_clay(add_prim("RA_Fist", 'box', loc=(0.18, -0.16, -0.66), rot=(0.25, -0.10, 0), size=(0.34, 0.34, 0.34), mat=m["stone_dark"], parent=r_arm), bevel_width=0.06, bevel_segments=1, subsurf=0, lump_amp=0.014, seed=4081),
        sculpt_clay(add_prim("RA_Wrist", 'torus', loc=(0.16, -0.10, -0.52), rot=(0.22, -0.12, 0), major=0.17, minor=0.034, major_seg=12, min_seg=5, mat=m["gold"], parent=r_arm), subsurf=0, lump_amp=0.004, seed=4082),
        # Royal Kiln Scepter / Crucible Maul held in right fist
        sculpt_clay(add_prim("ScepterShaft", 'cylinder', loc=(0.20, -0.34, -0.62), rot=(1.38, -0.08, 0), r1=0.055, r2=0.065, depth=1.10, segments=8, mat=m["wood"], parent=r_arm), subsurf=0, lump_amp=0.006, seed=4083),
        sculpt_clay(add_prim("ScepterHead", 'cylinder', loc=(0.23, -0.84, -0.52), rot=(0.15, 1.48, 0), r1=0.22, r2=0.22, depth=0.52, segments=12, mat=m["gold"], parent=r_arm), bevel_width=0.03, bevel_segments=1, subsurf=0, lump_amp=0.010, seed=4084),
        sculpt_clay(add_prim("ScepterGlow", 'sphere', loc=(0.24, -0.96, -0.50), scale=(0.14, 0.14, 0.14), u_seg=10, v_seg=6, mat=m["furnace"], parent=r_arm), subsurf=0, lump_amp=0.005, seed=4085),
    ]
    join_objects(ra_parts, "RightArmMesh")

    # 5. LEGS: Chunky Porcelain-and-Iron Stomper Legs
    for side, name in [(-1, "LeftLeg"), (1, "RightLeg")]:
        lp = make_empty(name, (side * 0.34, 0.0, 0.72), parent=root)
        leg_parts = [
            sculpt_clay(add_prim(f"{name}_Shin", 'cylinder', loc=(0, 0, -0.34), r1=0.22, r2=0.18, depth=0.56, segments=10, mat=m["porcelain"], parent=lp), subsurf=0, lump_amp=0.012, seed=4090 + side),
            sculpt_clay(add_prim(f"{name}_KneeGold", 'torus', loc=(0, 0, -0.24), major=0.21, minor=0.036, major_seg=12, min_seg=5, mat=m["gold"], parent=lp), subsurf=0, lump_amp=0.004, seed=4092 + side),
            sculpt_clay(add_prim(f"{name}_Foot", 'box', loc=(0, -0.10, -0.62), size=(0.36, 0.50, 0.20), mat=m["stone_dark"], parent=lp), bevel_width=0.05, bevel_segments=1, subsurf=0, lump_amp=0.010, seed=4094 + side),
        ]
        join_objects(leg_parts, f"{name}Mesh")

    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("boss_kiln_king", all_objs)


def build_golden_relic():
    """Barnaby's Stolen Golden Crucible Relic (~1.05m tall) on a velvet plinth with spinning halo."""
    clear_scene()
    m = make_endgame_mats()
    root = make_empty("Root")

    base_parts = [
        # Stepped stone & brass pedestal base
        sculpt_clay(add_prim("PlinthLow", 'cylinder', loc=(0, 0, 0.12), r1=0.42, r2=0.38, depth=0.24, segments=14, mat=m["stone_dark"], parent=root), bevel_width=0.02, bevel_segments=1, subsurf=0, lump_amp=0.008, seed=4101),
        sculpt_clay(add_prim("PlinthVelvet", 'cylinder', loc=(0, 0, 0.27), r1=0.34, r2=0.32, depth=0.08, segments=14, mat=m["velvet"], parent=root), subsurf=0, lump_amp=0.006, seed=4102),
        sculpt_clay(add_prim("PlinthRim", 'torus', loc=(0, 0, 0.24), major=0.36, minor=0.032, major_seg=16, min_seg=6, mat=m["gold"], parent=root), subsurf=0, lump_amp=0.003, seed=4103),
    ]
    join_objects(base_parts, "RelicPlinthMesh")

    # Floating / bobbing Golden Crucible Teapot Core
    core = make_empty("RelicCore", (0, 0, 0.58), parent=root)
    cp = [
        sculpt_clay(add_prim("CruciblePot", 'lathe', loc=(0, 0, -0.22), profile=[
            (0.14, 0.0), (0.24, 0.10), (0.28, 0.24), (0.20, 0.38), (0.14, 0.44), (0.18, 0.48)
        ], segments=16, cap_bottom=True, cap_top=True, mat=m["gold"], parent=core), subsurf=0, lump_amp=0.008, seed=4110),
        # Ornate curved spout & handle
        sculpt_clay(add_prim("CrucibleSpout", 'cylinder', loc=(0, -0.30, 0.04), rot=(0.92, 0, 0), r1=0.06, r2=0.032, depth=0.26, segments=10, mat=m["brass"], parent=core), subsurf=0, lump_amp=0.004, seed=4111),
        sculpt_clay(add_prim("CrucibleHandle", 'torus', loc=(0, 0.26, 0.02), rot=(0, math.pi * 0.5, 0), major=0.14, minor=0.030, major_seg=14, min_seg=6, mat=m["brass"], parent=core), subsurf=0, lump_amp=0.003, seed=4112),
        # Glowing alchemical teal-gold gem stopper
        sculpt_clay(add_prim("CrucibleGem", 'icosphere', loc=(0, 0, 0.32), sub=1, radius=0.095, mat=m["relic_teal"], parent=core), subsurf=0, lump_amp=0.003, seed=4113),
        sculpt_clay(add_prim("CrucibleBelt", 'torus', loc=(0, 0, 0.02), major=0.285, minor=0.026, major_seg=16, min_seg=6, mat=m["porcelain_blue"], parent=core), subsurf=0, lump_amp=0.003, seed=4114),
    ]
    join_objects(cp, "RelicCoreMesh")

    # Orbiting gilded alchemical halo
    halo = make_empty("RelicHalo", (0, 0, 0.62), parent=root)
    hp = [
        sculpt_clay(add_prim("HaloRing", 'torus', loc=(0, 0, 0), rot=(0.45, 0.25, 0), major=0.44, minor=0.022, major_seg=20, min_seg=6, mat=m["gold"], parent=halo), subsurf=0, lump_amp=0.003, seed=4120),
        sculpt_clay(add_prim("HaloBead1", 'sphere', loc=(0.44, 0, 0), scale=(0.055, 0.055, 0.055), u_seg=8, v_seg=6, mat=m["relic_teal"], parent=halo), subsurf=0, lump_amp=0.002, seed=4121),
        sculpt_clay(add_prim("HaloBead2", 'sphere', loc=(-0.44, 0, 0), scale=(0.055, 0.055, 0.055), u_seg=8, v_seg=6, mat=m["aether_core"], parent=halo), subsurf=0, lump_amp=0.002, seed=4122),
    ]
    join_objects(hp, "RelicHaloMesh")

    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("golden_relic", all_objs)


def build_sovereign_anvil():
    """Royal Tempering Anvil & Hearth for the Floor 10 Prep Antechamber (~1.15m tall)."""
    clear_scene()
    m = make_endgame_mats()
    root = make_empty("Root")

    parts = [
        sculpt_clay(add_prim("AnvilBase", 'box', loc=(0, 0, 0.14), size=(0.94, 0.68, 0.28), mat=m["stone_dark"], parent=root), bevel_width=0.03, bevel_segments=1, subsurf=0, lump_amp=0.012, seed=4201),
        sculpt_clay(add_prim("AnvilWaist", 'cylinder', loc=(0, 0, 0.48), r1=0.28, r2=0.22, depth=0.44, segments=12, mat=m["iron"], parent=root), subsurf=0, lump_amp=0.010, seed=4202),
        sculpt_clay(add_prim("AnvilGoldCollar", 'torus', loc=(0, 0, 0.46), major=0.27, minor=0.036, major_seg=14, min_seg=6, mat=m["gold"], parent=root), subsurf=0, lump_amp=0.004, seed=4203),
        sculpt_clay(add_prim("AnvilDeck", 'box', loc=(0, 0, 0.78), size=(1.04, 0.48, 0.24), mat=m["iron"], parent=root), bevel_width=0.035, bevel_segments=1, subsurf=0, lump_amp=0.010, seed=4204),
        sculpt_clay(add_prim("AnvilHorn", 'cylinder', loc=(0.66, 0, 0.80), rot=(0, math.pi * 0.5, 0), r1=0.14, r2=0.03, depth=0.38, segments=10, mat=m["brass"], parent=root), subsurf=0, lump_amp=0.006, seed=4205),
        sculpt_clay(add_prim("AnvilHammer", 'cylinder', loc=(-0.18, -0.05, 0.96), rot=(0.2, 1.35, 0.4), r1=0.04, r2=0.04, depth=0.44, segments=8, mat=m["wood"], parent=root), subsurf=0, lump_amp=0.004, seed=4206),
        sculpt_clay(add_prim("AnvilHammerHead", 'box', loc=(-0.34, -0.08, 0.99), rot=(0.2, 0.0, 0.4), size=(0.16, 0.24, 0.14), mat=m["gold"], parent=root), bevel_width=0.02, bevel_segments=1, subsurf=0, lump_amp=0.005, seed=4207),
    ]
    join_objects(parts, "AnvilMesh")

    glow = make_empty("AnvilGlow", (0.14, 0.0, 0.94), parent=root)
    gp = [
        sculpt_clay(add_prim("EmberCoal1", 'icosphere', loc=(0, 0, 0), sub=1, radius=0.11, mat=m["furnace"], parent=glow), subsurf=0, lump_amp=0.008, seed=4210),
        sculpt_clay(add_prim("EmberCoal2", 'icosphere', loc=(0.12, 0.06, -0.02), sub=1, radius=0.075, mat=m["aether_core"], parent=glow), subsurf=0, lump_amp=0.006, seed=4211),
    ]
    join_objects(gp, "AnvilGlowMesh")

    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("sovereign_anvil", all_objs)


def build_throne_banner():
    """Imperial Goblin Kiln Banner flanking the Floor 10 Throne Arena (~2.15m tall)."""
    clear_scene()
    m = make_endgame_mats()
    root = make_empty("Root")

    pole_parts = [
        sculpt_clay(add_prim("BannerBase", 'cylinder', loc=(0, 0, 0.10), r1=0.28, r2=0.20, depth=0.20, segments=12, mat=m["stone_dark"], parent=root), bevel_width=0.02, bevel_segments=1, subsurf=0, lump_amp=0.008, seed=4301),
        sculpt_clay(add_prim("BannerPole", 'cylinder', loc=(0, 0, 1.10), r1=0.055, r2=0.045, depth=1.96, segments=10, mat=m["iron"], parent=root), subsurf=0, lump_amp=0.004, seed=4302),
        sculpt_clay(add_prim("BannerCrossbar", 'cylinder', loc=(0, -0.04, 1.84), rot=(0, math.pi * 0.5, 0), r1=0.042, r2=0.042, depth=0.78, segments=8, mat=m["gold"], parent=root), subsurf=0, lump_amp=0.003, seed=4303),
        sculpt_clay(add_prim("BannerFinial", 'icosphere', loc=(0, 0, 2.12), sub=1, radius=0.10, mat=m["gold"], parent=root), subsurf=0, lump_amp=0.004, seed=4304),
    ]
    join_objects(pole_parts, "BannerPoleMesh")

    cloth = make_empty("BannerCloth", (0, -0.08, 1.82), parent=root)
    cp = [
        sculpt_clay(add_prim("ClothMain", 'box', loc=(0, 0, -0.52), size=(0.64, 0.06, 1.02), mat=m["velvet"], parent=cloth), bevel_width=0.015, bevel_segments=1, subsurf=1, lump_amp=0.016, lump_freq=3.8, seed=4310),
        sculpt_clay(add_prim("ClothGoldStripe", 'box', loc=(0, -0.025, -0.44), size=(0.24, 0.04, 0.24), rot=(0, 0.785, 0), mat=m["gold"], parent=cloth), bevel_width=0.01, bevel_segments=1, subsurf=0, lump_amp=0.004, seed=4311),
        sculpt_clay(add_prim("ClothCrownGem", 'sphere', loc=(0, -0.045, -0.44), scale=(0.075, 0.04, 0.075), u_seg=8, v_seg=6, mat=m["furnace"], parent=cloth), subsurf=0, lump_amp=0.002, seed=4312),
    ]
    join_objects(cp, "BannerClothMesh")

    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("throne_banner", all_objs)


def main():
    build_boss_kiln_king()
    build_golden_relic()
    build_sovereign_anvil()
    build_throne_banner()
    print("Exported all 4 Floor 10 endgame clay GLBs successfully!")


if __name__ == "__main__":
    main()
