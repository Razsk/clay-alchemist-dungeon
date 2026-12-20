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
import bmesh
from mathutils import Euler, Matrix, Vector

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
        "goblin_dark": make_clay_material("mat_goblin_dark", (0.20, 0.28, 0.12), roughness=0.84, subsurface=0.03),
        "goblin_belly": make_clay_material("mat_goblin_belly", (0.47, 0.54, 0.28), roughness=0.78, subsurface=0.06),
        "tooth": make_clay_material("mat_tooth", (0.88, 0.82, 0.65), roughness=0.62),
        "claw": make_clay_material("mat_claw", (0.32, 0.27, 0.20), roughness=0.74),
        "wood": make_clay_material("mat_wood_clay", (0.34, 0.20, 0.11), roughness=0.82),
        "wood_dark": make_clay_material("mat_wood_dark", (0.22, 0.13, 0.08), roughness=0.88),
        "iron": make_clay_material("mat_iron_clay", (0.17, 0.17, 0.20), roughness=0.62, metallic=0.28),
        "iron_dark": make_clay_material("mat_iron_dark", (0.10, 0.10, 0.12), roughness=0.58, metallic=0.35),
        "keg_red": make_clay_material("mat_keg_red", (0.46, 0.14, 0.09), roughness=0.86),
        "keg_stave": make_clay_material("mat_keg_stave", (0.34, 0.10, 0.07), roughness=0.88),
        "rope": make_clay_material("mat_rope", (0.68, 0.56, 0.36), roughness=0.95),
        "fuse": make_clay_material("mat_fuse_glow", (1.0, 0.45, 0.08), roughness=0.35, emission_color=(1.0, 0.42, 0.06), emission_strength=2.2),
        "fuse_tip": make_clay_material("mat_fuse_tip", (1.0, 0.84, 0.24), roughness=0.28, emission_color=(1.0, 0.82, 0.20), emission_strength=3.0),
        "mouth_dark": make_clay_material("mat_mouth_dark", (0.13, 0.04, 0.04), roughness=0.84),
        "lip_dark": make_clay_material("mat_lip_dark", (0.24, 0.30, 0.14), roughness=0.80, subsurface=0.05),
        "soot": make_clay_material("mat_soot", (0.14, 0.13, 0.14), roughness=0.92),
        "thief_hood": make_clay_material("mat_thief_hood", (0.24, 0.11, 0.28), roughness=0.86, subsurface=0.03),
        "thief_hood_dark": make_clay_material("mat_thief_hood_dark", (0.15, 0.06, 0.18), roughness=0.89),
        "burlap": make_clay_material("mat_burlap", (0.62, 0.49, 0.31), roughness=0.94),
        "burlap_dark": make_clay_material("mat_burlap_dark", (0.45, 0.34, 0.20), roughness=0.95),
        "twine": make_clay_material("mat_twine", (0.72, 0.62, 0.42), roughness=0.92),
        "gold": make_clay_material("mat_gold", (0.90, 0.68, 0.16), roughness=0.28, metallic=0.80),
        "gem_emerald": make_clay_material("mat_gem_emerald", (0.18, 0.90, 0.46), roughness=0.14, coat=0.95, emission_color=(0.14, 0.78, 0.38), emission_strength=0.9),
        "scroll_paper": make_clay_material("mat_scroll_paper", (0.88, 0.80, 0.62), roughness=0.90),
    }


def add_curved_loft(name, spine, segments=12, mat=None, parent=None, cap_start=True, cap_end=True, wave_amp=0.0, wave_freq=3, wave_phase=0.0):
    """Sweep smooth clay cross-section rings along a 3D spine.
    spine: list of (x, y, z, rx, ry) tuples from base to tip.
    """
    mesh = bpy.data.meshes.new(name + "_mesh")
    bm = bmesh.new()
    n_rings = len(spine)
    pts = [Vector((s[0], s[1], s[2])) for s in spine]
    rings = []
    prev_up = None
    for k in range(n_rings):
        p = pts[k]
        rx, ry = spine[k][3], spine[k][4]
        if k == 0:
            tan = (pts[1] - pts[0]).normalized()
        elif k == n_rings - 1:
            tan = (pts[-1] - pts[-2]).normalized()
        else:
            tan = (pts[k + 1] - pts[k - 1]).normalized()
        if tan.length < 1e-6:
            tan = Vector((0, 0, 1))
        # Parallel-transport frame to prevent twisting
        if prev_up is None:
            ref = Vector((0, 1, 0)) if abs(tan.y) < 0.85 else Vector((1, 0, 0))
            side = tan.cross(ref).normalized()
            up = side.cross(tan).normalized()
        else:
            side = tan.cross(prev_up)
            if side.length < 1e-5:
                side = Vector((1, 0, 0))
            side.normalize()
            up = side.cross(tan).normalized()
        prev_up = up
        ring = []
        t_frac = k / max(1, n_rings - 1)
        for i in range(segments):
            ang = 2.0 * math.pi * i / segments
            wob = 1.0 + wave_amp * math.sin(ang * wave_freq + wave_phase + t_frac * 2.2)
            offset = side * (math.cos(ang) * rx * wob) + up * (math.sin(ang) * ry * wob)
            ring.append(bm.verts.new(p + offset))
        rings.append(ring)

    for k in range(n_rings - 1):
        r0, r1 = rings[k], rings[k + 1]
        for i in range(segments):
            ni = (i + 1) % segments
            bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
    if cap_start and (spine[0][3] > 0.002 or spine[0][4] > 0.002):
        bm.faces.new(list(reversed(rings[0])))
    if cap_end and (spine[-1][3] > 0.002 or spine[-1][4] > 0.002):
        bm.faces.new(rings[-1])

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


def add_wavy_hat_brim(name, loc=(0, 0, 0.30), rot=(0.06, 0.02, 0.0), inner_r=0.19, outer_r=0.415, thick=0.044, segs=22, mat=None, parent=None):
    """Sculpt an organic pinched-clay arched wizard hat brim lifting cleanly above the brow."""
    mesh = bpy.data.meshes.new(name + "_mesh")
    bm = bmesh.new()
    radii_fracs = [(inner_r, -thick * 0.55, thick * 0.65),
                   (inner_r + (outer_r - inner_r) * 0.48, -thick * 0.52, thick * 0.52),
                   (outer_r * 0.96, -thick * 0.36, thick * 0.38),
                   (outer_r, 0.0, 0.0)]
    # Build closed radial cross-section loop: top inner -> top mid -> top outer -> edge -> bot outer -> bot mid -> bot inner
    top_rings, bot_rings = [], []
    edge_ring = []
    for k in range(3):
        r_base, z_bot, z_top = radii_fracs[k]
        t_ring, b_ring = [], []
        for i in range(segs):
            a = 2.0 * math.pi * i / segs
            # Front is -Y (a = -pi/2 -> sin(a) = -1)
            front_lift = max(0.0, -math.sin(a)) ** 2 * (0.048 * (k / 2.0))
            side_dip = (math.cos(a) ** 2) * (-0.018 * (k / 2.0))
            back_swoop = max(0.0, math.sin(a)) ** 2 * (0.016 * (k / 2.0))
            ripple = math.sin(a * 3.0 + 0.5) * 0.012 * (k / 2.0) + math.cos(a * 5.0 - 0.3) * 0.006 * (k / 2.0)
            rad = r_base * (1.0 + 0.04 * math.cos(a * 3.0 + 0.4) * (k / 2.0) + (0.03 * (-math.sin(a)) if k == 2 else 0.0))
            x, y = rad * math.cos(a), rad * math.sin(a)
            dz = front_lift + side_dip + back_swoop + ripple
            t_ring.append(bm.verts.new((x, y, z_top + dz)))
            b_ring.append(bm.verts.new((x, y, z_bot + dz)))
        top_rings.append(t_ring)
        bot_rings.append(b_ring)
    for i in range(segs):
        a = 2.0 * math.pi * i / segs
        front_lift = max(0.0, -math.sin(a)) ** 2 * 0.056
        side_dip = (math.cos(a) ** 2) * -0.020
        back_swoop = max(0.0, math.sin(a)) ** 2 * 0.018
        ripple = math.sin(a * 3.0 + 0.5) * 0.014 + math.cos(a * 5.0 - 0.3) * 0.007
        rad = outer_r * (1.0 + 0.045 * math.cos(a * 3.0 + 0.4) + 0.035 * max(0.0, -math.sin(a)))
        edge_ring.append(bm.verts.new((rad * math.cos(a), rad * math.sin(a), front_lift + side_dip + back_swoop + ripple)))

    # Connect rings
    for k in range(2):
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((top_rings[k][i], top_rings[k][ni], top_rings[k + 1][ni], top_rings[k + 1][i]))
            bm.faces.new((bot_rings[k][ni], bot_rings[k][i], bot_rings[k + 1][i], bot_rings[k + 1][ni]))
    for i in range(segs):
        ni = (i + 1) % segs
        bm.faces.new((top_rings[2][i], top_rings[2][ni], edge_ring[ni], edge_ring[i]))
        bm.faces.new((edge_ring[i], edge_ring[ni], bot_rings[2][ni], bot_rings[2][i]))
        bm.faces.new((bot_rings[0][i], bot_rings[0][ni], top_rings[0][ni], top_rings[0][i]))

    bmesh.ops.transform(bm, matrix=Matrix.LocRotScale(Vector(loc), Euler(rot, 'XYZ'), Vector((1, 1, 1))), verts=bm.verts)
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


