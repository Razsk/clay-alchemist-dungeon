"""
Studio turnaround, inspection quad-sheet, and final 4-shot showcase renderer
for all 4 goblin GLBs (Blender 5.2.3 LTS, EEVEE + AgX).

Usage:
  E:/Blender/blender.exe --background --python blender/scripts/render_goblin_turnaround.py -- \
    --all --mode turnaround --out-dir public/progress/goblins/iter0 --iter-label iter0

  E:/Blender/blender.exe --background --python blender/scripts/render_goblin_turnaround.py -- \
    --all --mode final4 --out-dir public/progress/goblins
"""
import math
import os
import sys
import tempfile
import bpy
import numpy as np
from mathutils import Vector

_SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
_REPO_ROOT = os.path.abspath(os.path.join(_SCRIPT_DIR, "..", ".."))
MODELS_DIR = os.path.join(_REPO_ROOT, "public", "models")

ALL_GOBLINS = ["goblin_grunt", "goblin_bomber", "goblin_brute", "goblin_thief"]

# Peak pose frame presets (evaluated when Walk/Attack NLA tracks exist)
FINAL_WALK_FRAME = {
    "goblin_grunt": 0,
    "goblin_bomber": 0,
    "goblin_brute": 0,
    "goblin_thief": 0,
}

FINAL_ATTACK_FRAME = {
    "goblin_grunt": 7,
    "goblin_bomber": 5,
    "goblin_brute": 11,
    "goblin_thief": 6,
}


def parse_args():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    opts = {
        "slugs": [],
        "all": False,
        "out_dir": os.path.join(_REPO_ROOT, "public", "progress", "goblins"),
        "mode": "turnaround",
        "iter_label": "iter0",
        "walk_frame": None,
        "attack_frame": None,
    }
    i = 0
    while i < len(args):
        a = args[i]
        if a == "--slug" and i + 1 < len(args):
            opts["slugs"].append(args[i + 1].strip()); i += 2
        elif a == "--all":
            opts["all"] = True; i += 1
        elif a == "--out-dir" and i + 1 < len(args):
            opts["out_dir"] = args[i + 1]; i += 2
        elif a == "--mode" and i + 1 < len(args):
            opts["mode"] = args[i + 1].strip(); i += 2
        elif a == "--iter-label" and i + 1 < len(args):
            opts["iter_label"] = args[i + 1].strip(); i += 2
        elif a == "--walk-frame" and i + 1 < len(args):
            opts["walk_frame"] = int(args[i + 1]); i += 2
        elif a == "--attack-frame" and i + 1 < len(args):
            opts["attack_frame"] = int(args[i + 1]); i += 2
        else:
            i += 1
    if opts["all"] or not opts["slugs"]:
        opts["slugs"] = list(ALL_GOBLINS)
    opts["out_dir"] = os.path.abspath(opts["out_dir"])
    return opts


def setup_engine(scene, width=640, height=480):
    for eng in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT", "CYCLES"):
        try:
            scene.render.engine = eng
            break
        except Exception:
            continue
    if scene.render.engine == "CYCLES":
        scene.cycles.samples = 24
        scene.cycles.use_denoising = False
    scene.render.fps = 24
    scene.render.fps_base = 1.0
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    transforms = [i.identifier for i in scene.view_settings.bl_rna.properties["view_transform"].enum_items]
    scene.view_settings.view_transform = "AgX" if "AgX" in transforms else "Standard"
    scene.view_settings.exposure = 0.22


def setup_world(scene):
    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    if world.node_tree is None:
        world.use_nodes = True
    bg = next((n for n in world.node_tree.nodes if n.type == "BACKGROUND"), None)
    if bg:
        bg.inputs["Color"].default_value = (0.045, 0.040, 0.064, 1.0)
        bg.inputs["Strength"].default_value = 0.72


def add_light(scene, name, loc, energy, color, size=2.2, target=(0, 0, 0.55)):
    ldata = bpy.data.lights.new(name, type="AREA")
    ldata.energy = energy
    ldata.color = color
    ldata.size = size
    lobj = bpy.data.objects.new(name, ldata)
    scene.collection.objects.link(lobj)
    lobj.location = Vector(loc)
    lobj.rotation_euler = (Vector(target) - lobj.location).to_track_quat("-Z", "Y").to_euler()
    return lobj


def make_mat(name, color, roughness=0.82, metallic=0.0):
    mat = bpy.data.materials.new(name)
    if mat.node_tree is None:
        mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    return mat


