"""
Deterministic Blender Scene Object Snapshot Dumper.

Builds the scene in memory via `build_scene.build_in_memory()` and computes a
deterministic per-object SHA-1 fingerprint covering object name, collection,
world transform, world bounding box corners, quantized mesh geometry/topology,
material slots, and sorted custom properties.
"""
import argparse
from array import array
import hashlib
import json
import os
import sys

import bpy
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BLENDER_DIR = os.path.join(ROOT, "blender")
if BLENDER_DIR not in sys.path:
    sys.path.insert(0, BLENDER_DIR)

import build_scene  # noqa: E402

DEFAULT_BASELINE = os.path.join(ROOT, "tests", "python", "baselines", "scene_objects.sha")


def _fmt_float(val: float) -> str:
    return f"{0.0 if abs(val) < 5e-7 else val:.6f}"


def _normalize_prop(val):
    if isinstance(val, bool) or isinstance(val, int) or isinstance(val, str) or val is None:
        return val
    if isinstance(val, float):
        return round(0.0 if abs(val) < 5e-7 else val, 6)
    return [_normalize_prop(x) for x in list(val)]


def _mesh_fingerprint(obj, cache: dict[str, str]) -> str:
    if obj.type != "MESH" or obj.data is None:
        return "NONE"
    mesh = obj.data
    if mesh.name in cache:
        return cache[mesh.name]

    n_verts = len(mesh.vertices)
    n_loops = len(mesh.loops)
    n_polys = len(mesh.polygons)

    co = array("f", [0.0]) * (n_verts * 3)
    mesh.vertices.foreach_get("co", co)
    qverts = [
        (
            int(round(co[i] * 100000.0)),
            int(round(co[i + 1] * 100000.0)),
            int(round(co[i + 2] * 100000.0)),
        )
        for i in range(0, n_verts * 3, 3)
    ]

    loop_verts = array("i", [0]) * n_loops
    mesh.loops.foreach_get("vertex_index", loop_verts)
    loop_start = array("i", [0]) * n_polys
    mesh.polygons.foreach_get("loop_start", loop_start)
    loop_total = array("i", [0]) * n_polys
    mesh.polygons.foreach_get("loop_total", loop_total)
    poly_mats = array("i", [0]) * n_polys
    mesh.polygons.foreach_get("material_index", poly_mats)

    faces = []
    for start, total, mat_idx in zip(loop_start, loop_total, poly_mats):
        ring = tuple(qverts[loop_verts[k]] for k in range(start, start + total))
        if ring:
            min_idx = min(range(len(ring)), key=ring.__getitem__)
            ring = ring[min_idx:] + ring[:min_idx]
        faces.append((int(mat_idx), ring))
    faces.sort()

    h = hashlib.sha1()
    h.update(f"{n_verts}:{n_loops}:{n_polys}".encode("ascii"))
    h.update(repr(sorted(qverts)).encode("ascii"))
    h.update(repr(faces).encode("ascii"))
    digest = h.hexdigest()
    cache[mesh.name] = digest
    return digest


def compute_scene_snapshot_lines() -> list[str]:
    """Build scene in memory and return sorted `name<TAB>sha1` snapshot lines."""
    build_scene.build_in_memory()
    bpy.context.view_layer.update()

    mesh_cache: dict[str, str] = {}
    lines = []
    for obj in sorted(bpy.data.objects, key=lambda o: o.name):
        col = obj.get("collection") or (obj.users_collection[0].name if obj.users_collection else "")
        mat_world = [_fmt_float(v) for row in obj.matrix_world for v in row]
        bbox = [
            _fmt_float(coord)
            for corner in obj.bound_box
            for coord in (obj.matrix_world @ Vector(corner))
        ]
        mat_slots = [slot.material.name if slot.material else None for slot in obj.material_slots]
        props = {
            k: _normalize_prop(obj[k])
            for k in sorted(obj.keys())
            if k != "_RNA_UI"
        }
        payload = json.dumps(
            [obj.name, col, mat_world, bbox, _mesh_fingerprint(obj, mesh_cache), mat_slots, props],
            sort_keys=True,
            ensure_ascii=False,
        )
        digest = hashlib.sha1(payload.encode("utf-8")).hexdigest()
        lines.append(f"{obj.name}\t{digest}")
    return lines


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description="Dump deterministic Blender object snapshot.")
    parser.add_argument("--output", default=DEFAULT_BASELINE, help="Output snapshot path")
    args = parser.parse_args(argv)

    lines = compute_scene_snapshot_lines()
    out_path = os.path.abspath(args.output)
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as fh:
        fh.write("\n".join(lines) + "\n")
    print(f"[SNAPSHOT DUMP] Wrote {len(lines)} object fingerprints -> {out_path}")


if __name__ == "__main__":
    main()
