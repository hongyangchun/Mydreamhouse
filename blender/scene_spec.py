"""
Pure-Python Domain Layer & Single Source of Truth (SSOT) for Mydreamhouse.

Reads `shared/scene_spec.json` and exposes canonical project paths, elevations,
landmarks, collection keys, coordinate conversions, water curve math, and
portable asset path resolution.

STRICT CONSTRAINT: This module must NEVER import `bpy`, `bmesh`, or `mathutils`
so it remains importable in standard Python, CI, tests, and CAD blueprint tools.
"""
import json
import math
import os
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_DIR = os.path.dirname(SCRIPT_DIR)
SHARED_SPEC_PATH = os.path.join(PROJECT_DIR, "shared", "scene_spec.json")

ASSETS_DIR = os.path.abspath(os.environ.get("MYDREAMHOUSE_ASSETS_DIR") or os.path.join(PROJECT_DIR, "assets"))
TEX_DIR = os.path.join(ASSETS_DIR, "textures")
TEX_MANIFEST = os.path.join(TEX_DIR, "manifest.json")
FOLIAGE_DIR = os.path.join(TEX_DIR, "foliage")
HDRI_DIR = os.path.join(ASSETS_DIR, "hdri")
BLEND_FILE = os.path.join(ASSETS_DIR, "dream_house.blend")

RENDERS_DIR = os.path.join(PROJECT_DIR, "renders")
STILLS_DIR = os.path.join(RENDERS_DIR, "stills")
VIDEO_FRAMES_DIR = os.path.join(RENDERS_DIR, "video_frames")
SHOWCASE_MP4 = os.path.join(RENDERS_DIR, "dream_house_showcase.mp4")
BLUEPRINT_SVG = os.path.join(RENDERS_DIR, "construction_blueprint.svg")
BLUEPRINT_PNG = os.path.join(RENDERS_DIR, "construction_blueprint.png")

WEB_PUBLIC_DIR = os.path.join(PROJECT_DIR, "web", "public")
WEB_HDRI_DIR = os.path.join(WEB_PUBLIC_DIR, "hdri")
WEB_TEX_DIR = os.path.join(WEB_PUBLIC_DIR, "textures")
WEB_MODELS_DIR = os.path.join(WEB_PUBLIC_DIR, "models")
WEB_BLUEPRINT_SVG = os.path.join(WEB_PUBLIC_DIR, "blueprint.svg")
GLB_FILE = os.path.join(WEB_MODELS_DIR, "dream_house.glb")


def ensure_script_dir():
    """Ensure `blender/` is on `sys.path` when launched via `blender -b --python`."""
    if SCRIPT_DIR not in sys.path:
        sys.path.insert(0, SCRIPT_DIR)


with open(SHARED_SPEC_PATH, "r", encoding="utf-8") as _spec_file:
    SCENE_SPEC = json.load(_spec_file)

PROJECT_META = SCENE_SPEC["project"]
_ELEV = SCENE_SPEC["elevations"]
_COLS = SCENE_SPEC["collections"]
_LANDMARKS = SCENE_SPEC["landmarks"]
_ART_LAKE = SCENE_SPEC["waterGeometry"]["artificialLake"]
_NAT_SHORE = SCENE_SPEC["waterGeometry"]["naturalShore"]
GLTF_CONTRACT = SCENE_SPEC["gltfContract"]

_elev = lambda k: float(_ELEV[k])
_pt = lambda k: tuple(float(v) for v in _LANDMARKS[k])

GROUND_Z, PLINTH_H, FLOOR1_Z, WALL1_H = _elev("groundZ"), _elev("plinthH"), _elev("floor1Z"), _elev("wall1H")
SLAB2_Z, SLAB2_T, FLOOR2_Z, WALL2_H = _elev("slab2Z"), _elev("slab2T"), _elev("floor2Z"), _elev("wall2H")
TOP2_Z, CHIMNEY_TOP_Z, MAIN_RIDGE_Z = _elev("top2Z"), _elev("chimneyTopZ"), _elev("mainRidgeZ")
WINDOW_HEAD_1F_Z, EXT_WALL_T, INT_WALL_T = _elev("windowHead1FZ"), _elev("extWallT"), _elev("intWallT")
NAT_LAKE_Z, ART_LAKE_Z, TREEHOUSE_DECK_Z = _elev("natLakeZ"), _elev("artLakeZ"), _elev("treehouseDeckZ")

