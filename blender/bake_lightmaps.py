"""
Deterministic UV2 Lightmap Atlas Packing & Cycles Metal GPU Dual-Preset Indirect GI Baker.

Partitions static architectural/landscape meshes into 4 non-overlapping UV2 atlases
(`lm_arch_1f`, `lm_arch_2f`, `lm_interior_1f`, `lm_courtyard`) while strictly excluding
dynamic doors, boats/waterfowl, foliage canopies, water planes, glass, colliders,
and swappable style/roof variants (`Style_*`, `Roof_*`).

Pure partitioning and manifest helpers remain importable in standard Python without `bpy`.
"""
import json
import math
import os
import sys

try:
    import numpy as np
except ImportError:  # pragma: no cover - stdlib-only unit tests
    np = None

_SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if _SCRIPT_DIR not in sys.path:
    sys.path.insert(0, _SCRIPT_DIR)

from scene_spec import COLLECTIONS, SECOND_FLOOR_MIN_Z, WEB_TEX_DIR  # noqa: E402

LIGHTMAP_DIR = os.path.join(WEB_TEX_DIR, "lightmaps")
LIGHTMAP_MANIFEST_PATH = os.path.join(LIGHTMAP_DIR, "manifest.json")
UV2_LAYER_NAME = "UVMap_Light"
LIGHTMAP_ATLAS_PROP = "lightmap_atlas"
LIGHTMAP_PRESETS = ("day", "twilight")

ATLAS_SPECS = {
    "lm_arch_1f": {"size": 1536, "margin_px": 5, "interior": True},
    "lm_arch_2f": {"size": 1536, "margin_px": 5, "interior": True},
    "lm_interior_1f": {"size": 1024, "margin_px": 4, "interior": True},
    "lm_courtyard": {"size": 1024, "margin_px": 4, "interior": False},
}

EXCLUDED_COLLECTIONS = frozenset({
    COLLECTIONS["doorsInteractive"],
    COLLECTIONS["collidersWalkable"],
    COLLECTIONS["forest"],
    COLLECTIONS["water"],
    COLLECTIONS["terrain"],
    COLLECTIONS["roadsParking"],
    COLLECTIONS["roofAman"],
    COLLECTIONS["roofModern"],
    COLLECTIONS["roofJiangnan"],
    COLLECTIONS["styleJiangnan"],
    COLLECTIONS["styleNordic"],
    COLLECTIONS["styleTuscan"],
    COLLECTIONS["styleConcrete"],
    COLLECTIONS["lightingCameras"],
})

EXCLUDED_NAME_SUBSTRINGS = (
    "Door_",
    "Water_",
    "Waterfowl_",
    "Lake_Boat",
    "Src_",
    "Collider_",
    "Fireplace_Flame",
    "Fireplace_Ember",
    "Courtyard_CherryTree",
    "Courtyard_Cherry_Petals",
    "EastArbor_Wisteria",
    "Treehouse_AncientTree",
    "Lotus",
    "Reed",
    "Moss",
    "Glass",
    "Lantern",
    "Bulb",
    "Candle",
    "Flame",
)


def classify_lightmap_atlas(
    obj_name: str,
    collection_name: str,
    min_world_z: float = 0.0,
    is_shared_mesh: bool = False,
    has_excluded_material_only: bool = False,
) -> str | None:
    """Return lightmap atlas ID for a static mesh, or None if it must be excluded."""
    if not obj_name or not collection_name:
        return None
    if is_shared_mesh or has_excluded_material_only:
        return None
    if collection_name in EXCLUDED_COLLECTIONS:
        return None
    if collection_name.startswith("Style_") or collection_name.startswith("Roof_"):
        return None
    if any(tok in obj_name for tok in EXCLUDED_NAME_SUBSTRINGS):
        return None
    if collection_name == COLLECTIONS["groundFloor"]:
        return "lm_arch_1f"
    if collection_name == COLLECTIONS["secondFloor"]:
        return "lm_arch_2f"
    if collection_name == COLLECTIONS["interiorFurniture"]:
        return "lm_arch_2f" if float(min_world_z) > SECOND_FLOOR_MIN_Z else "lm_interior_1f"
    if collection_name in (COLLECTIONS["courtyardBridge"], COLLECTIONS["pavilion"], COLLECTIONS["treehouse"]):
        return "lm_courtyard"
    return None


