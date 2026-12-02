"""
Pure-Python FloorPlan Domain & Geometry Layer (SSOT Consumer).

Reads `floorPlan` from `scene_spec.SCENE_SPEC` and exposes wall, opening,
interactive door, and room polygon helpers plus structural self-validation.
STRICT CONSTRAINT: Zero `bpy` / `bmesh` / `mathutils` imports.
"""
import math

from scene_spec import COLLECTIONS, SCENE_SPEC

FLOOR_PLAN = SCENE_SPEC["floorPlan"]
LEVELS = FLOOR_PLAN["levels"]
WALL_KINDS = FLOOR_PLAN["wallKinds"]
DOOR_LEAVES = FLOOR_PLAN["doorLeaves"]
_ELEV = SCENE_SPEC["elevations"]

VALID_OPENING_TYPES = frozenset(("window", "door", "open"))
VALID_DOOR_KINDS = frozenset(("swing", "slide"))
VALID_ROOM_CATEGORIES = frozenset(("interior", "bath", "circulation", "terrace"))
INDOOR_CATEGORIES = frozenset(("interior", "bath", "circulation"))


def _resolve_scalar(ref) -> float:
    if isinstance(ref, (int, float)):
        return float(ref)
    return float(_ELEV[ref])


def walls(level: str = None, kind: str = None) -> list[dict]:
    """Return walls optionally filtered by level ('1F'/'2F') and kind ('ext'/'int')."""
    out = FLOOR_PLAN["walls"]
    if level is not None:
        out = [w for w in out if w["level"] == level]
    if kind is not None:
        out = [w for w in out if w["kind"] == kind]
    return out


def doors(level: str = None) -> list[dict]:
    """Return interactive doors optionally filtered by level ('1F'/'2F')."""
    out = FLOOR_PLAN["doors"]
    if level is not None:
        out = [d for d in out if d["level"] == level]
    return out


def rooms(level: str = None) -> list[dict]:
    """Return room definitions optionally filtered by level ('1F'/'2F')."""
    out = FLOOR_PLAN["rooms"]
    if level is not None:
        out = [r for r in out if r["level"] == level]
    return out


def room_by_id(room_id: str):
    """Find a room definition by unique id, or return None."""
    for r in FLOOR_PLAN["rooms"]:
        if r["id"] == room_id:
            return r
    return None


def level_floor_z(level: str) -> float:
    return _resolve_scalar(LEVELS[level]["floorZ"])


def level_wall_height(level: str) -> float:
    return _resolve_scalar(LEVELS[level]["wallHeight"])


def level_collection(level: str) -> str:
    return COLLECTIONS[LEVELS[level]["collection"]]


def door_hinge_z(d: dict) -> float:
    return level_floor_z(d["level"]) + float(d.get("zOffset", 0.0))


def wall_length(w: dict) -> float:
    x0, y0 = w["from"]
    x1, y1 = w["to"]
    return math.hypot(x1 - x0, y1 - y0)


def wall_thickness(w: dict, level: str = None) -> float:
    lvl = level or w["level"]
    overrides = LEVELS[lvl].get("kindThickness", {})
    if w["kind"] in overrides:
        return float(overrides[w["kind"]])
    return _resolve_scalar(WALL_KINDS[w["kind"]]["thickness"])


def wall_materials(kind: str, mats: dict) -> tuple:
    cfg = WALL_KINDS[kind]
    return mats[cfg["wall"]], mats[cfg["frame"]], mats[cfg["glass"]]


def blender_openings(w: dict) -> list[dict]:
    """Adapt JSON openings (`leaveOpen`) to `mesh_utils.add_wall_with_openings` (`leave_open`)."""
    adapted = []
    for op in w.get("openings", ()):
        entry = {
            "u0": float(op["u0"]),
            "u1": float(op["u1"]),
            "z0": float(op["z0"]),
            "z1": float(op["z1"]),
            "type": op["type"],
        }
        if "mullions" in op:
            entry["mullions"] = int(op["mullions"])
        if op.get("leaveOpen"):
            entry["leave_open"] = True
        adapted.append(entry)
    return adapted


