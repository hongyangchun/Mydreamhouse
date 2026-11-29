import json
import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
SPEC_PATH = ROOT / "shared" / "scene_spec.json"


class TestSharedSceneSpec(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with SPEC_PATH.open("r", encoding="utf-8") as f:
            cls.spec = json.load(f)

    def test_top_level_sections_present(self):
        for key in (
            "project",
            "coordinateSystem",
            "elevations",
            "collections",
            "landmarks",
            "waterGeometry",
            "gltfContract",
        ):
            self.assertIn(key, self.spec)

    def test_elevation_arithmetic_consistency(self):
        el = self.spec["elevations"]
        self.assertAlmostEqual(el["floor1Z"], el["groundZ"] + el["plinthH"], places=6)
        self.assertAlmostEqual(el["slab2Z"], el["floor1Z"] + el["wall1H"], places=6)
        self.assertAlmostEqual(el["floor2Z"], el["slab2Z"] + el["slab2T"], places=6)
        self.assertAlmostEqual(el["top2Z"], el["floor2Z"] + el["wall2H"], places=6)

    def test_collections_order_matches_keys(self):
        cols = self.spec["collections"]
        self.assertEqual(len(cols["order"]), 14)
        self.assertEqual(set(cols["order"]), set(cols["keys"].values()))

    def test_gltf_contract_has_no_obsolete_filters(self):
        skips = self.spec["gltfContract"]["colliderSkipNameSubstrings"]
        self.assertNotIn("Pit_Step_", skips)
        self.assertNotIn("HerbTuft", skips)
        self.assertIn("Stair_Tread", skips)


if __name__ == "__main__":
    unittest.main()
