"""
v2 High-Resolution Cycles Stills Renderer (64 samples + OIDN + Real 2K Poly Haven HDRIs).
Renders 8 views including both 2F+1F cutaway and Ground-Floor-only floor-plan cutaway!
"""
import os
import sys
import time
import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_DIR = os.path.dirname(SCRIPT_DIR)
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from config import configure_cycles_metal
from materials import apply_clay_override, restore_materials
from lighting_cameras import apply_lighting_preset


def set_collection_render_visible(name: str, visible: bool):
    col = bpy.data.collections.get(name)
    if col:
        col.hide_render = not visible
        col.hide_viewport = not visible


def render_still(cam_name: str, out_path: str, preset: str, roof_vis: bool = True, sec_vis: bool = True, clay: bool = False):
    scene = bpy.context.scene
    cam = bpy.data.objects.get(cam_name)
    if cam is None:
        raise RuntimeError(f"Camera not found: {cam_name}")
    scene.camera = cam

    set_collection_render_visible("Roof_Main", roof_vis)
    set_collection_render_visible("Second_Floor", sec_vis)
    set_collection_render_visible("Colliders_Walkable", False)
    apply_lighting_preset(preset)

    saved_mats = {}
    if clay:
        saved_mats = apply_clay_override(True)

    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = out_path

    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    dt = time.time() - t0
    print(f"Rendered {os.path.basename(out_path)} ({preset}, roof={roof_vis}, 2F={sec_vis}, clay={clay}) in {dt:.1f}s", flush=True)

    if clay:
        restore_materials(saved_mats)


def main():
    blend_path = os.path.join(PROJECT_DIR, "assets", "dream_house.blend")
    bpy.ops.wm.open_mainfile(filepath=blend_path)

    configure_cycles_metal(samples=48, use_denoising=True, adaptive_threshold=0.03)

    stills_dir = os.path.join(PROJECT_DIR, "renders", "stills")
    os.makedirs(stills_dir, exist_ok=True)

    jobs = [
        ("Cam_Still_01_Aerial", "01_aerial_afternoon.png", "afternoon", True, True, False),
        ("Cam_Still_01_Aerial", "01_aerial_clay.png", "afternoon", True, True, True),
        ("Cam_Still_02_Cutaway", "02_cutaway_topdown.png", "afternoon", False, True, False),
        ("Cam_Still_02_Cutaway", "02b_cutaway_groundfloor.png", "afternoon", False, False, False),
        ("Cam_Still_03_BridgeCourtyard", "03_courtyard_bridge_sunset.png", "sunset", True, True, False),
        ("Cam_Still_04_Pavilion", "04_pavilion_waterfall_morning.png", "morning", True, True, False),
        ("Cam_Still_05_Treehouse", "05_treehouse_terrace_sunset.png", "sunset", True, True, False),
        ("Cam_Still_06_LivingInterior", "06_living_interior_afternoon.png", "afternoon", True, True, False),
    ]
    for cam_name, fname, preset, roof_vis, sec_vis, clay in jobs:
        render_still(cam_name, os.path.join(stills_dir, fname), preset, roof_vis, sec_vis, clay)


if __name__ == "__main__":
    main()
