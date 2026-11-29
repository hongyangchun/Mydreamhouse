"""
v2 Configuration: Scheme A (4-Bed / 4-Bath Luxury Neo-Chinese + Modern Glass Courtyard House)
Metric right-handed system: 1 unit = 1 meter (+Y North, -Y South, -X West, +X East, +Z Up).
"""
import math
import bpy

# ---------------------------------------------------------------------------
# Vertical Elevations (meters)
# ---------------------------------------------------------------------------
GROUND_Z = 0.0
PLINTH_H = 0.36
FLOOR1_Z = 0.36
WALL1_H = 3.40
SLAB2_Z = FLOOR1_Z + WALL1_H  # 3.76
SLAB2_T = 0.29
FLOOR2_Z = SLAB2_Z + SLAB2_T  # 4.05
WALL2_H = 3.20
TOP2_Z = FLOOR2_Z + WALL2_H   # 7.25

EXT_WALL_T = 0.26
INT_WALL_T = 0.14

# Water surfaces
NAT_LAKE_Z = -1.15
ART_LAKE_Z = -0.35

# Landmarks
TREEHOUSE_POS = (11.2, 21.8, 0.0)
TREEHOUSE_DECK_Z = 3.85
PAVILION_POS = (-22.0, -6.8, 0.05)

COLLECTION_NAMES = [
    "Terrain",
    "Water",
    "Roads_Parking",
    "Ground_Floor",
    "Doors_Interactive",
    "Colliders_Walkable",
    "Interior_Furniture",
    "Second_Floor",
    "Roof_Main",
    "Courtyard_Bridge",
    "Pavilion",
    "Treehouse",
    "Forest",
    "Lighting_Cameras",
]


def get_or_create_collection(name: str, parent=None) -> bpy.types.Collection:
    if name in bpy.data.collections:
        col = bpy.data.collections[name]
    else:
        col = bpy.data.collections.new(name)
        target_parent = parent if parent is not None else bpy.context.scene.collection
        target_parent.children.link(col)
    return col


def init_collections() -> dict:
    return {name: get_or_create_collection(name) for name in COLLECTION_NAMES}


def link_obj(obj: bpy.types.Object, collection_name: str) -> bpy.types.Object:
    col = get_or_create_collection(collection_name)
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)
    obj["collection"] = collection_name
    return obj


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    init_collections()


# ---------------------------------------------------------------------------
# Blender 4.x / 5.x Safe Compatibility Helpers
# ---------------------------------------------------------------------------
def set_bsdf_input(bsdf: bpy.types.Node, names, value):
    if isinstance(names, str):
        names = [names]
    for name in names:
        if name in bsdf.inputs:
            try:
                bsdf.inputs[name].default_value = value
                return True
            except Exception:
                pass
    return False


def get_eevee_engine() -> str:
    prop = bpy.types.RenderSettings.bl_rna.properties.get("engine")
    if prop:
        ids = [item.identifier for item in prop.enum_items]
        for candidate in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
            if candidate in ids:
                return candidate
    return "BLENDER_EEVEE"


def configure_cycles_metal(samples: int = 40, use_denoising: bool = True, adaptive_threshold: float = 0.035):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = adaptive_threshold
    scene.cycles.use_denoising = use_denoising
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 3
    scene.cycles.transmission_bounces = 5
    scene.cycles.transparent_max_bounces = 6
    if hasattr(scene.render, "use_persistent_data"):
        scene.render.use_persistent_data = True
    elif hasattr(scene.cycles, "use_persistent_data"):
        scene.cycles.use_persistent_data = True

    # Apple M4 multi-core CPU + OIDN avoids Blender 5.3 Metal SSS kernel compilation stalls
    scene.cycles.device = "CPU"

    if use_denoising:
        for denoiser in ("OPENIMAGEDENOISE", "OPTIX"):
            try:
                scene.cycles.denoiser = denoiser
                break
            except Exception:
                pass


def configure_eevee(samples: int = 16):
    scene = bpy.context.scene
    scene.render.engine = get_eevee_engine()
    if hasattr(scene, "eevee"):
        eevee = scene.eevee
        if hasattr(eevee, "taa_render_samples"):
            eevee.taa_render_samples = samples
        if hasattr(eevee, "use_raytracing"):
            eevee.use_raytracing = True
        if hasattr(eevee, "use_gtao"):
            eevee.use_gtao = True
        if hasattr(eevee, "use_shadows"):
            eevee.use_shadows = True


def set_color_management(exposure: float = 0.0, look: str = "Medium High Contrast"):
    scene = bpy.context.scene
    try:
        scene.view_settings.view_transform = "AgX"
    except Exception:
        try:
            scene.view_settings.view_transform = "Filmic"
        except Exception:
            pass
    for candidate in (f"AgX - {look}", look, "None"):
        try:
            scene.view_settings.look = candidate
            break
        except Exception:
            pass
    scene.view_settings.exposure = exposure


def set_smooth(obj: bpy.types.Object, auto_angle_deg: float = 35.0):
    if obj.type != "MESH":
        return
    for p in obj.data.polygons:
        p.use_smooth = True
    if hasattr(obj.data, "use_auto_smooth"):
        obj.data.use_auto_smooth = True
        obj.data.auto_smooth_angle = math.radians(auto_angle_deg)
