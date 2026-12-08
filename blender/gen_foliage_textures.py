"""
Procedural Botanical Alpha-Cutout Foliage Texture Generator (512x512 RGBA PNGs).
Runs inside Blender's bundled numpy + bpy.data.images with zero external dependencies.
"""
import os
import math
import random
import numpy as np
import bpy
from scene_spec import FOLIAGE_DIR


def _alpha_composite(patch: np.ndarray, rgb, alpha: np.ndarray):
    old_a = patch[..., 3]
    out_a = alpha + old_a * (1.0 - alpha)
    safe = np.maximum(out_a, 1e-5)
    for ci in range(3):
        patch[..., ci] = np.clip((rgb[ci] * alpha + patch[..., ci] * old_a * (1.0 - alpha)) / safe, 0.0, 1.0)
    patch[..., 3] = np.clip(out_a, 0.0, 1.0)


def _paint_ellipse_leaf(buf: np.ndarray, cx: float, cy: float, angle: float, length: float, width: float, col_base: tuple, col_tip: tuple):
    """Paint a pointed ovate leaf blade with subtle midrib shading onto a 512x512 RGBA float32 buffer."""
    h, w, _ = buf.shape
    x0, x1 = max(0, int(cx - length - 4)), min(w, int(cx + length + 5))
    y0, y1 = max(0, int(cy - length - 4)), min(h, int(cy + length + 5))
    if x1 <= x0 or y1 <= y0:
        return
    yy, xx = np.mgrid[y0:y1, x0:x1]
    dx, dy, ca, sa = xx - cx, yy - cy, math.cos(angle), math.sin(angle)
    u, v = dx * ca + dy * sa, -dx * sa + dy * ca
    t = np.clip((u + length * 0.12) / max(1.0, length), 0.0, 1.0)
    profile = np.sin(np.pi * (t ** 0.72)) * (width * 0.52)
    alpha = np.where((u >= -length * 0.12) & (u <= length * 0.88), np.clip(1.0 - (np.abs(v) - profile) / 1.8, 0.0, 1.0), 0.0)
    midrib = np.exp(-((v / max(1.2, width * 0.08)) ** 2)) * 0.14
    rgb = (
        col_base[0] * (1.0 - t) + col_tip[0] * t - midrib * 0.08,
        col_base[1] * (1.0 - t) + col_tip[1] * t + midrib * 0.06,
        col_base[2] * (1.0 - t) + col_tip[2] * t,
    )
    _alpha_composite(buf[y0:y1, x0:x1], rgb, alpha)


def _paint_segment(buf: np.ndarray, p0: tuple, p1: tuple, radius: float, color: tuple):
    h, w, _ = buf.shape
    x0, x1 = max(0, int(min(p0[0], p1[0]) - radius - 3)), min(w, int(max(p0[0], p1[0]) + radius + 4))
    y0, y1 = max(0, int(min(p0[1], p1[1]) - radius - 3)), min(h, int(max(p0[1], p1[1]) + radius + 4))
    if x1 <= x0 or y1 <= y0:
        return
    yy, xx = np.mgrid[y0:y1, x0:x1]
    vx, vy = p1[0] - p0[0], p1[1] - p0[1]
    t = np.clip(((xx - p0[0]) * vx + (yy - p0[1]) * vy) / max(1e-5, vx * vx + vy * vy), 0.0, 1.0)
    alpha = np.clip(1.0 - (np.hypot(xx - (p0[0] + t * vx), yy - (p0[1] + t * vy)) - radius) / 1.4, 0.0, 1.0)
    _alpha_composite(buf[y0:y1, x0:x1], color, alpha)


def _paint_twigs(buf: np.ndarray, segs: tuple, color: tuple):
    for p0, p1, rad in segs:
        _paint_segment(buf, p0, p1, rad, color)


def _save_rgba_png(buf: np.ndarray, out_path: str):
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    h, w, _ = buf.shape
    img = bpy.data.images.new(os.path.basename(out_path), width=w, height=h, alpha=True)
    rgb_clean = buf.copy()
    mask_empty = buf[..., 3] < 0.02
    for ci in range(3):
        rgb_clean[mask_empty, ci] = buf[..., ci].mean() * 0.65
    img.pixels.foreach_set(rgb_clean.reshape(-1).astype(np.float32))
    img.filepath_raw, img.file_format = out_path, "PNG"
    img.save()
    bpy.data.images.remove(img)


