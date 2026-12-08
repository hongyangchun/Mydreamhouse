"""
Lighting & Cameras powered by real Poly Haven 2K HDRI Environment Maps
+ directional Key Sun + warm practical point lights + QA still & showcase cameras.
"""
import os
import math
import bpy
from mathutils import Vector

from config import link_obj, set_color_management
from scene_spec import HDRI_DIR, PAVILION_POS, TREEHOUSE_POS, CHERRY_TREE_POS, ONSEN_2F_POS

_LIGHTING_PRESETS = {
    "afternoon": (1.15, 45.0, 44.0, 216.0, 3.8, (1.0, 0.96, 0.89), 0.25, 2.0, -0.20, "Medium High Contrast"),
    "morning":   (1.05, 110.0, 20.0, 115.0, 2.6, (1.0, 0.90, 0.78), 0.65, 3.8, -0.10, "Medium Contrast"),
    "sunset":    (0.90, 210.0, 10.5, 248.0, 3.2, (1.0, 0.65, 0.32), 2.10, 9.0, -0.05, "Medium High Contrast"),
}

_PRACTICAL_LIGHTS = (
    ("Light_Living", (-1.1, 9.8, 3.1), 130.0, 0.55), ("Light_Fireplace", (-4.4, 9.9, 1.05), 110.0, 0.28),
    ("Light_Kitchen", (-10.2, 1.5, 3.1), 105.0, 0.45), ("Light_Foyer", (-10.2, 12.6, 3.1), 70.0, 0.40),
    ("Light_Study", (10.2, 4.0, 3.1), 90.0, 0.45), ("Light_Guest1F", (5.5, 9.6, 3.0), 65.0, 0.40),
    ("Light_Elder", (10.8, 10.8, 3.0), 65.0, 0.40), ("Light_Master2F", (-2.4, 10.6, 6.6), 115.0, 0.50),
    ("Light_Closet2F", (-7.7, 9.2, 6.5), 75.0, 0.40), ("Light_Tea2F", (2.6, 9.4, 6.5), 95.0, 0.45),
    ("Light_EastSuite2F", (9.8, 9.5, 6.5), 75.0, 0.40), ("Light_Veranda", (0.0, 6.0, 3.35), 80.0, 0.50),
    ("Light_Pavilion", (PAVILION_POS[0], PAVILION_POS[1], 2.50), 125.0, 0.35),
    ("Light_Treehouse", (TREEHOUSE_POS[0], TREEHOUSE_POS[1], 5.85), 125.0, 0.40),
    ("Light_Pier", (0.0, -23.5, 1.35), 75.0, 0.35),
    ("Light_CourtyardCherry", (CHERRY_TREE_POS[0], CHERRY_TREE_POS[1], 1.05), 110.0, 0.45),
    ("Light_LakesideBench", (-10.8, -12.6, 1.10), 50.0, 0.30), ("Light_EastForestDeck", (24.6, 1.50, 1.50), 70.0, 0.35),
    ("Light_Pergola2F", (10.2, 3.2, 5.2), 75.0, 0.40), ("Light_Carport", (-23.5, 13.0, 2.75), 90.0, 0.45),
    ("Light_Onsen2F", (ONSEN_2F_POS[0], ONSEN_2F_POS[1], 5.15), 75.0, 0.35),
    ("Light_Skybridge", (11.2, 15.7, 5.05), 55.0, 0.30), ("Light_LakeBoat", (5.05, -27.0, -0.25), 55.0, 0.25),
)


