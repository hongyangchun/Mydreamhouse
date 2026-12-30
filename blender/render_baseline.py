"""
Sunfall 观感基线：按 `scripts/baseline_shots.json` 的机位用 Cycles 重渲静帧。

机位与网页端共用同一份 JSON（Blender Z-up 坐标），网页截图走 Three.js (x, z, -y)。
门的开关状态与网页 doorSystem 同义：hinge 门 rotZ += openDeg，slide 门平移 door_slide。

用法：
  blender -b --python blender/render_baseline.py -- [--shots PATH] [--out DIR]
      [--samples 48] [--percent 100] [--only id1,id2] [--sun-mode presets|web] [--report PATH]

`--sun-mode presets`（默认）用项目自带 lighting 预设，代表"Blender 出图管线"本身；
`--sun-mode web` 把太阳方位/仰角与 HDRI 旋转对齐到网页 atmosphereConfig.sunPos，
用于把"灯光配置差异"从"渲染器差异"里剥离出来做诊断对照组。
"""
import json
import math
import os
import sys
import time

import bpy
from mathutils import Vector

_SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if _SCRIPT_DIR not in sys.path:
    sys.path.insert(0, _SCRIPT_DIR)

from scene_spec import BLEND_FILE, PROJECT_DIR  # noqa: E402
from config import apply_render_collection_visibility, configure_cycles_metal  # noqa: E402
from lighting_cameras import apply_lighting_preset  # noqa: E402

DEFAULT_SHOTS = os.path.join(PROJECT_DIR, "scripts", "baseline_shots.json")
DEFAULT_OUT = os.path.join(PROJECT_DIR, "renders", "sunfall_baseline", "blender")


def _argv_after_dashes():
    return sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def _arg(args, key, default):
    if key in args:
        idx = args.index(key)
        if idx + 1 < len(args):
            return args[idx + 1]
    return default


def _flag(args, key):
    return key in args


def audit_images():
    """Report images whose files are missing so a render never silently drops a map."""
    missing = []
    for img in bpy.data.images:
        if img.source != "FILE":
            continue
        path = bpy.path.abspath(img.filepath)
        if not os.path.exists(path):
            missing.append(path)
    return missing


def set_door_states(doors: dict):
    """Mirror web doorSystem.applyDoorPose for every interactive door (unlisted doors close)."""
    wanted = {name: bool(open) for name, open in (doors or {}).items()}
    for obj in bpy.data.objects:
        if "interactive_door" not in obj.keys():
            continue
        is_open = wanted.get(obj.name, False)
        kind = obj["interactive_door"]
        base_loc = obj.get("door_base_location")
        if base_loc is None:
            obj["door_base_location"] = list(obj.location)
            base_loc = obj["door_base_location"]
        base_rot = obj.get("door_base_rot_z")
        if base_rot is None:
            obj["door_base_rot_z"] = float(obj.rotation_euler.z)
            base_rot = obj["door_base_rot_z"]
        if kind == "slide":
            sv = obj.get("door_slide", (0.0, 0.0, 0.0))
            obj.location = Vector(base_loc) + Vector(sv) * (1.0 if is_open else 0.0)
        else:
            obj.rotation_euler.z = base_rot + math.radians(float(obj.get("door_open_deg", 0.0))) * (1.0 if is_open else 0.0)


def make_camera(name: str, pos, tgt, vfov_deg: float, aspect: float):
    cam_data = bpy.data.cameras.new(name)
    cam_data.sensor_fit = "VERTICAL"
    cam_data.angle_y = math.radians(vfov_deg)
    cam_data.clip_start, cam_data.clip_end = 0.05, 900.0
    cam = bpy.data.objects.new(name, cam_data)
    cam.location = Vector(pos)
    direction = Vector(tgt) - Vector(pos)
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(cam)
    return cam


def align_sun_to_web(time_of_day: str, season: str = "spring"):
    """Point Sun_Key where the web viewer points its DirectionalLight and un-rotate the HDRI.

    The web config `atmosphereConfig.js` holds `sunPos` per time of day (Three.js Y-up) and
    scales its elevation by `seasons[season].sunElevScale`. We mirror that here so a render
    differs from the web only by renderer, not by lighting rig.
    """
    src = open(os.path.join(PROJECT_DIR, "web", "src", "config", "atmosphereConfig.js"), encoding="utf-8").read()
    import re
    tod_block = re.search(rf"{time_of_day}:\s*\{{(.*?)\n\s*\}},", src, re.S)
    sun_pos = [float(v) for v in re.search(r"sunPos:\s*\[([^\]]+)\]", tod_block.group(1)).group(1).split(",")]
    season_scale = float(re.search(rf"{season}:\s*\{{[^}}]*sunElevScale:\s*([0-9.]+)", src).group(1))
    sun_pos[1] = round(sun_pos[1] * season_scale, 2)
    wx, wy, wz = sun_pos
    toward_sun = Vector((wx, -wz, wy)).normalized()  # Three.js Y-up -> Blender Z-up
    sun = bpy.data.objects.get("Sun_Key")
    sun.rotation_euler = (-toward_sun).to_track_quat("-Z", "Y").to_euler()
    world = bpy.context.scene.world
    if world and world.use_nodes:
        for node in world.node_tree.nodes:
            if node.type == "MAPPING":
                node.inputs["Rotation"].default_value = (0.0, 0.0, 0.0)
    bpy.context.view_layer.update()
    return toward_sun


