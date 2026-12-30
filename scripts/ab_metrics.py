#!/usr/bin/env python3
"""Phase-2 A/B helper: compare N web capture variants against the Blender reference.

Usage (run with Blender's bundled python, which has numpy):
  python3.13 scripts/ab_metrics.py --out renders/sunfall_phase2a/ab \
      before=renders/sunfall_baseline/web \
      S1_glass=renders/sunfall_phase2a/web_s1 \
      [--shots living_hearth,lakeside_dining,...]

Prints one block per shot (Blender reference + variants) with mean / median / p05 /
p95 / contrast / saturation and the variant÷Blender ratios, and writes a horizontal
strip image `<out>/<shot>.png` = [BLENDER | before | variants...].
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import compare_baseline_shots as c  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
BLENDER_DIR = os.path.join(ROOT, "renders", "sunfall_baseline", "blender")
ALL_SHOTS = ["living_hearth", "lakeside_dining", "onsen_2f", "courtyard_dusk", "treehouse_study"]


def _arg(key, default):
    return sys.argv[sys.argv.index(key) + 1] if key in sys.argv and sys.argv.index(key) + 1 < len(sys.argv) else default


def main():
    out_dir = _arg("--out", "")
    shots = _arg("--shots", ",".join(ALL_SHOTS)).split(",")
    variants = []
    for a in sys.argv[1:]:
        if "=" in a and not a.startswith("--"):
            label, d = a.split("=", 1)
            variants.append((label, os.path.join(ROOT, d) if not os.path.isabs(d) else d))
    if not variants:
        sys.exit("no variants given")
    if out_dir:
        os.makedirs(out_dir, exist_ok=True)

    summary = []
    for sid in shots:
        bp = os.path.join(BLENDER_DIR, f"{sid}.png")
        if not os.path.exists(bp):
            continue
        rows = [("BLENDER", c.stats(c.read_png(bp)))]
        for label, d in variants:
            p = os.path.join(d, f"{sid}.png")
            if os.path.exists(p):
                rows.append((label, c.stats(c.read_png(p))))
            else:
                rows.append((label, None))
        ref = rows[0][1]
        print(f"== {sid}")
        print(f"  {'variant':22s} {'mean':>6s} {'med':>6s} {'p05':>6s} {'p95':>6s} {'sigma':>6s} {'sat':>5s} {'rgb r/b':>7s} | {'mean/B':>6s} {'med/B':>6s} {'p05/B':>6s}")
        for label, s in rows:
            if s is None:
                print(f"  {label:22s} (missing)")
                continue
            if label == "BLENDER":
                print(f"  {label:22s} {s['mean_luma']:6.3f} {s['median_luma']:6.3f} {s['p05']:6.3f} {s['p95']:6.3f} {s['contrast_std']:6.3f} {s['mean_sat']:5.2f} {s['mean_rgb'][0] / max(s['mean_rgb'][2], 1e-3):7.2f}")
            else:
                print(f"  {label:22s} {s['mean_luma']:6.3f} {s['median_luma']:6.3f} {s['p05']:6.3f} {s['p95']:6.3f} {s['contrast_std']:6.3f} {s['mean_sat']:5.2f} {s['mean_rgb'][0] / max(s['mean_rgb'][2], 1e-3):7.2f} | "
                      f"{s['mean_luma'] / ref['mean_luma']:6.2f} {s['median_luma'] / ref['median_luma']:6.2f} {s['p05'] / max(ref['p05'], 1e-3):6.2f}")
        if out_dir:
            panels, labels, x = [], [], 16
            for label, s in rows:
                if s is None:
                    continue
                panels.append(c.read_png(os.path.join(BLENDER_DIR if label == "BLENDER" else dict(variants)[label], f"{sid}.png"), (640, 360)))
                labels.append((label[:28], x))
                x += 640
            c.write_png(np.concatenate(panels, axis=1), os.path.join(out_dir, f"{sid}.png"), labels)
        summary.append((sid, rows))

    print("\n== SUMMARY (variant mean luma ÷ Blender, per shot)")
    print(f"  {'variant':22s} " + " ".join(f"{s[:9]:>9s}" for s, _ in summary))
    for label, _ in variants:
        cells = []
        for _, rows in summary:
            r = dict(rows)[label]
            cells.append(f"{r['mean_luma'] / rows[0][1]['mean_luma']:9.2f}" if r else f"{'-':>9s}")
        print(f"  {label:22s} " + " ".join(cells))


if __name__ == "__main__":
    main()
