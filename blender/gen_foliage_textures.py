"""
Procedural Botanical Alpha-Cutout Foliage Texture Generator (512x512 RGBA PNGs).
Runs inside Blender's bundled numpy + bpy.data.images so zero external dependencies are needed.
Generates crisp layered leaf sprays, conifer needle clouds, serrated Japanese maple palmate leaves,
and drooping lanceolate bamboo fans with organic color variation and soft twig skeletons.
"""
import os
import math
import random
import numpy as np
import bpy
from scene_spec import FOLIAGE_DIR


def _paint_ellipse_leaf(buf: np.ndarray, cx: float, cy: float, angle: float, length: float, width: float, col_base: tuple, col_tip: tuple):
    """Paint a pointed ovate leaf blade with subtle midrib shading onto a 512x512 RGBA float32 buffer."""
    h, w, _ = buf.shape
    x0 = max(0, int(cx - length - 4))
    x1 = min(w, int(cx + length + 5))
    y0 = max(0, int(cy - length - 4))
    y1 = min(h, int(cy + length + 5))
    if x1 <= x0 or y1 <= y0:
        return
    yy, xx = np.mgrid[y0:y1, x0:x1]
    dx = xx - cx
    dy = yy - cy
    ca, sa = math.cos(angle), math.sin(angle)
    u = dx * ca + dy * sa       # along leaf axis [-length*0.2, length*0.85]
    v = -dx * sa + dy * ca      # across leaf width

    t = np.clip((u + length * 0.12) / max(1.0, length), 0.0, 1.0)
    # Tapered pointed leaf silhouette: zero at base (t=0) and tip (t=1), widest near t=0.38
    profile = np.sin(np.pi * (t ** 0.72)) * (width * 0.52)
    valid_u = (u >= -length * 0.12) & (u <= length * 0.88)
    dist = np.abs(v) - profile
    alpha = np.where(valid_u, np.clip(1.0 - dist / 1.8, 0.0, 1.0), 0.0)

    midrib = np.exp(-((v / max(1.2, width * 0.08)) ** 2)) * 0.14
    r = col_base[0] * (1.0 - t) + col_tip[0] * t - midrib * 0.08
    g = col_base[1] * (1.0 - t) + col_tip[1] * t + midrib * 0.06
    b = col_base[2] * (1.0 - t) + col_tip[2] * t

    patch = buf[y0:y1, x0:x1]
    old_a = patch[..., 3]
    out_a = alpha + old_a * (1.0 - alpha)
    safe = np.maximum(out_a, 1e-5)
    for ci, ch in enumerate((r, g, b)):
        patch[..., ci] = np.clip((ch * alpha + patch[..., ci] * old_a * (1.0 - alpha)) / safe, 0.0, 1.0)
    patch[..., 3] = np.clip(out_a, 0.0, 1.0)


def _paint_segment(buf: np.ndarray, p0: tuple, p1: tuple, radius: float, color: tuple):
    h, w, _ = buf.shape
    x0 = max(0, int(min(p0[0], p1[0]) - radius - 3))
    x1 = min(w, int(max(p0[0], p1[0]) + radius + 4))
    y0 = max(0, int(min(p0[1], p1[1]) - radius - 3))
    y1 = min(h, int(max(p0[1], p1[1]) + radius + 4))
    if x1 <= x0 or y1 <= y0:
        return
    yy, xx = np.mgrid[y0:y1, x0:x1]
    vx, vy = p1[0] - p0[0], p1[1] - p0[1]
    seg_sq = max(1e-5, vx * vx + vy * vy)
    t = np.clip(((xx - p0[0]) * vx + (yy - p0[1]) * vy) / seg_sq, 0.0, 1.0)
    px = p0[0] + t * vx
    py = p0[1] + t * vy
    dist = np.hypot(xx - px, yy - py) - radius
    alpha = np.clip(1.0 - dist / 1.4, 0.0, 1.0)

    patch = buf[y0:y1, x0:x1]
    old_a = patch[..., 3]
    out_a = alpha + old_a * (1.0 - alpha)
    safe = np.maximum(out_a, 1e-5)
    for ci in range(3):
        patch[..., ci] = np.clip((color[ci] * alpha + patch[..., ci] * old_a * (1.0 - alpha)) / safe, 0.0, 1.0)
    patch[..., 3] = np.clip(out_a, 0.0, 1.0)


