"""Standalone S3 lightmap rebake runner operating on assets/dream_house.blend.

Replicates build_scene.py's exact modifier baking & deterministic UV2 packing so baked
atlases match the TEXCOORD_1 layout already embedded in web/public/models/dream_house.glb.

Usage:
  blender -b --python scripts/rebake_s3_lightmaps.py -- [--samples 48] [--quality 88]
"""
import os
import sys
import time
import bpy

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BLENDER_DIR = os.path.join(ROOT, "blender")
if BLENDER_DIR not in sys.path:
    sys.path.insert(0, BLENDER_DIR)

from scene_spec import BLEND_FILE  # noqa: E402
from build_scene import bake_modifiers_keep_instances  # noqa: E402
from bake_lightmaps import bake_all_lightmaps, pack_lightmap_uvs  # noqa: E402


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    samples = 48
    quality = 88
    if "--samples" in argv:
        samples = max(8, int(argv[argv.index("--samples") + 1]))
    if "--quality" in argv:
        quality = max(50, min(100, int(argv[argv.index("--quality") + 1])))

    t0 = time.time()
    bpy.ops.wm.open_mainfile(filepath=BLEND_FILE)
    for o in [o for o in bpy.data.objects if o.name.startswith("Src_") and o.location.z < -20.0]:
        bpy.data.objects.remove(o, do_unlink=True)
    bake_modifiers_keep_instances()
    buckets = pack_lightmap_uvs(tag_objects=True)
    bake_all_lightmaps(samples=samples, quality=quality, buckets=buckets)
    print(f"[S3 Rebake Done] elapsed={time.time() - t0:.1f}s")


if __name__ == "__main__":
    main()
