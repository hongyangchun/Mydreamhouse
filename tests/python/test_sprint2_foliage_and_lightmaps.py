import json
import os
import pathlib
import struct
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "blender"))

import bake_lightmaps  # noqa: E402
import gen_foliage_textures  # noqa: E402
import scene_spec  # noqa: E402


def _read_png_ihdr(path: pathlib.Path) -> tuple[int, int, int]:
    """Return (width, height, color_type) from a PNG file header using stdlib only."""
    with path.open("rb") as fh:
        sig = fh.read(8)
        assert sig == b"\x89PNG\r\n\x1a\n", f"Not a PNG file: {path}"
        _length = struct.unpack(">I", fh.read(4))[0]
        chunk_type = fh.read(4)
        assert chunk_type == b"IHDR", f"Missing IHDR chunk: {path}"
        data = fh.read(13)
        width, height, _bit_depth, color_type = struct.unpack(">IIBB", data[:10])
        return width, height, color_type


class TestSprint2FoliageTextures(unittest.TestCase):
    def test_1k_species_and_paths_contract(self):
        self.assertEqual(gen_foliage_textures.FOLIAGE_TEX_SIZE, 1024)
        self.assertEqual(
            set(gen_foliage_textures.FOLIAGE_SPECIES),
            {"broadleaf", "pine", "maple", "bamboo", "cherry", "wisteria"},
        )
        paths = gen_foliage_textures.foliage_texture_paths("/tmp/test_foliage")
        for species in gen_foliage_textures.FOLIAGE_SPECIES:
            self.assertIn(species, paths)
            self.assertTrue(paths[species]["diff"].endswith(f"foliage_{species}_1k.png"))
            self.assertTrue(paths[species]["nor"].endswith(f"foliage_{species}_1k_nor.png"))

    def test_generated_1k_pngs_on_disk_when_present(self):
        foliage_dir = pathlib.Path(scene_spec.FOLIAGE_DIR)
        if not foliage_dir.exists():
            self.skipTest("Local foliage texture cache not populated in CI")
        paths = gen_foliage_textures.foliage_texture_paths(str(foliage_dir))
        found = 0
        for species, pair in paths.items():
            diff_p = pathlib.Path(pair["diff"])
            nor_p = pathlib.Path(pair["nor"])
            if not diff_p.exists():
                continue
            found += 1
            dw, dh, d_ctype = _read_png_ihdr(diff_p)
            self.assertEqual((dw, dh), (1024, 1024), f"{species} diffuse must be 1024x1024")
            self.assertEqual(d_ctype, 6, f"{species} diffuse must be RGBA (color_type=6)")
            self.assertTrue(nor_p.exists(), f"Missing normal map for {species}")
            nw, nh, _ = _read_png_ihdr(nor_p)
            self.assertEqual((nw, nh), (1024, 1024), f"{species} normal must be 1024x1024")
        if found > 0:
            self.assertEqual(found, len(gen_foliage_textures.FOLIAGE_SPECIES))