def add_studio_stage(scene, plinth_radius=0.66, show_arrow=False):
    bpy.ops.mesh.primitive_plane_add(size=20.0, location=(0, 0, -0.028))
    floor = bpy.context.active_object
    floor.name = "_StageFloor"
    floor.data.materials.append(make_mat("StageFloor", (0.10, 0.09, 0.13), roughness=0.92))

    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=plinth_radius, depth=0.056, location=(0, 0, -0.028))
    plinth = bpy.context.active_object
    plinth.name = "_StagePlinth"
    plinth.data.materials.append(make_mat("Plinth", (0.19, 0.16, 0.22), roughness=0.78))

    bpy.ops.mesh.primitive_torus_add(
        major_segments=48, minor_segments=10,
        major_radius=plinth_radius, minor_radius=0.013, location=(0, 0, -0.002),
    )
    rim = bpy.context.active_object
    rim.name = "_StageRim"
    rim.data.materials.append(make_mat("PlinthRim", (0.62, 0.44, 0.20), roughness=0.42, metallic=0.58))

    if show_arrow:
        bpy.ops.mesh.primitive_cone_add(
            vertices=3, radius1=0.068, radius2=0.0, depth=0.125,
            location=(0, -(plinth_radius - 0.13), 0.003),
        )
        arrow = bpy.context.active_object
        arrow.name = "_StageArrow"
        arrow.rotation_euler = (math.pi * 0.5, 0.0, 0.0)
        arrow.scale = (1.0, 0.14, 1.0)
        arrow.data.materials.append(make_mat("DirArrow", (0.94, 0.64, 0.22), roughness=0.42, metallic=0.35))


def compute_bounds(scene):
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    xs, ys, zs = [], [], []
    for o in scene.objects:
        if o.type == "MESH" and not o.name.startswith("_Stage"):
            eo = o.evaluated_get(deps)
            mesh = eo.to_mesh()
            if len(mesh.vertices) > 0:
                mat = eo.matrix_world
                for v in mesh.vertices:
                    w = mat @ v.co
                    xs.append(w.x); ys.append(w.y); zs.append(w.z)
            eo.to_mesh_clear()
    if not xs:
        return Vector((0, 0, 0.5)), 1.0, 0.5, (Vector((0, 0, 0)), Vector((0, 0, 1)))
    bmin = Vector((min(xs), min(ys), min(zs)))
    bmax = Vector((max(xs), max(ys), max(zs)))
    c = 0.5 * (bmin + bmax)
    h = max(0.3, bmax.z - bmin.z)
    rx = 0.5 * (bmax.x - bmin.x)
    ry = 0.5 * (bmax.y - bmin.y)
    max_r = max(0.25, math.hypot(rx, ry))
    return c, h, max_r, (bmin, bmax)


def aim_camera(cam, eye, target, lens=48.0):
    cam.data.lens = lens
    cam.location = Vector(eye)
    cam.rotation_euler = (Vector(target) - cam.location).to_track_quat("-Z", "Y").to_euler()


def build_scene(glb_path, show_arrow=False):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    setup_world(scene)
    bpy.ops.import_scene.gltf(filepath=glb_path)

    center, height, max_r, (bmin, bmax) = compute_bounds(scene)
    plinth_r = max(0.58, min(0.95, max_r * 1.25))
    add_studio_stage(scene, plinth_radius=plinth_r, show_arrow=show_arrow)

    scale = max(0.85, height / 1.05)
    tz = center.z
    add_light(scene, "Key", (2.3 * scale, -2.5 * scale, 2.5 * scale), 195.0 * scale * scale, (1.0, 0.89, 0.72), size=2.0 * scale, target=(0, 0, tz))
    add_light(scene, "Fill", (-2.6 * scale, -1.7 * scale, 1.4 * scale), 82.0 * scale * scale, (0.70, 0.80, 1.0), size=2.6 * scale, target=(0, 0, tz))
    add_light(scene, "Rim", (-1.5 * scale, 2.6 * scale, 2.1 * scale), 165.0 * scale * scale, (0.78, 0.74, 1.0), size=1.8 * scale, target=(0, 0, tz + 0.15 * height))
    add_light(scene, "BackKey", (2.2 * scale, 2.3 * scale, 1.7 * scale), 105.0 * scale * scale, (1.0, 0.84, 0.64), size=1.8 * scale, target=(0, 0, tz))

    cdata = bpy.data.cameras.new("Cam")
    cam = bpy.data.objects.new("Cam", cdata)
    scene.collection.objects.link(cam)
    scene.camera = cam

    return scene, cam, center, height, max_r, (bmin, bmax)


