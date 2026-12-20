"""
Studio 6-frame horizontal contact-sheet renderer for goblin GLB animations (Blender 5.2.3 LTS).
Imports public/models/<slug>.glb and renders:
  - public/progress/goblins/<slug>/walk_strip.png   (6 frames across Walk cycle)
  - public/progress/goblins/<slug>/attack_strip.png (6 key frames across Attack arc)

Usage:
  E:/Blender/blender.exe --background --python blender/scripts/render_goblin_anims.py -- --all
  E:/Blender/blender.exe --background --python blender/scripts/render_goblin_anims.py -- --slug goblin_grunt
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
OUT_BASE = os.path.join(_REPO_ROOT, "public", "progress", "goblins")

FRAME_W = 420
FRAME_H = 480
GAP = 6

CLIP_FRAMES = {
    "goblin_grunt": {
        "Walk": [0, 2, 4, 6, 8, 12],
        "Attack": [0, 3, 5, 7, 9, 12],
    },
    "goblin_bomber": {
        "Walk": [0, 2, 4, 6, 8, 12],
        "Attack": [0, 3, 5, 7, 9, 12],
    },
    "goblin_brute": {
        "Walk": [0, 3, 6, 10, 14, 18],
        "Attack": [0, 4, 6, 8, 11, 14],
    },
    "goblin_thief": {
        "Walk": [0, 2, 4, 6, 8, 12],
        "Attack": [0, 2, 4, 6, 8, 10],
    },
}


def parse_args():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    slugs = []
    use_all = False
    i = 0
    while i < len(args):
        if args[i] == "--slug" and i + 1 < len(args):
            slugs.append(args[i + 1].strip()); i += 2
        elif args[i] == "--all":
            use_all = True; i += 1
        else:
            i += 1
    if use_all or not slugs:
        return list(CLIP_FRAMES.keys())
    return slugs


def setup_engine(scene, width=FRAME_W, height=FRAME_H):
    for eng in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT", "CYCLES"):
        try:
            scene.render.engine = eng
            break
        except Exception:
            continue
    if scene.render.engine == "CYCLES":
        scene.cycles.samples = 16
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


def add_studio_stage(scene, plinth_radius=0.68):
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
        return Vector((0, 0, 0.5)), 1.0, 0.5
    bmin = Vector((min(xs), min(ys), min(zs)))
    bmax = Vector((max(xs), max(ys), max(zs)))
    c = 0.5 * (bmin + bmax)
    h = max(0.3, bmax.z - bmin.z)
    max_r = max(0.25, math.hypot(0.5 * (bmax.x - bmin.x), 0.5 * (bmax.y - bmin.y)))
    return c, h, max_r


def aim_camera(cam, eye, target, lens=42.0):
    cam.data.lens = lens
    cam.location = Vector(eye)
    cam.rotation_euler = (Vector(target) - cam.location).to_track_quat("-Z", "Y").to_euler()


def build_scene(glb_path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    setup_world(scene)
    bpy.ops.import_scene.gltf(filepath=glb_path)

    center, height, max_r = compute_bounds(scene)
    plinth_r = max(0.58, min(0.95, max_r * 1.25))
    add_studio_stage(scene, plinth_radius=plinth_r)

    scale = max(0.85, height / 1.05)
    tz = center.z
    add_light(scene, "Key", (2.4 * scale, -2.4 * scale, 2.6 * scale), 205.0 * scale * scale, (1.0, 0.89, 0.72), size=2.1 * scale, target=(0, 0, tz))
    add_light(scene, "Fill", (-2.6 * scale, -1.8 * scale, 1.5 * scale), 85.0 * scale * scale, (0.70, 0.80, 1.0), size=2.8 * scale, target=(0, 0, tz))
    add_light(scene, "Rim", (-1.5 * scale, 2.7 * scale, 2.2 * scale), 170.0 * scale * scale, (0.78, 0.74, 1.0), size=1.8 * scale, target=(0, 0, tz + 0.12 * height))
    add_light(scene, "BackKey", (2.3 * scale, 2.2 * scale, 1.8 * scale), 105.0 * scale * scale, (1.0, 0.84, 0.64), size=1.9 * scale, target=(0, 0, tz))

    cdata = bpy.data.cameras.new("Cam")
    cam = bpy.data.objects.new("Cam", cdata)
    scene.collection.objects.link(cam)
    scene.camera = cam

    print("[IMPORT] Actions:", [a.name for a in bpy.data.actions])
    return scene, cam, center, height, max_r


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
    if found == 0:
        raise RuntimeError(f"NLA track '{clip_name}' not found on any imported object!")
    print(f"[CLIP] Activated '{clip_name}' across {found} NLA tracks")


def stitch_strip(frame_paths, out_path, bg_rgba=(0.06, 0.05, 0.08, 1.0)):
    n = len(frame_paths)
    imgs = []
    for p in frame_paths:
        im = bpy.data.images.load(p, check_existing=False)
        w, h = im.size[0], im.size[1]
        arr = np.array(im.pixels[:], dtype=np.float32).reshape((h, w, 4))
        imgs.append(arr)
        bpy.data.images.remove(im)

    h, w, _ = imgs[0].shape
    total_w = n * w + (n - 1) * GAP
    canvas = np.zeros((h, total_w, 4), dtype=np.float32)
    canvas[:, :, :] = np.array(bg_rgba, dtype=np.float32)
    for idx, arr in enumerate(imgs):
        x0 = idx * (w + GAP)
        canvas[:, x0:x0 + w, :] = arr

    out_path = os.path.abspath(out_path)
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    out_img = bpy.data.images.new("StripOut", width=total_w, height=h, alpha=False, float_buffer=False)
    out_img.pixels[:] = canvas.ravel().tolist()
    out_img.filepath_raw = out_path
    out_img.file_format = "PNG"
    out_img.save()
    bpy.data.images.remove(out_img)
    print(f"[STRIP] Saved {out_path} ({total_w}x{h})")


def _euler_of(name):
    o = bpy.data.objects.get(name)
    if not o:
        return None
    e = o.rotation_quaternion.to_euler('XYZ') if o.rotation_mode == 'QUATERNION' else o.rotation_euler
    return tuple(round(v, 2) for v in e)


def render_clip_strip(scene, cam, clip_name, frames, out_path, eye, target, lens=40.0):
    activate_clip(scene, clip_name)
    setup_engine(scene, width=FRAME_W, height=FRAME_H)
    aim_camera(cam, eye, target, lens=lens)

    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    with tempfile.TemporaryDirectory() as td:
        paths = []
        for idx, f in enumerate(frames):
            scene.frame_set(f)
            bpy.context.view_layer.update()
            fp = os.path.join(td, f"{clip_name}_{idx:02d}_f{f:02d}.png")
            scene.render.filepath = fp
            bpy.ops.render.render(write_still=True)
            print(
                f"  [FRAME] {clip_name} f={f:2d} "
                f"T={_euler_of('Torso')} H={_euler_of('Head')} "
                f"RA={_euler_of('RightArm')} LA={_euler_of('LeftArm')} "
                f"LL={_euler_of('LeftLeg')} RL={_euler_of('RightLeg')}"
            )
            paths.append(fp)
        stitch_strip(paths, out_path)


def render_goblin_strips(slug):
    glb_path = os.path.join(MODELS_DIR, f"{slug}.glb")
    scene, cam, c, h, max_r = build_scene(glb_path)
    out_dir = os.path.join(OUT_BASE, slug)
    os.makedirs(out_dir, exist_ok=True)

    d = max(2.25, h * 2.55, max_r * 3.55)
    walk_eye = (c.x + d * 0.94, c.y - d * 0.34, h * 0.72)
    walk_tgt = (c.x, c.y - 0.02, h * 0.50)

    atk_eye = (c.x + d * 0.96, c.y - d * 0.44, h * 0.76)
    atk_tgt = (c.x, c.y - 0.04, h * 0.56)

    frames_cfg = CLIP_FRAMES[slug]
    print(f"\n=== {slug} ===")
    render_clip_strip(
        scene, cam, "Walk", frames_cfg["Walk"],
        os.path.join(out_dir, "walk_strip.png"),
        eye=walk_eye, target=walk_tgt, lens=40.0,
    )
    render_clip_strip(
        scene, cam, "Attack", frames_cfg["Attack"],
        os.path.join(out_dir, "attack_strip.png"),
        eye=atk_eye, target=atk_tgt, lens=38.0,
    )


def main():
    for slug in parse_args():
        render_goblin_strips(slug)


if __name__ == "__main__":
    main()
