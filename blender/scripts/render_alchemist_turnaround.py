"""
Studio turnaround & posed action renderer for the Clay Alchemist protagonist (Blender 5.2.3 LTS).
Usage:
  E:/Blender/blender.exe --background --python blender/scripts/render_alchemist_turnaround.py -- \
    --glb public/models/alchemist.glb \
    --quad-dir <dir_for_4_quadrants> \
    --hero <path_to_640x720_hero.png> \
    [--posed <path_to_posed_action.png>]
"""
import math
import os
import sys
import bpy
from mathutils import Vector

_SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
_REPO_ROOT = os.path.abspath(os.path.join(_SCRIPT_DIR, "..", ".."))
DEFAULT_GLB = os.path.join(_REPO_ROOT, "public", "models", "alchemist.glb")


def parse_args():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    opts = {
        "glb": DEFAULT_GLB,
        "quad_dir": None,
        "hero": None,
        "posed": None,
    }
    i = 0
    while i < len(args):
        a = args[i]
        if a == "--glb" and i + 1 < len(args):
            opts["glb"] = args[i + 1]; i += 2
        elif a == "--quad-dir" and i + 1 < len(args):
            opts["quad_dir"] = args[i + 1]; i += 2
        elif a == "--hero" and i + 1 < len(args):
            opts["hero"] = args[i + 1]; i += 2
        elif a == "--posed" and i + 1 < len(args):
            opts["posed"] = args[i + 1]; i += 2
        else:
            i += 1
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
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    transforms = [i.identifier for i in scene.view_settings.bl_rna.properties["view_transform"].enum_items]
    scene.view_settings.view_transform = "AgX" if "AgX" in transforms else "Standard"
    scene.view_settings.exposure = 0.15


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
    # Subtle matte clay studio floor
    bpy.ops.mesh.primitive_plane_add(size=18.0, location=(0, 0, -0.028))
    floor = bpy.context.active_object
    floor.data.materials.append(make_mat("StageFloor", (0.11, 0.10, 0.14), roughness=0.92))

    # Turntable clay plinth flush beneath min_z = 0
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.68, depth=0.056, location=(0, 0, -0.028))
    plinth = bpy.context.active_object
    plinth.data.materials.append(make_mat("Plinth", (0.19, 0.16, 0.22), roughness=0.78))

    bpy.ops.mesh.primitive_torus_add(major_segments=48, minor_segments=10, major_radius=0.68, minor_radius=0.014, location=(0, 0, -0.002))
    rim = bpy.context.active_object
    rim.data.materials.append(make_mat("PlinthRim", (0.58, 0.42, 0.20), roughness=0.45, metallic=0.55))


def compute_bounds(scene):
    bpy.context.view_layer.update()
    xs, ys, zs = [], [], []
    for o in scene.objects:
        if o.type == "MESH" and o.name not in ("Plane", "Cylinder", "Torus"):
            if o.data and len(o.data.vertices) > 0:
                mat = o.matrix_world
                for v in o.data.vertices:
                    w = mat @ v.co
                    xs.append(w.x); ys.append(w.y); zs.append(w.z)
    if not xs:
        return Vector((0, 0, 0.75)), 1.5
    c = Vector((0.5 * (min(xs) + max(xs)), 0.5 * (min(ys) + max(ys)), 0.5 * (min(zs) + max(zs))))
    h = max(zs) - min(zs)
    return c, h


def aim_camera(cam, eye, target, lens=50.0):
    cam.data.lens = lens
    cam.location = Vector(eye)
    cam.rotation_euler = (Vector(target) - cam.location).to_track_quat("-Z", "Y").to_euler()


def build_scene(glb_path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    setup_world(scene)
    add_studio_stage(scene)
    bpy.ops.import_scene.gltf(filepath=glb_path)

    # Studio 3-point warm clay lighting + back-rim to carve silhouette
    add_light(scene, "Key", (2.4, -2.6, 2.8), 210.0, (1.0, 0.88, 0.70), size=2.1, target=(0, 0, 0.78))
    add_light(scene, "Fill", (-2.8, -1.8, 1.5), 78.0, (0.68, 0.78, 1.0), size=2.8, target=(0, 0, 0.75))
    add_light(scene, "Rim", (-1.4, 2.8, 2.3), 165.0, (0.74, 0.70, 1.0), size=1.8, target=(0, 0, 0.85))
    add_light(scene, "BackKey", (2.2, 2.4, 1.9), 95.0, (1.0, 0.84, 0.62), size=1.9, target=(0, 0, 0.72))

    cdata = bpy.data.cameras.new("Cam")
    cam = bpy.data.objects.new("Cam", cdata)
    scene.collection.objects.link(cam)
    scene.camera = cam

    center, height = compute_bounds(scene)
    return scene, cam, center, height


def main():
    opts = parse_args()
    scene, cam, center, height = build_scene(opts["glb"])

    # In Blender after glTF import (export_yup=True imported back into Z-up),
    # forward = -Y!
    if opts["quad_dir"]:
        os.makedirs(opts["quad_dir"], exist_ok=True)
        setup_engine(scene, width=640, height=480)
        shots = [
            ("q1_hero34.png",  (1.75, -2.65, 1.54), (0.0, 0.0, 0.80), 48.0),
            ("q2_face.png",    (0.20, -1.58, 1.24), (0.0, -0.05, 1.01), 58.0),
            ("q3_side.png",    (2.95, -0.08, 1.02), (0.0, 0.04, 0.82), 48.0),
            ("q4_back34.png",  (-1.82, 2.58, 1.56), (0.0, 0.05, 0.80), 48.0),
        ]
        for fname, eye, tgt, lens in shots:
            aim_camera(cam, eye, tgt, lens)
            scene.render.filepath = os.path.join(opts["quad_dir"], fname)
            bpy.ops.render.render(write_still=True)
            print(f"[QUAD] {fname} ({scene.render.engine})")

    if opts["hero"]:
        os.makedirs(os.path.dirname(os.path.abspath(opts["hero"])), exist_ok=True)
        setup_engine(scene, width=640, height=720)
        aim_camera(cam, (1.72, -2.68, 1.52), (0.0, 0.0, 0.80), 50.0)
        scene.render.filepath = opts["hero"]
        bpy.ops.render.render(write_still=True)
        print(f"[HERO] {opts['hero']}")

    if opts["posed"]:
        os.makedirs(os.path.dirname(os.path.abspath(opts["posed"])), exist_ok=True)
        # Apply Three.js mid-throw & mid-stride rig rotations cleanly
        def rot_node(name, rx=0.0, ry=0.0, rz=0.0):
            obj = bpy.data.objects.get(name)
            if obj:
                obj.rotation_mode = "XYZ"
                obj.rotation_euler = (rx, ry, rz)
            else:
                print(f"[WARN] Pose node missing: {name}")

        # In Blender Z-up forward=-Y, raising arm forward = +X rotation (or check visually)
        rot_node("RightArm", rx=1.15)
        rot_node("LeftArm", rx=-0.32)
        rot_node("LeftLeg", rx=0.22)
        rot_node("RightLeg", rx=-0.22)
        rot_node("Head", rx=0.06, rz=-0.16)
        bpy.context.view_layer.update()

        setup_engine(scene, width=960, height=640)
        aim_camera(cam, (1.75, -2.35, 1.48), (0.0, 0.0, 0.78), 50.0)
        scene.render.filepath = opts["posed"]
        bpy.ops.render.render(write_still=True)
        print(f"[POSED] {opts['posed']}")


if __name__ == "__main__":
    main()
