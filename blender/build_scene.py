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

from scene_spec import BLEND_FILE, COLLECTION_NAMES, COLLECTIONS, GLB_FILE, GLTF_CONTRACT, PROJECT_DIR, WEB_MODELS_DIR  # noqa: E402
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
_EXPORT_IMAGE_QUALITY = 72
_DATA_MAX_PX = 512
_LOW_DATA_MAX_PX = 256
_HERO_COLOR_MAX_PX = 1024
_MID_COLOR_MAX_PX = 768
_STD_COLOR_MAX_PX = 512
_HERO_COLOR_SLOTS = ("plaster", "granite", "wood_teak", "wood_oak", "wood_dark", "foliage_cherry")
_MID_COLOR_SLOTS = ("roof_tile", "red_tile", "stone_path", "grass")
_LOW_DATA_SLOTS = ("grass", "asphalt", "gravel", "moss")
_UNUSED_WEB_VARIANT_KEYS = ("roofAman", "roofModern", "styleNordic", "styleTuscan", "styleConcrete")
_MODEL_ASSET_MANIFEST = os.path.join(PROJECT_DIR, "web", "src", "config", "modelAsset.json")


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


def _matches_slots(img, slots) -> bool:
    label = f"{img.filepath} {img.name}".lower().replace("\\", "/")
    return any(f"/{slot}/" in label or f"{slot}_" in label or f"/{slot}." in label for slot in slots)


def downscale_export_images():
    """Cap material textures in-memory before GLB export for fast WebGL delivery."""
    resized = {"data": [], "hero_color": [], "color": []}
    images = {n.image for m in bpy.data.materials if m.node_tree for n in m.node_tree.nodes if n.type == "TEX_IMAGE" and n.image}
    for img in images:
        if _is_data_image(img):
            kind = "data"
            limit = _LOW_DATA_MAX_PX if _matches_slots(img, _LOW_DATA_SLOTS) else _DATA_MAX_PX
        elif _matches_slots(img, _HERO_COLOR_SLOTS):
            kind, limit = "hero_color", _HERO_COLOR_MAX_PX
        elif _matches_slots(img, _MID_COLOR_SLOTS):
            kind, limit = "color", _MID_COLOR_MAX_PX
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


def verify_glb_contract_transforms(before, glb_path=GLB_FILE):
    """Round-trip check: every contract node in the exported GLB keeps its exact world transform."""
    nodes = _read_glb_json(glb_path)["nodes"]
    world, worst = _gltf_world_matrices(nodes), 0.0
    for name, ref in before.items():
        hits = [i for i, n in enumerate(nodes) if n.get("name") == name]
        assert hits, f"GLB contract node missing: {name}"
        for i in hits:
            got = _YUP.inverted() @ world[i] @ _YUP
            worst = max(worst, max(abs(g - r) for gr, rr in zip(got, ref) for g, r in zip(gr, rr)))
    assert worst < 1e-4, f"GLB contract world transforms drifted by {worst:.3e}"
    return len(before), worst


def report_glb_stats(resized, glb_path=GLB_FILE):
    gltf = _read_glb_json(glb_path)
    nodes = gltf["nodes"]
    users = {}
    for n in nodes:
        if "mesh" in n:
            users[n["mesh"]] = users.get(n["mesh"], 0) + 1
    image_bytes = sum(gltf["bufferViews"][i["bufferView"]]["byteLength"] for i in gltf.get("images", []) if "bufferView" in i)
    size, shared = os.path.getsize(glb_path), [c for c in users.values() if c > 1]
    print("\n=== GLB Export Report ===")
    print(f"  GLB path:           {os.path.basename(glb_path)}")
    print(f"  GLB size:           {size} B ({size / 1048576:.2f} MB)")
    print(f"  Images:             {len(gltf.get('images', []))}, {image_bytes} B ({image_bytes / 1048576:.2f} MB) WebP q{_EXPORT_IMAGE_QUALITY}")
    print(f"  Textures <={_DATA_MAX_PX}px data / <={_HERO_COLOR_MAX_PX}px hero sRGB / <={_STD_COLOR_MAX_PX}px std sRGB: {len(resized['data'])} / {len(resized['hero_color'])} / {len(resized['color'])}")
    print(f"  Meshes:             {len(gltf['meshes'])} for {sum(users.values())} mesh nodes; {len(shared)} shared meshes cover {sum(shared)} instanced nodes")
    print(f"  Nodes:              {len(nodes)}; Materials: {len(gltf.get('materials', []))}")


def prune_unused_web_variants():
    """Drop non-Jiangnan style & roof variant collections from the in-memory Web export scene."""
    removed_objs = 0
    drop_names = {COLLECTIONS[k] for k in _UNUSED_WEB_VARIANT_KEYS}
    for cname in drop_names:
        col = bpy.data.collections.get(cname)
        if not col:
            continue
        for obj in list(col.all_objects):
            if all(c.name in drop_names for c in obj.users_collection):
                bpy.data.objects.remove(obj, do_unlink=True)
                removed_objs += 1
        bpy.data.collections.remove(col)
    try:
        bpy.data.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
    except TypeError:
        bpy.data.orphans_purge()
    print(f"[Web Prune] Removed {removed_objs} objects across {len(drop_names)} unused style/roof collections")
    return removed_objs