def _paint_maple_leaf(buf: np.ndarray, cx: float, cy: float, angle: float, size: float, col_a: tuple, col_b: tuple):
    """Paint a 5-lobed serrated Japanese maple palmate silhouette."""
    for lobe_ang, lobe_scale in ((-1.12, 0.56), (-0.56, 0.84), (0.0, 1.0), (0.56, 0.84), (1.12, 0.56)):
        _paint_ellipse_leaf(buf, cx, cy, angle + lobe_ang, size * lobe_scale, size * 0.34 * lobe_scale, col_a, col_b)


def _save_rgba_png(buf: np.ndarray, out_path: str):
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    h, w, _ = buf.shape
    img = bpy.data.images.new(os.path.basename(out_path), width=w, height=h, alpha=True)
    # Premultiply clean RGB edge bleed against dark moss background so GL mipmaps never show white halo
    mask_empty = buf[..., 3] < 0.02
    rgb_clean = buf.copy()
    rgb_clean[mask_empty, 0] = buf[..., 0].mean() * 0.65
    rgb_clean[mask_empty, 1] = buf[..., 1].mean() * 0.65
    rgb_clean[mask_empty, 2] = buf[..., 2].mean() * 0.65
    img.pixels.foreach_set(rgb_clean.reshape(-1).astype(np.float32))
    img.filepath_raw = out_path
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)


def _gen_broadleaf(out_path: str):
    rng = random.Random(101)
    buf = np.zeros((512, 512, 4), dtype=np.float32)
    twig_col = (0.20, 0.15, 0.10)
    # Delicate forked twig skeleton
    _paint_segment(buf, (256, 488), (252, 240), 4.0, twig_col)
    _paint_segment(buf, (252, 240), (264, 92), 2.5, twig_col)
    _paint_segment(buf, (254, 340), (146, 225), 2.4, twig_col)
    _paint_segment(buf, (254, 310), (370, 198), 2.4, twig_col)
    _paint_segment(buf, (256, 210), (176, 120), 2.0, twig_col)
    _paint_segment(buf, (258, 195), (344, 118), 2.0, twig_col)

    # 62 overlapping natural ovate leaves clustered organically around twig tips
    anchors = [
        (256, 360), (165, 245), (355, 215), (185, 135), (336, 130), (260, 108),
        (215, 290), (305, 275), (255, 215), (125, 265), (390, 235), (260, 165),
    ]
    for i in range(62):
        ax, ay = anchors[i % len(anchors)]
        lx = ax + rng.uniform(-54, 54)
        ly = ay + rng.uniform(-48, 48)
        lx = max(62, min(450, lx))
        ly = max(62, min(450, ly))
        ang = rng.uniform(-math.pi, math.pi)
        llen = rng.uniform(52, 86)
        lwid = llen * rng.uniform(0.46, 0.62)
        shade = rng.uniform(0.75, 1.18)
        col_b = (0.08 * shade, 0.21 * shade, 0.06 * shade)
        col_t = (0.16 * shade, 0.34 * shade, 0.09 * shade)
        _paint_ellipse_leaf(buf, lx, ly, ang, llen, lwid, col_b, col_t)

    _save_rgba_png(buf, out_path)


def _gen_pine(out_path: str):
    rng = random.Random(202)
    buf = np.zeros((512, 512, 4), dtype=np.float32)
    bark = (0.28, 0.18, 0.11)
    _paint_segment(buf, (256, 470), (256, 280), 4.5, bark)
    _paint_segment(buf, (256, 330), (138, 220), 2.8, bark)
    _paint_segment(buf, (256, 315), (376, 210), 2.8, bark)
    _paint_segment(buf, (256, 280), (256, 150), 2.5, bark)

    rosettes = [
        (256, 160), (146, 215), (366, 212), (196, 175), (316, 172),
        (108, 275), (402, 265), (256, 240), (186, 285), (326, 280),
        (220, 120), (296, 122),
    ]
    for rx, ry in rosettes:
        for ni in range(18):
            ang = -math.pi * 0.95 + (ni / 17.0) * math.pi * 1.90 + rng.uniform(-0.14, 0.14)
            nlen = rng.uniform(44, 72)
            px = rx + math.cos(ang) * nlen
            py = ry + math.sin(ang) * nlen
            tone = rng.uniform(0.76, 1.18)
            col_n = (0.07 * tone, 0.20 * tone, 0.08 * tone)
            _paint_segment(buf, (rx, ry), (px, py), rng.uniform(2.0, 3.0), col_n)

    _save_rgba_png(buf, out_path)


