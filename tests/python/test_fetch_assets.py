import os
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BLENDER_DIR = os.path.join(ROOT, "blender")
if BLENDER_DIR not in sys.path:
    sys.path.insert(0, BLENDER_DIR)

import fetch_assets  # noqa: E402


class TestFetchAssets(unittest.TestCase):
    def test_hero_slots_prefer_2k_and_fall_back_to_1k(self):
        self.assertIn("plaster", fetch_assets.HERO_2K_SLOTS)
        self.assertIn("roof_tile", fetch_assets.HERO_2K_SLOTS)
        self.assertIn("stone_path", fetch_assets.HERO_2K_SLOTS)

        entry_with_2k = {"1k": {"jpg": {"url": "u1"}}, "2k": {"jpg": {"url": "u2"}}}
        res, fmt = fetch_assets._pick_resolution_entry(entry_with_2k, "2k")
        self.assertEqual(res, "2k")
        self.assertEqual(fmt["jpg"]["url"], "u2")

        entry_1k_only = {"1k": {"jpg": {"url": "u1"}}}
        res_fb, fmt_fb = fetch_assets._pick_resolution_entry(entry_1k_only, "2k")
        self.assertEqual(res_fb, "1k")
        self.assertEqual(fmt_fb["jpg"]["url"], "u1")

    def test_texture_map_specs_include_optional_ao_slot(self):
        kinds = [spec[0] for spec in fetch_assets.TEXTURE_MAP_SPECS]
        self.assertEqual(kinds, ["diff", "rough", "nor", "ao"])


if __name__ == "__main__":
    unittest.main()
