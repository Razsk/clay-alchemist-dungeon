"""
Renders 4 transparent 256x256 RGBA studio PNG icons for the Round 3 crafting materials
AND a 4-up studio lineup showcase (`public/progress/reagents_3d_showcase.png`).
Uses Blender 5.2.3 LTS EEVEE with warm golden key + cool indigo rim lighting.
"""
import os
import bpy
from mathutils import Vector

_SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
_REPO_ROOT = os.path.abspath(os.path.join(_SCRIPT_DIR, "..", ".."))
MODELS_DIR = os.path.join(_REPO_ROOT, "public", "models")
ICONS_DIR = os.path.join(_REPO_ROOT, "public", "icons")
SHOWCASE_PATH = os.path.join(_REPO_ROOT, "public", "progress", "reagents_3d_showcase.png")

REAGENTS = [
    ("reagent_sulfur", 0.35),
    ("reagent_moss",   0.25),
    ("reagent_iron",   -0.25),
    ("reagent_aether", 0.30),
]


def setup_engine(scene, transparent=True, width=256, height=256):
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
    scene.render.film_transparent = transparent
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA" if transparent else "RGB"
    scene.view_settings.view_transform = "AgX" if "AgX" in [i.identifier for i in scene.view_settings.bl_rna.properties["view_transform"].enum_items] else "Standard"


def add_light(scene, name, loc, energy, color, size=1.4, target=(0, 0, 0.16)):
    ldata = bpy.data.lights.new(name, type="AREA")
    ldata.energy = energy
    ldata.color = color
    ldata.size = size
    lobj = bpy.data.objects.new(name, ldata)
    scene.collection.objects.link(lobj)
    lobj.location = Vector(loc)
    lobj.rotation_euler = (Vector(target) - lobj.location).to_track_quat("-Z", "Y").to_euler()
    return lobj


def setup_world(scene, bg_color=(0.05, 0.04, 0.08, 1.0), strength=0.65):
    world = bpy.data.worlds.new("World")
    scene.world = world
    if world.node_tree is None:
        world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = bg_color
        bg.inputs["Strength"].default_value = strength


def render_individual_icons():
    os.makedirs(ICONS_DIR, exist_ok=True)
    for slug, rz in REAGENTS:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        scene = bpy.context.scene
        setup_engine(scene, transparent=True, width=256, height=256)
        setup_world(scene, strength=0.45)

        path = os.path.join(MODELS_DIR, f"{slug}.glb")
        bpy.ops.import_scene.gltf(filepath=path)
        roots = [o for o in scene.objects if o.parent is None and o.type in ("EMPTY", "MESH")]
        for r in roots:
            r.rotation_euler.z += rz

        # Compute world bbox to frame tightly & consistently in 256x256 icon
        bpy.context.view_layer.update()
        xs, ys, zs = [], [], []
        for o in scene.objects:
            if o.type == "MESH":
                for c in o.bound_box:
                    w = o.matrix_world @ Vector(c)
                    xs.append(w.x)
                    ys.append(w.y)
                    zs.append(w.z)
        center = Vector((0.5 * (min(xs) + max(xs)), 0.5 * (min(ys) + max(ys)), 0.5 * (min(zs) + max(zs))))
        span = max(max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs))

        # Warm golden key + cool indigo rim + soft bounce fill
        add_light(scene, "Key", (0.85, -1.05, 0.95), 42.0, (1.0, 0.86, 0.64), size=0.9, target=tuple(center))
        add_light(scene, "Fill", (-0.95, -0.55, 0.45), 14.0, (0.62, 0.72, 1.0), size=1.1, target=tuple(center))
        add_light(scene, "Rim", (-0.35, 1.05, 0.75), 32.0, (0.58, 0.62, 1.0), size=0.8, target=tuple(center))

        cdata = bpy.data.cameras.new("Cam")
        cdata.lens = 50.0
        cam = bpy.data.objects.new("Cam", cdata)
        scene.collection.objects.link(cam)
        dist = max(0.72, span * 2.45)
        cam.location = center + Vector((0.26 * dist, -0.88 * dist, 0.46 * dist))
        cam.rotation_euler = (center - cam.location).to_track_quat("-Z", "Y").to_euler()
        scene.camera = cam

        out_file = os.path.join(ICONS_DIR, f"{slug}.png")
        scene.render.filepath = out_file
        bpy.ops.render.render(write_still=True)
        print(f"[ICON] {out_file} ({scene.render.engine})")


def render_showcase():
    os.makedirs(os.path.dirname(SHOWCASE_PATH), exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    setup_engine(scene, transparent=False, width=1280, height=540)
    setup_world(scene, bg_color=(0.06, 0.05, 0.09, 1.0), strength=0.85)

    bpy.ops.mesh.primitive_plane_add(size=12, location=(0, 0, 0))
    floor = bpy.context.active_object
    fmat = bpy.data.materials.new("StudioFloor")
    fmat.use_nodes = True
    bsdf = fmat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (0.09, 0.08, 0.12, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.86
    floor.data.materials.append(fmat)

    xs = (-0.82, -0.27, 0.27, 0.82)
    for (slug, rz), x in zip(REAGENTS, xs):
        path = os.path.join(MODELS_DIR, f"{slug}.glb")
        before = set(scene.objects)
        bpy.ops.import_scene.gltf(filepath=path)
        for o in scene.objects:
            if o not in before and o.parent is None:
                o.location = Vector((x, 0.0, 0.0))
                o.scale = Vector((1.22, 1.22, 1.22))
                o.rotation_euler.z += rz

    add_light(scene, "Key", (1.6, -2.4, 2.2), 160.0, (1.0, 0.88, 0.68), size=1.8, target=(0, 0, 0.22))
    add_light(scene, "Fill", (-2.2, -1.5, 1.4), 68.0, (0.64, 0.74, 1.0), size=2.2, target=(0, 0, 0.22))
    add_light(scene, "Rim", (0.0, 2.4, 1.7), 120.0, (0.68, 0.56, 1.0), size=1.8, target=(0, 0, 0.22))

    cdata = bpy.data.cameras.new("Cam")
    cdata.lens = 52.0
    cam = bpy.data.objects.new("Cam", cdata)
    scene.collection.objects.link(cam)
    cam.location = Vector((0.0, -3.15, 1.18))
    cam.rotation_euler = (Vector((0.0, 0.0, 0.20)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam

    scene.render.filepath = SHOWCASE_PATH
    bpy.ops.render.render(write_still=True)
    print(f"[SHOWCASE] {SHOWCASE_PATH} ({scene.render.engine})")


if __name__ == "__main__":
    render_individual_icons()
    render_showcase()
