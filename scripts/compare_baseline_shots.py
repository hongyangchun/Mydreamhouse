"""
Sunfall 观感基线：把 Blender Cycles 静帧与网页同机位截图左右并排，并输出客观差异指标。

纯 numpy + ffmpeg（解码 PNG → raw RGB，再编码回 PNG）。需用 Blender 自带 python 运行：
  "$HOME/OpenBot/Shared/bin/blender" --background --python scripts/compare_baseline_shots.py
或直接用 Blender 内置解释器（含 numpy）：
  <Blender.app>/Contents/Resources/5.3/python/bin/python3.13 scripts/compare_baseline_shots.py

输出：
  renders/sunfall_baseline/compare/<id>.png        Blender | 网页 | Δ亮度热图（960x540/格）
  renders/sunfall_baseline/compare/<id>_full.png   Blender | 网页 全分辨率 1920x1080/格
  renders/sunfall_baseline/compare/overview.png    5 机位总览
  renders/sunfall_baseline/compare/metrics.json    量化指标
"""
import json
import os
import subprocess
import sys

import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
BASE = os.path.join(ROOT, "renders", "sunfall_baseline")


def _arg(key, default):
    return sys.argv[sys.argv.index(key) + 1] if key in sys.argv and sys.argv.index(key) + 1 < len(sys.argv) else default


# Optional overrides: --blender-dir DIR --web-dir DIR --out-dir NAME (relative to BASE)
BLENDER_DIR = _arg("--blender-dir", os.path.join(BASE, "blender"))
WEB_DIR = _arg("--web-dir", os.path.join(BASE, "web"))
OUT_DIR = _arg("--out-dir", os.path.join(BASE, "compare"))
FONT = next((p for p in ("/System/Library/Fonts/Supplemental/Arial Unicode.ttf", "/System/Library/Fonts/PingFang.ttc",
                         "/System/Library/Fonts/Supplemental/Arial.ttf", "/System/Library/Fonts/Helvetica.ttc") if os.path.exists(p)), None)
PANEL = (960, 540)


def read_png(path, size=None):
    cmd = ["ffmpeg", "-v", "error", "-i", path]
    if size:
        cmd += ["-vf", f"scale={size[0]}:{size[1]}:flags=lanczos"]
    cmd += ["-f", "rawvideo", "-pix_fmt", "rgb24", "-"]
    raw = subprocess.run(cmd, capture_output=True, check=True).stdout
    if size:
        w, h = size
    else:
        probe = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", path],
                               capture_output=True, check=True).stdout.decode().strip().split(",")
        w, h = int(probe[0]), int(probe[1])
    return np.frombuffer(raw, np.uint8).reshape(h, w, 3).astype(np.float32) / 255.0


def write_png(arr, path, label=None):
    h, w, _ = arr.shape
    cmd = ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{w}:{h}", "-i", "-"]
    if label and FONT:
        cmd += ["-vf", ",".join(
            f"drawtext=fontfile='{FONT}':text='{t}':x={x}:y=18:fontsize=30:fontcolor=white:box=1:boxcolor=black@0.55:boxborderw=12" for t, x in label)]
    cmd += ["-frames:v", "1", path]
    subprocess.run(cmd, input=(np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8).tobytes(), check=True)


def luma(rgb):
    return rgb[..., 0] * 0.2126 + rgb[..., 1] * 0.7152 + rgb[..., 2] * 0.0722


def saturation(rgb):
    mx, mn = rgb.max(-1), rgb.min(-1)
    return np.where(mx > 1e-4, (mx - mn) / np.maximum(mx, 1e-4), 0.0)


def laplacian_energy(l):
    kernel = np.abs(l[1:-1, 1:-1] * 4 - l[:-2, 1:-1] - l[2:, 1:-1] - l[1:-1, :-2] - l[1:-1, 2:])
    return float(kernel.mean())


