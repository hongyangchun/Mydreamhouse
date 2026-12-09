"""
Master Scene Builder:
Builds Scheme A (4-Bed/4-Bath + Foyer + Corridor + 2F Master Suite), textured PBR materials,
botanical branching trees, detailed flying-eave pavilion & ancient treehouse, interactive doors,
and walkable stair colliders; saves dream_house.blend and exports textured dream_house.glb!
"""
import hashlib
import json
import os
import struct
import sys
from array import array

import bpy
from mathutils import Matrix, Quaternion

_SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if _SCRIPT_DIR not in sys.path:
    sys.path.insert(0, _SCRIPT_DIR)

from scene_spec import BLEND_FILE, COLLECTION_NAMES, COLLECTIONS, GLB_FILE, GLTF_CONTRACT  # noqa: E402
from config import (  # noqa: E402
    ROOF_VARIANT_KEYS, STYLE_VARIANT_KEYS, apply_render_collection_visibility,
    clear_scene, configure_cycles_metal, set_collection_render_visible,
)
from materials import build_materials, prepare_materials_for_gltf  # noqa: E402
from terrain_water import build_terrain_and_water  # noqa: E402
from architecture import build_architecture  # noqa: E402
from interiors import build_interiors  # noqa: E402
from courtyard_bridge import build_courtyard_and_bridge  # noqa: E402
from style_variants import build_style_variants  # noqa: E402
from treehouse_forest import build_treehouse_and_forest  # noqa: E402
from lighting_cameras import apply_lighting_preset, build_cameras  # noqa: E402
from bake_lightmaps import bake_all_lightmaps, pack_lightmap_uvs  # noqa: E402

_YUP = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))
_EXPORT_IMAGE_QUALITY = 85
_DATA_MAX_PX = 1024
_HERO_COLOR_MAX_PX = 2048
_STD_COLOR_MAX_PX = 1024
_HERO_COLOR_SLOTS = ("plaster", "roof_tile", "red_tile", "stone_path", "granite", "wood_teak", "wood_oak", "wood_dark", "grass")


def _is_data_image(img) -> bool:
    label = f"{img.filepath} {img.name}".lower()
    return (
        img.colorspace_settings.name == "Non-Color"
        or "rough" in label
        or "nor" in label
        or "/ao." in label
        or "\\ao." in label
        or label.startswith("ao.")
    )


def _is_hero_color_image(img) -> bool:
    label = f"{img.filepath} {img.name}".lower().replace("\\", "/")
    return any(f"/{slot}/" in label or f"{slot}_" in label for slot in _HERO_COLOR_SLOTS)


def downscale_export_images():
    """Cap material textures in-memory before GLB export (data <= 1024px, hero sRGB <= 2048px, std sRGB <= 1024px)."""
    resized = {"data": [], "hero_color": [], "color": []}
    images = {n.image for m in bpy.data.materials if m.node_tree for n in m.node_tree.nodes if n.type == "TEX_IMAGE" and n.image}
    for img in images:
        if _is_data_image(img):
            kind, limit = "data", _DATA_MAX_PX
        elif _is_hero_color_image(img):
            kind, limit = "hero_color", _HERO_COLOR_MAX_PX
        else:
            kind, limit = "color", _STD_COLOR_MAX_PX
        w, h = img.size[0], img.size[1]
        if w > limit or h > limit:
            scale = limit / float(max(w, h))
            img.scale(max(1, int(round(w * scale))), max(1, int(round(h * scale))))
        resized[kind].append(img.name)
    return resized


def _mesh_signature(mesh):
    co = array("f", [0.0]) * (len(mesh.vertices) * 3)
    mesh.vertices.foreach_get("co", co)
    loop_verts = array("i", [0]) * len(mesh.loops)
    mesh.loops.foreach_get("vertex_index", loop_verts)
    return hashlib.blake2b(co.tobytes() + loop_verts.tobytes(), digest_size=16).digest()


