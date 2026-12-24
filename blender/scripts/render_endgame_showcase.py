"""
Renders a crisp 2x2 studio turntable showcase PNG of the 4 new Floor 10 Endgame Clay GLBs
for visual QA inspection: boss_kiln_king, golden_relic, sovereign_anvil, throne_banner.
"""
import math
import os
import bpy
from mathutils import Vector

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
MODELS_DIR = os.path.join(REPO, "public", "models")
OUT_PATH = os.path.join(REPO, "docs", "screenshots", "floor10_assets_showcase.png")
os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'BLENDER_EEVEE'
scene.render.resolution_x = 1280
scene.render.resolution_y = 720
scene.render.image_settings.file_format = 'PNG'
scene.view_settings.view_transform = 'AgX'

# Dark twilight studio backdrop matching the game
world = bpy.data.worlds.new("StudioWorld")
scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes.get("Background")
if bg:
    bg.inputs[0].default_value = (0.045, 0.032, 0.055, 1.0)
    bg.inputs[1].default_value = 0.7

# Ground studio plinth
bpy.ops.mesh.primitive_plane_add(size=18, location=(0, 0, 0))
floor = bpy.context.active_object
fmat = bpy.data.materials.new("StudioFloor")
fmat.use_nodes = True
bsdf = fmat.node_tree.nodes.get("Principled BSDF")
if bsdf:
    bsdf.inputs["Base Color"].default_value = (0.14, 0.12, 0.16, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.88
floor.data.materials.append(fmat)

# Import the 4 Floor 10 assets side by side on the diorama stage
placements = [
    ("throne_banner", (-2.65, 0.25, 0.0), 0.35),
    ("boss_kiln_king", (-0.55, 0.0, 0.0), 0.28),
    ("golden_relic", (1.35, -0.35, 0.0), -0.35),
    ("sovereign_anvil", (2.65, 0.15, 0.0), -0.45),
]

for slug, loc, rot_z in placements:
    path = os.path.join(MODELS_DIR, f"{slug}.glb")
    before = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    added = [o for o in bpy.context.scene.objects if o not in before]
    roots = [o for o in added if o.parent is None]
    for r in roots:
        r.location = loc
        r.rotation_euler[2] += rot_z

# 3-point tabletop claymation lighting (warm key + cool rim + soft fill)
def add_light(name, ltype, loc, energy, color, rot=(0, 0, 0), size=3.0):
    ldata = bpy.data.lights.new(name, type=ltype)
    ldata.energy = energy
    ldata.color = color
    if ltype == 'AREA':
        ldata.size = size
    lobj = bpy.data.objects.new(name, ldata)
    lobj.location = loc
    lobj.rotation_euler = rot
    bpy.context.collection.objects.link(lobj)
    return lobj

add_light("KeyWarm", 'AREA', (4.5, -5.0, 5.5), 420, (1.0, 0.86, 0.65), (math.radians(52), 0, math.radians(38)), size=4.0)
add_light("RimCool", 'AREA', (-5.0, 4.5, 4.2), 260, (0.58, 0.72, 1.0), (math.radians(-58), 0, math.radians(-135)), size=3.5)
add_light("FillAmber", 'AREA', (-3.2, -4.2, 2.2), 95, (1.0, 0.68, 0.42), (math.radians(72), 0, math.radians(-34)), size=3.0)

# Camera framing all 4 assets cleanly
cam_data = bpy.data.cameras.new("ShowcaseCam")
cam_data.lens = 42
cam = bpy.data.objects.new("ShowcaseCam", cam_data)
cam.location = (0.15, -7.2, 2.45)
direction = Vector((0.05, 0.0, 1.15)) - cam.location
cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
bpy.context.collection.objects.link(cam)
scene.camera = cam

scene.render.filepath = OUT_PATH
bpy.ops.render.render(write_still=True)
print(f"Rendered Floor 10 showcase to {OUT_PATH}")
