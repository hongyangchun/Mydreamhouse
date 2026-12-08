"""
Procedural 1K Botanical Alpha-Cutout Foliage Texture & Normal Map Generator (1024x1024).
Generates crisp botanical sprig silhouettes (notched cherry blossoms with stamens, serrated
palmate Japanese maple leaves, tufted black pine needle fascicles, lanceolate bamboo clusters,
veined broadleaf twigs, and cascading wisteria racemes) plus matched tangent-space normal maps
and edge-dilated RGB channels to eliminate dark alpha mipmap fringes.

Pure metadata & filename helpers remain importable in standard Python without `bpy`/`numpy`.
"""
import math
import os
import random

try:
    import numpy as np
except ImportError:  # pragma: no cover - stdlib-only unit test environments
    np = None

from scene_spec import FOLIAGE_DIR

FOLIAGE_TEX_SIZE = 1024
FOLIAGE_SPECIES = ("broadleaf", "pine", "maple", "bamboo", "cherry", "wisteria")


def foliage_texture_paths(foliage_dir: str = FOLIAGE_DIR) -> dict:
    """Return expected 1K diffuse RGBA and tangent-space normal map paths per species."""
    return {
        kind: {
            "diff": os.path.join(foliage_dir, f"foliage_{kind}_1k.png"),
            "nor": os.path.join(foliage_dir, f"foliage_{kind}_1k_nor.png"),
        }
        for kind in FOLIAGE_SPECIES
    }


def _alpha_composite(patch: "np.ndarray", hpatch: "np.ndarray", rgb, alpha: "np.ndarray", height: "np.ndarray"):
    """Premultiplied-safe over compositing onto RGBA buffer + heightfield for normal baking."""
    old_a = patch[..., 3]
    inv = 1.0 - alpha
    out_a = alpha + old_a * inv
    safe = np.maximum(out_a, 1e-5)
    for ci in range(3):
        patch[..., ci] = np.clip((rgb[ci] * alpha + patch[..., ci] * old_a * inv) / safe, 0.0, 1.0)
    patch[..., 3] = np.clip(out_a, 0.0, 1.0)
    hpatch[:] = np.where(alpha > 0.08, np.maximum(hpatch * inv, height * alpha + hpatch * (1.0 - alpha) * 0.35), hpatch)


def _paint_segment(buf, hbuf, p0, p1, r0: float, r1: float, col0: tuple, col1: tuple = None, h_base: float = 0.45):
    """Paint a tapered woody twig or pine needle with cylindrical height relief."""
    h, w, _ = buf.shape
    rmax = max(r0, r1)
    x0, x1 = max(0, int(min(p0[0], p1[0]) - rmax - 4)), min(w, int(max(p0[0], p1[0]) + rmax + 5))
    y0, y1 = max(0, int(min(p0[1], p1[1]) - rmax - 4)), min(h, int(max(p0[1], p1[1]) + rmax + 5))
    if x1 <= x0 or y1 <= y0:
        return
    col1 = col1 or col0
    yy, xx = np.mgrid[y0:y1, x0:x1]
    vx, vy = p1[0] - p0[0], p1[1] - p0[1]
    t = np.clip(((xx - p0[0]) * vx + (yy - p0[1]) * vy) / max(1e-5, vx * vx + vy * vy), 0.0, 1.0)
    rad = r0 * (1.0 - t) + r1 * t
    dist = np.hypot(xx - (p0[0] + t * vx), yy - (p0[1] + t * vy))
    alpha = np.clip(1.0 - (dist - rad) / 1.5, 0.0, 1.0)
    cyl = np.sqrt(np.clip(1.0 - (dist / np.maximum(rad, 0.5)) ** 2, 0.0, 1.0))
    shade = 0.82 + 0.26 * cyl
    rgb = tuple((col0[c] * (1.0 - t) + col1[c] * t) * shade for c in range(3))
    _alpha_composite(buf[y0:y1, x0:x1], hbuf[y0:y1, x0:x1], rgb, alpha, h_base + 0.25 * cyl)