def wall_point_at(w: dict, u: float) -> tuple[float, float]:
    """Return world (x, y) on wall centerline at distance `u` from `w['from']`."""
    x0, y0 = w["from"]
    x1, y1 = w["to"]
    length = wall_length(w)
    if length < 1e-9:
        raise ValueError(f"Wall `{w['id']}` has zero length")
    t = u / length
    return (x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)


def wall_solid_segments(w: dict) -> list[tuple[float, float]]:
    """Return sorted solid (u_a, u_b) intervals excluding wall openings."""
    length = wall_length(w)
    ops = sorted(w.get("openings", ()), key=lambda o: o["u0"])
    segs = []
    cursor = 0.0
    for op in ops:
        u0 = max(0.0, min(length, float(op["u0"])))
        u1 = max(u0, min(length, float(op["u1"])))
        if u0 - cursor > 1e-4:
            segs.append((cursor, u0))
        cursor = max(cursor, u1)
    if length - cursor > 1e-4:
        segs.append((cursor, length))
    return segs


def opening_world_rect(w: dict, op: dict) -> tuple[float, float, float, float]:
    """Return axis-aligned world bounds (x0, y0, x1, y1) for an opening on an axis-aligned wall."""
    x0, y0 = w["from"]
    x1, y1 = w["to"]
    dx, dy = abs(x1 - x0), abs(y1 - y0)
    if dx >= 1e-6 and dy >= 1e-6:
        raise ValueError(f"Wall `{w['id']}` is not axis-aligned")
    ax0, ay0 = wall_point_at(w, float(op["u0"]))
    ax1, ay1 = wall_point_at(w, float(op["u1"]))
    half_t = 0.5 * wall_thickness(w)
    if dy < 1e-6:
        return (min(ax0, ax1), ay0 - half_t, max(ax0, ax1), ay0 + half_t)
    return (ax0 - half_t, min(ay0, ay1), ax0 + half_t, max(ay0, ay1))


def polygon_area(poly: list) -> float:
    """Compute simple polygon area via the shoelace formula."""
    n = len(poly)
    if n < 3:
        return 0.0
    total = 0.0
    for i in range(n):
        x0, y0 = poly[i]
        x1, y1 = poly[(i + 1) % n]
        total += x0 * y1 - x1 * y0
    return abs(total) * 0.5


def polygon_centroid(poly: list) -> tuple[float, float]:
    """Return arithmetic center of polygon vertices (or area centroid for non-degenerate polygons)."""
    n = len(poly)
    if n == 0:
        raise ValueError("Empty polygon")
    area2 = 0.0
    cx, cy = 0.0, 0.0
    for i in range(n):
        x0, y0 = poly[i]
        x1, y1 = poly[(i + 1) % n]
        cross = x0 * y1 - x1 * y0
        area2 += cross
        cx += (x0 + x1) * cross
        cy += (y0 + y1) * cross
    if abs(area2) < 1e-9:
        return (sum(p[0] for p in poly) / n, sum(p[1] for p in poly) / n)
    return (cx / (3.0 * area2), cy / (3.0 * area2))


def point_in_polygon(pt, poly: list) -> bool:
    """Ray-casting point-in-polygon test in 2D XY."""
    x, y = pt
    inside = False
    n = len(poly)
    for i in range(n):
        x0, y0 = poly[i]
        x1, y1 = poly[(i + 1) % n]
        if ((y0 > y) != (y1 > y)) and (x < (x1 - x0) * (y - y0) / (y1 - y0) + x0):
            inside = not inside
    return inside


