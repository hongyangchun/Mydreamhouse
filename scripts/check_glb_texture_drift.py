"""Compare textures embedded in the deployed GLB against freshly fetched Blender source textures.

Pure stdlib + ffmpeg. For every GLB image we downscale to 16x16 and look for the
nearest source texture; a large best-match distance means the Poly Haven catalog
pick drifted since the GLB was exported (or the image is procedurally generated).
"""
import json
import os
import struct
import subprocess
import sys
import tempfile

ROOT = sys.argv[1]
GLB = os.path.join(ROOT, "web", "public", "models", "dream_house.glb")
SRC_DIRS = [os.path.join(ROOT, "assets", "textures"), os.path.join(ROOT, "web", "public", "textures")]
N = 16


def decode_small(path):
    out = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-vf", f"scale={N}:{N}:flags=area", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
                         capture_output=True, check=True).stdout
    if len(out) < N * N * 3:
        return None
    return list(out[: N * N * 3])


def mad(a, b):
    return sum(abs(x - y) for x, y in zip(a, b)) / len(a)


def main():
    with open(GLB, "rb") as fh:
        magic, ver, length = struct.unpack("<III", fh.read(12))
        jl, jt = struct.unpack("<II", fh.read(8))
        js = json.loads(fh.read(jl))
        bl, bt = struct.unpack("<II", fh.read(8))
        bin_chunk = fh.read(bl)
    assert magic == 0x46546C67

    sources = {}
    for d in SRC_DIRS:
        for dp, _, fns in os.walk(d):
            for fn in fns:
                if fn.lower().endswith((".jpg", ".png", ".webp")):
                    p = os.path.join(dp, fn)
                    if fn == "waternormals.png":
                        continue
                    try:
                        arr = decode_small(p)
                    except subprocess.CalledProcessError:
                        arr = None
                    if arr:
                        sources[os.path.relpath(p, ROOT)] = arr

    tmp = tempfile.mkdtemp()
    glb_imgs = []
    for i, img in enumerate(js["images"]):
        bv = js["bufferViews"][img["bufferView"]]
        data = bin_chunk[bv.get("byteOffset", 0): bv.get("byteOffset", 0) + bv["byteLength"]]
        ext = "webp" if "webp" in img.get("mimeType", "") else "png"
        p = os.path.join(tmp, f"img_{i:03d}.{ext}")
        with open(p, "wb") as f:
            f.write(data)
        glb_imgs.append((p, decode_small(p)))

    print(f"GLB images: {len(glb_imgs)}  source textures: {len(sources)}")
    best_for_img = {}
    for i, (p, arr) in enumerate(glb_imgs):
        ranked = sorted(((mad(arr, s), name) for name, s in sources.items()))
        best_for_img[i] = ranked[0]
        d, name = ranked[0]
        flag = "OK     " if d < 6 else ("DRIFT? " if d < 20 else "NOMATCH")
        print(f"  img[{i:3d}] {os.path.basename(p):12s} {len(open(p,'rb').read())/1024:7.0f} KB  best={name:45s} MAD={d:5.1f} {flag}  2nd={ranked[1][1].split('/')[-2]+'/'+os.path.basename(ranked[1][1])} ({ranked[1][0]:.1f})")

    print("\n=== Materials -> base color image -> best source match ===")
    tex = js["textures"]
    for m in js["materials"]:
        pbr = m.get("pbrMetallicRoughness", {})
        bct = pbr.get("baseColorTexture", {}).get("index")
        if bct is None:
            print(f"  {m['name']:28s} (no baseColor texture) factor={pbr.get('baseColorFactor')}")
            continue
        src = tex[bct].get("source")
        d, name = best_for_img.get(src, (None, None))
        flag = "OK" if d is not None and d < 6 else ("DRIFT?" if d is not None and d < 20 else "NOMATCH")
        print(f"  {m['name']:28s} img[{src:3d}] -> {name:45s} MAD={d:5.1f} {flag}")


if __name__ == "__main__":
    main()