TREEHOUSE_POS, PAVILION_POS, CHERRY_TREE_POS = _pt("treehouse"), _pt("pavilion"), _pt("courtyardCherry")
ONSEN_2F_POS, BAMBOO_FOUNTAIN_POS = _pt("onsen2F"), _pt("bambooFountain")
LAKE_BOAT_POS, ENTRANCE_STELE_POS = _pt("lakeBoat"), _pt("entranceStele")

COLLECTION_NAMES = list(_COLS["order"])
COLLECTIONS = dict(_COLS["keys"])
SECOND_FLOOR_MIN_Z = float(GLTF_CONTRACT["secondFloorFurnitureMinY"])
MIXED_FLOOR_CUTAWAY_COLLECTIONS = frozenset(
    (COLLECTIONS["doorsInteractive"], COLLECTIONS["water"], COLLECTIONS["interiorFurniture"])
)


def is_mixed_floor_cutaway_collection(collection_name: str) -> bool:
    """Return True for collections that contain both 1F and 2F objects."""
    return collection_name in MIXED_FLOOR_CUTAWAY_COLLECTIONS or collection_name.startswith("Style_")


def should_hide_in_1f_cutaway(
    collection_name: str,
    min_world_z,
    threshold_z: float = SECOND_FLOOR_MIN_Z,
) -> bool:
    """Return True if an object in `collection_name` lies strictly above `threshold_z` for 1F cutaway."""
    return (
        min_world_z is not None
        and is_mixed_floor_cutaway_collection(collection_name)
        and float(min_world_z) > float(threshold_z)
    )


def hide_second_floor_objects_for_cutaway(
    collections_by_name,
    get_world_min_z,
    second_visible: bool,
    threshold_z: float = SECOND_FLOOR_MIN_Z,
) -> dict:
    """Temporarily hide 2F-elevated objects in mixed-floor collections and return prior `hide_render` map."""
    if second_visible:
        return {}
    saved = {}
    for col_name, col in collections_by_name.items():
        if col is None or not is_mixed_floor_cutaway_collection(col_name):
            continue
        for obj in getattr(col, "all_objects", col.objects):
            if obj not in saved and should_hide_in_1f_cutaway(col_name, get_world_min_z(obj), threshold_z):
                saved[obj] = obj.hide_render
                obj.hide_render = True
    return saved


def restore_object_render_visibility(saved_states: dict) -> None:
    """Restore per-object `hide_render` flags captured before a 1F cutaway render."""
    for obj, prev_hide_render in saved_states.items():
        obj.hide_render = prev_hide_render


# Video Pipeline Specification (SSOT shared between render_video & assemble_video)
VIDEO_FPS = 24
VIDEO_CROSSFADE_SEC = 0.35
VIDEO_CUTAWAY_DISSOLVE_FRAMES = 12
VIDEO_CUTAWAY_OFFSETS_FRAMES = (18, 48)