def _paint_botanical_leaf(
    buf, hbuf, cx: float, cy: float, angle: float, length: float, width: float,
    col_base: tuple, col_tip: tuple, curve: float = 0.0, serration: float = 0.0,
    notch_tip: float = 0.0, vein_freq: float = 10.0, h_layer: float = 0.5,
):
    """Paint an organic leaf blade or notched petal with lateral veins, serrations, and cupped relief."""
    h, w, _ = buf.shape
    pad = length + width + 8
    x0, x1 = max(0, int(cx - pad)), min(w, int(cx + pad + 1))
    y0, y1 = max(0, int(cy - pad)), min(h, int(cy + pad + 1))
    if x1 <= x0 or y1 <= y0:
        return
    yy, xx = np.mgrid[y0:y1, x0:x1]
    dx, dy, ca, sa = xx - cx, yy - cy, math.cos(angle), math.sin(angle)
    u = dx * ca + dy * sa
    v = -dx * sa + dy * ca - curve * (u / max(1.0, length)) ** 2 * width
    t = np.clip((u + length * 0.08) / max(1.0, length), 0.0, 1.0)
    profile = (np.sin(np.pi * (t ** 0.70)) ** 0.88) * (width * 0.52)
    if serration > 0.0:
        teeth = np.abs(np.sin(t * math.pi * 8.5)) * serration * width * np.sin(np.pi * t)
        profile = profile * (1.0 - 0.14 * serration) + teeth
    if notch_tip > 0.0:
        tip_mask = np.clip((t - 0.76) / 0.24, 0.0, 1.0)
        notch = notch_tip * width * 0.26 * (tip_mask ** 1.6) * np.exp(-((v / max(1.5, width * 0.14)) ** 2))
        u_eff = u + notch
    else:
        u_eff = u
    in_len = (u >= -length * 0.08) & (u_eff <= length * 0.92)
    edge_dist = np.abs(v) - profile
    alpha = np.where(in_len, np.clip(1.0 - edge_dist / 1.6, 0.0, 1.0), 0.0)
    if notch_tip > 0.0:
        tip_soft = np.clip((length * 0.92 - u_eff) / 2.2, 0.0, 1.0)
        alpha = np.minimum(alpha, tip_soft)
    midrib = np.exp(-((v / max(1.4, width * 0.055)) ** 2))
    vein_phase = np.sin((t * vein_freq - np.abs(v) / max(2.0, width * 0.42) * 2.2) * math.pi)
    veins = (0.5 + 0.5 * vein_phase) * (1.0 - midrib) * np.sin(np.pi * t) * 0.08
    cup = np.sqrt(np.clip(1.0 - (v / np.maximum(profile, 1.0)) ** 2, 0.0, 1.0))
    rgb = (
        np.clip(col_base[0] * (1.0 - t) + col_tip[0] * t - midrib * 0.05 + veins * 0.45, 0.0, 1.0),
        np.clip(col_base[1] * (1.0 - t) + col_tip[1] * t + midrib * 0.05 + veins * 0.65, 0.0, 1.0),
        np.clip(col_base[2] * (1.0 - t) + col_tip[2] * t + veins * 0.25, 0.0, 1.0),
    )
    height = h_layer + 0.16 * cup + 0.06 * midrib + 0.05 * veins
    _alpha_composite(buf[y0:y1, x0:x1], hbuf[y0:y1, x0:x1], rgb, alpha, height)


