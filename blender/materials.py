"""
Photorealistic PBR Material Library powered by real CC0 Poly Haven image textures
(Base Color + Roughness + Normal Map) with glTF-native node wiring so both Blender Cycles
and Three.js WebGL render identical high-detail materials.
"""
import json
import os
import bpy
from config import set_bsdf_input
from gen_foliage_textures import ensure_foliage_textures
from scene_spec import TEX_MANIFEST, resolve_asset_path

_MANIFEST_CACHE = None


def _get_manifest() -> dict:
    global _MANIFEST_CACHE
    if _MANIFEST_CACHE is None:
        if os.path.exists(TEX_MANIFEST):
            with open(TEX_MANIFEST, "r", encoding="utf-8") as f:
                _MANIFEST_CACHE = json.load(f)
        else:
            _MANIFEST_CACHE = {"textures": {}, "hdris": {}}
    return _MANIFEST_CACHE


def _load_image(path: str, colorspace: str = "sRGB"):
    resolved = resolve_asset_path(path)
    if not resolved or not os.path.exists(resolved):
        return None
    img = bpy.data.images.load(resolved, check_existing=True)
    try:
        img.colorspace_settings.name = colorspace
    except Exception:
        pass
    return img


def _new_mat(name: str) -> bpy.types.Material:
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name=name)
    mat.use_nodes = True
    return mat