def _set_hdri_and_sun(hdri_name: str, hdri_strength: float, hdri_rot_deg: float, elevation_deg: float, azimuth_deg: float, sun_strength: float, sun_color: tuple):
    sun_obj = bpy.data.objects.get("Sun_Key")
    if sun_obj is None:
        sun_obj = bpy.data.objects.new("Sun_Key", bpy.data.lights.new("Sun_Key", type="SUN"))
        link_obj(sun_obj, "Lighting_Cameras")
    sun_obj.data.energy, sun_obj.data.color = sun_strength, sun_color
    sun_obj.data.angle = math.radians(1.8 if elevation_deg < 20 else 0.9)
    sun_obj.rotation_euler = (math.radians(90.0 - elevation_deg), 0.0, math.radians(azimuth_deg))

    scene = bpy.context.scene
    w = scene.world or bpy.data.worlds.new("DreamHouseWorld")
    scene.world = w
    w.use_nodes = True
    nt = w.node_tree
    nt.nodes.clear()
    out, bg = nt.nodes.new("ShaderNodeOutputWorld"), nt.nodes.new("ShaderNodeBackground")
    out.location, bg.location = (420, 0), (180, 0)
    bg.inputs["Strength"].default_value = hdri_strength

    hdr_path = os.path.join(HDRI_DIR, f"{hdri_name}.hdr")
    if os.path.exists(hdr_path):
        tc, mp, env = nt.nodes.new("ShaderNodeTexCoord"), nt.nodes.new("ShaderNodeMapping"), nt.nodes.new("ShaderNodeTexEnvironment")
        tc.location, mp.location, env.location = (-620, 0), (-400, 0), (-140, 0)
        mp.inputs["Rotation"].default_value = (0.0, 0.0, math.radians(hdri_rot_deg))
        env.image = bpy.data.images.load(hdr_path, check_existing=True)
        nt.links.new(tc.outputs["Generated"], mp.inputs["Vector"])
        nt.links.new(mp.outputs["Vector"], env.inputs["Vector"])
        nt.links.new(env.outputs["Color"], bg.inputs["Color"])
    else:
        sky = nt.nodes.new("ShaderNodeTexSky")
        sky.sky_type = "NISHITA"
        if hasattr(sky, "sun_disc"):
            sky.sun_disc = False
        nt.links.new(sky.outputs["Color"], bg.inputs["Color"])
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])


def _ensure_practical_lights():
    for name, loc, base_power, radius in _PRACTICAL_LIGHTS:
        obj = bpy.data.objects.get(name)
        if obj is None:
            obj = bpy.data.objects.new(name, bpy.data.lights.new(name, type="POINT"))
            link_obj(obj, "Lighting_Cameras")
        obj.location = Vector(loc)
        obj.data.color = (1.0, 0.74, 0.40)
        obj.data.shadow_soft_size = radius
        obj["base_power"] = base_power


def apply_lighting_preset(preset: str = "afternoon"):
    if preset not in _LIGHTING_PRESETS:
        raise ValueError(f"Unknown preset: {preset}")
    _ensure_practical_lights()
    hs, hrot, elev, az, ss, scol, p_mult, e_mult, exp, look = _LIGHTING_PRESETS[preset]
    _set_hdri_and_sun(preset, hs, hrot, elev, az, ss, scol)
    set_color_management(exposure=exp, look=look)
    for obj in bpy.data.objects:
        if obj.type == "LIGHT" and "base_power" in obj:
            obj.data.energy = float(obj["base_power"]) * p_mult
    for mname, base_s in (("WarmLanternGlow", 1.0), ("WarmCoveGlow", 0.65), ("RedSilkLantern", 0.95)):
        mat = bpy.data.materials.get(mname)
        if mat and mat.use_nodes:
            for node in mat.node_tree.nodes:
                if node.type == "BSDF_PRINCIPLED" and "Emission Strength" in node.inputs:
                    node.inputs["Emission Strength"].default_value = base_s * e_mult


def _create_tracked_camera(name: str, loc: tuple, target: tuple, lens: float = 30.0) -> bpy.types.Object:
    cam_data = bpy.data.cameras.new(name)
    cam_data.lens, cam_data.clip_start, cam_data.clip_end = lens, 0.1, 900.0
    cam_obj = bpy.data.objects.new(name, cam_data)
    cam_obj.location = Vector(loc)
    link_obj(cam_obj, "Lighting_Cameras")

    tgt = bpy.data.objects.new(f"{name}_Target", None)
    tgt.empty_display_size, tgt.location = 0.4, Vector(target)
    link_obj(tgt, "Lighting_Cameras")

    c = cam_obj.constraints.new(type="TRACK_TO")
    c.target, c.track_axis, c.up_axis = tgt, "TRACK_NEGATIVE_Z", "UP_Y"
    return cam_obj


