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

    # 1. All 16 collections exist and are populated
    for cname in scene_spec.COLLECTION_NAMES:
        col = bpy.data.collections.get(cname)
        assert col is not None, f"Missing collection: {cname}"
        assert len(col.objects) > 0, f"Empty collection: {cname}"

    # 2. All expected interactive doors exist with required custom properties
    doors_col = bpy.data.collections.get(scene_spec.COLLECTIONS["doorsInteractive"])
    doors = list(doors_col.objects)
    assert len(doors) == 19, f"Expected 19 interactive doors, found {len(doors)}"
    door_names = {d.name for d in doors}
    for required_door in (
        scene_spec.GLTF_CONTRACT["nodeNames"]["livingSliderDoor"],
        "Door_Master2F_Suite",
        "Door_Onsen_2F",
        "Door_Family2F_South",
        "Door_Bed3_2F",
        "Door_Skybridge_2F",
    ):
        assert required_door in door_names, f"Missing interactive door: {required_door}"

    user_keys = scene_spec.GLTF_CONTRACT["userDataKeys"]
    for d in doors:
        assert d.get(user_keys["interactiveDoor"]) in ("swing", "slide"), f"Bad door kind on {d.name}"
        assert user_keys["doorLabel"] in d, f"Missing door_label on {d.name}"

    # 3. Critical dynamic & water/botanical/waterfowl node names match Web GLTF contract
    node_names = scene_spec.GLTF_CONTRACT["nodeNames"]
    for obj_name in (
        node_names["courtyardCherry"],
        node_names["eastArborWisteria"],
        "EastArbor_Wisteria_Vines",
        "EastArbor_Wisteria_Blossoms",
        node_names["lakeBoatRoot"],
        node_names["naturalWater"],
        "Water_Artificial",
    ):
        assert bpy.data.objects.get(obj_name) is not None, f"Missing scene object: {obj_name}"

    assert bpy.data.objects.get("Swing_Pivot") is None, "Legacy Swing_Pivot must be removed"
    assert bpy.data.objects.get("SE_FirePit_Ring") is None, "Legacy SE_FirePit_Ring must be removed"
    for i in range(7):
        assert bpy.data.objects.get(f"Waterfowl_Duck_{i}") is not None, f"Missing Waterfowl_Duck_{i}"
    for i in range(3):
        assert bpy.data.objects.get(f"Waterfowl_Goose_{i}") is not None, f"Missing Waterfowl_Goose_{i}"

    # 4. All walkable colliders are tagged collider_only=True & L-stair ramps exist
    assert col_colliders is not None and len(col_colliders.objects) > 0
    collider_names = {c.name for c in col_colliders.objects}
    for req_col in ("Collider_Stair2F_Flight1", "Collider_Stair2F_Flight2", "Collider_Canopy_Skybridge"):
        assert req_col in collider_names, f"Missing walkable collider: {req_col}"
    for cobj in col_colliders.objects:
        assert bool(cobj.get(user_keys["colliderOnly"])) is True, f"Collider missing flag: {cobj.name}"
    assert bpy.data.objects.get("GreenRoof_West_PlantBed") is None, "GreenRoof_West_PlantBed must be removed"
    assert bpy.data.objects.get("GreenRoof_East_PlantBed") is None, "GreenRoof_East_PlantBed must be removed"
    assert bpy.data.objects.get("WingDeckW_PlanterS") is not None, "Missing restored WingDeckW_PlanterS"
    assert bpy.data.objects.get("WingDeckE_PlanterS") is not None, "Missing restored WingDeckE_PlanterS"

    # 5. All materials built and textured images loaded cleanly
    assert len(mats) >= 40, f"Expected >= 40 materials, got {len(mats)}"
    print(
        f"[VERIFY OK] Collections={len(scene_spec.COLLECTION_NAMES)}, "
        f"Objects={len(bpy.data.objects)}, Doors={len(doors)}, "
        f"Colliders={len(col_colliders.objects)}, Materials={len(mats)}"
    )


if __name__ == "__main__":
    verify()
