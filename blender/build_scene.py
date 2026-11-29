"""
Master Scene Builder:
Builds Scheme A (4-Bed/4-Bath + Foyer + Corridor + 2F Master Suite), textured PBR materials,
botanical branching trees, detailed flying-eave pavilion & ancient treehouse, interactive doors,
and walkable stair colliders; saves dream_house.blend and exports textured dream_house.glb!
"""
import os
import sys
import bpy

_SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if _SCRIPT_DIR not in sys.path:
    sys.path.insert(0, _SCRIPT_DIR)

from scene_spec import BLEND_FILE, COLLECTION_NAMES, COLLECTIONS, GLB_FILE  # noqa: E402
from config import clear_scene, configure_cycles_metal, set_collection_render_visible  # noqa: E402
from materials import build_materials, prepare_materials_for_gltf  # noqa: E402
from terrain_water import build_terrain_and_water  # noqa: E402
from architecture import build_architecture  # noqa: E402
from interiors import build_interiors  # noqa: E402
from courtyard_bridge import build_courtyard_and_bridge  # noqa: E402
from treehouse_forest import build_treehouse_and_forest  # noqa: E402
from lighting_cameras import apply_lighting_preset, build_cameras  # noqa: E402


def build_in_memory():
    """Construct the full Blender scene in memory without writing files to disk."""
    clear_scene()
    mats = build_materials()

    build_terrain_and_water(mats)
    build_architecture(mats)
    build_interiors(mats)
    build_courtyard_and_bridge(mats)
    build_treehouse_and_forest(mats)
    build_cameras()

    apply_lighting_preset("afternoon")
    configure_cycles_metal(samples=64, use_denoising=True, adaptive_threshold=0.025)

    # Hide invisible ramp colliders & inactive roof variants during Blender renders
    col_colliders = bpy.data.collections.get(COLLECTIONS["collidersWalkable"])
    if col_colliders:
        col_colliders.hide_render = True
    set_collection_render_visible(COLLECTIONS["roofAman"], True)
    set_collection_render_visible(COLLECTIONS["roofModern"], False)
    set_collection_render_visible(COLLECTIONS["roofHybrid"], False)
    return mats, col_colliders


def main():
    _, col_colliders = build_in_memory()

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

    # Export textured .glb (keeping real Poly Haven PBR image textures + JPEG compression for compact fast WebGL!)
    prepare_materials_for_gltf()
    to_remove = [o for o in bpy.data.objects if o.name.startswith("Src_") and o.location.z < -20.0]
    for o in to_remove:
        bpy.data.objects.remove(o, do_unlink=True)

    # Make sure Colliders_Walkable and ALL 3 Roof variants are exported into GLB
    if col_colliders:
        col_colliders.hide_render = False
        col_colliders.hide_viewport = False
    for rkey in ("roofAman", "roofModern", "roofHybrid"):
        set_collection_render_visible(COLLECTIONS[rkey], True)

    # Downscale embedded WebGL PBR textures in-memory to 512x512 right before GLB export
    # (assets/dream_house.blend was already saved above with full-res textures untouched!).
    # Keeps dream_house.glb well under Cloudflare Pages' 25 MiB single-file limit & 3x faster to load!
    for img in bpy.data.images:
        if img.size[0] > 512 or img.size[1] > 512:
            try:
                img.scale(min(512, img.size[0]), min(512, img.size[1]))
            except Exception:
                pass

    os.makedirs(os.path.dirname(GLB_FILE), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=GLB_FILE,
        export_format="GLB",
        use_selection=False,
        export_apply=True,
        export_yup=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
        export_jpeg_quality=72,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_cameras=False,
        export_lights=False,
        export_extras=True,
    )
    size_mb = os.path.getsize(GLB_FILE) / (1024.0 * 1024.0)
    print(f"Exported Textured GLB: {GLB_FILE} ({size_mb:.2f} MB)")


if __name__ == "__main__":
    main()