def clear_nla_and_rest(scene):
    # Attack frame 0 is guaranteed exact zero rest pose (both feet planted flat at z=0)
    if not activate_clip(scene, "Attack"):
        if not activate_clip(scene, "Idle"):
            for obj in scene.objects:
                ad = obj.animation_data
                if ad:
                    ad.action = None
                    for t in ad.nla_tracks:
                        t.mute = True
    scene.frame_set(0)
    bpy.context.view_layer.update()


def activate_clip(scene, clip_name):
    found = 0
    for obj in scene.objects:
        ad = obj.animation_data
        if not ad:
            continue
        ad.action = None
        for t in ad.nla_tracks:
            is_match = (t.name == clip_name) or t.name.startswith(clip_name + ".")
            t.mute = not is_match
            if is_match:
                found += 1
    return found > 0


def stitch_quad(paths, out_path, gap=6, bg_rgba=(0.06, 0.05, 0.08, 1.0)):
    """Stitch 4 images (tl, tr, bl, br) into a 2x2 PNG sheet."""
    imgs = []
    for p in paths:
        im = bpy.data.images.load(p, check_existing=False)
        w, h = im.size[0], im.size[1]
        arr = np.array(im.pixels[:], dtype=np.float32).reshape((h, w, 4))
        imgs.append(arr)
        bpy.data.images.remove(im)

    h, w, _ = imgs[0].shape
    tw = w * 2 + gap
    th = h * 2 + gap
    canvas = np.zeros((th, tw, 4), dtype=np.float32)
    canvas[:, :, :] = np.array(bg_rgba, dtype=np.float32)
    # Blender image pixels origin is bottom-left!
    canvas[h + gap:th, 0:w, :] = imgs[0]      # TL: hero 3/4
    canvas[h + gap:th, w + gap:tw, :] = imgs[1]  # TR: face close-up
    canvas[0:h, 0:w, :] = imgs[2]             # BL: side profile
    canvas[0:h, w + gap:tw, :] = imgs[3]      # BR: back 3/4

    out_path = os.path.abspath(out_path)
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    out_img = bpy.data.images.new("QuadOut", width=tw, height=th, alpha=False, float_buffer=False)
    out_img.pixels[:] = canvas.ravel().tolist()
    out_img.filepath_raw = out_path
    out_img.file_format = "PNG"
    out_img.save()
    bpy.data.images.remove(out_img)
    print(f"[QUAD] Saved {out_path} ({tw}x{th})")


def render_turnaround_for(slug, out_dir, iter_label):
    glb_path = os.path.join(MODELS_DIR, f"{slug}.glb")
    if not os.path.exists(glb_path):
        raise FileNotFoundError(f"Missing GLB: {glb_path}")
    scene, cam, c, h, max_r, (bmin, bmax) = build_scene(glb_path, show_arrow=False)
    clear_nla_and_rest(scene)

    d = max(1.95, h * 2.15, max_r * 3.15)
    head_z = bmin.z + h * 0.72
    face_dist = max(1.05, h * 1.15)

    # Slightly different face height for brute (has tall keg above head!)
    if slug == "goblin_brute":
        head_z = bmin.z + h * 0.62
        face_dist = max(1.45, h * 1.25)

    os.makedirs(out_dir, exist_ok=True)
    setup_engine(scene, width=640, height=480)

    shots = [
        ("hero34",  (c.x + d * 0.56, c.y - d * 0.84, bmin.z + h * 0.88), (c.x, c.y, bmin.z + h * 0.50), 48.0),
        ("face",    (c.x + face_dist * 0.14, bmin.y - face_dist * 0.90, head_z + h * 0.12), (c.x, c.y - max_r * 0.18, head_z), 56.0),
        ("side",    (c.x + d * 1.02, c.y - 0.04, bmin.z + h * 0.58), (c.x, c.y + 0.02, bmin.z + h * 0.50), 48.0),
        ("back34",  (c.x - d * 0.58, c.y + d * 0.84, bmin.z + h * 0.92), (c.x, c.y + 0.02, bmin.z + h * 0.50), 48.0),
    ]

    with tempfile.TemporaryDirectory() as td:
        paths = []
        for tag, eye, tgt, lens in shots:
            aim_camera(cam, eye, tgt, lens)
            fp = os.path.join(td, f"{slug}_{tag}.png")
            scene.render.filepath = fp
            bpy.ops.render.render(write_still=True)
            paths.append(fp)

        quad_path = os.path.join(out_dir, f"{slug}_{iter_label}_quad.png")
        stitch_quad(paths, quad_path)

        # Save standalone hero portrait for evolution strip comparison
        import shutil
        hero_path = os.path.join(out_dir, f"{slug}_{iter_label}_hero.png")
        shutil.copyfile(paths[0], hero_path)
        print(f"[HERO] Saved {hero_path} (h={h:.2f}m)")