def build_alchemist():
    clear_scene()
    m = make_mats()
    root = make_empty("Root")

    # Torso pivot at hip height
    torso = make_empty("Torso", (0, 0, 0.36), parent=root)
    coat_parts = []

    # Pleated clay alchemist coat (custom radial skirt with soft vertical drapery folds!)
    tunic_mesh = bpy.data.meshes.new("TunicPleated_mesh")
    bm = bmesh.new()
    tunic_profile = [
        (0.325, 0.00, 0.022),  # bottom flare with pronounced folds
        (0.342, 0.12, 0.018),
        (0.330, 0.25, 0.010),  # cinched subtly at belt
        (0.312, 0.36, 0.008),
        (0.270, 0.49, 0.004),
        (0.205, 0.57, 0.002),
        (0.140, 0.60, 0.000),
    ]
    t_segs = 18
    t_rings = []
    for rad, tz, fold_amp in tunic_profile:
        ring = []
        for i in range(t_segs):
            a = 2.0 * math.pi * i / t_segs
            # Soft drapery pleats stronger at the sides/back, gentle at front placket (-Y => a=-pi/2)
            front_mask = 1.0 - 0.65 * max(0.0, -math.sin(a)) ** 3
            fold = math.sin(a * 6.0 + 0.4) * fold_amp * front_mask
            r = rad + fold
            ring.append(bm.verts.new((r * math.cos(a), r * math.sin(a), tz)))
        t_rings.append(ring)
    for k in range(len(t_rings) - 1):
        r0, r1 = t_rings[k], t_rings[k + 1]
        for i in range(t_segs):
            ni = (i + 1) % t_segs
            bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
    bm.faces.new(list(reversed(t_rings[0])))
    bm.faces.new(t_rings[-1])
    bm.normal_update()
    bm.to_mesh(tunic_mesh)
    bm.free()
    tunic_obj = bpy.data.objects.new("TunicPleated", tunic_mesh)
    bpy.context.scene.collection.objects.link(tunic_obj)
    tunic_obj.data.materials.append(m["robe"])
    tunic_obj.parent = torso
    coat_parts.append(sculpt_clay(tunic_obj, subsurf=0, lump_amp=0.007, lump_freq=4.8, seed=1, uv_scale=1.1))

    # Subtle soft tunic hem border
    coat_parts.append(sculpt_clay(add_prim("Hem", 'torus', loc=(0, 0, 0.025), major=0.320, minor=0.022, major_seg=18, min_seg=5, mat=m["robe_dark"], parent=torso), subsurf=0, lump_amp=0.006, lump_freq=6.0, seed=2))
    # Overlapping front buttoned coat placket with brass buttons
    placket_spine = [
        (0.0, -0.325, 0.03, 0.042, 0.015),
        (0.0, -0.336, 0.16, 0.040, 0.015),
        (0.0, -0.328, 0.28, 0.038, 0.015),
        (0.0, -0.305, 0.40, 0.036, 0.015),
    ]
    coat_parts.append(sculpt_clay(add_curved_loft("FrontPlacket", placket_spine, segments=8, mat=m["robe_dark"], parent=torso), subsurf=0, lump_amp=0.002, seed=19))
    for bi, (by, bz) in enumerate([(-0.340, 0.095), (-0.348, 0.175), (-0.328, 0.345)]):
        coat_parts.append(sculpt_clay(add_prim(f"CoatBtn_{bi}", 'sphere', loc=(0.0, by, bz), radius=0.015, u_seg=6, v_seg=4, mat=m["brass"], parent=torso), subsurf=0, lump_amp=0.0, seed=22 + bi))

    # Wide fitted leather belt + brass buckle frame + forged studs
    coat_parts.append(sculpt_clay(add_prim("Belt", 'torus', loc=(0, 0, 0.25), major=0.332, minor=0.026, major_seg=18, min_seg=5, mat=m["leather"], parent=torso), subsurf=0, lump_amp=0.003, seed=3))
    coat_parts.append(sculpt_clay(add_prim("Buckle", 'box', loc=(0, -0.354, 0.25), size=(0.100, 0.038, 0.088), mat=m["brass"], parent=torso), bevel_width=0.008, bevel_segments=1, subsurf=0, lump_amp=0.002, seed=4))
    coat_parts.append(sculpt_clay(add_prim("BuckleCore", 'box', loc=(0, -0.368, 0.25), size=(0.056, 0.022, 0.048), mat=m["leather_dark"], parent=torso), bevel_width=0.004, bevel_segments=1, subsurf=0, lump_amp=0.0, seed=4))
    for bi, ang in enumerate([-0.92, -0.48, 0.48, 0.92, 2.25, 3.14, 4.0]):
        coat_parts.append(sculpt_clay(add_prim(f"BeltStud_{bi}", 'sphere', loc=(math.sin(ang) * 0.354, -math.cos(ang) * 0.354, 0.25), radius=0.015, u_seg=6, v_seg=4, mat=m["brass"], parent=torso), subsurf=0, lump_amp=0.0, seed=25 + bi))

    # Diagonal leather potion bandolier (hugs torso tightly inside arm clearance!)
    coat_parts.append(sculpt_clay(add_prim("Sash", 'torus', loc=(0, -0.005, 0.335), rot=(0.04, 0.56, 0.0), major=0.318, minor=0.017, major_seg=18, min_seg=5, mat=m["leather"], parent=torso), subsurf=0, lump_amp=0.002, seed=5))

    # 3 Lathe-sculpted miniature teardrop potion bottles + leather holster loops (clear of beard & cape!)
    vial_specs = [
        (-0.198, -0.280, 0.376, m["vial_amber"], 0.22),
        (-0.048, -0.342, 0.292, m["vial_violet"], 0.14),
        ( 0.112, -0.332, 0.214, m["vial_green"], 0.08),
    ]
    for i, (vx, vy, vz, vmat, tilt) in enumerate(vial_specs):
        v_rot = (0.14, tilt, 0.0)
        # Teardrop glass bulb
        coat_parts.append(sculpt_clay(add_prim(f"BandVial_{i}", 'lathe', loc=(vx, vy, vz - 0.025), rot=v_rot, profile=[
            (0.010, -0.028), (0.030, -0.016), (0.034, 0.006), (0.024, 0.028), (0.014, 0.044), (0.020, 0.052)
        ], segments=8, cap_bottom=True, cap_top=True, mat=vmat, parent=torso), subsurf=0, lump_amp=0.001, seed=10 + i))
        # Cork stopper
        coat_parts.append(sculpt_clay(add_prim(f"BandCork_{i}", 'cylinder', loc=(vx + math.sin(tilt) * 0.038, vy - 0.008, vz + 0.034), rot=v_rot, r1=0.012, r2=0.015, depth=0.022, segments=7, mat=m["cork"], parent=torso), subsurf=0, lump_amp=0.001, seed=20 + i))
        # Leather holster strap cradling bottle
        coat_parts.append(sculpt_clay(add_prim(f"BandHolster_{i}", 'torus', loc=(vx, vy + 0.002, vz - 0.015), rot=(math.pi * 0.5 + 0.14, tilt, 0.0), major=0.034, minor=0.007, major_seg=9, min_seg=4, mat=m["leather_dark"], parent=torso), subsurf=0, lump_amp=0.0, seed=210 + i))

    # Curved left-hip saddle-stitched leather satchel with brass clasp + rolled parchment scroll!
    coat_parts.append(sculpt_clay(add_prim("Pouch", 'box', loc=(-0.345, -0.01, 0.185), rot=(0.08, 0.22, 0.08), size=(0.135, 0.185, 0.185), mat=m["leather_dark"], parent=torso), bevel_width=0.032, bevel_segments=1, subsurf=0, lump_amp=0.006, seed=6))
    coat_parts.append(sculpt_clay(add_prim("PouchFlap", 'box', loc=(-0.365, -0.01, 0.242), rot=(0.08, 0.26, 0.08), size=(0.130, 0.196, 0.082), mat=m["leather"], parent=torso), bevel_width=0.022, bevel_segments=1, subsurf=0, lump_amp=0.004, seed=7))
    coat_parts.append(sculpt_clay(add_prim("PouchClasp", 'box', loc=(-0.425, -0.012, 0.205), rot=(0.08, 0.24, 0.08), size=(0.024, 0.044, 0.048), mat=m["brass"], parent=torso), bevel_width=0.005, bevel_segments=1, subsurf=0, lump_amp=0.0, seed=18))
    # Rolled parchment scroll tucked diagonally under satchel flap!
    coat_parts.append(sculpt_clay(add_prim("Scroll", 'cylinder', loc=(-0.355, -0.005, 0.285), rot=(1.32, 0.28, 0.10), r1=0.028, r2=0.028, depth=0.22, segments=8, mat=m["scroll_paper"], parent=torso), subsurf=0, lump_amp=0.002, seed=17))
    coat_parts.append(sculpt_clay(add_prim("ScrollBand", 'torus', loc=(-0.355, -0.005, 0.285), rot=(1.32, 0.28, 0.10), major=0.029, minor=0.007, major_seg=8, min_seg=4, mat=m["leather_dark"], parent=torso), subsurf=0, lump_amp=0.0, seed=16))

    # Scalloped layered shoulder capelet with brass front cloak clasp!
    cape_mesh = bpy.data.meshes.new("CapeScalloped_mesh")
    bm = bmesh.new()
    c_segs = 18
    c_prof = [(0.365, 0.435, 0.026), (0.335, 0.515, 0.012), (0.205, 0.595, 0.002)]
    c_rings = []
    for k, (rad, cz, wave_z) in enumerate(c_prof):
        ring = []
        for i in range(c_segs):
            a = 2.0 * math.pi * i / c_segs
            # Slight longer sweep at back (+Y => sin(a)=1)
            back_dip = max(0.0, math.sin(a)) ** 2 * (-0.055 if k == 0 else -0.015)
            scallop = math.cos(a * 6.0) * wave_z
            r = rad + (0.012 * math.cos(a * 6.0) if k == 0 else 0.0)
            ring.append(bm.verts.new((r * math.cos(a), r * math.sin(a), cz + back_dip + scallop)))
        c_rings.append(ring)
    for k in range(len(c_rings) - 1):
        r0, r1 = c_rings[k], c_rings[k + 1]
        for i in range(c_segs):
            ni = (i + 1) % c_segs
            bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
    bm.faces.new(list(reversed(c_rings[0])))
    bm.faces.new(c_rings[-1])
    bm.normal_update()
    bm.to_mesh(cape_mesh)
    bm.free()
    cape_obj = bpy.data.objects.new("CapeScalloped", cape_mesh)
    bpy.context.scene.collection.objects.link(cape_obj)
    cape_obj.data.materials.append(m["robe_dark"])
    cape_obj.parent = torso
    coat_parts.append(sculpt_clay(cape_obj, subsurf=0, lump_amp=0.005, lump_freq=6.0, seed=8))
    # Subtle brass cloak clasp sitting on upper front center of capelet
    coat_parts.append(sculpt_clay(add_prim("CapeClasp", 'cylinder', loc=(0.0, -0.322, 0.495), rot=(math.pi * 0.5, 0, 0), r1=0.042, r2=0.036, depth=0.022, segments=8, mat=m["gold"], parent=torso), bevel_width=0.005, bevel_segments=1, subsurf=0, lump_amp=0.001, seed=29))

    # Back Alchemist Field-Pack + rolled bedroll + backup glowing flask (makes back 3/4 view shine!)
    coat_parts.append(sculpt_clay(add_prim("Backpack", 'box', loc=(0.0, 0.345, 0.255), rot=(-0.10, 0, 0), size=(0.30, 0.19, 0.29), mat=m["leather_dark"], parent=torso), bevel_width=0.038, bevel_segments=1, subsurf=0, lump_amp=0.007, seed=301))
    coat_parts.append(sculpt_clay(add_prim("PackFlap", 'box', loc=(0.0, 0.375, 0.345), rot=(-0.12, 0, 0), size=(0.315, 0.175, 0.095), mat=m["leather"], parent=torso), bevel_width=0.028, bevel_segments=1, subsurf=0, lump_amp=0.005, seed=302))
    # Rolled indigo cloth bedroll strapped horizontally across top of pack
    coat_parts.append(sculpt_clay(add_prim("Bedroll", 'cylinder', loc=(0.0, 0.345, 0.445), rot=(0, math.pi * 0.5, 0), r1=0.072, r2=0.072, depth=0.35, segments=10, mat=m["robe_dark"], parent=torso), subsurf=0, lump_amp=0.005, seed=303))
    for s in (-1, 1):
        coat_parts.append(sculpt_clay(add_prim(f"PackStrap_{s}", 'torus', loc=(s * 0.105, 0.345, 0.445), rot=(0, math.pi * 0.5, 0), major=0.074, minor=0.011, major_seg=10, min_seg=4, mat=m["leather"], parent=torso), subsurf=0, lump_amp=0.0, seed=304 + s))
        coat_parts.append(sculpt_clay(add_prim(f"PackBuckle_{s}", 'box', loc=(s * 0.095, 0.442, 0.305), rot=(-0.10, 0, 0), size=(0.038, 0.022, 0.046), mat=m["brass"], parent=torso), bevel_width=0.004, bevel_segments=1, subsurf=0, lump_amp=0.0, seed=306 + s))
        # Leather shoulder straps connecting field-pack naturally up onto shoulders
        shld_strap = [
            (s * 0.125, 0.320, 0.375, 0.022, 0.012),
            (s * 0.145, 0.265, 0.485, 0.022, 0.012),
            (s * 0.155, 0.160, 0.555, 0.022, 0.012),
        ]
        coat_parts.append(sculpt_clay(add_curved_loft(f"PackShldStrap_{s}", shld_strap, segments=6, mat=m["leather"], parent=torso), subsurf=0, lump_amp=0.001, seed=310 + s))
    # Backup glowing emerald flask holstered on right side of field-pack
    coat_parts.append(sculpt_clay(add_prim("PackFlask", 'lathe', loc=(0.195, 0.355, 0.235), rot=(-0.12, 0.14, 0), profile=[
        (0.016, -0.055), (0.048, -0.032), (0.052, 0.006), (0.036, 0.042), (0.020, 0.068), (0.028, 0.080)
    ], segments=8, cap_bottom=True, cap_top=True, mat=m["vial_green"], parent=torso), subsurf=0, lump_amp=0.002, seed=308))
    coat_parts.append(sculpt_clay(add_prim("PackFlaskCork", 'cylinder', loc=(0.207, 0.342, 0.320), rot=(-0.12, 0.14, 0), r1=0.016, r2=0.020, depth=0.028, segments=7, mat=m["cork"], parent=torso), subsurf=0, lump_amp=0.001, seed=309))
    join_objects(coat_parts, "TorsoMesh")

    # Head pivot seated snugly onto shoulders/capelet
    head = make_empty("Head", (0, 0, 0.50), parent=torso)
    head_parts = []
    head_parts.append(sculpt_clay(add_prim("Skull", 'sphere', loc=(0, 0, 0.175), scale=(0.222, 0.214, 0.212), u_seg=14, v_seg=10, mat=m["skin"], parent=head), subsurf=0, lump_amp=0.005, lump_freq=5.5, seed=30))
    # Subtle warm rosy cheek mounds for friendly Aardman charm
    for s in (-1, 1):
        head_parts.append(sculpt_clay(add_prim(f"Cheek_{s}", 'sphere', loc=(s * 0.118, -0.158, 0.140), scale=(0.068, 0.055, 0.048), u_seg=8, v_seg=6, mat=m["skin"], parent=head), subsurf=0, lump_amp=0.002, seed=28 + s))
    # Bulbous rosy clay nose
    head_parts.append(sculpt_clay(add_prim("Nose", 'sphere', loc=(0, -0.228, 0.165), scale=(0.064, 0.076, 0.056), u_seg=10, v_seg=8, mat=m["skin_nose"], parent=head), subsurf=0, lump_amp=0.003, seed=31))
    # Round ears with subtle side hair tufts tucked under hat
    for s in (-1, 1):
        head_parts.append(sculpt_clay(add_prim(f"Ear_{s}", 'sphere', loc=(s * 0.212, 0.0, 0.165), scale=(0.046, 0.042, 0.065), u_seg=8, v_seg=6, mat=m["skin"], parent=head), subsurf=0, lump_amp=0.003, seed=32 + s))
        # Expressive sclera + glossy dark bead pupil + bright catchlight + soft upper eyelid
        head_parts.append(sculpt_clay(add_prim(f"EyeWhite_{s}", 'sphere', loc=(s * 0.080, -0.184, 0.214), scale=(0.036, 0.024, 0.034), u_seg=9, v_seg=7, mat=m["eye_white"], parent=head), subsurf=0, lump_amp=0.0, seed=33))
        head_parts.append(sculpt_clay(add_prim(f"Eye_{s}", 'sphere', loc=(s * 0.078, -0.203, 0.214), radius=0.021, u_seg=8, v_seg=6, mat=m["eye_black"], parent=head), subsurf=0, lump_amp=0.0, seed=34))
        head_parts.append(sculpt_clay(add_prim(f"EyeSpark_{s}", 'sphere', loc=(s * 0.078 + 0.008, -0.222, 0.223), radius=0.006, u_seg=6, v_seg=4, mat=m["eye_white"], parent=head), subsurf=0, lump_amp=0.0, seed=35))
        head_parts.append(sculpt_clay(add_prim(f"Eyelid_{s}", 'sphere', loc=(s * 0.080, -0.186, 0.240), rot=(-0.2, s * -0.1, 0), scale=(0.039, 0.028, 0.015), u_seg=8, v_seg=5, mat=m["skin"], parent=head), subsurf=0, lump_amp=0.001, seed=35 + s))
        # Sculpted curved bushy clay eyebrows (lifted cleanly so eyes sparkle!)
        brow_spine = [
            (s * 0.030, -0.205, 0.264, 0.020, 0.017),
            (s * 0.076, -0.212, 0.278, 0.026, 0.020),
            (s * 0.126, -0.194, 0.262, 0.021, 0.016),
            (s * 0.156, -0.172, 0.244, 0.010, 0.009),
        ]
        head_parts.append(sculpt_clay(add_curved_loft(f"BrowArc_{s}", brow_spine, segments=8, mat=m["beard"], parent=head, wave_amp=0.05, wave_freq=3, wave_phase=s * 0.8), subsurf=0, lump_amp=0.002, seed=36 + s))
        # Signature round brass wire-rimmed spectacles perched cleanly IN FRONT of cheeks & nose!
        head_parts.append(sculpt_clay(add_prim(f"SpecRim_{s}", 'torus', loc=(s * 0.082, -0.244, 0.216), rot=(math.pi * 0.5, 0, s * 0.12), major=0.050, minor=0.0070, major_seg=16, min_seg=5, mat=m["brass"], parent=head), subsurf=0, lump_amp=0.0, seed=136 + s))
        # Temple arm tucking back cleanly to ear
        arm_spine = [
            (s * 0.130, -0.236, 0.216, 0.0052, 0.0052),
            (s * 0.196, -0.128, 0.208, 0.0052, 0.0052),
            (s * 0.212, -0.012, 0.190, 0.0052, 0.0052),
        ]
        head_parts.append(sculpt_clay(add_curved_loft(f"SpecArm_{s}", arm_spine, segments=6, mat=m["brass"], parent=head), subsurf=0, lump_amp=0.0, seed=138 + s))
    # Arched spectacle nose bridge sitting cleanly above nose bulb
    bridge_spine = [
        (-0.032, -0.248, 0.218, 0.0058, 0.0058),
        (0.0, -0.262, 0.232, 0.0058, 0.0058),
        (0.032, -0.248, 0.218, 0.0058, 0.0058),
    ]
    head_parts.append(sculpt_clay(add_curved_loft("SpecBridge", bridge_spine, segments=6, mat=m["brass"], parent=head), subsurf=0, lump_amp=0.0, seed=140))

    # Smooth sculpted fluffy white hair wrapping sides & back of skull (10-seg lush clay tufts!)
    for i, ang in enumerate([-1.78, -1.42, -1.08, -0.72, -0.36, 0.0, 0.36, 0.72, 1.08, 1.42, 1.78]):
        hx = math.sin(ang) * 0.200
        hy = math.cos(ang) * 0.186
        drop = 0.062 + 0.026 * math.cos(ang * 0.75) + (0.016 if i % 2 == 0 else -0.006)
        r_scale = 1.12 if i % 2 == 0 else 0.96
        hair_spine = [
            (hx * 0.90, hy * 0.90, 0.290, 0.068 * r_scale, 0.056),
            (hx * 1.05, hy * 1.05, 0.185, 0.076 * r_scale, 0.060),
            (hx * 1.08, hy * 1.08, 0.072 - drop * 0.35, 0.058 * r_scale, 0.048),
            (hx * 1.02, hy * 1.02, -0.005 - drop * 0.55, 0.028 * r_scale, 0.024),
        ]
        head_parts.append(sculpt_clay(add_curved_loft(f"BackHair_{i}", hair_spine, segments=10, mat=m["beard"], parent=head, wave_amp=0.04, wave_freq=3, wave_phase=i * 0.9), subsurf=0, lump_amp=0.004, seed=150 + i))

    # Layered multi-lock sculpted clay beard draping smoothly IN FRONT of the scalloped capelet!
    head_parts.append(sculpt_clay(add_prim("BeardCore", 'sphere', loc=(0, -0.194, 0.058), scale=(0.200, 0.136, 0.145), u_seg=12, v_seg=8, mat=m["beard"], parent=head), subsurf=0, lump_amp=0.008, lump_freq=8.0, seed=40))
    front_locks = [
        (-0.150, -0.196, 0.125, 0.20, 0.058, -0.018, -0.036),
        (-0.100, -0.236, 0.114, 0.26, 0.070, -0.010, -0.056),
        (-0.048, -0.258, 0.106, 0.31, 0.076, -0.006, -0.068),
        ( 0.000, -0.266, 0.102, 0.34, 0.080,  0.008, -0.076),
        ( 0.048, -0.258, 0.106, 0.30, 0.074,  0.012, -0.064),
        ( 0.100, -0.236, 0.114, 0.25, 0.068,  0.016, -0.054),
        ( 0.150, -0.196, 0.125, 0.19, 0.056,  0.022, -0.032),
    ]
    for li, (lx, ly, lz, llen, lrad, cx, cy) in enumerate(front_locks):
        lock_spine = [
            (lx, ly, lz, lrad * 0.98, lrad * 0.82),
            (lx + cx * 0.35, ly + cy * 0.72, lz - llen * 0.32, lrad * 1.04, lrad * 0.86),
            (lx + cx * 0.82, ly + cy * 1.12, lz - llen * 0.68, lrad * 0.72, lrad * 0.58),
            (lx + cx * 1.32, ly + cy * 0.82, lz - llen, lrad * 0.24, lrad * 0.22),
        ]
        head_parts.append(sculpt_clay(add_curved_loft(f"BeardLock_{li}", lock_spine, segments=10, mat=m["beard"], parent=head, wave_amp=0.05, wave_freq=3, wave_phase=li * 1.2), subsurf=0, lump_amp=0.004, lump_freq=9.0, seed=170 + li))

    # Sweeping handlebar mustache locks right beneath the rosy nose
    for s in (-1, 1):
        mus_spine = [
            (s * 0.012, -0.242, 0.118, 0.034, 0.030),
            (s * 0.072, -0.250, 0.108, 0.040, 0.034),
            (s * 0.132, -0.228, 0.095, 0.030, 0.026),
            (s * 0.168, -0.205, 0.112, 0.014, 0.012),
        ]
        head_parts.append(sculpt_clay(add_curved_loft(f"Mustache_{s}", mus_spine, segments=8, mat=m["beard"], parent=head), subsurf=0, lump_amp=0.003, seed=42 + s))

    # Continuous spline-lofted pointed wizard hat + arched wavy brim!
    hat_parts = []
    hat_parts.append(sculpt_clay(
        add_wavy_hat_brim("HatBrim", loc=(0, 0.008, 0.295), rot=(0.06, 0.025, 0.0), inner_r=0.185, outer_r=0.415, thick=0.044, segs=22, mat=m["robe"], parent=head),
        subsurf=0, lump_amp=0.006, lump_freq=6.0, seed=50,
    ))
    hat_parts.append(sculpt_clay(add_prim("HatBand", 'torus', loc=(0, 0.010, 0.330), rot=(0.07, 0.025, 0.0), major=0.228, minor=0.022, major_seg=18, min_seg=6, mat=m["leather"], parent=head), subsurf=0, lump_amp=0.003, seed=51))
    hat_parts.append(sculpt_clay(add_prim("HatBuckle", 'box', loc=(-0.214, -0.088, 0.336), rot=(0.07, 0.025, -1.16), size=(0.058, 0.024, 0.046), mat=m["brass"], parent=head), bevel_width=0.005, bevel_segments=1, subsurf=0, lump_amp=0.001, seed=55))
    # Sculpted leather goggle strap wrapping around hat crown with brass rivets
    hat_parts.append(sculpt_clay(add_prim("GoggleStrap", 'torus', loc=(0, 0.012, 0.358), rot=(0.07, 0.025, 0.0), major=0.224, minor=0.014, major_seg=18, min_seg=6, mat=m["leather_dark"], parent=head), subsurf=0, lump_amp=0.002, seed=59))
    for s in (-1, 1):
        hat_parts.append(sculpt_clay(add_prim(f"GogRivet_{s}", 'sphere', loc=(s * 0.220, -0.048, 0.360), radius=0.015, u_seg=7, v_seg=5, mat=m["brass"], parent=head), subsurf=0, lump_amp=0.001, seed=59 + s))

    # Single continuous 10-ring curved wizard hat cone with pinched organic folds & curled drooping tip!
    hat_spine = [
        (0.000, 0.008, 0.295, 0.236, 0.228),
        (0.004, 0.014, 0.365, 0.222, 0.214),
        (0.010, 0.026, 0.435, 0.194, 0.188),
        (0.018, 0.044, 0.505, 0.168, 0.162),
        (0.028, 0.068, 0.568, 0.144, 0.136),
        (0.042, 0.105, 0.625, 0.118, 0.110),
        (0.060, 0.155, 0.668, 0.090, 0.084),
        (0.084, 0.214, 0.692, 0.062, 0.058),
        (0.112, 0.270, 0.688, 0.036, 0.033),
        (0.132, 0.312, 0.658, 0.014, 0.012),
    ]
    hat_parts.append(sculpt_clay(
        add_curved_loft("HatCrown", hat_spine, segments=16, mat=m["robe"], parent=head, cap_start=True, cap_end=True, wave_amp=0.048, wave_freq=4, wave_phase=0.5),
        subsurf=0, lump_amp=0.007, lump_freq=6.5, seed=52,
    ))
    # Subtle leather hat fold crease collar ring just above strap
    # Compact sleek brass alchemist goggles nestled on raised front crown
    for s in (-1, 1):
        hat_parts.append(sculpt_clay(add_prim(f"GoggleRim_{s}", 'torus', loc=(s * 0.084, -0.208, 0.372), rot=(math.pi * 0.5 - 0.14, 0, s * 0.16), major=0.060, minor=0.015, major_seg=14, min_seg=6, mat=m["brass"], parent=head), subsurf=0, lump_amp=0.002, seed=56 + s))
        hat_parts.append(sculpt_clay(add_prim(f"GoggleLens_{s}", 'cylinder', loc=(s * 0.084, -0.214, 0.372), rot=(math.pi * 0.5 - 0.14, 0, s * 0.16), r1=0.050, r2=0.050, depth=0.020, segments=12, mat=m["lens"], parent=head), subsurf=0, lump_amp=0.0, seed=58 + s))
    join_objects(head_parts + hat_parts, "HeadMesh")

    # Left & Right Arms: curved elbowed sleeves + rolled leather cuffs + real sculpted clay fingers + dual hero flasks!
    for side, name in [(-1, "LeftArm"), (1, "RightArm")]:
        arm_pivot = make_empty(name, (side * 0.295, 0.0, 0.44), parent=torso)
        sleeve_spine = [
            (0.0, 0.0, 0.02, 0.095, 0.092),
            (side * 0.068, -0.015, -0.085, 0.088, 0.084),
            (side * 0.118, -0.062, -0.165, 0.092, 0.088),
            (side * 0.138, -0.115, -0.205, 0.098, 0.092),
        ]
        arm_parts = [
            sculpt_clay(add_curved_loft(f"{name}_Sleeve", sleeve_spine, segments=10, mat=m["robe"], parent=arm_pivot, wave_amp=0.04, wave_freq=3, wave_phase=side * 0.6), subsurf=0, lump_amp=0.005, seed=60 + side),
            sculpt_clay(add_prim(f"{name}_Cuff", 'torus', loc=(side * 0.138, -0.112, -0.202), rot=(0.72, side * -0.22, 0), major=0.088, minor=0.019, major_seg=12, min_seg=5, mat=m["leather"], parent=arm_pivot), subsurf=0, lump_amp=0.003, seed=62 + side),
            sculpt_clay(add_prim(f"{name}_CuffBtn", 'sphere', loc=(side * 0.212, -0.125, -0.195), radius=0.013, u_seg=6, v_seg=4, mat=m["brass"], parent=arm_pivot), subsurf=0, lump_amp=0.0, seed=61 + side),
            # Rounded clay palm
            sculpt_clay(add_prim(f"{name}_Palm", 'sphere', loc=(side * 0.155, -0.158, -0.238), scale=(0.056, 0.062, 0.048), u_seg=9, v_seg=7, mat=m["skin"], parent=arm_pivot), subsurf=0, lump_amp=0.002, seed=64 + side),
        ]
        # Sculpted opposable clay thumb
        th_spine = [
            (side * 0.118, -0.158, -0.225, 0.022, 0.020),
            (side * 0.105, -0.202, -0.210, 0.019, 0.017),
            (side * 0.118, -0.228, -0.198, 0.012, 0.011),
        ]
        arm_parts.append(sculpt_clay(add_curved_loft(f"{name}_Thumb", th_spine, segments=6, mat=m["skin"], parent=arm_pivot), subsurf=0, lump_amp=0.001, seed=65 + side))
        # 3 grouped curled clay fingers wrapping forward naturally (reads cleanly & saves tris!)
        for fi, (fx, fz, flen) in enumerate([(-0.024, 0.014, 0.068), (0.0, 0.0, 0.075), (0.024, -0.012, 0.066)]):
            f_spine = [
                (side * (0.155 + fx), -0.192, -0.238 + fz, 0.018, 0.016),
                (side * (0.155 + fx * 0.8), -0.232, -0.238 + fz - 0.010, 0.015, 0.014),
                (side * (0.145 + fx * 0.5), -0.244, -0.238 + fz + 0.012, 0.010, 0.010),
            ]
            arm_parts.append(sculpt_clay(add_curved_loft(f"{name}_Fing_{fi}", f_spine, segments=5, mat=m["skin"], parent=arm_pivot), subsurf=0, lump_amp=0.001, seed=68 + fi + side * 5))

        if side == 1:
            # Hero lathe-sculpted round-bottom Ember Flask with flared lip, brass neck ring & ribbed cork!
            arm_parts.append(sculpt_clay(add_prim("HeldFlask", 'lathe', loc=(0.175, -0.222, -0.195), rot=(0.22, -0.16, 0), profile=[
                (0.026, -0.088), (0.076, -0.056), (0.084, -0.012), (0.062, 0.036), (0.032, 0.068), (0.044, 0.086), (0.034, 0.092)
            ], segments=12, cap_bottom=True, cap_top=True, mat=m["vial_amber"], parent=arm_pivot), subsurf=0, lump_amp=0.002, seed=66))
            arm_parts.append(sculpt_clay(add_prim("HeldBrassRing", 'torus', loc=(0.165, -0.208, -0.132), rot=(0.22, -0.16, 0), major=0.036, minor=0.009, major_seg=10, min_seg=4, mat=m["brass"], parent=arm_pivot), subsurf=0, lump_amp=0.0, seed=67))
            arm_parts.append(sculpt_clay(add_prim("HeldCork", 'cylinder', loc=(0.159, -0.198, -0.098), rot=(0.22, -0.16, 0), r1=0.026, r2=0.032, depth=0.040, segments=8, mat=m["cork"], parent=arm_pivot), subsurf=0, lump_amp=0.001, seed=67))
        else:
            # Compact glowing violet reagent flask held in Left hand (clear of hip satchel!)
            arm_parts.append(sculpt_clay(add_prim("LeftFlask", 'lathe', loc=(-0.185, -0.232, -0.190), rot=(0.20, 0.22, 0), profile=[
                (0.020, -0.068), (0.058, -0.042), (0.064, -0.008), (0.046, 0.028), (0.025, 0.054), (0.034, 0.068)
            ], segments=10, cap_bottom=True, cap_top=True, mat=m["vial_violet"], parent=arm_pivot), subsurf=0, lump_amp=0.002, seed=166))
            arm_parts.append(sculpt_clay(add_prim("LeftCork", 'cylinder', loc=(-0.168, -0.214, -0.118), rot=(0.20, 0.22, 0), r1=0.020, r2=0.025, depth=0.032, segments=7, mat=m["cork"], parent=arm_pivot), subsurf=0, lump_amp=0.001, seed=167))
        join_objects(arm_parts, f"{name}Mesh")

    # Legs & Chunky Rounded Stop-Motion Leather Boots (smooth anatomical sole welt + upper + toe dome + brass buckle!)
    for side, name in [(-1, "LeftLeg"), (1, "RightLeg")]:
        leg_pivot = make_empty(name, (side * 0.155, 0.0, 0.34), parent=root)
        boot_yaw = side * -0.06
        sole_levels = [
            (-0.332, 0.96, 0.000),  # flat grounded bottom slightly tucked for clean bevel
            (-0.324, 1.04, 0.000),  # lower rounded welt edge
            (-0.298, 1.04, 0.000),  # full chunky sole welt wall
            (-0.288, 0.97, 0.000),  # snug upper lip tucking into boot leather
        ]
        upper_levels = [
            (-0.294, 0.95, 0.000),  # seated cleanly inside sole welt
            (-0.272, 0.99, 0.000),  # plump lower boot belly
            (-0.242, 0.92, 0.012),  # gentle instep taper
            (-0.214, 0.72, 0.042),  # rounds softly up into ankle shin
        ]
        leg_parts = [
            sculpt_clay(add_prim(f"{name}_Shin", 'cylinder', loc=(0, 0, -0.095), r1=0.090, r2=0.084, depth=0.32, segments=12, mat=m["leather_dark"], parent=leg_pivot), subsurf=0, lump_amp=0.003, seed=70 + side),
            sculpt_clay(add_prim(f"{name}_Cuff", 'torus', loc=(0, 0, -0.118), major=0.096, minor=0.024, major_seg=14, min_seg=5, mat=m["leather"], parent=leg_pivot), subsurf=0, lump_amp=0.003, seed=72 + side),
            # Smooth rounded anatomical dark-leather sole welt (zero sharp corners!)
            sculpt_clay(add_boot_shape(f"{name}_Sole", sole_levels, mat=m["leather_dark"], parent=leg_pivot, segs=20, cy=-0.068, half_len=0.142, yaw=boot_yaw), subsurf=0, lump_amp=0.0012, print_amp=0.0008, seed=76 + side),
            # Matching rounded boot upper nestled snugly inside the sole welt
            sculpt_clay(add_boot_shape(f"{name}_BootUpper", upper_levels, mat=m["leather"], parent=leg_pivot, segs=20, cy=-0.068, half_len=0.138, yaw=boot_yaw), subsurf=0, lump_amp=0.0025, seed=74 + side),
            # Soft rounded toe-cap dome strictly inside the rounded sole contour
            sculpt_clay(add_prim(f"{name}_Toe", 'sphere', loc=(side * 0.006, -0.138, -0.258), rot=(0, 0, boot_yaw), scale=(0.078, 0.066, 0.048), u_seg=10, v_seg=7, mat=m["leather"], parent=leg_pivot), subsurf=0, lump_amp=0.002, seed=75 + side),
            # Outer side brass boot buckle
            sculpt_clay(add_prim(f"{name}_Buckle", 'box', loc=(side * 0.088, -0.028, -0.222), rot=(0, 0, boot_yaw), size=(0.020, 0.040, 0.036), mat=m["brass"], parent=leg_pivot), bevel_width=0.004, bevel_segments=1, subsurf=0, lump_amp=0.0, seed=77 + side),
        ]
        join_objects(leg_parts, f"{name}Mesh")

    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)

    # Author crisp 12-fps stop-motion NLA clips (Idle, Walk, Throw) in Blender Z-up forward=-Y
    nodes = {
        "Torso": bpy.data.objects["Torso"],
        "Head": bpy.data.objects["Head"],
        "LeftArm": bpy.data.objects["LeftArm"],
        "RightArm": bpy.data.objects["RightArm"],
        "LeftLeg": bpy.data.objects["LeftLeg"],
        "RightLeg": bpy.data.objects["RightLeg"],
    }
    author_alchemist_animations(nodes)

    export_asset("alchemist", all_objs)