def _clear_and_get_bsdf(mat: bpy.types.Material):
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (520, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (200, 0)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return nt, bsdf, out


def _wire_tinted_image(nt: bpy.types.NodeTree, tex_node: bpy.types.Node, target_input, tint: tuple = None, mix_loc=(-60, 220)):
    """Connect an image texture color output to BSDF Base Color, optionally multiplied by `tint`."""
    if tint is not None:
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        mix.location = mix_loc
        mix.inputs[0].default_value = 1.0
        mix.inputs[7].default_value = (*tint[:3], 1.0)
        nt.links.new(tex_node.outputs["Color"], mix.inputs[6])
        nt.links.new(mix.outputs[2], target_input)
    else:
        nt.links.new(tex_node.outputs["Color"], target_input)


def _ensure_clay_material() -> bpy.types.Material:
    """Create or retrieve the canonical ClayOverride material."""
    clay = bpy.data.materials.get("ClayOverride")
    if clay is not None and clay.use_nodes:
        return clay
    clay = _new_mat("ClayOverride")
    clay.use_fake_user = True
    _, bsdf, _ = _clear_and_get_bsdf(clay)
    set_bsdf_input(bsdf, "Base Color", (0.85, 0.84, 0.82, 1.0))
    set_bsdf_input(bsdf, "Roughness", 0.78)
    set_bsdf_input(bsdf, ["Specular IOR Level", "Specular"], 0.35)
    return clay


def make_textured_mat(
    name: str,
    tex_slot: str,
    fallback_color: tuple,
    uv_scale: float = 1.0,
    tint: tuple = None,
    roughness: float = 0.6,
    metallic: float = 0.0,
    normal_strength: float = 0.75,
    subsurface: float = 0.0,
) -> bpy.types.Material:
    mat = _new_mat(name)
    nt, bsdf, _ = _clear_and_get_bsdf(mat)
    set_bsdf_input(bsdf, "Base Color", (*fallback_color[:3], 1.0))
    set_bsdf_input(bsdf, "Roughness", roughness)
    set_bsdf_input(bsdf, "Metallic", metallic)
    if subsurface > 0.0:
        set_bsdf_input(bsdf, ["Subsurface Weight", "Subsurface"], subsurface)

    tex_files = _get_manifest().get("textures", {}).get(tex_slot, {})

    tc = nt.nodes.new("ShaderNodeTexCoord")
    tc.location = (-820, 0)
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.location = (-620, 0)
    mp.inputs["Scale"].default_value = (uv_scale, uv_scale, uv_scale)
    nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])

    # Diffuse / Albedo
    diff_img = _load_image(tex_files.get("diff"), "sRGB")
    if diff_img is not None:
        tex_d = nt.nodes.new("ShaderNodeTexImage")
        tex_d.image = diff_img
        tex_d.location = (-360, 220)
        nt.links.new(mp.outputs["Vector"], tex_d.inputs["Vector"])
        _wire_tinted_image(nt, tex_d, bsdf.inputs["Base Color"], tint=tint, mix_loc=(-60, 220))
    elif tint is not None:
        set_bsdf_input(bsdf, "Base Color", (*tint[:3], 1.0))

    # Roughness
    rough_img = _load_image(tex_files.get("rough"), "Non-Color")
    if rough_img is not None:
        tex_r = nt.nodes.new("ShaderNodeTexImage")
        tex_r.image = rough_img
        tex_r.location = (-360, -40)
        nt.links.new(mp.outputs["Vector"], tex_r.inputs["Vector"])
        nt.links.new(tex_r.outputs["Color"], bsdf.inputs["Roughness"])

    # Normal Map
    nor_img = _load_image(tex_files.get("nor"), "Non-Color")
    if nor_img is not None:
        tex_n = nt.nodes.new("ShaderNodeTexImage")
        tex_n.image = nor_img
        tex_n.location = (-360, -320)
        nt.links.new(mp.outputs["Vector"], tex_n.inputs["Vector"])
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.location = (-60, -300)
        nmap.inputs["Strength"].default_value = normal_strength
        nt.links.new(tex_n.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    mat["is_glass"] = False
    mat["is_water"] = False
    mat["is_textured"] = True
    return mat


def make_solid_mat(
    name: str,
    color: tuple,
    roughness: float = 0.5,
    metallic: float = 0.0,
    coat: float = 0.0,
    subsurface: float = 0.0,
    alpha: float = 1.0,
) -> bpy.types.Material:
    mat = _new_mat(name)
    _, bsdf, _ = _clear_and_get_bsdf(mat)
    set_bsdf_input(bsdf, "Base Color", (*color[:3], 1.0))
    set_bsdf_input(bsdf, "Roughness", roughness)
    set_bsdf_input(bsdf, "Metallic", metallic)
    set_bsdf_input(bsdf, "Alpha", alpha)
    if coat > 0.0:
        set_bsdf_input(bsdf, ["Coat Weight", "Clearcoat"], coat)
    if subsurface > 0.0:
        set_bsdf_input(bsdf, ["Subsurface Weight", "Subsurface"], subsurface)
    mat["is_glass"] = False
    mat["is_water"] = False
    return mat


def make_foliage_mat(name: str, base_color: tuple, rough: float = 0.58, subsurf: float = 0.24) -> bpy.types.Material:
    """Matte botanical leaf material (subtle translucency, no plastic sheen)."""
    mat = _new_mat(name)
    _, bsdf, _ = _clear_and_get_bsdf(mat)
    set_bsdf_input(bsdf, "Base Color", (*base_color[:3], 1.0))
    set_bsdf_input(bsdf, "Roughness", rough)
    set_bsdf_input(bsdf, ["Subsurface Weight", "Subsurface"], subsurf)
    set_bsdf_input(bsdf, ["Specular IOR Level", "Specular"], 0.28)
    mat["is_glass"] = False
    mat["is_water"] = False
    return mat


def make_foliage_card_mat(
    name: str,
    png_path: str,
    tint: tuple = None,
    roughness: float = 0.78,
) -> bpy.types.Material:
    """Alpha-cutout botanical foliage branch card material with zero plastic shine."""
    mat = _new_mat(name)
    nt, bsdf, _ = _clear_and_get_bsdf(mat)
    set_bsdf_input(bsdf, "Roughness", roughness)
    set_bsdf_input(bsdf, "Metallic", 0.0)
    set_bsdf_input(bsdf, ["Specular IOR Level", "Specular"], 0.22)

    img = _load_image(png_path, "sRGB")
    if img is not None:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        tex.location = (-360, 120)
        _wire_tinted_image(nt, tex, bsdf.inputs["Base Color"], tint=tint, mix_loc=(-80, 180))
        nt.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])

    if hasattr(mat, "blend_method"):
        mat.blend_method = "CLIP"
    if hasattr(mat, "alpha_threshold"):
        mat.alpha_threshold = 0.42
    mat.use_backface_culling = False
    mat["is_glass"] = False
    mat["is_water"] = False
    mat["is_foliage_card"] = True
    return mat