def bake_modifiers_keep_instances():
    """Bake modifiers only on objects that carry them, preserving instancing for identical results."""
    depsgraph = bpy.context.evaluated_depsgraph_get()
    baked = {}
    for obj in [o for o in bpy.data.objects if o.type == "MESH" and len(o.modifiers) > 0]:
        mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(depsgraph), preserve_all_data_layers=True, depsgraph=depsgraph)
        key = _mesh_signature(mesh)
        if key in baked:
            bpy.data.meshes.remove(mesh)
            mesh = baked[key]
        else:
            baked[key] = mesh
        obj.modifiers.clear()
        obj.data = mesh
    return all(len(getattr(o, "modifiers", ())) == 0 for o in bpy.data.objects)


def capture_contract_transforms():
    """World matrices of every node the Web runtime addresses by name (doors, boat, waterfowl, colliders)."""
    bpy.context.view_layer.update()
    prefix, boat = GLTF_CONTRACT["nodeNames"]["waterfowlPrefix"], GLTF_CONTRACT["nodeNames"]["lakeBoatRoot"]
    objs = [o for o in bpy.data.objects if o.name == boat or o.name.startswith(prefix)]
    for key in ("doorsInteractive", "collidersWalkable"):
        col = bpy.data.collections.get(COLLECTIONS[key])
        if col:
            objs.extend(col.all_objects)
    return {o.name: o.matrix_world.copy() for o in objs}


def _read_glb_json(path):
    with open(path, "rb") as fh:
        fh.read(12)
        length, _ = struct.unpack("<II", fh.read(8))
        return json.loads(fh.read(length))


def _gltf_world_matrices(nodes):
    """World matrix of every glTF node in Y-up space (parents resolve before children)."""
    parent = {c: i for i, n in enumerate(nodes) for c in n.get("children", [])}
    local = []
    for n in nodes:
        if "matrix" in n:
            local.append(Matrix([n["matrix"][r::4] for r in range(4)]))
        else:
            t, q, s = n.get("translation", (0, 0, 0)), n.get("rotation", (0, 0, 0, 1)), n.get("scale", (1, 1, 1))
            local.append(Matrix.Translation(t) @ Quaternion((q[3], q[0], q[1], q[2])).to_matrix().to_4x4() @ Matrix.Diagonal((*s, 1.0)))
    world, pending = [None] * len(nodes), list(range(len(nodes)))
    while pending:
        remaining = []
        for i in pending:
            p = parent.get(i)
            if p is not None and world[p] is None:
                remaining.append(i)
            else:
                world[i] = local[i] if p is None else world[p] @ local[i]
        if len(remaining) == len(pending):
            raise RuntimeError("glTF node hierarchy contains a cycle")
        pending = remaining
    return world


def verify_glb_contract_transforms(before):
    """Round-trip check: every contract node in the exported GLB keeps its exact world transform."""
    nodes = _read_glb_json(GLB_FILE)["nodes"]
    world, worst = _gltf_world_matrices(nodes), 0.0
    for name, ref in before.items():
        hits = [i for i, n in enumerate(nodes) if n.get("name") == name]
        assert hits, f"GLB contract node missing: {name}"
        for i in hits:
            got = _YUP.inverted() @ world[i] @ _YUP
            worst = max(worst, max(abs(g - r) for gr, rr in zip(got, ref) for g, r in zip(gr, rr)))
    assert worst < 1e-4, f"GLB contract world transforms drifted by {worst:.3e}"
    return len(before), worst