def _y_intervals_at_x(poly: list, xm: float) -> list[tuple[float, float]]:
    ys = []
    n = len(poly)
    for i in range(n):
        x0, y0 = poly[i]
        x1, y1 = poly[(i + 1) % n]
        if (x0 <= xm < x1) or (x1 <= xm < x0):
            ys.append(y0 + ((xm - x0) / (x1 - x0)) * (y1 - y0))
    ys.sort()
    return [(ys[k], ys[k + 1]) for k in range(0, len(ys) - 1, 2)]


def polygon_overlap_area(poly_a: list, poly_b: list) -> float:
    """Compute exact 2D overlap area between two rectilinear polygons via X-slab sweep."""
    xs = sorted({float(p[0]) for p in poly_a} | {float(p[0]) for p in poly_b})
    total = 0.0
    for i in range(len(xs) - 1):
        dx = xs[i + 1] - xs[i]
        if dx <= 1e-9:
            continue
        xm = 0.5 * (xs[i] + xs[i + 1])
        ia = _y_intervals_at_x(poly_a, xm)
        ib = _y_intervals_at_x(poly_b, xm)
        for a0, a1 in ia:
            for b0, b1 in ib:
                ov = min(a1, b1) - max(a0, b0)
                if ov > 0.0:
                    total += dx * ov
    return total


def door_leaf_segment(d: dict) -> tuple[tuple[float, float], tuple[float, float]]:
    """Return closed leaf endpoints ((hx, hy), (ex, ey)) in world XY."""
    hx, hy = float(d["hinge"][0]), float(d["hinge"][1])
    ang = math.radians(float(d["rotZ"]))
    w = float(d["width"])
    return ((hx, hy), (hx + w * math.cos(ang), hy + w * math.sin(ang)))


def door_swing_arc(d: dict) -> tuple[float, float, float, float, float]:
    """Return (hx, hy, radius, a_closed_deg, a_open_deg) in world XY."""
    hx, hy = float(d["hinge"][0]), float(d["hinge"][1])
    a_closed = float(d["rotZ"])
    a_open = a_closed + float(d.get("openDeg", 0.0))
    return (hx, hy, float(d["width"]), a_closed, a_open)


def _point_on_segment_dist(pt: tuple[float, float], a: tuple[float, float], b: tuple[float, float]) -> float:
    px, py = pt
    ax, ay = a
    bx, by = b
    dx, dy = bx - ax, by - ay
    denom = dx * dx + dy * dy
    if denom < 1e-12:
        return math.hypot(px - ax, py - ay)
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / denom))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))