def make_glass_mat(name: str = "ArchGlass", tint=(0.86, 0.94, 0.96), roughness=0.025) -> bpy.types.Material:
    mat = _new_mat(name)
    _, bsdf, _ = _clear_and_get_bsdf(mat)
    set_bsdf_input(bsdf, "Base Color", (*tint, 1.0))
    set_bsdf_input(bsdf, "Roughness", roughness)
    set_bsdf_input(bsdf, "IOR", 1.51)
    set_bsdf_input(bsdf, ["Transmission Weight", "Transmission"], 0.94)
    set_bsdf_input(bsdf, ["Specular IOR Level", "Specular"], 0.72)
    set_bsdf_input(bsdf, "Alpha", 1.0)
    mat["gltf_alpha"] = 0.24
    mat["is_glass"] = True
    mat["is_water"] = False
    return mat


def make_water_mat(name: str, deep_color=(0.03, 0.14, 0.17), wave_scale=14.0) -> bpy.types.Material:
    mat = _new_mat(name)
    nt, bsdf, _ = _clear_and_get_bsdf(mat)
    set_bsdf_input(bsdf, "Base Color", (*deep_color, 1.0))
    set_bsdf_input(bsdf, "Roughness", 0.035)
    set_bsdf_input(bsdf, "IOR", 1.333)
    set_bsdf_input(bsdf, ["Transmission Weight", "Transmission"], 0.62)
    set_bsdf_input(bsdf, ["Specular IOR Level", "Specular"], 0.90)

    # Multi-frequency procedural ripple bump for Cycles photorealistic water
    tc = nt.nodes.new("ShaderNodeTexCoord")
    tc.location = (-780, -180)
    n1 = nt.nodes.new("ShaderNodeTexNoise")
    n1.location = (-520, -100)
    n1.inputs["Scale"].default_value = wave_scale
    n1.inputs["Detail"].default_value = 6.0
    n1.inputs["Roughness"].default_value = 0.45

    n2 = nt.nodes.new("ShaderNodeTexNoise")
    n2.location = (-520, -320)
    n2.inputs["Scale"].default_value = wave_scale * 3.2
    n2.inputs["Detail"].default_value = 4.0

    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "FLOAT"
    mix.location = (-280, -200)
    mix.inputs[0].default_value = 0.35

    bump = nt.nodes.new("ShaderNodeBump")
    bump.location = (-60, -200)
    bump.inputs["Strength"].default_value = 0.18
    bump.inputs["Distance"].default_value = 0.035

    nt.links.new(tc.outputs["Object"], n1.inputs["Vector"])
    nt.links.new(tc.outputs["Object"], n2.inputs["Vector"])
    nt.links.new(n1.outputs["Fac"], mix.inputs[2])
    nt.links.new(n2.outputs["Fac"], mix.inputs[3])
    nt.links.new(mix.outputs[0], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    mat["is_glass"] = False
    mat["is_water"] = True
    return mat


def make_emissive_mat(name: str, color=(1.0, 0.78, 0.44), strength=7.5) -> bpy.types.Material:
    mat = _new_mat(name)
    _, bsdf, _ = _clear_and_get_bsdf(mat)
    set_bsdf_input(bsdf, "Base Color", (*color, 1.0))
    set_bsdf_input(bsdf, "Roughness", 0.25)
    set_bsdf_input(bsdf, ["Emission Color", "Emission"], (*color, 1.0))
    set_bsdf_input(bsdf, "Emission Strength", strength)
    mat["is_glass"] = False
    mat["is_water"] = False
    return mat


def _add_flora_and_wildlife_materials(mats: dict, foliage_pngs: dict):
    """Register late-cherry blossom, cascading wisteria, and waterfowl plumage/bill materials."""
    mats["bark_cherry"] = make_textured_mat("TreeBarkCherry", "bark", (0.24, 0.13, 0.12), uv_scale=1.2, tint=(0.58, 0.36, 0.34), roughness=0.72, normal_strength=0.95)
    mats["foliage_cherry"] = make_foliage_card_mat("FoliageCherryBlossom", foliage_pngs["cherry"], tint=(1.04, 0.96, 0.99), roughness=0.72)
    mats["foliage_cherry_deep"] = make_foliage_card_mat("FoliageCherryDeep", foliage_pngs["cherry"], tint=(0.96, 0.78, 0.87), roughness=0.72)
    mats["cherry_petal"] = make_foliage_mat("CherryPetalPink", (0.96, 0.68, 0.78), rough=0.52, subsurf=0.35)

    mats["wisteria_vine"] = make_textured_mat("WisteriaVineBark", "bark", (0.26, 0.21, 0.16), uv_scale=1.6, tint=(0.68, 0.60, 0.50), roughness=0.88, normal_strength=1.0)
    mats["foliage_wisteria"] = make_foliage_card_mat("FoliageWisteriaBlossom", foliage_pngs["wisteria"], tint=(1.02, 0.94, 1.08), roughness=0.72)
    mats["foliage_wisteria_deep"] = make_foliage_card_mat("FoliageWisteriaDeep", foliage_pngs["wisteria"], tint=(0.86, 0.74, 1.04), roughness=0.72)
    mats["foliage_wisteria_leaf"] = make_foliage_card_mat("FoliageWisteriaLeaf", foliage_pngs["broadleaf"], tint=(0.86, 1.05, 0.78), roughness=0.76)

    mats["duck_drake_head"] = make_solid_mat("DuckDrakeHead", (0.05, 0.28, 0.18), roughness=0.32, coat=0.35)
    mats["duck_drake_body"] = make_solid_mat("DuckDrakeBody", (0.58, 0.56, 0.52), roughness=0.72)
    mats["duck_drake_breast"] = make_solid_mat("DuckDrakeBreast", (0.36, 0.16, 0.10), roughness=0.72)
    mats["duck_hen_body"] = make_solid_mat("DuckHenBody", (0.42, 0.30, 0.20), roughness=0.74)
    mats["goose_white"] = make_solid_mat("GooseWhiteFeather", (0.94, 0.93, 0.89), roughness=0.68)
    mats["bird_bill_yellow"] = make_solid_mat("BirdBillYellow", (0.86, 0.64, 0.12), roughness=0.38)
    mats["bird_bill_orange"] = make_solid_mat("BirdBillOrange", (0.90, 0.40, 0.08), roughness=0.36)
    mats["bird_eye"] = make_solid_mat("BirdEyeDark", (0.03, 0.03, 0.03), roughness=0.10, coat=0.50)


def build_materials() -> dict:
    mats = {}

    # Real 1K/2K Textured Architecture
    mats["plaster_white"] = make_textured_mat("PlasterWhite", "plaster", (0.91, 0.89, 0.85), uv_scale=0.65, tint=(0.97, 0.95, 0.91), normal_strength=0.45)
    mats["plaster_interior"] = make_textured_mat("PlasterInterior", "plaster", (0.93, 0.91, 0.87), uv_scale=0.65, tint=(0.98, 0.96, 0.93), normal_strength=0.35)
    mats["tuscan_shutter"] = make_solid_mat("TuscanShutterOlive", (0.28, 0.37, 0.25), roughness=0.62)
    mats["nordic_cream"] = make_solid_mat("NordicCreamTrim", (0.04, 0.045, 0.044), roughness=0.48, metallic=0.32)
    mats["champagne_metal"] = make_solid_mat("ChampagneMetal", (0.061, 0.072, 0.089), roughness=0.30, metallic=0.74)
    mats["plinth_granite"] = make_textured_mat("PlinthGranite", "granite", (0.30, 0.31, 0.32), uv_scale=0.8, tint=(0.65, 0.66, 0.68), normal_strength=0.75)
    mats["roof_slate"] = make_textured_mat("RoofSlateTile", "roof_tile", (0.14, 0.15, 0.18), uv_scale=1.15, tint=(0.55, 0.56, 0.62), normal_strength=0.95)
    mats["roof_ridge"] = make_textured_mat("RoofRidgeDark", "granite", (0.11, 0.12, 0.15), uv_scale=1.0, tint=(0.30, 0.31, 0.36), normal_strength=0.60)
    mats["roof_metal_dark"] = make_solid_mat("RoofMetalStandingSeam", (0.10, 0.11, 0.13), roughness=0.32, metallic=0.72, coat=0.18)
    mats["raked_gravel"] = make_textured_mat("ZenRakedGravel", "granite", (0.83, 0.81, 0.77), uv_scale=2.4, tint=(0.95, 0.93, 0.89), roughness=0.92, normal_strength=0.62)
    mats["moss_velvet"] = make_foliage_mat("MossVelvet", (0.13, 0.29, 0.10), rough=0.84, subsurf=0.16)
    mats["pavilion_red"] = make_textured_mat("PavilionRedTile", "red_tile", (0.62, 0.16, 0.11), uv_scale=1.4, tint=(0.95, 0.42, 0.32), normal_strength=0.95)
    mats["pavilion_pillar"] = make_solid_mat("PavilionPillarRed", (0.44, 0.10, 0.08), roughness=0.32, coat=0.35)

    # Real Textured Woods
    mats["wood_walnut"] = make_textured_mat("WoodWalnut", "wood_dark", (0.22, 0.13, 0.08), uv_scale=1.0, tint=(0.78, 0.68, 0.58), normal_strength=0.55)
    mats["wood_teak"] = make_textured_mat("WoodTeakDeck", "wood_teak", (0.44, 0.28, 0.16), uv_scale=0.9, tint=(0.92, 0.78, 0.62), normal_strength=0.75)
    mats["wood_cedar"] = make_textured_mat("WoodCedar", "wood_teak", (0.50, 0.32, 0.18), uv_scale=1.1, tint=(1.0, 0.82, 0.64), normal_strength=0.65)
    mats["wood_oak_floor"] = make_textured_mat("WoodOakFloor", "wood_oak", (0.55, 0.40, 0.25), uv_scale=0.85, tint=(0.95, 0.88, 0.78), normal_strength=0.45)
    mats["bark"] = make_textured_mat("TreeBark", "bark", (0.20, 0.14, 0.10), uv_scale=1.1, tint=(0.75, 0.68, 0.60), roughness=0.90, normal_strength=1.15)
    mats["bark_birch"] = make_textured_mat("TreeBarkPale", "bark", (0.44, 0.39, 0.34), uv_scale=1.2, tint=(0.95, 0.90, 0.84), roughness=0.88, normal_strength=0.95)

    # Real Textured Landscape & Stone
    mats["grass_lawn"] = make_textured_mat("GrassLawn", "grass", (0.16, 0.34, 0.11), uv_scale=0.42, tint=(0.78, 0.92, 0.68), normal_strength=0.80)
    mats["grass_wild"] = make_textured_mat("GrassWild", "grass", (0.12, 0.26, 0.09), uv_scale=0.22, tint=(0.64, 0.78, 0.56), normal_strength=0.90)
    mats["mud_bed"] = make_textured_mat("LakeBed", "rock", (0.13, 0.11, 0.09), uv_scale=0.35, tint=(0.35, 0.32, 0.26), normal_strength=0.90)
    mats["bluestone"] = make_textured_mat("BluestonePaver", "stone_path", (0.34, 0.36, 0.38), uv_scale=0.85, tint=(0.74, 0.77, 0.80), normal_strength=0.85)
    mats["boulder_rock"] = make_textured_mat("BoulderRock", "rock", (0.28, 0.28, 0.26), uv_scale=0.75, tint=(0.72, 0.74, 0.70), normal_strength=1.10)
    mats["asphalt_road"] = make_textured_mat("AsphaltRoad", "asphalt", (0.16, 0.16, 0.17), uv_scale=0.55, tint=(0.65, 0.65, 0.67), normal_strength=0.75)
    mats["road_line"] = make_solid_mat("RoadLineWhite", (0.86, 0.85, 0.80), roughness=0.65)
    mats["travertine"] = make_textured_mat("TravertineStone", "granite", (0.78, 0.74, 0.66), uv_scale=0.9, tint=(0.98, 0.94, 0.86), normal_strength=0.40)
    mats["marble_white"] = make_textured_mat("MarbleWhite", "marble", (0.90, 0.90, 0.88), uv_scale=0.7, tint=(0.98, 0.98, 0.97), roughness=0.18, normal_strength=0.22)
    mats["tile_bath"] = make_textured_mat("TileBathGrey", "granite", (0.64, 0.65, 0.64), uv_scale=1.1, tint=(0.86, 0.86, 0.85), roughness=0.32, normal_strength=0.35)

    # Glass & Metals
    mats["bronze_frame"] = make_solid_mat("DarkBronzeFrame", (0.10, 0.085, 0.075), roughness=0.28, metallic=0.86)
    mats["brass_handle"] = make_solid_mat("BrassHandle", (0.76, 0.58, 0.26), roughness=0.24, metallic=0.92)
    mats["glass"] = make_glass_mat("ArchGlass", tint=(0.86, 0.94, 0.96), roughness=0.025)
    mats["glass_railing"] = make_glass_mat("GlassRailing", tint=(0.82, 0.92, 0.95), roughness=0.025)

    # Water & Waterfall Foam
    mats["water_natural"] = make_water_mat("WaterNatural", deep_color=(0.03, 0.15, 0.19), wave_scale=12.0)
    mats["water_artificial"] = make_water_mat("WaterArtificial", deep_color=(0.05, 0.24, 0.27), wave_scale=18.0)
    mats["water_foam"] = make_solid_mat("WaterFoam", (0.88, 0.95, 0.97), roughness=0.28, alpha=0.82)

    # Botanical Alpha-Cutout Branch Card Materials + Ground Plant Materials
    foliage_pngs = ensure_foliage_textures()
    mats["foliage_camphor"] = make_foliage_card_mat("FoliageCamphor", foliage_pngs["broadleaf"], tint=(0.86, 0.94, 0.84), roughness=0.78)
    mats["foliage_zelkova"] = make_foliage_card_mat("FoliageZelkova", foliage_pngs["broadleaf"], tint=(0.98, 1.02, 0.86), roughness=0.78)
    mats["foliage_birch"] = make_foliage_card_mat("FoliageBirch", foliage_pngs["broadleaf"], tint=(1.06, 1.08, 0.88), roughness=0.76)
    mats["foliage_pine"] = make_foliage_card_mat("FoliagePine", foliage_pngs["pine"], tint=(0.92, 0.98, 0.92), roughness=0.80)
    mats["foliage_maple"] = make_foliage_card_mat("FoliageMaple", foliage_pngs["maple"], tint=(1.0, 0.96, 0.94), roughness=0.76)
    mats["foliage_bamboo"] = make_foliage_card_mat("FoliageBamboo", foliage_pngs["bamboo"], tint=(0.96, 1.02, 0.92), roughness=0.74)

    mats["leaf_deep"] = make_foliage_mat("LeafDeepGreen", (0.07, 0.21, 0.06), rough=0.62, subsurf=0.22)
    mats["leaf_mid"] = make_foliage_mat("LeafMidGreen", (0.13, 0.31, 0.09), rough=0.58, subsurf=0.26)
    mats["leaf_bright"] = make_foliage_mat("LeafBrightGreen", (0.20, 0.39, 0.12), rough=0.56, subsurf=0.28)
    mats["leaf_pine"] = make_foliage_mat("LeafPine", (0.06, 0.17, 0.07), rough=0.65, subsurf=0.18)
    mats["leaf_maple"] = make_foliage_mat("LeafMapleRed", (0.58, 0.14, 0.07), rough=0.56, subsurf=0.28)
    mats["bamboo_green"] = make_foliage_mat("BambooStalk", (0.18, 0.36, 0.10), rough=0.44, subsurf=0.18)
    mats["lotus_pad"] = make_foliage_mat("LotusPad", (0.12, 0.34, 0.12), rough=0.38, subsurf=0.32)
    mats["lotus_pink"] = make_foliage_mat("LotusPink", (0.90, 0.48, 0.58), rough=0.36, subsurf=0.45)
    mats["reed_stalk"] = make_foliage_mat("ReedStalk", (0.26, 0.34, 0.14), rough=0.62, subsurf=0.20)

    # Textured Fabrics & Furniture Props
    mats["fabric_linen"] = make_textured_mat("FabricLinen", "fabric", (0.84, 0.81, 0.75), uv_scale=3.0, tint=(0.86, 0.83, 0.77), roughness=0.88, normal_strength=0.45)
    mats["fabric_charcoal"] = make_textured_mat("FabricCharcoal", "fabric", (0.20, 0.21, 0.23), uv_scale=3.0, tint=(0.24, 0.25, 0.27), roughness=0.86, normal_strength=0.45)
    mats["fabric_sage"] = make_textured_mat("FabricSage", "fabric", (0.34, 0.42, 0.36), uv_scale=3.0, tint=(0.38, 0.46, 0.40), roughness=0.86, normal_strength=0.45)
    mats["fabric_terracotta"] = make_textured_mat("FabricTerracotta", "fabric", (0.62, 0.28, 0.18), uv_scale=3.0, tint=(0.66, 0.32, 0.22), roughness=0.86, normal_strength=0.45)
    mats["ceramic_white"] = make_solid_mat("CeramicWhite", (0.94, 0.94, 0.92), roughness=0.14, coat=0.40)
    mats["stainless"] = make_solid_mat("StainlessSteel", (0.72, 0.74, 0.76), roughness=0.22, metallic=0.92)
    mats["black_matte"] = make_solid_mat("BlackMatte", (0.07, 0.07, 0.08), roughness=0.52, metallic=0.22)
    mats["car_silver"] = make_solid_mat("CarSilver", (0.74, 0.76, 0.79), roughness=0.14, metallic=0.85, coat=0.75)
    mats["car_slate"] = make_solid_mat("CarSlate", (0.14, 0.19, 0.25), roughness=0.14, metallic=0.80, coat=0.75)
    mats["car_champagne"] = make_solid_mat("CarChampagne", (0.66, 0.60, 0.50), roughness=0.16, metallic=0.76, coat=0.75)
    mats["car_headlight"] = make_emissive_mat("CarHeadlight", color=(1.0, 0.96, 0.88), strength=2.5)
    mats["car_taillight"] = make_emissive_mat("CarTaillight", color=(0.95, 0.12, 0.08), strength=2.5)
    mats["art_ink"] = make_textured_mat("ArtInkCanvas", "marble", (0.84, 0.81, 0.76), uv_scale=0.5, tint=(0.80, 0.78, 0.72), roughness=0.75, normal_strength=0.15)
    mats["book_red"] = make_solid_mat("BookRed", (0.48, 0.15, 0.13), roughness=0.62)
    mats["book_blue"] = make_solid_mat("BookBlue", (0.15, 0.25, 0.40), roughness=0.62)
    mats["book_ochre"] = make_solid_mat("BookOchre", (0.64, 0.46, 0.18), roughness=0.62)

    # Emissive Lighting Fixtures
    mats["warm_lantern"] = make_emissive_mat("WarmLanternGlow", color=(1.0, 0.76, 0.42), strength=7.5)
    mats["warm_cove"] = make_emissive_mat("WarmCoveGlow", color=(1.0, 0.80, 0.50), strength=4.5)
    mats["red_silk_lantern"] = make_emissive_mat("RedSilkLantern", color=(1.0, 0.36, 0.18), strength=6.5)
    mats["tv_screen"] = make_emissive_mat("ScreenSoft", color=(0.14, 0.18, 0.22), strength=0.45)
    mats["fireplace_flame"] = make_emissive_mat("FireplaceFlame", color=(1.0, 0.44, 0.08), strength=14.0)
    mats["fireplace_ember"] = make_emissive_mat("FireplaceEmber", color=(0.95, 0.20, 0.03), strength=8.5)
    # Architectural & Living Details: Lotus Rain Chains, Integrated Solar Shingles, EV Charger Glow, House Pets & Koi
    mats["copper_chain"] = make_solid_mat("CopperChain", (0.56, 0.30, 0.16), roughness=0.32, metallic=0.88)
    mats["solar_tile"] = make_solid_mat("SolarShingle", (0.06, 0.08, 0.13), roughness=0.14, metallic=0.55, coat=0.75)
    mats["ev_glow"] = make_emissive_mat("EVChargerGlow", color=(0.12, 0.92, 0.72), strength=5.0)
    mats["pet_shiba"] = make_solid_mat("PetShiba", (0.76, 0.50, 0.24), roughness=0.88)
    mats["pet_cat"] = make_solid_mat("PetGingerCat", (0.82, 0.44, 0.16), roughness=0.86)
    mats["koi_orange"] = make_solid_mat("KoiOrange", (0.94, 0.28, 0.06), roughness=0.22, coat=0.60)
    mats["koi_white"] = make_solid_mat("KoiWhite", (0.95, 0.94, 0.92), roughness=0.20, coat=0.60)
    _add_flora_and_wildlife_materials(mats, foliage_pngs)

    # Clay Override Material (Fake User keeps it persisted in .blend)
    mats["clay_override"] = _ensure_clay_material()

    return mats


def apply_clay_override(enable: bool = True) -> dict:
    """Swap non-glass, non-water mesh materials to architectural clay (keyed per unique mesh)."""
    clay_mat = _ensure_clay_material()
    saved = {}
    if enable:
        for obj in bpy.data.objects:
            if obj.type != "MESH" or obj.data is None:
                continue
            mesh = obj.data
            if mesh.name in saved:
                continue
            saved[mesh.name] = list(mesh.materials)
            for idx, mat in enumerate(mesh.materials):
                if mat is None:
                    mesh.materials[idx] = clay_mat
                elif mat.get("is_glass", False) or mat.get("is_water", False):
                    continue
                else:
                    mesh.materials[idx] = clay_mat
    return saved


def restore_materials(saved: dict):
    """Overwrite material slots in place so polygon material_index values are preserved."""
    for mesh_name, mats in saved.items():
        mesh = bpy.data.meshes.get(mesh_name)
        if mesh is not None:
            for idx, m in enumerate(mats):
                if idx < len(mesh.materials):
                    mesh.materials[idx] = m
                else:
                    mesh.materials.append(m)


def prepare_materials_for_gltf():
    """
    Prepare glass and water materials cleanly for glTF 2.0 export while KEEPING
    all real Poly Haven Image Texture PBR connections intact for Three.js!
    """
    for mat in bpy.data.materials:
        if not mat.use_nodes:
            continue
        if mat.get("is_glass", False):
            nt, bsdf, _ = _clear_and_get_bsdf(mat)
            set_bsdf_input(bsdf, "Base Color", (0.84, 0.93, 0.96, 1.0))
            set_bsdf_input(bsdf, "Roughness", 0.05)
            set_bsdf_input(bsdf, "Metallic", 0.08)
            set_bsdf_input(bsdf, "Alpha", 0.24)
            if hasattr(mat, "blend_method"):
                mat.blend_method = "BLEND"
        elif mat.get("is_water", False):
            nt, bsdf, _ = _clear_and_get_bsdf(mat)
            col = (0.05, 0.24, 0.27, 1.0) if "Artificial" in mat.name else (0.03, 0.16, 0.20, 1.0)
            set_bsdf_input(bsdf, "Base Color", col)
            set_bsdf_input(bsdf, "Roughness", 0.06)
            set_bsdf_input(bsdf, "Metallic", 0.12)
            set_bsdf_input(bsdf, "Alpha", 0.85)
            if hasattr(mat, "blend_method"):
                mat.blend_method = "BLEND"