def merge_static_non_lightmap_groups():
    """Pre-merge repetitive non-lightmap static meshes (shrubs, roof parts, road markings) before GLB export."""
    import bmesh

    groups = {}
    for obj in list(bpy.data.objects):
        if obj.type != "MESH" or obj.data is None or obj.parent is not None or len(obj.children) > 0:
            continue
        if obj.get("lightmap_atlas") or obj.get("collider_only") or obj.get("interactive_door"):
            continue
        col_name = obj.get("collection") or (obj.users_collection[0].name if obj.users_collection else "")
        eligible = (
            obj.name.startswith("Woodland_Shrub_")
            or col_name == COLLECTIONS["roofJiangnan"]
            or (col_name == COLLECTIONS["roadsParking"] and "Glass" not in obj.name and "Carport" not in obj.name)
        )
        if not eligible or len(obj.material_slots) != 1 or obj.material_slots[0].material is None:
            continue
        mat = obj.material_slots[0].material
        groups.setdefault((col_name, mat.name), (col_name, mat, []))[2].append(obj)

    merged_in, merged_out = 0, 0
    for (col_name, mat_name), (_, mat, objs) in groups.items():
        if len(objs) < 2:
            continue
        col = bpy.data.collections.get(col_name)
        if col is None:
            continue
        bm = bmesh.new()
        uv_layer = bm.loops.layers.uv.new("UVMap")
        for obj in objs:
            mesh = obj.data
            mw = obj.matrix_world
            uv_src = mesh.uv_layers[0].data if len(mesh.uv_layers) > 0 else None
            verts = [bm.verts.new(mw @ v.co) for v in mesh.vertices]
            for poly in mesh.polygons:
                fverts = [verts[mesh.loops[li].vertex_index] for li in range(poly.loop_start, poly.loop_start + poly.loop_total)]
                try:
                    face = bm.faces.new(fverts)
                except ValueError:
                    continue
                face.smooth = poly.use_smooth
                if uv_src is not None:
                    for loop, li in zip(face.loops, range(poly.loop_start, poly.loop_start + poly.loop_total)):
                        loop[uv_layer].uv = uv_src[li].uv
        new_mesh = bpy.data.meshes.new(f"WebBatch_{col_name}_{mat_name}")
        bm.to_mesh(new_mesh)
        bm.free()
        new_mesh.materials.append(mat)
        new_obj = bpy.data.objects.new(f"WebBatch_{col_name}_{mat_name}", new_mesh)
        new_obj["collection"] = col_name
        col.objects.link(new_obj)
        for obj in objs:
            bpy.data.objects.remove(obj, do_unlink=True)
        merged_in += len(objs)
        merged_out += 1
    if merged_in:
        try:
            bpy.data.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
        except TypeError:
            bpy.data.orphans_purge()
    print(f"[Web Merge] Collapsed {merged_in} repetitive static objects into {merged_out} GLB meshes")
    return merged_in, merged_out


def publish_hashed_glb(tmp_path):
    """Rename exported GLB to content-hashed filename and sync web/src/config/modelAsset.json."""
    h = hashlib.sha256()
    with open(tmp_path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    digest = h.hexdigest()
    short_hash = digest[:10]
    filename = f"dream_house.{short_hash}.glb"
    final_path = os.path.join(WEB_MODELS_DIR, filename)
    for fn in os.listdir(WEB_MODELS_DIR):
        if fn.startswith("dream_house") and fn.endswith(".glb") and fn != filename:
            os.remove(os.path.join(WEB_MODELS_DIR, fn))
    os.replace(tmp_path, final_path)
    manifest = {"glb": f"/models/{filename}", "sha256": digest, "bytes": os.path.getsize(final_path)}
    with open(_MODEL_ASSET_MANIFEST, "w", encoding="utf-8") as mf:
        json.dump(manifest, mf, indent=2)
        mf.write("\n")
    print(f"[Web Hash] Published {manifest['glb']} ({manifest['bytes']:,} B) -> {os.path.relpath(_MODEL_ASSET_MANIFEST, PROJECT_DIR)}")
    return final_path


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
    keep_all_styles = "--all-styles" in argv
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

    # Mutate in-memory copy only for WebGL export (saved .blend keeps full-res textures & all style variants)
    for o in [o for o in bpy.data.objects if o.name.startswith("Src_") and o.location.z < -20.0]:
        bpy.data.objects.remove(o, do_unlink=True)
    if not keep_all_styles:
        prune_unused_web_variants()
    modifier_free = bake_modifiers_keep_instances()
    lm_buckets = pack_lightmap_uvs(tag_objects=True)
    if do_bake:
        bake_all_lightmaps(samples=bake_samples, buckets=lm_buckets)
    if not keep_all_styles:
        merge_static_non_lightmap_groups()

    prepare_materials_for_gltf()
    if col_colliders:
        col_colliders.hide_render = False
        col_colliders.hide_viewport = False
    for rkey in (*ROOF_VARIANT_KEYS, *STYLE_VARIANT_KEYS):
        if COLLECTIONS[rkey] in bpy.data.collections:
            set_collection_render_visible(COLLECTIONS[rkey], True)

    resized = downscale_export_images()

    os.makedirs(WEB_MODELS_DIR, exist_ok=True)
    tmp_glb = os.path.join(WEB_MODELS_DIR, ".dream_house.export.tmp.glb")
    bpy.ops.export_scene.gltf(
        filepath=tmp_glb, export_format="GLB", use_selection=False, export_apply=not modifier_free,
        export_yup=True, export_materials="EXPORT", export_image_format="WEBP",
        export_image_quality=_EXPORT_IMAGE_QUALITY, export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6, export_cameras=False, export_lights=False, export_extras=True,
    )
    final_glb = publish_hashed_glb(tmp_glb)
    report_glb_stats(resized, glb_path=final_glb)
    verified, drift = verify_glb_contract_transforms(contract_before, glb_path=final_glb)
    print(f"[VERIFY OK] {verified} contract nodes (doors / boat / waterfowl / colliders) keep exact world transforms in GLB (max drift {drift:.2e}); export_apply={not modifier_free}")


if __name__ == "__main__":
    main()
