"""
Renders 4 real animated 12-fps stop-motion claymation 3D trailer shots in Blender 5.2.3 LTS EEVEE
directly from `public/models/*.glb` (outputs duplicated 24fps PNG frames into `trailer/frames/shot_*/`).
"""
import math
import os
import shutil
import bpy
from mathutils import Vector, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
MODELS_DIR = os.path.join(REPO_ROOT, "public", "models")
FRAMES_ROOT = os.path.join(REPO_ROOT, "trailer", "frames")

W, H = 1280, 720


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    for eng in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT", "CYCLES"):
        try:
            scene.render.engine = eng
            break
        except Exception:
            continue
    if hasattr(scene, "eevee"):
        for attr, val in (("taa_render_samples", 12), ("use_raytracing", False), ("use_gtao", True)):
            if hasattr(scene.eevee, attr):
                try:
                    setattr(scene.eevee, attr, val)
                except Exception:
                    pass
    scene.render.resolution_x = W
    scene.render.resolution_y = H
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.view_settings.view_transform = (
        "AgX"
        if "AgX" in [i.identifier for i in scene.view_settings.bl_rna.properties["view_transform"].enum_items]
        else "Standard"
    )
    world = bpy.data.worlds.new("World")
    scene.world = world
    if world.node_tree is None:
        world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.045, 0.038, 0.070, 1.0)
        bg.inputs["Strength"].default_value = 0.65
    return scene


def add_area(scene, name, loc, energy, color, size=3.5, target=(0, 0, 0.8)):
    ld = bpy.data.lights.new(name, type="AREA")
    ld.energy = energy
    ld.color = color
    ld.size = size
    lo = bpy.data.objects.new(name, ld)
    scene.collection.objects.link(lo)
    lo.location = Vector(loc)
    lo.rotation_euler = (Vector(target) - lo.location).to_track_quat("-Z", "Y").to_euler()
    return lo


def add_point(scene, name, loc, energy, color, radius=0.4):
    ld = bpy.data.lights.new(name, type="POINT")
    ld.energy = energy
    ld.color = color
    ld.shadow_soft_size = radius
    lo = bpy.data.objects.new(name, ld)
    scene.collection.objects.link(lo)
    lo.location = Vector(loc)
    return lo


def add_studio_lights(scene, target=(0, 0, 0.7)):
    add_area(scene, "Key", (5.5, -6.5, 6.2), 780.0, (1.0, 0.84, 0.62), size=4.2, target=target)
    add_area(scene, "Fill", (-6.2, -3.5, 4.0), 260.0, (0.56, 0.70, 1.0), size=5.0, target=target)
    add_area(scene, "Rim", (-1.5, 7.5, 4.8), 520.0, (0.64, 0.56, 1.0), size=4.0, target=target)


def make_camera(scene, lens=38.0):
    cd = bpy.data.cameras.new("TrailerCam")
    cd.lens = lens
    cam = bpy.data.objects.new("TrailerCam", cd)
    scene.collection.objects.link(cam)
    scene.camera = cam
    return cam


def aim_cam(cam, loc, target):
    cam.location = Vector(loc)
    cam.rotation_euler = (Vector(target) - cam.location).to_track_quat("-Z", "Y").to_euler()