def _dilate_rgb_into_transparent(buf: "np.ndarray", passes: int = 8) -> "np.ndarray":
    """Propagate opaque leaf/petal RGB outward into transparent pixels to prevent dark mip fringes."""
    out = buf.copy()
    rgb = out[..., :3].copy()
    mask = out[..., 3] > 0.05
    if not np.any(mask):
        return out
    for _ in range(passes):
        if np.all(mask):
            break
        padded_rgb = np.pad(rgb, ((1, 1), (1, 1), (0, 0)), mode="edge")
        padded_m = np.pad(mask.astype(np.float32), ((1, 1), (1, 1)), mode="edge")
        acc_rgb = np.zeros_like(rgb)
        acc_w = np.zeros(mask.shape, dtype=np.float32)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dx == 0 and dy == 0:
                    continue
                w = padded_m[1 + dy : 1 + dy + mask.shape[0], 1 + dx : 1 + dx + mask.shape[1]]
                acc_rgb += padded_rgb[1 + dy : 1 + dy + mask.shape[0], 1 + dx : 1 + dx + mask.shape[1]] * w[..., None]
                acc_w += w
        fill = (~mask) & (acc_w > 0.0)
        rgb[fill] = acc_rgb[fill] / acc_w[fill, None]
        mask = mask | fill
    if not np.all(mask):
        mean_rgb = rgb[mask].mean(axis=0)
        rgb[~mask] = mean_rgb
    out[..., :3] = np.clip(rgb, 0.0, 1.0)
    return out


def _height_to_normal_rgba(hbuf: "np.ndarray", alpha: "np.ndarray", strength: float = 3.2) -> "np.ndarray":
    """Convert leaf/twig heightfield into a clean tangent-space RGB normal map (OpenGL +Y)."""
    gx = (np.roll(hbuf, -1, axis=1) - np.roll(hbuf, 1, axis=1)) * 0.5 * strength
    gy = (np.roll(hbuf, -1, axis=0) - np.roll(hbuf, 1, axis=0)) * 0.5 * strength
    mask = np.clip(alpha * 2.0, 0.0, 1.0)
    nx, ny, nz = -gx * mask, -gy * mask, np.ones_like(hbuf)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    out = np.ones((hbuf.shape[0], hbuf.shape[1], 4), dtype=np.float32)
    out[..., 0] = np.clip(nx * inv_len * 0.5 + 0.5, 0.0, 1.0)
    out[..., 1] = np.clip(ny * inv_len * 0.5 + 0.5, 0.0, 1.0)
    out[..., 2] = np.clip(nz * inv_len * 0.5 + 0.5, 0.0, 1.0)
    return out


def _save_image_png(buf: "np.ndarray", out_path: str, has_alpha: bool = True, colorspace: str = "sRGB"):
    import bpy

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    h, w, _ = buf.shape
    img = bpy.data.images.new(os.path.basename(out_path), width=w, height=h, alpha=has_alpha)
    try:
        img.colorspace_settings.name = colorspace
    except Exception:
        pass
    img.pixels.foreach_set(buf.reshape(-1).astype(np.float32))
    img.filepath_raw = out_path
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)


def _save_foliage_pair(buf: "np.ndarray", hbuf: "np.ndarray", paths: dict, normal_strength: float = 3.2):
    clean = _dilate_rgb_into_transparent(buf, passes=10)
    nor = _height_to_normal_rgba(hbuf, buf[..., 3], strength=normal_strength)
    _save_image_png(clean, paths["diff"], has_alpha=True, colorspace="sRGB")
    _save_image_png(nor, paths["nor"], has_alpha=False, colorspace="Non-Color")


