"""
v2 Master Scene Builder:
Builds Scheme A (4-Bed/4-Bath + Foyer + Corridor + 2F Master Suite), textured PBR materials,
botanical branching trees, detailed flying-eave pavilion & ancient treehouse, interactive doors,
and walkable stair colliders; saves dream_house.blend and exports textured dream_house.glb!
"""
import os
import sys
import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_DIR = os.path.dirname(SCRIPT_DIR)
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from config import clear_scene, COLLECTION_NAMES, configure_cycles_metal
from materials import build_materials, prepare_materials_for_gltf
from terrain_water import build_terrain_and_water
from architecture import build_architecture
from interiors import build_interiors
from courtyard_bridge import build_courtyard_and_bridge
from treehouse_forest import build_treehouse_and_forest
from lighting_cameras import apply_lighting_preset, build_cameras


def main():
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

    # Hide invisible ramp colliders from Blender Cycles/EEVEE renders (Three.js reads them via userData.collider_only!)
    col_colliders = bpy.data.collections.get("Colliders_Walkable")
    if col_colliders:
        col_colliders.hide_render = True

    print("\n=== v2 Photorealistic Scene Summary ===")
    total_objs = 0
    for cname in COLLECTION_NAMES:
        col = bpy.data.collections.get(cname)
        cnt = len(col.objects) if col else 0
        total_objs += cnt
        print(f"  Collection {cname:20s}: {cnt} objects")
    print(f"  Total Objects: {total_objs}")

    # Save master .blend
    blend_path = os.path.join(PROJECT_DIR, "assets", "dream_house.blend")
    os.makedirs(os.path.dirname(blend_path), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    print(f"Saved Blender scene: {blend_path}")

    # Export textured .glb (keeping real Poly Haven PBR image textures + JPEG compression for compact fast WebGL!)
    prepare_materials_for_gltf()
    to_remove = [o for o in bpy.data.objects if o.name.startswith("Src_") and o.location.z < -20.0]
    for o in to_remove:
        bpy.data.objects.remove(o, do_unlink=True)

    # Make sure Colliders_Walkable are exported into GLB so Three.js builds smooth stair ramps in Octree
    if col_colliders:
        col_colliders.hide_render = False
        col_colliders.hide_viewport = False

    # Downscale embedded WebGL PBR textures in-memory to 512x512 right before GLB export
    # (assets/dream_house.blend was already saved above with full-res textures untouched!).
    # Keeps dream_house.glb well under Cloudflare Pages' 25 MiB single-file limit & 3x faster to load!
    for img in bpy.data.images:
        if img.size[0] > 512 or img.size[1] > 512:
            try:
                img.scale(min(512, img.size[0]), min(512, img.size[1]))
            except Exception:
                pass

    glb_path = os.path.join(PROJECT_DIR, "web", "public", "models", "dream_house.glb")
    os.makedirs(os.path.dirname(glb_path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=glb_path,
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
    size_mb = os.path.getsize(glb_path) / (1024.0 * 1024.0)
    print(f"Exported Textured GLB: {glb_path} ({size_mb:.2f} MB)")


if __name__ == "__main__":
    main()
