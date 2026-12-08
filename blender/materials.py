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


def _new_mat(name: str, is_glass: bool = False, is_water: bool = False, **extra_flags):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (520, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (200, 0)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    mat["is_glass"] = is_glass
    mat["is_water"] = is_water
    for k, v in extra_flags.items():
        mat[k] = v
    return mat, nt, bsdf


def _wire_tinted_image(nt, tex_node, target_input, tint=None, mix_loc=(-60, 220)):
    if tint is not None:
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type, mix.blend_type, mix.location = "RGBA", "MULTIPLY", mix_loc
        mix.inputs[0].default_value = 1.0
        mix.inputs[7].default_value = (*tint[:3], 1.0)
        nt.links.new(tex_node.outputs["Color"], mix.inputs[6])
        nt.links.new(mix.outputs[2], target_input)
    else:
        nt.links.new(tex_node.outputs["Color"], target_input)


def _ensure_clay_material() -> bpy.types.Material:
    clay = bpy.data.materials.get("ClayOverride")
    if clay is not None and clay.use_nodes:
        return clay
    clay, _, bsdf = _new_mat("ClayOverride")
    clay.use_fake_user = True
    set_bsdf_input(bsdf, "Base Color", (0.85, 0.84, 0.82, 1.0))
    set_bsdf_input(bsdf, "Roughness", 0.78)
    set_bsdf_input(bsdf, ["Specular IOR Level", "Specular"], 0.35)
    return clay


def _ensure_gltf_output_group():
    """Create or reuse Blender's glTF Material Output node group with an Occlusion input."""
    group = bpy.data.node_groups.get("glTF Material Output") or bpy.data.node_groups.get("glTF Settings")
    if group is None:
        group = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
    if hasattr(group, "interface"):
        has_occ = any(
            getattr(item, "name", None) == "Occlusion" and getattr(item, "in_out", None) == "INPUT"
            for item in group.interface.items_tree
        )
        if not has_occ:
            group.interface.new_socket(name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    elif "Occlusion" not in group.inputs:
        group.inputs.new("NodeSocketFloat", "Occlusion")
    return group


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
    coat: float = 0.0,
    specular: float = 0.45,
) -> bpy.types.Material:
    mat, nt, bsdf = _new_mat(name, is_textured=True)
    set_bsdf_input(bsdf, "Base Color", (*fallback_color[:3], 1.0))
    set_bsdf_input(bsdf, "Roughness", roughness)
    set_bsdf_input(bsdf, "Metallic", metallic)
    set_bsdf_input(bsdf, ["Specular IOR Level", "Specular"], specular)
    if coat > 0.0:
        set_bsdf_input(bsdf, ["Coat Weight", "Clearcoat"], coat)
        set_bsdf_input(bsdf, ["Coat Roughness", "Clearcoat Roughness"], 0.16)
    if subsurface > 0.0:
        set_bsdf_input(bsdf, ["Subsurface Weight", "Subsurface"], subsurface)

    tex_files = _get_manifest().get("textures", {}).get(tex_slot, {})
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (uv_scale, uv_scale, uv_scale)
    nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])

    def _add_tex(key, cs, loc_y):
        img = _load_image(tex_files.get(key), cs)
        if img is None:
            return None
        node = nt.nodes.new("ShaderNodeTexImage")
        node.image, node.location = img, (-360, loc_y)
        nt.links.new(mp.outputs["Vector"], node.inputs["Vector"])
        return node

    tex_d = _add_tex("diff", "sRGB", 220)
    if tex_d is not None:
        _wire_tinted_image(nt, tex_d, bsdf.inputs["Base Color"], tint=tint)
    elif tint is not None:
        set_bsdf_input(bsdf, "Base Color", (*tint[:3], 1.0))

    tex_r = _add_tex("rough", "Non-Color", -40)
    if tex_r is not None:
        nt.links.new(tex_r.outputs["Color"], bsdf.inputs["Roughness"])

    tex_n = _add_tex("nor", "Non-Color", -320)
    if tex_n is not None:
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.location = (-60, -300)
        nmap.inputs["Strength"].default_value = normal_strength
        nt.links.new(tex_n.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    tex_ao = _add_tex("ao", "Non-Color", -580)
    if tex_ao is not None:
        gltf_out = nt.nodes.new("ShaderNodeGroup")
        gltf_out.node_tree = _ensure_gltf_output_group()
        gltf_out.location = (200, -480)
        if "Occlusion" in gltf_out.inputs:
            nt.links.new(tex_ao.outputs["Color"], gltf_out.inputs["Occlusion"])

    return mat


def make_solid_mat(name: str, color: tuple, roughness=0.5, metallic=0.0, coat=0.0, subsurface=0.0, alpha=1.0):
    mat, _, bsdf = _new_mat(name)
    set_bsdf_input(bsdf, "Base Color", (*color[:3], 1.0))
    set_bsdf_input(bsdf, "Roughness", roughness)
    set_bsdf_input(bsdf, "Metallic", metallic)
    set_bsdf_input(bsdf, "Alpha", alpha)
    if coat > 0.0:
        set_bsdf_input(bsdf, ["Coat Weight", "Clearcoat"], coat)
    if subsurface > 0.0:
        set_bsdf_input(bsdf, ["Subsurface Weight", "Subsurface"], subsurface)
    return mat


def make_foliage_mat(name: str, base_color: tuple, rough: float = 0.58, subsurf: float = 0.24):
    mat, _, bsdf = _new_mat(name)
    set_bsdf_input(bsdf, "Base Color", (*base_color[:3], 1.0))
    set_bsdf_input(bsdf, "Roughness", rough)
    set_bsdf_input(bsdf, ["Subsurface Weight", "Subsurface"], subsurf)
    set_bsdf_input(bsdf, ["Specular IOR Level", "Specular"], 0.28)
    return mat


def make_foliage_card_mat(
    name: str,
    tex_pair,
    tint=None,
    roughness: float = 0.74,
    normal_strength: float = 0.65,
    foliage_kind: str = "broadleaf",
):
    mat, nt, bsdf = _new_mat(name, is_foliage_card=True, foliage_kind=foliage_kind)
    set_bsdf_input(bsdf, "Roughness", roughness)
    set_bsdf_input(bsdf, "Metallic", 0.0)
    set_bsdf_input(bsdf, ["Subsurface Weight", "Subsurface"], 0.22)
    set_bsdf_input(bsdf, ["Specular IOR Level", "Specular"], 0.24)
    diff_path = tex_pair["diff"] if isinstance(tex_pair, dict) else tex_pair
    nor_path = tex_pair.get("nor") if isinstance(tex_pair, dict) else None

    img = _load_image(diff_path, "sRGB")
    if img is not None:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image, tex.location = img, (-360, 120)
        _wire_tinted_image(nt, tex, bsdf.inputs["Base Color"], tint=tint, mix_loc=(-80, 180))
        nt.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])

    if nor_path:
        nor_img = _load_image(nor_path, "Non-Color")
        if nor_img is not None:
            tex_n = nt.nodes.new("ShaderNodeTexImage")
            tex_n.image, tex_n.location = nor_img, (-360, -200)
            nmap = nt.nodes.new("ShaderNodeNormalMap")
            nmap.location = (-80, -200)
            nmap.inputs["Strength"].default_value = normal_strength
            nt.links.new(tex_n.outputs["Color"], nmap.inputs["Color"])
            nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    if hasattr(mat, "blend_method"):
        mat.blend_method = "CLIP"
    if hasattr(mat, "alpha_threshold"):
        mat.alpha_threshold = 0.42
    mat.use_backface_culling = False
    return mat