def _gen_broadleaf(paths: dict, size: int = FOLIAGE_TEX_SIZE):
    s = size / 512.0
    rng, buf, hbuf = random.Random(101), np.zeros((size, size, 4), dtype=np.float32), np.zeros((size, size), dtype=np.float32)
    twigs = (
        ((256, 444), (252, 240), 4.0, 2.5), ((252, 240), (264, 86), 2.5, 1.4),
        ((254, 344), (138, 220), 2.6, 1.3), ((254, 312), (376, 192), 2.6, 1.3),
        ((256, 212), (168, 114), 2.2, 1.1), ((258, 196), (350, 112), 2.2, 1.1),
        ((192, 276), (118, 286), 1.8, 1.0), ((324, 244), (402, 256), 1.8, 1.0),
    )
    for p0, p1, r0, r1 in twigs:
        _paint_segment(buf, hbuf, (p0[0] * s, p0[1] * s), (p1[0] * s, p1[1] * s), r0 * s, r1 * s, (0.20, 0.14, 0.09), (0.26, 0.19, 0.12))
    anchors = (
        (256, 366), (162, 246), (358, 214), (182, 132), (338, 126), (260, 102),
        (212, 294), (308, 274), (255, 212), (120, 266), (394, 236), (262, 162),
        (146, 182), (366, 168), (218, 178), (298, 184),
    )
    for i in range(78):
        ax, ay = anchors[i % len(anchors)]
        lx = max(56.0, min(456.0, ax + rng.uniform(-54, 54))) * s
        ly = max(56.0, min(456.0, ay + rng.uniform(-48, 48))) * s
        ang, llen = rng.uniform(-math.pi, math.pi), rng.uniform(46, 82) * s
        lwid, shade = llen * rng.uniform(0.42, 0.58), rng.uniform(0.76, 1.22)
        _paint_botanical_leaf(
            buf, hbuf, lx, ly, ang, llen, lwid,
            (0.08 * shade, 0.22 * shade, 0.06 * shade), (0.18 * shade, 0.37 * shade, 0.09 * shade),
            curve=rng.uniform(-0.18, 0.18), serration=0.08, vein_freq=11.0, h_layer=0.35 + (i % 7) * 0.07,
        )
    _save_foliage_pair(buf, hbuf, paths, normal_strength=3.4)


def _gen_pine(paths: dict, size: int = FOLIAGE_TEX_SIZE):
    s = size / 512.0
    rng, buf, hbuf = random.Random(202), np.zeros((size, size, 4), dtype=np.float32), np.zeros((size, size), dtype=np.float32)
    twigs = (
        ((254, 428), (256, 276), 4.2, 2.8), ((256, 336), (132, 218), 3.0, 1.8),
        ((256, 318), (382, 206), 3.0, 1.8), ((256, 278), (256, 140), 2.8, 1.6),
        ((186, 266), (102, 272), 2.0, 1.3), ((324, 258), (408, 262), 2.0, 1.3),
    )
    for p0, p1, r0, r1 in twigs:
        _paint_segment(buf, hbuf, (p0[0] * s, p0[1] * s), (p1[0] * s, p1[1] * s), r0 * s, r1 * s, (0.28, 0.17, 0.10), (0.34, 0.22, 0.13))
    rosettes = (
        (256, 148), (138, 214), (374, 206), (194, 170), (318, 168), (104, 270),
        (406, 262), (256, 232), (182, 286), (330, 280), (218, 114), (298, 118),
        (152, 148), (360, 146), (256, 308), (222, 356), (292, 352),
    )
    for idx, (rx, ry) in enumerate(rosettes):
        rcx, rcy = rx * s, ry * s
        n_needles = 28
        for ni in range(n_needles):
            ang = -math.pi * 0.96 + (ni / (n_needles - 1)) * math.pi * 1.92 + rng.uniform(-0.18, 0.18)
            nlen = rng.uniform(38, 76) * s
            tone = rng.uniform(0.74, 1.24)
            mid_ang = ang + rng.uniform(-0.08, 0.08)
            mid = (rcx + math.cos(mid_ang) * nlen * 0.55, rcy + math.sin(mid_ang) * nlen * 0.55)
            end = (rcx + math.cos(ang) * nlen, rcy + math.sin(ang) * nlen)
            c0 = (0.06 * tone, 0.17 * tone, 0.06 * tone)
            cm = (0.10 * tone, 0.25 * tone, 0.08 * tone)
            c1 = (0.15 * tone, 0.34 * tone, 0.10 * tone)
            hb = 0.38 + (idx % 5) * 0.08
            _paint_segment(buf, hbuf, (rcx, rcy), mid, 1.6 * s, 1.2 * s, c0, cm, h_base=hb)
            _paint_segment(buf, hbuf, mid, end, 1.2 * s, 0.65 * s, cm, c1, h_base=hb + 0.04)
        _paint_segment(buf, hbuf, (rcx - 1.4 * s, rcy), (rcx + 1.4 * s, rcy - 2.6 * s), 2.0 * s, 1.5 * s, (0.52, 0.40, 0.26), (0.68, 0.58, 0.42), h_base=0.76)
    _save_foliage_pair(buf, hbuf, paths, normal_strength=3.6)


