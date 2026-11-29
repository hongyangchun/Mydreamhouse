import ast
import os
import sys
import unittest

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
BLENDER_DIR = os.path.join(ROOT, "blender")
if BLENDER_DIR not in sys.path:
    sys.path.insert(0, BLENDER_DIR)

import scene_spec  # noqa: E402


class VideoPipelineContractTest(unittest.TestCase):
    def test_video_shots_and_clips_consistency(self):
        self.assertEqual(scene_spec.VIDEO_FPS, 24)
        self.assertGreater(scene_spec.VIDEO_CROSSFADE_SEC, 0.0)
        self.assertEqual(len(scene_spec.VIDEO_SHOTS), 9)
        self.assertEqual(len(scene_spec.VIDEO_CLIPS), 6)

        shots_by_name = {s["name"]: s for s in scene_spec.VIDEO_SHOTS}
        self.assertEqual(len(shots_by_name), len(scene_spec.VIDEO_SHOTS))

        for clip in scene_spec.VIDEO_CLIPS:
            kind = clip["kind"]
            if kind == "wipe":
                for key in ("clay_shot", "color_shot"):
                    shot = shots_by_name[clip[key]]
                    self.assertEqual(shot["total_steps"], clip["frames"])
            elif kind == "single":
                shot = shots_by_name[clip["shot"]]
                self.assertEqual(shot["total_steps"], clip["frames"])
                self.assertEqual((shot["step_start"], shot["step_end"]), (0, clip["frames"] - 1))
            elif kind == "dissolve3":
                names = clip["shots"]
                self.assertEqual(len(names), 3)
                for nm in names:
                    self.assertEqual(shots_by_name[nm]["total_steps"], clip["frames"])
            else:
                self.fail(f"Unsupported clip kind: {kind}")

    def test_cutaway_dissolve_overlaps_match_ssot(self):
        shots_by_name = {s["name"]: s for s in scene_spec.VIDEO_SHOTS}
        on_s = shots_by_name["shot3_cutaway_on"]
        mid_s = shots_by_name["shot3_cutaway_2f"]
        low_s = shots_by_name["shot3_cutaway_1f"]

        off_a, off_b = scene_spec.VIDEO_CUTAWAY_OFFSETS_FRAMES
        dissolve = scene_spec.VIDEO_CUTAWAY_DISSOLVE_FRAMES

        self.assertEqual(on_s["step_start"], 0)
        self.assertEqual(mid_s["step_start"], off_a)
        self.assertEqual(low_s["step_start"], off_b)
        self.assertEqual(on_s["step_end"] - off_a + 1, dissolve)
        self.assertEqual(mid_s["step_end"] - off_b + 1, dissolve)
        self.assertEqual(low_s["step_end"], low_s["total_steps"] - 1)

    def test_crossfade_offsets_monotonic(self):
        durs = [scene_spec.frames_to_seconds(c["frames"]) for c in scene_spec.VIDEO_CLIPS]
        offsets = scene_spec.compute_crossfade_offsets(durs)
        self.assertEqual(len(offsets), len(durs) - 1)
        for prev, nxt in zip(offsets, offsets[1:]):
            self.assertGreater(nxt, prev)
        self.assertLess(offsets[-1], sum(durs))

    def test_video_cameras_defined_in_lighting_cameras(self):
        lc_path = os.path.join(BLENDER_DIR, "lighting_cameras.py")
        with open(lc_path, "r", encoding="utf-8") as fh:
            tree = ast.parse(fh.read(), filename=lc_path)

        cam_names = set()
        for node in ast.walk(tree):
            if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == "_animate_camera":
                if node.args and isinstance(node.args[0], ast.Constant) and isinstance(node.args[0].value, str):
                    cam_names.add(node.args[0].value)

        for shot in scene_spec.VIDEO_SHOTS:
            self.assertIn(shot["camera"], cam_names)


if __name__ == "__main__":
    unittest.main()