def render_shot(shot, cfg, out_path, samples, percent, sun_mode="presets"):
    scene = bpy.context.scene
    set_door_states(shot.get("doors", {}))
    apply_lighting_preset(shot.get("timeOfDay", "afternoon"))
    sun_dir = align_sun_to_web(shot.get("timeOfDay", "afternoon"), cfg.get("season", "spring")) if sun_mode == "web" else None
    cam = make_camera(f"Cam_Baseline_{shot['id']}", shot["pos"], shot["tgt"], shot["vfov"], cfg["resolution"][0] / cfg["resolution"][1])
    scene.camera = cam
    scene.render.resolution_x, scene.render.resolution_y = cfg["resolution"]
    scene.render.resolution_percentage = percent
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.filepath = out_path
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    elapsed = time.time() - t0
    sun = bpy.data.objects.get("Sun_Key")
    toward_sun = -(sun.matrix_world.to_3x3() @ Vector((0.0, 0.0, -1.0))).normalized() if sun else None
    sun_info = {"toward_sun": [round(v, 3) for v in toward_sun] if toward_sun else None,
                "bearing_deg": round((math.degrees(math.atan2(toward_sun.x, toward_sun.y)) + 360.0) % 360.0, 1) if toward_sun else None,
                "elev_deg": round(math.degrees(math.asin(toward_sun.z)), 1) if toward_sun else None}
    bpy.data.objects.remove(cam, do_unlink=True)
    return elapsed, sun_info


def main():
    args = _argv_after_dashes()
    shots_path = _arg(args, "--shots", DEFAULT_SHOTS)
    out_dir = _arg(args, "--out", DEFAULT_OUT)
    samples = int(_arg(args, "--samples", "48"))
    percent = int(_arg(args, "--percent", "100"))
    only = {s for s in _arg(args, "--only", "").split(",") if s}
    sun_mode = _arg(args, "--sun-mode", "presets")
    if sun_mode not in ("presets", "web"):
        raise SystemExit("--sun-mode must be 'presets' (project lighting presets) or 'web' (sun aligned to atmosphereConfig.sunPos)")
    report_path = _arg(args, "--report", os.path.join(out_dir, "render_report.json"))

    with open(shots_path, "r", encoding="utf-8") as fh:
        cfg = json.load(fh)
    os.makedirs(out_dir, exist_ok=True)

    bpy.ops.wm.open_mainfile(filepath=BLEND_FILE)
    missing = audit_images()
    if missing:
        raise RuntimeError(f"{len(missing)} image files missing, e.g. {missing[:3]}")

    configure_cycles_metal(samples=samples, use_denoising=True, adaptive_threshold=0.03)
    apply_render_collection_visibility(active_roof="roofJiangnan", active_style="styleJiangnan", roof_vis=True, second_vis=True, colliders_vis=False)

    report = {"shots_path": shots_path, "samples": samples, "percent": percent, "resolution": cfg["resolution"], "device": bpy.context.scene.cycles.device,
              "sun_mode": sun_mode, "shots": []}
    for shot in cfg["shots"]:
        if only and shot["id"] not in only:
            continue
        out_path = os.path.join(out_dir, f"{shot['id']}.png")
        elapsed, sun_info = render_shot(shot, cfg, out_path, samples, percent, sun_mode)
        vs = bpy.context.scene.view_settings
        report["shots"].append({"id": shot["id"], "file": out_path, "seconds": round(elapsed, 1), "timeOfDay": shot["timeOfDay"],
                                "exposure": vs.exposure, "look": vs.look, "view_transform": vs.view_transform, "sun": sun_info})
        print(f"[BASELINE] {shot['id']} -> {out_path} ({elapsed:.1f}s, {shot['timeOfDay']}, sun {sun_info['bearing_deg']}°/{sun_info['elev_deg']}°)", flush=True)
    with open(report_path, "w", encoding="utf-8") as fh:
        json.dump(report, fh, indent=2, ensure_ascii=False)
    print(f"[BASELINE] report -> {report_path}", flush=True)


if __name__ == "__main__":
    main()