def _gen_maple(paths: dict, size: int = FOLIAGE_TEX_SIZE):
    s = size / 512.0
    rng, buf, hbuf = random.Random(303), np.zeros((size, size, 4), dtype=np.float32), np.zeros((size, size), dtype=np.float32)
    twigs = (
        ((258, 412), (252, 314), 2.8, 2.2), ((252, 314), (250, 206), 2.2, 1.5),
        ((252, 314), (138, 206), 2.2, 1.1), ((252, 286), (370, 192), 2.2, 1.1),
        ((250, 206), (192, 118), 1.8, 0.9), ((250, 206), (314, 122), 1.8, 0.9),
    )
    for p0, p1, r0, r1 in twigs:
        _paint_segment(buf, hbuf, (p0[0] * s, p0[1] * s), (p1[0] * s, p1[1] * s), r0 * s, r1 * s, (0.24, 0.13, 0.10), (0.32, 0.16, 0.12))
    anchors = (
        (252, 160), (150, 208), (360, 194), (200, 122), (312, 128), (192, 282),
        (320, 270), (256, 232), (118, 266), (394, 248), (256, 322), (160, 148), (350, 146),
    )
    lobes_7 = ((-1.55, 0.40), (-1.04, 0.68), (-0.52, 0.90), (0.0, 1.05), (0.52, 0.90), (1.04, 0.68), (1.55, 0.40))
    for i in range(36):
        ax, ay = anchors[i % len(anchors)]
        mx = max(66.0, min(446.0, ax + rng.uniform(-44, 44))) * s
        my = max(66.0, min(446.0, ay + rng.uniform(-40, 40))) * s
        ang, sz, tone = rng.uniform(-math.pi, math.pi), rng.uniform(44, 72) * s, rng.uniform(0.78, 1.18)
        col_a = (min(1.0, 0.48 * tone), min(1.0, 0.09 * tone), min(1.0, 0.05 * tone))
        col_b = (min(1.0, 0.84 * tone), min(1.0, 0.22 * tone), min(1.0, 0.08 * tone))
        layer_h = 0.34 + (i % 6) * 0.08
        for lobe_ang, lobe_scale in lobes_7:
            _paint_botanical_leaf(
                buf, hbuf, mx, my, ang + lobe_ang, sz * lobe_scale, sz * 0.26 * lobe_scale,
                col_a, col_b, curve=rng.uniform(-0.08, 0.08), serration=0.22, vein_freq=9.0, h_layer=layer_h,
            )
    _save_foliage_pair(buf, hbuf, paths, normal_strength=3.2)


def _gen_bamboo(paths: dict, size: int = FOLIAGE_TEX_SIZE):
    s = size / 512.0
    rng, buf, hbuf = random.Random(404), np.zeros((size, size, 4), dtype=np.float32), np.zeros((size, size), dtype=np.float32)
    twigs = (
        ((152, 474), (256, 238), 2.8, 1.6), ((256, 238), (358, 102), 1.9, 1.0),
        ((216, 326), (118, 186), 1.9, 1.0), ((256, 238), (368, 256), 1.7, 0.9),
    )
    for p0, p1, r0, r1 in twigs:
        _paint_segment(buf, hbuf, (p0[0] * s, p0[1] * s), (p1[0] * s, p1[1] * s), r0 * s, r1 * s, (0.17, 0.34, 0.10), (0.24, 0.44, 0.13))
    nodes = ((256, 238), (346, 128), (148, 198), (282, 322), (192, 140), (342, 252), (212, 290))
    for ni, (fx, fy) in enumerate(nodes):
        for bi in range(7):
            ang = math.radians(24 + bi * 21 + rng.uniform(-7, 7))
            llen, tone = rng.uniform(74, 122) * s, rng.uniform(0.80, 1.22)
            _paint_botanical_leaf(
                buf, hbuf, (fx + rng.uniform(-12, 12)) * s, (fy + rng.uniform(-10, 10)) * s, ang,
                llen, llen * 0.17, (0.10 * tone, 0.30 * tone, 0.08 * tone), (0.26 * tone, 0.49 * tone, 0.13 * tone),
                curve=rng.uniform(0.10, 0.28), serration=0.0, vein_freq=6.0, h_layer=0.36 + (ni % 5) * 0.08,
            )
    _save_foliage_pair(buf, hbuf, paths, normal_strength=2.8)


