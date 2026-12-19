"""
Builds all modular Claymation dungeon trap GLBs (min_z == 0.0, centered XY):
  - trap_spikes.glb (~1.55 x 1.55m base, separate 'Spikes' child node with 9 sculpted iron spikes)
  - trap_flame.glb  (~1.55 x 1.55m terracotta/brass kiln vent, separate 'EmberCore' child node)
  - trap_goo.glb    (~1.62 x 1.62m cracked stone basin, separate 'Sludge' & 'Bubbles' child nodes)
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
        "stone": make_clay_material("mat_wall_stone", (0.46, 0.41, 0.36), roughness=0.88),
        "stone_alt": make_clay_material("mat_wall_stone_alt", (0.36, 0.32, 0.28), roughness=0.90),
        "mortar": make_clay_material("mat_mortar", (0.10, 0.09, 0.11), roughness=0.96),
        "moss": make_clay_material("mat_moss", (0.14, 0.24, 0.08), roughness=0.96),
        "terracotta": make_clay_material("mat_terracotta", (0.64, 0.28, 0.16), roughness=0.80),
        "terracotta_dark": make_clay_material("mat_terracotta_dark", (0.44, 0.17, 0.09), roughness=0.85),
        "trap_iron": make_clay_material("mat_trap_iron", (0.17, 0.17, 0.20), roughness=0.62, metallic=0.38),
        "trap_spike": make_clay_material("mat_trap_spike", (0.52, 0.50, 0.54), roughness=0.36, metallic=0.72),
        "brass": make_clay_material("mat_brass", (0.82, 0.58, 0.18), roughness=0.32, metallic=0.75),
        "flame_core": make_clay_material("mat_flame_core", (1.0, 0.78, 0.24), roughness=0.25, emission_color=(1.0, 0.74, 0.20), emission_strength=2.2),
        "flame_outer": make_clay_material("mat_flame_outer", (0.98, 0.36, 0.08), roughness=0.36, emission_color=(0.98, 0.34, 0.06), emission_strength=1.95),
        # Target #3 toxic violet-emerald alchemical sludge rising inside mossy stone basin
        "trap_goo": make_clay_material("mat_trap_goo", (0.34, 0.12, 0.56), roughness=0.12, coat=1.0, subsurface=0.10, emission_color=(0.38, 0.14, 0.68), emission_strength=0.68),
        "trap_goo_bubble": make_clay_material("mat_trap_goo_bubble", (0.64, 0.30, 0.90), roughness=0.07, coat=1.0, emission_color=(0.68, 0.34, 0.98), emission_strength=0.95),
        "pentagram_stone": make_clay_material("mat_pentagram_stone", (0.14, 0.13, 0.17), roughness=0.84),
        "trap_pentagram": make_clay_material("mat_trap_pentagram", (0.92, 0.14, 0.42), roughness=0.22, coat=0.70, emission_color=(0.96, 0.16, 0.48), emission_strength=2.2),
    }


def build_trap_spikes():
    """Recessed iron/stone grate (~1.55 x 1.55 x 0.22m base) with separate 'Spikes' node (9 spikes)."""
    clear_scene()
    m = make_mats()
    root = make_empty("Root")

    base_parts = [
        # Recessed dark pit floor
        sculpt_clay(add_prim("PitFloor", 'box', loc=(0, 0, 0.045), size=(1.32, 1.32, 0.09), mat=m["mortar"], parent=root), bevel_width=0.015, bevel_segments=1, subsurf=0, lump_amp=0.006, seed=500),
    ]
    # 4 beveled outer stone collar curbs framing the recessed iron grate
    for name, loc, sz in [
        ("CurbN", (0, 0.675, 0.09), (1.55, 0.20, 0.18)),
        ("CurbS", (0, -0.675, 0.09), (1.55, 0.20, 0.18)),
        ("CurbE", (0.675, 0, 0.09), (0.20, 1.16, 0.18)),
        ("CurbW", (-0.675, 0, 0.09), (0.20, 1.16, 0.18)),
    ]:
        base_parts.append(sculpt_clay(add_prim(name, 'box', loc=loc, size=sz, mat=m["stone_alt"], parent=root), bevel_width=0.032, bevel_segments=1, subsurf=0, lump_amp=0.010, lump_freq=4.5, seed=501 + hash(name) % 23))

    # Iron grate outer rim + crossbars forming 9 clean square openings for the 3x3 spikes
    for name, loc, sz in [
        ("RimN", (0, 0.54, 0.16), (1.16, 0.09, 0.11)),
        ("RimS", (0, -0.54, 0.16), (1.16, 0.09, 0.11)),
        ("RimE", (0.54, 0, 0.16), (0.09, 1.00, 0.11)),
        ("RimW", (-0.54, 0, 0.16), (0.09, 1.00, 0.11)),
        ("BarX1", (0, -0.18, 0.155), (1.02, 0.075, 0.095)),
        ("BarX2", (0, 0.18, 0.155), (1.02, 0.075, 0.095)),
        ("BarY1", (-0.18, 0, 0.155), (0.075, 1.02, 0.095)),
        ("BarY2", (0.18, 0, 0.155), (0.075, 1.02, 0.095)),
    ]:
        base_parts.append(sculpt_clay(add_prim(name, 'box', loc=loc, size=sz, mat=m["trap_iron"], parent=root), bevel_width=0.018, bevel_segments=1, subsurf=0, lump_amp=0.005, seed=520 + hash(name) % 19))

    # Chunky iron corner & mid rivets + embossed warning rune plates on stone collar corners
    for i, (rx, ry) in enumerate([
        (-0.54, -0.54), (0.54, -0.54), (-0.54, 0.54), (0.54, 0.54),
        (0.0, -0.54), (0.0, 0.54), (-0.54, 0.0), (0.54, 0.0),
    ]):
        base_parts.append(sculpt_clay(add_prim(f"Rivet_{i}", 'sphere', loc=(rx, ry, 0.215), scale=(0.036, 0.036, 0.024), u_seg=8, v_seg=6, mat=m["trap_spike"], parent=root), subsurf=0, lump_amp=0.002, seed=540 + i))
    for i, (px, py) in enumerate([(-0.67, -0.67), (0.67, -0.67), (-0.67, 0.67), (0.67, 0.67)]):
        base_parts.append(sculpt_clay(add_prim(f"WarnPlate_{i}", 'box', loc=(px, py, 0.186), size=(0.18, 0.18, 0.032), mat=m["trap_iron"], parent=root), bevel_width=0.008, bevel_segments=1, subsurf=0, lump_amp=0.003, seed=548 + i))
        base_parts.append(sculpt_clay(add_prim(f"WarnSkull_{i}", 'sphere', loc=(px, py, 0.208), scale=(0.046, 0.046, 0.020), u_seg=7, v_seg=5, mat=m["trap_spike"], parent=root), subsurf=0, lump_amp=0.003, seed=554 + i))
    # Weathered chisel notch blocks along outer stone curb sides
    for i, (nx, ny, nsz) in enumerate([
        (-0.28, -0.76, (0.12, 0.04, 0.06)), (0.32, -0.76, (0.10, 0.04, 0.05)),
        (-0.30, 0.76, (0.14, 0.04, 0.06)), (0.26, 0.76, (0.11, 0.04, 0.05)),
    ]):
        base_parts.append(sculpt_clay(add_prim(f"Chisel_{i}", 'box', loc=(nx, ny, 0.11), size=nsz, mat=m["mortar"], parent=root), subsurf=0, lump_amp=0.004, seed=558 + i))

    join_objects(base_parts, "TrapSpikesBaseMesh")

    # Separate 'Spikes' child node: 9 tapered iron clay spikes arranged inside the 3x3 grate holes.
    # Rest pose (Spikes.position.y == 0) keeps spike base at z=0.04 and tips at z=0.46 (cleanly sprung/visible),
    # so Three.js animates Spikes.position.y from -0.26 (retracted) -> -0.14 (arming peek) -> 0.0 (sprung!).
    spikes_pivot = make_empty("Spikes", (0, 0, 0), parent=root)
    spike_parts = []
    coords = (-0.36, 0.0, 0.36)
    idx = 0
    for gx in coords:
        for gy in coords:
            # Slightly irregular organic heights for hand-forged clay charm
            h = 0.42 + ((idx * 3) % 5) * 0.014
            z_mid = 0.04 + h * 0.5
            spike_parts.append(sculpt_clay(add_prim(
                f"Spike_{idx}", 'lathe', loc=(gx, gy, 0.04),
                profile=[(0.068, 0.0), (0.060, 0.08), (0.042, h * 0.55), (0.016, h * 0.90), (0.004, h)],
                segments=6, cap_bottom=True, cap_top=True, mat=m["trap_spike"], parent=spikes_pivot,
            ), subsurf=0, lump_amp=0.004, lump_freq=10.0, seed=560 + idx))
            # Forged beveled iron collar ring around lower spike shaft
            spike_parts.append(sculpt_clay(add_prim(
                f"SpikeCollar_{idx}", 'torus', loc=(gx, gy, 0.088),
                major=0.072, minor=0.018, major_seg=10, min_seg=6, mat=m["trap_iron"], parent=spikes_pivot,
            ), subsurf=0, lump_amp=0.002, seed=580 + idx))
            idx += 1
    join_objects(spike_parts, "SpikesMesh")

    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("trap_spikes", all_objs)


def build_trap_flame():
    """Terracotta/brass kiln vent grate (~1.55 x 1.55 x 0.24m) with recessed 'EmberCore' child node."""
    clear_scene()
    m = make_mats()
    root = make_empty("Root")

    base_parts = [
        # Sunken dark kiln hearth floor
        sculpt_clay(add_prim("HearthFloor", 'box', loc=(0, 0, 0.05), size=(1.34, 1.34, 0.10), mat=m["mortar"], parent=root), bevel_width=0.015, bevel_segments=1, subsurf=0, lump_amp=0.006, seed=600),
    ]
    # Thick terracotta kiln rim bricks
    for name, loc, sz in [
        ("RimN", (0, 0.665, 0.11), (1.55, 0.22, 0.22)),
        ("RimS", (0, -0.665, 0.11), (1.55, 0.22, 0.22)),
        ("RimE", (0.665, 0, 0.11), (0.22, 1.12, 0.22)),
        ("RimW", (-0.665, 0, 0.11), (0.22, 1.12, 0.22)),
    ]:
        base_parts.append(sculpt_clay(add_prim(name, 'box', loc=loc, size=sz, mat=m["terracotta"], parent=root), bevel_width=0.036, bevel_segments=1, subsurf=0, lump_amp=0.011, lump_freq=4.5, seed=605 + hash(name) % 29))

    # Inner dark terracotta sloped flue bezel
    for name, loc, rot, sz in [
        ("FlueN", (0, 0.50, 0.145), (0.35, 0, 0), (1.06, 0.10, 0.12)),
        ("FlueS", (0, -0.50, 0.145), (-0.35, 0, 0), (1.06, 0.10, 0.12)),
        ("FlueE", (0.50, 0, 0.145), (0, -0.35, 0), (0.10, 1.06, 0.12)),
        ("FlueW", (-0.50, 0, 0.145), (0, 0.35, 0), (0.10, 1.06, 0.12)),
    ]:
        base_parts.append(sculpt_clay(add_prim(name, 'box', loc=loc, rot=rot, size=sz, mat=m["terracotta_dark"], parent=root), bevel_width=0.018, bevel_segments=1, subsurf=0, lump_amp=0.006, seed=620 + hash(name) % 17))

    # Raised brass vent bars across the glowing hearth opening + domed end rivets
    for i, oy in enumerate([-0.30, -0.10, 0.10, 0.30]):
        base_parts.append(sculpt_clay(add_prim(f"BrassBar_{i}", 'box', loc=(0, oy, 0.185), size=(1.04, 0.056, 0.056), mat=m["brass"], parent=root), bevel_width=0.012, bevel_segments=1, subsurf=0, lump_amp=0.004, seed=630 + i))
        for rx in (-0.49, 0.49):
            base_parts.append(sculpt_clay(add_prim(f"BarRiv_{i}_{rx}", 'sphere', loc=(rx, oy, 0.216), radius=0.022, u_seg=7, v_seg=5, mat=m["trap_iron"], parent=root), subsurf=0, lump_amp=0.001, seed=635 + i))
    # Brighter multi-glyph glowing kiln runes carved along all 4 terracotta rim sides
    for side_idx, (base_x, base_y, horiz) in enumerate([
        (0.0, -0.665, True), (0.0, 0.665, True),
        (-0.665, 0.0, False), (0.665, 0.0, False),
    ]):
        for gi, off in enumerate((-0.24, -0.08, 0.08, 0.24)):
            gx = base_x + (off if horiz else 0.0)
            gy = base_y + (0.0 if horiz else off)
            gsz = (0.095 if gi % 2 == 0 else 0.055, 0.048, 0.026) if horiz else (0.048, 0.095 if gi % 2 == 0 else 0.055, 0.026)
            base_parts.append(sculpt_clay(add_prim(f"KilnRune_{side_idx}_{gi}", 'box', loc=(gx, gy, 0.226), rot=(0, 0, 0.25 if gi % 2 else -0.18), size=gsz, mat=m["flame_core"] if gi % 2 == 0 else m["flame_outer"], parent=root), bevel_width=0.005, bevel_segments=1, subsurf=0, lump_amp=0.002, seed=652 + side_idx * 5 + gi))
    # Cross brace
    base_parts.append(sculpt_clay(add_prim("BrassCross", 'box', loc=(0, 0, 0.190), size=(0.064, 1.02, 0.062), mat=m["brass"], parent=root), bevel_width=0.012, bevel_segments=1, subsurf=0, lump_amp=0.004, seed=638))

    # Heavy riveted brass corner bolts + decorative corner plates
    for i, (bx, by) in enumerate([(-0.62, -0.62), (0.62, -0.62), (-0.62, 0.62), (0.62, 0.62)]):
        base_parts.append(sculpt_clay(add_prim(f"CornerPlate_{i}", 'box', loc=(bx, by, 0.212), size=(0.24, 0.24, 0.042), mat=m["brass"], parent=root), bevel_width=0.012, bevel_segments=1, subsurf=0, lump_amp=0.004, seed=640 + i))
        base_parts.append(sculpt_clay(add_prim(f"CornerBolt_{i}", 'cylinder', loc=(bx, by, 0.238), r1=0.052, r2=0.044, depth=0.036, segments=6, mat=m["trap_iron"], parent=root), bevel_width=0.008, bevel_segments=1, subsurf=0, lump_amp=0.002, seed=646 + i))

    join_objects(base_parts, "TrapFlameBaseMesh")

    # Separate recessed 'EmberCore' child node so Three.js can pulse emission & bob during telegraph/active!
    ember_pivot = make_empty("EmberCore", (0, 0, 0.105), parent=root)
    ember_parts = [
        sculpt_clay(add_prim("CoalBed", 'cylinder', loc=(0, 0, 0.0), r1=0.44, r2=0.38, depth=0.055, segments=12, mat=m["flame_outer"], parent=ember_pivot), subsurf=0, lump_amp=0.016, lump_freq=8.5, seed=660),
        sculpt_clay(add_prim("CoreGlow", 'sphere', loc=(0, 0, 0.028), scale=(0.26, 0.26, 0.068), u_seg=12, v_seg=8, mat=m["flame_core"], parent=ember_pivot), subsurf=0, lump_amp=0.010, lump_freq=9.0, seed=661),
    ]
    rng = random.Random(662)
    for i in range(6):
        a = i * math.pi / 3.0 + rng.uniform(-0.2, 0.2)
        rr = rng.uniform(0.18, 0.34)
        ember_parts.append(sculpt_clay(add_prim(
            f"EmberCoal_{i}", 'icosphere',
            loc=(math.cos(a) * rr, math.sin(a) * rr, 0.032),
            sub=1, radius=rng.uniform(0.060, 0.088),
            mat=m["flame_outer"] if i % 2 == 0 else m["flame_core"], parent=ember_pivot,
        ), subsurf=0, lump_amp=0.012, lump_freq=11.0, seed=670 + i))
    join_objects(ember_parts, "EmberCoreMesh")

    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("trap_flame", all_objs)


def build_trap_goo():
    """Cracked stone basin (~1.62 x 1.62 x 0.20m) with separate 'Sludge' & 'Bubbles' child nodes."""
    clear_scene()
    m = make_mats()
    root = make_empty("Root")
    rng = random.Random(700)

    basin_parts = [
        # Dark stone basin base slab
        sculpt_clay(add_prim("BasinFloor", 'box', loc=(0, 0, 0.04), size=(1.50, 1.50, 0.08), mat=m["mortar"], parent=root), bevel_width=0.02, bevel_segments=1, subsurf=0, lump_amp=0.008, seed=701),
    ]
    # Ring of chunky irregular hand-cracked stone rim blocks forming an organic ~1.62m basin
    n_blocks = 12
    for i in range(n_blocks):
        a = i * 2.0 * math.pi / n_blocks
        rx = math.cos(a) * 0.69
        ry = math.sin(a) * 0.69
        mat = m["stone"] if i % 3 == 0 else m["stone_alt"]
        bw = rng.uniform(0.36, 0.44)
        bd = rng.uniform(0.24, 0.29)
        bh = rng.uniform(0.16, 0.20)
        blk = add_prim(
            f"RimStone_{i}", 'box',
            loc=(rx, ry, bh * 0.5),
            rot=(rng.uniform(-0.04, 0.04), rng.uniform(-0.04, 0.04), a + math.pi * 0.5 + rng.uniform(-0.08, 0.08)),
            size=(bw, bd, bh),
            mat=mat, parent=root,
        )
        basin_parts.append(sculpt_clay(blk, bevel_width=0.036, bevel_segments=1, subsurf=0, lump_amp=0.014, lump_freq=5.5, seed=710 + i, uv_scale=0.6))

    # Cute mossy clay clumps clinging to cracked stone rim crevices + glowing toxic rune notches
    for i, (mx, my) in enumerate([(-0.62, 0.46), (0.64, -0.38), (0.18, 0.70), (-0.42, -0.64), (0.48, 0.56), (-0.68, -0.14)]):
        basin_parts.append(sculpt_clay(add_prim(f"Moss_{i}", 'sphere', loc=(mx, my, 0.165), scale=(0.125, 0.095, 0.056), u_seg=8, v_seg=6, mat=m["moss"], parent=root), subsurf=0, lump_amp=0.012, lump_freq=9.0, seed=730 + i))
    for i in range(4):
        ang = i * math.pi * 0.5 + 0.35
        basin_parts.append(sculpt_clay(add_prim(f"GooRune_{i}", 'box', loc=(math.cos(ang) * 0.70, math.sin(ang) * 0.70, 0.188), rot=(0, 0, ang), size=(0.042, 0.18, 0.022), mat=m["trap_goo_bubble"], parent=root), bevel_width=0.005, bevel_segments=1, subsurf=0, lump_amp=0.002, seed=736 + i))

    join_objects(basin_parts, "TrapGooBasinMesh")

    # Separate 'Sludge' child node: glossy thick alchemical tar pool inside the basin
    sludge_pivot = make_empty("Sludge", (0, 0, 0.115), parent=root)
    sludge_parts = [
        sculpt_clay(add_prim("TarPool", 'cylinder', loc=(0, 0, 0.0), r1=0.66, r2=0.64, depth=0.068, segments=20, mat=m["trap_goo"], parent=sludge_pivot), subsurf=0, lump_amp=0.014, lump_freq=4.5, seed=740),
        # Thick rounded meniscus lip hugging the cracked rim
        sculpt_clay(add_prim("TarLip", 'torus', loc=(0, 0, 0.025), major=0.58, minor=0.038, major_seg=20, min_seg=7, mat=m["trap_goo"], parent=sludge_pivot), subsurf=0, lump_amp=0.012, lump_freq=5.5, seed=741),
        # Subtle viscous spill dab creeping onto one stone rim
        sculpt_clay(add_prim("TarSpill", 'sphere', loc=(0.56, 0.24, 0.045), scale=(0.16, 0.11, 0.042), u_seg=10, v_seg=6, mat=m["trap_goo"], parent=sludge_pivot), subsurf=0, lump_amp=0.008, seed=742),
    ]
    join_objects(sludge_parts, "SludgeMesh")

    # Separate 'Bubbles' child node: 7 glossy bubbling domes so Three.js can bob/scale them!
    bubbles_pivot = make_empty("Bubbles", (0, 0, 0.145), parent=root)
    bubble_specs = [
        (-0.24, -0.18, 0.132, 0.102),
        (0.28, -0.10, 0.106, 0.084),
        (-0.08, 0.30, 0.118, 0.092),
        (0.22, 0.28, 0.078, 0.064),
        (-0.36, 0.16, 0.072, 0.058),
        (0.05, -0.34, 0.086, 0.068),
        (0.04, 0.04, 0.148, 0.108),
        (-0.18, 0.08, 0.058, 0.050),
        (0.36, -0.28, 0.056, 0.046),
        (0.14, -0.16, 0.050, 0.042),
    ]
    bubble_parts = [
        sculpt_clay(add_prim(f"Bubble_{i}", 'sphere', loc=(bx, by, bz * 0.35), scale=(br, br, bz), u_seg=10, v_seg=8, mat=m["trap_goo_bubble"], parent=bubbles_pivot), subsurf=0, lump_amp=0.004, seed=760 + i)
        for i, (bx, by, br, bz) in enumerate(bubble_specs)
    ]
    join_objects(bubble_parts, "BubblesMesh")

    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("trap_goo", all_objs)


def build_trap_pentagram():
    """Carved obsidian-slate disc (~1.62 x 1.62m) with 'PentagramStar' & 5 corner 'FlarePylons' nodes."""
    clear_scene()
    m = make_mats()
    root = make_empty("Root")

    # Carved obsidian-slate circular disc with stepped beveled rim & weathered rune notch blocks
    base_parts = [
        sculpt_clay(add_prim("SlateDisc", 'cylinder', loc=(0, 0, 0.055), r1=0.81, r2=0.78, depth=0.11, segments=20, mat=m["pentagram_stone"], parent=root), bevel_width=0.022, bevel_segments=1, subsurf=0, lump_amp=0.010, lump_freq=4.5, seed=900),
        sculpt_clay(add_prim("InnerRing", 'torus', loc=(0, 0, 0.108), major=0.68, minor=0.036, major_seg=20, min_seg=7, mat=m["trap_iron"], parent=root), subsurf=0, lump_amp=0.005, seed=901),
    ]
    join_objects(base_parts, "TrapPentagramBaseMesh")

    # Separate glowing crimson-violet 'PentagramStar' child node (5-point star + outer circle rune ring!)
    star_pivot = make_empty("PentagramStar", (0, 0, 0.116), parent=root)
    star_parts = [
        sculpt_clay(add_prim("RuneCircle", 'torus', loc=(0, 0, 0.0), major=0.56, minor=0.022, major_seg=24, min_seg=6, mat=m["trap_pentagram"], parent=star_pivot), subsurf=0, lump_amp=0.003, seed=910),
        sculpt_clay(add_prim("CoreSigil", 'cylinder', loc=(0, 0, -0.004), r1=0.12, r2=0.12, depth=0.018, segments=10, mat=m["trap_pentagram"], parent=star_pivot), subsurf=0, lump_amp=0.002, seed=911),
    ]
    # 5 straight star chords connecting vertex i -> (i + 2) % 5
    pts = [(math.cos(i * 2.0 * math.pi / 5.0 + math.pi * 0.5) * 0.55, math.sin(i * 2.0 * math.pi / 5.0 + math.pi * 0.5) * 0.55) for i in range(5)]
    for i in range(5):
        x0, y0 = pts[i]
        x1, y1 = pts[(i + 2) % 5]
        mx, my = (x0 + x1) * 0.5, (y0 + y1) * 0.5
        dx, dy = x1 - x0, y1 - y0
        length = math.hypot(dx, dy)
        ang = math.atan2(dy, dx)
        star_parts.append(sculpt_clay(add_prim(f"StarBar_{i}", 'box', loc=(mx, my, 0.004), rot=(0, 0, ang), size=(length, 0.046, 0.024), mat=m["trap_pentagram"], parent=star_pivot), bevel_width=0.005, bevel_segments=1, subsurf=0, lump_amp=0.002, seed=912 + i))
    join_objects(star_parts, "PentagramStarMesh")

    # Separate 5 corner 'FlarePylons' child node sitting right at the 5 pentagram points!
    pylons_pivot = make_empty("FlarePylons", (0, 0, 0.10), parent=root)
    pylon_parts = []
    for i in range(5):
        ang = i * 2.0 * math.pi / 5.0 + math.pi * 0.5
        px, py = math.cos(ang) * 0.68, math.sin(ang) * 0.68
        pylon_parts.append(sculpt_clay(add_prim(f"PylonBase_{i}", 'cylinder', loc=(px, py, 0.085), r1=0.072, r2=0.048, depth=0.17, segments=6, mat=m["pentagram_stone"], parent=pylons_pivot), bevel_width=0.010, bevel_segments=1, subsurf=0, lump_amp=0.005, seed=920 + i))
        pylon_parts.append(sculpt_clay(add_prim(f"PylonCollar_{i}", 'torus', loc=(px, py, 0.155), major=0.052, minor=0.012, major_seg=10, min_seg=5, mat=m["trap_iron"], parent=pylons_pivot), subsurf=0, lump_amp=0.002, seed=926 + i))
        pylon_parts.append(sculpt_clay(add_prim(f"PylonCrystal_{i}", 'icosphere', loc=(px, py, 0.215), sub=1, radius=0.046, mat=m["trap_pentagram"], parent=pylons_pivot), subsurf=0, lump_amp=0.004, seed=932 + i))
    join_objects(pylon_parts, "FlarePylonsMesh")

    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    export_asset("trap_pentagram", all_objs)


if __name__ == "__main__":
    only = set()
    if "--" in sys.argv:
        args = sys.argv[sys.argv.index("--") + 1:]
        for a in args:
            only.add(a.strip())
    builders = {
        "trap_spikes": build_trap_spikes,
        "trap_flame": build_trap_flame,
        "trap_goo": build_trap_goo,
        "trap_pentagram": build_trap_pentagram,
    }
    for k, fn in builders.items():
        if not only or k in only:
            fn()
