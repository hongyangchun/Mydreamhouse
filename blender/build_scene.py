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
from config import clear_scene, configure_cycles_metal, set_collection_render_visible  # noqa: E402
from materials import build_materials, prepare_materials_for_gltf  # noqa: E402
from terrain_water import build_terrain_and_water  # noqa: E402
from architecture import build_architecture  # noqa: E402
from interiors import build_interiors  # noqa: E402
from courtyard_bridge import build_courtyard_and_bridge  # noqa: E402
from style_variants import build_style_variants  # noqa: E402
from treehouse_forest import build_treehouse_and_forest  # noqa: E402
from lighting_cameras import apply_lighting_preset, build_cameras  # noqa: E402

# Basis change applied by export_yup=True (Blender Z-up -> glTF Y-up)
_YUP = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))
_EXPORT_IMAGE_QUALITY = 72


def _is_data_image(img) -> bool:
    """Non-color maps (roughness / normal) tolerate far smaller textures than sRGB albedo."""
    label = f"{img.filepath} {img.name}".lower()
    return img.colorspace_settings.name == "Non-Color" or "rough" in label or "nor" in label


def downscale_export_images():
    """Downscale material textures in-memory just before GLB export (the saved .blend keeps full-res).
    Data maps -> 256px, sRGB diffuse / foliage -> 512px."""
    resized = {"data": [], "color": []}
    images = {
        n.image
        for m in bpy.data.materials
        if m.node_tree
        for n in m.node_tree.nodes
        if n.type == "TEX_IMAGE" and n.image
    }
    for img in images:
        kind = "data" if _is_data_image(img) else "color"
        limit = 256 if kind == "data" else 512
        if img.size[0] > limit or img.size[1] > limit:
            img.scale(min(limit, img.size[0]), min(limit, img.size[1]))
        resized[kind].append(img.name)
    return resized


def _mesh_signature(mesh):
    co = array("f", [0.0]) * (len(mesh.vertices) * 3)
    mesh.vertices.foreach_get("co", co)
    loop_verts = array("i", [0]) * len(mesh.loops)
    mesh.loops.foreach_get("vertex_index", loop_verts)
    return hashlib.blake2b(co.tobytes() + loop_verts.tobytes(), digest_size=16).digest()


def bake_modifiers_keep_instances():
    """Bake modifiers only on the objects that carry them, sharing one baked mesh per identical
    result so linked duplicates stay instanced. Returns True when the scene is modifier-free."""
    depsgraph = bpy.context.evaluated_depsgraph_get()
    baked = {}
    for obj in [o for o in bpy.data.objects if o.type == "MESH" and len(o.modifiers) > 0]:
        mesh = bpy.data.meshes.new_from_object(
            obj.evaluated_get(depsgraph), preserve_all_data_layers=True, depsgraph=depsgraph
        )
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
    prefix = GLTF_CONTRACT["nodeNames"]["waterfowlPrefix"]
    boat = GLTF_CONTRACT["nodeNames"]["lakeBoatRoot"]
    objs = [o for o in bpy.data.objects if o.name == boat or o.name.startswith(prefix)]
    for key in ("doorsInteractive", "collidersWalkable"):
        col = bpy.data.collections.get(COLLECTIONS[key])
        if col:
            objs.extend(col.all_objects)
    return {o.name: o.matrix_world.copy() for o in objs}


def _read_glb_json(path):
    with open(path, "rb") as fh:
        fh.read(12)  # GLB header
        length, _chunk_type = struct.unpack("<II", fh.read(8))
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
            rot = Quaternion((q[3], q[0], q[1], q[2])).to_matrix().to_4x4()
            local.append(Matrix.Translation(t) @ rot @ Matrix.Diagonal((*s, 1.0)))
    world = [None] * len(nodes)
    pending = list(range(len(nodes)))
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
    world = _gltf_world_matrices(nodes)
    worst = 0.0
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
    size = os.path.getsize(GLB_FILE)
    shared = [c for c in users.values() if c > 1]
    print("\n=== GLB Export Report ===")
    print(f"  GLB size:           {size} B ({size / 1048576:.2f} MB)")
    print(f"  Images:             {len(gltf.get('images', []))}, {image_bytes} B ({image_bytes / 1048576:.2f} MB) WebP q{_EXPORT_IMAGE_QUALITY}")
    print(f"  Textures 256px data / 512px sRGB: {len(resized['data'])} / {len(resized['color'])}")
    print(f"  Meshes:             {len(gltf['meshes'])} for {sum(users.values())} mesh nodes; "
          f"{len(shared)} shared meshes cover {sum(shared)} instanced nodes")
    print(f"  Nodes:              {len(nodes)}; Materials: {len(gltf.get('materials', []))}")