def _push_nla_clip(obj, clip_name, start_frame, end_frame, channels, interp='LINEAR'):
    """Create a Blender 5.2 slotted Action for one object and push it onto an NLA track named clip_name.
    channels: dict mapping (data_path, index) -> list of (frame, value) tuples.
    """
    obj.rotation_mode = 'XYZ'
    if obj.animation_data is None:
        obj.animation_data_create()
    act = bpy.data.actions.new(name=f"{clip_name}_{obj.name}")
    act.use_fake_user = False
    obj.animation_data.action = act
    for (data_path, idx), keys in channels.items():
        fc = act.fcurve_ensure_for_datablock(obj, data_path, index=idx)
        for frame, val in keys:
            kp = fc.keyframe_points.insert(frame, val, options={'FAST'})
            kp.interpolation = interp
        fc.update()
    slot = obj.animation_data.action_slot
    obj.animation_data.action = None

    track = obj.animation_data.nla_tracks.new()
    track.name = clip_name
    track.mute = False
    strip = track.strips.new(clip_name, start_frame, act)
    strip.action_frame_start = start_frame
    strip.action_frame_end = end_frame
    strip.frame_start = start_frame
    strip.frame_end = end_frame
    strip.blend_type = 'REPLACE'
    strip.extrapolation = 'NOTHING'
    if slot is not None and hasattr(strip, 'action_slot'):
        strip.action_slot = slot
    return track


def author_alchemist_animations(nodes):
    """Author Idle (1.0s), Walk (0.667s), and Throw (0.50s) clips at 24 fps for 12-fps claymation feel.
    Axis contract (Blender Z-up, forward = -Y):
      - Downward limbs (LeftArm, RightArm, LeftLeg, RightLeg): rx < 0 swings FORWARD (-Y), rx > 0 BACKWARD (+Y).
      - RightArm (+X side): ry < 0 flares OUTWARD away from torso/hat; LeftArm (-X side): ry > 0 flares OUTWARD.
      - Upright body (Torso, Head): rx > 0 pitches FORWARD (-Y); rz > 0 twists +X side (RightArm) BACKWARD (+Y).
    """
    scene = bpy.context.scene
    scene.render.fps = 24
    scene.render.fps_base = 1.0
    scene.frame_start = 0
    scene.frame_end = 24

    rest_loc = {name: tuple(obj.location) for name, obj in nodes.items()}
    rest_rot = {name: tuple(obj.rotation_euler) for name, obj in nodes.items()}

    def rot_ch(keys_xyz):
        return {
            ("rotation_euler", 0): [(f, v[0]) for f, v in keys_xyz],
            ("rotation_euler", 1): [(f, v[1]) for f, v in keys_xyz],
            ("rotation_euler", 2): [(f, v[2]) for f, v in keys_xyz],
        }

    def loc_z_ch(base_z, keys_dz):
        return {("location", 2): [(f, base_z + dz) for f, dz in keys_dz]}

    # 1) IDLE (frames 0..24 => 1.000s loop): gentle breathing bob, curious head tilt, flask sway
    idle = {
        "Torso": {
            **loc_z_ch(rest_loc["Torso"][2], [(0, 0.000), (6, 0.015), (12, 0.002), (18, 0.012), (24, 0.000)]),
            **rot_ch([(0, (0.0, 0.0, 0.0)), (6, (0.025, 0.012, -0.020)), (12, (0.004, 0.0, 0.004)), (18, (0.020, -0.012, 0.020)), (24, (0.0, 0.0, 0.0))]),
        },
        "Head": rot_ch([
            (0, (0.0, 0.0, 0.0)),
            (6, (-0.032, 0.042, 0.048)),
            (12, (0.006, 0.0, -0.008)),
            (18, (0.022, -0.038, -0.042)),
            (24, (0.0, 0.0, 0.0)),
        ]),
        "RightArm": rot_ch([
            (0, (0.0, 0.0, 0.0)),
            (6, (-0.065, -0.030, 0.0)),
            (12, (0.010, -0.008, 0.0)),
            (18, (0.032, -0.022, 0.0)),
            (24, (0.0, 0.0, 0.0)),
        ]),
        "LeftArm": rot_ch([
            (0, (0.0, 0.0, 0.0)),
            (6, (0.045, 0.025, 0.0)),
            (12, (-0.008, 0.008, 0.0)),
            (18, (-0.052, 0.020, 0.0)),
            (24, (0.0, 0.0, 0.0)),
        ]),
        "LeftLeg": rot_ch([(0, (0.0, 0.0, 0.0)), (24, (0.0, 0.0, 0.0))]),
        "RightLeg": rot_ch([(0, (0.0, 0.0, 0.0)), (24, (0.0, 0.0, 0.0))]),
    }

    # 2) WALK (frames 0..16 => 0.667s loop): bouncy 12-fps stride, opposite arm/leg swing
    # LeftLeg forward (rx < 0) pairs with RightArm forward (rx < 0) and Torso rz < 0
    walk = {
        "Torso": {
            **loc_z_ch(rest_loc["Torso"][2], [
                (0, 0.006), (2, -0.004), (4, 0.030), (6, 0.020),
                (8, 0.006), (10, -0.004), (12, 0.030), (14, 0.020),
                (16, 0.006),
            ]),
            **rot_ch([
                (0,  (0.085, -0.042, -0.115)),
                (2,  (0.105, -0.025, -0.072)),
                (4,  (0.050,  0.000,  0.000)),
                (6,  (0.072,  0.028,  0.070)),
                (8,  (0.085,  0.042,  0.115)),
                (10, (0.105,  0.025,  0.072)),
                (12, (0.050,  0.000,  0.000)),
                (14, (0.072, -0.028, -0.070)),
                (16, (0.085, -0.042, -0.115)),
            ]),
        },
        "Head": rot_ch([
            (0,  (-0.045,  0.038,  0.092)),
            (2,  ( 0.032,  0.022,  0.056)),
            (4,  (-0.062,  0.000,  0.000)),
            (6,  (-0.028, -0.022, -0.054)),
            (8,  (-0.045, -0.038, -0.092)),
            (10, ( 0.032, -0.022, -0.056)),
            (12, (-0.062,  0.000,  0.000)),
            (14, (-0.028,  0.022,  0.054)),
            (16, (-0.045,  0.038,  0.092)),
        ]),
        "LeftLeg": rot_ch([
            (0,  (-0.44, 0.0, 0.0)),
            (2,  (-0.26, 0.0, 0.0)),
            (4,  ( 0.06, 0.0, 0.0)),
            (6,  ( 0.22, 0.0, 0.0)),
            (8,  ( 0.28, 0.0, 0.0)),
            (10, ( 0.16, 0.0, 0.0)),
            (12, (-0.06, 0.0, 0.0)),
            (14, (-0.28, 0.0, 0.0)),
            (16, (-0.44, 0.0, 0.0)),
        ]),
        "RightLeg": rot_ch([
            (0,  ( 0.28, 0.0, 0.0)),
            (2,  ( 0.16, 0.0, 0.0)),
            (4,  (-0.06, 0.0, 0.0)),
            (6,  (-0.28, 0.0, 0.0)),
            (8,  (-0.44, 0.0, 0.0)),
            (10, (-0.26, 0.0, 0.0)),
            (12, ( 0.06, 0.0, 0.0)),
            (14, ( 0.22, 0.0, 0.0)),
            (16, ( 0.28, 0.0, 0.0)),
        ]),
        "RightArm": rot_ch([
            (0,  (-0.48, -0.07, 0.0)),
            (2,  (-0.28, -0.05, 0.0)),
            (4,  ( 0.06, -0.04, 0.0)),
            (6,  ( 0.26, -0.05, 0.0)),
            (8,  ( 0.38, -0.07, 0.0)),
            (10, ( 0.20, -0.05, 0.0)),
            (12, (-0.08, -0.04, 0.0)),
            (14, (-0.30, -0.05, 0.0)),
            (16, (-0.48, -0.07, 0.0)),
        ]),
        "LeftArm": rot_ch([
            (0,  ( 0.38, 0.07, 0.0)),
            (2,  ( 0.20, 0.05, 0.0)),
            (4,  (-0.08, 0.04, 0.0)),
            (6,  (-0.30, 0.05, 0.0)),
            (8,  (-0.48, 0.07, 0.0)),
            (10, (-0.28, 0.05, 0.0)),
            (12, ( 0.06, 0.04, 0.0)),
            (14, ( 0.26, 0.05, 0.0)),
            (16, ( 0.38, 0.07, 0.0)),
        ]),
    }

    # 3) THROW (frames 0..12 => 0.500s one-shot): 3-beat overhand arc!
    # RightArm sweeps continuously 0 -> +2.85 (cocked high behind shoulder) -> +3.95 (overhead)
    # -> +4.85 (high front release) -> +5.48 (follow-through extended) -> +2*pi (back to rest quaternion)
    throw = {
        "Torso": {
            **loc_z_ch(rest_loc["Torso"][2], [
                (0, 0.000), (2, 0.010), (4, 0.020), (5, 0.024),
                (6, 0.010), (7, -0.008), (9, 0.000), (12, 0.000),
            ]),
            **rot_ch([
                (0,  ( 0.00,  0.00,  0.00)),
                (2,  (-0.06,  0.03,  0.26)),
                (4,  (-0.14,  0.06,  0.44)),
                (5,  (-0.02,  0.02,  0.10)),
                (6,  ( 0.16, -0.04, -0.28)),
                (7,  ( 0.24, -0.06, -0.40)),
                (9,  ( 0.14, -0.03, -0.24)),
                (12, ( 0.00,  0.00,  0.00)),
            ]),
        },
        "Head": rot_ch([
            (0,  ( 0.00,  0.00,  0.00)),
            (2,  ( 0.05, -0.02, -0.22)),
            (4,  ( 0.10, -0.04, -0.38)),
            (5,  ( 0.04, -0.02, -0.08)),
            (6,  (-0.10,  0.03,  0.24)),
            (7,  (-0.16,  0.05,  0.34)),
            (9,  (-0.09,  0.02,  0.20)),
            (12, ( 0.00,  0.00,  0.00)),
        ]),
        "RightArm": rot_ch([
            (0,  (0.00,  0.00, 0.00)),
            (2,  (1.15, -0.22, 0.00)),
            (4,  (2.85, -0.38, 0.00)),
            (5,  (3.95, -0.32, 0.00)),
            (6,  (4.85, -0.18, 0.00)),
            (7,  (5.48, -0.06, 0.00)),
            (9,  (5.65, -0.05, 0.00)),
            (12, (2.0 * math.pi, 0.00, 0.00)),
        ]),
        "LeftArm": rot_ch([
            (0,  ( 0.00, 0.00, 0.00)),
            (2,  (-0.40, 0.12, 0.00)),
            (4,  (-0.82, 0.16, 0.00)),
            (5,  (-0.34, 0.22, 0.00)),
            (6,  ( 0.26, 0.26, 0.00)),
            (7,  ( 0.48, 0.18, 0.00)),
            (9,  ( 0.26, 0.10, 0.00)),
            (12, ( 0.00, 0.00, 0.00)),
        ]),
        "LeftLeg": rot_ch([
            (0,  ( 0.00, 0.0, 0.0)),
            (2,  (-0.16, 0.0, 0.0)),
            (4,  (-0.26, 0.0, 0.0)),
            (5,  (-0.32, 0.0, 0.0)),
            (6,  (-0.30, 0.0, 0.0)),
            (7,  (-0.24, 0.0, 0.0)),
            (9,  (-0.12, 0.0, 0.0)),
            (12, ( 0.00, 0.0, 0.0)),
        ]),
        "RightLeg": rot_ch([
            (0,  (0.00, 0.0, 0.0)),
            (2,  (0.14, 0.0, 0.0)),
            (4,  (0.22, 0.0, 0.0)),
            (5,  (0.26, 0.0, 0.0)),
            (6,  (0.24, 0.0, 0.0)),
            (7,  (0.20, 0.0, 0.0)),
            (9,  (0.10, 0.0, 0.0)),
            (12, (0.00, 0.0, 0.0)),
        ]),
    }

    for clip_name, start_f, end_f, data, interp in [
        ("Idle", 0, 24, idle, 'BEZIER'),
        ("Walk", 0, 16, walk, 'LINEAR'),
        ("Throw", 0, 12, throw, 'LINEAR'),
    ]:
        for name, ch in data.items():
            _push_nla_clip(nodes[name], clip_name, start_f, end_f, ch, interp=interp)

    # Restore exact grounded rest pose with no active action overwriting NLA tracks
    for name, obj in nodes.items():
        obj.animation_data.action = None
        obj.location = Vector(rest_loc[name])
        obj.rotation_euler = Euler(rest_rot[name], 'XYZ')
        obj.scale = Vector((1.0, 1.0, 1.0))
    scene.frame_set(0)
    bpy.context.view_layer.update()


def add_boot_shape(name, z_levels, mat=None, parent=None, segs=20, cy=-0.068, half_len=0.142, yaw=0.0):
    """Build a smoothly rounded anatomical stop-motion clay boot footprint (zero sharp box corners).
    z_levels: list of (z, xy_scale, y_shift) tuples from bottom to top.
    """
    mesh = bpy.data.meshes.new(name + "_mesh")
    bm = bmesh.new()
    rings = []
    for z, xy_s, y_shift in z_levels:
        ring = []
        for i in range(segs):
            a = 2.0 * math.pi * i / segs
            cs, sn = math.cos(a), math.sin(a)
            # Soft rounded stadium curve (avoids pointy ellipse ends & sharp box corners)
            sc = math.copysign(abs(cs) ** 0.86, cs)
            ss = math.copysign(abs(sn) ** 0.86, sn)
            # Front toe (-Y, sn < 0) slightly wider; subtle mid-foot arch; cozy rounded heel (+Y)
            arch_pinch = math.exp(-((sn - 0.18) / 0.38) ** 2)
            rx = (0.082 + 0.013 * (-sn) - 0.008 * arch_pinch) * xy_s
            y = cy + y_shift + (half_len * ss) * xy_s
            x = rx * sc
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)

    for k in range(len(rings) - 1):
        r0, r1 = rings[k], rings[k + 1]
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])

    if abs(yaw) > 1e-5:
        bmesh.ops.transform(bm, matrix=Matrix.Rotation(yaw, 4, 'Z'), verts=bm.verts)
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


def add_goblin_ear(name, side, base_loc, skin_mat, dark_mat, scale=1.0, droop=0.0, length=0.30, seed=100, parent=None):
    """Organic sculpted curved goblin bat-ear with pinched hollow groove and crooked tapered tip."""
    bx, by, bz = base_loc
    # Sweep outward (side * +X), slightly back (+Y), upward then gently drooping at tip
    spine = [
        (bx,                 by + 0.000 * scale, bz + 0.000 * scale, 0.036 * scale, 0.068 * scale),
        (bx + side * 0.08 * scale, by + 0.025 * scale, bz + 0.032 * scale, 0.030 * scale, 0.072 * scale),
        (bx + side * (length * 0.56) * scale, by + 0.050 * scale, bz + (0.062 - droop * 0.02) * scale, 0.022 * scale, 0.054 * scale),
        (bx + side * (length * 0.84) * scale, by + 0.070 * scale, bz + (0.075 - droop * 0.05) * scale, 0.015 * scale, 0.032 * scale),
        (bx + side * length * scale,          by + 0.086 * scale, bz + (0.068 - droop * 0.08) * scale, 0.007 * scale, 0.011 * scale),
    ]
    ear = sculpt_clay(
        add_curved_loft(name, spine, segments=10, mat=skin_mat, parent=parent, wave_amp=0.06, wave_freq=2, wave_phase=side * 0.8),
        subsurf=0, lump_amp=0.005 * scale, lump_freq=8.5, print_amp=0.002 * scale, seed=seed,
    )
    # Recessed inner ear hollow facing forward-outward
    hollow_spine = [
        (bx + side * 0.035 * scale, by - 0.016 * scale, bz + 0.012 * scale, 0.014 * scale, 0.036 * scale),
        (bx + side * (length * 0.42) * scale, by + 0.014 * scale, bz + (0.044 - droop * 0.01) * scale, 0.012 * scale, 0.034 * scale),
        (bx + side * (length * 0.72) * scale, by + 0.038 * scale, bz + (0.056 - droop * 0.04) * scale, 0.007 * scale, 0.016 * scale),
    ]
    hollow = sculpt_clay(
        add_curved_loft(f"{name}_Hollow", hollow_spine, segments=7, mat=dark_mat, parent=parent),
        subsurf=0, lump_amp=0.002 * scale, seed=seed + 3,
    )
    return [ear, hollow]


def add_goblin_arm_limb(name, shld, elbow, hand, r_shld, r_elbow, r_wrist, mat, parent, seed=100, shoulder_cap=True):
    """Curved organic clay arm lofted from shoulder -> elbow bump -> muscular forearm -> wrist."""
    shld = Vector(shld)
    elbow = Vector(elbow)
    hand = Vector(hand)
    upper_mid = shld.lerp(elbow, 0.48)
    fore_mid = elbow.lerp(hand, 0.46)
    wrist = elbow.lerp(hand, 0.88)
    spine = [
        (shld.x, shld.y, shld.z, r_shld, r_shld * 0.96),
        (upper_mid.x, upper_mid.y, upper_mid.z, r_shld * 0.88, r_shld * 0.92),
        (elbow.x, elbow.y, elbow.z, r_elbow, r_elbow * 0.96),
        (fore_mid.x, fore_mid.y, fore_mid.z, r_elbow * 1.02, r_elbow * 0.92),
        (wrist.x, wrist.y, wrist.z, r_wrist, r_wrist * 0.90),
    ]
    parts = [
        sculpt_clay(
            add_curved_loft(name, spine, segments=10, mat=mat, parent=parent, wave_amp=0.04, wave_freq=2, wave_phase=seed * 0.3),
            subsurf=0, lump_amp=0.004 * (r_shld / 0.06), lump_freq=9.0, print_amp=0.0015, seed=seed,
        )
    ]
    if shoulder_cap:
        parts.append(sculpt_clay(
            add_prim(f"{name}_ShldCap", 'sphere', loc=tuple(shld), radius=r_shld * 1.06, u_seg=10, v_seg=7, mat=mat, parent=parent),
            subsurf=0, lump_amp=0.003 * (r_shld / 0.06), seed=seed + 1,
        ))
    return parts


def add_goblin_hand(name, side, palm_loc, fwd_dir, mat, palm_mat=None, claw_mat=None, scale=1.0, pose='open', seed=100, parent=None):
    """Chunky stop-motion clay goblin hand with palm, opposable thumb, and 3 sculpted fingers."""
    palm_loc = Vector(palm_loc)
    fwd = Vector(fwd_dir).normalized()
    up_ref = Vector((0, 0, 1)) if abs(fwd.z) < 0.85 else Vector((1, 0, 0))
    right = fwd.cross(up_ref).normalized()
    up = right.cross(fwd).normalized()
    palm_m = palm_mat or mat
    parts = []

    if pose == 'fist':
        palm_r = 0.072 * scale
        parts.append(sculpt_clay(
            add_prim(f"{name}_Palm", 'sphere', loc=tuple(palm_loc), scale=(palm_r * 1.06, palm_r * 0.92, palm_r * 0.96), u_seg=10, v_seg=8, mat=palm_m, parent=parent),
            subsurf=0, lump_amp=0.004 * scale, seed=seed,
        ))
        # 3 chunky curled knuckle ridges across front face
        for fi, off in enumerate((-0.036, 0.0, 0.036)):
            k_pos = palm_loc + right * (off * scale) + fwd * (0.044 * scale) - up * (0.006 * scale)
            parts.append(sculpt_clay(
                add_prim(f"{name}_Knk{fi}", 'sphere', loc=tuple(k_pos), scale=(0.024 * scale, 0.030 * scale, 0.028 * scale), u_seg=7, v_seg=5, mat=palm_m, parent=parent),
                subsurf=0, lump_amp=0.002 * scale, seed=seed + 2 + fi,
            ))
        # Thumb tucked firmly across curled fingers
        t_pos = palm_loc - right * (side * 0.034 * scale) + fwd * (0.056 * scale) + up * (0.018 * scale)
        parts.append(sculpt_clay(
            add_prim(f"{name}_Thumb", 'sphere', loc=tuple(t_pos), scale=(0.036 * scale, 0.022 * scale, 0.022 * scale), u_seg=7, v_seg=5, mat=palm_m, parent=parent),
            subsurf=0, lump_amp=0.002 * scale, seed=seed + 6,
        ))
    elif pose == 'grip':
        palm_r = 0.050 * scale
        parts.append(sculpt_clay(
            add_prim(f"{name}_Palm", 'sphere', loc=tuple(palm_loc), scale=(palm_r * 0.96, palm_r * 1.04, palm_r * 0.92), u_seg=9, v_seg=7, mat=palm_m, parent=parent),
            subsurf=0, lump_amp=0.003 * scale, seed=seed,
        ))
        # 3 curled fingers wrapping around grip
        for fi, off in enumerate((-0.026, 0.0, 0.026)):
            f_pos = palm_loc + fwd * (0.038 * scale) + up * (off * scale)
            parts.append(sculpt_clay(
                add_prim(f"{name}_Fg{fi}", 'sphere', loc=tuple(f_pos), scale=(0.022 * scale, 0.017 * scale, 0.016 * scale), u_seg=7, v_seg=5, mat=palm_m, parent=parent),
                subsurf=0, lump_amp=0.002 * scale, seed=seed + 2 + fi,
            ))
        # Thumb wrapping opposite side
        t_pos = palm_loc + up * (0.036 * scale) - right * (side * 0.022 * scale) + fwd * (0.014 * scale)
        parts.append(sculpt_clay(
            add_prim(f"{name}_Thumb", 'sphere', loc=tuple(t_pos), scale=(0.022 * scale, 0.018 * scale, 0.018 * scale), u_seg=7, v_seg=5, mat=palm_m, parent=parent),
            subsurf=0, lump_amp=0.002 * scale, seed=seed + 6,
        ))
    else:  # 'open' grabbing claw pose
        palm_r = 0.048 * scale
        parts.append(sculpt_clay(
            add_prim(f"{name}_Palm", 'sphere', loc=tuple(palm_loc), scale=(palm_r * 0.94, palm_r * 1.06, palm_r * 0.80), u_seg=9, v_seg=7, mat=palm_m, parent=parent),
            subsurf=0, lump_amp=0.003 * scale, seed=seed,
        ))
        for fi, off in enumerate((-0.027, 0.0, 0.027)):
            f_base = palm_loc + fwd * (0.032 * scale) + right * (off * scale) - up * (0.004 * scale)
            f_tip = f_base + fwd * (0.036 * scale) - up * (0.018 * scale)
            f_mid = (f_base + f_tip) * 0.5
            f_rot = tuple((f_tip - f_base).to_track_quat('Z', 'Y').to_euler('XYZ'))
            parts.append(sculpt_clay(
                add_prim(f"{name}_Fg{fi}", 'cylinder', loc=tuple(f_mid), rot=f_rot, r1=0.014 * scale, r2=0.009 * scale, depth=0.046 * scale, segments=6, mat=palm_m, parent=parent),
                subsurf=0, lump_amp=0.001 * scale, seed=seed + 2 + fi,
            ))
            if claw_mat:
                parts.append(sculpt_clay(
                    add_prim(f"{name}_Claw{fi}", 'cylinder', loc=tuple(f_tip), rot=f_rot, r1=0.008 * scale, r2=0.002 * scale, depth=0.016 * scale, segments=5, mat=claw_mat, parent=parent),
                    subsurf=0, lump_amp=0.0, seed=seed + 10 + fi,
                ))
        t_base = palm_loc - right * (side * 0.034 * scale) + fwd * (0.012 * scale) + up * (0.012 * scale)
        t_tip = t_base - right * (side * 0.022 * scale) + fwd * (0.026 * scale)
        t_rot = tuple((t_tip - t_base).to_track_quat('Z', 'Y').to_euler('XYZ'))
        parts.append(sculpt_clay(
            add_prim(f"{name}_Thumb", 'cylinder', loc=tuple((t_base + t_tip) * 0.5), rot=t_rot, r1=0.015 * scale, r2=0.010 * scale, depth=0.040 * scale, segments=6, mat=palm_m, parent=parent),
            subsurf=0, lump_amp=0.001 * scale, seed=seed + 6,
        ))
    return parts


