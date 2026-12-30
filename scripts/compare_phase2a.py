#!/usr/bin/env python3
"""Sunfall Phase-2A deliverables: before/after comparison images + metrics.json.

Run with Blender's bundled python (numpy):
  python3.13 scripts/compare_phase2a.py

Inputs : renders/sunfall_baseline/blender (Blender reference), renders/sunfall_baseline/web (before),
         renders/sunfall_phase2a/web_after (after, production build)
Outputs: renders/sunfall_phase2a/compare/{overview.png,<id>.png,metrics.json,crops/*_pair.png}
"""
import json
import os
import subprocess
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import compare_baseline_shots as c  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
B = os.path.join(ROOT, "renders", "sunfall_phase2a")
BLENDER = os.path.join(ROOT, "renders", "sunfall_baseline", "blender")
BEFORE = os.path.join(ROOT, "renders", "sunfall_baseline", "web")
AFTER = os.path.join(B, "web_after")
OUT = os.path.join(B, "compare")
SHOTS = ["living_hearth", "lakeside_dining", "onsen_2f", "courtyard_dusk", "treehouse_study"]
# 100% crops (x, y, w, h) chosen where the S1/S2 deltas are easiest to eyeball
CROPS = {
    "living_hearth": [("living_sofa", 380, 560, 1100, 520)],
    "lakeside_dining": [("dining_window", 980, 0, 940, 640)],
    "onsen_2f": [("onsen_pool", 0, 160, 1000, 640)],
    "treehouse_study": [("treehouse_window", 200, 0, 1500, 700)],
}


def crop_png(src, dst, x, y, w, h):
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", src, "-vf", f"crop={w}:{h}:{x}:{y}", dst], check=True)


def hstack(dst, *srcs):
    args = []
    for s in srcs:
        args += ["-i", s]
    n = len(srcs)
    subprocess.run(["ffmpeg", "-v", "error", "-y", *args, "-filter_complex", "".join(f"[{i}]" for i in range(n)) + f"hstack=inputs={n}", dst], check=True)


def main():
    os.makedirs(os.path.join(OUT, "crops"), exist_ok=True)
    metrics = {"reference": "Blender 5.3 Cycles 48spp (renders/sunfall_baseline/blender)", "shots": {}}
    strips = []
    for sid in SHOTS:
        imgs = {k: c.read_png(os.path.join(d, f"{sid}.png")) for k, d in (("blender", BLENDER), ("before", BEFORE), ("after", AFTER))}
        st = {k: c.stats(v) for k, v in imgs.items()}
        st["after_over_blender"] = {m: round(st["after"][m] / max(st["blender"][m], 1e-3), 2) for m in ("mean_luma", "median_luma", "p05", "p95", "contrast_std", "mean_sat")}
        st["before_over_blender"] = {m: round(st["before"][m] / max(st["blender"][m], 1e-3), 2) for m in ("mean_luma", "median_luma", "p05", "p95", "contrast_std", "mean_sat")}
        metrics["shots"][sid] = st
        panels = [c.read_png(os.path.join(d, f"{sid}.png"), (640, 360)) for d in (BLENDER, BEFORE, AFTER)]
        strip = np.concatenate(panels, axis=1)
        c.write_png(strip, os.path.join(OUT, f"{sid}.png"), [("BLENDER", 16), ("BEFORE (HEAD 8759dc1)", 656), ("AFTER (phase 2A)", 1296)])
        strips.append(strip)
        for name, x, y, w, h in CROPS.get(sid, []):
            b = os.path.join(OUT, "crops", f"{name}_before.png")
            a = os.path.join(OUT, "crops", f"{name}_after.png")
            crop_png(os.path.join(BEFORE, f"{sid}.png"), b, x, y, w, h)
            crop_png(os.path.join(AFTER, f"{sid}.png"), a, x, y, w, h)
            hstack(os.path.join(OUT, "crops", f"{name}_pair.png"), b, a)
    c.write_png(np.concatenate(strips, axis=0), os.path.join(OUT, "overview.png"), [])
    with open(os.path.join(OUT, "metrics.json"), "w") as f:
        json.dump(metrics, f, indent=1)

    print(f"{'shot':16s} {'mean B/before/after':>24s} {'median':>22s} {'p05':>20s} {'sat':>20s} | after/B mean med p05")
    for sid in SHOTS:
        s = metrics["shots"][sid]
        g = lambda k, m: s[k][m]
        r = s["after_over_blender"]
        print(f"{sid:16s} {g('blender','mean_luma'):8.3f}{g('before','mean_luma'):8.3f}{g('after','mean_luma'):8.3f} "
              f"{g('blender','median_luma'):8.3f}{g('before','median_luma'):7.3f}{g('after','median_luma'):7.3f} "
              f"{g('blender','p05'):8.3f}{g('before','p05'):6.3f}{g('after','p05'):6.3f} "
              f"{g('blender','mean_sat'):8.2f}{g('before','mean_sat'):6.2f}{g('after','mean_sat'):6.2f} | {r['mean_luma']:.2f} {r['median_luma']:.2f} {r['p05']:.2f}")
    # window vs interior (3x3 grid): top row ~ windows, centre/bottom ~ interior for the dining shot
    d = metrics["shots"]["lakeside_dining"]
    for k in ("blender", "before", "after"):
        grid = d[k]["grid3_luma"]
        win = max(grid[0])
        interior = min(grid[1][1], grid[2][1])
        print(f"dining {k:8s} window(top row max)={win:.3f} interior(min of centre cells)={interior:.3f} window/interior={win / max(interior, 1e-3):.2f}")


if __name__ == "__main__":
    main()
