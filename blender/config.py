"""
Blender Runtime Configuration & Scene Helpers.

Re-exports canonical architectural constants from `scene_spec` so existing
Blender modules share one source of truth while keeping `bpy` runtime helpers isolated here.
"""
import math
import bpy
from mathutils import Vector

from scene_spec import (  # noqa: F401
    ART_LAKE_Z, CHIMNEY_TOP_Z, COLLECTION_NAMES, COLLECTIONS, EXT_WALL_T, FLOOR1_Z,
    FLOOR2_Z, GROUND_Z, INT_WALL_T, MAIN_RIDGE_Z, NAT_LAKE_Z, PAVILION_POS, PLINTH_H,
    SECOND_FLOOR_MIN_Z, SLAB2_T, SLAB2_Z, TOP2_Z, TREEHOUSE_DECK_Z, TREEHOUSE_POS,
    WALL1_H, WALL2_H, hide_second_floor_objects_for_cutaway,
)

ROOF_VARIANT_KEYS = ("roofAman", "roofModern", "roofHybrid", "roofJiangnan")
STYLE_VARIANT_KEYS = ("styleJiangnan", "styleNordic", "styleTuscan", "styleConcrete")


def get_or_create_collection(name: str, parent=None) -> bpy.types.Collection:
    if name in bpy.data.collections:
        return bpy.data.collections[name]
    col = bpy.data.collections.new(name)
    (parent if parent is not None else bpy.context.scene.collection).children.link(col)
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


def set_collection_render_visible(name: str, visible: bool):
    """Toggle viewport and render visibility of a named Blender collection."""
    col = bpy.data.collections.get(name)
    if col:
        col.hide_render = not visible
        col.hide_viewport = not visible


def apply_render_collection_visibility(
    active_roof: str = "roofJiangnan",
    active_style: str = "styleJiangnan",
    roof_vis: bool = True,
    second_vis: bool = None,
    colliders_vis: bool = None,
):
    """Apply canonical roof, style, 2F, and collider collection visibility for rendering."""
    for key in ROOF_VARIANT_KEYS:
        set_collection_render_visible(COLLECTIONS[key], roof_vis and key == active_roof)
    for key in STYLE_VARIANT_KEYS:
        set_collection_render_visible(COLLECTIONS[key], key == active_style)
    if second_vis is not None:
        set_collection_render_visible(COLLECTIONS["secondFloor"], second_vis)
    if colliders_vis is not None:
        set_collection_render_visible(COLLECTIONS["collidersWalkable"], colliders_vis)


def get_object_world_min_z(obj: bpy.types.Object):
    """Compute world-space minimum Z of a mesh object's bounding box, or None for non-meshes."""
    if getattr(obj, "type", None) != "MESH" or not getattr(obj, "bound_box", None):
        return None
    return min((obj.matrix_world @ Vector(corner)).z for corner in obj.bound_box)


def apply_second_floor_cutaway_overrides(second_visible: bool) -> dict:
    """Hide 2F-elevated objects in mixed-floor collections when rendering 1F cutaway."""
    if second_visible:
        return {}
    bpy.context.view_layer.update()
    return hide_second_floor_objects_for_cutaway(
        bpy.data.collections, get_object_world_min_z, second_visible=False, threshold_z=SECOND_FLOOR_MIN_Z
    )


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    init_collections()


def set_bsdf_input(bsdf: bpy.types.Node, names, value):
    for name in ([names] if isinstance(names, str) else names):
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
        ids = {item.identifier for item in prop.enum_items}
        for candidate in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
            if candidate in ids:
                return candidate
    return "BLENDER_EEVEE"


def configure_cycles_metal(samples: int = 40, use_denoising: bool = True, adaptive_threshold: float = 0.035):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    c = scene.cycles
    c.samples = samples
    c.use_adaptive_sampling = True
    c.adaptive_threshold = adaptive_threshold
    c.use_denoising = use_denoising
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces = 6, 3, 3
    c.transmission_bounces, c.transparent_max_bounces = 5, 6
    if hasattr(scene.render, "use_persistent_data"):
        scene.render.use_persistent_data = True
    elif hasattr(c, "use_persistent_data"):
        c.use_persistent_data = True
    c.device = "CPU"  # Multi-core CPU + OIDN avoids Blender 5.3 Metal SSS kernel stalls
    if use_denoising:
        for denoiser in ("OPENIMAGEDENOISE", "OPTIX"):
            try:
                c.denoiser = denoiser
                break
            except Exception:
                pass


def configure_eevee(samples: int = 16):
    scene = bpy.context.scene
    scene.render.engine = get_eevee_engine()
    eevee = getattr(scene, "eevee", None)
    if eevee:
        for attr, val in (("taa_render_samples", samples), ("use_raytracing", True), ("use_gtao", True), ("use_shadows", True)):
            if hasattr(eevee, attr):
                setattr(eevee, attr, val)


def set_color_management(exposure: float = 0.0, look: str = "Medium High Contrast"):
    vs = bpy.context.scene.view_settings
    for vt in ("AgX", "Filmic"):
        try:
            vs.view_transform = vt
            break
        except Exception:
            pass
    for candidate in (f"AgX - {look}", look, "None"):
        try:
            vs.look = candidate
            break
        except Exception:
            pass
    vs.exposure = exposure


def set_smooth(obj: bpy.types.Object, auto_angle_deg: float = 35.0):
    if obj.type != "MESH":
        return
    for p in obj.data.polygons:
        p.use_smooth = True
    if hasattr(obj.data, "use_auto_smooth"):
        obj.data.use_auto_smooth = True
        obj.data.auto_smooth_angle = math.radians(auto_angle_deg)