def validate_floor_plan() -> list[str]:
    """Validate all SSOT floorPlan invariants; return empty list when valid."""
    errors = []
    seen_ids = {}
    for bucket, items in (
        ("walls", FLOOR_PLAN["walls"]),
        ("doors", FLOOR_PLAN["doors"]),
        ("rooms", FLOOR_PLAN["rooms"]),
    ):
        for item in items:
            iid = item.get("id")
            if not iid:
                errors.append(f"{bucket}: item missing id")
            elif iid in seen_ids:
                errors.append(f"duplicate id `{iid}` across {seen_ids[iid]} and {bucket}")
            else:
                seen_ids[iid] = bucket

    door_open_segments: dict[str, list[tuple[tuple[float, float], tuple[float, float]]]] = {
        lv: [] for lv in LEVELS
    }

    for w in FLOOR_PLAN["walls"]:
        wid, lv, kind = w["id"], w["level"], w["kind"]
        if lv not in LEVELS:
            errors.append(f"wall `{wid}` unknown level `{lv}`")
            continue
        if kind not in WALL_KINDS:
            errors.append(f"wall `{wid}` unknown kind `{kind}`")
        x0, y0 = w["from"]
        x1, y1 = w["to"]
        if abs(x1 - x0) < 1e-6 and abs(y1 - y0) < 1e-6:
            errors.append(f"wall `{wid}` has zero length")
            continue
        if abs(x1 - x0) >= 1e-6 and abs(y1 - y0) >= 1e-6:
            errors.append(f"wall `{wid}` is not axis-aligned: {w['from']} -> {w['to']}")
        length = wall_length(w)
        wh = level_wall_height(lv)
        prev_u1 = -1.0
        for op in sorted(w.get("openings", ()), key=lambda o: o["u0"]):
            u0, u1, z0, z1 = op["u0"], op["u1"], op["z0"], op["z1"]
            otype = op.get("type")
            if otype not in VALID_OPENING_TYPES:
                errors.append(f"wall `{wid}` invalid opening type `{otype}`")
            if not (0.0 <= u0 < u1 <= length + 1e-6):
                errors.append(f"wall `{wid}` opening [{u0}, {u1}] out of [0, {length:.2f}]")
            if u0 < prev_u1 - 1e-6:
                errors.append(f"wall `{wid}` overlapping openings at u0={u0} < prev_u1={prev_u1}")
            prev_u1 = u1
            if not (0.0 <= z0 < z1 <= wh + 1e-6):
                errors.append(f"wall `{wid}` opening z [{z0}, {z1}] out of [0, {wh:.2f}]")
            if otype == "window" and z0 <= 0.0:
                errors.append(f"wall `{wid}` window opening at u0={u0} must have z0 > 0")
            if otype in ("door", "open"):
                door_open_segments[lv].append((wall_point_at(w, u0), wall_point_at(w, u1)))

    for d in FLOOR_PLAN["doors"]:
        did, lv = d["id"], d["level"]
        if lv not in LEVELS:
            errors.append(f"door `{did}` unknown level `{lv}`")
            continue
        if d.get("kind") not in VALID_DOOR_KINDS:
            errors.append(f"door `{did}` invalid kind `{d.get('kind')}`")
        if d.get("leaf") not in DOOR_LEAVES:
            errors.append(f"door `{did}` unknown leaf `{d.get('leaf')}`")
        if d.get("width", 0) <= 0:
            errors.append(f"door `{did}` width must be > 0")
        if "standalone" in d and d["standalone"] is not True:
            errors.append(f"door `{did}` standalone must be explicitly true if set")
        if d.get("standalone") is not True:
            p_a, p_b = door_leaf_segment(d)
            segs = door_open_segments.get(lv, ())
            if not any(
                _point_on_segment_dist(p_a, sa, sb) <= 0.05 and _point_on_segment_dist(p_b, sa, sb) <= 0.05
                for sa, sb in segs
            ):
                errors.append(f"door `{did}` ({lv}) leaf {p_a}->{p_b} does not lie inside any same-level door/open opening")

    for lv, lcfg in LEVELS.items():
        lv_rooms = rooms(lv)
        indoor_rooms = [r for r in lv_rooms if r["category"] in INDOOR_CATEGORIES]
        for r in lv_rooms:
            rid = r["id"]
            if r.get("category") not in VALID_ROOM_CATEGORIES:
                errors.append(f"room `{rid}` invalid category `{r.get('category')}`")
            poly = r["poly"]
            if len(poly) < 3 or polygon_area(poly) <= 0.0:
                errors.append(f"room `{rid}` polygon must have >= 3 points and area > 0")
            elif not point_in_polygon(r["labelAt"], poly):
                errors.append(f"room `{rid}` labelAt {r['labelAt']} lies outside polygon")
        for i in range(len(indoor_rooms)):
            for j in range(i + 1, len(indoor_rooms)):
                ov = polygon_overlap_area(indoor_rooms[i]["poly"], indoor_rooms[j]["poly"])
                if ov > 0.1:
                    errors.append(
                        f"rooms `{indoor_rooms[i]['id']}` & `{indoor_rooms[j]['id']}` ({lv}) overlap by {ov:.2f} m²"
                    )
        indoor_sum = sum(polygon_area(r["poly"]) for r in indoor_rooms)
        env_area = polygon_area(lcfg["envelope"])
        if indoor_sum > env_area + 1e-6:
            errors.append(
                f"level `{lv}` indoor sum {indoor_sum:.2f} m² exceeds envelope {env_area:.2f} m²"
            )

    return errors
