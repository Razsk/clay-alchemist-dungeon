"""
Shared Blender 4.0 Claymation sculpting, box-UV projection, grounding, and GLB export library.
Follows the Shared Coordinate Contract in PLAN.md:
  - 1 unit = 1 meter
  - Asset forward = Blender -Y  (maps to Three.js +Z with export_yup=True)
  - Asset up      = Blender +Z  (maps to Three.js +Y with export_yup=True)
  - Standing assets: min_z == 0.0
  - Floor slabs:     max_z == 0.0
"""
import math
import os
import random
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

_SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
_REPO_ROOT = os.path.abspath(os.path.join(_SCRIPT_DIR, "..", ".."))
ASSETS_DIR = os.path.join(_REPO_ROOT, "blender", "assets")
MODELS_DIR = os.path.join(_REPO_ROOT, "public", "models")


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def set_smooth(obj):
    if obj.type != 'MESH' or not obj.data:
        return
    polys = obj.data.polygons
    if len(polys) > 0:
        polys.foreach_set('use_smooth', [True] * len(polys))
    obj.data.update()


def box_project_uv(obj, scale=1.0):
    """Deterministic headless box-projection UVs via bmesh (never depends on UI context)."""
    if obj.type != 'MESH' or not obj.data or len(obj.data.polygons) == 0:
        return
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv_layer = bm.loops.layers.uv.verify()
    for face in bm.faces:
        n = face.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                u, v = co.x * scale, co.y * scale
            elif ax >= ay and ax >= az:
                u, v = co.y * scale, co.z * scale
            else:
                u, v = co.x * scale, co.z * scale
            loop[uv_layer].uv = (u, v)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()


def apply_all_modifiers(obj):
    if obj.type != 'MESH' or len(obj.modifiers) == 0:
        return
    deps = bpy.context.evaluated_depsgraph_get()
    eval_obj = obj.evaluated_get(deps)
    new_mesh = bpy.data.meshes.new_from_object(eval_obj)
    old_mesh = obj.data
    obj.modifiers.clear()
    obj.data = new_mesh
    if old_mesh and old_mesh.users == 0:
        bpy.data.meshes.remove(old_mesh)


def make_clay_displace_tex(name, tex_type='CLOUDS', noise_scale=0.55, noise_depth=2, seed=0):
    tex_name = f"{name}_tex_{seed}"
    tex = bpy.data.textures.get(tex_name)
    if tex is None:
        tex = bpy.data.textures.new(tex_name, type=tex_type)
    if hasattr(tex, 'noise_scale'):
        tex.noise_scale = noise_scale
    if hasattr(tex, 'noise_depth'):
        tex.noise_depth = noise_depth
    return tex


def displace_clay_bmesh(obj, lump_amp=0.024, lump_freq=2.6, print_amp=0.005, print_freq=14.0, seed=0):
    """Direct deterministic multi-octave organic clay lump + thumbprint sculpting in bmesh."""
    mesh = obj.data
    rng = random.Random(seed)
    ox, oy, oz = rng.uniform(0, 50), rng.uniform(0, 50), rng.uniform(0, 50)
    px, py, pz = rng.uniform(0, 50), rng.uniform(0, 50), rng.uniform(0, 50)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.normal_update()
    for v in bm.verts:
        p = v.co
        n = v.normal
        # Smooth organic lumpiness (hand-molded wobble)
        lump = (
            math.sin(p.x * lump_freq + ox) * math.cos(p.y * lump_freq * 0.92 + oy) * math.sin(p.z * lump_freq * 1.07 + oz)
            + 0.45 * math.cos((p.x + p.z) * lump_freq * 1.63 + oy)
            + 0.35 * math.sin((p.y - p.x) * lump_freq * 2.11 + oz)
        )
        # Fine thumbprint / tool dimple micro-relief
        pr = (
            math.sin(p.x * print_freq + px + math.sin(p.y * print_freq * 0.5) * 1.4)
            * math.cos(p.z * print_freq * 1.05 + pz)
        )
        offset = lump * lump_amp + pr * print_amp
        if n.length > 1e-6:
            v.co = p + n * offset
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()