def _gen_broadleaf(out_path: str):
    rng, buf = random.Random(101), np.zeros((512, 512, 4), dtype=np.float32)
    _paint_twigs(buf, (
        ((256, 488), (252, 240), 4.0), ((252, 240), (264, 92), 2.5), ((254, 340), (146, 225), 2.4),
        ((254, 310), (370, 198), 2.4), ((256, 210), (176, 120), 2.0), ((258, 195), (344, 118), 2.0),
    ), (0.20, 0.15, 0.10))
    anchors = ((256, 360), (165, 245), (355, 215), (185, 135), (336, 130), (260, 108), (215, 290), (305, 275), (255, 215), (125, 265), (390, 235), (260, 165))
    for i in range(62):
        ax, ay = anchors[i % len(anchors)]
        lx, ly = max(62, min(450, ax + rng.uniform(-54, 54))), max(62, min(450, ay + rng.uniform(-48, 48)))
        ang, llen = rng.uniform(-math.pi, math.pi), rng.uniform(52, 86)
        lwid, shade = llen * rng.uniform(0.46, 0.62), rng.uniform(0.75, 1.18)
        _paint_ellipse_leaf(buf, lx, ly, ang, llen, lwid, (0.08 * shade, 0.21 * shade, 0.06 * shade), (0.16 * shade, 0.34 * shade, 0.09 * shade))
    _save_rgba_png(buf, out_path)


def _gen_pine(out_path: str):
    rng, buf = random.Random(202), np.zeros((512, 512, 4), dtype=np.float32)
    _paint_twigs(buf, (((256, 470), (256, 280), 4.5), ((256, 330), (138, 220), 2.8), ((256, 315), (376, 210), 2.8), ((256, 280), (256, 150), 2.5)), (0.28, 0.18, 0.11))
    rosettes = ((256, 160), (146, 215), (366, 212), (196, 175), (316, 172), (108, 275), (402, 265), (256, 240), (186, 285), (326, 280), (220, 120), (296, 122))
    for rx, ry in rosettes:
        for ni in range(18):
            ang, nlen, tone = -math.pi * 0.95 + (ni / 17.0) * math.pi * 1.90 + rng.uniform(-0.14, 0.14), rng.uniform(44, 72), rng.uniform(0.76, 1.18)
            _paint_segment(buf, (rx, ry), (rx + math.cos(ang) * nlen, ry + math.sin(ang) * nlen), rng.uniform(2.0, 3.0), (0.07 * tone, 0.20 * tone, 0.08 * tone))
    _save_rgba_png(buf, out_path)


def _gen_maple(out_path: str):
    rng, buf = random.Random(303), np.zeros((512, 512, 4), dtype=np.float32)
    _paint_twigs(buf, (((256, 480), (250, 210), 3.0), ((252, 310), (145, 210), 2.2), ((252, 285), (365, 195), 2.2)), (0.22, 0.14, 0.11))
    anchors = ((252, 165), (155, 208), (355, 195), (205, 130), (308, 135), (195, 278), (315, 268), (256, 232), (120, 265), (392, 248))
    for i in range(28):
        ax, ay = anchors[i % len(anchors)]
        mx, my = max(70, min(442, ax + rng.uniform(-44, 44))), max(70, min(442, ay + rng.uniform(-40, 40)))
        ang, sz, tone = rng.uniform(-math.pi, math.pi), rng.uniform(48, 76), rng.uniform(0.80, 1.15)
        col_a, col_b = (0.45 * tone, 0.10 * tone, 0.05 * tone), (0.76 * tone, 0.20 * tone, 0.08 * tone)
        for lobe_ang, lobe_scale in ((-1.12, 0.56), (-0.56, 0.84), (0.0, 1.0), (0.56, 0.84), (1.12, 0.56)):
            _paint_ellipse_leaf(buf, mx, my, ang + lobe_ang, sz * lobe_scale, sz * 0.34 * lobe_scale, col_a, col_b)
    _save_rgba_png(buf, out_path)


def _gen_bamboo(out_path: str):
    rng, buf = random.Random(404), np.zeros((512, 512, 4), dtype=np.float32)
    _paint_twigs(buf, (((160, 460), (256, 240), 2.5), ((256, 240), (350, 110), 1.8), ((220, 320), (128, 190), 1.8)), (0.18, 0.34, 0.11))
    for fx, fy in ((256, 240), (345, 135), (155, 200), (280, 320), (195, 145)):
        for bi in range(6):
            ang, llen, tone = math.radians(35 + bi * 22 + rng.uniform(-8, 8)), rng.uniform(76, 118), rng.uniform(0.82, 1.18)
            _paint_ellipse_leaf(buf, fx + rng.uniform(-12, 12), fy + rng.uniform(-10, 10), ang, llen, llen * 0.20,
                                (0.10 * tone, 0.28 * tone, 0.08 * tone), (0.24 * tone, 0.44 * tone, 0.12 * tone))
    _save_rgba_png(buf, out_path)