def validate_lightmap_manifest(manifest: dict) -> list[str]:
    """Validate structure and numeric ranges of a lightmap manifest dictionary."""
    errors = []
    if not isinstance(manifest, dict):
        return ["Manifest root must be a dict"]
    if manifest.get("uvChannel") != 1:
        errors.append("Manifest uvChannel must be 1")
    if manifest.get("flipY") is not False:
        errors.append("Manifest flipY must be false")
    if manifest.get("encoding") != "srgb-max-luminance":
        errors.append("Manifest encoding must be 'srgb-max-luminance'")
    atlases = manifest.get("atlases")
    if not isinstance(atlases, dict) or not atlases:
        errors.append("Manifest must contain a non-empty atlases map")
        return errors
    for atlas_id, entry in atlases.items():
        if atlas_id not in ATLAS_SPECS:
            errors.append(f"Unknown atlas ID: {atlas_id}")
            continue
        if not isinstance(entry, dict):
            errors.append(f"Atlas {atlas_id} entry must be a dict")
            continue
        for preset in LIGHTMAP_PRESETS:
            p_cfg = entry.get(preset)
            if not isinstance(p_cfg, dict):
                errors.append(f"Atlas {atlas_id} missing preset '{preset}'")
                continue
            if not isinstance(p_cfg.get("file"), str) or not p_cfg["file"].endswith(".webp"):
                errors.append(f"Atlas {atlas_id}.{preset}.file must be a .webp filename")
            max_lum = p_cfg.get("maxLuminance")
            if not isinstance(max_lum, (int, float)) or max_lum <= 0.0:
                errors.append(f"Atlas {atlas_id}.{preset}.maxLuminance must be > 0")
    return errors


def _pack_shelf_rects(items: list[tuple[int, float, float]], scale: float, margin_uv: float):
    """Attempt deterministic shelf packing into [margin, 1-margin]^2 at given scale."""
    x = margin_uv
    y = margin_uv
    row_h = 0.0
    limit = 1.0 - margin_uv
    placements = {}
    for idx, w_m, h_m in items:
        rw = max(margin_uv * 0.5, w_m * scale)
        rh = max(margin_uv * 0.5, h_m * scale)
        if rw > (limit - margin_uv) or rh > (limit - margin_uv):
            return None
        if x + rw > limit:
            x = margin_uv
            y += row_h + margin_uv
            row_h = 0.0
        if y + rh > limit:
            return None
        placements[idx] = (x, y, rw, rh)
        x += rw + margin_uv
        if rh > row_h:
            row_h = rh
    return placements


def pack_rects_normalized(rects_wh: list[tuple[float, float]], margin_uv: float) -> tuple[float, dict]:
    """Binary-search largest uniform meters->UV scale so all rects fit cleanly with margin_uv gutter."""
    if not rects_wh:
        return 1.0, {}
    indexed = sorted(
        [(i, float(w), float(h)) for i, (w, h) in enumerate(rects_wh)],
        key=lambda item: (-item[2], -item[1], item[0]),
    )
    total_area = sum(max(1e-5, w * h) for _, w, h in indexed)
    max_dim = max(max(w, h) for _, w, h in indexed)
    hi = min((1.0 - 2.0 * margin_uv) / max(1e-4, max_dim), math.sqrt(0.95 / max(1e-5, total_area)))
    lo = hi * 0.02
    best_scale = lo
    best_pack = _pack_shelf_rects(indexed, lo, margin_uv)
    while best_pack is None and lo > 1e-6:
        lo *= 0.5
        best_scale = lo
        best_pack = _pack_shelf_rects(indexed, lo, margin_uv)
    if best_pack is None:
        raise RuntimeError(f"Failed to pack {len(rects_wh)} lightmap islands into unit square")
    for _ in range(18):
        mid = 0.5 * (lo + hi)
        attempt = _pack_shelf_rects(indexed, mid, margin_uv)
        if attempt is not None:
            best_scale, best_pack = mid, attempt
            lo = mid
        else:
            hi = mid
    return best_scale, best_pack


def _material_is_excluded(mat) -> bool:
    if mat is None:
        return False
    if mat.get("is_glass", False) or mat.get("is_water", False) or mat.get("is_foliage_card", False):
        return True
    name = mat.name or ""
    if any(tok in name for tok in ("Glass", "Water", "Foliage", "Lantern", "CoveGlow", "Flame", "Ember", "Headlight", "Taillight", "EVCharger")):
        return True
    return False


def _obj_world_min_z(obj) -> float:
    from mathutils import Vector

    return min((obj.matrix_world @ Vector(corner)).z for corner in obj.bound_box)


COPLANAR_MERGE_MESHES = frozenset({"Wall_NorthExt_Wall"})