def add_goblin_leg_limb(name, hip, knee, ankle, r_hip, r_knee, r_ankle, mat, parent, seed=100):
    """Curved bent goblin thigh -> bulbous knee -> tapered calf."""
    hip = Vector(hip)
    knee = Vector(knee)
    ankle = Vector(ankle)
    t_mid = hip.lerp(knee, 0.5)
    c_mid = knee.lerp(ankle, 0.5)
    spine = [
        (hip.x, hip.y, hip.z, r_hip, r_hip * 1.04),
        (t_mid.x, t_mid.y, t_mid.z, r_hip * 0.94, r_hip * 0.98),
        (knee.x, knee.y, knee.z, r_knee, r_knee * 1.08),
        (c_mid.x, c_mid.y, c_mid.z, r_knee * 0.88, r_knee * 0.92),
        (ankle.x, ankle.y, ankle.z, r_ankle, r_ankle * 0.98),
    ]
    return [
        sculpt_clay(
            add_curved_loft(name, spine, segments=10, mat=mat, parent=parent, wave_amp=0.03, wave_freq=2, wave_phase=seed * 0.25),
            subsurf=0, lump_amp=0.004 * (r_hip / 0.075), lump_freq=8.5, print_amp=0.0015, seed=seed,
        )
    ]


def add_goblin_foot(name, side, ankle_z, bottom_z, foot_mat, toe_mat, claw_mat, scale=1.0, seed=100, parent=None):
    """Flat-soled bare anatomical goblin foot with rounded heel/instep and 3 splayed clawed toes."""
    h = max(0.06, ankle_z - bottom_z)
    pad_levels = [
        (bottom_z + 0.000, 0.96, 0.000),
        (bottom_z + h * 0.18, 1.04, 0.000),
        (bottom_z + h * 0.52, 0.98, 0.008 * scale),
        (bottom_z + h * 0.88, 0.72, 0.036 * scale),
    ]
    parts = [
        sculpt_clay(
            add_boot_shape(f"{name}_Pad", pad_levels, mat=foot_mat, parent=parent, segs=16, cy=-0.056 * scale, half_len=0.118 * scale, yaw=side * -0.10),
            subsurf=0, lump_amp=0.003 * scale, print_amp=0.0012 * scale, seed=seed,
        )
    ]
    # 3 distinct chunky splayed clay toes + tiny dark claws flush at bottom
    toe_specs = [
        (-side * 0.044 * scale, -0.162 * scale, 0.031 * scale, 0.048 * scale, -side * 0.16),
        ( 0.000 * scale,        -0.175 * scale, 0.033 * scale, 0.052 * scale,  0.00),
        ( side * 0.046 * scale, -0.156 * scale, 0.028 * scale, 0.044 * scale,  side * 0.22),
    ]
    for ti, (tx, ty, tr, tlen, tyaw) in enumerate(toe_specs):
        tz = bottom_z + tr * 0.78
        parts.append(sculpt_clay(
            add_prim(f"{name}_Toe{ti}", 'sphere', loc=(tx, ty, tz), rot=(0.0, 0.0, tyaw), scale=(tr, tlen, tr * 0.78), u_seg=8, v_seg=6, mat=toe_mat, parent=parent),
            subsurf=0, lump_amp=0.002 * scale, seed=seed + 4 + ti,
        ))
        parts.append(sculpt_clay(
            add_prim(f"{name}_Claw{ti}", 'cylinder', loc=(tx + math.sin(tyaw) * -0.008 * scale, ty - tlen * 0.88, bottom_z + 0.015 * scale), rot=(1.32, 0.0, tyaw), r1=0.012 * scale, r2=0.003 * scale, depth=0.030 * scale, segments=6, mat=claw_mat, parent=parent),
            subsurf=0, lump_amp=0.0, seed=seed + 10 + ti,
        ))
    return parts


def add_goblin_head(head, m, skin_mat, scale=1.0, seed=100, goggles=False, archetype='grunt'):
    """Expressive hand-sculpted clay goblin head with cheekbones, jaw, lids, hooked nose, lip rims & varied teeth."""
    parts = []
    # Cranium + prominent hunched occiput
    parts.append(sculpt_clay(
        add_prim("GSkull", 'sphere', loc=(0, 0.005 * scale, 0.165 * scale), scale=(0.188 * scale, 0.186 * scale, 0.168 * scale), u_seg=16, v_seg=12, mat=skin_mat, parent=head),
        subsurf=0, lump_amp=0.009 * scale, lump_freq=6.8, print_amp=0.002 * scale, seed=seed,
    ))
    # Sculpted jaw & chin (heavier underbite on Brute, narrower mischievous grin on Bomber)
    jaw_w = 0.168 if archetype == 'brute' else (0.146 if archetype == 'bomber' else 0.156)
    jaw_y = -0.072 if archetype == 'brute' else -0.056
    parts.append(sculpt_clay(
        add_prim("GJaw", 'sphere', loc=(0, jaw_y * scale, 0.068 * scale), scale=(jaw_w * scale, 0.132 * scale, 0.078 * scale), u_seg=14, v_seg=9, mat=skin_mat, parent=head),
        subsurf=0, lump_amp=0.006 * scale, lump_freq=7.2, seed=seed + 1,
    ))
    # Subtle sculpted cheekbones melting smoothly into the skull (zero bubble seam!)
    for s in (-1, 1):
        parts.append(sculpt_clay(
            add_prim(f"GCheek_{s}", 'sphere', loc=(s * 0.094 * scale, -0.088 * scale, 0.120 * scale), rot=(0.0, 0.0, s * -0.28), scale=(0.048 * scale, 0.036 * scale, 0.028 * scale), u_seg=10, v_seg=7, mat=skin_mat, parent=head),
            subsurf=0, lump_amp=0.0018 * scale, seed=seed + 4 + s,
        ))

    # Curved organic bat-ears with inner dark hollows
    ear_droop = 0.45 if archetype == 'bomber' else (0.25 if archetype == 'brute' else 0.15)
    ear_len = 0.31 if archetype == 'bomber' else (0.27 if archetype == 'brute' else 0.30)
    for s in (-1, 1):
        parts.extend(add_goblin_ear(
            f"GEar_{s}", s, (s * 0.165 * scale, 0.008 * scale, 0.175 * scale),
            skin_mat, m["goblin_dark"], scale=scale, droop=ear_droop + (0.12 if s == 1 else 0.0),
            length=ear_len, seed=seed + 20 + s * 5, parent=head,
        ))

    # Hooked bumpy clay goblin nose (curved lofted bridge -> bulbous drooping tip + nostrils)
    nose_droop = 0.045 if archetype == 'bomber' else (0.018 if archetype == 'brute' else 0.030)
    nose_spine = [
        (0.0, -0.145 * scale, 0.205 * scale, 0.034 * scale, 0.028 * scale),
        (0.0, -0.198 * scale, 0.172 * scale, 0.038 * scale, 0.032 * scale),
        (0.0, -0.242 * scale, (0.140 - nose_droop * 0.5) * scale, 0.042 * scale, 0.034 * scale),
        (0.0, -0.264 * scale, (0.118 - nose_droop) * scale, 0.024 * scale, 0.022 * scale),
    ]
    parts.append(sculpt_clay(
        add_curved_loft("GNose", nose_spine, segments=10, mat=m["goblin_light"], parent=head),
        subsurf=0, lump_amp=0.004 * scale, lump_freq=11.0, seed=seed + 30,
    ))
    for s in (-1, 1):
        parts.append(sculpt_clay(
            add_prim(f"GNostril_{s}", 'sphere', loc=(s * 0.036 * scale, -0.208 * scale, (0.132 - nose_droop * 0.3) * scale), scale=(0.022 * scale, 0.022 * scale, 0.018 * scale), u_seg=7, v_seg=5, mat=skin_mat, parent=head),
            subsurf=0, lump_amp=0.002 * scale, seed=seed + 32 + s,
        ))

    # Recessed dark sockets, glossy amber bead eyes, dark pupils, upper & lower clay eyelids, expressive furrowed brows
    brow_tilt = 0.42 if archetype == 'brute' else (0.34 if archetype == 'grunt' else 0.22)
    for s in (-1, 1):
        ex = s * 0.076 * scale
        parts.append(sculpt_clay(
            add_prim(f"GSocket_{s}", 'sphere', loc=(ex, -0.136 * scale, 0.186 * scale), scale=(0.056 * scale, 0.042 * scale, 0.048 * scale), u_seg=10, v_seg=7, mat=m["goblin_dark"], parent=head),
            subsurf=0, lump_amp=0.002 * scale, seed=seed + 40 + s,
        ))
        parts.append(sculpt_clay(
            add_prim(f"GEye_{s}", 'sphere', loc=(ex, -0.156 * scale, 0.184 * scale), radius=0.034 * scale, u_seg=10, v_seg=8, mat=m["eye_amber"], parent=head),
            subsurf=0, lump_amp=0.0, seed=seed + 42,
        ))
        parts.append(sculpt_clay(
            add_prim(f"GPupil_{s}", 'sphere', loc=(ex, -0.182 * scale, 0.182 * scale), radius=0.018 * scale, u_seg=8, v_seg=6, mat=m["eye_black"], parent=head),
            subsurf=0, lump_amp=0.0, seed=seed + 43,
        ))
        # Upper eyelid slanted angrily inward + soft lower lid
        lid_spine = [
            (ex - s * 0.038 * scale, -0.172 * scale, 0.194 * scale, 0.015 * scale, 0.014 * scale),
            (ex,                     -0.184 * scale, 0.212 * scale, 0.017 * scale, 0.014 * scale),
            (ex + s * 0.038 * scale, -0.168 * scale, 0.208 * scale, 0.015 * scale, 0.013 * scale),
        ]
        parts.append(sculpt_clay(
            add_curved_loft(f"GUpLid_{s}", lid_spine, segments=8, mat=skin_mat, parent=head),
            subsurf=0, lump_amp=0.002 * scale, seed=seed + 45 + s,
        ))
        low_spine = [
            (ex - s * 0.034 * scale, -0.172 * scale, 0.160 * scale, 0.011 * scale, 0.010 * scale),
            (ex,                     -0.181 * scale, 0.154 * scale, 0.013 * scale, 0.010 * scale),
            (ex + s * 0.034 * scale, -0.166 * scale, 0.160 * scale, 0.011 * scale, 0.010 * scale),
        ]
        parts.append(sculpt_clay(
            add_curved_loft(f"GLowLid_{s}", low_spine, segments=8, mat=m["lip_dark"], parent=head),
            subsurf=0, lump_amp=0.0015 * scale, seed=seed + 48 + s,
        ))
        # Thick sculpted furrowed brow ridge following skull curve
        brow_spine = [
            (s * 0.014 * scale, -0.178 * scale, (0.214 - (brow_tilt - 0.25) * 0.04) * scale, 0.022 * scale, 0.020 * scale),
            (s * 0.072 * scale, -0.178 * scale, 0.236 * scale, 0.026 * scale, 0.022 * scale),
            (s * 0.132 * scale, -0.148 * scale, 0.228 * scale, 0.022 * scale, 0.019 * scale),
        ]
        parts.append(sculpt_clay(
            add_curved_loft(f"GBrow_{s}", brow_spine, segments=8, mat=skin_mat, parent=head),
            subsurf=0, lump_amp=0.003 * scale, seed=seed + 52 + s,
        ))

    # Curved dark mouth recess + upper/lower sculpted lip rims
    m_w = 0.095 if archetype == 'brute' else (0.092 if archetype == 'bomber' else 0.088)
    m_curve = 0.016 if archetype == 'bomber' else (-0.012 if archetype == 'brute' else -0.006)
    mouth_z = 0.068
    mouth_spine = [
        (-m_w * scale, -0.134 * scale, (mouth_z + m_curve) * scale, 0.018 * scale, 0.022 * scale),
        (-m_w * 0.45 * scale, -0.168 * scale, (mouth_z - 0.005) * scale, 0.024 * scale, 0.028 * scale),
        (0.0, -0.176 * scale, (mouth_z - 0.008) * scale, 0.026 * scale, 0.030 * scale),
        (m_w * 0.45 * scale, -0.168 * scale, (mouth_z - 0.005) * scale, 0.024 * scale, 0.028 * scale),
        (m_w * scale, -0.134 * scale, (mouth_z + m_curve) * scale, 0.018 * scale, 0.022 * scale),
    ]
    parts.append(sculpt_clay(
        add_curved_loft("GMouth", mouth_spine, segments=8, mat=m["mouth_dark"], parent=head),
        subsurf=0, lump_amp=0.0015 * scale, seed=seed + 60,
    ))
    up_lip = [(p[0], p[1] - 0.012 * scale, p[2] + 0.022 * scale, 0.014 * scale, 0.012 * scale) for p in mouth_spine]
    lo_lip = [(p[0], p[1] - 0.014 * scale, p[2] - 0.020 * scale, 0.015 * scale, 0.013 * scale) for p in mouth_spine]
    parts.append(sculpt_clay(add_curved_loft("GUpLip", up_lip, segments=7, mat=m["lip_dark"], parent=head), subsurf=0, lump_amp=0.002 * scale, seed=seed + 61))
    parts.append(sculpt_clay(add_curved_loft("GLoLip", lo_lip, segments=7, mat=m["lip_dark"], parent=head), subsurf=0, lump_amp=0.002 * scale, seed=seed + 62))

    # Jagged varied teeth & corner fangs / Brute tusks
    if archetype == 'grunt':
        # Ferocious wide snarl: 4 lower + 3 upper jagged teeth + twin corner fangs
        for i, (tx, tz, r1, h_t, tilt) in enumerate([
            (-0.062, 0.064, 0.013, 0.032, -0.18),
            (-0.026, 0.056, 0.011, 0.022,  0.00),
            ( 0.018, 0.056, 0.011, 0.022,  0.04),
            ( 0.060, 0.064, 0.013, 0.034,  0.16),
        ]):
            parts.append(sculpt_clay(add_prim(f"GToothL_{i}", 'cylinder', loc=(tx * scale, -0.188 * scale, tz * scale), rot=(-0.18, tilt, 0), r1=r1 * scale, r2=0.004 * scale, depth=h_t * scale, segments=6, mat=m["tooth"], parent=head), subsurf=0, lump_amp=0.0, seed=seed + 70 + i))
        for i, (tx, tz, r1, h_t) in enumerate([
            (-0.044, 0.080, 0.011, 0.024),
            ( 0.000, 0.082, 0.010, 0.020),
            ( 0.044, 0.080, 0.011, 0.024),
        ]):
            parts.append(sculpt_clay(add_prim(f"GToothU_{i}", 'cylinder', loc=(tx * scale, -0.186 * scale, tz * scale), rot=(math.pi + 0.14, 0, 0), r1=r1 * scale, r2=0.004 * scale, depth=h_t * scale, segments=6, mat=m["tooth"], parent=head), subsurf=0, lump_amp=0.0, seed=seed + 76 + i))
    elif archetype == 'bomber':
        # Manic crooked grin: 6 jagged teeth tilted along upward grin
        for i, tx in enumerate([-0.068, -0.042, -0.015, 0.014, 0.042, 0.068]):
            rise = abs(tx) * 0.14
            is_upper = (i % 2 == 0)
            tz = (0.074 if is_upper else 0.056) + rise
            rot_x = math.pi + 0.14 if is_upper else -0.18
            parts.append(sculpt_clay(add_prim(f"GTooth_{i}", 'cylinder', loc=(tx * scale, -0.188 * scale, tz * scale), rot=(rot_x, tx * 2.2, 0), r1=0.010 * scale, r2=0.003 * scale, depth=0.024 * scale, segments=6, mat=m["tooth"], parent=head), subsurf=0, lump_amp=0.0, seed=seed + 70 + i))
    else:
        # Brute grim scowl: small middle teeth (big curved tusks added on build_goblin_brute!)
        for i, tx in enumerate([-0.030, 0.000, 0.030]):
            parts.append(sculpt_clay(add_prim(f"GToothM_{i}", 'cylinder', loc=(tx * scale, -0.194 * scale, 0.058 * scale), rot=(-0.15, 0, 0), r1=0.012 * scale, r2=0.005 * scale, depth=0.022 * scale, segments=6, mat=m["tooth"], parent=head), subsurf=0, lump_amp=0.0, seed=seed + 70 + i))

    return parts


def add_tattered_loincloth(torso, m, skin_mat, scale=1.0, seed=500, buckle_mat=None, belt_r=0.188, belt_z=0.125, belt_minor=0.024):
    """Sculpted pelvis cap + thick weathered belt + forged buckle + 8 layered splayed leather rags."""
    parts = [
        sculpt_clay(add_prim(f"GPelvis_{seed}", 'sphere', loc=(0, 0.0, 0.06 * scale), scale=(0.18 * scale, 0.165 * scale, 0.125 * scale), u_seg=12, v_seg=8, mat=skin_mat, parent=torso), subsurf=0, lump_amp=0.008 * scale, seed=seed),
        sculpt_clay(add_prim(f"GBelt_{seed}", 'torus', loc=(0, 0.006 * scale, belt_z * scale), major=belt_r * scale, minor=belt_minor * scale, major_seg=20, min_seg=8, mat=m["leather_dark"], parent=torso), subsurf=0, lump_amp=0.004 * scale, seed=seed + 1),
        sculpt_clay(add_prim(f"GBuckle_{seed}", 'box', loc=(0, -(belt_r + belt_minor * 0.35) * scale, belt_z * scale), size=(0.082 * scale, 0.036 * scale, 0.068 * scale), mat=buckle_mat or m["brass"], parent=torso), bevel_width=0.008 * scale, bevel_segments=1, subsurf=0, lump_amp=0.002 * scale, seed=seed + 2),
        # Tiny inner tongue plate inside buckle for forged craft
        sculpt_clay(add_prim(f"GBuckleIn_{seed}", 'box', loc=(0, -(belt_r + belt_minor * 0.85) * scale, belt_z * scale), size=(0.036 * scale, 0.020 * scale, 0.030 * scale), mat=m["iron_dark"] if buckle_mat == m["brass"] else m["brass"], parent=torso), bevel_width=0.004 * scale, bevel_segments=1, subsurf=0, lump_amp=0.0, seed=seed + 3),
    ]
    n_flaps = 8
    lengths = [0.21, 0.14, 0.18, 0.15, 0.21, 0.15, 0.18, 0.14]
    for i in range(n_flaps):
        ang = (i / n_flaps) * math.pi * 2.0 - math.pi * 0.5
        r = (belt_r + 0.008) * scale
        fx = math.cos(ang) * r
        fy = math.sin(ang) * r
        fh = lengths[i] * scale
        fw = (0.112 + (i % 2) * 0.028) * scale
        tilt = 0.28 + (i % 3) * 0.06
        flap_mat = m["leather_rag"] if i % 2 == 0 else m["leather_dark"]
        flap = add_prim(
            f"Flap_{seed}_{i}", 'box',
            loc=(fx, fy, (belt_z - 0.015 - fh * 0.38) * scale),
            rot=(math.sin(ang) * tilt, -math.cos(ang) * tilt, ang + math.pi * 0.5),
            size=(fw, 0.022 * scale, fh),
            mat=flap_mat, parent=torso,
        )
        for v in flap.data.vertices:
            if v.co.z < (belt_z - 0.015 - fh * 0.44) * scale:
                v.co.x = fx + (v.co.x - fx) * 0.52
                v.co.y = fy + (v.co.y - fy) * 0.52
        parts.append(sculpt_clay(flap, bevel_width=0.006 * scale, bevel_segments=1, subsurf=0, lump_amp=0.009 * scale, lump_freq=10.5, seed=seed + 10 + i))
    return parts


def add_spark_cluster(name, loc, m, scale=1.0, parent=None, seed=900):
    """Multi-lobe clay-sculpted glowing spark burst at the tip of a burning fuse."""
    cx, cy, cz = loc
    parts = [
        sculpt_clay(add_prim(f"{name}_Core", 'sphere', loc=(cx, cy, cz), radius=0.030 * scale, u_seg=10, v_seg=8, mat=m["fuse_tip"], parent=parent), subsurf=0, lump_amp=0.004 * scale, seed=seed),
    ]
    lobe_dirs = [
        ( 0.032,  0.000,  0.026, 0.014, 0.042),
        (-0.028, -0.012,  0.030, 0.013, 0.038),
        ( 0.006,  0.030,  0.024, 0.012, 0.036),
        ( 0.016, -0.028, -0.012, 0.011, 0.030),
        (-0.024,  0.022, -0.014, 0.010, 0.028),
    ]
    for i, (dx, dy, dz, r, ln) in enumerate(lobe_dirs):
        vec = Vector((dx, dy, dz))
        rot = tuple(vec.to_track_quat('Z', 'Y').to_euler('XYZ'))
        pos = (cx + dx * 0.72 * scale, cy + dy * 0.72 * scale, cz + dz * 0.72 * scale)
        parts.append(sculpt_clay(
            add_prim(f"{name}_L{i}", 'cylinder', loc=pos, rot=rot, r1=r * scale, r2=0.002 * scale, depth=ln * scale, segments=6, mat=m["fuse"] if i % 2 == 0 else m["fuse_tip"], parent=parent),
            subsurf=0, lump_amp=0.001 * scale, seed=seed + 1 + i,
        ))
    return parts


