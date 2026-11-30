#!/usr/bin/env python3
"""
Procedural SEAMLESSLY TILEABLE PBR texture generator for the two architectural stone
slots shared by the Blender scene and the exported WebGL GLB:

  assets/textures/granite/{diff,rough,nor}.jpg -> Honed Pale Architectural Limestone
  assets/textures/marble/{diff,rough,nor}.jpg  -> Refined Calacatta Soft-Veined White Marble

Every layer is synthesised in the Fourier domain of the torus: each basis function
completes an integer number of cycles across the tile, so the results have ZERO tile
seams by construction - no grout grid, no rusty blotches, no cliff-rock cracks.
Normal maps are derived with wrap-around (np.roll) gradients and encoded in the
OpenGL/glTF (+Y up) tangent-space convention, centred on (128, 128, 255).

Usage:
  python3 scripts/generate_stone_textures.py               # regenerate + verify
  python3 scripts/generate_stone_textures.py --check       # verify existing files only
  python3 scripts/generate_stone_textures.py --preview DIR # also write 2x2 tiling previews

Requires numpy + Pillow on any Python 3.9+. On this machine `/usr/bin/python3` has both in
its user site-packages; elsewhere install them with `python3 -m pip install --user numpy Pillow`.
"""
from __future__ import annotations

import argparse
import os
import sys

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_OUT_DIR = os.path.join(ROOT, "assets", "textures")
MAP_NAMES = ("diff", "rough", "nor")
JPEG_QUALITY = 97
SEAM_RATIO_MAX = 1.4
TWO_PI = 2.0 * np.pi

# Acceptance criteria (checked on the *decoded* JPEG pixels, i.e. what the renderer sees).
# Ranges are the brief's values widened by JPEG_TOLERANCE: a handful of extreme pixels
# can ring a level or two depending on the libjpeg build, which is invisible but would
# otherwise make this gate flaky across machines.
JPEG_TOLERANCE = 1
SPECS = {
    "granite": {
        "label": "Honed Pale Architectural Limestone",
        "diff_range": (216, 238),     # luminous pale warm-neutral, every channel
        "diff_median": None,
        "rough_range": (170, 210),    # soft matte
        "max_chroma": 26,             # per-pixel max(RGB)-min(RGB): kills rusty orange blotches
        "normal_std_max": 9.0,
    },
    "marble": {
        "label": "Refined Calacatta Soft-Veined White Marble",
        "diff_range": (192, 246),     # veins (192..216) through creamy base (236..246)
        "diff_median": (236, 246),    # the field must read as creamy white, not grey rock
        "rough_range": (52, 88),      # satin-honed
        "max_chroma": 26,
        "normal_std_max": 5.0,
    },
}


