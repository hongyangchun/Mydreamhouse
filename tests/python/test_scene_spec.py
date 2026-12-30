import json
import os
import pathlib
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
SPEC_PATH = ROOT / "shared" / "scene_spec.json"
sys.path.insert(0, str(ROOT / "blender"))

import scene_spec  # noqa: E402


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
            "lighting",
            "waterGeometry",
            "gltfContract",
            "floorPlan",
        ):
            self.assertIn(key, self.spec)

    def test_lighting_ssot_sun_angles_and_practical_lights(self):
        lighting = self.spec["lighting"]
        for tod in ("morning", "afternoon", "sunset", "night"):
            self.assertIn(tod, lighting["sunDirections"])
            self.assertEqual(len(lighting["sunDirections"][tod]), 3)
        elev, rot_z = scene_spec.sun_vector_to_blender_angles(lighting["sunDirections"]["afternoon"])
        # Afternoon SW sun (~227 deg compass, ~47 deg elevation -> rot_z ~312.7 deg)
        self.assertAlmostEqual(elev, 47.04, places=1)
        self.assertAlmostEqual(rot_z, 312.71, places=1)
        ids = {p["id"] for p in lighting["webPracticalLights"]}
        for req in ("livingFireplace", "diningPendant", "studyCeiling", "onsen2F", "treehouseDesk"):
            self.assertIn(req, ids)

    def test_elevation_arithmetic_consistency(self):
        el = self.spec["elevations"]
        self.assertAlmostEqual(el["floor1Z"], el["groundZ"] + el["plinthH"], places=6)
        self.assertAlmostEqual(el["slab2Z"], el["floor1Z"] + el["wall1H"], places=6)
        self.assertAlmostEqual(el["floor2Z"], el["slab2Z"] + el["slab2T"], places=6)
        self.assertAlmostEqual(el["top2Z"], el["floor2Z"] + el["wall2H"], places=6)

    def test_collections_order_matches_keys(self):
        cols = self.spec["collections"]
        self.assertEqual(len(cols["order"]), 20)
        self.assertEqual(set(cols["order"]), set(cols["keys"].values()))
        for rname in (
            "Roof_Aman",
            "Roof_Modern",
            "Roof_Jiangnan",
            "Style_Jiangnan",
            "Style_Nordic",
            "Style_Tuscan",
            "Style_Concrete",
        ):
            self.assertIn(rname, cols["order"])
            self.assertIn(rname, self.spec["gltfContract"]["colliderSkipCollections"])

    def test_gltf_contract_has_no_obsolete_filters(self):
        skips = self.spec["gltfContract"]["colliderSkipNameSubstrings"]
        self.assertNotIn("Pit_Step_", skips)
        self.assertNotIn("HerbTuft", skips)
        self.assertNotIn("Swing_Rope", skips)
        self.assertNotIn("FirePit_Flame", skips)
        self.assertIn("Stair_Tread", skips)
        self.assertIn("Waterfowl_", skips)
        self.assertIn("Wisteria_", skips)
        self.assertIn("courtyardCherry", self.spec["landmarks"])
        self.assertIn("eastArbor", self.spec["landmarks"])
        self.assertNotIn("seFirePit", self.spec["landmarks"])


class TestBlenderSceneSpecModule(unittest.TestCase):
    def test_smoothstep_clamping_and_midpoint(self):
        self.assertEqual(scene_spec.smoothstep(0.0, 10.0, -5.0), 0.0)
        self.assertEqual(scene_spec.smoothstep(0.0, 10.0, 15.0), 1.0)
        self.assertAlmostEqual(scene_spec.smoothstep(0.0, 10.0, 5.0), 0.5, places=6)

    def test_water_math_functions(self):
        self.assertAlmostEqual(scene_spec.natural_shore_y(0.0), -15.8, places=6)
        w0 = scene_spec.art_lake_wobble(0.0)
        self.assertGreater(w0, 1.0)
        px, py = scene_spec.art_lake_point(0.0, 5.7, 7.1)
        self.assertAlmostEqual(px, -22.0 + 5.7 * w0, places=6)
        self.assertAlmostEqual(py, -6.8, places=6)

    def test_blender_to_three_axis_mapping(self):
        self.assertEqual(scene_spec.blender_to_three(1.0, 2.0, 3.0), (1.0, 3.0, -2.0))

    def test_resolve_asset_path_relative_and_legacy_fallback(self):
        rel_resolved = scene_spec.resolve_asset_path("textures/plaster/diff.jpg")
        self.assertEqual(
            rel_resolved,
            os.path.join(scene_spec.ASSETS_DIR, "textures", "plaster", "diff.jpg"),
        )
        legacy_abs = "/nonexistent/clone/assets/textures/plaster/diff.jpg"
        self.assertEqual(
            scene_spec.resolve_asset_path(legacy_abs),
            os.path.join(scene_spec.ASSETS_DIR, "textures", "plaster", "diff.jpg"),
        )
        self.assertEqual(scene_spec.resolve_asset_path(""), "")


if __name__ == "__main__":
    unittest.main()