class TestSprint2LightmapPartitionAndPacking(unittest.TestCase):
    def test_atlas_partition_inclusions(self):
        self.assertEqual(bake_lightmaps.classify_lightmap_atlas("Wall_NorthExt", "Ground_Floor", 0.36), "lm_arch_1f")
        self.assertEqual(bake_lightmaps.classify_lightmap_atlas("Wall2_South", "Second_Floor", 4.05), "lm_arch_2f")
        self.assertEqual(bake_lightmaps.classify_lightmap_atlas("Living_Sofa", "Interior_Furniture", 0.36), "lm_interior_1f")
        self.assertEqual(bake_lightmaps.classify_lightmap_atlas("Master2F_Bed", "Interior_Furniture", 4.05), "lm_arch_2f")
        self.assertEqual(bake_lightmaps.classify_lightmap_atlas("Courtyard_Walkway", "Courtyard_Bridge", 0.0), "lm_courtyard")
        self.assertEqual(bake_lightmaps.classify_lightmap_atlas("Pavilion_Deck", "Pavilion", 0.1), "lm_courtyard")
        self.assertEqual(bake_lightmaps.classify_lightmap_atlas("Treehouse_Deck", "Treehouse", 3.85), "lm_courtyard")

    def test_atlas_partition_strict_exclusions(self):
        excluded_cases = [
            ("Style_Jiangnan_Eave", "Style_Jiangnan", 3.0, False, False),
            ("Style_Nordic_Cladding", "Style_Nordic", 3.0, False, False),
            ("Style_Tuscan_Shutters", "Style_Tuscan", 3.0, False, False),
            ("Style_Concrete_Frame", "Style_Concrete", 3.0, False, False),
            ("Roof_Jiangnan_Slope", "Roof_Jiangnan", 7.5, False, False),
            ("Roof_Aman_Main", "Roof_Aman", 7.5, False, False),
            ("Roof_Modern_Slab", "Roof_Modern", 7.5, False, False),
            ("Door_Living_Slider", "Doors_Interactive", 0.36, False, False),
            ("Water_Natural", "Water", -1.15, False, False),
            ("Waterfowl_Duck_0", "Water", -1.15, False, False),
            ("Lake_Boat_Root", "Water", -1.1, False, False),
            ("Forest_broadleaf_a_0", "Forest", 0.0, False, False),
            ("Courtyard_CherryTree", "Courtyard_Bridge", 0.0, False, False),
            ("EastArbor_Wisteria_Blossoms", "Courtyard_Bridge", 2.6, False, False),
            ("Treehouse_AncientTree", "Treehouse", 0.0, False, False),
            ("WinGlass_South_0", "Ground_Floor", 1.2, False, False),
            ("Shared_Rock_01", "Courtyard_Bridge", 0.0, True, False),
            ("PureGlassPane", "Ground_Floor", 1.2, False, True),
            ("Collider_Stair2F_Flight1", "Colliders_Walkable", 1.0, False, False),
            ("Terrain_Main", "Terrain", 0.0, False, False),
        ]
        for args in excluded_cases:
            self.assertIsNone(bake_lightmaps.classify_lightmap_atlas(*args), f"Should exclude {args[0]} in {args[1]}")

    def test_deterministic_non_overlapping_uv2_packing(self):
        rects = [(4.2, 2.8), (1.5, 3.1), (6.0, 1.2), (0.8, 0.8), (2.4, 2.4), (3.0, 1.8), (0.5, 2.2), (1.1, 0.9)]
        margin = 5.0 / 1536.0
        scale_a, pack_a = bake_lightmaps.pack_rects_normalized(rects, margin)
        scale_b, pack_b = bake_lightmaps.pack_rects_normalized(rects, margin)
        self.assertEqual(scale_a, scale_b)
        self.assertEqual(pack_a, pack_b)
        self.assertGreater(scale_a, 0.0)
        self.assertEqual(len(pack_a), len(rects))

        boxes = list(pack_a.values())
        for x, y, rw, rh in boxes:
            self.assertGreaterEqual(x, margin - 1e-7)
            self.assertGreaterEqual(y, margin - 1e-7)
            self.assertLessEqual(x + rw, 1.0 - margin + 1e-7)
            self.assertLessEqual(y + rh, 1.0 - margin + 1e-7)

        for i in range(len(boxes)):
            ax, ay, aw, ah = boxes[i]
            for j in range(i + 1, len(boxes)):
                bx, by, bw, bh = boxes[j]
                sep_x = (ax + aw + margin - 1e-7 <= bx) or (bx + bw + margin - 1e-7 <= ax)
                sep_y = (ay + ah + margin - 1e-7 <= by) or (by + bh + margin - 1e-7 <= ay)
                self.assertTrue(sep_x or sep_y, f"Overlapping UV2 islands {i} and {j}: {boxes[i]} vs {boxes[j]}")

    def test_manifest_schema_validation_and_committed_assets(self):
        bad_manifest = {"uvChannel": 0, "flipY": True, "encoding": "raw", "atlases": {}}
        self.assertGreaterEqual(len(bake_lightmaps.validate_lightmap_manifest(bad_manifest)), 3)

        manifest_path = pathlib.Path(bake_lightmaps.LIGHTMAP_MANIFEST_PATH)
        if not manifest_path.exists():
            self.skipTest("Lightmap manifest not generated yet")
        with manifest_path.open("r", encoding="utf-8") as fh:
            manifest = json.load(fh)
        errs = bake_lightmaps.validate_lightmap_manifest(manifest)
        self.assertEqual(errs, [], f"Lightmap manifest errors: {errs}")
        self.assertEqual(set(manifest["atlases"].keys()), set(bake_lightmaps.ATLAS_SPECS.keys()))
        lm_dir = manifest_path.parent
        for atlas_id, cfg in manifest["atlases"].items():
            for preset in bake_lightmaps.LIGHTMAP_PRESETS:
                webp_path = lm_dir / cfg[preset]["file"]
                self.assertTrue(webp_path.exists(), f"Missing baked lightmap: {webp_path}")
                size_bytes = webp_path.stat().st_size
                self.assertGreater(size_bytes, 1024, f"Lightmap too small: {webp_path}")
                self.assertLess(size_bytes, 25 * 1024 * 1024, f"Lightmap exceeds 25 MiB limit: {webp_path}")


if __name__ == "__main__":
    unittest.main()
