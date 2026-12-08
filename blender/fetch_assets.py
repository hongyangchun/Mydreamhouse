"""
Download CC0 1K/2K PBR textures (Diffuse, Roughness, Normal, Ambient Occlusion)
and 3 HDRI skies from Poly Haven's public API, plus generate a seamless water
normal map PNG for Three.js Water shader.

Caching behavior:
- Existing files (> 1000 bytes) in `assets/textures/<slot>/` are reused offline
  without network traffic unless `--force` is passed.
- Hero architectural & landscape slots prefer 2K maps with automatic 1K fallback;
  secondary slots default to 1K.
- Dedicated `ao` maps are downloaded whenever published by Poly Haven and
  gracefully omitted when an asset does not provide one.
"""
import argparse
import json
import math
import os
import struct
import subprocess
import zlib
from concurrent.futures import ThreadPoolExecutor

from scene_spec import ASSETS_DIR, HDRI_DIR, TEX_DIR, TEX_MANIFEST, WEB_HDRI_DIR, WEB_TEX_DIR, ensure_script_dir

ensure_script_dir()
_CURL_BASE = ("curl", "-fsSL", "--retry", "3", "-A", "DreamHouseBuilder/2.0")

HERO_2K_SLOTS = frozenset(
    {
        "plaster",
        "roof_tile",
        "red_tile",
        "wood_oak",
        "wood_teak",
        "wood_dark",
        "stone_path",
        "granite",
        "grass",
        "marble",
        "rock",
    }
)

TEXTURE_MAP_SPECS = (
    ("diff", ("Diffuse", "diff", "col", "albedo"), True),
    ("rough", ("Rough", "rough"), False),
    ("nor", ("nor_gl", "nor_dx"), False),
    ("ao", ("AO", "ao"), False),
)


def fetch_json(url: str) -> dict:
    return json.loads(subprocess.check_output([*_CURL_BASE, "--compressed", "--max-time", "30", url]).decode("utf-8"))


def download_file(url: str, dst: str, force: bool = False):
    if not force and os.path.exists(dst) and os.path.getsize(dst) > 1000:
        return
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    tmp = dst + ".part"
    subprocess.run([*_CURL_BASE, "--connect-timeout", "20", "--max-time", "240", "-o", tmp, url], check=True)
    os.replace(tmp, dst)


def pick_best_asset(catalog: dict, keywords: list, exclude: list = None) -> str:
    exclude = exclude or []
    best_id, best_score = None, -1
    for aid, info in catalog.items():
        hay = " ".join((aid, info.get("name", ""), *info.get("tags", ()), *info.get("categories", ()))).lower()
        if any(ex in hay for ex in exclude):
            continue
        score = sum(3 if kw in aid.lower() else (2 if kw in hay else 0) for kw in keywords)
        if score > best_score:
            best_score, best_id = score, aid
    return best_id


def _pick_resolution_entry(map_entry: dict, preferred_res: str) -> tuple[str, dict] | tuple[None, None]:
    candidates = (preferred_res, "2k", "1k") if preferred_res == "2k" else (preferred_res, "1k")
    seen = set()
    for res in candidates:
        if res in seen:
            continue
        seen.add(res)
        if res in map_entry and isinstance(map_entry[res], dict):
            return res, map_entry[res]
    return None, None


def download_texture_set(slot: str, asset_id: str, res: str = "2k", data_res: str = "1k", force: bool = False):
    files = fetch_json(f"https://api.polyhaven.com/files/{asset_id}")
    slot_dir = os.path.join(TEX_DIR, slot)
    os.makedirs(slot_dir, exist_ok=True)
    saved = {}
    chosen_res = {}
    for kind, keys, is_color in TEXTURE_MAP_SPECS:
        preferred = res if is_color else data_res
        for k in keys:
            if k not in files or not isinstance(files[k], dict):
                continue
            picked_res, fmt_dict = _pick_resolution_entry(files[k], preferred)
            if not fmt_dict:
                continue
            fmt = "jpg" if "jpg" in fmt_dict else ("png" if "png" in fmt_dict else next(iter(fmt_dict)))
            dst = os.path.join(slot_dir, f"{kind}.{fmt}")
            download_file(fmt_dict[fmt]["url"], dst, force=force)
            saved[kind] = os.path.relpath(dst, ASSETS_DIR).replace(os.sep, "/")
            chosen_res[kind] = picked_res
            break
    summary = ", ".join(f"{k}:{chosen_res[k]}" for k in saved)
    print(f"  [TEX] {slot:12s} <- {asset_id:28s} ({summary})", flush=True)
    return saved


def download_hdri(slot: str, asset_id: str, res: str = "2k"):
    hdri_data = fetch_json(f"https://api.polyhaven.com/files/{asset_id}").get("hdri", {})
    for target_res, dst_dir in ((res, HDRI_DIR), ("1k", WEB_HDRI_DIR)):
        fmt_dict = hdri_data[target_res if target_res in hdri_data else next(iter(hdri_data))]
        fmt = "hdr" if "hdr" in fmt_dict else next(iter(fmt_dict))
        download_file(fmt_dict[fmt]["url"], os.path.join(dst_dir, f"{slot}.{fmt}"))
    print(f"  [HDRI] {slot:11s} <- {asset_id}", flush=True)


