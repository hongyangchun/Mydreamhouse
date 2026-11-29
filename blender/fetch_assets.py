"""
Download real CC0 1K/2K PBR textures (Diffuse, Normal, Roughness) and 3 HDRI skies
from Poly Haven's public API (https://api.polyhaven.com) using curl --compressed --retry 3,
plus generate a seamless 512x512 water normal map PNG for Three.js Water shader.
"""
import os
import json
import math
import zlib
import struct
import subprocess
from concurrent.futures import ThreadPoolExecutor

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_DIR = os.path.dirname(SCRIPT_DIR)
TEX_DIR = os.path.join(PROJECT_DIR, "assets", "textures")
HDRI_DIR = os.path.join(PROJECT_DIR, "assets", "hdri")
WEB_HDRI_DIR = os.path.join(PROJECT_DIR, "web", "public", "hdri")
WEB_TEX_DIR = os.path.join(PROJECT_DIR, "web", "public", "textures")


def fetch_json(url: str) -> dict:
    out = subprocess.check_output(
        ["curl", "-fsSL", "--compressed", "--retry", "3", "--max-time", "30", "-A", "DreamHouseBuilder/2.0", url]
    )
    return json.loads(out.decode("utf-8"))


def download_file(url: str, dst: str):
    if os.path.exists(dst) and os.path.getsize(dst) > 1000:
        return
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    tmp = dst + ".part"
    subprocess.run(
        ["curl", "-fsSL", "--retry", "3", "--max-time", "60", "-A", "DreamHouseBuilder/2.0", "-o", tmp, url],
        check=True,
    )
    os.replace(tmp, dst)


def pick_best_asset(catalog: dict, keywords: list, exclude: list = None) -> str:
    exclude = exclude or []
    best_id = None
    best_score = -1
    for aid, info in catalog.items():
        hay = (
            aid + " " + info.get("name", "") + " "
            + " ".join(info.get("tags", [])) + " "
            + " ".join(info.get("categories", []))
        ).lower()
        if any(ex in hay for ex in exclude):
            continue
        score = sum(3 if kw in aid.lower() else (2 if kw in hay else 0) for kw in keywords)
        if score > best_score:
            best_score = score
            best_id = aid
    return best_id


def download_texture_set(slot: str, asset_id: str, res: str = "1k"):
    files = fetch_json(f"https://api.polyhaven.com/files/{asset_id}")
    slot_dir = os.path.join(TEX_DIR, slot)
    os.makedirs(slot_dir, exist_ok=True)
    saved = {}

    map_candidates = {
        "diff": ["Diffuse", "diff", "col", "albedo"],
        "rough": ["Rough", "rough"],
        "nor": ["nor_gl", "nor_dx"],
    }
    for kind, keys in map_candidates.items():
        for k in keys:
            if k in files and res in files[k]:
                fmt_dict = files[k][res]
                fmt = "jpg" if "jpg" in fmt_dict else ("png" if "png" in fmt_dict else next(iter(fmt_dict.keys())))
                url = fmt_dict[fmt]["url"]
                dst = os.path.join(slot_dir, f"{kind}.{fmt}")
                download_file(url, dst)
                saved[kind] = dst
                break
    print(f"  [TEX] {slot:12s} <- {asset_id:28s} ({list(saved.keys())})", flush=True)
    return saved


def download_hdri(slot: str, asset_id: str, res: str = "2k"):
    files = fetch_json(f"https://api.polyhaven.com/files/{asset_id}")
    hdri_data = files.get("hdri", {})
    for target_res, dst_dir in ((res, HDRI_DIR), ("1k", WEB_HDRI_DIR)):
        rkey = target_res if target_res in hdri_data else next(iter(hdri_data.keys()))
        fmt_dict = hdri_data[rkey]
        fmt = "hdr" if "hdr" in fmt_dict else next(iter(fmt_dict.keys()))
        url = fmt_dict[fmt]["url"]
        dst = os.path.join(dst_dir, f"{slot}.{fmt}")
        download_file(url, dst)
    print(f"  [HDRI] {slot:11s} <- {asset_id}", flush=True)


def generate_water_normals_png(dst: str, size: int = 256):
    """Generate a seamless tileable tangent-space water ripple normal map PNG."""
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    # Multi-frequency periodic sine waves (guaranteed seamless on [0, 2pi])
    waves = [
        (2, 3, 0.35, 0.4),
        (-3, 2, 0.30, 1.2),
        (5, 4, 0.18, 2.1),
        (-4, 6, 0.16, 0.7),
        (7, -5, 0.10, 3.0),
        (9, 8, 0.07, 1.8),
        (-8, -9, 0.06, 2.5),
    ]
    rows = []
    two_pi = 2.0 * math.pi
    for y in range(size):
        v = (y / size) * two_pi
        row = bytearray([0])  # filter type 0
        for x in range(size):
            u = (x / size) * two_pi
            dhdu = 0.0
            dhdv = 0.0
            for kx, ky, amp, ph in waves:
                ang = kx * u + ky * v + ph
                c = math.cos(ang) * amp
                dhdu += kx * c
                dhdv += ky * c
            nx = -dhdu * 0.18
            ny = -dhdv * 0.18
            nz = 1.0
            inv = 1.0 / math.sqrt(nx * nx + ny * ny + nz * nz)
            r = int(max(0, min(255, (nx * inv * 0.5 + 0.5) * 255)))
            g = int(max(0, min(255, (ny * inv * 0.5 + 0.5) * 255)))
            b = int(max(0, min(255, (nz * inv * 0.5 + 0.5) * 255)))
            row.extend((r, g, b))
        rows.append(bytes(row))

    raw = b"".join(rows)

    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 6)) + chunk(b"IEND", b"")
    with open(dst, "wb") as f:
        f.write(png)
    print(f"  [GEN] Water normal map -> {dst} ({size}x{size})", flush=True)


def main():
    os.makedirs(TEX_DIR, exist_ok=True)
    os.makedirs(HDRI_DIR, exist_ok=True)
    os.makedirs(WEB_HDRI_DIR, exist_ok=True)
    os.makedirs(WEB_TEX_DIR, exist_ok=True)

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

    with ThreadPoolExecutor(max_workers=6) as ex:
        tex_futs = {slot: ex.submit(download_texture_set, slot, aid, "1k") for slot, aid in tex_picks.items() if aid}
        hdri_futs = {slot: ex.submit(download_hdri, slot, aid, "2k") for slot, aid in hdri_picks.items() if aid}
        for slot, fut in tex_futs.items():
            manifest["textures"][slot] = fut.result()
        for slot, fut in hdri_futs.items():
            fut.result()

    generate_water_normals_png(os.path.join(WEB_TEX_DIR, "waternormals.png"), size=256)

    manifest_path = os.path.join(TEX_DIR, "manifest.json")
    with open(manifest_path, "w") as f:
        json.dump(manifest, f, indent=2)
    print(f"Saved manifest: {manifest_path}", flush=True)


if __name__ == "__main__":
    main()
