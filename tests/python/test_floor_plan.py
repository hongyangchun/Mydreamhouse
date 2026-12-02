import pathlib
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "blender"))

import floor_plan  # noqa: E402


class TestFloorPlanModule(unittest.TestCase):
    def test_validate_floor_plan_passes_all_invariants(self):
        self.assertEqual(floor_plan.validate_floor_plan(), [])

    def test_counts_match_architecture_inventory(self):
        self.assertEqual(len(floor_plan.walls()), 32)
        self.assertEqual(len(floor_plan.walls("1F")), 20)
        self.assertEqual(len(floor_plan.walls("2F")), 12)
        self.assertEqual(len(floor_plan.doors()), 19)
        self.assertEqual(len([d for d in floor_plan.doors() if not d.get("standalone")]), 18)
        self.assertEqual(len(floor_plan.rooms()), 27)
        self.assertEqual(len(floor_plan.rooms("1F")), 16)
        self.assertEqual(len(floor_plan.rooms("2F")), 11)

    def test_wall_helpers_and_openings_adaptation(self):
        north_sf = next(w for w in floor_plan.walls("1F") if w["id"] == "Wall_NorthSouthFacing")
        self.assertAlmostEqual(floor_plan.wall_length(north_sf), 14.8, places=6)
        self.assertAlmostEqual(floor_plan.wall_thickness(north_sf), 0.26, places=6)

        w2s = next(w for w in floor_plan.walls("2F") if w["id"] == "Wall2_South")
        self.assertAlmostEqual(floor_plan.wall_thickness(w2s), 0.22, places=6)

        adapted = floor_plan.blender_openings(north_sf)
        door_op = next(op for op in adapted if op["type"] == "door")
        self.assertTrue(door_op["leave_open"])
        self.assertEqual(door_op["mullions"], 0)
        self.assertNotIn("leaveOpen", door_op)

        segs = floor_plan.wall_solid_segments(north_sf)
        self.assertEqual(len(segs), 4)
        self.assertAlmostEqual(segs[0][0], 0.0, places=6)
        self.assertAlmostEqual(segs[-1][1], 14.8, places=6)

        rect = floor_plan.opening_world_rect(north_sf, north_sf["openings"][0])
        self.assertAlmostEqual(rect[0], -7.15, places=6)
        self.assertAlmostEqual(rect[2], -5.60, places=6)
        self.assertAlmostEqual(rect[3] - rect[1], 0.26, places=6)

        with self.assertRaises(ValueError):
            floor_plan.opening_world_rect(
                {"id": "diag", "level": "1F", "kind": "ext", "from": [0, 0], "to": [1, 1]},
                {"u0": 0.1, "u1": 0.5},
            )

    def test_polygon_and_door_geometry_helpers(self):
        sq = [[0.0, 0.0], [4.0, 0.0], [4.0, 3.0], [0.0, 3.0]]
        self.assertAlmostEqual(floor_plan.polygon_area(sq), 12.0, places=6)
        cx, cy = floor_plan.polygon_centroid(sq)
        self.assertAlmostEqual(cx, 2.0, places=6)
        self.assertAlmostEqual(cy, 1.5, places=6)
        self.assertTrue(floor_plan.point_in_polygon((1.0, 1.0), sq))
        self.assertFalse(floor_plan.point_in_polygon((5.0, 1.0), sq))

        sq2 = [[2.0, 1.0], [6.0, 1.0], [6.0, 4.0], [2.0, 4.0]]
        self.assertAlmostEqual(floor_plan.polygon_overlap_area(sq, sq2), 4.0, places=6)

        entry_l = next(d for d in floor_plan.doors("1F") if d["id"] == "Door_Entry_L")
        p0, p1 = floor_plan.door_leaf_segment(entry_l)
        self.assertAlmostEqual(p0[0], -13.0, places=6)
        self.assertAlmostEqual(p1[1], 12.7, places=6)
        hx, hy, rad, a0, a1 = floor_plan.door_swing_arc(entry_l)
        self.assertAlmostEqual(hx, -13.0, places=6)
        self.assertAlmostEqual(hy, 12.0, places=6)
        self.assertAlmostEqual(rad, 0.70, places=6)
        self.assertAlmostEqual(a0, 90.0, places=6)
        self.assertAlmostEqual(a1, 185.0, places=6)


if __name__ == "__main__":
    unittest.main()