def report_glb_stats(resized):
    gltf = _read_glb_json(GLB_FILE)
    nodes = gltf["nodes"]
    users = {}
    for n in nodes:
        if "mesh" in n:
            users[n["mesh"]] = users.get(n["mesh"], 0) + 1
    image_bytes = sum(gltf["bufferViews"][i["bufferView"]]["byteLength"] for i in gltf.get("images", []) if "bufferView" in i)
    size, shared = os.path.getsize(GLB_FILE), [c for c in users.values() if c > 1]
    print("\n=== GLB Export Report ===")
    print(f"  GLB size:           {size} B ({size / 1048576:.2f} MB)")
    print(f"  Images:             {len(gltf.get('images', []))}, {image_bytes} B ({image_bytes / 1048576:.2f} MB) WebP q{_EXPORT_IMAGE_QUALITY}")
    print(f"  Textures <=1024px data / <=2048px hero sRGB / <=1024px std sRGB: {len(resized['data'])} / {len(resized['hero_color'])} / {len(resized['color'])}")
    print(f"  Meshes:             {len(gltf['meshes'])} for {sum(users.values())} mesh nodes; {len(shared)} shared meshes cover {sum(shared)} instanced nodes")
    print(f"  Nodes:              {len(nodes)}; Materials: {len(gltf.get('materials', []))}")


def build_in_memory():
    """Construct the full Blender scene in memory without writing files to disk."""
    clear_scene()
    mats = build_materials()
    for builder in (build_terrain_and_water, build_architecture, build_interiors, build_courtyard_and_bridge, build_style_variants, build_treehouse_and_forest):
        builder(mats)
    build_cameras()
    apply_lighting_preset("afternoon")
    configure_cycles_metal(samples=64, use_denoising=True, adaptive_threshold=0.025)

    col_colliders = bpy.data.collections.get(COLLECTIONS["collidersWalkable"])
    if col_colliders:
        col_colliders.hide_render = True
    apply_render_collection_visibility(active_roof="roofJiangnan", active_style="styleJiangnan", roof_vis=True)
    return mats, col_colliders


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    do_bake = "--bake-lightmaps" in argv
    bake_samples = 48
    if "--bake-samples" in argv:
        idx = argv.index("--bake-samples")
        if idx + 1 < len(argv):
            bake_samples = max(8, int(argv[idx + 1]))

    _, col_colliders = build_in_memory()
    contract_before = capture_contract_transforms()

    print("\n=== Photorealistic Scene Summary ===")
    total_objs = 0
    for cname in COLLECTION_NAMES:
        cnt = len(bpy.data.collections[cname].objects) if cname in bpy.data.collections else 0
        total_objs += cnt
        print(f"  Collection {cname:20s}: {cnt} objects")
    print(f"  Total Objects: {total_objs}")

    os.makedirs(os.path.dirname(BLEND_FILE), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_FILE)
    print(f"Saved Blender scene: {BLEND_FILE}")

    # Mutate in-memory copy only for WebGL export (saved .blend keeps full-res textures & modifiers)
    for o in [o for o in bpy.data.objects if o.name.startswith("Src_") and o.location.z < -20.0]:
        bpy.data.objects.remove(o, do_unlink=True)
    modifier_free = bake_modifiers_keep_instances()
    lm_buckets = pack_lightmap_uvs(tag_objects=True)
    if do_bake:
        bake_all_lightmaps(samples=bake_samples, buckets=lm_buckets)

    prepare_materials_for_gltf()
    if col_colliders:
        col_colliders.hide_render = False
        col_colliders.hide_viewport = False
    for rkey in (*ROOF_VARIANT_KEYS, *STYLE_VARIANT_KEYS):
        set_collection_render_visible(COLLECTIONS[rkey], True)

    resized = downscale_export_images()

    os.makedirs(os.path.dirname(GLB_FILE), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=GLB_FILE, export_format="GLB", use_selection=False, export_apply=not modifier_free,
        export_yup=True, export_materials="EXPORT", export_image_format="WEBP",
        export_image_quality=_EXPORT_IMAGE_QUALITY, export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6, export_cameras=False, export_lights=False, export_extras=True,
    )
    report_glb_stats(resized)
    verified, drift = verify_glb_contract_transforms(contract_before)
    print(f"[VERIFY OK] {verified} contract nodes (doors / boat / waterfowl / colliders) keep exact world transforms in GLB (max drift {drift:.2e}); export_apply={not modifier_free}")


if __name__ == "__main__":
    main()