def _gen_maple(out_path: str):
    rng = random.Random(303)
    buf = np.zeros((512, 512, 4), dtype=np.float32)
    twig = (0.22, 0.14, 0.11)
    _paint_segment(buf, (256, 480), (250, 210), 3.0, twig)
    _paint_segment(buf, (252, 310), (145, 210), 2.2, twig)
    _paint_segment(buf, (252, 285), (365, 195), 2.2, twig)

    anchors = [
        (252, 165), (155, 208), (355, 195), (205, 130), (308, 135),
        (195, 278), (315, 268), (256, 232), (120, 265), (392, 248),
    ]
    for i in range(28):
        ax, ay = anchors[i % len(anchors)]
        mx = max(70, min(442, ax + rng.uniform(-44, 44)))
        my = max(70, min(442, ay + rng.uniform(-40, 40)))
        ang = rng.uniform(-math.pi, math.pi)
        sz = rng.uniform(48, 76)
        tone = rng.uniform(0.80, 1.15)
        col_a = (0.45 * tone, 0.10 * tone, 0.05 * tone)
        col_b = (0.76 * tone, 0.20 * tone, 0.08 * tone)
        _paint_maple_leaf(buf, mx, my, ang, sz, col_a, col_b)

    _save_rgba_png(buf, out_path)


def _gen_bamboo(out_path: str):
    rng = random.Random(404)
    buf = np.zeros((512, 512, 4), dtype=np.float32)
    twig = (0.18, 0.34, 0.11)
    _paint_segment(buf, (160, 460), (256, 240), 2.5, twig)
    _paint_segment(buf, (256, 240), (350, 110), 1.8, twig)
    _paint_segment(buf, (220, 320), (128, 190), 1.8, twig)

    fans = [(256, 240), (345, 135), (155, 200), (280, 320), (195, 145)]
    for fx, fy in fans:
        for bi in range(6):
            # Drooping fan pointing downward-outward
            ang = math.radians(35 + bi * 22 + rng.uniform(-8, 8))
            llen = rng.uniform(76, 118)
            lwid = llen * 0.20
            tone = rng.uniform(0.82, 1.18)
            _paint_ellipse_leaf(
                buf, fx + rng.uniform(-12, 12), fy + rng.uniform(-10, 10),
                ang, llen, lwid,
                (0.10 * tone, 0.28 * tone, 0.08 * tone),
                (0.24 * tone, 0.44 * tone, 0.12 * tone),
            )

    _save_rgba_png(buf, out_path)


def _paint_blossom_cluster(buf: np.ndarray, cx: float, cy: float, radius: float, rng: random.Random, palette: tuple):
    """Paint a fluffy multi-petal double-cherry rosette (`八重晚樱`)."""
    col_outer, col_mid, col_core = palette
    petals = rng.randint(5, 7)
    base_ang = rng.uniform(-math.pi, math.pi)
    for pi in range(petals):
        ang = base_ang + (pi / petals) * 2.0 * math.pi + rng.uniform(-0.18, 0.18)
        px = cx + math.cos(ang) * radius * 0.24
        py = cy + math.sin(ang) * radius * 0.24
        _paint_ellipse_leaf(buf, px, py, ang, radius * 0.92, radius * 0.72, col_mid, col_outer)
    for pi in range(4):
        ang = base_ang + (pi / 4.0) * 2.0 * math.pi + 0.4
        px = cx + math.cos(ang) * radius * 0.12
        py = cy + math.sin(ang) * radius * 0.12
        _paint_ellipse_leaf(buf, px, py, ang, radius * 0.52, radius * 0.44, col_core, col_mid)
    _paint_segment(buf, (cx - 1.5, cy - 1.5), (cx + 1.5, cy + 1.5), radius * 0.16, (0.62, 0.20, 0.34))