def generate_water_normals_png(dst: str, size: int = 256):
    """Generate a seamless tileable tangent-space water ripple normal map PNG."""
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    waves = ((2, 3, 0.35, 0.4), (-3, 2, 0.30, 1.2), (5, 4, 0.18, 2.1), (-4, 6, 0.16, 0.7), (7, -5, 0.10, 3.0), (9, 8, 0.07, 1.8), (-8, -9, 0.06, 2.5))
    rows, two_pi = [], 2.0 * math.pi
    for y in range(size):
        v, row = (y / size) * two_pi, bytearray([0])
        for x in range(size):
            u, dhdu, dhdv = (x / size) * two_pi, 0.0, 0.0
            for kx, ky, amp, ph in waves:
                c = math.cos(kx * u + ky * v + ph) * amp
                dhdu += kx * c
                dhdv += ky * c
            nx, ny = -dhdu * 0.18, -dhdv * 0.18
            inv = 1.0 / math.sqrt(nx * nx + ny * ny + 1.0)
            row.extend(int(max(0, min(255, (comp * inv * 0.5 + 0.5) * 255))) for comp in (nx, ny, 1.0))
        rows.append(bytes(row))

    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)
    with open(dst, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(b"".join(rows), 6)) + chunk(b"IEND", b""))
    print(f"  [GEN] Water normal map -> {dst} ({size}x{size})", flush=True)


def main():
    parser = argparse.ArgumentParser(description="Fetch Poly Haven 1K/2K PBR textures & HDRIs.")
    parser.add_argument("--force", action="store_true", help="Re-download existing cached texture files")
    args = parser.parse_args()

    for d in (TEX_DIR, HDRI_DIR, WEB_HDRI_DIR, WEB_TEX_DIR):
        os.makedirs(d, exist_ok=True)

    print("Querying Poly Haven catalogs...", flush=True)
    tex_cat = fetch_json("https://api.polyhaven.com/assets?t=textures")
    hdri_cat = fetch_json("https://api.polyhaven.com/assets?t=hdris")

    tex_queries = {
        "plaster":    (["plaster", "stucco", "white", "wall"], ["damaged", "peeling", "brick", "old"]),
        "roof_tile":  (["roof", "slate", "tile", "grey", "dark"], ["terracotta", "red", "damaged"]),
        "red_tile":   (["roof", "terracotta", "tile", "red", "clay"], ["damaged", "moss"]),
        "wood_oak":   (["wood", "plank", "floor", "oak", "parquet"], ["burnt", "rotten", "bark"]),
        "wood_teak":  (["wood", "plank", "deck", "weathered", "cedar"], ["painted", "white"]),
        "wood_dark":  (["wood", "walnut", "dark", "fine"], ["bark", "burnt"]),
        "stone_path": (["stone", "paving", "flagstone", "cobble", "slate"], ["brick", "sand"]),
        "granite":    (["granite", "concrete", "rock", "grey"], ["damaged", "graffiti"]),
        "grass":      (["grass", "lawn", "meadow", "green"], ["dry", "dead", "mud"]),
        "bark":       (["bark", "tree", "oak", "pine"], ["plank", "board"]),
        "asphalt":    (["asphalt", "road", "tarmac"], ["mud", "snow"]),
        "marble":     (["marble", "white", "stone", "polished"], ["tile", "brick"]),
        "fabric":     (["fabric", "linen", "woven", "cloth"], ["leather", "denim"]),
        "rock":       (["rock", "cliff", "boulder", "moss"], ["brick", "tile"]),
    }
    hdri_queries = {
        "afternoon": (["meadow", "sun", "clear", "park", "day", "blue", "sky"], ["night", "indoor", "studio", "snow", "sunset"]),
        "morning":   (["morning", "mist", "fog", "sunrise", "overcast", "lake"], ["night", "indoor", "studio"]),
        "sunset":    (["sunset", "golden", "evening", "sun", "lake", "meadow"], ["night", "indoor", "studio", "city"]),
    }

    tex_picks = {slot: pick_best_asset(tex_cat, kws, excl) for slot, (kws, excl) in tex_queries.items()}
    hdri_picks = {slot: pick_best_asset(hdri_cat, kws, excl) for slot, (kws, excl) in hdri_queries.items()}
    manifest = {"textures": {}, "hdris": hdri_picks}

    with ThreadPoolExecutor(max_workers=3) as ex:
        tex_futs = {
            slot: ex.submit(
                download_texture_set,
                slot,
                aid,
                "2k" if slot in HERO_2K_SLOTS else "1k",
                "1k",
                args.force,
            )
            for slot, aid in tex_picks.items()
            if aid
        }
        hdri_futs = [ex.submit(download_hdri, slot, aid, "2k") for slot, aid in hdri_picks.items() if aid]
        for slot, fut in tex_futs.items():
            manifest["textures"][slot] = fut.result()
        for fut in hdri_futs:
            fut.result()

    generate_water_normals_png(os.path.join(WEB_TEX_DIR, "waternormals.png"), size=256)
    with open(TEX_MANIFEST, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
    print(f"Saved manifest: {TEX_MANIFEST}", flush=True)


if __name__ == "__main__":
    main()