def sculpt_clay(
    obj,
    subsurf=1,
    lump_amp=0.02,
    lump_freq=2.8,
    print_amp=0.004,
    print_freq=14.0,
    seed=0,
    uv_scale=0.65,
    bevel_width=0.0,
    bevel_segments=2,
):
    """Apply bevel (optional), subdivision, organic hand-molded displacement, smooth shading, and box UVs."""
    if bevel_width > 0.0:
        bev = obj.modifiers.new("Bevel", 'BEVEL')
        bev.width = bevel_width
        bev.segments = bevel_segments
        bev.limit_method = 'ANGLE'
        bev.angle_limit = math.radians(32)
        apply_all_modifiers(obj)
    if subsurf > 0:
        sub = obj.modifiers.new("Subsurf", 'SUBSURF')
        sub.levels = subsurf
        sub.render_levels = subsurf
        apply_all_modifiers(obj)
    if lump_amp > 0.0 or print_amp > 0.0:
        displace_clay_bmesh(obj, lump_amp, lump_freq, print_amp, print_freq, seed)
    set_smooth(obj)
    box_project_uv(obj, scale=uv_scale)
    return obj


def make_clay_material(
    name,
    base_color=(0.55, 0.52, 0.48, 1.0),
    roughness=0.78,
    metallic=0.0,
    emission_color=None,
    emission_strength=0.0,
    coat=0.0,
    subsurface=0.0,
):
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    if 'Base Color' in bsdf.inputs:
        bsdf.inputs['Base Color'].default_value = (*base_color[:3], 1.0)
    if 'Roughness' in bsdf.inputs:
        bsdf.inputs['Roughness'].default_value = roughness
    if 'Metallic' in bsdf.inputs:
        bsdf.inputs['Metallic'].default_value = metallic
    if 'Specular IOR Level' in bsdf.inputs:
        bsdf.inputs['Specular IOR Level'].default_value = 0.25 if metallic == 0 else 0.55
    if coat > 0 and 'Coat Weight' in bsdf.inputs:
        bsdf.inputs['Coat Weight'].default_value = coat
    if subsurface > 0 and 'Subsurface Weight' in bsdf.inputs:
        bsdf.inputs['Subsurface Weight'].default_value = subsurface
    if emission_color is not None and emission_strength > 0:
        if 'Emission Color' in bsdf.inputs:
            bsdf.inputs['Emission Color'].default_value = (*emission_color[:3], 1.0)
        if 'Emission Strength' in bsdf.inputs:
            bsdf.inputs['Emission Strength'].default_value = emission_strength
    return mat


def add_prim(name, kind, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), mat=None, parent=None, **kwargs):
    """Create a mesh primitive directly via bmesh for speed & zero operator-context bugs."""
    mesh = bpy.data.meshes.new(name + "_mesh")
    bm = bmesh.new()
    if kind == 'box':
        sx, sy, sz = kwargs.get('size', (1, 1, 1))
        bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((sx, sy, sz, 1.0)))
    elif kind == 'sphere':
        bmesh.ops.create_uvsphere(
            bm,
            u_segments=kwargs.get('u_seg', 16),
            v_segments=kwargs.get('v_seg', 12),
            radius=kwargs.get('radius', 1.0),
        )
    elif kind == 'icosphere':
        bmesh.ops.create_icosphere(
            bm,
            subdivisions=kwargs.get('sub', 2),
            radius=kwargs.get('radius', 0.5),
        )
    elif kind == 'cylinder':
        bmesh.ops.create_cone(
            bm,
            cap_ends=kwargs.get('cap_ends', True),
            cap_tris=False,
            segments=kwargs.get('segments', 16),
            radius1=kwargs.get('r1', 0.5),
            radius2=kwargs.get('r2', kwargs.get('r1', 0.5)),
            depth=kwargs.get('depth', 1.0),
        )
    elif kind == 'torus':
        major = kwargs.get('major', 0.5)
        minor = kwargs.get('minor', 0.12)
        maj_s = kwargs.get('major_seg', 18)
        min_s = kwargs.get('min_seg', 10)
        verts_ring = []
        for i in range(maj_s):
            a = 2.0 * math.pi * i / maj_s
            ca, sa = math.cos(a), math.sin(a)
            ring = []
            for j in range(min_s):
                b = 2.0 * math.pi * j / min_s
                r = major + minor * math.cos(b)
                v = bm.verts.new((r * ca, r * sa, minor * math.sin(b)))
                ring.append(v)
            verts_ring.append(ring)
        for i in range(maj_s):
            ni = (i + 1) % maj_s
            for j in range(min_s):
                nj = (j + 1) % min_s
                bm.faces.new((verts_ring[i][j], verts_ring[ni][j], verts_ring[ni][nj], verts_ring[i][nj]))
    elif kind == 'lathe':
        # profile = list of (radius, z) tuples from bottom to top
        profile = kwargs['profile']
        segs = kwargs.get('segments', 18)
        cap_bottom = kwargs.get('cap_bottom', True)
        cap_top = kwargs.get('cap_top', False)
        rings = []
        for r, z in profile:
            ring = []
            for i in range(segs):
                a = 2.0 * math.pi * i / segs
                ring.append(bm.verts.new((r * math.cos(a), r * math.sin(a), z)))
            rings.append(ring)
        for k in range(len(rings) - 1):
            r0, r1 = rings[k], rings[k + 1]
            for i in range(segs):
                ni = (i + 1) % segs
                bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
        if cap_bottom and profile[0][0] > 0.001:
            bm.faces.new(list(reversed(rings[0])))
        if cap_top and profile[-1][0] > 0.001:
            bm.faces.new(rings[-1])
    bm.normal_update()
    xform = Matrix.LocRotScale(Vector(loc), Euler(rot, 'XYZ'), Vector(scale))
    bmesh.ops.transform(bm, matrix=xform, verts=bm.verts)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = Vector((0.0, 0.0, 0.0))
    obj.rotation_euler = Euler((0.0, 0.0, 0.0), 'XYZ')
    obj.scale = Vector((1.0, 1.0, 1.0))
    if mat is not None:
        obj.data.materials.append(mat)
    if parent is not None:
        obj.parent = parent
    return obj