def _gen_cherry(out_path: str):
    """Generate 512x512 RGBA late-cherry blossom spray with dark twigs, double pink florets & young bronze leaves."""
    rng = random.Random(505)
    buf = np.zeros((512, 512, 4), dtype=np.float32)
    twig = (0.24, 0.14, 0.13)
    _paint_segment(buf, (256, 488), (254, 238), 3.8, twig)
    _paint_segment(buf, (254, 330), (144, 210), 2.5, twig)
    _paint_segment(buf, (254, 300), (366, 198), 2.5, twig)
    _paint_segment(buf, (254, 238), (242, 108), 2.1, twig)
    _paint_segment(buf, (248, 210), (168, 128), 1.9, twig)
    _paint_segment(buf, (252, 196), (338, 120), 1.9, twig)

    # Young bronze-green sakura leaf shoots peeking between flower puffs
    for lx, ly, ang in ((146, 206, -2.4), (365, 196, -0.7), (244, 112, -1.55), (176, 134, -2.2), (332, 126, -0.9)):
        _paint_ellipse_leaf(buf, lx, ly, ang, 46.0, 22.0, (0.20, 0.34, 0.12), (0.36, 0.44, 0.16))

    anchors = [
        (256, 368), (154, 228), (356, 214), (178, 146), (332, 136), (246, 116),
        (216, 286), (306, 268), (254, 212), (126, 258), (386, 240), (258, 166),
    ]
    palette_light = ((0.98, 0.80, 0.88), (0.94, 0.56, 0.72), (0.76, 0.28, 0.46))
    palette_deep = ((0.96, 0.72, 0.82), (0.88, 0.42, 0.60), (0.68, 0.20, 0.38))
    for i in range(44):
        ax, ay = anchors[i % len(anchors)]
        fx = max(64.0, min(448.0, ax + rng.uniform(-52, 52)))
        fy = max(64.0, min(448.0, ay + rng.uniform(-44, 44)))
        rad = rng.uniform(28.0, 46.0)
        pal = palette_light if i % 3 != 0 else palette_deep
        _paint_blossom_cluster(buf, fx, fy, rad, rng, pal)

    _save_rgba_png(buf, out_path)


def _gen_wisteria(out_path: str):
    """Generate 512x512 RGBA pendulous wisteria flower racemes tapering downward from leafy stems."""
    rng = random.Random(606)
    buf = np.zeros((512, 512, 4), dtype=np.float32)
    stem = (0.24, 0.28, 0.14)
    racemes = (
        (118.0, 74.0, 382.0, 44.0),
        (214.0, 62.0, 454.0, 52.0),
        (312.0, 68.0, 436.0, 50.0),
        (402.0, 80.0, 364.0, 42.0),
    )
    for rx, y_top, y_bot, w_max in racemes:
        _paint_segment(buf, (rx, y_top - 22.0), (rx + rng.uniform(-8, 8), y_bot - 18.0), 2.4, stem)
        for li in range(3):
            lang = -math.pi * 0.5 + (li - 1) * 0.78 + rng.uniform(-0.15, 0.15)
            _paint_ellipse_leaf(buf, rx + (li - 1) * 14.0, y_top - 6.0, lang, 42.0, 17.0, (0.14, 0.32, 0.10), (0.26, 0.46, 0.15))

        span = y_bot - y_top
        steps = 28
        for si in range(steps):
            t = si / (steps - 1)
            cy = y_top + t * span
            # Classic wisteria silhouette: fuller upper-middle shoulder tapering cleanly to a fine tip
            env = math.sin(min(1.0, t * 1.15) * math.pi * 0.5) * (1.0 - 0.82 * (t ** 1.35))
            spread_x = w_max * max(0.18, env)
            cx = rx + rng.uniform(-spread_x, spread_x)
            fl_len = rng.uniform(22.0, 34.0) * (1.0 - 0.42 * t)
            fl_wid = fl_len * rng.uniform(0.68, 0.86)
            ang = math.pi * 0.5 + rng.uniform(-0.85, 0.85)
            # Deeper violet buds near bottom tip & stem shoulder, luminous lavender-pink petals in middle
            c_base = (0.38 - 0.10 * t, 0.22 - 0.06 * t, 0.68 + 0.08 * t)
            c_tip = (0.76 - 0.16 * (1.0 - t), 0.62 - 0.12 * (1.0 - t), 0.96)
            _paint_ellipse_leaf(buf, cx, cy, ang, fl_len, fl_wid, c_base, c_tip)

    _save_rgba_png(buf, out_path)


def ensure_foliage_textures() -> dict:
    paths = {
        "broadleaf": os.path.join(FOLIAGE_DIR, "foliage_broadleaf.png"),
        "pine": os.path.join(FOLIAGE_DIR, "foliage_pine.png"),
        "maple": os.path.join(FOLIAGE_DIR, "foliage_maple.png"),
        "bamboo": os.path.join(FOLIAGE_DIR, "foliage_bamboo.png"),
        "cherry": os.path.join(FOLIAGE_DIR, "foliage_cherry.png"),
        "wisteria": os.path.join(FOLIAGE_DIR, "foliage_wisteria.png"),
    }
    gens = {
        "broadleaf": _gen_broadleaf,
        "pine": _gen_pine,
        "maple": _gen_maple,
        "bamboo": _gen_bamboo,
        "cherry": _gen_cherry,
        "wisteria": _gen_wisteria,
    }
    for k, p in paths.items():
        if not os.path.exists(p):
            print(f"Generating botanical foliage alpha texture: {p}")
            gens[k](p)
    return paths