VIDEO_SHOTS = (
    {"name": "shot1_clay", "camera": "Cam_Vid_01_Hero", "preset": "afternoon", "keyframe_end": 120.0, "total_steps": 72, "step_start": 0, "step_end": 53, "roof_visible": True, "second_visible": True, "clay": True},
    {"name": "shot1_color", "camera": "Cam_Vid_01_Hero", "preset": "afternoon", "keyframe_end": 120.0, "total_steps": 72, "step_start": 0, "step_end": 71, "roof_visible": True, "second_visible": True, "clay": False},
    {"name": "shot2_pavilion", "camera": "Cam_Vid_02_Pavilion", "preset": "morning", "keyframe_end": 108.0, "total_steps": 56, "step_start": 0, "step_end": 55, "roof_visible": True, "second_visible": True, "clay": False},
    {"name": "shot3_cutaway_on", "camera": "Cam_Vid_03_Cutaway", "preset": "afternoon", "keyframe_end": 120.0, "total_steps": 88, "step_start": 0, "step_end": 29, "roof_visible": True, "second_visible": True, "clay": False},
    {"name": "shot3_cutaway_2f", "camera": "Cam_Vid_03_Cutaway", "preset": "afternoon", "keyframe_end": 120.0, "total_steps": 88, "step_start": 18, "step_end": 59, "roof_visible": False, "second_visible": True, "clay": False},
    {"name": "shot3_cutaway_1f", "camera": "Cam_Vid_03_Cutaway", "preset": "afternoon", "keyframe_end": 120.0, "total_steps": 88, "step_start": 48, "step_end": 87, "roof_visible": False, "second_visible": False, "clay": False},
    {"name": "shot4_interior", "camera": "Cam_Vid_04_InteriorOut", "preset": "afternoon", "keyframe_end": 108.0, "total_steps": 56, "step_start": 0, "step_end": 55, "roof_visible": True, "second_visible": True, "clay": False},
    {"name": "shot5_treehouse", "camera": "Cam_Vid_05_Treehouse", "preset": "sunset", "keyframe_end": 96.0, "total_steps": 56, "step_start": 0, "step_end": 55, "roof_visible": True, "second_visible": True, "clay": False},
    {"name": "shot6_finale", "camera": "Cam_Vid_06_SunsetFinale", "preset": "sunset", "keyframe_end": 108.0, "total_steps": 64, "step_start": 0, "step_end": 63, "roof_visible": True, "second_visible": True, "clay": False},
)

VIDEO_CLIPS = (
    {"id": "shot1", "kind": "wipe", "clay_shot": "shot1_clay", "color_shot": "shot1_color", "frames": 72},
    {"id": "shot2", "kind": "single", "shot": "shot2_pavilion", "frames": 56},
    {"id": "shot3", "kind": "dissolve3", "shots": ("shot3_cutaway_on", "shot3_cutaway_2f", "shot3_cutaway_1f"), "frames": 88},
    {"id": "shot4", "kind": "single", "shot": "shot4_interior", "frames": 56},
    {"id": "shot5", "kind": "single", "shot": "shot5_treehouse", "frames": 56},
    {"id": "shot6", "kind": "single", "shot": "shot6_finale", "frames": 64},
)


def frames_to_seconds(frames: int, fps: int = VIDEO_FPS) -> float:
    return float(frames) / float(fps)


def compute_crossfade_offsets(clip_durations: list[float], xfade_sec: float = VIDEO_CROSSFADE_SEC) -> list[float]:
    offsets, cursor = [], 0.0
    for dur in clip_durations[:-1]:
        cursor = (cursor + dur) - xfade_sec
        offsets.append(cursor)
    return offsets


def smoothstep(edge0: float, edge1: float, x: float) -> float:
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


def natural_shore_y(x: float) -> float:
    return (
        _NAT_SHORE["baseY"]
        + _NAT_SHORE["amp1"] * math.sin(x * _NAT_SHORE["freq1"])
        + _NAT_SHORE["amp2"] * math.cos(x * _NAT_SHORE["freq2"])
    )


def art_lake_wobble(ang_rad: float) -> float:
    return (
        1.0
        + _ART_LAKE["wobbleA"] * math.sin(_ART_LAKE["wobbleFreqA"] * ang_rad + _ART_LAKE["wobblePhaseA"])
        + _ART_LAKE["wobbleB"] * math.cos(_ART_LAKE["wobbleFreqB"] * ang_rad)
    )


def art_lake_point(ang_rad: float, rx: float, ry: float) -> tuple[float, float]:
    wob = art_lake_wobble(ang_rad)
    return (
        _ART_LAKE["centerX"] + math.cos(ang_rad) * rx * wob,
        _ART_LAKE["centerY"] + math.sin(ang_rad) * ry * wob,
    )


def blender_to_three(x: float, y: float, z: float) -> tuple[float, float, float]:
    return (x, z, -y)


def resolve_asset_path(raw_path: str) -> str:
    """Resolve a manifest texture/HDRI path portably across clones and worktrees."""
    if not raw_path:
        return ""
    if not os.path.isabs(raw_path):
        rel = raw_path[7:] if raw_path.startswith("assets/") else raw_path
        return os.path.join(ASSETS_DIR, rel)
    if os.path.exists(raw_path):
        return raw_path
    marker = f"{os.sep}assets{os.sep}"
    if marker in raw_path:
        return os.path.join(ASSETS_DIR, raw_path.split(marker, 1)[1])
    return raw_path