def grid_means(l, n=3):
    h, w = l.shape
    return [[float(l[r * h // n:(r + 1) * h // n, c * w // n:(c + 1) * w // n].mean()) for c in range(n)] for r in range(n)]


def stats(rgb):
    l = luma(rgb)
    return {
        "mean_luma": round(float(l.mean()), 4),
        "median_luma": round(float(np.median(l)), 4),
        "p05": round(float(np.percentile(l, 5)), 4),
        "p95": round(float(np.percentile(l, 95)), 4),
        "contrast_std": round(float(l.std()), 4),
        "clip_hi_pct": round(float((l > 0.97).mean() * 100), 2),
        "clip_lo_pct": round(float((l < 0.03).mean() * 100), 2),
        "mean_sat": round(float(saturation(rgb).mean()), 4),
        "mean_rgb": [round(float(v), 4) for v in rgb.reshape(-1, 3).mean(0)],
        "hf_energy": round(laplacian_energy(l), 5),
        "grid3_luma": [[round(v, 3) for v in row] for row in grid_means(l)],
    }


def delta_heatmap(lb, lw):
    d = np.clip((lw - lb) / 0.45, -1, 1)
    out = np.empty((*d.shape, 3), np.float32)
    out[..., 0] = 0.5 + 0.5 * d            # red: web brighter
    out[..., 2] = 0.5 - 0.5 * d            # blue: web darker
    out[..., 1] = 0.45 * (1 - np.abs(d)) + 0.05
    return out


def main():
    with open(os.path.join(ROOT, "scripts", "baseline_shots.json"), encoding="utf-8") as fh:
        cfg = json.load(fh)
    os.makedirs(OUT_DIR, exist_ok=True)
    metrics, rows = {}, []
    for shot in cfg["shots"]:
        sid = shot["id"]
        pb, pw = os.path.join(BLENDER_DIR, f"{sid}.png"), os.path.join(WEB_DIR, f"{sid}.png")
        if not (os.path.exists(pb) and os.path.exists(pw)):
            print(f"[COMPARE] skip {sid}: missing render", flush=True)
            continue
        full_b, full_w = read_png(pb), read_png(pw)
        sb, sw = stats(full_b), stats(full_w)
        metrics[sid] = {"label": shot["label"], "timeOfDay": shot["timeOfDay"], "blender": sb, "web": sw,
                        "delta_mean_luma": round(sw["mean_luma"] - sb["mean_luma"], 4),
                        "delta_contrast": round(sw["contrast_std"] - sb["contrast_std"], 4),
                        "ratio_hf_energy_web_over_blender": round(sw["hf_energy"] / max(sb["hf_energy"], 1e-6), 3)}
        label = shot["label"]
        write_png(np.concatenate([full_b, full_w], axis=1), os.path.join(OUT_DIR, f"{sid}_full.png"),
                  [("Blender Cycles · " + label, 24), ("Web Three.js · 同机位", full_b.shape[1] + 24)])
        small_b, small_w = read_png(pb, PANEL), read_png(pw, PANEL)
        heat = delta_heatmap(luma(small_b), luma(small_w))
        panel = np.concatenate([small_b, small_w, heat], axis=1)
        write_png(panel, os.path.join(OUT_DIR, f"{sid}.png"),
                  [("BLENDER " + label, 24), ("WEB", PANEL[0] + 24), ("Δ luma (红=网页更亮 / 蓝=网页更暗)", 2 * PANEL[0] + 24)])
        rows.append(panel)
        m = metrics[sid]
        print(f"[COMPARE] {sid:16s} luma B={sb['mean_luma']:.3f} W={sw['mean_luma']:.3f} (Δ{m['delta_mean_luma']:+.3f}) "
              f"contrast B={sb['contrast_std']:.3f} W={sw['contrast_std']:.3f}  sat B={sb['mean_sat']:.3f} W={sw['mean_sat']:.3f}  "
              f"clipHi B={sb['clip_hi_pct']:.1f}% W={sw['clip_hi_pct']:.1f}%  HF ratio W/B={m['ratio_hf_energy_web_over_blender']:.2f}", flush=True)
    if rows:
        overview = np.concatenate(rows, axis=0)
        write_png(overview, os.path.join(OUT_DIR, "overview.png"))
    with open(os.path.join(OUT_DIR, "metrics.json"), "w", encoding="utf-8") as fh:
        json.dump(metrics, fh, indent=2, ensure_ascii=False)
    print(f"[COMPARE] -> {OUT_DIR}")


if __name__ == "__main__":
    main()