def add_spiked_club(hand_loc, club_rot, m, parent, seed=140):
    """Gnarled stop-motion spiked war-club: curved wood shaft, leather grip wrap, pommel, dual riveted iron bands & 6 spikes."""
    hand_v = Vector(hand_loc)
    rot_e = Euler(club_rot, 'XYZ')
    rot_m = rot_e.to_matrix()

    def wpt(x, y, z):
        return tuple(hand_v + rot_m @ Vector((x, y, z)))

    parts = []
    # Curved organic tapered shaft from pommel (z=-0.16) to bulbous burl head (z=+0.44)
    shaft_spine = [
        (*wpt( 0.000,  0.000, -0.14), 0.034, 0.032),
        (*wpt( 0.000,  0.000, -0.02), 0.032, 0.030),
        (*wpt( 0.006, -0.005,  0.10), 0.042, 0.039),
        (*wpt( 0.010, -0.008,  0.22), 0.068, 0.064),
        (*wpt( 0.006, -0.004,  0.34), 0.092, 0.086),
        (*wpt( 0.000,  0.000,  0.42), 0.072, 0.068),
        (*wpt(-0.004,  0.003,  0.46), 0.032, 0.030),
    ]
    parts.append(sculpt_clay(add_curved_loft("ClubShaft", shaft_spine, segments=12, mat=m["wood"], parent=parent, wave_amp=0.05, wave_freq=3, wave_phase=0.4), subsurf=0, lump_amp=0.006, lump_freq=11.0, seed=seed))
    # Leather pommel cap & wrapped grip strips around hand
    parts.append(sculpt_clay(add_prim("ClubPommel", 'sphere', loc=wpt(0, 0, -0.155), scale=(0.044, 0.042, 0.032), u_seg=10, v_seg=7, mat=m["iron"], parent=parent), subsurf=0, lump_amp=0.002, seed=seed + 1))
    for gi, gz in enumerate((-0.095, -0.052, -0.010, 0.032)):
        parts.append(sculpt_clay(add_prim(f"ClubGrip_{gi}", 'torus', loc=wpt(0, 0, gz), rot=club_rot, major=0.034, minor=0.012, major_seg=12, min_seg=6, mat=m["leather_dark"] if gi % 2 == 0 else m["leather"], parent=parent), subsurf=0, lump_amp=0.0015, seed=seed + 2 + gi))
    # Dual forged iron collar bands around club head
    for bi, (bz, maj) in enumerate(((0.225, 0.072), (0.375, 0.085))):
        parts.append(sculpt_clay(add_prim(f"ClubBand_{bi}", 'torus', loc=wpt(0.006, -0.004, bz), rot=club_rot, major=maj, minor=0.015, major_seg=16, min_seg=7, mat=m["iron"], parent=parent), subsurf=0, lump_amp=0.002, seed=seed + 8 + bi))
    # 6 chunky iron spikes radiating from club head
    for si in range(6):
        ang = (si / 6.0) * math.pi * 2.0 + (0.32 if si % 2 else 0.0)
        sz = 0.295 if si % 2 == 0 else 0.345
        local_dir = Vector((math.cos(ang), math.sin(ang), 0.14)).normalized()
        local_base = Vector((0.006, -0.004, sz)) + local_dir * 0.082
        w_base = hand_v + rot_m @ local_base
        w_dir = (rot_m @ local_dir).normalized()
        sp_rot = tuple(w_dir.to_track_quat('Z', 'Y').to_euler('XYZ'))
        parts.append(sculpt_clay(add_prim(f"ClubSpike_{si}", 'cylinder', loc=tuple(w_base + w_dir * 0.028), rot=sp_rot, r1=0.020, r2=0.004, depth=0.072, segments=7, mat=m["iron_dark"], parent=parent), subsurf=0, lump_amp=0.001, seed=seed + 14 + si))
    return parts


def build_goblin_grunt():
    """Feral clay goblin warrior (~1.02m tall) with honed anatomy, spiked war-club, baldric, bracer & ear hoop."""
    clear_scene()
    m = make_mats()
    root = make_empty("Root")

    torso = make_empty("Torso", (0, 0, 0.28), parent=root)
    tp = [
        # Hunched wiry pot-belly & lower ribs
        sculpt_clay(add_prim("GBelly", 'sphere', loc=(0, -0.004, 0.165), scale=(0.184, 0.166, 0.162), u_seg=16, v_seg=11, mat=m["goblin_belly"], parent=torso), subsurf=0, lump_amp=0.008, lump_freq=6.8, seed=101),
        # Broad upper chest seamlessly blending shoulder line
        sculpt_clay(add_prim("GChest", 'sphere', loc=(0, 0.018, 0.295), rot=(0.18, 0, 0), scale=(0.206, 0.164, 0.140), u_seg=16, v_seg=11, mat=m["goblin"], parent=torso), subsurf=0, lump_amp=0.008, lump_freq=7.0, seed=103),
        # Subtle chest line blended flat into upper chest (zero nipple-bump look!)
        sculpt_clay(add_prim("GPecL", 'sphere', loc=(-0.086, -0.056, 0.292), rot=(0.12, -0.14, 0.18), scale=(0.105, 0.024, 0.044), u_seg=10, v_seg=7, mat=m["goblin"], parent=torso), subsurf=0, lump_amp=0.0015, seed=104),
        sculpt_clay(add_prim("GPecR", 'sphere', loc=( 0.086, -0.056, 0.292), rot=(0.12,  0.14, -0.18), scale=(0.105, 0.024, 0.044), u_seg=10, v_seg=7, mat=m["goblin"], parent=torso), subsurf=0, lump_amp=0.0015, seed=105),
        # Broad hunched trapezius blending head cleanly into upper back (no turtle bump!)
        sculpt_clay(add_prim("GHunch", 'sphere', loc=(0, 0.064, 0.355), rot=(-0.28, 0, 0), scale=(0.172, 0.100, 0.080), u_seg=14, v_seg=9, mat=m["goblin"], parent=torso), subsurf=0, lump_amp=0.005, seed=106),
        sculpt_clay(add_prim("GNeck", 'cylinder', loc=(0, -0.025, 0.392), rot=(0.24, 0, 0), r1=0.092, r2=0.078, depth=0.10, segments=12, mat=m["goblin"], parent=torso), subsurf=0, lump_amp=0.004, seed=107),
        # Diagonal leather war-baldric strap hugging chest AND back cleanly!
        sculpt_clay(add_prim("GBaldric", 'torus', loc=(0.0, 0.008, 0.268), rot=(0.14, 0.68, 0.05), major=0.197, minor=0.020, major_seg=22, min_seg=7, mat=m["leather_dark"], parent=torso), subsurf=0, lump_amp=0.002, seed=108),
        sculpt_clay(add_prim("GBaldricBuckle", 'box', loc=(-0.036, -0.168, 0.298), rot=(0.14, 0.66, 0.05), size=(0.052, 0.028, 0.046), mat=m["brass"], parent=torso), bevel_width=0.005, bevel_segments=1, subsurf=0, lump_amp=0.001, seed=109),
        # Tiny bone pouch nestled firmly on back right belt
        sculpt_clay(add_prim("GBackPouch", 'sphere', loc=(0.128, 0.152, 0.145), rot=(0.2, 0, 0.4), scale=(0.064, 0.052, 0.070), u_seg=10, v_seg=7, mat=m["leather"], parent=torso), subsurf=0, lump_amp=0.004, seed=112),
    ] + add_tattered_loincloth(torso, m, m["goblin"], scale=1.0, seed=102, buckle_mat=m["iron"], belt_r=0.186, belt_z=0.126, belt_minor=0.025)
    join_objects(tp, "TorsoMesh")

    head = make_empty("Head", (0, -0.058, 0.395), parent=torso)
    hp = add_goblin_head(head, m, m["goblin"], scale=1.0, seed=110, archetype='grunt')
    # Brass war hoop piercing on left ear!
    hp.append(sculpt_clay(add_prim("EarHoop", 'torus', loc=(-0.295, 0.042, 0.168), rot=(1.35, 0.18, 0.15), major=0.030, minor=0.007, major_seg=14, min_seg=6, mat=m["brass"], parent=head), subsurf=0, lump_amp=0.0, seed=118))
    join_objects(hp, "HeadMesh")

    for side, name in [(-1, "LeftArm"), (1, "RightArm")]:
        ap = make_empty(name, (side * 0.194, 0.005, 0.315), parent=torso)
        if side == 1:
            shld = (0.0, 0.0, 0.0)
            elbow = (0.102, -0.022, -0.105)
            hand = (0.175, -0.135, -0.135)
            parts = add_goblin_arm_limb(f"{name}_Limb", shld, elbow, hand, 0.060, 0.048, 0.040, m["goblin"], ap, seed=120)
            parts.extend(add_goblin_hand(f"{name}_Hand", side, hand, (0.30, -0.85, 0.35), m["goblin"], m["goblin_light"], m["claw"], scale=1.02, pose='grip', seed=124, parent=ap))
            # Hero gnarled spiked war-club!
            parts.extend(add_spiked_club(hand, (0.50, 0.72, 0.0), m, ap, seed=140))
        else:
            shld = (0.0, 0.0, 0.0)
            elbow = (-0.075, 0.012, -0.115)
            hand = (-0.098, -0.120, -0.196)
            parts = add_goblin_arm_limb(f"{name}_Limb", shld, elbow, hand, 0.058, 0.046, 0.038, m["goblin"], ap, seed=121)
            # Worn leather forearm bracer with brass studs on off-hand arm
            b_pos = Vector(elbow).lerp(Vector(hand), 0.56)
            b_rot = tuple((Vector(hand) - Vector(elbow)).to_track_quat('Z', 'Y').to_euler('XYZ'))
            parts.append(sculpt_clay(add_prim("LeftBracer", 'cylinder', loc=tuple(b_pos), rot=b_rot, r1=0.049, r2=0.044, depth=0.088, segments=12, mat=m["leather_dark"], parent=ap), subsurf=0, lump_amp=0.002, seed=122))
            parts.append(sculpt_clay(add_prim("LeftBracerRim", 'torus', loc=tuple(b_pos + (Vector(hand) - Vector(elbow)).normalized() * 0.036), rot=b_rot, major=0.045, minor=0.009, major_seg=12, min_seg=6, mat=m["iron"], parent=ap), subsurf=0, lump_amp=0.0, seed=123))
            parts.extend(add_goblin_hand(f"{name}_Hand", side, hand, (-0.18, -0.82, -0.52), m["goblin"], m["goblin_light"], m["claw"], scale=0.98, pose='open', seed=125, parent=ap))
        join_objects(parts, f"{name}Mesh")

    for side, name in [(-1, "LeftLeg"), (1, "RightLeg")]:
        lp = make_empty(name, (side * 0.128, 0.0, 0.28), parent=root)
        parts = add_goblin_leg_limb(f"{name}_Limb", (0, 0.0, 0.0), (side * 0.018, -0.055, -0.115), (side * 0.008, -0.015, -0.228), 0.076, 0.062, 0.050, m["goblin"], lp, seed=130 + side)
        parts.extend(add_goblin_foot(f"{name}_Foot", side, -0.215, -0.280, m["goblin"], m["goblin_light"], m["claw"], scale=1.02, seed=135 + side, parent=lp))
        join_objects(parts, f"{name}Mesh")

    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    author_goblin_grunt_animations({
        "Torso": bpy.data.objects["Torso"],
        "Head": bpy.data.objects["Head"],
        "LeftArm": bpy.data.objects["LeftArm"],
        "RightArm": bpy.data.objects["RightArm"],
        "LeftLeg": bpy.data.objects["LeftLeg"],
        "RightLeg": bpy.data.objects["RightLeg"],
    })
    export_asset("goblin_grunt", all_objs)


def build_goblin_bomber():
    """Manic crouched pyromaniac goblin (~0.95m tall) with riveted goggles, strap, fuse bomb & pyro satchel."""
    clear_scene()
    m = make_mats()
    root = make_empty("Root")

    torso = make_empty("Torso", (0, 0, 0.26), parent=root)
    tp = [
        # Lean hunched pyromaniac belly & narrow ribcage
        sculpt_clay(add_prim("BBody", 'sphere', loc=(0, -0.004, 0.155), scale=(0.168, 0.156, 0.152), u_seg=16, v_seg=11, mat=m["goblin_belly"], parent=torso), subsurf=0, lump_amp=0.007, seed=201),
        sculpt_clay(add_prim("BChest", 'sphere', loc=(0, 0.020, 0.272), rot=(0.24, 0, 0), scale=(0.180, 0.148, 0.125), u_seg=16, v_seg=11, mat=m["goblin_sage"], parent=torso), subsurf=0, lump_amp=0.007, seed=202),
        # Smooth upper back trapezius hunch (blended, no turtle bump)
        sculpt_clay(add_prim("BHunch", 'sphere', loc=(0, 0.062, 0.325), rot=(-0.26, 0, 0), scale=(0.152, 0.095, 0.075), u_seg=14, v_seg=9, mat=m["goblin_sage"], parent=torso), subsurf=0, lump_amp=0.005, seed=203),
        sculpt_clay(add_prim("BNeck", 'cylinder', loc=(0, -0.032, 0.362), rot=(0.30, 0, 0), r1=0.082, r2=0.070, depth=0.09, segments=12, mat=m["goblin_sage"], parent=torso), subsurf=0, lump_amp=0.003, seed=205),
        # Cross-body satchel leather strap hugging torso & back snugly!
        sculpt_clay(add_prim("BSatchelStrap", 'torus', loc=(0.0, 0.004, 0.252), rot=(0.13, -0.66, -0.06), major=0.178, minor=0.018, major_seg=22, min_seg=7, mat=m["leather_dark"], parent=torso), subsurf=0, lump_amp=0.002, seed=208),
        sculpt_clay(add_prim("BStrapBuckle", 'box', loc=(0.042, -0.150, 0.274), rot=(0.13, -0.64, -0.06), size=(0.046, 0.024, 0.040), mat=m["brass"], parent=torso), bevel_width=0.004, bevel_segments=1, subsurf=0, lump_amp=0.001, seed=209),
        # Buckled leather hip satchel positioned clearly on left hip with spare mini-bomb nestled inside!
        sculpt_clay(add_prim("BSatchel", 'box', loc=(-0.184, -0.010, 0.145), rot=(0.08, 0.24, 0.16), size=(0.092, 0.152, 0.158), mat=m["leather"], parent=torso), bevel_width=0.020, bevel_segments=2, subsurf=0, lump_amp=0.005, seed=206),
        sculpt_clay(add_prim("BSatchelFlap", 'box', loc=(-0.222, -0.015, 0.175), rot=(0.08, 0.42, 0.16), size=(0.026, 0.156, 0.095), mat=m["leather_dark"], parent=torso), bevel_width=0.008, bevel_segments=1, subsurf=0, lump_amp=0.003, seed=207),
        sculpt_clay(add_prim("BSatchelClasp", 'box', loc=(-0.244, -0.016, 0.138), rot=(0.08, 0.24, 0.16), size=(0.018, 0.036, 0.034), mat=m["brass"], parent=torso), bevel_width=0.003, bevel_segments=1, subsurf=0, lump_amp=0.0, seed=211),
        sculpt_clay(add_prim("MiniBomb", 'sphere', loc=(-0.194, -0.048, 0.224), radius=0.046, u_seg=10, v_seg=8, mat=m["iron_dark"], parent=torso), subsurf=0, lump_amp=0.002, seed=212),
        sculpt_clay(add_prim("MiniBombNeck", 'cylinder', loc=(-0.198, -0.056, 0.266), rot=(-0.2, 0.2, 0), r1=0.016, r2=0.014, depth=0.022, segments=8, mat=m["brass"], parent=torso), subsurf=0, lump_amp=0.0, seed=213),
    ] + add_tattered_loincloth(torso, m, m["goblin_sage"], scale=0.92, seed=204, buckle_mat=m["brass"], belt_r=0.184, belt_z=0.125, belt_minor=0.023)
    join_objects(tp, "TorsoMesh")

    head = make_empty("Head", (0, -0.062, 0.365), parent=torso)
    hp = add_goblin_head(head, m, m["goblin_sage"], scale=0.96, seed=210, goggles=True, archetype='bomber')
    # Riveted brass goggles pushed cleanly forward so lenses NEVER clip pupils!
    for s in (-1, 1):
        gx = s * 0.072
        gy = -0.194
        gz = 0.180
        g_rot = (math.pi * 0.5, 0.0, s * 0.14)
        hp.append(sculpt_clay(add_prim(f"BGogCup_{s}", 'cylinder', loc=(gx, gy + 0.018, gz), rot=g_rot, r1=0.052, r2=0.056, depth=0.042, segments=20, mat=m["leather_dark"], parent=head), subsurf=0, lump_amp=0.001, seed=214 + s))
        hp.append(sculpt_clay(add_prim(f"BGogRim_{s}", 'torus', loc=(gx, gy, gz), rot=g_rot, major=0.050, minor=0.014, major_seg=22, min_seg=8, mat=m["brass"], parent=head), subsurf=0, lump_amp=0.001, seed=215 + s))
        hp.append(sculpt_clay(add_prim(f"BGogLens_{s}", 'sphere', loc=(gx, gy + 0.004, gz), rot=(0, 0, s * 0.14), scale=(0.044, 0.016, 0.044), u_seg=14, v_seg=9, mat=m["lens"], parent=head), subsurf=0, lump_amp=0.0, seed=218 + s))
        # Tiny brass side hinge rivet
        hp.append(sculpt_clay(add_prim(f"BGogRivet_{s}", 'sphere', loc=(gx + s * 0.062, gy + 0.008, gz), radius=0.010, u_seg=7, v_seg=5, mat=m["brass"], parent=head), subsurf=0, lump_amp=0.0, seed=228 + s))
    # Brass nose bridge between goggle cups
    hp.append(sculpt_clay(add_prim("BGogBridge", 'cylinder', loc=(0, -0.194, 0.205), rot=(0, math.pi * 0.5, 0), r1=0.012, r2=0.012, depth=0.058, segments=10, mat=m["brass"], parent=head), subsurf=0, lump_amp=0.0, seed=229))
    # Wrap-around dark leather goggle strap hugging skull cleanly around temples & above ears!
    hp.append(sculpt_clay(add_prim("BGogStrap", 'torus', loc=(0, 0.006, 0.198), rot=(-0.10, 0, 0), major=0.180, minor=0.017, major_seg=24, min_seg=7, mat=m["leather_dark"], parent=head), subsurf=0, lump_amp=0.0015, seed=230))
    join_objects(hp, "HeadMesh")

    for side, name in [(-1, "LeftArm"), (1, "RightArm")]:
        ap = make_empty(name, (side * 0.172, 0.005, 0.285), parent=torso)
        if side == 1:
            shld = (0.0, 0.0, 0.0)
            elbow = (0.095, -0.028, -0.105)
            hand = (0.088, -0.155, -0.150)
            parts = add_goblin_arm_limb(f"{name}_Limb", shld, elbow, hand, 0.052, 0.042, 0.036, m["goblin_sage"], ap, seed=220)
            # Dark leather heat cuff on bomb-throwing hand
            c_pos = Vector(elbow).lerp(Vector(hand), 0.72)
            c_rot = tuple((Vector(hand) - Vector(elbow)).to_track_quat('Z', 'Y').to_euler('XYZ'))
            parts.append(sculpt_clay(add_prim("BCuffR", 'torus', loc=tuple(c_pos), rot=c_rot, major=0.042, minor=0.014, major_seg=14, min_seg=6, mat=m["leather_dark"], parent=ap), subsurf=0, lump_amp=0.002, seed=223))
            parts.extend(add_goblin_hand(f"{name}_Hand", side, hand, (-0.42, -0.82, 0.26), m["leather_dark"], m["leather_dark"], None, scale=0.98, pose='open', seed=224, parent=ap))
            # Detailed cast-iron bomb: foundry seam ridge + riveted brass collar + curled braided fuse + spark cluster!
            b_loc = (0.005, -0.232, -0.125)
            parts.append(sculpt_clay(add_prim("Bomb", 'sphere', loc=b_loc, radius=0.118, u_seg=18, v_seg=14, mat=m["iron_dark"], parent=ap), subsurf=0, lump_amp=0.0035, print_amp=0.0015, seed=225))
            parts.append(sculpt_clay(add_prim("BombSeam", 'torus', loc=b_loc, rot=(0.15, 0.22, 0), major=0.118, minor=0.008, major_seg=22, min_seg=6, mat=m["iron"], parent=ap), subsurf=0, lump_amp=0.001, seed=231))
            parts.append(sculpt_clay(add_prim("BombNeck", 'cylinder', loc=(0.005, -0.232, -0.004), r1=0.040, r2=0.036, depth=0.050, segments=14, mat=m["brass"], parent=ap), subsurf=0, lump_amp=0.0015, seed=226))
            parts.append(sculpt_clay(add_prim("BombNeckLip", 'torus', loc=(0.005, -0.232, 0.018), major=0.038, minor=0.009, major_seg=14, min_seg=6, mat=m["brass"], parent=ap), subsurf=0, lump_amp=0.0, seed=232))
            fuse_spine = [
                (0.005, -0.232, 0.016, 0.014, 0.014),
                (0.014, -0.242, 0.058, 0.012, 0.012),
                (0.042, -0.258, 0.095, 0.011, 0.011),
                (0.072, -0.252, 0.112, 0.010, 0.010),
            ]
            parts.append(sculpt_clay(add_curved_loft("BombFuse", fuse_spine, segments=8, mat=m["rope"], parent=ap), subsurf=0, lump_amp=0.001, seed=233))
            parts.extend(add_spark_cluster("BombSpark", (0.074, -0.252, 0.114), m, scale=1.05, parent=ap, seed=240))
        else:
            shld = (0.0, 0.0, 0.0)
            elbow = (-0.076, 0.008, -0.105)
            hand = (-0.084, -0.125, -0.172)
            parts = add_goblin_arm_limb(f"{name}_Limb", shld, elbow, hand, 0.050, 0.040, 0.035, m["goblin_sage"], ap, seed=221)
            c_pos = Vector(elbow).lerp(Vector(hand), 0.72)
            c_rot = tuple((Vector(hand) - Vector(elbow)).to_track_quat('Z', 'Y').to_euler('XYZ'))
            parts.append(sculpt_clay(add_prim("BCuffL", 'torus', loc=tuple(c_pos), rot=c_rot, major=0.040, minor=0.013, major_seg=14, min_seg=6, mat=m["leather_dark"], parent=ap), subsurf=0, lump_amp=0.002, seed=227))
            parts.extend(add_goblin_hand(f"{name}_Hand", side, hand, (0.20, -0.86, -0.45), m["leather_dark"], m["leather_dark"], None, scale=0.95, pose='open', seed=228, parent=ap))
        join_objects(parts, f"{name}Mesh")

    for side, name in [(-1, "LeftLeg"), (1, "RightLeg")]:
        lp = make_empty(name, (side * 0.115, 0.0, 0.26), parent=root)
        parts = add_goblin_leg_limb(f"{name}_Limb", (0, 0.0, 0.0), (side * 0.018, -0.058, -0.108), (side * 0.008, -0.014, -0.210), 0.070, 0.058, 0.046, m["goblin_sage"], lp, seed=230 + side)
        parts.extend(add_goblin_foot(f"{name}_Foot", side, -0.198, -0.260, m["goblin_sage"], m["goblin_light"], m["claw"], scale=0.96, seed=235 + side, parent=lp))
        join_objects(parts, f"{name}Mesh")

    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    author_goblin_bomber_animations({
        "Torso": bpy.data.objects["Torso"],
        "Head": bpy.data.objects["Head"],
        "LeftArm": bpy.data.objects["LeftArm"],
        "RightArm": bpy.data.objects["RightArm"],
        "LeftLeg": bpy.data.objects["LeftLeg"],
        "RightLeg": bpy.data.objects["RightLeg"],
    })
    export_asset("goblin_bomber", all_objs)


