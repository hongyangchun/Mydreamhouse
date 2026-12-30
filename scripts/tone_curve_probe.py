#!/usr/bin/env python3
"""Probe display-referred tone curves: Blender AgX (base + looks) vs three.js AgX.

Run with Blender's bundled python (has PyOpenColorIO + numpy):
  python3.13 scripts/tone_curve_probe.py --out renders/sunfall_phase2a/tone_curves.json

Writes, for a scene-linear grey ramp, the sRGB display value of:
  - Blender 'AgX' view, look None / 'Medium Contrast' / 'Medium High Contrast' (exposure 0)
  - three.js AgXToneMapping (replicated from r174 GLSL), exposure 1.0
so capture PNGs can be inverted back to relative scene-linear light for A/B analysis.
"""
import json
import os
import sys

import numpy as np

EV = np.arange(-14.0, 7.01, 0.05)
X = (2.0 ** EV).astype(np.float64)  # absolute scene-linear grey


def blender_curves():
    import PyOpenColorIO as ocio

    cfg_path = os.environ.get("OCIO_CONFIG")
    if not cfg_path:
        for cand in (
            "/Users/hongyangchun/Library/Application Support/Steam/steamapps/common/Blender/Blender.app/Contents/Resources/5.3/datafiles/colormanagement/config.ocio",
            "/Applications/Blender.app/Contents/Resources/5.3/datafiles/colormanagement/config.ocio",
            "/Applications/Blender.app/Contents/Resources/4.3/datafiles/colormanagement/config.ocio",
        ):
            if os.path.exists(cand):
                cfg_path = cand
                break
    if not cfg_path:
        sys.exit("Blender config.ocio not found; set OCIO_CONFIG")
    cfg = ocio.Config.CreateFromFile(cfg_path)
    looks = {l.getName(): l.getName() for l in cfg.getLooks()}
    out = {}
    for key in ("None", "Medium Contrast", "Medium High Contrast"):
        name = looks.get(f"AgX - {key}") or looks.get(key) or "None"
        # OCIO >= 2.3: DisplayViewTransform has no setLook(); chain LookTransform (process space
        # handled by OCIO) -> DisplayViewTransform, == Blender View Settings view_transform + look.
        grp = ocio.GroupTransform()
        if name != "None":
            lt = ocio.LookTransform()
            lt.setSrc("Linear Rec.709")
            lt.setDst("Linear Rec.709")
            lt.setLooks(name)
            grp.appendTransform(lt)
        vt = ocio.DisplayViewTransform()
        vt.setSrc("Linear Rec.709")
        vt.setDisplay("sRGB")
        vt.setView("AgX")
        grp.appendTransform(vt)
        cpu = cfg.getProcessor(grp).getDefaultCPUProcessor()
        rgb = np.repeat(X.reshape(-1, 1), 3, axis=1).astype(np.float32)
        cpu.applyRGB(rgb)
        out[key] = rgb[:, 0].tolist()
    return out


# ---- three.js r174 AgXToneMapping (full RGB; grey input is NOT grey after the inset matrix) ----
LIN_SRGB_TO_REC2020 = np.array([[0.6274, 0.0691, 0.0164], [0.3293, 0.9195, 0.0880], [0.0433, 0.0113, 0.8956]])
REC2020_TO_LIN_SRGB = np.array([[1.6605, -0.1246, -0.0182], [-0.5876, 1.1329, -0.1006], [-0.0728, -0.0083, 1.1187]])
INSET = np.array([[0.856627153315983, 0.137318972929847, 0.11189821299995],
                  [0.0951212405381588, 0.761241990602591, 0.0767994186031903],
                  [0.0482516061458583, 0.101439036467562, 0.811302368396859]])
OUTSET = np.array([[1.1271005818144368, -0.1413297634984383, -0.14132976349843826],
                   [-0.11060664309660323, 1.157823702216272, -0.11060664309660294],
                   [-0.016493938717834573, -0.016493938717834257, 1.2519364065950405]])
MIN_EV, MAX_EV = -12.47393, 4.026069


def agx_approx(x):
    x2 = x * x
    x4 = x2 * x2
    return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232


def three_agx(rgb_lin, exposure=1.0):
    """rgb_lin: (N,3) scene-linear -> (N,3) sRGB display.

    Arrays above are written as GLSL `mat3(vec3, vec3, vec3)` columns, so `c @ A` == GLSL `A * c`.
    Ends with the sRGB OETF that three.js applies in OutputPass / colorspace_fragment.
    """
    c = np.maximum(np.asarray(rgb_lin, dtype=np.float64) * exposure, 1e-10)
    c = c @ LIN_SRGB_TO_REC2020
    c = c @ INSET
    c = np.maximum(c, 1e-10)
    c = np.log2(c)
    c = np.clip((c - MIN_EV) / (MAX_EV - MIN_EV), 0.0, 1.0)
    c = agx_approx(c)
    c = c @ OUTSET
    c = np.maximum(c, 0.0) ** 2.2
    c = c @ REC2020_TO_LIN_SRGB
    return np.clip(linear_to_srgb(np.clip(c, 0.0, 1.0)), 0.0, 1.0)


def linear_to_srgb(c):
    c = np.maximum(c, 0.0)
    return np.where(c <= 0.0031308, 12.92 * c, 1.055 * np.power(c, 1.0 / 2.4) - 0.055)


def main():
    out_path = sys.argv[sys.argv.index("--out") + 1] if "--out" in sys.argv else "tone_curves.json"
    grey = np.repeat(X.reshape(-1, 1), 3, axis=1)
    res = {"ev": EV.tolist(), "x_lin": X.tolist(), "three_agx_exp1": three_agx(grey, 1.0)[:, 1].tolist()}
    try:
        res.update({f"blender_{k.replace(' ', '_').lower()}": v for k, v in blender_curves().items()})
    except Exception as e:  # noqa: BLE001
        print("WARN: Blender OCIO probe failed:", e)
    os.makedirs(os.path.dirname(out_path) or ".", exist_ok=True)
    with open(out_path, "w") as f:
        json.dump(res, f)
    for ref in (0.02, 0.05, 0.18, 0.5, 1.0, 4.0):
        i = int(np.argmin(np.abs(X - ref)))
        row = f"x={ref:5.2f} three(e1.0)={res['three_agx_exp1'][i]:.3f}"
        for k in res:
            if k.startswith("blender_"):
                row += f" {k[8:]}={res[k][i]:.3f}"
        print(row)
    print("wrote", out_path)


if __name__ == "__main__":
    main()