def _extract_world_islands(obj):
    """Split a mesh into connected coplanar-cone face islands projected onto world-metric 2D planes."""
    from mathutils import Vector

    mesh = obj.data
    n_polys = len(mesh.polygons)
    if n_polys == 0:
        return []
    mw = obj.matrix_world
    rot = mw.to_3x3().normalized()
    wverts = [mw @ v.co for v in mesh.vertices]

    edge_to_polys = {}
    poly_normals = []
    poly_centers = []
    for pi, poly in enumerate(mesh.polygons):
        wn = rot @ poly.normal
        wn.normalize()
        poly_normals.append(wn)
        poly_centers.append(mw @ poly.center)
        for ek in poly.edge_keys:
            edge_to_polys.setdefault(ek, []).append(pi)

    merge_coplanar = obj.name in COPLANAR_MERGE_MESHES
    visited = [False] * n_polys
    islands = []
    for seed in range(n_polys):
        if visited[seed]:
            continue
        seed_n = poly_normals[seed]
        visited[seed] = True
        if merge_coplanar:
            seed_d = seed_n.dot(poly_centers[seed])
            faces = [seed]
            for nb in range(seed + 1, n_polys):
                if not visited[nb] and poly_normals[nb].dot(seed_n) > 0.99:
                    if abs(seed_n.dot(poly_centers[nb]) - seed_d) < 0.025:
                        visited[nb] = True
                        faces.append(nb)
        else:
            queue = [seed]
            faces = []
            while queue:
                cur = queue.pop()
                faces.append(cur)
                for ek in mesh.polygons[cur].edge_keys:
                    for nb in edge_to_polys.get(ek, ()):
                        if not visited[nb] and poly_normals[nb].dot(seed_n) > 0.68:
                            visited[nb] = True
                            queue.append(nb)

        avg_n = Vector((0.0, 0.0, 0.0))
        for fi in faces:
            avg_n += poly_normals[fi] * max(1e-5, mesh.polygons[fi].area)
        if avg_n.length < 1e-6:
            avg_n = seed_n
        else:
            avg_n.normalize()
        up = Vector((0.0, 0.0, 1.0)) if abs(avg_n.z) < 0.9 else Vector((1.0, 0.0, 0.0))
        tan_u = up.cross(avg_n).normalized()
        tan_v = avg_n.cross(tan_u).normalized()

        loop_coords = []
        min_u, min_v = 1e9, 1e9
        max_u, max_v = -1e9, -1e9
        for fi in faces:
            poly = mesh.polygons[fi]
            for li in range(poly.loop_start, poly.loop_start + poly.loop_total):
                p = wverts[mesh.loops[li].vertex_index]
                u, v = p.dot(tan_u), p.dot(tan_v)
                loop_coords.append((li, u, v))
                if u < min_u:
                    min_u = u
                if u > max_u:
                    max_u = u
                if v < min_v:
                    min_v = v
                if v > max_v:
                    max_v = v
        w_m = max(0.02, max_u - min_u)
        h_m = max(0.02, max_v - min_v)
        islands.append((obj, faces, loop_coords, min_u, min_v, w_m, h_m))
    return islands


def partition_scene_for_lightmaps() -> dict[str, list]:
    """Partition all eligible static meshes in the current Blender scene into lightmap atlas buckets."""
    import bpy

    bpy.context.view_layer.update()
    buckets = {atlas_id: [] for atlas_id in ATLAS_SPECS}
    for obj in sorted(bpy.data.objects, key=lambda o: o.name):
        if obj.type != "MESH" or obj.data is None or len(obj.data.polygons) == 0:
            continue
        col = obj.get("collection") or (obj.users_collection[0].name if obj.users_collection else "")
        mats = [slot.material for slot in obj.material_slots if slot.material is not None]
        excluded_only = bool(mats) and all(_material_is_excluded(m) for m in mats)
        atlas_id = classify_lightmap_atlas(
            obj_name=obj.name,
            collection_name=col,
            min_world_z=_obj_world_min_z(obj),
            is_shared_mesh=(obj.data.users > 1),
            has_excluded_material_only=excluded_only,
        )
        if atlas_id is not None:
            buckets[atlas_id].append(obj)
    return buckets


def _ensure_uv_layers(mesh):
    """Ensure `UVMap` exists at slot 0 and create/reset `UVMap_Light` at slot 1."""
    if len(mesh.uv_layers) == 0:
        mesh.uv_layers.new(name="UVMap")
    uv0 = mesh.uv_layers[0]
    uv0.active_render = True
    uv2 = mesh.uv_layers.get(UV2_LAYER_NAME)
    if uv2 is None:
        uv2 = mesh.uv_layers.new(name=UV2_LAYER_NAME)
    return uv0, uv2