def build_goblin_brute():
    """Hulking barrel-chested goblin bruiser (~1.38m tall) with staved rope-lashed keg, harness, layered pauldrons & bracers."""
    clear_scene()
    m = make_mats()
    root = make_empty("Root")

    torso = make_empty("Torso", (0, 0, 0.35), parent=root)
    keg_pivot = Vector((0.0, 0.365, 0.445))
    keg_rot = Euler((0.18, 0.0, 0.0), 'XYZ')
    keg_mat = keg_rot.to_matrix()

    def keg_pt(local_xyz):
        return tuple(keg_pivot + keg_mat @ Vector(local_xyz))

    tp = [
        # Heavy barrel gut & lower waist
        sculpt_clay(add_prim("BrBelly", 'sphere', loc=(0, -0.015, 0.195), scale=(0.282, 0.252, 0.205), u_seg=18, v_seg=12, mat=m["goblin_belly"], parent=torso), subsurf=0, lump_amp=0.012, lump_freq=6.0, seed=301),
        # Massive barrel upper chest
        sculpt_clay(add_prim("BrChest", 'sphere', loc=(0, 0.022, 0.382), rot=(0.14, 0, 0), scale=(0.358, 0.268, 0.222), u_seg=18, v_seg=12, mat=m["goblin"], parent=torso), subsurf=0, lump_amp=0.012, lump_freq=6.2, seed=302),
        # Broad flat masculine pectoral plates tucked seamlessly into upper chest!
        sculpt_clay(add_prim("BrPecL", 'sphere', loc=(-0.145, -0.122, 0.390), rot=(0.16, -0.14, 0.16), scale=(0.158, 0.044, 0.076), u_seg=12, v_seg=8, mat=m["goblin"], parent=torso), subsurf=0, lump_amp=0.004, seed=303),
        sculpt_clay(add_prim("BrPecR", 'sphere', loc=( 0.145, -0.122, 0.390), rot=(0.16,  0.14, -0.16), scale=(0.158, 0.044, 0.076), u_seg=12, v_seg=8, mat=m["goblin"], parent=torso), subsurf=0, lump_amp=0.004, seed=304),
        # Huge hunched trapezius / neck hump
        sculpt_clay(add_prim("BrTrap", 'sphere', loc=(0, 0.072, 0.510), scale=(0.270, 0.162, 0.120), u_seg=14, v_seg=9, mat=m["goblin"], parent=torso), subsurf=0, lump_amp=0.010, seed=305),
        # Layered hammered riveted brass shoulder pauldrons with lower iron trim plates
        sculpt_clay(add_prim("PauldronL", 'sphere', loc=(-0.362, 0.0, 0.460), rot=(0, -0.28, 0), scale=(0.160, 0.188, 0.125), u_seg=16, v_seg=10, mat=m["brass"], parent=torso), subsurf=0, lump_amp=0.004, seed=306),
        sculpt_clay(add_prim("PauldronR", 'sphere', loc=( 0.362, 0.0, 0.460), rot=(0,  0.28, 0), scale=(0.160, 0.188, 0.125), u_seg=16, v_seg=10, mat=m["brass"], parent=torso), subsurf=0, lump_amp=0.004, seed=307),
        sculpt_clay(add_prim("PauldronTrimL", 'torus', loc=(-0.388, 0.0, 0.420), rot=(0, -0.34, 0), major=0.142, minor=0.020, major_seg=16, min_seg=7, mat=m["iron"], parent=torso), subsurf=0, lump_amp=0.002, seed=314),
        sculpt_clay(add_prim("PauldronTrimR", 'torus', loc=( 0.388, 0.0, 0.420), rot=(0,  0.34, 0), major=0.142, minor=0.020, major_seg=16, min_seg=7, mat=m["iron"], parent=torso), subsurf=0, lump_amp=0.002, seed=315),
    ]
    # Pauldron rivets nestled snugly in brass dome
    for s in (-1, 1):
        for ri, (ry, rz) in enumerate(((-0.095, 0.478), (0.0, 0.506), (0.095, 0.478))):
            tp.append(sculpt_clay(add_prim(f"PRiv_{s}_{ri}", 'sphere', loc=(s * 0.440, ry, rz), radius=0.022, u_seg=7, v_seg=5, mat=m["iron"], parent=torso), subsurf=0, lump_amp=0.0, seed=316 + ri))

    # Visible heavy leather crossed chest harness straps hugging OUTSIDE chest/pec plates + central iron ring!
    for s in (-1, 1):
        strap_spine = [
            (s * 0.21,  0.20, 0.53, 0.026, 0.016),
            (s * 0.21,  0.00, 0.56, 0.028, 0.016),
            (s * 0.16, -0.22, 0.46, 0.028, 0.016),
            (0.0,      -0.27, 0.33, 0.028, 0.016),
            (-s * 0.18,-0.25, 0.21, 0.026, 0.015),
            (-s * 0.29, 0.02, 0.18, 0.026, 0.015),
            (-s * 0.20, 0.24, 0.22, 0.026, 0.015),
        ]
        tp.append(sculpt_clay(add_curved_loft(f"BrHarness_{s}", strap_spine, segments=8, mat=m["leather_dark"], parent=torso), subsurf=0, lump_amp=0.002, seed=321 + s))
    tp.append(sculpt_clay(add_prim("BrHarnessRing", 'torus', loc=(0.0, -0.275, 0.330), rot=(math.pi * 0.5, 0, 0), major=0.056, minor=0.014, major_seg=16, min_seg=7, mat=m["iron"], parent=torso), subsurf=0, lump_amp=0.001, seed=324))

    # Aligned staved volatile powder keg on back + riveted hoops + hemp rope lashings + bung + curved sizzling fuse!
    tp.extend([
        sculpt_clay(add_prim("KegBody", 'lathe', loc=tuple(keg_pivot), rot=tuple(keg_rot), profile=[
            (0.195, -0.32), (0.275, -0.16), (0.305, 0.0), (0.275, 0.16), (0.195, 0.32)
        ], segments=24, cap_bottom=True, cap_top=True, mat=m["keg_red"], parent=torso), subsurf=0, lump_amp=0.006, seed=310),
        sculpt_clay(add_prim("KegHoop1", 'torus', loc=keg_pt((0, 0, -0.185)), rot=tuple(keg_rot), major=0.276, minor=0.026, major_seg=24, min_seg=8, mat=m["iron"], parent=torso), subsurf=0, lump_amp=0.002, seed=311),
        sculpt_clay(add_prim("KegHoop2", 'torus', loc=keg_pt((0, 0,  0.185)), rot=tuple(keg_rot), major=0.276, minor=0.026, major_seg=24, min_seg=8, mat=m["iron"], parent=torso), subsurf=0, lump_amp=0.002, seed=312),
        # Center braided hemp rope lashing around keg
        sculpt_clay(add_prim("KegRopeMid", 'torus', loc=keg_pt((0, 0, 0.0)), rot=tuple(keg_rot), major=0.308, minor=0.018, major_seg=24, min_seg=7, mat=m["rope"], parent=torso), subsurf=0, lump_amp=0.003, seed=313),
        # Top recessed wooden rim & bung cork
        sculpt_clay(add_prim("KegTopRim", 'torus', loc=keg_pt((0, 0, 0.312)), rot=tuple(keg_rot), major=0.192, minor=0.018, major_seg=20, min_seg=7, mat=m["keg_stave"], parent=torso), subsurf=0, lump_amp=0.002, seed=318),
        sculpt_clay(add_prim("KegBung", 'cylinder', loc=keg_pt((0, 0, 0.328)), rot=tuple(keg_rot), r1=0.044, r2=0.038, depth=0.045, segments=10, mat=m["cork"], parent=torso), subsurf=0, lump_amp=0.002, seed=319),
    ])
    # 8 subtle dark wood stave ribs around keg circumference
    for si in range(8):
        ang = (si / 8.0) * math.pi * 2.0
        stave_pts = [
            (*keg_pt((math.cos(ang) * 0.210, math.sin(ang) * 0.210, -0.28)), 0.010, 0.010),
            (*keg_pt((math.cos(ang) * 0.298, math.sin(ang) * 0.298,  0.00)), 0.012, 0.010),
            (*keg_pt((math.cos(ang) * 0.210, math.sin(ang) * 0.210,  0.28)), 0.010, 0.010),
        ]
        tp.append(sculpt_clay(add_curved_loft(f"KegStave_{si}", stave_pts, segments=5, mat=m["keg_stave"], parent=torso), subsurf=0, lump_amp=0.001, seed=350 + si))
    # Back X-brace rope straps hugging EXACT curved keg barrel profile tightly (zero floating gap!)
    def _keg_r(lz):
        t = abs(lz) / 0.32
        if t <= 0.5:
            return 0.305 - (t / 0.5) * (0.305 - 0.275)
        return 0.275 - ((t - 0.5) / 0.5) * (0.275 - 0.195)

    for s in (-1, 1):
        rope_pts = []
        for k_idx, (lx_frac, lz) in enumerate([
            ( 0.58,  0.30),
            ( 0.44,  0.20),
            ( 0.24,  0.10),
            ( 0.00,  0.00),
            (-0.24, -0.10),
            (-0.44, -0.20),
            (-0.58, -0.30),
        ]):
            rk = _keg_r(lz) + 0.011
            ang = math.pi * 0.5 - s * lx_frac * 0.92
            rope_pts.append((*keg_pt((math.cos(ang) * rk, math.sin(ang) * rk, lz)), 0.015, 0.013))
        tp.append(sculpt_clay(add_curved_loft(f"KegRopeX_{s}", rope_pts, segments=7, mat=m["rope"], parent=torso), subsurf=0, lump_amp=0.0015, seed=360 + s))
    # Thick curved sizzling fuse + glowing multi-lobe spark tuft on top of keg!
    kf_spine = [
        (*keg_pt((0.0, 0.0, 0.340)), 0.018, 0.018),
        (*keg_pt((0.02, 0.02, 0.405)), 0.015, 0.015),
        (*keg_pt((0.06, 0.00, 0.455)), 0.013, 0.013),
    ]
    tp.append(sculpt_clay(add_curved_loft("KegFuseRope", kf_spine, segments=8, mat=m["rope"], parent=torso), subsurf=0, lump_amp=0.001, seed=364))
    tp.extend(add_spark_cluster("KegSpark", keg_pt((0.065, 0.00, 0.462)), m, scale=1.55, parent=torso, seed=365))

    # Trophy tusks hanging off front right belt!
    for ti, tx in enumerate((0.155, 0.195)):
        tp.append(sculpt_clay(add_prim(f"BrTrophy_{ti}", 'cylinder', loc=(tx, -0.258, 0.118), rot=(0.25, 0.20, 0.0), r1=0.018, r2=0.004, depth=0.075, segments=7, mat=m["tooth"], parent=torso), subsurf=0, lump_amp=0.001, seed=368 + ti))

    # Notice enlarged belt_r=0.278 wraps CLEANLY outside BrBelly!
    tp.extend(add_tattered_loincloth(torso, m, m["goblin"], scale=1.42, seed=309, buckle_mat=m["iron"], belt_r=0.200, belt_z=0.120, belt_minor=0.026))
    # Add outer thick belly-belt ring & buckle matching BrBelly radius (0.285)!
    tp.append(sculpt_clay(add_prim("BrBeltOuter", 'torus', loc=(0, -0.012, 0.168), major=0.282, minor=0.028, major_seg=24, min_seg=8, mat=m["leather_dark"], parent=torso), subsurf=0, lump_amp=0.004, seed=372))
    tp.append(sculpt_clay(add_prim("BrBuckleOuter", 'box', loc=(0, -0.300, 0.168), size=(0.115, 0.044, 0.088), mat=m["iron"], parent=torso), bevel_width=0.010, bevel_segments=1, subsurf=0, lump_amp=0.002, seed=373))
    tp.append(sculpt_clay(add_prim("BrBuckleRim", 'box', loc=(0, -0.320, 0.168), size=(0.064, 0.022, 0.046), mat=m["brass"], parent=torso), bevel_width=0.005, bevel_segments=1, subsurf=0, lump_amp=0.0, seed=374))
    join_objects(tp, "TorsoMesh")

    head = make_empty("Head", (0, -0.105, 0.490), parent=torso)
    hp = add_goblin_head(head, m, m["goblin"], scale=1.22, seed=320, archetype='brute')
    for s in (-1, 1):
        t_spine = [
            (s * 0.088, -0.215, 0.048, 0.028, 0.024),
            (s * 0.098, -0.242, 0.088, 0.022, 0.019),
            (s * 0.092, -0.246, 0.132, 0.012, 0.011),
            (s * 0.082, -0.238, 0.160, 0.005, 0.005),
        ]
        hp.append(sculpt_clay(add_curved_loft(f"Tusk_{s}", t_spine, segments=8, mat=m["tooth"], parent=head), subsurf=0, lump_amp=0.002, seed=325 + s))
    join_objects(hp, "HeadMesh")

    for side, name in [(-1, "LeftArm"), (1, "RightArm")]:
        ap = make_empty(name, (side * 0.352, 0.0, 0.405), parent=torso)
        shld = (0.0, 0.0, 0.0)
        elbow = (side * 0.118, 0.012, -0.165)
        hand = (side * 0.108, -0.138, -0.345)
        parts = add_goblin_arm_limb(f"{name}_Limb", shld, elbow, hand, 0.110, 0.094, 0.074, m["goblin"], ap, seed=330 + side)
        # Spiked forged iron forearm bracers sized cleanly outside forearm (zero skin poke-through!)
        b_pos = Vector(elbow).lerp(Vector(hand), 0.56)
        b_vec = (Vector(hand) - Vector(elbow)).normalized()
        b_rot = tuple(b_vec.to_track_quat('Z', 'Y').to_euler('XYZ'))
        parts.append(sculpt_clay(add_prim(f"{name}_Bracer", 'cylinder', loc=tuple(b_pos), rot=b_rot, r1=0.107, r2=0.096, depth=0.118, segments=16, mat=m["iron"], parent=ap), subsurf=0, lump_amp=0.002, seed=332 + side))
        for sp_i in range(3):
            sp_dir = Vector((side * 0.85, -0.25 + sp_i * 0.28, 0.15)).normalized()
            sp_rot = tuple(sp_dir.to_track_quat('Z', 'Y').to_euler('XYZ'))
            sp_pos = b_pos + sp_dir * 0.109
            parts.append(sculpt_clay(add_prim(f"{name}_BSpike{sp_i}", 'cylinder', loc=tuple(sp_pos), rot=sp_rot, r1=0.018, r2=0.004, depth=0.048, segments=6, mat=m["iron_dark"], parent=ap), subsurf=0, lump_amp=0.0, seed=340 + side * 5 + sp_i))
        parts.extend(add_goblin_hand(f"{name}_Fist", side, hand, (side * -0.12, -0.82, -0.45), m["goblin"], m["goblin_light"], m["claw"], scale=1.42, pose='fist', seed=335 + side, parent=ap))
        join_objects(parts, f"{name}Mesh")

    for side, name in [(-1, "LeftLeg"), (1, "RightLeg")]:
        lp = make_empty(name, (side * 0.195, 0.0, 0.35), parent=root)
        parts = add_goblin_leg_limb(f"{name}_Limb", (0, 0.0, 0.0), (side * 0.025, -0.068, -0.145), (side * 0.010, -0.018, -0.285), 0.116, 0.095, 0.078, m["goblin"], lp, seed=340 + side)
        parts.extend(add_goblin_foot(f"{name}_Foot", side, -0.270, -0.350, m["goblin"], m["goblin_light"], m["claw"], scale=1.36, seed=345 + side, parent=lp))
        join_objects(parts, f"{name}Mesh")

    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    author_goblin_brute_animations({
        "Torso": bpy.data.objects["Torso"],
        "Head": bpy.data.objects["Head"],
        "LeftArm": bpy.data.objects["LeftArm"],
        "RightArm": bpy.data.objects["RightArm"],
        "LeftLeg": bpy.data.objects["LeftLeg"],
        "RightLeg": bpy.data.objects["RightLeg"],
    })
    export_asset("goblin_brute", all_objs)