def make_empty(name, loc=(0, 0, 0), parent=None):
    emp = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(emp)
    emp.location = Vector(loc)
    if parent is not None:
        emp.parent = parent
    return emp


def join_objects(objs, name):
    """Join a list of mesh objects sharing identity local transforms while preserving materials & UVs."""
    objs = [o for o in objs if o is not None and o.type == 'MESH']
    if not objs:
        return None
    if len(objs) == 1:
        objs[0].name = name
        return objs[0]
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    res = bpy.context.view_layer.objects.active
    res.name = name
    return res


def get_world_bbox(objs):
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    xs, ys, zs = [], [], []
    for o in objs:
        if o.type != 'MESH':
            continue
        eo = o.evaluated_get(deps)
        mesh = eo.to_mesh()
        if len(mesh.vertices) > 0:
            mat = eo.matrix_world
            for v in mesh.vertices:
                w = mat @ v.co
                xs.append(w.x)
                ys.append(w.y)
                zs.append(w.z)
        eo.to_mesh_clear()
    if not xs:
        return (Vector((0, 0, 0)), Vector((0, 0, 0)))
    return (Vector((min(xs), min(ys), min(zs))), Vector((max(xs), max(ys), max(zs))))


def ground_root(root_obj, all_objs, mode='bottom', target_z=0.0, center_xy=True):
    """Shift root object so evaluated bounding box lands flush at target_z (and centered XY if requested)."""
    bmin, bmax = get_world_bbox(all_objs)
    dz = (target_z - bmin.z) if mode == 'bottom' else (target_z - bmax.z)
    dx = -0.5 * (bmin.x + bmax.x) if center_xy else 0.0
    dy = -0.5 * (bmin.y + bmax.y) if center_xy else 0.0
    root_obj.location.x += dx
    root_obj.location.y += dy
    root_obj.location.z += dz
    bpy.context.view_layer.update()
    return get_world_bbox(all_objs)


def export_asset(slug, all_objs=None, save_blend=True):
    os.makedirs(ASSETS_DIR, exist_ok=True)
    os.makedirs(MODELS_DIR, exist_ok=True)
    if all_objs is None:
        all_objs = list(bpy.context.scene.objects)
    # Apply scale/rotation only on meshes that have no parent? Keep articulated pivots clean!
    bpy.ops.object.select_all(action='DESELECT')
    for o in all_objs:
        o.select_set(True)
    glb_path = os.path.join(MODELS_DIR, f"{slug}.glb")
    if save_blend:
        blend_path = os.path.join(ASSETS_DIR, f"{slug}.blend")
        bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
        export_animations=True,
        export_animation_mode='NLA_TRACKS',
        export_nla_strips=True,
        export_force_sampling=True,
        export_def_bones=False,
    )
    bmin, bmax = get_world_bbox(all_objs)
    tris = sum(sum(max(0, len(p.vertices) - 2) for p in o.data.polygons) for o in all_objs if o.type == 'MESH')
    print(f"[EXPORTED] {slug}.glb  tris={tris}  size=({bmax.x-bmin.x:.2f} x {bmax.y-bmin.y:.2f} x {bmax.z-bmin.z:.2f})  z=[{bmin.z:.3f}, {bmax.z:.3f}]")