def build_in_memory():
    """Construct the full Blender scene in memory without writing files to disk."""
    clear_scene()
    mats = build_materials()

    build_terrain_and_water(mats)
    build_architecture(mats)
    build_interiors(mats)
    build_courtyard_and_bridge(mats)
    build_style_variants(mats)
    build_treehouse_and_forest(mats)
    build_cameras()

    apply_lighting_preset("afternoon")
    configure_cycles_metal(samples=64, use_denoising=True, adaptive_threshold=0.025)

    # Hide invisible ramp colliders & inactive roof/style variants during Blender renders
    col_colliders = bpy.data.collections.get(COLLECTIONS["collidersWalkable"])
    if col_colliders:
        col_colliders.hide_render = True
    set_collection_render_visible(COLLECTIONS["roofAman"], False)
    set_collection_render_visible(COLLECTIONS["roofModern"], False)
    set_collection_render_visible(COLLECTIONS["roofHybrid"], False)
    set_collection_render_visible(COLLECTIONS["roofJiangnan"], True)
    set_collection_render_visible(COLLECTIONS["styleJiangnan"], True)
    set_collection_render_visible(COLLECTIONS["styleNordic"], False)
    set_collection_render_visible(COLLECTIONS["styleTuscan"], False)
    set_collection_render_visible(COLLECTIONS["styleConcrete"], False)
    return mats, col_colliders


def main():
    _, col_colliders = build_in_memory()
    contract_before = capture_contract_transforms()

    print("\n=== Photorealistic Scene Summary ===")
    total_objs = 0
    for cname in COLLECTION_NAMES:
        col = bpy.data.collections.get(cname)
        cnt = len(col.objects) if col else 0
        total_objs += cnt
        print(f"  Collection {cname:20s}: {cnt} objects")
    print(f"  Total Objects: {total_objs}")

    # Save master .blend
    os.makedirs(os.path.dirname(BLEND_FILE), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_FILE)
    print(f"Saved Blender scene: {BLEND_FILE}")

    # ---- Everything below mutates only the in-memory copy for the WebGL export;      ----
    # ---- assets/dream_house.blend above keeps full-res textures and modifiers intact ----
    prepare_materials_for_gltf()
    to_remove = [o for o in bpy.data.objects if o.name.startswith("Src_") and o.location.z < -20.0]
    for o in to_remove:
        bpy.data.objects.remove(o, do_unlink=True)

    # Make sure Colliders_Walkable and ALL 4 Roof + Style variants are exported into GLB
    if col_colliders:
        col_colliders.hide_render = False
        col_colliders.hide_viewport = False
    for rkey in ("roofAman", "roofModern", "roofHybrid", "roofJiangnan", "styleJiangnan", "styleNordic", "styleTuscan", "styleConcrete"):
        set_collection_render_visible(COLLECTIONS[rkey], True)

    # Bake modifiers only where they exist so export_apply can stay off: with apply on, any
    # object carrying a modifier exports its own evaluated copy, which breaks glTF instancing
    # of linked duplicates (Forest / Shrub / Waterfowl ...).
    modifier_free = bake_modifiers_keep_instances()
    resized = downscale_export_images()

    os.makedirs(os.path.dirname(GLB_FILE), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=GLB_FILE,
        export_format="GLB",
        use_selection=False,
        export_apply=not modifier_free,
        export_yup=True,
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_image_quality=_EXPORT_IMAGE_QUALITY,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_cameras=False,
        export_lights=False,
        export_extras=True,
    )
    report_glb_stats(resized)
    verified, drift = verify_glb_contract_transforms(contract_before)
    print(
        f"[VERIFY OK] {verified} contract nodes (doors / boat / waterfowl / colliders) keep exact "
        f"world transforms in GLB (max drift {drift:.2e}); export_apply={not modifier_free}"
    )


if __name__ == "__main__":
    main()