def build_goblin_thief():
    """Crouched agile goblin thief (~1.03m tall) with plum hood, rich overflowing LootBag child, prybar & burglar boots."""
    clear_scene()
    m = make_mats()
    root = make_empty("Root")

    torso = make_empty("Torso", (0, 0, 0.27), parent=root)
    tp = [
        # Hunched agile burglar torso wearing dark plum vest
        sculpt_clay(add_prim("TBody", 'sphere', loc=(0, 0.01, 0.185), rot=(0.24, 0, 0), scale=(0.178, 0.168, 0.214), u_seg=16, v_seg=11, mat=m["thief_hood"], parent=torso), subsurf=0, lump_amp=0.007, seed=401),
        sculpt_clay(add_prim("TChestSkin", 'sphere', loc=(0, -0.074, 0.245), scale=(0.088, 0.064, 0.086), u_seg=10, v_seg=7, mat=m["goblin_sage"], parent=torso), subsurf=0, lump_amp=0.004, seed=402),
        # Layered wrap scarf / collar
        sculpt_clay(add_prim("TCollar", 'torus', loc=(0, -0.015, 0.342), rot=(0.28, 0, 0), major=0.168, minor=0.032, major_seg=20, min_seg=8, mat=m["thief_hood_dark"], parent=torso), subsurf=0, lump_amp=0.005, seed=403),
        sculpt_clay(add_prim("TCollar2", 'torus', loc=(0, -0.005, 0.304), rot=(0.24, 0.06, 0), major=0.178, minor=0.025, major_seg=20, min_seg=8, mat=m["thief_hood"], parent=torso), subsurf=0, lump_amp=0.004, seed=404),
        # Belt, buckle & cross-body sack strap
        sculpt_clay(add_prim("TBelt", 'torus', loc=(0, 0.0, 0.105), rot=(0.10, 0, 0), major=0.186, minor=0.023, major_seg=20, min_seg=8, mat=m["leather"], parent=torso), subsurf=0, lump_amp=0.004, seed=405),
        sculpt_clay(add_prim("TBuckle", 'box', loc=(0, -0.198, 0.105), size=(0.078, 0.034, 0.064), mat=m["brass"], parent=torso), bevel_width=0.008, bevel_segments=1, subsurf=0, lump_amp=0.002, seed=406),
        sculpt_clay(add_prim("TSash", 'torus', loc=(0, 0.01, 0.215), rot=(0.18, 0.64, 0), major=0.194, minor=0.018, major_seg=20, min_seg=7, mat=m["leather_dark"], parent=torso), subsurf=0, lump_amp=0.003, seed=407),
        # Side hip coin pouch overflowing with gleaming gold coins!
        sculpt_clay(add_prim("HipPouch", 'sphere', loc=(-0.205, -0.048, 0.088), scale=(0.074, 0.082, 0.086), u_seg=12, v_seg=8, mat=m["leather"], parent=torso), subsurf=0, lump_amp=0.004, seed=408),
        sculpt_clay(add_prim("HipPouchTie", 'torus', loc=(-0.205, -0.048, 0.148), major=0.050, minor=0.010, major_seg=14, min_seg=6, mat=m["twine"], parent=torso), subsurf=0, lump_amp=0.001, seed=409),
        sculpt_clay(add_prim("HipCoin0", 'cylinder', loc=(-0.228, -0.080, 0.165), rot=(0.45, 0.55, 0.2), r1=0.030, r2=0.030, depth=0.012, segments=12, mat=m["gold"], parent=torso), subsurf=0, lump_amp=0.0, seed=470),
        sculpt_clay(add_prim("HipCoin1", 'cylinder', loc=(-0.195, -0.040, 0.175), rot=(-0.35, -0.45, 0.5), r1=0.028, r2=0.028, depth=0.012, segments=12, mat=m["gold"], parent=torso), subsurf=0, lump_amp=0.0, seed=471),
        sculpt_clay(add_prim("HipCoin2", 'cylinder', loc=(-0.215, -0.018, 0.166), rot=(0.25, -0.60, 0.3), r1=0.026, r2=0.026, depth=0.012, segments=12, mat=m["gold"], parent=torso), subsurf=0, lump_amp=0.0, seed=472),
        # Curved iron burglar prybar angled cleanly outward from right-back belt loop!
        sculpt_clay(add_curved_loft("Prybar", [
            (0.165, 0.195, -0.05, 0.016, 0.014),
            (0.205, 0.180,  0.09, 0.015, 0.013),
            (0.238, 0.162,  0.23, 0.014, 0.012),
            (0.275, 0.120,  0.29, 0.020, 0.010),
        ], segments=8, mat=m["iron"], parent=torso), subsurf=0, lump_amp=0.001, seed=473),
        # Pleated waist tunic hem
        sculpt_clay(add_prim("TSkirt", 'lathe', loc=(0, 0.01, -0.025), profile=[
            (0.220, 0.0), (0.198, 0.08), (0.170, 0.145)
        ], segments=18, cap_bottom=True, cap_top=True, mat=m["thief_hood_dark"], parent=torso), subsurf=0, lump_amp=0.010, lump_freq=8.5, seed=474),
    ]
    join_objects(tp, "TorsoMesh")

    # Separate LootBag child node (MUST remain direct child of Torso named "LootBag")
    loot_bag = make_empty("LootBag", (0.21, 0.15, 0.28), parent=torso)
    bag_parts = [
        # Slumped plump burlap sack with richer folds
        sculpt_clay(add_prim("BagBulge", 'sphere', loc=(0.065, 0.088, -0.025), rot=(-0.22, 0.34, 0.10), scale=(0.188, 0.168, 0.205), u_seg=18, v_seg=14, mat=m["burlap"], parent=loot_bag), subsurf=0, lump_amp=0.015, lump_freq=8.0, seed=440),
        sculpt_clay(add_prim("BagNeck", 'cylinder', loc=(0.012, 0.032, 0.170), rot=(-0.18, 0.30, 0.08), r1=0.094, r2=0.068, depth=0.108, segments=16, mat=m["burlap_dark"], parent=loot_bag), subsurf=0, lump_amp=0.006, seed=441),
        sculpt_clay(add_prim("BagRuffle", 'lathe', loc=(0.002, 0.014, 0.218), rot=(-0.18, 0.30, 0.08), profile=[
            (0.066, 0.0), (0.124, 0.048), (0.140, 0.082), (0.078, 0.088)
        ], segments=16, cap_bottom=False, cap_top=True, mat=m["burlap"], parent=loot_bag), subsurf=0, lump_amp=0.010, lump_freq=11.0, seed=442),
        # Braided twine drawstring + knot + dangling tie ends!
        sculpt_clay(add_prim("BagTwine", 'torus', loc=(0.012, 0.032, 0.175), rot=(-0.18, 0.30, 0.08), major=0.082, minor=0.019, major_seg=18, min_seg=7, mat=m["twine"], parent=loot_bag), subsurf=0, lump_amp=0.003, seed=443),
        sculpt_clay(add_prim("BagKnot", 'sphere', loc=(0.012, 0.118, 0.185), radius=0.026, u_seg=10, v_seg=7, mat=m["twine"], parent=loot_bag), subsurf=0, lump_amp=0.003, seed=444),
        sculpt_clay(add_curved_loft("BagTie1", [(0.002, 0.122, 0.180, 0.012, 0.010), (-0.018, 0.148, 0.125, 0.010, 0.008), (-0.024, 0.158, 0.070, 0.008, 0.007)], segments=6, mat=m["twine"], parent=loot_bag), subsurf=0, lump_amp=0.001, seed=475),
        sculpt_clay(add_curved_loft("BagTie2", [(0.022, 0.122, 0.180, 0.012, 0.010), (0.048, 0.146, 0.130, 0.010, 0.008), (0.058, 0.152, 0.082, 0.008, 0.007)], segments=6, mat=m["twine"], parent=loot_bag), subsurf=0, lump_amp=0.001, seed=476),
        # Stitched leather patch seated proudly on the outer burlap sack curve!
        sculpt_clay(add_prim("BagPatch", 'box', loc=(0.254, 0.094, -0.022), rot=(0.0, 0.26, 0.16), size=(0.028, 0.105, 0.092), mat=m["leather"], parent=loot_bag), bevel_width=0.008, bevel_segments=1, subsurf=0, lump_amp=0.0025, seed=477),
        sculpt_clay(add_prim("BagStitch0", 'box', loc=(0.270, 0.056, -0.002), rot=(0.0, 0.26, 0.16), size=(0.010, 0.024, 0.008), mat=m["twine"], parent=loot_bag), bevel_width=0.002, bevel_segments=1, subsurf=0, lump_amp=0.0, seed=480),
        sculpt_clay(add_prim("BagStitch1", 'box', loc=(0.270, 0.132, -0.044), rot=(0.0, 0.26, 0.16), size=(0.010, 0.024, 0.008), mat=m["twine"], parent=loot_bag), bevel_width=0.002, bevel_segments=1, subsurf=0, lump_amp=0.0, seed=481),
        # 6 gleaming tilted gold coins + faceted glowing emerald gem overflowing mouth!
        sculpt_clay(add_prim("PeekCoin0", 'cylinder', loc=(-0.036, -0.012, 0.282), rot=(0.55, 0.35, 0.2), r1=0.058, r2=0.058, depth=0.022, segments=14, mat=m["gold"], parent=loot_bag), bevel_width=0.005, bevel_segments=1, subsurf=0, lump_amp=0.001, seed=445),
        sculpt_clay(add_prim("PeekCoin1", 'cylinder', loc=( 0.052, -0.002, 0.294), rot=(-0.48, 0.58, 0.1), r1=0.056, r2=0.056, depth=0.022, segments=14, mat=m["gold"], parent=loot_bag), bevel_width=0.005, bevel_segments=1, subsurf=0, lump_amp=0.001, seed=446),
        sculpt_clay(add_prim("PeekCoin2", 'cylinder', loc=( 0.008, -0.038, 0.312), rot=(0.72, -0.22, 0.4), r1=0.054, r2=0.054, depth=0.022, segments=14, mat=m["gold"], parent=loot_bag), bevel_width=0.005, bevel_segments=1, subsurf=0, lump_amp=0.001, seed=447),
        sculpt_clay(add_prim("PeekCoin3", 'cylinder', loc=( 0.080,  0.032, 0.278), rot=(0.35, 0.85, -0.2), r1=0.050, r2=0.050, depth=0.020, segments=14, mat=m["gold"], parent=loot_bag), bevel_width=0.004, bevel_segments=1, subsurf=0, lump_amp=0.001, seed=448),
        sculpt_clay(add_prim("PeekCoin4", 'cylinder', loc=(-0.062,  0.028, 0.274), rot=(-0.30, -0.65, 0.3), r1=0.048, r2=0.048, depth=0.020, segments=14, mat=m["gold"], parent=loot_bag), bevel_width=0.004, bevel_segments=1, subsurf=0, lump_amp=0.001, seed=449),
        sculpt_clay(add_prim("PeekGem", 'icosphere', loc=(0.014, 0.032, 0.326), rot=(0.25, 0.42, 0.15), sub=1, radius=0.052, mat=m["gem_emerald"], parent=loot_bag), subsurf=0, lump_amp=0.0, seed=478),
    ]
    join_objects(bag_parts, "LootBagMesh")

    head = make_empty("Head", (0, -0.068, 0.345), parent=torso)
    hp = [
        sculpt_clay(add_prim("ThSkull", 'sphere', loc=(0, -0.005, 0.155), scale=(0.184, 0.178, 0.165), u_seg=16, v_seg=12, mat=m["goblin_sage"], parent=head), subsurf=0, lump_amp=0.007, lump_freq=6.5, seed=410),
        sculpt_clay(add_curved_loft("ThNose", [
            (0.0, -0.140, 0.180, 0.030, 0.024),
            (0.0, -0.195, 0.155, 0.032, 0.026),
            (0.0, -0.238, 0.128, 0.020, 0.018),
        ], segments=10, mat=m["goblin_light"], parent=head), subsurf=0, lump_amp=0.003, seed=417),
        # Plum burglar hood with raised center seam & organically draped curved tail
        sculpt_clay(add_prim("HoodDome", 'sphere', loc=(0, 0.024, 0.228), rot=(-0.18, 0, 0), scale=(0.208, 0.214, 0.165), u_seg=18, v_seg=12, mat=m["thief_hood"], parent=head), subsurf=0, lump_amp=0.008, lump_freq=6.5, seed=418),
        sculpt_clay(add_prim("HoodBrim", 'torus', loc=(0, -0.018, 0.246), rot=(0.12, 0, 0), major=0.184, minor=0.028, major_seg=20, min_seg=8, mat=m["thief_hood_dark"], parent=head), subsurf=0, lump_amp=0.005, seed=419),
        sculpt_clay(add_curved_loft("HoodSeam", [
            (0.0, -0.168, 0.268, 0.016, 0.012),
            (0.0, -0.080, 0.362, 0.016, 0.012),
            (0.0,  0.085, 0.368, 0.015, 0.012),
            (0.0,  0.220, 0.312, 0.014, 0.011),
        ], segments=7, mat=m["thief_hood_dark"], parent=head), subsurf=0, lump_amp=0.002, seed=479),
        sculpt_clay(add_curved_loft("HoodTail", [
            (0.0, 0.120, 0.268, 0.118, 0.105),
            (0.0, 0.225, 0.260, 0.088, 0.080),
            (0.0, 0.315, 0.210, 0.052, 0.046),
            (0.0, 0.368, 0.135, 0.018, 0.016),
        ], segments=12, mat=m["thief_hood"], parent=head), subsurf=0, lump_amp=0.008, seed=420),
        # Layered bandit bandana mask + dangling knot tails
        sculpt_clay(add_prim("Bandana", 'lathe', loc=(0, -0.015, 0.032), profile=[
            (0.148, 0.0), (0.194, 0.050), (0.186, 0.102)
        ], segments=20, cap_bottom=True, cap_top=True, mat=m["thief_hood_dark"], parent=head), subsurf=0, lump_amp=0.007, lump_freq=7.5, seed=422),
        sculpt_clay(add_prim("MaskFold", 'torus', loc=(0, -0.022, 0.072), rot=(0.08, 0, 0), major=0.178, minor=0.016, major_seg=20, min_seg=7, mat=m["thief_hood"], parent=head), subsurf=0, lump_amp=0.004, seed=427),
        sculpt_clay(add_prim("BandanaKnot", 'sphere', loc=(0, 0.178, 0.095), radius=0.038, u_seg=10, v_seg=7, mat=m["thief_hood"], parent=head), subsurf=0, lump_amp=0.004, seed=423),
        sculpt_clay(add_curved_loft("TieL", [(-0.018, 0.195, 0.085, 0.020, 0.010), (-0.045, 0.245, 0.035, 0.022, 0.009), (-0.068, 0.278, -0.028, 0.018, 0.008)], segments=7, mat=m["thief_hood"], parent=head), subsurf=0, lump_amp=0.002, seed=424),
        sculpt_clay(add_curved_loft("TieR", [( 0.018, 0.195, 0.085, 0.020, 0.010), ( 0.048, 0.242, 0.042, 0.021, 0.009), ( 0.072, 0.268, -0.018, 0.017, 0.008)], segments=7, mat=m["thief_hood"], parent=head), subsurf=0, lump_amp=0.002, seed=425),
    ]
    for s in (-1, 1):
        ex = s * 0.072
        hp.append(sculpt_clay(add_prim(f"ThSocket_{s}", 'sphere', loc=(ex, -0.138, 0.180), scale=(0.052, 0.040, 0.044), u_seg=10, v_seg=7, mat=m["goblin_dark"], parent=head), subsurf=0, lump_amp=0.002, seed=412 + s))
        hp.append(sculpt_clay(add_prim(f"ThEye_{s}", 'sphere', loc=(ex, -0.158, 0.180), radius=0.034, u_seg=10, v_seg=8, mat=m["eye_amber"], parent=head), subsurf=0, lump_amp=0.0, seed=413 + s))
        hp.append(sculpt_clay(add_prim(f"ThPupil_{s}", 'sphere', loc=(ex, -0.184, 0.180), radius=0.016, u_seg=8, v_seg=6, mat=m["eye_black"], parent=head), subsurf=0, lump_amp=0.0, seed=415 + s))
        hp.append(sculpt_clay(add_curved_loft(f"ThUpLid_{s}", [
            (ex - s * 0.038, -0.172, 0.190, 0.015, 0.014),
            (ex,             -0.184, 0.206, 0.017, 0.014),
            (ex + s * 0.038, -0.168, 0.202, 0.014, 0.012),
        ], segments=8, mat=m["goblin_sage"], parent=head), subsurf=0, lump_amp=0.002, seed=428 + s))
        hp.append(sculpt_clay(add_curved_loft(f"ThLowLid_{s}", [
            (ex - s * 0.034, -0.172, 0.158, 0.011, 0.010),
            (ex,             -0.182, 0.156, 0.012, 0.010),
            (ex + s * 0.034, -0.168, 0.158, 0.011, 0.010),
        ], segments=8, mat=m["goblin_sage"], parent=head), subsurf=0, lump_amp=0.0015, seed=430 + s))
        hp.extend(add_goblin_ear(
            f"ThEar_{s}", s, (s * 0.165, 0.012, 0.172),
            m["goblin_sage"], m["goblin_dark"], scale=0.98, droop=0.28, length=0.30, seed=432 + s * 4, parent=head,
        ))
    join_objects(hp, "HeadMesh")

    # Agile grabbing arms with seamless purple sleeve caps & cuffed burglar gloves
    for side, name in [(-1, "LeftArm"), (1, "RightArm")]:
        ap = make_empty(name, (side * 0.176, -0.010, 0.295), parent=torso)
        shld = (0.0, 0.0, 0.0)
        elbow = (side * 0.092, -0.030, -0.105)
        hand = (side * 0.118, -0.175, -0.148)
        parts = add_goblin_arm_limb(f"{name}_Limb", shld, elbow, hand, 0.048, 0.041, 0.034, m["goblin_sage"], ap, seed=450 + side, shoulder_cap=False)
        parts.append(sculpt_clay(add_prim(f"{name}_Cap", 'sphere', loc=(side * -0.004, 0.0, 0.002), radius=0.066, u_seg=12, v_seg=8, mat=m["thief_hood"], parent=ap), subsurf=0, lump_amp=0.003, seed=452 + side))
        cuff_pos = Vector(elbow).lerp(Vector(hand), 0.78)
        cuff_rot = tuple((Vector(hand) - Vector(elbow)).to_track_quat('Z', 'Y').to_euler('XYZ'))
        parts.append(sculpt_clay(add_prim(f"{name}_Cuff", 'torus', loc=tuple(cuff_pos), rot=cuff_rot, major=0.042, minor=0.014, major_seg=14, min_seg=6, mat=m["leather"], parent=ap), subsurf=0, lump_amp=0.002, seed=454 + side))
        parts.extend(add_goblin_hand(f"{name}_Glove", side, hand, (side * -0.15, -0.88, -0.35), m["leather_dark"], m["leather_dark"], None, scale=0.95, pose='open', seed=456 + side, parent=ap))
        join_objects(parts, f"{name}Mesh")

    for side, name in [(-1, "LeftLeg"), (1, "RightLeg")]:
        lp = make_empty(name, (side * 0.120, 0.0, 0.27), parent=root)
        boot_yaw = side * -0.08
        sole_levels = [
            (-0.268, 0.96, 0.000),
            (-0.258, 1.04, 0.000),
            (-0.236, 1.04, 0.000),
            (-0.228, 0.96, 0.000),
        ]
        upper_levels = [
            (-0.232, 0.94, 0.000),
            (-0.210, 0.98, 0.000),
            (-0.184, 0.88, 0.014),
            (-0.156, 0.68, 0.038),
        ]
        parts = add_goblin_leg_limb(f"{name}_Limb", (0, 0.0, 0.0), (side * 0.015, -0.062, -0.105), (side * 0.006, -0.014, -0.185), 0.068, 0.056, 0.048, m["thief_hood_dark"], lp, seed=460 + side)
        parts.extend([
            sculpt_clay(add_prim(f"{name}_BootCuff", 'torus', loc=(side * 0.006, -0.014, -0.145), major=0.062, minor=0.018, major_seg=14, min_seg=6, mat=m["leather"], parent=lp), subsurf=0, lump_amp=0.002, seed=462 + side),
            sculpt_clay(add_boot_shape(f"{name}_Sole", sole_levels, mat=m["leather_dark"], parent=lp, segs=18, cy=-0.058, half_len=0.118, yaw=boot_yaw), subsurf=0, lump_amp=0.0012, seed=464 + side),
            sculpt_clay(add_boot_shape(f"{name}_Upper", upper_levels, mat=m["leather_dark"], parent=lp, segs=18, cy=-0.058, half_len=0.114, yaw=boot_yaw), subsurf=0, lump_amp=0.0022, seed=466 + side),
            sculpt_clay(add_prim(f"{name}_Toe", 'sphere', loc=(side * 0.008, -0.118, -0.204), rot=(0, 0, boot_yaw), scale=(0.062, 0.054, 0.040), u_seg=10, v_seg=7, mat=m["leather"], parent=lp), subsurf=0, lump_amp=0.002, seed=468 + side),
        ])
        join_objects(parts, f"{name}Mesh")

    all_objs = list(bpy.context.scene.objects)
    ground_root(root, all_objs, mode='bottom', target_z=0.0, center_xy=True)
    author_goblin_thief_animations({
        "Torso": bpy.data.objects["Torso"],
        "Head": bpy.data.objects["Head"],
        "LeftArm": bpy.data.objects["LeftArm"],
        "RightArm": bpy.data.objects["RightArm"],
        "LeftLeg": bpy.data.objects["LeftLeg"],
        "RightLeg": bpy.data.objects["RightLeg"],
        "LootBag": bpy.data.objects["LootBag"],
    })
    export_asset("goblin_thief", all_objs)


def _anim_helpers(nodes):
    scene = bpy.context.scene
    scene.render.fps = 24
    scene.render.fps_base = 1.0
    scene.frame_start = 0
    scene.frame_end = 24
    rest_loc = {name: tuple(obj.location) for name, obj in nodes.items()}
    rest_rot = {name: tuple(obj.rotation_euler) for name, obj in nodes.items()}

    def rot_ch(keys_xyz):
        return {
            ("rotation_euler", 0): [(f, v[0]) for f, v in keys_xyz],
            ("rotation_euler", 1): [(f, v[1]) for f, v in keys_xyz],
            ("rotation_euler", 2): [(f, v[2]) for f, v in keys_xyz],
        }

    def loc_z_ch(base_z, keys_dz):
        return {("location", 2): [(f, base_z + dz) for f, dz in keys_dz]}

    def commit(clips):
        for clip_name, start_f, end_f, data, interp in clips:
            for name, ch in data.items():
                if name in nodes:
                    _push_nla_clip(nodes[name], clip_name, start_f, end_f, ch, interp=interp)
        for name, obj in nodes.items():
            if obj.animation_data:
                obj.animation_data.action = None
            obj.location = Vector(rest_loc[name])
            obj.rotation_euler = Euler(rest_rot[name], 'XYZ')
            obj.scale = Vector((1.0, 1.0, 1.0))
        scene.frame_set(0)
        bpy.context.view_layer.update()

    return rest_loc, rot_ch, loc_z_ch, commit


def author_goblin_grunt_animations(nodes):
    """Grunt: Idle (1.0s), swaggering Walk (0.667s), Overhead Club Smash Attack (0.583s)."""
    rest_loc, rot_ch, loc_z_ch, commit = _anim_helpers(nodes)
    idle = {
        "Torso": {
            **loc_z_ch(rest_loc["Torso"][2], [(0, 0.0), (6, 0.016), (12, 0.002), (18, 0.014), (24, 0.0)]),
            **rot_ch([(0, (0.04, 0.0, 0.0)), (6, (0.07, 0.015, -0.035)), (12, (0.04, 0.0, 0.01)), (18, (0.06, -0.015, 0.035)), (24, (0.04, 0.0, 0.0))]),
        },
        "Head": rot_ch([(0, (-0.02, 0.0, 0.0)), (6, (-0.04, 0.03, 0.08)), (12, (0.0, 0.0, -0.02)), (18, (-0.03, -0.03, -0.08)), (24, (-0.02, 0.0, 0.0))]),
        "RightArm": rot_ch([(0, (0.0, 0.0, 0.0)), (6, (-0.10, -0.04, 0.0)), (12, (0.02, -0.01, 0.0)), (18, (-0.08, -0.03, 0.0)), (24, (0.0, 0.0, 0.0))]),
        "LeftArm": rot_ch([(0, (0.0, 0.0, 0.0)), (6, (0.06, 0.03, 0.0)), (12, (-0.02, 0.01, 0.0)), (18, (0.05, 0.02, 0.0)), (24, (0.0, 0.0, 0.0))]),
        "LeftLeg": rot_ch([(0, (0.0, 0.0, 0.0)), (24, (0.0, 0.0, 0.0))]),
        "RightLeg": rot_ch([(0, (0.0, 0.0, 0.0)), (24, (0.0, 0.0, 0.0))]),
    }
    walk = {
        "Torso": {
            **loc_z_ch(rest_loc["Torso"][2], [(0, 0.008), (2, -0.008), (4, 0.034), (6, 0.020), (8, 0.008), (10, -0.008), (12, 0.034), (14, 0.020), (16, 0.008)]),
            **rot_ch([
                (0, (0.12, -0.055, -0.14)), (2, (0.14, -0.035, -0.08)), (4, (0.08, 0.0, 0.0)), (6, (0.10, 0.035, 0.08)),
                (8, (0.12, 0.055, 0.14)), (10, (0.14, 0.035, 0.08)), (12, (0.08, 0.0, 0.0)), (14, (0.10, -0.035, -0.08)),
                (16, (0.12, -0.055, -0.14)),
            ]),
        },
        "Head": rot_ch([
            (0, (-0.06, 0.04, 0.11)), (2, (0.02, 0.02, 0.06)), (4, (-0.08, 0.0, 0.0)), (6, (-0.04, -0.02, -0.06)),
            (8, (-0.06, -0.04, -0.11)), (10, (0.02, -0.02, -0.06)), (12, (-0.08, 0.0, 0.0)), (14, (-0.04, 0.02, 0.06)),
            (16, (-0.06, 0.04, 0.11)),
        ]),
        "LeftLeg": rot_ch([
            (0, (-0.52, 0.0, 0.0)), (2, (-0.30, 0.0, 0.0)), (4, (0.06, 0.0, 0.0)), (6, (0.28, 0.0, 0.0)),
            (8, (0.36, 0.0, 0.0)), (10, (0.20, 0.0, 0.0)), (12, (-0.08, 0.0, 0.0)), (14, (-0.34, 0.0, 0.0)), (16, (-0.52, 0.0, 0.0)),
        ]),
        "RightLeg": rot_ch([
            (0, (0.36, 0.0, 0.0)), (2, (0.20, 0.0, 0.0)), (4, (-0.08, 0.0, 0.0)), (6, (-0.34, 0.0, 0.0)),
            (8, (-0.52, 0.0, 0.0)), (10, (-0.30, 0.0, 0.0)), (12, (0.06, 0.0, 0.0)), (14, (0.28, 0.0, 0.0)), (16, (0.36, 0.0, 0.0)),
        ]),
        "RightArm": rot_ch([
            (0, (-0.38, -0.10, 0.0)), (2, (-0.20, -0.08, 0.0)), (4, (0.04, -0.06, 0.0)), (6, (0.20, -0.08, 0.0)),
            (8, (0.32, -0.10, 0.0)), (10, (0.16, -0.08, 0.0)), (12, (-0.06, -0.06, 0.0)), (14, (-0.24, -0.08, 0.0)), (16, (-0.38, -0.10, 0.0)),
        ]),
        "LeftArm": rot_ch([
            (0, (0.44, 0.08, 0.0)), (2, (0.22, 0.06, 0.0)), (4, (-0.08, 0.04, 0.0)), (6, (-0.34, 0.06, 0.0)),
            (8, (-0.54, 0.08, 0.0)), (10, (-0.30, 0.06, 0.0)), (12, (0.08, 0.04, 0.0)), (14, (0.28, 0.06, 0.0)), (16, (0.44, 0.08, 0.0)),
        ]),
    }
    attack = {
        "Torso": {
            **loc_z_ch(rest_loc["Torso"][2], [(0, 0.0), (2, 0.015), (4, 0.030), (6, 0.012), (8, -0.025), (10, -0.018), (12, -0.005), (14, 0.0)]),
            **rot_ch([
                (0, (0.0, 0.0, 0.0)), (2, (-0.10, 0.02, 0.22)), (4, (-0.18, 0.05, 0.38)), (6, (0.06, 0.0, 0.05)),
                (8, (0.32, -0.04, -0.34)), (10, (0.28, -0.03, -0.28)), (12, (0.12, -0.01, -0.12)), (14, (0.0, 0.0, 0.0)),
            ]),
        },
        "Head": rot_ch([
            (0, (0.0, 0.0, 0.0)), (2, (0.06, 0.0, -0.18)), (4, (0.10, -0.03, -0.32)), (6, (-0.04, 0.0, -0.04)),
            (8, (-0.18, 0.03, 0.26)), (10, (-0.14, 0.02, 0.22)), (12, (-0.06, 0.0, 0.10)), (14, (0.0, 0.0, 0.0)),
        ]),
        "RightArm": rot_ch([
            (0, (0.0, 0.0, 0.0)), (2, (1.45, -0.18, 0.0)), (4, (2.92, -0.26, 0.0)), (6, (4.10, -0.18, 0.0)),
            (8, (5.18, -0.08, 0.0)), (10, (5.32, -0.06, 0.0)), (12, (5.78, -0.03, 0.0)), (14, (2.0 * math.pi, 0.0, 0.0)),
        ]),
        "LeftArm": rot_ch([
            (0, (0.0, 0.0, 0.0)), (2, (-0.42, 0.12, 0.0)), (4, (-0.84, 0.20, 0.0)), (6, (-0.18, 0.22, 0.0)),
            (8, (0.48, 0.18, 0.0)), (10, (0.42, 0.14, 0.0)), (12, (0.18, 0.06, 0.0)), (14, (0.0, 0.0, 0.0)),
        ]),
        "LeftLeg": rot_ch([(0, (0.0, 0.0, 0.0)), (4, (-0.28, 0.0, 0.0)), (8, (-0.36, 0.0, 0.0)), (10, (-0.28, 0.0, 0.0)), (14, (0.0, 0.0, 0.0))]),
        "RightLeg": rot_ch([(0, (0.0, 0.0, 0.0)), (4, (0.24, 0.0, 0.0)), (8, (0.32, 0.0, 0.0)), (10, (0.24, 0.0, 0.0)), (14, (0.0, 0.0, 0.0))]),
    }
    commit([("Idle", 0, 24, idle, 'BEZIER'), ("Walk", 0, 16, walk, 'LINEAR'), ("Attack", 0, 14, attack, 'LINEAR')])