def _gen_cherry(paths: dict, size: int = FOLIAGE_TEX_SIZE):
    """Generate 1024x1024 botanical early/late cherry spray with dark mahogany twigs, notched 5-petal blossoms & stamens."""
    s = size / 512.0
    rng, buf, hbuf = random.Random(505), np.zeros((size, size, 4), dtype=np.float32), np.zeros((size, size), dtype=np.float32)
    twigs = (
        ((258, 434), (254, 336), 3.6, 2.8), ((254, 336), (254, 236), 2.8, 2.2),
        ((254, 336), (138, 206), 2.6, 1.4), ((254, 302), (372, 194), 2.6, 1.4),
        ((254, 236), (242, 98), 2.2, 1.2), ((248, 208), (162, 120), 1.9, 1.0),
        ((252, 194), (344, 114), 1.9, 1.0), ((186, 260), (112, 264), 1.6, 0.9),
        ((324, 240), (398, 246), 1.6, 0.9),
    )
    for p0, p1, r0, r1 in twigs:
        _paint_segment(buf, hbuf, (p0[0] * s, p0[1] * s), (p1[0] * s, p1[1] * s), r0 * s, r1 * s, (0.23, 0.13, 0.12), (0.30, 0.18, 0.16))
    for lx, ly, ang in ((140, 202, -2.4), (370, 192, -0.7), (242, 102, -1.55), (170, 126, -2.2), (336, 118, -0.9), (120, 260, -2.8), (392, 242, -0.3)):
        _paint_botanical_leaf(buf, hbuf, lx * s, ly * s, ang, 46.0 * s, 21.0 * s, (0.22, 0.35, 0.12), (0.40, 0.45, 0.17), serration=0.16, h_layer=0.35)
    anchors = (
        (256, 372), (148, 224), (362, 210), (174, 140), (338, 130), (246, 108),
        (214, 286), (308, 266), (254, 210), (122, 258), (390, 240), (258, 162),
        (184, 192), (326, 184), (212, 336), (304, 326),
    )
    pal_light = ((0.99, 0.86, 0.91), (0.96, 0.64, 0.77), (0.82, 0.34, 0.52))
    pal_deep = ((0.97, 0.77, 0.85), (0.91, 0.48, 0.65), (0.72, 0.24, 0.42))
    for i in range(58):
        ax, ay = anchors[i % len(anchors)]
        fx = max(58.0, min(454.0, ax + rng.uniform(-52, 52))) * s
        fy = max(58.0, min(454.0, ay + rng.uniform(-44, 44))) * s
        rad = rng.uniform(25.0, 42.0) * s
        col_outer, col_mid, col_core = pal_light if i % 3 != 0 else pal_deep
        base_ang, layer_h = rng.uniform(-math.pi, math.pi), 0.40 + (i % 7) * 0.07
        for pi in range(5):
            ang = base_ang + (pi / 5.0) * 2.0 * math.pi + rng.uniform(-0.10, 0.10)
            _paint_botanical_leaf(
                buf, hbuf, fx + math.cos(ang) * rad * 0.20, fy + math.sin(ang) * rad * 0.20,
                ang, rad * 0.96, rad * 0.76, col_mid, col_outer, notch_tip=0.95, vein_freq=5.0, h_layer=layer_h,
            )
        for pi in range(5):
            ang = base_ang + ((pi + 0.5) / 5.0) * 2.0 * math.pi
            _paint_botanical_leaf(
                buf, hbuf, fx + math.cos(ang) * rad * 0.10, fy + math.sin(ang) * rad * 0.10,
                ang, rad * 0.50, rad * 0.44, col_core, col_mid, notch_tip=0.75, vein_freq=4.0, h_layer=layer_h + 0.08,
            )
        for si in range(7):
            sang = base_ang + (si / 7.0) * 2.0 * math.pi + rng.uniform(-0.18, 0.18)
            slen = rad * rng.uniform(0.24, 0.34)
            _paint_segment(buf, hbuf, (fx, fy), (fx + math.cos(sang) * slen, fy + math.sin(sang) * slen), 1.0 * s, 0.8 * s, (0.78, 0.30, 0.44), (0.98, 0.84, 0.42), h_base=layer_h + 0.14)
        _paint_segment(buf, hbuf, (fx - 1.2 * s, fy - 1.2 * s), (fx + 1.2 * s, fy + 1.2 * s), rad * 0.11, rad * 0.11, (0.70, 0.22, 0.38), h_base=layer_h + 0.16)
    _save_foliage_pair(buf, hbuf, paths, normal_strength=3.0)


