"""
Photorealistic Showcase Video Renderer (EEVEE Next + Smooth Blended Glass + Real Poly Haven PBR & HDRIs).
Renders 6 choreographed shots including:
- Shot 1: Clay/AO -> Full PBR Diagonal Wipe (Hero 3/4 orbit)
- Shot 2: Morning Mist Flying-Eave Red Pavilion & Waterfall
- Shot 3: 3-Stage Overhead Cutaway (Roof ON -> 2F Master Suite -> 1F 4-Bed/4-Bath Floor Plan!)
- Shot 4: Living Room Interior Push-Through to Courtyard & Far Wooded Lake
- Shot 5: Golden Sunset NE Ancient Treehouse & 2F Viewing Terrace
- Shot 6: Golden Sunset Grand Pull-Back from Wooden Bridge
"""
import argparse
import os
import shutil
import sys
import time
import bpy

_SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if _SCRIPT_DIR not in sys.path:
    sys.path.insert(0, _SCRIPT_DIR)

from scene_spec import BLEND_FILE, COLLECTIONS, VIDEO_FPS, VIDEO_SHOTS, VIDEO_FRAMES_DIR, restore_object_render_visibility  # noqa: E402
from config import apply_second_floor_cutaway_overrides, configure_eevee, set_bsdf_input, set_collection_render_visible  # noqa: E402
from materials import apply_clay_override, restore_materials  # noqa: E402
from lighting_cameras import apply_lighting_preset  # noqa: E402


def prepare_eevee_glass():
    """Smooth BLENDED architectural tinted glass (zero stipple noise) + crisp opaque mirror-reflective water."""
    for mat in bpy.data.materials:
        if not mat.use_nodes:
            continue
        is_glass = mat.get("is_glass", False) or "Glass" in mat.name
        is_water = mat.get("is_water", False) or "Water" in mat.name
        if not (is_glass or is_water):
            continue
        if is_glass:
            if hasattr(mat, "surface_render_method"):
                mat.surface_render_method = "BLENDED"
            if hasattr(mat, "blend_method"):
                mat.blend_method = "BLEND"
            for node in mat.node_tree.nodes:
                if node.type == "BSDF_PRINCIPLED":
                    set_bsdf_input(node, "Base Color", (0.14, 0.22, 0.26, 1.0))
                    set_bsdf_input(node, ["Transmission Weight", "Transmission"], 0.0)
                    set_bsdf_input(node, "Alpha", 0.20)
                    set_bsdf_input(node, "Roughness", 0.02)
                    set_bsdf_input(node, ["Specular IOR Level", "Specular"], 0.95)
        elif is_water:
            if hasattr(mat, "surface_render_method"):
                mat.surface_render_method = "DITHERED"
            if hasattr(mat, "blend_method"):
                mat.blend_method = "OPAQUE"
            for node in mat.node_tree.nodes:
                if node.type == "BSDF_PRINCIPLED":
                    set_bsdf_input(node, ["Transmission Weight", "Transmission"], 0.0)
                    set_bsdf_input(node, "Alpha", 1.0)
                    set_bsdf_input(node, "Roughness", 0.04)
                    set_bsdf_input(node, "Metallic", 0.14)
                    set_bsdf_input(node, ["Specular IOR Level", "Specular"], 1.0)


def setup_fast_eevee(samples: int = 6):
    configure_eevee(samples=samples)
    scene = bpy.context.scene
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.resolution_percentage = 100
    scene.render.fps = VIDEO_FPS
    scene.render.image_settings.file_format = "PNG"
    if hasattr(scene.render, "use_persistent_data"):
        scene.render.use_persistent_data = True
    if hasattr(scene, "eevee"):
        ee = scene.eevee
        for attr, val in (
            ("use_raytracing", True),
            ("ray_tracing_method", "SCREEN"),
            ("use_shadow_jitter_viewport", False),
            ("shadow_ray_count", 1),
            ("shadow_step_count", 3),
        ):
            if hasattr(ee, attr):
                try:
                    setattr(ee, attr, val)
                except Exception:
                    pass

    no_shadow = {"Light_Foyer", "Light_Elder", "Light_Guest1F", "Light_Closet2F", "Light_EastSuite2F", "Light_Kitchen", "Light_Study", "Light_Veranda", "Light_Pier", "Light_Tea2F"}
    for obj in bpy.data.objects:
        if obj.type == "LIGHT" and obj.name in no_shadow:
            obj.data.use_shadow = False


def render_sampled_shot(
    cam_name: str,
    out_dir: str,
    preset: str,
    keyframe_end: float,
    total_steps: int,
    step_start: int,
    step_end: int,
    roof_visible: bool = True,
    second_visible: bool = True,
    clay: bool = False,
):
    if os.path.isdir(out_dir):
        shutil.rmtree(out_dir)
    os.makedirs(out_dir, exist_ok=True)

    scene = bpy.context.scene
    cam = bpy.data.objects.get(cam_name)
    if cam is None:
        raise RuntimeError(f"Missing camera: {cam_name}")
    scene.camera = cam

    set_collection_render_visible(COLLECTIONS["roofAman"], False)
    set_collection_render_visible(COLLECTIONS["roofModern"], False)
    set_collection_render_visible(COLLECTIONS["roofHybrid"], False)
    set_collection_render_visible(COLLECTIONS["roofJiangnan"], roof_visible)
    set_collection_render_visible(COLLECTIONS["styleJiangnan"], True)
    set_collection_render_visible(COLLECTIONS["styleNordic"], False)
    set_collection_render_visible(COLLECTIONS["styleTuscan"], False)
    set_collection_render_visible(COLLECTIONS["styleConcrete"], False)
    set_collection_render_visible(COLLECTIONS["secondFloor"], second_visible)
    set_collection_render_visible(COLLECTIONS["collidersWalkable"], False)
    apply_lighting_preset(preset)

    saved_2f_hidden = apply_second_floor_cutaway_overrides(second_visible)
    saved = {}
    try:
        if clay:
            saved = apply_clay_override(True)
        prepare_eevee_glass()

        t0 = time.time()
        out_idx = 1
        denom = max(1, total_steps - 1)
        for step in range(step_start, step_end + 1):
            frac = step / denom
            sf = 1.0 + frac * (keyframe_end - 1.0)
            f_int = int(sf)
            scene.frame_set(f_int, subframe=sf - f_int)
            scene.render.filepath = os.path.join(out_dir, f"frame_{out_idx:04d}.png")
            bpy.ops.render.render(write_still=True)
            out_idx += 1

        dt = time.time() - t0
        count = step_end - step_start + 1
        print(f"Shot {os.path.basename(out_dir)}: {count} frames in {dt:.1f}s ({dt/count:.2f}s/frame)", flush=True)
    finally:
        if clay and saved:
            restore_materials(saved)
        restore_object_render_visibility(saved_2f_hidden)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--shot", type=str, default="all")
    args = parser.parse_args(argv)

    bpy.ops.wm.open_mainfile(filepath=BLEND_FILE)

    setup_fast_eevee(samples=6)
    frames_root = VIDEO_FRAMES_DIR

    for shot in VIDEO_SHOTS:
        sname = shot["name"]
        if args.shot != "all" and args.shot != sname:
            continue
        render_sampled_shot(
            shot["camera"],
            os.path.join(frames_root, sname),
            shot["preset"],
            shot["keyframe_end"],
            shot["total_steps"],
            shot["step_start"],
            shot["step_end"],
            shot["roof_visible"],
            shot["second_visible"],
            shot["clay"],
        )


if __name__ == "__main__":
    main()