def author_goblin_bomber_animations(nodes):
    """Bomber: twitchy Idle (1.0s), scurrying Walk (0.667s), Overhand Bomb Lob Attack (0.583s)."""
    rest_loc, rot_ch, loc_z_ch, commit = _anim_helpers(nodes)
    idle = {
        "Torso": {
            **loc_z_ch(rest_loc["Torso"][2], [(0, 0.0), (4, 0.018), (8, 0.002), (14, 0.020), (18, 0.002), (24, 0.0)]),
            **rot_ch([(0, (0.06, 0.0, 0.0)), (6, (0.10, -0.025, 0.045)), (12, (0.05, 0.0, -0.01)), (18, (0.09, 0.025, -0.045)), (24, (0.06, 0.0, 0.0))]),
        },
        "Head": rot_ch([(0, (-0.03, 0.0, 0.0)), (4, (-0.06, 0.05, -0.10)), (10, (-0.02, -0.04, 0.08)), (16, (-0.05, 0.03, -0.06)), (24, (-0.03, 0.0, 0.0))]),
        "RightArm": rot_ch([(0, (-0.04, -0.06, 0.0)), (6, (-0.18, -0.08, 0.0)), (12, (-0.02, -0.06, 0.0)), (18, (-0.16, -0.08, 0.0)), (24, (-0.04, -0.06, 0.0))]),
        "LeftArm": rot_ch([(0, (0.0, 0.02, 0.0)), (6, (0.12, 0.06, 0.0)), (12, (-0.04, 0.02, 0.0)), (18, (0.10, 0.05, 0.0)), (24, (0.0, 0.02, 0.0))]),
        "LeftLeg": rot_ch([(0, (0.0, 0.0, 0.0)), (24, (0.0, 0.0, 0.0))]),
        "RightLeg": rot_ch([(0, (0.0, 0.0, 0.0)), (24, (0.0, 0.0, 0.0))]),
    }
    walk = {
        "Torso": {
            **loc_z_ch(rest_loc["Torso"][2], [(0, 0.008), (2, -0.006), (4, 0.032), (6, 0.018), (8, 0.008), (10, -0.006), (12, 0.032), (14, 0.018), (16, 0.008)]),
            **rot_ch([
                (0, (0.15, -0.04, -0.10)), (2, (0.17, -0.02, -0.06)), (4, (0.11, 0.0, 0.0)), (6, (0.13, 0.02, 0.06)),
                (8, (0.15, 0.04, 0.10)), (10, (0.17, 0.02, 0.06)), (12, (0.11, 0.0, 0.0)), (14, (0.13, -0.02, -0.06)), (16, (0.15, -0.04, -0.10)),
            ]),
        },
        "Head": rot_ch([
            (0, (-0.08, 0.03, 0.08)), (2, (0.0, 0.02, 0.04)), (4, (-0.10, 0.0, 0.0)), (6, (-0.05, -0.02, -0.04)),
            (8, (-0.08, -0.03, -0.08)), (10, (0.0, -0.02, -0.04)), (12, (-0.10, 0.0, 0.0)), (14, (-0.05, 0.02, 0.04)), (16, (-0.08, 0.03, 0.08)),
        ]),
        "LeftLeg": rot_ch([
            (0, (-0.54, 0.0, 0.0)), (2, (-0.30, 0.0, 0.0)), (4, (0.08, 0.0, 0.0)), (6, (0.30, 0.0, 0.0)),
            (8, (0.38, 0.0, 0.0)), (10, (0.20, 0.0, 0.0)), (12, (-0.08, 0.0, 0.0)), (14, (-0.36, 0.0, 0.0)), (16, (-0.54, 0.0, 0.0)),
        ]),
        "RightLeg": rot_ch([
            (0, (0.38, 0.0, 0.0)), (2, (0.20, 0.0, 0.0)), (4, (-0.08, 0.0, 0.0)), (6, (-0.36, 0.0, 0.0)),
            (8, (-0.54, 0.0, 0.0)), (10, (-0.30, 0.0, 0.0)), (12, (0.08, 0.0, 0.0)), (14, (0.30, 0.0, 0.0)), (16, (0.38, 0.0, 0.0)),
        ]),
        "RightArm": rot_ch([
            (0, (-0.28, -0.14, 0.0)), (4, (-0.12, -0.12, 0.0)), (8, (-0.32, -0.15, 0.0)), (12, (-0.12, -0.12, 0.0)), (16, (-0.28, -0.14, 0.0)),
        ]),
        "LeftArm": rot_ch([
            (0, (0.42, 0.08, 0.0)), (2, (0.20, 0.06, 0.0)), (4, (-0.08, 0.05, 0.0)), (6, (-0.34, 0.06, 0.0)),
            (8, (-0.52, 0.08, 0.0)), (10, (-0.28, 0.06, 0.0)), (12, (0.08, 0.05, 0.0)), (14, (0.26, 0.06, 0.0)), (16, (0.42, 0.08, 0.0)),
        ]),
    }
    attack = {
        "Torso": {
            **loc_z_ch(rest_loc["Torso"][2], [(0, 0.0), (2, -0.010), (4, 0.015), (6, 0.024), (8, 0.008), (10, -0.012), (12, 0.0), (14, 0.0)]),
            **rot_ch([
                (0, (0.0, 0.0, 0.0)), (2, (-0.06, 0.03, 0.24)), (4, (-0.16, 0.06, 0.44)), (6, (0.02, 0.02, 0.08)),
                (8, (0.22, -0.04, -0.32)), (10, (0.26, -0.05, -0.38)), (12, (0.12, -0.02, -0.16)), (14, (0.0, 0.0, 0.0)),
            ]),
        },
        "Head": rot_ch([
            (0, (0.0, 0.0, 0.0)), (2, (0.05, -0.02, -0.20)), (4, (0.10, -0.04, -0.36)), (6, (-0.02, 0.0, -0.06)),
            (8, (-0.12, 0.03, 0.24)), (10, (-0.14, 0.04, 0.28)), (12, (-0.06, 0.02, 0.12)), (14, (0.0, 0.0, 0.0)),
        ]),
        "RightArm": rot_ch([
            (0, (0.0, 0.0, 0.0)), (2, (1.28, -0.26, 0.0)), (4, (2.88, -0.44, 0.0)), (6, (4.08, -0.32, 0.0)),
            (8, (4.94, -0.16, 0.0)), (10, (5.46, -0.06, 0.0)), (12, (5.88, -0.03, 0.0)), (14, (2.0 * math.pi, 0.0, 0.0)),
        ]),
        "LeftArm": rot_ch([
            (0, (0.0, 0.0, 0.0)), (2, (-0.38, 0.14, 0.0)), (4, (-0.82, 0.20, 0.0)), (6, (-0.28, 0.24, 0.0)),
            (8, (0.34, 0.22, 0.0)), (10, (0.48, 0.14, 0.0)), (12, (0.20, 0.06, 0.0)), (14, (0.0, 0.0, 0.0)),
        ]),
        "LeftLeg": rot_ch([(0, (0.0, 0.0, 0.0)), (4, (-0.28, 0.0, 0.0)), (8, (-0.32, 0.0, 0.0)), (10, (-0.22, 0.0, 0.0)), (14, (0.0, 0.0, 0.0))]),
        "RightLeg": rot_ch([(0, (0.0, 0.0, 0.0)), (4, (0.24, 0.0, 0.0)), (8, (0.28, 0.0, 0.0)), (10, (0.20, 0.0, 0.0)), (14, (0.0, 0.0, 0.0))]),
    }
    commit([("Idle", 0, 24, idle, 'BEZIER'), ("Walk", 0, 16, walk, 'LINEAR'), ("Attack", 0, 14, attack, 'LINEAR')])


def author_goblin_brute_animations(nodes):
    """Brute: heavy breathing Idle (1.0s), stomping Walk (0.833s), Double-Fist Ground Slam Attack (0.667s)."""
    rest_loc, rot_ch, loc_z_ch, commit = _anim_helpers(nodes)
    idle = {
        "Torso": {
            **loc_z_ch(rest_loc["Torso"][2], [(0, 0.0), (6, 0.022), (12, 0.004), (18, 0.018), (24, 0.0)]),
            **rot_ch([(0, (0.04, 0.0, 0.0)), (6, (0.01, 0.015, -0.025)), (12, (0.04, 0.0, 0.005)), (18, (0.02, -0.015, 0.025)), (24, (0.04, 0.0, 0.0))]),
        },
        "Head": rot_ch([(0, (0.0, 0.0, 0.0)), (6, (-0.04, 0.03, 0.045)), (12, (0.02, 0.0, -0.01)), (18, (-0.03, -0.03, -0.045)), (24, (0.0, 0.0, 0.0))]),
        "RightArm": rot_ch([(0, (0.0, -0.04, 0.0)), (6, (-0.06, -0.10, 0.0)), (12, (0.02, -0.04, 0.0)), (18, (-0.04, -0.09, 0.0)), (24, (0.0, -0.04, 0.0))]),
        "LeftArm": rot_ch([(0, (0.0, 0.04, 0.0)), (6, (-0.04, 0.09, 0.0)), (12, (0.02, 0.04, 0.0)), (18, (-0.06, 0.10, 0.0)), (24, (0.0, 0.04, 0.0))]),
        "LeftLeg": rot_ch([(0, (0.0, 0.0, 0.0)), (24, (0.0, 0.0, 0.0))]),
        "RightLeg": rot_ch([(0, (0.0, 0.0, 0.0)), (24, (0.0, 0.0, 0.0))]),
    }
    walk = {
        "Torso": {
            **loc_z_ch(rest_loc["Torso"][2], [(0, 0.004), (3, -0.024), (5, 0.026), (8, 0.014), (10, 0.004), (13, -0.024), (15, 0.026), (18, 0.014), (20, 0.004)]),
            **rot_ch([
                (0, (0.10, -0.075, -0.12)), (3, (0.13, -0.055, -0.07)), (5, (0.06, 0.0, 0.0)), (8, (0.08, 0.055, 0.07)),
                (10, (0.10, 0.075, 0.12)), (13, (0.13, 0.055, 0.07)), (15, (0.06, 0.0, 0.0)), (18, (0.08, -0.055, -0.07)), (20, (0.10, -0.075, -0.12)),
            ]),
        },
        "Head": rot_ch([
            (0, (-0.04, 0.055, 0.09)), (5, (-0.06, 0.0, 0.0)), (10, (-0.04, -0.055, -0.09)), (15, (-0.06, 0.0, 0.0)), (20, (-0.04, 0.055, 0.09)),
        ]),
        "LeftLeg": rot_ch([
            (0, (-0.42, 0.0, 0.0)), (3, (-0.22, 0.0, 0.0)), (5, (0.05, 0.0, 0.0)), (8, (0.22, 0.0, 0.0)),
            (10, (0.28, 0.0, 0.0)), (13, (0.14, 0.0, 0.0)), (15, (-0.06, 0.0, 0.0)), (18, (-0.28, 0.0, 0.0)), (20, (-0.42, 0.0, 0.0)),
        ]),
        "RightLeg": rot_ch([
            (0, (0.28, 0.0, 0.0)), (3, (0.14, 0.0, 0.0)), (5, (-0.06, 0.0, 0.0)), (8, (-0.28, 0.0, 0.0)),
            (10, (-0.42, 0.0, 0.0)), (13, (-0.22, 0.0, 0.0)), (15, (0.05, 0.0, 0.0)), (18, (0.22, 0.0, 0.0)), (20, (0.28, 0.0, 0.0)),
        ]),
        "RightArm": rot_ch([
            (0, (-0.40, -0.10, 0.0)), (5, (0.04, -0.06, 0.0)), (10, (0.34, -0.10, 0.0)), (15, (-0.06, -0.06, 0.0)), (20, (-0.40, -0.10, 0.0)),
        ]),
        "LeftArm": rot_ch([
            (0, (0.34, 0.10, 0.0)), (5, (-0.06, 0.06, 0.0)), (10, (-0.40, 0.10, 0.0)), (15, (0.04, 0.06, 0.0)), (20, (0.34, 0.10, 0.0)),
        ]),
    }
    attack = {
        "Torso": {
            **loc_z_ch(rest_loc["Torso"][2], [(0, 0.0), (3, 0.025), (6, 0.055), (8, 0.010), (10, -0.060), (12, -0.048), (14, -0.016), (16, 0.0)]),
            **rot_ch([
                (0, (0.0, 0.0, 0.0)), (3, (-0.12, 0.0, 0.0)), (6, (-0.22, 0.0, 0.0)), (8, (0.14, 0.0, 0.0)),
                (10, (0.44, 0.0, 0.0)), (12, (0.38, 0.0, 0.0)), (14, (0.16, 0.0, 0.0)), (16, (0.0, 0.0, 0.0)),
            ]),
        },
        "Head": rot_ch([
            (0, (0.0, 0.0, 0.0)), (3, (-0.10, 0.0, 0.0)), (6, (-0.24, 0.0, 0.0)), (8, (0.04, 0.0, 0.0)),
            (10, (0.18, 0.0, 0.0)), (12, (0.14, 0.0, 0.0)), (14, (0.06, 0.0, 0.0)), (16, (0.0, 0.0, 0.0)),
        ]),
        "RightArm": rot_ch([
            (0, (0.0, 0.0, 0.0)), (3, (1.55, -0.26, 0.0)), (6, (2.78, -0.36, 0.0)), (8, (4.05, -0.22, 0.0)),
            (10, (5.24, -0.10, 0.0)), (12, (5.36, -0.08, 0.0)), (14, (5.84, -0.04, 0.0)), (16, (2.0 * math.pi, 0.0, 0.0)),
        ]),
        "LeftArm": rot_ch([
            (0, (0.0, 0.0, 0.0)), (3, (1.55, 0.26, 0.0)), (6, (2.78, 0.36, 0.0)), (8, (4.05, 0.22, 0.0)),
            (10, (5.24, 0.10, 0.0)), (12, (5.36, 0.08, 0.0)), (14, (5.84, 0.04, 0.0)), (16, (2.0 * math.pi, 0.0, 0.0)),
        ]),
        "LeftLeg": rot_ch([(0, (0.0, 0.0, 0.0)), (6, (-0.18, 0.0, 0.0)), (10, (-0.34, 0.0, 0.0)), (12, (-0.28, 0.0, 0.0)), (16, (0.0, 0.0, 0.0))]),
        "RightLeg": rot_ch([(0, (0.0, 0.0, 0.0)), (6, (0.14, 0.0, 0.0)), (10, (0.28, 0.0, 0.0)), (12, (0.22, 0.0, 0.0)), (16, (0.0, 0.0, 0.0))]),
    }
    commit([("Idle", 0, 24, idle, 'BEZIER'), ("Walk", 0, 20, walk, 'LINEAR'), ("Attack", 0, 16, attack, 'LINEAR')])


def author_goblin_thief_animations(nodes):
    """Thief: stealth Idle (1.0s), rapid tiptoe Walk (0.583s), Darting Snatch Attack (0.500s).
    CRITICAL: ONLY keyframes rotation_euler on LootBag (NEVER scale) so runtime coin-steal scaling works!
    """
    rest_loc, rot_ch, loc_z_ch, commit = _anim_helpers(nodes)
    idle = {
        "Torso": {
            **loc_z_ch(rest_loc["Torso"][2], [(0, 0.0), (6, 0.012), (12, -0.004), (18, 0.012), (24, 0.0)]),
            **rot_ch([(0, (0.10, 0.0, 0.0)), (6, (0.13, 0.02, -0.04)), (12, (0.10, 0.0, 0.0)), (18, (0.13, -0.02, 0.04)), (24, (0.10, 0.0, 0.0))]),
        },
        "Head": rot_ch([(0, (-0.06, 0.0, 0.0)), (6, (-0.08, 0.04, 0.18)), (12, (-0.06, 0.0, -0.04)), (18, (-0.08, -0.04, -0.18)), (24, (-0.06, 0.0, 0.0))]),
        "RightArm": rot_ch([(0, (-0.08, -0.04, 0.0)), (6, (-0.22, -0.06, 0.0)), (12, (-0.06, -0.04, 0.0)), (18, (-0.16, -0.05, 0.0)), (24, (-0.08, -0.04, 0.0))]),
        "LeftArm": rot_ch([(0, (-0.06, 0.04, 0.0)), (6, (-0.16, 0.05, 0.0)), (12, (-0.06, 0.04, 0.0)), (18, (-0.22, 0.06, 0.0)), (24, (-0.06, 0.04, 0.0))]),
        "LeftLeg": rot_ch([(0, (0.0, 0.0, 0.0)), (24, (0.0, 0.0, 0.0))]),
        "RightLeg": rot_ch([(0, (0.0, 0.0, 0.0)), (24, (0.0, 0.0, 0.0))]),
        "LootBag": rot_ch([(0, (0.0, 0.0, 0.0)), (6, (0.04, 0.05, -0.02)), (12, (-0.02, 0.0, 0.01)), (18, (0.04, -0.04, 0.02)), (24, (0.0, 0.0, 0.0))]),
    }
    walk = {
        "Torso": {
            **loc_z_ch(rest_loc["Torso"][2], [(0, 0.008), (2, -0.010), (4, 0.028), (7, 0.008), (9, -0.010), (11, 0.028), (14, 0.008)]),
            **rot_ch([
                (0, (0.20, -0.05, -0.14)), (2, (0.22, -0.03, -0.08)), (4, (0.16, 0.0, 0.0)), (7, (0.20, 0.05, 0.14)),
                (9, (0.22, 0.03, 0.08)), (11, (0.16, 0.0, 0.0)), (14, (0.20, -0.05, -0.14)),
            ]),
        },
        "Head": rot_ch([
            (0, (-0.12, 0.04, 0.12)), (4, (-0.14, 0.0, 0.0)), (7, (-0.12, -0.04, -0.12)), (11, (-0.14, 0.0, 0.0)), (14, (-0.12, 0.04, 0.12)),
        ]),
        "LeftLeg": rot_ch([
            (0, (-0.58, 0.0, 0.0)), (2, (-0.28, 0.0, 0.0)), (4, (0.14, 0.0, 0.0)), (7, (0.42, 0.0, 0.0)),
            (9, (0.18, 0.0, 0.0)), (11, (-0.20, 0.0, 0.0)), (14, (-0.58, 0.0, 0.0)),
        ]),
        "RightLeg": rot_ch([
            (0, (0.42, 0.0, 0.0)), (2, (0.18, 0.0, 0.0)), (4, (-0.20, 0.0, 0.0)), (7, (-0.58, 0.0, 0.0)),
            (9, (-0.28, 0.0, 0.0)), (11, (0.14, 0.0, 0.0)), (14, (0.42, 0.0, 0.0)),
        ]),
        "RightArm": rot_ch([
            (0, (-0.52, -0.08, 0.0)), (4, (0.04, -0.06, 0.0)), (7, (0.38, -0.08, 0.0)), (11, (-0.10, -0.06, 0.0)), (14, (-0.52, -0.08, 0.0)),
        ]),
        "LeftArm": rot_ch([
            (0, (0.38, 0.08, 0.0)), (4, (-0.10, 0.06, 0.0)), (7, (-0.52, 0.08, 0.0)), (11, (0.04, 0.06, 0.0)), (14, (0.38, 0.08, 0.0)),
        ]),
        "LootBag": rot_ch([
            (0, (0.08, 0.10, -0.05)), (4, (-0.06, 0.0, 0.0)), (7, (0.08, -0.10, 0.05)), (11, (-0.06, 0.0, 0.0)), (14, (0.08, 0.10, -0.05)),
        ]),
    }
    attack = {
        "Torso": {
            **loc_z_ch(rest_loc["Torso"][2], [(0, 0.0), (2, -0.032), (4, 0.014), (6, -0.010), (8, -0.016), (10, -0.004), (12, 0.0)]),
            **rot_ch([
                (0, (0.0, 0.0, 0.0)), (2, (-0.10, 0.0, 0.12)), (4, (0.30, -0.04, -0.18)), (6, (0.38, -0.03, -0.10)),
                (8, (0.16, 0.03, 0.16)), (10, (0.06, 0.01, 0.06)), (12, (0.0, 0.0, 0.0)),
            ]),
        },
        "Head": rot_ch([
            (0, (0.0, 0.0, 0.0)), (2, (0.06, 0.0, -0.10)), (4, (-0.18, 0.0, 0.12)), (6, (-0.22, 0.0, 0.06)),
            (8, (-0.08, 0.0, -0.10)), (12, (0.0, 0.0, 0.0)),
        ]),
        "RightArm": rot_ch([
            (0, (0.0, 0.0, 0.0)), (2, (0.48, -0.14, 0.0)), (4, (-1.12, -0.12, 0.0)), (6, (-1.24, 0.08, 0.0)),
            (8, (-0.34, 0.20, 0.0)), (10, (-0.14, 0.08, 0.0)), (12, (0.0, 0.0, 0.0)),
        ]),
        "LeftArm": rot_ch([
            (0, (0.0, 0.0, 0.0)), (2, (0.42, 0.14, 0.0)), (4, (-0.98, 0.14, 0.0)), (6, (-1.10, -0.06, 0.0)),
            (8, (-0.28, -0.14, 0.0)), (10, (-0.10, -0.06, 0.0)), (12, (0.0, 0.0, 0.0)),
        ]),
        "LeftLeg": rot_ch([(0, (0.0, 0.0, 0.0)), (2, (-0.22, 0.0, 0.0)), (6, (-0.38, 0.0, 0.0)), (8, (-0.22, 0.0, 0.0)), (12, (0.0, 0.0, 0.0))]),
        "RightLeg": rot_ch([(0, (0.0, 0.0, 0.0)), (2, (0.20, 0.0, 0.0)), (6, (0.34, 0.0, 0.0)), (8, (0.20, 0.0, 0.0)), (12, (0.0, 0.0, 0.0))]),
        "LootBag": rot_ch([(0, (0.0, 0.0, 0.0)), (2, (-0.08, -0.06, 0.04)), (6, (0.14, 0.12, -0.06)), (8, (-0.06, -0.08, 0.04)), (12, (0.0, 0.0, 0.0))]),
    }
    commit([("Idle", 0, 24, idle, 'BEZIER'), ("Walk", 0, 14, walk, 'LINEAR'), ("Attack", 0, 12, attack, 'LINEAR')])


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
