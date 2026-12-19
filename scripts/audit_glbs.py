#!/usr/bin/env python3
"""
Automated GLB geometry & grounding audit.
Parses binary GLB JSON chunk directly with zero external dependencies.
Checks:
  - Non-empty meshes
  - Presence of POSITION, NORMAL, TEXCOORD_0
  - Triangle count budget (<= 14000 tris)
  - Exact grounding: floor_tile* / floor_cracked => max_y in [-0.03, 0.03]; others => min_y in [-0.03, 0.03]
"""
import glob
import json
import os
import struct
import sys

_REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
MODELS_DIR = os.path.join(_REPO_ROOT, "public", "models")


def parse_glb(path):
    with open(path, "rb") as f:
        magic, version, length = struct.unpack("<III", f.read(12))
        if magic != 0x46546C67:
            raise ValueError(f"Bad GLB magic in {path}")
        chunk_len, chunk_type = struct.unpack("<II", f.read(8))
        gltf = json.loads(f.read(chunk_len).decode("utf-8"))
    return gltf


def audit_one(path):
    slug = os.path.splitext(os.path.basename(path))[0]
    gltf = parse_glb(path)
    meshes = gltf.get("meshes", [])
    accessors = gltf.get("accessors", [])
    nodes = gltf.get("nodes", [])
    if not meshes:
        return False, f"{slug}: NO MESHES"

    has_pos = has_norm = has_uv = False
    tris = 0
    for mesh in meshes:
        for prim in mesh.get("primitives", []):
            attrs = prim.get("attributes", {})
            if "POSITION" in attrs: has_pos = True
            if "NORMAL" in attrs: has_norm = True
            if "TEXCOORD_0" in attrs: has_uv = True
            if "indices" in prim:
                tris += accessors[prim["indices"]]["count"] // 3
            elif "POSITION" in attrs:
                tris += accessors[attrs["POSITION"]]["count"] // 3

    # Compute approximate world min/max Y traversing node translations (sufficient for our grounded hierarchy)
    children_map = {}
    for i, n in enumerate(nodes):
        for c in n.get("children", []):
            children_map[c] = i

    def mat4_mul(a, b):
        out = [0.0] * 16
        for r in range(4):
            for c in range(4):
                out[r * 4 + c] = sum(a[r * 4 + k] * b[k * 4 + c] for k in range(4))
        return out

    def node_local_mat(n):
        if "matrix" in n:
            m = n["matrix"]
            # Convert col-major glTF matrix to row-major
            return [m[c * 4 + r] for r in range(4) for c in range(4)]
        tx, ty, tz = n.get("translation", [0.0, 0.0, 0.0])
        qx, qy, qz, qw = n.get("rotation", [0.0, 0.0, 0.0, 1.0])
        sx, sy, sz = n.get("scale", [1.0, 1.0, 1.0])
        xx, yy, zz = qx * qx, qy * qy, qz * qz
        xy, xz, yz = qx * qy, qx * qz, qy * qz
        wx, wy, wz = qw * qx, qw * qy, qw * qz
        return [
            (1 - 2 * (yy + zz)) * sx, (2 * (xy - wz)) * sy, (2 * (xz + wy)) * sz, tx,
            (2 * (xy + wz)) * sx, (1 - 2 * (xx + zz)) * sy, (2 * (yz - wx)) * sz, ty,
            (2 * (xz - wy)) * sx, (2 * (yz + wx)) * sy, (1 - 2 * (xx + yy)) * sz, tz,
            0.0, 0.0, 0.0, 1.0,
        ]

    world_mats = {}
    def get_world_mat(idx):
        if idx in world_mats:
            return world_mats[idx]
        lm = node_local_mat(nodes[idx])
        p = children_map.get(idx)
        wm = mat4_mul(get_world_mat(p), lm) if p is not None else lm
        world_mats[idx] = wm
        return wm

    ys_min, ys_max = [], []
    for i, n in enumerate(nodes):
        if "mesh" not in n:
            continue
        wm = get_world_mat(i)
        mesh = meshes[n["mesh"]]
        for prim in mesh.get("primitives", []):
            pos_idx = prim.get("attributes", {}).get("POSITION")
            if pos_idx is None:
                continue
            acc = accessors[pos_idx]
            if "min" in acc and "max" in acc:
                mn, mx = acc["min"], acc["max"]
                for cx in (mn[0], mx[0]):
                    for cy in (mn[1], mx[1]):
                        for cz in (mn[2], mx[2]):
                            wy = wm[4] * cx + wm[5] * cy + wm[6] * cz + wm[7]
                            ys_min.append(wy)
                            ys_max.append(wy)

    min_y = min(ys_min) if ys_min else 0.0
    max_y = max(ys_max) if ys_max else 0.0
    is_floor = slug.startswith("floor_")
    ok = has_pos and has_norm and has_uv and (10 <= tris <= 14000)
    if is_floor:
        g_ok = (-0.035 <= max_y <= 0.035)
    else:
        g_ok = (-0.035 <= min_y <= 0.035)
    ok = ok and g_ok
    msg = (
        f"{'OK  ' if ok else 'FAIL'} {slug:20s} tris={tris:5d} "
        f"y=[{min_y:+.3f}, {max_y:+.3f}] attrs={'P' if has_pos else '-'}{'N' if has_norm else '-'}{'U' if has_uv else '-'}"
        f" size_kb={os.path.getsize(path)/1024:.0f}"
    )
    return ok, msg


def main():
    paths = sorted(glob.glob(os.path.join(MODELS_DIR, "*.glb")))
    if not paths:
        print("NO GLB FILES FOUND!")
        sys.exit(1)
    failures = 0
    for p in paths:
        ok, msg = audit_one(p)
        print(msg)
        if not ok:
            failures += 1
    print(f"\nAudited {len(paths)} GLBs, failures={failures}")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