def import_glb(scene, slug, loc=(0, 0, 0), rot_z=0.0, scale=1.0):
    path = os.path.join(MODELS_DIR, f"{slug}.glb")
    before = set(scene.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new_objs = [o for o in scene.objects if o not in before]
    roots = [o for o in new_objs if o.parent is None]
    wrap = bpy.data.objects.new(f"inst_{slug}", None)
    scene.collection.objects.link(wrap)
    wrap.location = Vector(loc)
    wrap.rotation_euler = Euler((0.0, 0.0, rot_z), "XYZ")
    wrap.scale = Vector((scale, scale, scale))
    for r in roots:
        r.parent = wrap
    return wrap, new_objs


def find_child(objs, name_part):
    low = name_part.lower()
    for o in objs:
        if o.name.lower() == low or o.name.lower().startswith(low + "."):
            return o
    for o in objs:
        if low in o.name.lower():
            return o
    return None


def tint_objs(objs, color, emission=None, em_strength=0.0):
    for o in objs:
        if o.type != "MESH" or not o.data:
            continue
        for i, mat in enumerate(o.data.materials):
            if not mat:
                continue
            m = mat.copy()
            if m.use_nodes:
                bsdf = m.node_tree.nodes.get("Principled BSDF")
                if bsdf:
                    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
                    if emission and "Emission Color" in bsdf.inputs:
                        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
                        bsdf.inputs["Emission Strength"].default_value = em_strength
            o.data.materials[i] = m


def render_stepped(scene, shot_id, n_out_frames, update_fn):
    """Render every 2nd frame (12fps stop-motion!) and duplicate to 24fps PNG sequence."""
    out_dir = os.path.join(FRAMES_ROOT, shot_id)
    if os.path.exists(out_dir):
        shutil.rmtree(out_dir)
    os.makedirs(out_dir, exist_ok=True)
    n_unique = (n_out_frames + 1) // 2
    for u in range(n_unique):
        f_idx = u * 2
        t = f_idx / max(1, n_out_frames - 1)
        update_fn(u, f_idx, t)
        p0 = os.path.join(out_dir, f"frame_{f_idx + 1:04d}.png")
        scene.render.filepath = p0
        bpy.ops.render.render(write_still=True)
        if f_idx + 2 <= n_out_frames:
            p1 = os.path.join(out_dir, f"frame_{f_idx + 2:04d}.png")
            shutil.copyfile(p0, p1)
        if u % 10 == 0 or u == n_unique - 1:
            print(f"[{shot_id}] rendered {u + 1}/{n_unique} unique frames ({n_out_frames} @ 24fps)", flush=True)


def build_floor_grid(scene, xs, ys, cracked_set=()):
    for x in xs:
        for y in ys:
            slug = "floor_cracked" if (x, y) in cracked_set else ("floor_tile_a" if (x + y) % 2 == 0 else "floor_tile_b")
            import_glb(scene, slug, loc=(x * 2.0, y * 2.0, 0.0))


def shot_1_hook():
    """0.0-4.5s (108 frames): Cutaway mossy dungeon corner; Alchemist steps in holding glowing Ember."""
    scene = reset_scene()
    add_studio_lights(scene, target=(0.0, 0.0, 0.9))
    add_point(scene, "TorchL", (-1.8, 1.5, 1.7), 120.0, (1.0, 0.56, 0.16))
    add_point(scene, "BreachGlow", (0.2, 2.2, 1.2), 160.0, (1.0, 0.44, 0.12))

    build_floor_grid(scene, (-2, -1, 0, 1, 2), (-1, 0, 1))
    for x in (-2, -1, 1, 2):
        import_glb(scene, "wall_solid", loc=(x * 2.0, 3.0, 0.0))
    import_glb(scene, "wall_cracked", loc=(0.0, 3.0, 0.0))
    for y in (-1, 0, 1):
        import_glb(scene, "wall_solid", loc=(-5.0, y * 2.0, 0.0), rot_z=math.pi * 0.5)
    import_glb(scene, "wall_arch", loc=(3.2, 1.0, 0.0), rot_z=math.pi * 0.5)
    import_glb(scene, "torch_sconce", loc=(-2.0, 2.65, 1.25))
    import_glb(scene, "torch_sconce", loc=(2.0, 2.65, 1.25))
    import_glb(scene, "urn_tall", loc=(-2.5, 1.6, 0.0), rot_z=0.4)
    import_glb(scene, "urn_round", loc=(-2.9, 0.9, 0.0), rot_z=1.1)
    import_glb(scene, "chest_gilded", loc=(2.0, 1.55, 0.0), rot_z=-0.45)
    import_glb(scene, "powder_keg", loc=(1.1, 1.85, 0.0))

    alch, alch_objs = import_glb(scene, "alchemist", loc=(-1.2, -0.8, 0.0), rot_z=-0.42)
    r_arm = find_child(alch_objs, "RightArm")
    ember, _ = import_glb(scene, "potion_ember", loc=(-0.7, -0.6, 0.72), scale=1.0)
    cam = make_camera(scene, lens=40.0)

    def upd(u, f, t):
        ease = t * t * (3 - 2 * t)
        ax = -1.35 + ease * 1.45
        ay = -0.95 + ease * 0.55
        bob = abs(math.sin(u * 0.65)) * 0.07
        alch.location = Vector((ax, ay, bob))
        alch.rotation_euler.z = 0.25 + math.sin(u * 0.12) * 0.18
        if r_arm:
            r_arm.rotation_euler.x = -0.55 + math.sin(u * 0.3) * 0.12
        ember.location = Vector((ax + 0.42, ay - 0.18, 0.88 + bob))
        ember.rotation_euler.z = u * 0.15
        aim_cam(cam, (2.6 - ease * 0.9, -6.8 + ease * 1.35, 3.85 - ease * 0.6), (ax + 0.25, ay + 0.8, 0.95))

    render_stepped(scene, "shot_1", 108, upd)


def shot_2_combat():
    """4.5-9.5s (120 frames): Alchemist hurls Ember & Gas over sarcophagus; goblins scatter + puffs."""
    scene = reset_scene()
    add_studio_lights(scene, target=(0.0, 0.4, 0.8))
    add_point(scene, "BrazierPt", (0.2, -0.4, 1.3), 130.0, (1.0, 0.52, 0.14))

    build_floor_grid(scene, (-2, -1, 0, 1, 2), (-1, 0, 1))
    for x in (-2, -1, 0, 1, 2):
        import_glb(scene, "wall_solid", loc=(x * 2.0, 3.0, 0.0))
    import_glb(scene, "sarcophagus", loc=(-0.3, -0.1, 0.0), rot_z=0.18)
    import_glb(scene, "brazier", loc=(1.2, -0.6, 0.0))
    import_glb(scene, "torch_sconce", loc=(0.0, 2.65, 1.25))

    alch, _ = import_glb(scene, "alchemist", loc=(-2.5, -0.6, 0.0), rot_z=1.35)
    grunt, _ = import_glb(scene, "goblin_grunt", loc=(1.7, 0.8, 0.0), rot_z=-1.6)
    bomber, _ = import_glb(scene, "goblin_bomber", loc=(2.4, 0.1, 0.0), rot_z=-1.9)

    ember, _ = import_glb(scene, "potion_ember", loc=(-2.0, -0.5, 1.1))
    gas, _ = import_glb(scene, "potion_gas", loc=(-2.0, -0.5, 1.1))

    puffs_fire = []
    for i in range(6):
        pf, p_objs = import_glb(scene, "clay_puff", loc=(1.9, 0.5, 0.3), scale=0.01)
        col = (1.0, 0.52, 0.12) if i % 2 == 0 else (0.98, 0.25, 0.10)
        tint_objs(p_objs, col, col, 0.85)
        puffs_fire.append(pf)

    puffs_gas = []
    for i in range(5):
        pg, g_objs = import_glb(scene, "clay_puff", loc=(1.5, 0.6, 0.25), scale=0.01)
        tint_objs(g_objs, (0.42, 0.92, 0.22), (0.38, 0.95, 0.20), 0.62)
        puffs_gas.append(pg)

    cam = make_camera(scene, lens=36.0)

    def upd(u, f, t):
        # Ember throw arc t in [0.05..0.38]
        if 0.05 <= t <= 0.38:
            ft = (t - 0.05) / 0.33
            ember.location = Vector((-2.1 + ft * 4.0, -0.5 + ft * 1.1, 1.1 + 4 * 1.9 * ft * (1 - ft)))
            ember.rotation_euler = Euler((ft * 9.0, ft * 5.0, 0), "XYZ")
            ember.scale = Vector((1.1, 1.1, 1.1))
        else:
            ember.scale = Vector((0.001, 0.001, 0.001))

        # Gas throw arc t in [0.30..0.60]
        if 0.30 <= t <= 0.60:
            ft = (t - 0.30) / 0.30
            gas.location = Vector((-2.1 + ft * 3.5, -0.4 + ft * 1.0, 1.1 + 4 * 1.7 * ft * (1 - ft)))
            gas.rotation_euler = Euler((ft * 8.0, ft * 4.0, 0), "XYZ")
            gas.scale = Vector((1.1, 1.1, 1.1))
        else:
            gas.scale = Vector((0.001, 0.001, 0.001))

        # Fire explosion blooms after t=0.38
        for i, pf in enumerate(puffs_fire):
            if t >= 0.36:
                bt = min(1.0, (t - 0.36) / 0.42)
                ang = i * (2 * math.pi / len(puffs_fire))
                dist = 0.25 + bt * 1.15
                sc = (math.sin(bt * math.pi) * 1.05) if bt < 1.0 else 0.001
                pf.location = Vector((1.9 + math.cos(ang) * dist, 0.55 + math.sin(ang) * dist, 0.35 + bt * 1.25))
                pf.scale = Vector((max(0.001, sc), max(0.001, sc), max(0.001, sc)))
                pf.rotation_euler.z = u * 0.2 + i
            else:
                pf.scale = Vector((0.001, 0.001, 0.001))

        # Gas cloud expands & lingers after t=0.58
        for i, pg in enumerate(puffs_gas):
            if t >= 0.58:
                gt = min(1.0, (t - 0.58) / 0.35)
                ang = i * (2 * math.pi / len(puffs_gas)) + u * 0.04
                dist = 0.35 + gt * 1.05
                sc = 0.55 + gt * 0.65 + math.sin(u * 0.3 + i) * 0.08
                pg.location = Vector((1.5 + math.cos(ang) * dist, 0.65 + math.sin(ang) * dist, 0.32 + math.sin(u * 0.25 + i) * 0.14))
                pg.scale = Vector((sc, sc * 0.8, sc))
            else:
                pg.scale = Vector((0.001, 0.001, 0.001))

        # Goblins panic hop & scatter!
        sc_t = max(0.0, t - 0.35)
        grunt.location = Vector((1.7 + sc_t * 1.35, 0.8 + sc_t * 0.5, abs(math.sin(u * 0.8)) * 0.22 if sc_t > 0 else 0.0))
        bomber.location = Vector((2.4 + sc_t * 0.9, 0.1 - sc_t * 0.7, abs(math.cos(u * 0.85)) * 0.18 if sc_t > 0 else 0.0))
        alch.location = Vector((-2.5 + math.sin(t * math.pi) * 0.35, -0.6, abs(math.sin(u * 0.5)) * 0.05))
        aim_cam(cam, (0.3 + t * 0.7, -6.9 + t * 0.7, 4.15 - t * 0.35), (0.35, 0.4, 0.75))

    render_stepped(scene, "shot_2", 120, upd)


def shot_3_traps_thief_chest():
    """9.5-15.0s (132 frames): Tracking past all 4 traps to Goblin Thief & hollow chest opening -110 deg."""
    scene = reset_scene()
    add_studio_lights(scene, target=(1.2, 0.2, 0.6))
    add_point(scene, "ChestGlow", (3.7, 0.3, 1.0), 140.0, (1.0, 0.78, 0.30))

    build_floor_grid(scene, (-2, -1, 0, 1, 2, 3), (-1, 0, 1))
    for x in (-2, -1, 0, 1, 2, 3):
        import_glb(scene, "wall_solid", loc=(x * 2.0, 2.8, 0.0))

    _, sp_objs = import_glb(scene, "trap_spikes", loc=(-2.3, 0.1, 0.0))
    spikes_node = find_child(sp_objs, "Spikes")
    import_glb(scene, "trap_flame", loc=(-0.5, 0.2, 0.0))
    import_glb(scene, "trap_goo", loc=(1.1, -0.2, 0.0))
    _, pent_objs = import_glb(scene, "trap_pentagram", loc=(1.5, 1.35, 0.0))
    pent_star = find_child(pent_objs, "PentagramStar")

    thief, _ = import_glb(scene, "goblin_thief", loc=(2.4, 0.15, 0.0), rot_z=-1.1)
    for ci, (cx, cy) in enumerate(((2.9, -0.35), (3.1, -0.15), (3.35, -0.45), (3.25, 0.05))):
        import_glb(scene, "coin_clay", loc=(cx, cy, 0.0))

    chest, ch_objs = import_glb(scene, "chest_gilded", loc=(3.75, 0.45, 0.0), rot_z=-0.52)
    lid = find_child(ch_objs, "Lid")
    padlock = find_child(ch_objs, "Padlock")
    cam = make_camera(scene, lens=40.0)

    def upd(u, f, t):
        # Spikes snap up around t=0.22
        if spikes_node:
            if t < 0.16:
                spikes_node.location.z = -0.34
            elif t < 0.26:
                spikes_node.location.z = -0.20
            else:
                spikes_node.location.z = 0.0
        # Pentagram pulses
        if pent_star:
            pent_star.rotation_euler.z = u * 0.08
        # Thief scurries eagerly toward gold
        thief.location = Vector((1.95 + t * 1.15, 0.15 - math.sin(t * math.pi) * 0.25, abs(math.sin(u * 0.9)) * 0.08))
        # Hollow chest lid swings cleanly open backward (negative X in Blender/glTF!)
        if lid and padlock:
            if t >= 0.58:
                ot = min(1.0, (t - 0.58) / 0.20)
                padlock.hide_render = True
                lid.rotation_euler.x = 1.92 * ot  # Verify sign: in Blender local -Y forward -> +X rotates lid backward!
            else:
                padlock.hide_render = False
                lid.rotation_euler.x = 0.0
        # Smooth tracking pan left -> right ending framed tightly on thief + open hollow chest!
        ease = t * t * (3 - 2 * t)
        tx = -1.6 + ease * 4.8
        aim_cam(cam, (tx - 0.4, -4.9 + ease * 0.7, 3.2 - ease * 0.5), (tx + 0.3, 0.25, 0.55))

    render_stepped(scene, "shot_3", 132, upd)


def shot_5_room_collapse():
    """20.5-25.5s (120 frames): Breach Mortar detonates Volatile Keystone Chamber."""
    scene = reset_scene()
    add_studio_lights(scene, target=(0.0, 0.4, 1.0))
    add_point(scene, "KSGlow", (0.0, 0.6, 1.5), 260.0, (0.85, 0.26, 1.0))

    build_floor_grid(scene, (-2, -1, 0, 1, 2), (-1, 0, 1), cracked_set={(x, y) for x in (-1, 0, 1) for y in (-1, 0, 1)})
    walls = []
    for x in (-2, -1, 0, 1, 2):
        walls.append(import_glb(scene, "wall_solid", loc=(x * 2.0, 3.0, 0.0))[0])
    ks, _ = import_glb(scene, "pillar_keystone", loc=(0.0, 0.7, 0.0))
    keg, _ = import_glb(scene, "powder_keg", loc=(1.1, 0.4, 0.0))
    brute, _ = import_glb(scene, "goblin_brute", loc=(-1.3, 0.3, 0.0), rot_z=0.6)
    breach, _ = import_glb(scene, "potion_breach", loc=(-3.2, -1.6, 1.2))

    blast_puffs = []
    for i in range(10):
        bp, b_objs = import_glb(scene, "clay_puff", loc=(0.0, 0.6, 0.4), scale=0.01)
        col = (0.76, 0.24, 1.0) if i % 3 == 0 else ((1.0, 0.56, 0.14) if i % 3 == 1 else (0.98, 0.22, 0.08))
        tint_objs(b_objs, col, col, 1.1)
        blast_puffs.append(bp)

    rubble = []
    for i in range(12):
        slug = "rubble_chunk_a" if i % 2 == 0 else ("rubble_chunk_b" if i % 3 == 0 else "timber_beam")
        rb, _ = import_glb(scene, slug, loc=(0.0, 0.8, 0.6), scale=0.01)
        rubble.append((rb, i * (2 * math.pi / 12.0), 2.5 + (i % 4) * 1.1))

    cam = make_camera(scene, lens=35.0)

    def upd(u, f, t):
        # Violet Breach mortar incoming t [0.0..0.28]
        if t < 0.28:
            ft = t / 0.28
            breach.location = Vector((-3.2 + ft * 3.2, -1.6 + ft * 2.2, 1.2 + 4 * 1.9 * ft * (1 - ft)))
            breach.rotation_euler = Euler((ft * 10, ft * 6, 0), "XYZ")
            breach.scale = Vector((1.25, 1.25, 1.25))
            ks.scale = Vector((1, 1, 1))
            keg.scale = Vector((1, 1, 1))
            brute.location = Vector((-1.3, 0.3, 0.0))
        else:
            breach.scale = Vector((0.001, 0.001, 0.001))
            bt = (t - 0.28) / 0.72
            ks.location.z = -bt * 2.6
            ks.rotation_euler.y = bt * 0.65
            keg.scale = Vector((0.001, 0.001, 0.001))
            brute.location = Vector((-1.3 - bt * 2.2, 0.3 - bt * 1.2, max(0.0, math.sin(bt * math.pi) * 1.8)))
            brute.rotation_euler.x = -bt * 2.5
            for wi, w in enumerate(walls):
                if wi in (1, 2, 3):
                    w.location.z = -max(0.0, (bt - 0.08 * wi)) * 1.4
                    w.rotation_euler.x = max(0.0, bt - 0.08 * wi) * 0.45

        for i, bp in enumerate(blast_puffs):
            if t >= 0.26:
                bt = min(1.0, (t - 0.26) / 0.65)
                ang = i * (2 * math.pi / len(blast_puffs))
                r = 0.2 + bt * (2.6 + (i % 3) * 0.6)
                sc = math.sin(min(1.0, bt * 1.25) * math.pi) * (1.55 + (i % 2) * 0.4)
                bp.location = Vector((math.cos(ang) * r, 0.6 + math.sin(ang) * r * 0.7, 0.45 + bt * (2.2 + (i % 3) * 0.5)))
                bp.scale = Vector((max(0.001, sc), max(0.001, sc), max(0.001, sc)))
                bp.rotation_euler.z = u * 0.18 + i
            else:
                bp.scale = Vector((0.001, 0.001, 0.001))

        for i, (rb, ang, spd) in enumerate(rubble):
            if t >= 0.28:
                dt_s = (t - 0.28) * 3.2
                rx = math.cos(ang) * spd * dt_s
                ry = 0.6 + math.sin(ang) * spd * dt_s * 0.7
                rz = max(0.12, 0.65 + (3.2 + (i % 3) * 1.2) * dt_s - 4.8 * dt_s * dt_s)
                rb.location = Vector((rx, ry, rz))
                rb.rotation_euler = Euler((dt_s * 4.5 + i, dt_s * 3.2, dt_s * 2.8), "XYZ")
                rb.scale = Vector((1.0, 1.0, 1.0))
            else:
                rb.scale = Vector((0.001, 0.001, 0.001))

        # Camera trauma shake on blast!
        sh = 0.22 * math.exp(-(t - 0.28) * 4.5) if t >= 0.28 else 0.0
        sx = math.sin(u * 3.7) * sh
        sz = math.cos(u * 4.9) * sh
        aim_cam(cam, (sx + 1.2 - t * 1.8, -7.2 + t * 0.9, 3.6 + sz), (0.0, 0.7, 1.05))

    render_stepped(scene, "shot_5", 120, upd)


if __name__ == "__main__":
    os.makedirs(FRAMES_ROOT, exist_ok=True)
    shot_1_hook()
    shot_2_combat()
    shot_3_traps_thief_chest()
    shot_5_room_collapse()
    print("ALL_BLENDER_TRAILER_SHOTS_DONE", flush=True)