def _gen_cherry(out_path: str):
    """Generate 512x512 RGBA late-cherry blossom spray with dark twigs, double pink florets & young bronze leaves."""
    rng, buf = random.Random(505), np.zeros((512, 512, 4), dtype=np.float32)
    _paint_twigs(buf, (
        ((256, 488), (254, 238), 3.8), ((254, 330), (144, 210), 2.5), ((254, 300), (366, 198), 2.5),
        ((254, 238), (242, 108), 2.1), ((248, 210), (168, 128), 1.9), ((252, 196), (338, 120), 1.9),
    ), (0.24, 0.14, 0.13))
    for lx, ly, ang in ((146, 206, -2.4), (365, 196, -0.7), (244, 112, -1.55), (176, 134, -2.2), (332, 126, -0.9)):
        _paint_ellipse_leaf(buf, lx, ly, ang, 46.0, 22.0, (0.20, 0.34, 0.12), (0.36, 0.44, 0.16))
    anchors = ((256, 368), (154, 228), (356, 214), (178, 146), (332, 136), (246, 116), (216, 286), (306, 268), (254, 212), (126, 258), (386, 240), (258, 166))
    pal_light = ((0.98, 0.80, 0.88), (0.94, 0.56, 0.72), (0.76, 0.28, 0.46))
    pal_deep = ((0.96, 0.72, 0.82), (0.88, 0.42, 0.60), (0.68, 0.20, 0.38))
    for i in range(44):
        ax, ay = anchors[i % len(anchors)]
        fx, fy, rad = max(64.0, min(448.0, ax + rng.uniform(-52, 52))), max(64.0, min(448.0, ay + rng.uniform(-44, 44))), rng.uniform(28.0, 46.0)
        col_outer, col_mid, col_core = pal_light if i % 3 != 0 else pal_deep
        petals, base_ang = rng.randint(5, 7), rng.uniform(-math.pi, math.pi)
        for pi in range(petals):
            ang = base_ang + (pi / petals) * 2.0 * math.pi + rng.uniform(-0.18, 0.18)
            _paint_ellipse_leaf(buf, fx + math.cos(ang) * rad * 0.24, fy + math.sin(ang) * rad * 0.24, ang, rad * 0.92, rad * 0.72, col_mid, col_outer)
        for pi in range(4):
            ang = base_ang + (pi / 4.0) * 2.0 * math.pi + 0.4
            _paint_ellipse_leaf(buf, fx + math.cos(ang) * rad * 0.12, fy + math.sin(ang) * rad * 0.12, ang, rad * 0.52, rad * 0.44, col_core, col_mid)
        _paint_segment(buf, (fx - 1.5, fy - 1.5), (fx + 1.5, fy + 1.5), rad * 0.16, (0.62, 0.20, 0.34))
    _save_rgba_png(buf, out_path)


def _gen_wisteria(out_path: str):
    """Generate 512x512 RGBA pendulous wisteria flower racemes tapering downward from leafy stems."""
    rng, buf = random.Random(606), np.zeros((512, 512, 4), dtype=np.float32)
    for rx, y_top, y_bot, w_max in ((118.0, 74.0, 382.0, 44.0), (214.0, 62.0, 454.0, 52.0), (312.0, 68.0, 436.0, 50.0), (402.0, 80.0, 364.0, 42.0)):
        _paint_segment(buf, (rx, y_top - 22.0), (rx + rng.uniform(-8, 8), y_bot - 18.0), 2.4, (0.24, 0.28, 0.14))
        for li in range(3):
            lang = -math.pi * 0.5 + (li - 1) * 0.78 + rng.uniform(-0.15, 0.15)
            _paint_ellipse_leaf(buf, rx + (li - 1) * 14.0, y_top - 6.0, lang, 42.0, 17.0, (0.14, 0.32, 0.10), (0.26, 0.46, 0.15))
        for si in range(28):
            t = si / 27.0
            env = math.sin(min(1.0, t * 1.15) * math.pi * 0.5) * (1.0 - 0.82 * (t ** 1.35))
            cx, cy = rx + rng.uniform(-w_max * max(0.18, env), w_max * max(0.18, env)), y_top + t * (y_bot - y_top)
            fl_len = rng.uniform(22.0, 34.0) * (1.0 - 0.42 * t)
            _paint_ellipse_leaf(buf, cx, cy, math.pi * 0.5 + rng.uniform(-0.85, 0.85), fl_len, fl_len * rng.uniform(0.68, 0.86),
                                (0.38 - 0.10 * t, 0.22 - 0.06 * t, 0.68 + 0.08 * t), (0.76 - 0.16 * (1.0 - t), 0.62 - 0.12 * (1.0 - t), 0.96))
    _save_rgba_png(buf, out_path)


def ensure_foliage_textures() -> dict:
    gens = {
        "broadleaf": _gen_broadleaf, "pine": _gen_pine, "maple": _gen_maple,
        "bamboo": _gen_bamboo, "cherry": _gen_cherry, "wisteria": _gen_wisteria,
    }
    paths = {k: os.path.join(FOLIAGE_DIR, f"foliage_{k}.png") for k in gens}
    for k, p in paths.items():
        if not os.path.exists(p):
            print(f"Generating botanical foliage alpha texture: {p}")
            gens[k](p)
    return paths