def _animate_camera(name: str, start_loc: tuple, end_loc: tuple, start_tgt: tuple, end_tgt: tuple, frames: int, lens: float = 30.0):
    cam = _create_tracked_camera(name, start_loc, start_tgt, lens=lens)
    tgt = cam.constraints[0].target
    for obj, p0, p1 in ((cam, start_loc, end_loc), (tgt, start_tgt, end_tgt)):
        obj.location = Vector(p0)
        obj.keyframe_insert(data_path="location", frame=1)
        obj.location = Vector(p1)
        obj.keyframe_insert(data_path="location", frame=frames)
        if not (obj.animation_data and obj.animation_data.action):
            continue
        act = obj.animation_data.action
        fcurves = list(act.fcurves) if hasattr(act, "fcurves") else [
            fc for layer in getattr(act, "layers", ()) for strip in getattr(layer, "strips", ())
            for cb in getattr(strip, "channelbags", ()) for fc in cb.fcurves
        ]
        for fc in fcurves:
            for kp in fc.keyframe_points:
                kp.interpolation, kp.handle_left_type, kp.handle_right_type = "BEZIER", "AUTO_CLAMPED", "AUTO_CLAMPED"
    return cam


def build_cameras():
    for name, loc, tgt, lens in (
        ("Cam_Still_01_Aerial", (-19.5, -25.5, 18.5), (0.0, 4.5, 2.4), 28.0),
        ("Cam_Still_02_Cutaway", (-1.5, -1.0, 50.0), (-1.5, -0.5, 1.0), 24.0),
        ("Cam_Still_03_BridgeCourtyard", (0.0, -25.5, 2.3), (0.0, 7.0, 2.8), 26.0),
        ("Cam_Still_04_Pavilion", (-13.5, -18.5, 4.3), (-22.0, -6.8, 1.3), 28.0),
        ("Cam_Still_05_Treehouse", (8.4, 13.0, 6.2), (10.6, 21.2, 4.8), 26.0),
        ("Cam_Still_06_LivingInterior", (-0.6, 11.6, 1.72), (0.0, -10.0, 1.35), 22.0),
    ):
        _create_tracked_camera(name, loc, tgt, lens=lens)

    _animate_camera("Cam_Vid_01_Hero", (-20.5, -24.5, 18.2), (-12.5, -26.8, 16.5), (0.0, 4.2, 2.4), (0.0, 4.8, 2.4), 120, lens=28.0)
    _animate_camera("Cam_Vid_02_Pavilion", (-16.2, -19.0, 3.2), (-14.2, -11.5, 5.2), (-20.6, -12.8, 0.2), (-22.0, -6.8, 1.6), 108, lens=28.0)
    _animate_camera("Cam_Vid_03_Cutaway", (-1.5, -4.5, 49.0), (-1.5, 1.5, 46.0), (-1.5, -1.0, 1.0), (-1.5, 1.5, 1.0), 120, lens=24.0)
    _animate_camera("Cam_Vid_04_InteriorOut", (-0.4, 11.6, 1.72), (0.0, 4.2, 1.72), (0.0, -4.0, 1.4), (0.0, -15.0, 1.1), 108, lens=22.0)
    _animate_camera("Cam_Vid_05_Treehouse", (19.5, 7.8, 8.0), (16.0, 23.5, 9.4), (8.6, 15.8, 4.6), (7.8, 14.8, 4.8), 96, lens=26.0)
    _animate_camera("Cam_Vid_06_SunsetFinale", (0.0, -21.0, 2.2), (-6.5, -31.8, 6.2), (0.0, 5.5, 2.8), (0.0, 4.2, 2.8), 108, lens=26.0)
