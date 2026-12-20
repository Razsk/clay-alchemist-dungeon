"""
Studio 6-frame horizontal contact-sheet renderer for Alchemist GLB animations (Blender 5.2.3 LTS).
Imports public/models/alchemist.glb and renders:
  - public/progress/alchemist_walk_strip.png  (6 frames across Walk cycle)
  - public/progress/alchemist_throw_strip.png (6 key frames across Throw arc)

Usage:
  E:/Blender/blender.exe --background --python blender/scripts/render_alchemist_anims.py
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
DEFAULT_GLB = os.path.join(_REPO_ROOT, "public", "models", "alchemist.glb")
PROGRESS_DIR = os.path.join(_REPO_ROOT, "public", "progress")

FRAME_W = 420
FRAME_H = 480
GAP = 6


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
    scene.view_settings.exposure = 0.18


def setup_world(scene):
    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    if world.node_tree is None:
        world.use_nodes = True
    bg = next((n for n in world.node_tree.nodes if n.type == "BACKGROUND"), None)
    if bg:
        bg.inputs["Color"].default_value = (0.048, 0.042, 0.068, 1.0)
        bg.inputs["Strength"].default_value = 0.72


def add_light(scene, name, loc, energy, color, size=2.2, target=(0, 0, 0.75)):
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


def add_studio_stage(scene):
    bpy.ops.mesh.primitive_plane_add(size=18.0, location=(0, 0, -0.028))
    floor = bpy.context.active_object
    floor.data.materials.append(make_mat("StageFloor", (0.11, 0.10, 0.14), roughness=0.92))

    # Dark turntable plinth flush beneath min_z = 0
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.72, depth=0.056, location=(0, 0, -0.028))
    plinth = bpy.context.active_object
    plinth.data.materials.append(make_mat("Plinth", (0.19, 0.16, 0.22), roughness=0.78))

    bpy.ops.mesh.primitive_torus_add(
        major_segments=48, minor_segments=10, major_radius=0.72, minor_radius=0.014, location=(0, 0, -0.002)
    )
    rim = bpy.context.active_object
    rim.data.materials.append(make_mat("PlinthRim", (0.58, 0.42, 0.20), roughness=0.45, metallic=0.55))

    # Subtle forward direction arrow wedge painted on plinth front (-Y) so facing direction reads clearly
    bpy.ops.mesh.primitive_cone_add(vertices=3, radius1=0.08, radius2=0.0, depth=0.14, location=(0, -0.58, 0.003))
    arrow = bpy.context.active_object
    arrow.rotation_euler = (math.pi * 0.5, 0.0, 0.0)
    arrow.scale = (1.0, 0.15, 1.0)
    arrow.data.materials.append(make_mat("DirArrow", (0.90, 0.62, 0.24), roughness=0.45, metallic=0.35))


def aim_camera(cam, eye, target, lens=44.0):
    cam.data.lens = lens
    cam.location = Vector(eye)
    cam.rotation_euler = (Vector(target) - cam.location).to_track_quat("-Z", "Y").to_euler()


def build_scene(glb_path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    setup_world(scene)
    add_studio_stage(scene)
    bpy.ops.import_scene.gltf(filepath=glb_path)

    # Studio 3-point warm clay lighting + back-rim
    add_light(scene, "Key", (2.6, -2.4, 2.8), 220.0, (1.0, 0.88, 0.70), size=2.1, target=(0, 0, 0.80))
    add_light(scene, "Fill", (-2.6, -1.8, 1.5), 82.0, (0.68, 0.78, 1.0), size=2.8, target=(0, 0, 0.76))
    add_light(scene, "Rim", (-1.6, 2.8, 2.3), 175.0, (0.74, 0.70, 1.0), size=1.8, target=(0, 0, 0.85))
    add_light(scene, "BackKey", (2.4, 2.2, 1.9), 105.0, (1.0, 0.84, 0.62), size=1.9, target=(0, 0, 0.74))

    cdata = bpy.data.cameras.new("Cam")
    cam = bpy.data.objects.new("Cam", cdata)
    scene.collection.objects.link(cam)
    scene.camera = cam

    # Log imported tracks/actions for debugging
    print("[IMPORT] Actions:", [a.name for a in bpy.data.actions])
    for obj in scene.objects:
        if obj.animation_data and obj.animation_data.nla_tracks:
            print(f"[IMPORT] NLA on {obj.name}: {[t.name for t in obj.animation_data.nla_tracks]}")
    return scene, cam


def activate_clip(scene, clip_name):
    """Mute all NLA tracks except clip_name across all animated objects."""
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
    """Stitch rendered frames horizontally with subtle vertical dividers into a single PNG."""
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

    out_img = bpy.data.images.new("StripOut", width=total_w, height=h, alpha=False, float_buffer=False)
    out_img.pixels[:] = canvas.ravel().tolist()
    out_img.filepath_raw = out_path
    out_img.file_format = "PNG"
    out_img.save()
    bpy.data.images.remove(out_img)
    print(f"[STRIP] Saved {out_path} ({total_w}x{h})")


def render_clip_strip(scene, cam, clip_name, frames, out_path, eye, target, lens=42.0):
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
            # Quick log of RightArm / LeftLeg angles to confirm motion
            ra = bpy.data.objects.get("RightArm")
            ll = bpy.data.objects.get("LeftLeg")
            def _euler_of(o):
                if not o:
                    return None
                e = o.rotation_quaternion.to_euler('XYZ') if o.rotation_mode == 'QUATERNION' else o.rotation_euler
                return tuple(round(v, 2) for v in e)
            print(f"  [FRAME] {clip_name} f={f:2d}  RightArm={_euler_of(ra)}  LeftLeg={_euler_of(ll)}")
            paths.append(fp)
        stitch_strip(paths, out_path)


def main():
    os.makedirs(PROGRESS_DIR, exist_ok=True)
    scene, cam = build_scene(DEFAULT_GLB)

    # Side-3/4 view (from +X, slightly -Y forward) so forward=-Y stride & overhand throw arc read unmistakably!
    # Facing -Y means character looks toward the LEFT of the frame when camera is at +X!
    walk_eye = (2.85, -1.05, 1.05)
    walk_tgt = (0.0, -0.02, 0.78)
    # 6 evenly spaced poses across Walk (0..16, quantized twos): Contact L, Recoil, Passing, Reach, Contact R, Passing
    render_clip_strip(
        scene, cam, "Walk",
        frames=[0, 2, 4, 6, 8, 12],
        out_path=os.path.join(PROGRESS_DIR, "alchemist_walk_strip.png"),
        eye=walk_eye, target=walk_tgt, lens=42.0,
    )

    throw_eye = (3.05, -1.15, 1.12)
    throw_tgt = (0.0, -0.02, 0.85)
    # 6 key frames across Throw (0..12): rest, wind-up peak, whip start, release, follow-through, recover
    render_clip_strip(
        scene, cam, "Throw",
        frames=[0, 4, 5, 6, 7, 10],
        out_path=os.path.join(PROGRESS_DIR, "alchemist_throw_strip.png"),
        eye=throw_eye, target=throw_tgt, lens=40.0,
    )


if __name__ == "__main__":
    main()
