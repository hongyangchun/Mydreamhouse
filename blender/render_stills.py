"""
High-Resolution Cycles Stills Renderer (48 samples + OIDN + Real 2K Poly Haven HDRIs).
Renders 8 views including both 2F+1F cutaway and Ground-Floor-only floor-plan cutaway!
"""
import os
import sys
import time
import bpy

_SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if _SCRIPT_DIR not in sys.path:
    sys.path.insert(0, _SCRIPT_DIR)

from scene_spec import BLEND_FILE, STILLS_DIR, restore_object_render_visibility  # noqa: E402
from config import apply_render_collection_visibility, apply_second_floor_cutaway_overrides, configure_cycles_metal  # noqa: E402
from materials import apply_clay_override, restore_materials  # noqa: E402
from lighting_cameras import apply_lighting_preset  # noqa: E402

STILL_JOBS = (
    ("Cam_Still_01_Aerial", "01_aerial_afternoon.png", "afternoon", True, True, False),
    ("Cam_Still_01_Aerial", "01_aerial_clay.png", "afternoon", True, True, True),
    ("Cam_Still_02_Cutaway", "02_cutaway_topdown.png", "afternoon", False, True, False),
    ("Cam_Still_02_Cutaway", "02b_cutaway_groundfloor.png", "afternoon", False, False, False),
    ("Cam_Still_03_BridgeCourtyard", "03_courtyard_bridge_sunset.png", "sunset", True, True, False),
    ("Cam_Still_04_Pavilion", "04_pavilion_waterfall_morning.png", "morning", True, True, False),
    ("Cam_Still_05_Treehouse", "05_treehouse_terrace_sunset.png", "sunset", True, True, False),
    ("Cam_Still_06_LivingInterior", "06_living_interior_afternoon.png", "afternoon", True, True, False),
)


def render_still(cam_name: str, out_path: str, preset: str, roof_vis: bool = True, sec_vis: bool = True, clay: bool = False):
    scene = bpy.context.scene
    cam = bpy.data.objects.get(cam_name)
    if cam is None:
        raise RuntimeError(f"Camera not found: {cam_name}")
    scene.camera = cam

    apply_render_collection_visibility(roof_vis=roof_vis, second_vis=sec_vis, colliders_vis=False)
    apply_lighting_preset(preset)

    saved_2f_hidden = apply_second_floor_cutaway_overrides(sec_vis)
    saved_mats = {}
    try:
        if clay:
            saved_mats = apply_clay_override(True)
        scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = 1280, 720, 100
        scene.render.image_settings.file_format = "PNG"
        scene.render.filepath = out_path

        t0 = time.time()
        bpy.ops.render.render(write_still=True)
        print(f"Rendered {os.path.basename(out_path)} ({preset}, roof={roof_vis}, 2F={sec_vis}, clay={clay}) in {time.time() - t0:.1f}s", flush=True)
    finally:
        if clay and saved_mats:
            restore_materials(saved_mats)
        restore_object_render_visibility(saved_2f_hidden)


def main():
    bpy.ops.wm.open_mainfile(filepath=BLEND_FILE)
    configure_cycles_metal(samples=48, use_denoising=True, adaptive_threshold=0.03)
    os.makedirs(STILLS_DIR, exist_ok=True)
    for cam_name, fname, preset, roof_vis, sec_vis, clay in STILL_JOBS:
        render_still(cam_name, os.path.join(STILLS_DIR, fname), preset, roof_vis, sec_vis, clay)


if __name__ == "__main__":
    main()