def pack_lightmap_uvs(tag_objects: bool = True) -> dict[str, list]:
    """Pack deterministic non-overlapping `UVMap_Light` (`TEXCOORD_1`) per atlas and tag objects."""
    buckets = partition_scene_for_lightmaps()
    for atlas_id, objs in buckets.items():
        if not objs:
            continue
        spec = ATLAS_SPECS[atlas_id]
        margin_uv = float(spec["margin_px"]) / float(spec["size"])
        all_islands = []
        for obj in objs:
            _ensure_uv_layers(obj.data)
            all_islands.extend(_extract_world_islands(obj))
            if tag_objects:
                obj[LIGHTMAP_ATLAS_PROP] = atlas_id
                obj.data[LIGHTMAP_ATLAS_PROP] = atlas_id

        rects = [(isl[5], isl[6]) for isl in all_islands]
        scale, placements = pack_rects_normalized(rects, margin_uv)

        for idx, (obj, _faces, loop_coords, min_u, min_v, _w_m, _h_m) in enumerate(all_islands):
            px, py, _rw, _rh = placements[idx]
            uv2_data = obj.data.uv_layers[UV2_LAYER_NAME].data
            for li, u, v in loop_coords:
                uv2_data[li].uv = (px + (u - min_u) * scale, py + (v - min_v) * scale)
        print(
            f"[Lightmap UV] {atlas_id:15s}: {len(objs):3d} meshes, {len(all_islands):5d} islands, "
            f"scale={scale:.5f} ({spec['size']}px, margin={spec['margin_px']}px)"
        )
    return buckets


def _make_bake_glass_mat():
    """Architectural glass that stays transparent to Cycles shadow and diffuse GI rays."""
    import bpy

    mat = bpy.data.materials.new("__BakeGlassTransparent")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    trans = nt.nodes.new("ShaderNodeBsdfTransparent")
    trans.inputs["Color"].default_value = (0.94, 0.96, 0.97, 1.0)
    nt.links.new(trans.outputs["BSDF"], out.inputs["Surface"])
    return mat


