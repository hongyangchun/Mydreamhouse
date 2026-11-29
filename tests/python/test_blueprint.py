import pathlib
import sys
import unittest
import xml.etree.ElementTree as ET

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "blender"))

import generate_blueprint  # noqa: E402
import scene_spec  # noqa: E402


class TestBlueprintGeneration(unittest.TestCase):
    def test_blueprint_svg_well_formed_and_matches_ssot(self):
        svg_text = generate_blueprint.build_blueprint_svg()
        root = ET.fromstring(svg_text)
        self.assertTrue(root.tag.endswith("svg"))
        self.assertIn(scene_spec.PROJECT_META["version"], svg_text)
        self.assertIn(scene_spec.PROJECT_META["name"], svg_text)
        self.assertIn(f"+{scene_spec.FLOOR1_Z:.3f}", svg_text)
        self.assertIn(f"+{scene_spec.FLOOR2_Z:.3f}", svg_text)
        self.assertIn(f"+{scene_spec.TOP2_Z:.3f}", svg_text)
        self.assertIn(f"+{scene_spec.CHIMNEY_TOP_Z:.3f}", svg_text)
        for panel in ("A · 一层建筑施工平面图", "B · 二层全通屋顶露台", "C · 场地总平面", "D · 南向建筑立面", "E · 建筑面积表"):
            self.assertIn(panel, svg_text)


if __name__ == "__main__":
    unittest.main()
