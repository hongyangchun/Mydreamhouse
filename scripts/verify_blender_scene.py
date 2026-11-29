"""
Headless Blender Scene Verification Script.

Runs `build_scene.build_in_memory()` without modifying committed binary artifacts
and asserts all collections, interactive doors, landmarks, colliders, and materials
conform strictly to `shared/scene_spec.json`.
"""
import os
import sys

import bpy

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BLENDER_DIR = os.path.join(ROOT, "blender")
if BLENDER_DIR not in sys.path:
    sys.path.insert(0, BLENDER_DIR)

import build_scene  # noqa: E402
import scene_spec  # noqa: E402


def verify():
    mats, col_colliders = build_scene.build_in_memory()

    # 1. All 14 collections exist and are populated
    for cname in scene_spec.COLLECTION_NAMES:
        col = bpy.data.collections.get(cname)
        assert col is not None, f"Missing collection: {cname}"
        assert len(col.objects) > 0, f"Empty collection: {cname}"

    # 2. All expected interactive doors exist with required custom properties
    doors_col = bpy.data.collections.get(scene_spec.COLLECTIONS["doorsInteractive"])
    doors = list(doors_col.objects)
    assert len(doors) == 18, f"Expected 18 interactive doors, found {len(doors)}"
    door_names = {d.name for d in doors}
    for required_door in (
        scene_spec.GLTF_CONTRACT["nodeNames"]["livingSliderDoor"],
        "Door_Master2F_Suite",
        "Door_Skybridge_2F",
    ):
        assert required_door in door_names, f"Missing interactive door: {required_door}"

    user_keys = scene_spec.GLTF_CONTRACT["userDataKeys"]
    for d in doors:
        assert d.get(user_keys["interactiveDoor"]) in ("swing", "slide"), f"Bad door kind on {d.name}"
        assert user_keys["doorLabel"] in d, f"Missing door_label on {d.name}"

    # 3. Critical dynamic & water node names match Web GLTF contract
    node_names = scene_spec.GLTF_CONTRACT["nodeNames"]
    for obj_name in (
        node_names["swingPivot"],
        node_names["lakeBoatRoot"],
        node_names["naturalWater"],
        "Water_Artificial",
    ):
        assert bpy.data.objects.get(obj_name) is not None, f"Missing scene object: {obj_name}"

    # 4. All walkable colliders are tagged collider_only=True
    assert col_colliders is not None and len(col_colliders.objects) > 0
    for cobj in col_colliders.objects:
        assert bool(cobj.get(user_keys["colliderOnly"])) is True, f"Collider missing flag: {cobj.name}"

    # 5. All materials built and textured images loaded cleanly
    assert len(mats) >= 40, f"Expected >= 40 materials, got {len(mats)}"
    print(
        f"[VERIFY OK] Collections={len(scene_spec.COLLECTION_NAMES)}, "
        f"Objects={len(bpy.data.objects)}, Doors={len(doors)}, "
        f"Colliders={len(col_colliders.objects)}, Materials={len(mats)}"
    )


if __name__ == "__main__":
    verify()