def _gen_wisteria(paths: dict, size: int = FOLIAGE_TEX_SIZE):
    s = size / 512.0
    rng, buf, hbuf = random.Random(606), np.zeros((size, size, 4), dtype=np.float32), np.zeros((size, size), dtype=np.float32)
    racemes = ((112.0, 72.0, 392.0, 45.0), (212.0, 58.0, 462.0, 54.0), (314.0, 64.0, 444.0, 52.0), (406.0, 78.0, 372.0, 44.0))
    for rx, y_top, y_bot, w_max in racemes:
        _paint_segment(buf, hbuf, (rx * s, (y_top - 24.0) * s), ((rx + rng.uniform(-8, 8)) * s, (y_bot - 16.0) * s), 2.4 * s, 1.2 * s, (0.22, 0.28, 0.13), (0.30, 0.38, 0.16))
        for li in range(4):
            lang = -math.pi * 0.5 + (li - 1.5) * 0.62 + rng.uniform(-0.14, 0.14)
            _paint_botanical_leaf(buf, hbuf, (rx + (li - 1.5) * 12.0) * s, (y_top - 6.0) * s, lang, 44.0 * s, 17.0 * s, (0.14, 0.33, 0.10), (0.28, 0.48, 0.15), h_layer=0.38)
        for si in range(36):
            t = si / 35.0
            env = math.sin(min(1.0, t * 1.15) * math.pi * 0.5) * (1.0 - 0.82 * (t ** 1.35))
            cx = (rx + rng.uniform(-w_max * max(0.18, env), w_max * max(0.18, env))) * s
            cy = (y_top + t * (y_bot - y_top)) * s
            fl_len = rng.uniform(21.0, 34.0) * (1.0 - 0.40 * t) * s
            _paint_botanical_leaf(
                buf, hbuf, cx, cy, math.pi * 0.5 + rng.uniform(-0.82, 0.82), fl_len, fl_len * rng.uniform(0.68, 0.86),
                (0.36 - 0.08 * t, 0.21 - 0.05 * t, 0.70 + 0.08 * t), (0.80 - 0.16 * (1.0 - t), 0.66 - 0.12 * (1.0 - t), 0.98),
                notch_tip=0.45, vein_freq=4.0, h_layer=0.42 + (si % 5) * 0.06,
            )
    _save_foliage_pair(buf, hbuf, paths, normal_strength=2.8)


def ensure_foliage_textures(foliage_dir: str = FOLIAGE_DIR, force: bool = False) -> dict:
    """Ensure all 1K botanical diffuse RGBA + normal map PNG pairs exist on disk."""
    gens = {
        "broadleaf": _gen_broadleaf, "pine": _gen_pine, "maple": _gen_maple,
        "bamboo": _gen_bamboo, "cherry": _gen_cherry, "wisteria": _gen_wisteria,
    }
    paths = foliage_texture_paths(foliage_dir)
    for k, pair in paths.items():
        if force or not os.path.exists(pair["diff"]) or not os.path.exists(pair["nor"]):
            print(f"Generating 1K botanical foliage atlas + normal map: {pair['diff']}")
            gens[k](pair)
    return paths