def make_glass_mat(name: str = "ArchGlass", tint=(0.86, 0.94, 0.96), roughness=0.025):
    mat, _, bsdf = _new_mat(name, is_glass=True, gltf_alpha=0.24)
    set_bsdf_input(bsdf, "Base Color", (*tint, 1.0))
    set_bsdf_input(bsdf, "Roughness", roughness)
    set_bsdf_input(bsdf, "IOR", 1.51)
    set_bsdf_input(bsdf, ["Transmission Weight", "Transmission"], 0.94)
    set_bsdf_input(bsdf, ["Specular IOR Level", "Specular"], 0.72)
    set_bsdf_input(bsdf, "Alpha", 1.0)
    return mat


def make_water_mat(name: str, deep_color=(0.03, 0.14, 0.17), wave_scale=14.0):
    mat, nt, bsdf = _new_mat(name, is_water=True)
    set_bsdf_input(bsdf, "Base Color", (*deep_color, 1.0))
    set_bsdf_input(bsdf, "Roughness", 0.035)
    set_bsdf_input(bsdf, "IOR", 1.333)
    set_bsdf_input(bsdf, ["Transmission Weight", "Transmission"], 0.62)
    set_bsdf_input(bsdf, ["Specular IOR Level", "Specular"], 0.90)

    tc = nt.nodes.new("ShaderNodeTexCoord")
    n1 = nt.nodes.new("ShaderNodeTexNoise")
    n1.inputs["Scale"].default_value, n1.inputs["Detail"].default_value, n1.inputs["Roughness"].default_value = wave_scale, 6.0, 0.45
    n2 = nt.nodes.new("ShaderNodeTexNoise")
    n2.inputs["Scale"].default_value, n2.inputs["Detail"].default_value = wave_scale * 3.2, 4.0
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type, mix.inputs[0].default_value = "FLOAT", 0.35
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value, bump.inputs["Distance"].default_value = 0.18, 0.035

    nt.links.new(tc.outputs["Object"], n1.inputs["Vector"])
    nt.links.new(tc.outputs["Object"], n2.inputs["Vector"])
    nt.links.new(n1.outputs["Fac"], mix.inputs[2])
    nt.links.new(n2.outputs["Fac"], mix.inputs[3])
    nt.links.new(mix.outputs[0], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_emissive_mat(name: str, color=(1.0, 0.78, 0.44), strength=7.5):
    mat, _, bsdf = _new_mat(name)
    set_bsdf_input(bsdf, "Base Color", (*color, 1.0))
    set_bsdf_input(bsdf, "Roughness", 0.25)
    set_bsdf_input(bsdf, ["Emission Color", "Emission"], (*color, 1.0))
    set_bsdf_input(bsdf, "Emission Strength", strength)
    return mat


_SOLID_SPECS = (
    ("tuscan_shutter", "TuscanShutterOlive", (0.28, 0.37, 0.25), {"roughness": 0.62}),
    ("nordic_cream", "NordicCreamTrim", (0.04, 0.045, 0.044), {"roughness": 0.48, "metallic": 0.32}),
    ("champagne_metal", "ChampagneMetal", (0.061, 0.072, 0.089), {"roughness": 0.30, "metallic": 0.74}),
    ("roof_metal_dark", "RoofMetalStandingSeam", (0.10, 0.11, 0.13), {"roughness": 0.32, "metallic": 0.72, "coat": 0.18}),
    ("pavilion_pillar", "PavilionPillarRed", (0.44, 0.10, 0.08), {"roughness": 0.32, "coat": 0.35}),
    ("road_line", "RoadLineWhite", (0.86, 0.85, 0.80), {"roughness": 0.65}),
    ("bronze_frame", "DarkBronzeFrame", (0.10, 0.085, 0.075), {"roughness": 0.28, "metallic": 0.86}),
    ("brass_handle", "BrassHandle", (0.76, 0.58, 0.26), {"roughness": 0.24, "metallic": 0.92}),
    ("water_foam", "WaterFoam", (0.88, 0.95, 0.97), {"roughness": 0.28, "alpha": 0.82}),
    ("ceramic_white", "CeramicWhite", (0.94, 0.94, 0.92), {"roughness": 0.14, "coat": 0.40}),
    ("stainless", "StainlessSteel", (0.72, 0.74, 0.76), {"roughness": 0.22, "metallic": 0.92}),
    ("black_matte", "BlackMatte", (0.07, 0.07, 0.08), {"roughness": 0.52, "metallic": 0.22}),
    ("car_silver", "CarSilver", (0.74, 0.76, 0.79), {"roughness": 0.14, "metallic": 0.85, "coat": 0.75}),
    ("car_slate", "CarSlate", (0.14, 0.19, 0.25), {"roughness": 0.14, "metallic": 0.80, "coat": 0.75}),
    ("car_champagne", "CarChampagne", (0.66, 0.60, 0.50), {"roughness": 0.16, "metallic": 0.76, "coat": 0.75}),
    ("book_red", "BookRed", (0.48, 0.15, 0.13), {"roughness": 0.62}),
    ("book_blue", "BookBlue", (0.15, 0.25, 0.40), {"roughness": 0.62}),
    ("book_ochre", "BookOchre", (0.64, 0.46, 0.18), {"roughness": 0.62}),
    ("copper_chain", "CopperChain", (0.56, 0.30, 0.16), {"roughness": 0.32, "metallic": 0.88}),
    ("solar_tile", "SolarShingle", (0.06, 0.08, 0.13), {"roughness": 0.14, "metallic": 0.55, "coat": 0.75}),
    ("pet_shiba", "PetShiba", (0.76, 0.50, 0.24), {"roughness": 0.88}),
    ("pet_cat", "PetGingerCat", (0.82, 0.44, 0.16), {"roughness": 0.86}),
    ("duck_drake_head", "DuckDrakeHead", (0.05, 0.28, 0.18), {"roughness": 0.32, "coat": 0.35}),
    ("duck_drake_body", "DuckDrakeBody", (0.58, 0.56, 0.52), {"roughness": 0.72}),
    ("duck_drake_breast", "DuckDrakeBreast", (0.36, 0.16, 0.10), {"roughness": 0.72}),
    ("duck_hen_body", "DuckHenBody", (0.42, 0.30, 0.20), {"roughness": 0.74}),
    ("goose_white", "GooseWhiteFeather", (0.94, 0.93, 0.89), {"roughness": 0.68}),
    ("bird_bill_yellow", "BirdBillYellow", (0.86, 0.64, 0.12), {"roughness": 0.38}),
    ("bird_bill_orange", "BirdBillOrange", (0.90, 0.40, 0.08), {"roughness": 0.36}),
    ("bird_eye", "BirdEyeDark", (0.03, 0.03, 0.03), {"roughness": 0.10, "coat": 0.50}),
)

_FOLIAGE_SPECS = (
    ("moss_velvet", "MossVelvet", (0.13, 0.29, 0.10), 0.84, 0.16),
    ("leaf_deep", "LeafDeepGreen", (0.07, 0.21, 0.06), 0.62, 0.22),
    ("bamboo_green", "BambooStalk", (0.18, 0.36, 0.10), 0.44, 0.18),
    ("lotus_pad", "LotusPad", (0.12, 0.34, 0.12), 0.38, 0.32),
    ("lotus_pink", "LotusPink", (0.90, 0.48, 0.58), 0.36, 0.45),
    ("reed_stalk", "ReedStalk", (0.26, 0.34, 0.14), 0.62, 0.20),
    ("cherry_petal", "CherryPetalPink", (0.96, 0.68, 0.78), 0.52, 0.35),
)

_FOLIAGE_CARD_SPECS = (
    ("foliage_camphor", "FoliageCamphor", "broadleaf", (0.86, 0.94, 0.84), 0.78),
    ("foliage_zelkova", "FoliageZelkova", "broadleaf", (0.98, 1.02, 0.86), 0.78),
    ("foliage_birch", "FoliageBirch", "broadleaf", (1.06, 1.08, 0.88), 0.76),
    ("foliage_pine", "FoliagePine", "pine", (0.92, 0.98, 0.92), 0.80),
    ("foliage_maple", "FoliageMaple", "maple", (1.0, 0.96, 0.94), 0.76),
    ("foliage_bamboo", "FoliageBamboo", "bamboo", (0.96, 1.02, 0.92), 0.74),
    ("foliage_cherry", "FoliageCherryBlossom", "cherry", (1.04, 0.96, 0.99), 0.72),
    ("foliage_cherry_deep", "FoliageCherryDeep", "cherry", (0.96, 0.78, 0.87), 0.72),
    ("foliage_wisteria", "FoliageWisteriaBlossom", "wisteria", (1.02, 0.94, 1.08), 0.72),
    ("foliage_wisteria_deep", "FoliageWisteriaDeep", "wisteria", (0.86, 0.74, 1.04), 0.72),
    ("foliage_wisteria_leaf", "FoliageWisteriaLeaf", "broadleaf", (0.86, 1.05, 0.78), 0.76),
)

_EMISSIVE_SPECS = (
    ("car_headlight", "CarHeadlight", (1.0, 0.96, 0.88), 2.5),
    ("car_taillight", "CarTaillight", (0.95, 0.12, 0.08), 2.5),
    ("warm_lantern", "WarmLanternGlow", (1.0, 0.76, 0.42), 7.5),
    ("warm_cove", "WarmCoveGlow", (1.0, 0.80, 0.50), 4.5),
    ("red_silk_lantern", "RedSilkLantern", (1.0, 0.36, 0.18), 6.5),
    ("tv_screen", "ScreenSoft", (0.14, 0.18, 0.22), 0.45),
    ("fireplace_flame", "FireplaceFlame", (1.0, 0.44, 0.08), 14.0),
    ("fireplace_ember", "FireplaceEmber", (0.95, 0.20, 0.03), 8.5),
    ("ev_glow", "EVChargerGlow", (0.12, 0.92, 0.72), 5.0),
)


def build_materials() -> dict:
    # Direct `make_textured_mat` calls keep texture-slot parity AST-checked by `check_architecture.py`
    mats = {
        "plaster_white": make_textured_mat("PlasterWhite", "plaster", (0.91, 0.89, 0.85), uv_scale=0.65, tint=(0.97, 0.95, 0.91), roughness=0.86, normal_strength=0.45, specular=0.32),
        "plaster_interior": make_textured_mat("PlasterInterior", "plaster", (0.93, 0.91, 0.87), uv_scale=0.65, tint=(0.98, 0.96, 0.93), roughness=0.84, normal_strength=0.35, specular=0.32),
        "plinth_granite": make_textured_mat("PlinthGranite", "granite", (0.30, 0.31, 0.32), uv_scale=0.8, tint=(0.65, 0.66, 0.68), roughness=0.72, normal_strength=0.75, specular=0.42),
        "roof_slate": make_textured_mat("RoofSlateTile", "roof_tile", (0.14, 0.15, 0.18), uv_scale=1.15, tint=(0.55, 0.56, 0.62), roughness=0.68, normal_strength=0.95, specular=0.46),
        "roof_ridge": make_textured_mat("RoofRidgeDark", "granite", (0.11, 0.12, 0.15), uv_scale=1.0, tint=(0.30, 0.31, 0.36), roughness=0.66, normal_strength=0.60, specular=0.44),
        "raked_gravel": make_textured_mat("ZenRakedGravel", "granite", (0.83, 0.81, 0.77), uv_scale=2.4, tint=(0.95, 0.93, 0.89), roughness=0.92, normal_strength=0.62, specular=0.28),
        "pavilion_red": make_textured_mat("PavilionRedTile", "red_tile", (0.62, 0.16, 0.11), uv_scale=1.4, tint=(0.95, 0.42, 0.32), roughness=0.58, normal_strength=0.95, coat=0.14, specular=0.48),
        "wood_walnut": make_textured_mat("WoodWalnut", "wood_dark", (0.22, 0.13, 0.08), uv_scale=1.0, tint=(0.78, 0.68, 0.58), roughness=0.46, normal_strength=0.55, coat=0.18, specular=0.46),
        "wood_teak": make_textured_mat("WoodTeakDeck", "wood_teak", (0.44, 0.28, 0.16), uv_scale=0.9, tint=(0.92, 0.78, 0.62), roughness=0.68, normal_strength=0.75, specular=0.40),
        "wood_cedar": make_textured_mat("WoodCedar", "wood_teak", (0.50, 0.32, 0.18), uv_scale=1.1, tint=(1.0, 0.82, 0.64), roughness=0.64, normal_strength=0.65, specular=0.40),
        "wood_oak_floor": make_textured_mat("WoodOakFloor", "wood_oak", (0.55, 0.40, 0.25), uv_scale=0.85, tint=(0.95, 0.88, 0.78), roughness=0.48, normal_strength=0.45, coat=0.14, specular=0.45),
        "bark": make_textured_mat("TreeBark", "bark", (0.20, 0.14, 0.10), uv_scale=1.1, tint=(0.75, 0.68, 0.60), roughness=0.90, normal_strength=1.15, specular=0.25),
        "bark_birch": make_textured_mat("TreeBarkPale", "bark", (0.44, 0.39, 0.34), uv_scale=1.2, tint=(0.95, 0.90, 0.84), roughness=0.88, normal_strength=0.95, specular=0.28),
        "bark_cherry": make_textured_mat("TreeBarkCherry", "bark", (0.24, 0.13, 0.12), uv_scale=1.2, tint=(0.58, 0.36, 0.34), roughness=0.72, normal_strength=0.95, specular=0.32),
        "wisteria_vine": make_textured_mat("WisteriaVineBark", "bark", (0.26, 0.21, 0.16), uv_scale=1.6, tint=(0.68, 0.60, 0.50), roughness=0.88, normal_strength=1.0, specular=0.26),
        "grass_lawn": make_textured_mat("GrassLawn", "grass", (0.16, 0.34, 0.11), uv_scale=0.42, tint=(0.78, 0.92, 0.68), roughness=0.88, normal_strength=0.80, specular=0.26),
        "grass_wild": make_textured_mat("GrassWild", "grass", (0.12, 0.26, 0.09), uv_scale=0.22, tint=(0.64, 0.78, 0.56), roughness=0.90, normal_strength=0.90, specular=0.24),
        "mud_bed": make_textured_mat("LakeBed", "rock", (0.13, 0.11, 0.09), uv_scale=0.35, tint=(0.35, 0.32, 0.26), roughness=0.88, normal_strength=0.90, specular=0.30),
        "bluestone": make_textured_mat("BluestonePaver", "stone_path", (0.34, 0.36, 0.38), uv_scale=0.85, tint=(0.74, 0.77, 0.80), roughness=0.74, normal_strength=0.85, specular=0.42),
        "boulder_rock": make_textured_mat("BoulderRock", "rock", (0.28, 0.28, 0.26), uv_scale=0.75, tint=(0.72, 0.74, 0.70), roughness=0.82, normal_strength=1.10, specular=0.34),
        "asphalt_road": make_textured_mat("AsphaltRoad", "asphalt", (0.16, 0.16, 0.17), uv_scale=0.55, tint=(0.65, 0.65, 0.67), roughness=0.84, normal_strength=0.75, specular=0.34),
        "travertine": make_textured_mat("TravertineStone", "granite", (0.78, 0.74, 0.66), uv_scale=0.9, tint=(0.98, 0.94, 0.86), roughness=0.52, normal_strength=0.40, coat=0.10, specular=0.46),
        "marble_white": make_textured_mat("MarbleWhite", "marble", (0.90, 0.90, 0.88), uv_scale=0.7, tint=(0.98, 0.98, 0.97), roughness=0.20, normal_strength=0.22, coat=0.24, specular=0.52),
        "tile_bath": make_textured_mat("TileBathGrey", "granite", (0.64, 0.65, 0.64), uv_scale=1.1, tint=(0.86, 0.86, 0.85), roughness=0.34, normal_strength=0.35, coat=0.12, specular=0.48),
        "fabric_linen": make_textured_mat("FabricLinen", "fabric", (0.84, 0.81, 0.75), uv_scale=3.0, tint=(0.86, 0.83, 0.77), roughness=0.90, normal_strength=0.45, specular=0.22),
        "fabric_charcoal": make_textured_mat("FabricCharcoal", "fabric", (0.20, 0.21, 0.23), uv_scale=3.0, tint=(0.24, 0.25, 0.27), roughness=0.88, normal_strength=0.45, specular=0.22),
        "fabric_sage": make_textured_mat("FabricSage", "fabric", (0.34, 0.42, 0.36), uv_scale=3.0, tint=(0.38, 0.46, 0.40), roughness=0.88, normal_strength=0.45, specular=0.22),
        "fabric_terracotta": make_textured_mat("FabricTerracotta", "fabric", (0.62, 0.28, 0.18), uv_scale=3.0, tint=(0.66, 0.32, 0.22), roughness=0.88, normal_strength=0.45, specular=0.22),
        "art_ink": make_textured_mat("ArtInkCanvas", "marble", (0.84, 0.81, 0.76), uv_scale=0.5, tint=(0.80, 0.78, 0.72), roughness=0.78, normal_strength=0.15, specular=0.28),
        "glass": make_glass_mat("ArchGlass", tint=(0.86, 0.94, 0.96)),
        "glass_railing": make_glass_mat("GlassRailing", tint=(0.82, 0.92, 0.95)),
        "water_natural": make_water_mat("WaterNatural", deep_color=(0.03, 0.15, 0.19), wave_scale=12.0),
        "water_artificial": make_water_mat("WaterArtificial", deep_color=(0.05, 0.24, 0.27), wave_scale=18.0),
        "clay_override": _ensure_clay_material(),
    }

    for key, name, color, kw in _SOLID_SPECS:
        mats[key] = make_solid_mat(name, color, **kw)
    for key, name, color, rough, subsurf in _FOLIAGE_SPECS:
        mats[key] = make_foliage_mat(name, color, rough=rough, subsurf=subsurf)
    foliage_pngs = ensure_foliage_textures()
    for key, name, png_key, tint, rough in _FOLIAGE_CARD_SPECS:
        mats[key] = make_foliage_card_mat(
            name, foliage_pngs[png_key], tint=tint, roughness=rough, foliage_kind=png_key
        )
    for key, name, color, strength in _EMISSIVE_SPECS:
        mats[key] = make_emissive_mat(name, color=color, strength=strength)
    return mats


def apply_clay_override(enable: bool = True) -> dict:
    """Swap non-glass, non-water mesh materials to architectural clay (keyed per unique mesh)."""
    clay_mat = _ensure_clay_material()
    saved = {}
    if not enable:
        return saved
    for obj in bpy.data.objects:
        if obj.type != "MESH" or obj.data is None or obj.data.name in saved:
            continue
        mesh = obj.data
        saved[mesh.name] = list(mesh.materials)
        for idx, mat in enumerate(mesh.materials):
            if mat is None or not (mat.get("is_glass", False) or mat.get("is_water", False)):
                mesh.materials[idx] = clay_mat
    return saved


def restore_materials(saved: dict):
    """Overwrite material slots in place so polygon material_index values are preserved."""
    for mesh_name, mats in saved.items():
        mesh = bpy.data.meshes.get(mesh_name)
        if mesh is None:
            continue
        for idx, m in enumerate(mats):
            if idx < len(mesh.materials):
                mesh.materials[idx] = m
            else:
                mesh.materials.append(m)


def prepare_materials_for_gltf():
    """Simplify glass/water shaders for glTF 2.0 export while preserving Poly Haven PBR textures."""
    for mat in bpy.data.materials:
        if not mat.use_nodes:
            continue
        is_glass, is_water = mat.get("is_glass", False), mat.get("is_water", False)
        if not (is_glass or is_water):
            continue
        _, _, bsdf = _new_mat(mat.name, is_glass=is_glass, is_water=is_water)
        if is_glass:
            color, rough, metal, alpha = (0.84, 0.93, 0.96, 1.0), 0.05, 0.08, 0.24
        else:
            color = (0.05, 0.24, 0.27, 1.0) if "Artificial" in mat.name else (0.03, 0.16, 0.20, 1.0)
            rough, metal, alpha = 0.06, 0.12, 0.85
        set_bsdf_input(bsdf, "Base Color", color)
        set_bsdf_input(bsdf, "Roughness", rough)
        set_bsdf_input(bsdf, "Metallic", metal)
        set_bsdf_input(bsdf, "Alpha", alpha)
        if hasattr(mat, "blend_method"):
            mat.blend_method = "BLEND"