def _make_neutral_bake_mat(bake_img):
    """Neutral 0.78 diffuse Lambertian material carrying an active unconnected TEX_IMAGE bake target."""
    import bpy

    mat = bpy.data.materials.new("__BakeNeutralGI")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (0.78, 0.78, 0.78, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.88
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.15
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bake_img
    tex.select = True
    nt.nodes.active = tex
    return mat


def _configure_bake_preset(preset: str):
    """Configure Cycles world HDRI, key sun, practical lights, and emissives for `day` or `twilight`."""
    import bpy
    from lighting_cameras import apply_lighting_preset

    if preset == "day":
        apply_lighting_preset("afternoon")
        for obj in bpy.data.objects:
            if obj.type == "LIGHT" and "base_power" in obj:
                obj.data.energy = float(obj["base_power"]) * 0.08
        for mname, strength in (("WarmLanternGlow", 0.4), ("WarmCoveGlow", 0.3), ("RedSilkLantern", 0.4), ("FireplaceFlame", 3.0), ("FireplaceEmber", 2.0)):
            mat = bpy.data.materials.get(mname)
            if mat and mat.use_nodes:
                for n in mat.node_tree.nodes:
                    if n.type == "BSDF_PRINCIPLED" and "Emission Strength" in n.inputs:
                        n.inputs["Emission Strength"].default_value = strength
    elif preset == "twilight":
        apply_lighting_preset("sunset")
        sun = bpy.data.objects.get("Sun_Key")
        if sun:
            sun.data.energy = 0.32
            sun.data.color = (1.0, 0.58, 0.30)
        scene = bpy.context.scene
        if scene.world and scene.world.use_nodes:
            for n in scene.world.node_tree.nodes:
                if n.type == "BACKGROUND":
                    n.inputs["Strength"].default_value = 0.38
        for obj in bpy.data.objects:
            if obj.type == "LIGHT" and "base_power" in obj:
                mult = 2.65 if obj.name in ("Light_Fireplace", "Light_Living", "Light_Onsen2F", "Light_Master2F", "Light_Veranda") else 2.10
                obj.data.energy = float(obj["base_power"]) * mult
        for mname, strength in (("WarmLanternGlow", 14.0), ("WarmCoveGlow", 8.5), ("RedSilkLantern", 12.0), ("FireplaceFlame", 28.0), ("FireplaceEmber", 16.0)):
            mat = bpy.data.materials.get(mname)
            if mat and mat.use_nodes:
                for n in mat.node_tree.nodes:
                    if n.type == "BSDF_PRINCIPLED" and "Emission Strength" in n.inputs:
                        n.inputs["Emission Strength"].default_value = strength
    else:
        raise ValueError(f"Unknown lightmap bake preset: {preset}")


def _linear_to_srgb(arr: "np.ndarray") -> "np.ndarray":
    a = np.clip(arr, 0.0, 1.0)
    return np.where(a <= 0.0031308, a * 12.92, 1.055 * np.power(np.maximum(a, 1e-8), 1.0 / 2.4) - 0.055)


def _denoise_and_dilate_irradiance(irrad: "np.ndarray", valid: "np.ndarray", passes: int = 12) -> "np.ndarray":
    """Apply firefly clamp + 3x3 valid-masked median + a-trous bilateral smoothing + gutter dilation."""
    if not np.any(valid):
        return irrad.astype(np.float32)

    cap = max(0.8, float(np.percentile(irrad[valid], 99.3)) * 1.35)
    work = np.minimum(irrad, cap).astype(np.float32)
    h, w, _ = work.shape

    # Suppress isolated Cycles firefly spikes: replace valid pixels > 1.35x their 3x3 valid neighbor median
    p1 = np.pad(work, ((1, 1), (1, 1), (0, 0)), mode="edge")
    pm1 = np.pad(valid, ((1, 1), (1, 1)), mode="constant", constant_values=False)
    neigh = np.stack(
        [p1[1 + dy : 1 + dy + h, 1 + dx : 1 + dx + w] for dy in (-1, 0, 1) for dx in (-1, 0, 1)],
        axis=0,
    )
    nmask = np.stack(
        [pm1[1 + dy : 1 + dy + h, 1 + dx : 1 + dx + w] for dy in (-1, 0, 1) for dx in (-1, 0, 1)],
        axis=0,
    )
    has_valid_nb = nmask.any(axis=0)
    neigh_clean = np.where(nmask[..., None], neigh, np.nan)
    med = work.copy()
    if np.any(has_valid_nb):
        med[has_valid_nb] = np.nanmedian(neigh_clean[:, has_valid_nb, :], axis=0)
    spike = valid & (work.max(axis=2) > med.max(axis=2) * 1.35 + 0.03)
    work[spike] = med[spike]

    # 3-pass a-trous multi-scale edge-preserving bilateral filter (smooths low-freq GI mottling while preserving corners)
    for step, sigma_r in ((1, 0.42), (2, 0.32), (4, 0.22)):
        acc = np.zeros_like(work)
        wsum = np.zeros((h, w), dtype=np.float32)
        pad = 2 * step
        p_img = np.pad(work, ((pad, pad), (pad, pad), (0, 0)), mode="edge")
        p_val = np.pad(valid.astype(np.float32), ((pad, pad), (pad, pad)), mode="edge")
        inv_2sr2 = 1.0 / max(1e-4, 2.0 * sigma_r * sigma_r)
        for dy in (-2, -1, 0, 1, 2):
            for dx in (-2, -1, 0, 1, 2):
                sw = math.exp(-(dx * dx + dy * dy) * 0.26)
                oy, ox = pad + dy * step, pad + dx * step
                nb = p_img[oy : oy + h, ox : ox + w]
                vm = p_val[oy : oy + h, ox : ox + w]
                diff = nb - work
                rw = np.exp(-np.sum(diff * diff, axis=2) * inv_2sr2)
                wt = sw * vm * rw
                acc += nb * wt[..., None]
                wsum += wt
        good = valid & (wsum > 1e-5)
        work[good] = acc[good] / wsum[good, None]

    # Dilate valid irradiance outward into empty gutters so WebP mipmaps never sample black
    mask = valid.copy()
    for _ in range(passes):
        if np.all(mask):
            break
        p_img = np.pad(work, ((1, 1), (1, 1), (0, 0)), mode="edge")
        p_m = np.pad(mask.astype(np.float32), ((1, 1), (1, 1)), mode="edge")
        acc = np.zeros_like(work)
        wsum = np.zeros((h, w), dtype=np.float32)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dx == 0 and dy == 0:
                    continue
                wm = p_m[1 + dy : 1 + dy + h, 1 + dx : 1 + dx + w]
                acc += p_img[1 + dy : 1 + dy + h, 1 + dx : 1 + dx + w] * wm[..., None]
                wsum += wm
        fill = (~mask) & (wsum > 0.0)
        work[fill] = acc[fill] / wsum[fill, None]
        mask = mask | fill
    if np.any(mask) and not np.all(mask):
        work[~mask] = work[mask].mean(axis=0)
    return work


def _save_hdr_lightmap_webp(bake_img, out_path: str, quality: int = 88) -> float:
    """Normalize float irradiance, bilateral-denoise & dilate gutters, sRGB-encode, and write WebP."""
    import bpy

    w, h = bake_img.size[0], bake_img.size[1]
    px = np.empty(w * h * 4, dtype=np.float32)
    bake_img.pixels.foreach_get(px)
    rgba = px.reshape((h, w, 4))
    # Cycles DIFFUSE bake with pass_filter={'INDIRECT'} (without 'COLOR') outputs pure incident indirect irradiance
    irrad = np.maximum(rgba[..., :3], 0.0)
    valid = (rgba[..., 3] > 0.5) & (irrad.max(axis=2) > 1e-5)
    clean = _denoise_and_dilate_irradiance(irrad, valid, passes=14)
    p998 = float(np.percentile(clean[valid], 99.85)) if np.any(valid) else 1.0
    max_lum = float(max(0.25, min(8.0, round(p998 * 1.18, 4))))
    encoded = np.ones((h, w, 4), dtype=np.float32)
    encoded[..., :3] = _linear_to_srgb(clean / max_lum)

    out_img = bpy.data.images.new("__LM_WebP_Out", width=w, height=h, alpha=False, float_buffer=False)
    try:
        out_img.colorspace_settings.name = "Non-Color"
    except Exception:
        pass
    out_img.pixels.foreach_set(encoded.reshape(-1))

    scene = bpy.context.scene
    prev_fmt = scene.render.image_settings.file_format
    prev_qual = scene.render.image_settings.quality
    prev_mode = scene.render.image_settings.color_mode
    prev_vt = scene.view_settings.view_transform
    prev_look = scene.view_settings.look
    prev_exp = scene.view_settings.exposure
    try:
        scene.render.image_settings.file_format = "WEBP"
        scene.render.image_settings.quality = quality
        scene.render.image_settings.color_mode = "RGB"
        scene.view_settings.view_transform = "Raw"
        scene.view_settings.look = "None"
        scene.view_settings.exposure = 0.0
        os.makedirs(os.path.dirname(out_path), exist_ok=True)
        out_img.save_render(out_path, scene=scene)
    finally:
        scene.render.image_settings.file_format = prev_fmt
        scene.render.image_settings.quality = prev_qual
        scene.render.image_settings.color_mode = prev_mode
        scene.view_settings.view_transform = prev_vt
        scene.view_settings.look = prev_look
        scene.view_settings.exposure = prev_exp
        bpy.data.images.remove(out_img)
    return max_lum


def _build_bake_proxy(atlas_id: str, objs: list, fallback_mat):
    """Merge all meshes in an atlas into one world-space temporary object preserving real PBR materials & UV0/UV2."""
    import bmesh
    import bpy

    bm = bmesh.new()
    uv0_dst = bm.loops.layers.uv.new("UVMap")
    uv2_dst = bm.loops.layers.uv.new(UV2_LAYER_NAME)
    proxy_mats = []
    mat_to_idx = {}

    def _slot_idx(mat):
        m = mat if (mat is not None and mat.use_nodes) else fallback_mat
        if m.name not in mat_to_idx:
            mat_to_idx[m.name] = len(proxy_mats)
            proxy_mats.append(m)
        return mat_to_idx[m.name]

    for obj in objs:
        mesh = obj.data
        uv2 = mesh.uv_layers.get(UV2_LAYER_NAME)
        if uv2 is None:
            continue
        uv0 = mesh.uv_layers[0] if len(mesh.uv_layers) > 0 else None
        slot_remap = [_slot_idx(m) for m in mesh.materials] if len(mesh.materials) > 0 else [_slot_idx(fallback_mat)]
        mw = obj.matrix_world
        v_map = [bm.verts.new(mw @ v.co) for v in mesh.vertices]
        for poly in mesh.polygons:
            verts = [v_map[mesh.loops[li].vertex_index] for li in range(poly.loop_start, poly.loop_start + poly.loop_total)]
            try:
                f = bm.faces.new(verts)
            except ValueError:
                continue
            f.smooth = poly.use_smooth
            mi = poly.material_index
            f.material_index = slot_remap[mi] if mi < len(slot_remap) else slot_remap[0]
            for loop, li in zip(f.loops, range(poly.loop_start, poly.loop_start + poly.loop_total)):
                if uv0 is not None:
                    loop[uv0_dst].uv = uv0.data[li].uv
                loop[uv2_dst].uv = uv2.data[li].uv

    proxy_mesh = bpy.data.meshes.new(f"__BakeProxyMesh_{atlas_id}")
    bm.to_mesh(proxy_mesh)
    bm.free()
    for m in proxy_mats:
        proxy_mesh.materials.append(m)
    # UVMap (slot 0) drives PBR texture sampling (`active_render`), UVMap_Light (slot 1) is the bake target (`active`).
    proxy_mesh.uv_layers["UVMap"].active_render = True
    proxy_mesh.uv_layers[UV2_LAYER_NAME].active = True
    proxy_obj = bpy.data.objects.new(f"__BakeProxy_{atlas_id}", proxy_mesh)
    bpy.context.scene.collection.objects.link(proxy_obj)
    return proxy_obj, proxy_mesh, proxy_mats


def _enable_cycles_metal_gpu() -> str:
    """Enable Apple Silicon Cycles METAL GPU if available, falling back cleanly to CPU."""
    import bpy

    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "METAL"
        prefs.get_devices()
        gpu_enabled = False
        for dev in prefs.devices:
            is_gpu = dev.type == "METAL"
            dev.use = is_gpu
            if is_gpu:
                gpu_enabled = True
        if gpu_enabled:
            scene.cycles.device = "GPU"
            return "METAL_GPU"
    except Exception:
        pass
    scene.cycles.device = "CPU"
    return "CPU"


def _swap_materials_for_bake(bake_img):
    """Preserve real PBR albedos for Cycles GI; only swap glass to transparent so indirect rays enter cleanly."""
    import bpy

    fallback = _make_neutral_bake_mat(bake_img)
    glass = _make_bake_glass_mat()
    saved = {}
    for obj in bpy.data.objects:
        if obj.type != "MESH" or obj.data is None or obj.data.name in saved:
            continue
        mesh = obj.data
        mats = list(mesh.materials)
        has_glass = any(m is not None and (m.get("is_glass", False) or "Glass" in m.name) for m in mats)
        if not has_glass:
            continue
        saved[mesh.name] = mats
        for idx, mat in enumerate(mats):
            if mat is not None and (mat.get("is_glass", False) or "Glass" in mat.name):
                mesh.materials[idx] = glass
    return saved, fallback, glass


def _attach_bake_target_nodes(materials: list, bake_img) -> list:
    """Temporarily add an active unconnected Image Texture bake target node to every real material on the proxy."""
    attached = []
    seen = set()
    for mat in materials:
        if mat is None or not mat.use_nodes or mat.name in seen:
            continue
        seen.add(mat.name)
        nt = mat.node_tree
        prev_active = nt.nodes.active
        prev_selected = [n for n in nt.nodes if n.select]
        for n in prev_selected:
            n.select = False
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = bake_img
        tex.select = True
        nt.nodes.active = tex
        attached.append((nt, tex, prev_active, prev_selected))
    return attached


def _detach_bake_target_nodes(attached: list):
    """Remove temporary bake target nodes and restore prior active/selected states."""
    for nt, tex, prev_active, prev_selected in attached:
        nt.nodes.remove(tex)
        for n in prev_selected:
            n.select = True
        nt.nodes.active = prev_active


def _restore_bake_materials(saved: dict, temp_mats: tuple):
    """Overwrite material slots in place so polygon material_index values are preserved."""
    import bpy

    for mesh_name, mats in saved.items():
        mesh = bpy.data.meshes.get(mesh_name)
        if mesh is None:
            continue
        if not mats:
            mesh.materials.clear()
            continue
        for idx, m in enumerate(mats):
            if idx < len(mesh.materials):
                mesh.materials[idx] = m
            else:
                mesh.materials.append(m)
        while len(mesh.materials) > len(mats):
            mesh.materials.pop()
    for tm in temp_mats:
        if tm and tm.name in bpy.data.materials:
            bpy.data.materials.remove(tm)


def bake_all_lightmaps(
    samples: int = 48,
    quality: int = 88,
    output_dir: str = LIGHTMAP_DIR,
    presets: tuple = LIGHTMAP_PRESETS,
    buckets: dict | None = None,
    only_atlases: set[str] | None = None,
) -> dict:
    """Bake Cycles Metal GPU real-albedo indirect-only GI lightmaps for all 4 atlases across `day` & `twilight`."""
    import bpy
    from config import apply_render_collection_visibility, configure_cycles_metal

    apply_render_collection_visibility(active_roof="roofJiangnan", active_style="styleJiangnan", roof_vis=True)
    col_colliders = bpy.data.collections.get(COLLECTIONS["collidersWalkable"])
    if col_colliders:
        col_colliders.hide_render = True
    configure_cycles_metal(samples=samples, use_denoising=True, adaptive_threshold=0.035)
    device_mode = _enable_cycles_metal_gpu()
    scene = bpy.context.scene
    scene.cycles.max_bounces = 5
    scene.cycles.diffuse_bounces = 4
    scene.cycles.glossy_bounces = 1
    scene.cycles.transparent_max_bounces = 4
    scene.cycles.sample_clamp_indirect = 3.5
    scene.cycles.bake_type = "DIFFUSE"
    scene.render.bake.use_pass_direct = False
    scene.render.bake.use_pass_indirect = True
    scene.render.bake.use_pass_color = False
    scene.render.bake.use_clear = False
    scene.render.bake.margin = 4
    if hasattr(scene.render.bake, "margin_type"):
        scene.render.bake.margin_type = "EXTEND"
    print(f"[Lightmap Bake] Cycles device={device_mode}, samples={samples}, real_albedo=True, forest_visible=True, OIDN={scene.cycles.use_denoising}")

    if buckets is None:
        buckets = pack_lightmap_uvs(tag_objects=True)
    os.makedirs(output_dir, exist_ok=True)
    manifest_path = os.path.join(output_dir, "manifest.json")
    manifest = None
    if only_atlases and os.path.isfile(manifest_path):
        with open(manifest_path, "r", encoding="utf-8") as fh:
            manifest = json.load(fh)
    if not isinstance(manifest, dict):
        manifest = {
            "version": 1,
            "uvChannel": 1,
            "flipY": False,
            "encoding": "srgb-max-luminance",
            "samples": samples,
            "albedoMode": "real-pbr",
            "atlases": {aid: {"size": spec["size"], "interior": spec["interior"]} for aid, spec in ATLAS_SPECS.items()},
        }

    col_forest = bpy.data.collections.get(COLLECTIONS["forest"])
    prev_forest_hide = col_forest.hide_render if col_forest else False
    if col_forest:
        col_forest.hide_render = False

    try:
        for preset in presets:
            _configure_bake_preset(preset)
            for atlas_id, objs in buckets.items():
                if not objs or (only_atlases and atlas_id not in only_atlases):
                    continue
                size = ATLAS_SPECS[atlas_id]["size"]
                bake_img = bpy.data.images.new(f"__Bake_{atlas_id}_{preset}", width=size, height=size, alpha=True, float_buffer=True)
                bake_img.generated_color = (0.0, 0.0, 0.0, 0.0)
                saved, fallback, glass = _swap_materials_for_bake(bake_img)
                proxy_obj, proxy_mesh, proxy_mats = _build_bake_proxy(atlas_id, objs, fallback)
                attached_nodes = _attach_bake_target_nodes(proxy_mats, bake_img)
                prev_hide = {obj: (obj.hide_viewport, obj.hide_render) for obj in objs}
                try:
                    for obj in objs:
                        obj.hide_viewport = True
                        obj.hide_render = True
                    bpy.ops.object.select_all(action="DESELECT")
                    proxy_obj.select_set(True)
                    bpy.context.view_layer.objects.active = proxy_obj
                    print(f"[Lightmap Bake] Baking {atlas_id} ({preset}, {size}px, {samples} spp, {len(objs)} meshes, {len(proxy_mats)} real mats -> 1 proxy)...")
                    bpy.ops.object.bake(
                        type="DIFFUSE",
                        pass_filter={"INDIRECT"},
                        use_clear=True,
                        margin=4,
                    )
                    fname = f"{atlas_id}_{preset}.webp"
                    out_path = os.path.join(output_dir, fname)
                    max_lum = _save_hdr_lightmap_webp(bake_img, out_path, quality=quality)
                    fbytes = os.path.getsize(out_path)
                    manifest["atlases"][atlas_id][preset] = {"file": fname, "maxLuminance": max_lum, "bytes": fbytes}
                    print(f"  -> Saved {fname} ({fbytes / 1024:.1f} KB, maxLuminance={max_lum:.3f})")
                finally:
                    _detach_bake_target_nodes(attached_nodes)
                    for obj, (hv, hr) in prev_hide.items():
                        obj.hide_viewport = hv
                        obj.hide_render = hr
                    bpy.data.objects.remove(proxy_obj, do_unlink=True)
                    bpy.data.meshes.remove(proxy_mesh)
                    _restore_bake_materials(saved, (fallback, glass))
                    bpy.data.images.remove(bake_img)
    finally:
        if col_forest:
            col_forest.hide_render = prev_forest_hide

    manifest_path = os.path.join(output_dir, "manifest.json")
    with open(manifest_path, "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, indent=2)
    print(f"[Lightmap Bake OK] Wrote manifest -> {manifest_path}")
    return manifest