def render_final4_for(slug, out_dir, walk_frame_override=None, attack_frame_override=None):
    glb_path = os.path.join(MODELS_DIR, f"{slug}.glb")
    if not os.path.exists(glb_path):
        raise FileNotFoundError(f"Missing GLB: {glb_path}")
    target_dir = os.path.join(out_dir, slug)
    os.makedirs(target_dir, exist_ok=True)

    scene, cam, c, h, max_r, (bmin, bmax) = build_scene(glb_path, show_arrow=True)
    setup_engine(scene, width=800, height=680)

    d = max(1.90, h * 2.15, max_r * 3.10)
    head_z = bmin.z + h * (0.62 if slug == "goblin_brute" else 0.72)
    face_dist = max(1.05, h * (1.22 if slug == "goblin_brute" else 1.12))

    # Shot 1: Hero 3/4 Portrait (rest pose, hide arrow for clean beauty shot)
    arrow = bpy.data.objects.get("_StageArrow")
    if arrow:
        arrow.hide_render = True
    clear_nla_and_rest(scene)
    aim_camera(cam, (c.x + d * 0.56, c.y - d * 0.85, bmin.z + h * 0.86), (c.x, c.y, bmin.z + h * 0.50), 50.0)
    s1 = os.path.join(target_dir, "shot1_hero34.png")
    scene.render.filepath = s1
    bpy.ops.render.render(write_still=True)
    print(f"[FINAL4] {s1}")

    # Shot 2: Close-Up Face & Head
    aim_camera(cam, (c.x + face_dist * 0.16, bmin.y - face_dist * 0.88, head_z + h * 0.12), (c.x, c.y - max_r * 0.18, head_z), 58.0)
    s2 = os.path.join(target_dir, "shot2_closeup.png")
    scene.render.filepath = s2
    bpy.ops.render.render(write_still=True)
    print(f"[FINAL4] {s2}")

    # Shot 3: Walk Cycle Mid-Stride (side-3/4 showing stride + plinth arrow)
    if arrow:
        arrow.hide_render = False
    wf = walk_frame_override if walk_frame_override is not None else FINAL_WALK_FRAME.get(slug, 0)
    has_walk = activate_clip(scene, "Walk")
    scene.frame_set(wf if has_walk else 0)
    bpy.context.view_layer.update()
    walk_side = -1.0 if slug == "goblin_grunt" else 1.0
    aim_camera(cam, (c.x + walk_side * d * 0.96, c.y - d * 0.36, bmin.z + h * 0.68), (c.x, c.y - 0.02, bmin.z + h * 0.49), 46.0)
    s3 = os.path.join(target_dir, "shot3_walk.png")
    scene.render.filepath = s3
    bpy.ops.render.render(write_still=True)
    print(f"[FINAL4] {s3} (walk={has_walk}, f={wf})")

    # Shot 4: Signature Attack Peak Action (dynamic front-3/4 slightly low hero angle)
    af = attack_frame_override if attack_frame_override is not None else FINAL_ATTACK_FRAME.get(slug, 8)
    has_atk = activate_clip(scene, "Attack")
    scene.frame_set(af if has_atk else 0)
    bpy.context.view_layer.update()
    # Recompute slightly wider distance for raised weapon / overhead slam
    _, h_atk, r_atk, (amin, amax) = compute_bounds(scene)
    d_atk = max(d * 1.12, h_atk * 2.15, r_atk * 3.10)
    az = 0.5 * (amin.z + amax.z)
    aim_camera(cam, (c.x + d_atk * 0.68, c.y - d_atk * 0.78, amin.z + h_atk * 0.62), (c.x, c.y - 0.04, az), 46.0)
    s4 = os.path.join(target_dir, "shot4_attack.png")
    scene.render.filepath = s4
    bpy.ops.render.render(write_still=True)
    print(f"[FINAL4] {s4} (attack={has_atk}, f={af})")


def main():
    opts = parse_args()
    for slug in opts["slugs"]:
        if opts["mode"] == "turnaround":
            render_turnaround_for(slug, opts["out_dir"], opts["iter_label"])
        elif opts["mode"] == "final4":
            render_final4_for(slug, opts["out_dir"], opts["walk_frame"], opts["attack_frame"])
        else:
            raise ValueError(f"Unknown mode: {opts['mode']}")


if __name__ == "__main__":
    main()