# ---------------------------------------------------------------------------
# Toroidal (tile-periodic) primitives
# ---------------------------------------------------------------------------
def smoothstep(edge0, edge1, x):
    t = np.clip((x - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def spectral_noise(size, seed, beta=1.6, band=(1, None)):
    """Band-limited 1/k^beta noise, exactly periodic over the tile.

    White noise is filtered in the 2-D Fourier domain; the DFT basis is periodic on
    the tile, so the inverse transform is too. `band` = (low, high) integer wave
    cycles per tile (high=None -> Nyquist); out-of-band energy is smoothly tapered.
    """
    rng = np.random.default_rng(seed)
    spectrum = np.fft.fft2(rng.standard_normal((size, size)))
    k = np.fft.fftfreq(size) * size                      # integer cycle counts
    kx, ky = np.meshgrid(k, k)
    radius = np.sqrt(kx * kx + ky * ky)
    radius[0, 0] = 1.0
    low, high = band
    high = size * 0.5 if high is None else high
    window = smoothstep(low - 0.5, low + 0.5, radius) * (1.0 - smoothstep(high * 0.7, high, radius))
    amplitude = radius ** (-beta) * window
    amplitude[0, 0] = 0.0                               # drop DC
    field = np.real(np.fft.ifft2(spectrum * amplitude))
    field -= field.mean()
    field /= field.std() + 1e-9
    return field


def unit_grid(size):
    """Pixel-centre coordinates in [0, 1) for both axes (u along columns, v along rows)."""
    coord = (np.arange(size) + 0.5) / size
    return np.meshgrid(coord, coord)


def normal_map(height, target_std):
    """OpenGL/glTF (+Y up) tangent-space normal map centred on (128, 128, 255).

    Gradients use wrap-around differences so the normal map tiles with the height.
    `target_std` is the wanted standard deviation (in 0..255 levels) of the R channel.
    """
    dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5
    dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5
    strength = (target_std / 127.5) / (dx.std() + 1e-9)
    nx = -dx * strength                       # +U slope -> normal leans towards -X
    ny = dy * strength                        # image rows run "down" (=-V), hence +d/drow
    nz = np.ones_like(height)
    norm = np.sqrt(nx * nx + ny * ny + nz * nz)
    rgb = np.stack([nx / norm, ny / norm, nz / norm], axis=-1) * 0.5 + 0.5
    return np.rint(rgb * 255.0).astype(np.uint8)


def to_uint8(channels):
    return np.clip(np.rint(channels), 0.0, 255.0).astype(np.uint8)


def as_gray(arr):
    """Collapse an (H, W) or (H, W, 3) array to a float luminance plane."""
    arr = np.asarray(arr, dtype=np.float64)
    return arr if arr.ndim == 2 else arr.mean(axis=2)


# ---------------------------------------------------------------------------
# Material recipes
# ---------------------------------------------------------------------------
def build_limestone(size):
    """Honed Pale Architectural Limestone: soft clouding + fine mineral grain, matte.

    Grain is band-limited to features of >= 4 px so it survives JPEG and the GLB's
    512 px downscale cleanly instead of turning into compression ringing. Colours sit
    2 levels inside the 216..238 brief so JPEG ringing cannot leave the range.
    """
    fine = (48, size // 4)
    cloud = spectral_noise(size, 1101, beta=1.6, band=(2, 8))
    mottle = spectral_noise(size, 1102, beta=1.3, band=(10, 48))
    grain = spectral_noise(size, 1103, beta=0.6, band=fine)
    shell = smoothstep(1.7, 2.8, spectral_noise(size, 1104, beta=1.0, band=(16, 72)))
    pore = smoothstep(2.0, 3.3, spectral_noise(size, 1105, beta=0.5, band=(32, size // 4)))

    light = np.array([236.0, 233.0, 228.0])    # warm-neutral (blue keeps a 2-level JPEG chroma margin)
    dark = np.array([219.0, 218.0, 218.0])
    tone = 0.55 + 0.14 * cloud + 0.07 * mottle + 0.05 * grain + 0.04 * shell - 0.08 * pore
    diff = dark + (light - dark) * np.clip(tone, 0.0, 1.0)[..., None]

    rough = 190.0 + 5.0 * spectral_noise(size, 1106, beta=1.4, band=(2, 32))
    rough += 4.0 * spectral_noise(size, 1107, beta=0.6, band=fine) - 5.0 * pore
    rough = np.clip(rough, 173.0, 207.0)

    height = grain + 0.5 * mottle - 0.8 * pore
    return {"diff": to_uint8(diff), "rough": to_uint8(rough), "nor": normal_map(height, 4.5)}


def _vein_system(size, seed, wave, warp_amt, width, peak, haze, mask_edges):
    """Soft, feathery vein bands from an integer plane wave, gently domain-warped.

    A coherent periodic displacement bends the whole field (graceful Calacatta sweep),
    a faint wiggle plus mid-frequency feathering keep the edges wispy rather than
    inked. Returns (vein, mask): diffuse ridge+halo profile (0..~1) and a low-frequency
    fade mask that lets veins appear and dissolve along their length.
    """
    uu, vv = unit_grid(size)
    wx = spectral_noise(size, seed, beta=2.0, band=(1, 3))
    wy = spectral_noise(size, seed + 1, beta=2.0, band=(1, 3))
    wiggle = spectral_noise(size, seed + 2, beta=1.6, band=(4, 16))
    mask = smoothstep(*mask_edges, spectral_noise(size, seed + 3, beta=1.8, band=(1, 4)))
    width_mod = 0.7 + 0.6 * smoothstep(-1.0, 1.0, spectral_noise(size, seed + 4, beta=1.6, band=(2, 8)))
    feather = 1.0 + 0.35 * spectral_noise(size, seed + 5, beta=1.5, band=(8, 32))
    phase = TWO_PI * (wave[0] * (uu + warp_amt * wx) + wave[1] * (vv + warp_amt * wy)) + 0.25 * wiggle
    dist = np.abs(np.sin(phase)) * feather          # 0 on the vein core, ~1 midway between veins
    core = np.exp(-((dist / (width * width_mod)) ** 2)) * peak
    halo = np.exp(-((dist / (width * 1.6)) ** 2)) * haze   # confined haze: ~0 at the midpoint
    return (core + halo) * mask, mask


def build_marble(size):
    """Calacatta Soft-Veined White Marble: creamy field, few low-contrast wispy veins."""
    cloud = spectral_noise(size, 2201, beta=1.6, band=(1, 5))
    cream_light = np.array([244.0, 242.0, 239.0])
    cream_dark = np.array([242.0, 240.0, 238.5])
    base = cream_dark + (cream_light - cream_dark) * np.clip(0.5 + 0.22 * cloud, 0.0, 1.0)[..., None]

    vein_a, _ = _vein_system(size, 2210, (2, 1), 0.022, 0.34, 0.80, 0.20, (-0.9, 0.7))   # bold, soft
    vein_b, _ = _vein_system(size, 2220, (3, -1), 0.028, 0.18, 0.50, 0.10, (0.2, 1.5))    # fine, sparse
    alpha = np.clip(vein_a + vein_b, 0.0, 1.0)

    vein_dark = np.array([202.0, 198.0, 196.0])   # warm grey
    vein_light = np.array([213.0, 206.0, 195.0])  # champagne
    vein_tone = np.clip(0.5 + 0.35 * spectral_noise(size, 2230, beta=1.5, band=(2, 16)), 0.0, 1.0)
    vein = vein_dark + (vein_light - vein_dark) * vein_tone[..., None]
    diff = base * (1.0 - alpha[..., None]) + vein * alpha[..., None]

    rough = 58.0 + 4.0 * spectral_noise(size, 2231, beta=1.4, band=(2, 24))
    rough += 24.0 * alpha + 2.0 * spectral_noise(size, 2232, beta=0.6, band=(32, size // 4))
    rough = np.clip(rough, 55.0, 85.0)

    height = 0.5 * cloud - 0.6 * vein_a - 0.2 * vein_b
    return {"diff": to_uint8(diff), "rough": to_uint8(rough), "nor": normal_map(height, 1.6)}


BUILDERS = {"granite": build_limestone, "marble": build_marble}


# ---------------------------------------------------------------------------
# Output + acceptance verification
# ---------------------------------------------------------------------------
def write_set(out_dir, slot, maps, size):
    slot_dir = os.path.join(out_dir, slot)
    os.makedirs(slot_dir, exist_ok=True)
    paths = {}
    for name in MAP_NAMES:
        paths[name] = os.path.join(slot_dir, f"{name}.jpg")
        Image.fromarray(maps[name]).save(paths[name], "JPEG", quality=JPEG_QUALITY, subsampling=0, optimize=True)
        kb = os.path.getsize(paths[name]) / 1024.0
        print(f"  wrote {os.path.relpath(paths[name], ROOT)}  ({size}x{size}, {kb:.0f} KB)")
    return paths


def edge_ratios(gray, near=64):
    """Tile-edge discontinuity of `gray`, scored against interior neighbours.

    Returns (wrap / adjacent-pixel, wrap / 8-px-JPEG-block-edge), each measured LOCALLY
    (same rows/columns, within `near` pixels of the edge) so sparse features such as
    veins cannot skew the comparison; a seamless texture scores ~1.0 and a real seam
    several times higher. On decoded JPEGs only the block-edge score is meaningful:
    the wrap edge is itself a block boundary, while most adjacent pairs sit inside a
    block where quantisation error is continuous.
    """
    dh = np.abs(gray - np.roll(gray, 1, axis=1))      # dh[:, x] = |g[x] - g[x-1]|; dh[:, 0] = wrap edge
    dv = np.abs(gray - np.roll(gray, 1, axis=0))
    wrap = dh[:, 0].mean() + dv[0, :].mean()
    adjacent = 0.5 * (dh[:, 1:near + 1].mean() + dh[:, -near:].mean())
    adjacent += 0.5 * (dv[1:near + 1, :].mean() + dv[-near:, :].mean())
    block = np.concatenate([dh[:, 8:near + 1:8], dh[:, -near::8]], axis=1).mean()
    block += np.concatenate([dv[8:near + 1:8, :], dv[-near::8, :]], axis=0).mean()
    return float(wrap / (adjacent + 1e-9)), float(wrap / (block + 1e-9))


def grid_line_dip(gray):
    """Largest local dip in column/row means (dark grout lines show up as a big dip)."""
    dips = []
    for profile in (gray.mean(axis=0), gray.mean(axis=1)):
        neighbour = 0.5 * (np.roll(profile, 1) + np.roll(profile, -1))
        dips.append(float(np.abs(profile - neighbour).max()))
    return max(dips)


def tolerant(bounds):
    """Widen a (min, max) acceptance range by the JPEG tolerance."""
    return bounds[0] - JPEG_TOLERANCE, bounds[1] + JPEG_TOLERANCE


def verify_set(slot, paths, size, spec, errors):
    print(f"\n[{slot}] {spec['label']}")
    imgs = {}
    for name in MAP_NAMES:
        if not os.path.exists(paths[name]):
            errors.append(f"{slot}/{name}.jpg is missing")
            return
        imgs[name] = np.asarray(Image.open(paths[name]).convert("RGB"), dtype=np.float64)

    for name, img in imgs.items():
        if img.shape[:2] != (size, size):
            errors.append(f"{slot}/{name}.jpg is {img.shape[1]}x{img.shape[0]}, expected {size}x{size}")

    diff, rough, nor = imgs["diff"], imgs["rough"], imgs["nor"]
    lo, hi = tolerant(spec["diff_range"])
    chroma = (diff.max(axis=2) - diff.min(axis=2)).max()
    print(f"  diff   min={diff.min(axis=(0, 1)).round(1)} max={diff.max(axis=(0, 1)).round(1)} "
          f"median={np.median(diff, axis=(0, 1)).round(1)} max chroma spread={chroma:.1f}")
    if diff.min() < lo or diff.max() > hi:
        errors.append(f"{slot}/diff.jpg values {diff.min():.0f}..{diff.max():.0f} outside {lo}..{hi}")
    if chroma > spec["max_chroma"]:
        errors.append(f"{slot}/diff.jpg chroma spread {chroma:.1f} > {spec['max_chroma']} (rusty/orange blotches?)")
    if spec["diff_median"]:
        mlo, mhi = spec["diff_median"]
        med = np.median(diff, axis=(0, 1))
        if med.min() < mlo or med.max() > mhi:
            errors.append(f"{slot}/diff.jpg median {med.round(1)} outside creamy base {mlo}..{mhi}")

    rlo, rhi = tolerant(spec["rough_range"])
    print(f"  rough  min={rough.min():.0f} max={rough.max():.0f} mean={rough.mean(axis=(0, 1)).round(1)}")
    if rough.min() < rlo or rough.max() > rhi:
        errors.append(f"{slot}/rough.jpg values {rough.min():.0f}..{rough.max():.0f} outside {rlo}..{rhi}")

    nor_mean, nor_std = nor.mean(axis=(0, 1)), nor.std(axis=(0, 1))
    print(f"  nor    mean={nor_mean.round(2)} std={nor_std.round(2)} (target centre 128,128,255)")
    if abs(nor_mean[0] - 128) > 2 or abs(nor_mean[1] - 128) > 2 or nor_mean[2] < 248:
        errors.append(f"{slot}/nor.jpg not centred on (128,128,255): {nor_mean.round(2)}")
    if max(nor_std[0], nor_std[1]) > spec["normal_std_max"]:
        errors.append(f"{slot}/nor.jpg deviation too strong: std={nor_std.round(2)}")

    for name, img in imgs.items():
        gray = as_gray(img)
        _, block = edge_ratios(gray)
        dip = grid_line_dip(gray)
        print(f"  seam   {name}: wrap/block-edge={block:.3f}  max grid-line dip={dip:.2f} levels")
        if block > SEAM_RATIO_MAX:
            errors.append(f"{slot}/{name}.jpg shows a tile seam (wrap/block-edge {block:.2f})")
        if dip > 1.5:
            errors.append(f"{slot}/{name}.jpg shows grid-line darkening (dip {dip:.2f})")


def write_previews(preview_dir, slot, paths):
    os.makedirs(preview_dir, exist_ok=True)
    tiles = []
    for name in MAP_NAMES:
        arr = np.asarray(Image.open(paths[name]).convert("RGB"))
        tiles.append(np.tile(arr, (2, 2, 1)))
    out = os.path.join(preview_dir, f"{slot}_tile2x2_diff_rough_nor.png")
    Image.fromarray(np.concatenate(tiles, axis=1)).save(out)
    print(f"  preview {out}")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--size", type=int, default=1024, help="texture resolution (default 1024)")
    parser.add_argument("--out-dir", default=DEFAULT_OUT_DIR, help="texture root (default assets/textures)")
    parser.add_argument("--check", action="store_true", help="only verify existing files, do not generate")
    parser.add_argument("--preview", metavar="DIR", help="also write 2x2 tiling previews into DIR")
    args = parser.parse_args()

    errors = []
    for slot, spec in SPECS.items():
        paths = {name: os.path.join(args.out_dir, slot, f"{name}.jpg") for name in MAP_NAMES}
        if not args.check:
            maps = BUILDERS[slot](args.size)
            pre = {name: edge_ratios(as_gray(maps[name]))[0] for name in MAP_NAMES}
            print(f"\n[{slot}] pre-encode wrap/adjacent seam ratio: " + ", ".join(f"{n}={r:.3f}" for n, r in pre.items()))
            errors.extend(f"{slot}/{n} is not tile-periodic before encoding (ratio {r:.2f})" for n, r in pre.items() if r > SEAM_RATIO_MAX)
            write_set(args.out_dir, slot, maps, args.size)
        verify_set(slot, paths, args.size, spec, errors)
        if args.preview and not args.check:
            write_previews(args.preview, slot, paths)

    if errors:
        print("\nTEXTURE CHECK FAILED:")
        for err in errors:
            print(f"  - {err}")
        sys.exit(1)
    print("\nALL TEXTURE CHECKS PASSED.")


if __name__ == "__main__":
    main()
