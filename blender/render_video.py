"""
v2 Photorealistic Showcase Video Renderer (EEVEE Next + Smooth Blended Glass + Real Poly Haven PBR & HDRIs).
Renders 6 choreographed shots including:
- Shot 1: Clay/AO -> Full PBR Diagonal Wipe (Hero 3/4 orbit)
- Shot 2: Morning Mist Flying-Eave Red Pavilion & Waterfall
- Shot 3: 3-Stage Overhead Cutaway (Roof ON -> 2F Master Suite -> 1F 4-Bed/4-Bath Floor Plan!)
- Shot 4: Living Room Interior Push-Through to Courtyard & Far Wooded Lake
- Shot 5: Golden Sunset NE Ancient Treehouse & 2F Viewing Terrace
- Shot 6: Golden Sunset Grand Pull-Back from Wooden Bridge
"""
import os
import sys
import time
import shutil
import argparse
import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_DIR = os.path.dirname(SCRIPT_DIR)
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from config import configure_eevee, set_bsdf_input
from materials import apply_clay_override, restore_materials
from lighting_cameras import apply_lighting_preset


def set_collection_render_visible(name: str, visible: bool):
    col = bpy.data.collections.get(name)
    if col:
        col.hide_render = not visible
        col.hide_viewport = not visible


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
    scene.render.fps = 24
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

    no_shadow = {"Light_Foyer", "Light_Elder", "Light_Bed2", "Light_Bed3", "Light_Kitchen", "Light_Study", "Light_Veranda", "Light_Pier", "Light_Tea2F"}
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

    set_collection_render_visible("Roof_Main", roof_visible)
    set_collection_render_visible("Second_Floor", second_visible)
    set_collection_render_visible("Colliders_Walkable", False)
    apply_lighting_preset(preset)

    saved = {}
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

    if clay:
        restore_materials(saved)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--shot", type=str, default="all")
    args = parser.parse_args(argv)

    blend_path = os.path.join(PROJECT_DIR, "assets", "dream_house.blend")
    bpy.ops.wm.open_mainfile(filepath=blend_path)

    setup_fast_eevee(samples=6)
    frames_root = os.path.join(PROJECT_DIR, "renders", "video_frames")

    # 466-frame (~17s @ 24fps) v2 photorealistic architectural showcase reel:
    # (name, cam, preset, kend, total_steps, s0, s1, roof_vis, second_vis, clay)
    shots = [
        ("shot1_clay",        "Cam_Vid_01_Hero",         "afternoon", 120.0, 72,  0, 53, True,  True,  True),
        ("shot1_color",       "Cam_Vid_01_Hero",         "afternoon", 120.0, 72,  0, 71, True,  True,  False),
        ("shot2_pavilion",    "Cam_Vid_02_Pavilion",     "morning",   108.0, 56,  0, 55, True,  True,  False),
        # 3-Stage Cutaway over 88 total camera steps (12-frame = 0.5s dissolves at step 18..29 & 48..59!)
        ("shot3_cutaway_on",  "Cam_Vid_03_Cutaway",      "afternoon", 120.0, 88,  0, 29, True,  True,  False),
        ("shot3_cutaway_2f",  "Cam_Vid_03_Cutaway",      "afternoon", 120.0, 88, 18, 59, False, True,  False),
        ("shot3_cutaway_1f",  "Cam_Vid_03_Cutaway",      "afternoon", 120.0, 88, 48, 87, False, False, False),
        ("shot4_interior",    "Cam_Vid_04_InteriorOut",  "afternoon", 108.0, 56,  0, 55, True,  True,  False),
        ("shot5_treehouse",   "Cam_Vid_05_Treehouse",    "sunset",     96.0, 56,  0, 55, True,  True,  False),
        ("shot6_finale",      "Cam_Vid_06_SunsetFinale", "sunset",    108.0, 64,  0, 63, True,  True,  False),
    ]

    for sname, cam, preset, kend, tot, s0, s1, roof_vis, sec_vis, clay in shots:
        if args.shot != "all" and args.shot != sname:
            continue
        render_sampled_shot(
            cam, os.path.join(frames_root, sname), preset,
            kend, tot, s0, s1, roof_vis, sec_vis, clay,
        )


if __name__ == "__main__":
    main()
