import ast
import json
import os
import sys
import unittest

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
BLENDER_DIR = os.path.join(ROOT, "blender")
SPEC_PATH = os.path.join(ROOT, "shared", "scene_spec.json")
if BLENDER_DIR not in sys.path:
    sys.path.insert(0, BLENDER_DIR)

import scene_spec  # noqa: E402


class _DummyObj:
    def __init__(self, name: str, min_z, hide_render: bool = False):
        self.name = name
        self.min_z = min_z
        self.hide_render = hide_render


class _DummyCollection:
    def __init__(self, objs):
        self.objects = list(objs)
        self.all_objects = list(objs)


class TestCutawayVisibilityHelpers(unittest.TestCase):
    def test_threshold_matches_shared_scene_spec(self):
        with open(SPEC_PATH, "r", encoding="utf-8") as fh:
            spec = json.load(fh)
        self.assertEqual(
            scene_spec.SECOND_FLOOR_MIN_Z,
            float(spec["gltfContract"]["secondFloorFurnitureMinY"]),
        )
        self.assertEqual(scene_spec.SECOND_FLOOR_MIN_Z, 3.7)

    def test_should_hide_in_1f_cutaway_classification(self):
        thresh = scene_spec.SECOND_FLOOR_MIN_Z
        for col_name in (
            "Doors_Interactive",
            "Water",
            "Interior_Furniture",
            "Style_Jiangnan",
            "Style_Nordic",
            "Style_Tuscan",
            "Style_Concrete",
        ):
            self.assertFalse(scene_spec.should_hide_in_1f_cutaway(col_name, 0.36))
            self.assertFalse(scene_spec.should_hide_in_1f_cutaway(col_name, thresh))
            self.assertFalse(scene_spec.should_hide_in_1f_cutaway(col_name, None))
            self.assertTrue(scene_spec.should_hide_in_1f_cutaway(col_name, 4.05))

        self.assertFalse(scene_spec.should_hide_in_1f_cutaway("Ground_Floor", 4.08))
        self.assertFalse(scene_spec.should_hide_in_1f_cutaway("Treehouse", 5.20))

    def test_hide_and_restore_cycle_preserves_prior_states(self):
        door_1f = _DummyObj("Door_Living_Slider", 0.36, hide_render=False)
        door_2f_glass = _DummyObj("Door_Master2F_South", 4.05, hide_render=False)
        door_2f_wood = _DummyObj("Door_Bed3_2F", 4.08, hide_render=False)
        water_1f = _DummyObj("Water_MirrorPool", -0.05, hide_render=False)
        onsen_water = _DummyObj("Onsen2F_Water", 4.53, hide_render=False)
        onsen_foam = _DummyObj("Onsen2F_Foam", 4.50, hide_render=False)
        furn_1f = _DummyObj("Living_Sofa", 0.36, hide_render=False)
        furn_2f = _DummyObj("Bed4_Master2F", 4.13, hide_render=False)
        style_1f = _DummyObj("StyleJN_Lattice_1F", 0.41, hide_render=False)
        style_2f = _DummyObj("StyleJN_Lattice_2F", 4.10, hide_render=False)
        style_inactive = _DummyObj("StyleND_OakFrames_2F", 4.005, hide_render=True)
        stair_2 = _DummyObj("Stair_Tread_18", 4.02, hide_render=False)
        treehouse_glass = _DummyObj("Treehouse_Glass_0", 4.78, hide_render=False)
        empty_helper = _DummyObj("Helper_Empty", None, hide_render=False)

        cols = {
            "Doors_Interactive": _DummyCollection([door_1f, door_2f_glass, door_2f_wood, empty_helper]),
            "Water": _DummyCollection([water_1f, onsen_water, onsen_foam]),
            "Interior_Furniture": _DummyCollection([furn_1f, furn_2f]),
            "Style_Jiangnan": _DummyCollection([style_1f, style_2f]),
            "Style_Nordic": _DummyCollection([style_inactive]),
            "Ground_Floor": _DummyCollection([stair_2]),
            "Treehouse": _DummyCollection([treehouse_glass]),
        }

        # second_visible=True hides nothing
        noop_saved = scene_spec.hide_second_floor_objects_for_cutaway(
            cols, lambda o: o.min_z, second_visible=True
        )
        self.assertEqual(noop_saved, {})
        self.assertFalse(door_2f_glass.hide_render)

        # second_visible=False hides only 2F objects in mixed-floor collections
        saved = scene_spec.hide_second_floor_objects_for_cutaway(
            cols, lambda o: o.min_z, second_visible=False
        )
        for obj in (door_2f_glass, door_2f_wood, onsen_water, onsen_foam, furn_2f, style_2f, style_inactive):
            self.assertTrue(obj.hide_render, obj.name)
        for obj in (door_1f, water_1f, furn_1f, style_1f, stair_2, treehouse_glass, empty_helper):
            self.assertFalse(obj.hide_render, obj.name)

        # Restore resets cutaway overrides while preserving pre-existing hide_render=True
        scene_spec.restore_object_render_visibility(saved)
        for obj in (door_2f_glass, door_2f_wood, onsen_water, onsen_foam, furn_2f, style_2f):
            self.assertFalse(obj.hide_render, obj.name)
        self.assertTrue(style_inactive.hide_render)

    def test_render_scripts_apply_and_restore_overrides_in_try_finally(self):
        for fname in ("render_stills.py", "render_video.py"):
            path = os.path.join(BLENDER_DIR, fname)
            with open(path, "r", encoding="utf-8") as fh:
                tree = ast.parse(fh.read(), filename=path)

            apply_calls = 0
            restore_in_finalbody = False
            for node in ast.walk(tree):
                if isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
                    if node.func.id == "apply_second_floor_cutaway_overrides":
                        apply_calls += 1
                if isinstance(node, ast.Try):
                    for sub in node.finalbody:
                        for call in ast.walk(sub):
                            if (
                                isinstance(call, ast.Call)
                                and isinstance(call.func, ast.Name)
                                and call.func.id == "restore_object_render_visibility"
                            ):
                                restore_in_finalbody = True

            self.assertEqual(apply_calls, 1, fname)
            self.assertTrue(restore_in_finalbody, fname)


if __name__ == "__main__":
    unittest.main()
