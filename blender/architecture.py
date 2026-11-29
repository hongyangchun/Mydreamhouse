"""
v3 Architecture: Optimal 4-Bed / 4-Bath Neo-Chinese + Modern Glass Courtyard Villa
- 100% All-Weather Indoor Circulation (ZERO walk-through bedrooms, ZERO walk-through laundry, ZERO outdoor detours!)
- West Wing: Formal NW Entry Foyer + Dedicated 2.4m Hallway + Side Enclosed Laundry + Chef's L-Kitchen + 8-Seat Panoramic Dining
- North Wing: 1.6m Sunlit North Gallery + Public Guest Bath 1 + Indoor Kitchen<->Living Alcove + 50m² Grand Living Room w/ Architectural Fireplace & Chimney + Zero-Lip Walkable 2F Oak Staircase + Ground-Floor Elder En-Suite (Bed 1 + Bath 2)
- East Wing: 1.6m Sunlit Courtyard-Facing East Interior Corridor linking Bed 2 (NE Treehouse view), Shared Full Bath 3, Bed 3 (East Garden Guest Room), and Sunlit Lakeside Study & Home Gym — ALL 100% indoors!
- Partial 2nd Floor: Panoramic Master Suite (Bed 4) + Walk-in Closet + Forest-View Soaking Tub Master Bath 4 + East Tea Lounge + Dual Teak Viewing Terraces & South Balcony
- Zero-Lip 2F Stairwell: North Corridor wall opens full-height with ZERO lintel beam, Slab2_Stair_N notched back +0.40m, flush Collider_Stair2F_Ramp + horizontal Collider_Stair2F_TopBridge for guaranteed silky-smooth climb onto 2F!
"""
import math
import bpy
import bmesh
from mathutils import Vector, Matrix

from config import (
    PLINTH_H,
    FLOOR1_Z,
    WALL1_H,
    SLAB2_Z,
    FLOOR2_Z,
    WALL2_H,
    TOP2_Z,
    EXT_WALL_T,
    INT_WALL_T,
)
from mesh_utils import (
    create_mesh_obj,
    add_box_bounds,
    add_box,
    add_cylinder,
    add_wall_with_openings,
    add_interactive_door,
)


def _add_aman_metal_roof(
    name: str,
    x0: float,
    x1: float,
    y0: float,
    y1: float,
    z_eave: float,
    ridge_height: float,
    axis: str,
    overhang: float,
    roof_mat,
    fascia_mat,
    gable_mat,
    soffit_mat,
    cove_mat=None,
    collection: str = "Roof_Main",
):
    """
    Build an Aman / Kengo Kuma style ultra-thin knife-edge standing-seam metal roof:
    - Sleek low-pitch planes (13.5°–15.5°) with expansive overhang
    - Crisp 11cm tapered knife-edge dark bronze fascia perimeter
    - Flush warm cedar timber soffit underneath + hidden eave warm cove light strips
    - Slim low-profile vertical standing-seam metal ribs spaced 0.55m
    """
    ox0, ox1 = x0 - overhang, x1 + overhang
    oy0, oy1 = y0 - overhang, y1 + overhang
    z_ridge = z_eave + ridge_height
    roof_thick = 0.11

    bm = bmesh.new()
    if axis == "X":
        ym = 0.5 * (oy0 + oy1)
        b_sw = bm.verts.new((ox0, oy0, z_eave))
        b_se = bm.verts.new((ox1, oy0, z_eave))
        b_nw = bm.verts.new((ox0, oy1, z_eave))
        b_ne = bm.verts.new((ox1, oy1, z_eave))
        b_mw = bm.verts.new((ox0, ym, z_ridge))
        b_me = bm.verts.new((ox1, ym, z_ridge))

        t_sw = bm.verts.new((ox0, oy0, z_eave + roof_thick))
        t_se = bm.verts.new((ox1, oy0, z_eave + roof_thick))
        t_nw = bm.verts.new((ox0, oy1, z_eave + roof_thick))
        t_ne = bm.verts.new((ox1, oy1, z_eave + roof_thick))
        t_mw = bm.verts.new((ox0, ym, z_ridge + roof_thick))
        t_me = bm.verts.new((ox1, ym, z_ridge + roof_thick))

        for verts_f, mi in (
            ((t_sw, t_se, t_me, t_mw), 0),
            ((t_mw, t_me, t_ne, t_nw), 0),
            ((b_mw, b_me, b_se, b_sw), 1),
            ((b_nw, b_ne, b_me, b_mw), 1),
            ((b_sw, b_se, t_se, t_sw), 2),
            ((b_ne, b_nw, t_nw, t_ne), 2),
            ((b_sw, b_mw, t_mw, t_sw), 2),
            ((b_mw, b_nw, t_nw, t_mw), 2),
            ((b_se, t_se, t_me, b_me), 2),
            ((b_me, t_me, t_ne, b_ne), 2),
        ):
            f = bm.faces.new(verts_f)
            f.material_index = mi
        create_mesh_obj(f"{name}_Slope", bm, mat=[roof_mat, soffit_mat, fascia_mat], collection=collection, uv_scale=0.6)

        # Minimalist flat architectural standing-seam ridge cap
        add_box_bounds(f"{name}_RidgeCap", ox0 - 0.02, ox1 + 0.02, ym - 0.09, ym + 0.09, z_ridge + roof_thick - 0.01, z_ridge + roof_thick + 0.045, mat=fascia_mat, collection=collection)

        # Gable infill triangles
        for gx, gname in ((x0 + 0.07, "GableW"), (x1 - 0.07, "GableE")):
            bm_g = bmesh.new()
            v0, v1, v2 = bm_g.verts.new((gx - 0.11, y0, z_eave)), bm_g.verts.new((gx - 0.11, y1, z_eave)), bm_g.verts.new((gx - 0.11, ym, z_ridge))
            v3, v4, v5 = bm_g.verts.new((gx + 0.11, y0, z_eave)), bm_g.verts.new((gx + 0.11, y1, z_eave)), bm_g.verts.new((gx + 0.11, ym, z_ridge))
            for fv in ((v0, v1, v2), (v5, v4, v3), (v0, v3, v4, v1), (v1, v4, v5, v2), (v2, v5, v3, v0)):
                bm_g.faces.new(fv)
            create_mesh_obj(f"{name}_{gname}", bm_g, mat=gable_mat, collection=collection, uv_scale=0.45)

        # Slim crisp architectural vertical standing-seam metal ribs spaced 0.55m
        span_x = ox1 - ox0
        num_ribs = max(6, int(span_x / 0.55))
        slope_len = math.hypot(0.5 * (oy1 - oy0), ridge_height)
        slope_ang = math.atan2(ridge_height, 0.5 * (oy1 - oy0))
        bm_seams = bmesh.new()
        for i in range(num_ribs + 1):
            rx = ox0 + 0.14 + (span_x - 0.28) * (i / num_ribs)
            for side in (-1, 1):
                res = bmesh.ops.create_cube(bm_seams, size=1.0)
                bmesh.ops.scale(bm_seams, vec=Vector((0.024, slope_len, 0.032)), verts=res["verts"])
                bmesh.ops.rotate(bm_seams, cent=Vector((0, 0, 0)), matrix=Matrix.Rotation(side * slope_ang, 3, "X"), verts=res["verts"])
                cy = 0.5 * (ym + (oy0 if side == 1 else oy1))
                cz = 0.5 * (z_eave + z_ridge) + roof_thick + 0.012
                bmesh.ops.translate(bm_seams, vec=Vector((rx, cy, cz)), verts=res["verts"])
        create_mesh_obj(f"{name}_StandingSeams", bm_seams, mat=fascia_mat, collection=collection, smooth=False)

        # Hidden recessed warm under-eave cove lighting strips tucked inside South & North cedar soffits
        if cove_mat is not None:
            for cy_cove, dz_off in ((oy0 + 0.35, 0.08), (oy1 - 0.35, 0.08)):
                add_box_bounds(f"{name}_EaveCove_{cy_cove:.1f}", ox0 + 0.45, ox1 - 0.45, cy_cove - 0.025, cy_cove + 0.025, z_eave + dz_off - 0.02, z_eave + dz_off + 0.01, mat=cove_mat, collection=collection)

    else:
        xm = 0.5 * (ox0 + ox1)
        b_sw = bm.verts.new((ox0, oy0, z_eave))
        b_se = bm.verts.new((ox1, oy0, z_eave))
        b_nw = bm.verts.new((ox0, oy1, z_eave))
        b_ne = bm.verts.new((ox1, oy1, z_eave))
        b_ms = bm.verts.new((xm, oy0, z_ridge))
        b_mn = bm.verts.new((xm, oy1, z_ridge))

        t_sw = bm.verts.new((ox0, oy0, z_eave + roof_thick))
        t_se = bm.verts.new((ox1, oy0, z_eave + roof_thick))
        t_nw = bm.verts.new((ox0, oy1, z_eave + roof_thick))
        t_ne = bm.verts.new((ox1, oy1, z_eave + roof_thick))
        t_ms = bm.verts.new((xm, oy0, z_ridge + roof_thick))
        t_mn = bm.verts.new((xm, oy1, z_ridge + roof_thick))

        for verts_f, mi in (
            ((t_sw, t_ms, t_mn, t_nw), 0),
            ((t_ms, t_se, t_ne, t_mn), 0),
            ((b_nw, b_mn, b_ms, b_sw), 1),
            ((b_mn, b_ne, b_se, b_ms), 1),
            ((b_nw, b_sw, t_sw, t_nw), 2),
            ((b_se, b_ne, t_ne, t_se), 2),
            ((b_sw, b_ms, t_ms, t_sw), 2),
            ((b_ms, b_se, t_se, t_ms), 2),
            ((b_nw, t_nw, t_mn, b_mn), 2),
            ((b_mn, t_mn, t_ne, b_ne), 2),
        ):
            f = bm.faces.new(verts_f)
            f.material_index = mi
        create_mesh_obj(f"{name}_Slope", bm, mat=[roof_mat, soffit_mat, fascia_mat], collection=collection, uv_scale=0.6)

        add_box_bounds(f"{name}_RidgeCap", xm - 0.09, xm + 0.09, oy0 - 0.02, oy1 + 0.02, z_ridge + roof_thick - 0.01, z_ridge + roof_thick + 0.045, mat=fascia_mat, collection=collection)

        for gy, gname in ((y0 + 0.07, "GableS"), (y1 - 0.07, "GableN")):
            bm_g = bmesh.new()
            v0, v1, v2 = bm_g.verts.new((x0, gy - 0.11, z_eave)), bm_g.verts.new((x1, gy - 0.11, z_eave)), bm_g.verts.new((xm, gy - 0.11, z_ridge))
            v3, v4, v5 = bm_g.verts.new((x0, gy + 0.11, z_eave)), bm_g.verts.new((x1, gy + 0.11, z_eave)), bm_g.verts.new((xm, gy + 0.11, z_ridge))
            for fv in ((v0, v1, v2), (v5, v4, v3), (v0, v3, v4, v1), (v1, v4, v5, v2), (v2, v5, v3, v0)):
                bm_g.faces.new(fv)
            create_mesh_obj(f"{name}_{gname}", bm_g, mat=gable_mat, collection=collection, uv_scale=0.45)

        span_y = oy1 - oy0
        num_ribs = max(6, int(span_y / 0.55))
        slope_len = math.hypot(0.5 * (ox1 - ox0), ridge_height)
        slope_ang = math.atan2(ridge_height, 0.5 * (ox1 - ox0))
        bm_seams = bmesh.new()
        for i in range(num_ribs + 1):
            ry = oy0 + 0.14 + (span_y - 0.28) * (i / num_ribs)
            for side in (-1, 1):
                res = bmesh.ops.create_cube(bm_seams, size=1.0)
                bmesh.ops.scale(bm_seams, vec=Vector((slope_len, 0.024, 0.032)), verts=res["verts"])
                bmesh.ops.rotate(bm_seams, cent=Vector((0, 0, 0)), matrix=Matrix.Rotation(-side * slope_ang, 3, "Y"), verts=res["verts"])
                cx = 0.5 * (xm + (ox0 if side == 1 else ox1))
                cz = 0.5 * (z_eave + z_ridge) + roof_thick + 0.012
                bmesh.ops.translate(bm_seams, vec=Vector((cx, ry, cz)), verts=res["verts"])
        create_mesh_obj(f"{name}_StandingSeams", bm_seams, mat=fascia_mat, collection=collection, smooth=False)


def build_architecture(mats: dict):
    plaster = mats["plaster_white"]
    plinth = mats["plinth_granite"]
    oak = mats["wood_oak_floor"]
    teak = mats["wood_teak"]
    cedar = mats["wood_cedar"]
    walnut = mats["wood_walnut"]
    bronze = mats["bronze_frame"]
    brass = mats["brass_handle"]
    glass = mats["glass"]
    glass_rail = mats["glass_railing"]
    tile_bath = mats["tile_bath"]
    travertine = mats["travertine"]
    roof_slate = mats["roof_slate"]
    roof_ridge = mats["roof_ridge"]

    # =========================================================================
    # 1. GROUND FLOOR PLINTH & FLOOR SLABS (v3 4-BED / 4-BATH ALL-INDOOR PLAN)
    # =========================================================================
    # Continuous flat North Plinth & Oak Floor (v9: eliminated sunken conversation pit -> flush FLOOR1_Z = 0.36m)
    add_box_bounds("Plinth_North", -13.15, 13.15, 6.90, 14.65, 0.0, PLINTH_H - 0.04, mat=plinth, collection="Ground_Floor")
    add_box_bounds("Floor_North_Oak", -7.4, 13.0, 7.0, 14.5, PLINTH_H - 0.04, FLOOR1_Z, mat=oak, collection="Ground_Floor")

    # Entry Foyer + Dedicated Foyer-to-Kitchen Hallway Travertine Stone
    add_box_bounds("Floor_Foyer_Stone", -13.0, -7.4, 10.4, 14.5, PLINTH_H - 0.04, FLOOR1_Z, mat=travertine, collection="Ground_Floor")
    add_box_bounds("Floor_WestHall_Stone", -9.8, -7.4, 7.4, 10.4, PLINTH_H - 0.04, FLOOR1_Z, mat=travertine, collection="Ground_Floor")
    # Entry porch & steps outside West Entry Door (X in [-14.2, -13.0], Y in [11.6, 13.8])
    add_box_bounds("Entry_Porch_Step1", -14.1, -13.0, 11.5, 13.9, 0.0, 0.18, mat=plinth, collection="Ground_Floor")
    add_box_bounds("Entry_Porch_Step2", -13.65, -13.0, 11.7, 13.7, 0.18, FLOOR1_Z - 0.01, mat=travertine, collection="Ground_Floor")
    add_box_bounds("Entry_Canopy", -14.3, -13.0, 11.3, 14.1, FLOOR1_Z + 2.75, FLOOR1_Z + 2.95, mat=bronze, collection="Ground_Floor")

    # West Wing Plinth & Floors: Side Laundry + Kitchen + 8-Seat Dining
    add_box_bounds("Plinth_West", -13.15, -7.30, -4.65, 7.0, 0.0, PLINTH_H - 0.04, mat=plinth, collection="Ground_Floor")
    add_box_bounds("Floor_West_Laundry", -13.0, -9.8, 7.4, 10.4, PLINTH_H - 0.04, FLOOR1_Z, mat=tile_bath, collection="Ground_Floor")
    add_box_bounds("Floor_West_Kitchen", -13.0, -7.4, 2.2, 7.4, PLINTH_H - 0.04, FLOOR1_Z, mat=tile_bath, collection="Ground_Floor")
    add_box_bounds("Floor_West_Dining", -13.0, -7.4, -4.5, 2.2, PLINTH_H - 0.04, FLOOR1_Z, mat=oak, collection="Ground_Floor")

    # East Wing Plinth & Floors: Continuous Oak across East Corridor, Bed 3, Study & Gym
    add_box_bounds("Plinth_East", 7.30, 13.15, -4.65, 7.0, 0.0, PLINTH_H - 0.04, mat=plinth, collection="Ground_Floor")
    add_box_bounds("Floor_East_Oak", 7.4, 13.0, -4.5, 7.0, PLINTH_H - 0.04, FLOOR1_Z, mat=oak, collection="Ground_Floor")

    # Wet-Area Bathroom Tiles (flush +5mm accents)
    # Bath 1: Public Guest Powder/Full Bath (X in [-7.4, -5.4], Y in [9.6, 12.9])
    add_box_bounds("Floor_PublicBath1", -7.35, -5.42, 9.62, 12.88, FLOOR1_Z - 0.02, FLOOR1_Z + 0.005, mat=tile_bath, collection="Ground_Floor")
    # Bath 2: Elder Suite En-Suite Bath (X in [3.2, 5.3], Y in [10.6, 12.9])
    add_box_bounds("Floor_ElderBath2", 3.22, 5.28, 10.62, 12.88, FLOOR1_Z - 0.02, FLOOR1_Z + 0.005, mat=tile_bath, collection="Ground_Floor")
    # Bath 3: Shared East Full Bath between Bed 2 & Bed 3 (X in [9.0, 13.0], Y in [7.0, 9.0])
    add_box_bounds("Floor_EastBath3", 9.02, 12.95, 7.02, 8.98, FLOOR1_Z - 0.02, FLOOR1_Z + 0.005, mat=tile_bath, collection="Ground_Floor")

    # South Veranda (回廊): X in [-7.4, 7.4], Y in [5.0, 7.0]
    add_box_bounds("Plinth_Veranda", -7.4, 7.4, 4.9, 7.0, 0.0, PLINTH_H - 0.05, mat=plinth, collection="Ground_Floor")
    add_box_bounds("Floor_Veranda_Teak", -7.4, 7.4, 5.0, 7.0, PLINTH_H - 0.05, FLOOR1_Z - 0.02, mat=teak, collection="Ground_Floor")
    add_box_bounds("Veranda_Step_1", -3.4, 3.4, 4.55, 5.0, 0.0, 0.18, mat=plinth, collection="Ground_Floor")
    add_box_bounds("WestDining_Step", -7.35, -6.85, -3.45, -1.55, 0.0, 0.18, mat=plinth, collection="Ground_Floor")
    add_box_bounds("EastGym_Step", 6.85, 7.35, -3.45, -1.55, 0.0, 0.18, mat=plinth, collection="Ground_Floor")
    add_box_bounds("WestSouth_Step", -8.85, -7.55, -5.05, -4.50, 0.0, 0.18, mat=plinth, collection="Ground_Floor")
    add_box_bounds("NE_Garden_Step", 9.6, 11.4, 14.6, 15.10, 0.0, 0.18, mat=plinth, collection="Ground_Floor")

    # Smooth invisible walkable ramp colliders across ALL exterior thresholds
    for rname, loc, dims, rot in (
        ("Collider_EntryPorch_Ramp", (-13.65, 12.7, 0.16), (1.35, 2.25, 0.10), (0.0, math.radians(-16.0), 0.0)),
        ("Collider_Veranda_Ramp", (0.0, 4.72, 0.16), (6.80, 1.05, 0.10), (math.radians(17.0), 0.0, 0.0)),
        ("Collider_WestDining_Ramp", (-7.12, -2.50, 0.16), (1.05, 1.85, 0.10), (0.0, math.radians(17.0), 0.0)),
        ("Collider_EastGym_Ramp", (7.12, -2.50, 0.16), (1.05, 1.85, 0.10), (0.0, math.radians(-17.0), 0.0)),
        ("Collider_WestSouth_Ramp", (-8.20, -4.78, 0.16), (1.25, 1.05, 0.10), (math.radians(17.0), 0.0, 0.0)),
        ("Collider_NEGarden_Ramp", (10.50, 14.85, 0.16), (1.75, 1.05, 0.10), (math.radians(-17.0), 0.0, 0.0)),
    ):
        rc = add_box(rname, loc, dims, mat=plinth, collection="Colliders_Walkable")
        rc.rotation_euler = rot
        rc["collider_only"] = True

    # Veranda Columns + Warm Cove Strip
    for vx in (-7.1, -3.5, 3.5, 7.1):
        add_box_bounds(f"Veranda_Post_{vx:.1f}", vx - 0.08, vx + 0.08, 5.08, 5.24, FLOOR1_Z - 0.02, SLAB2_Z, mat=bronze, collection="Ground_Floor")
    add_box_bounds("Veranda_CoveLight", -7.0, 7.0, 5.28, 5.42, SLAB2_Z - 0.06, SLAB2_Z - 0.01, mat=mats["warm_cove"], collection="Ground_Floor")

    # =========================================================================
    # 2. GROUND FLOOR WALLS (v3 OPTIMAL 4-BED / 4-BATH + L-SHAPED INDOOR GALLERY)
    # =========================================================================
    # Outer North Wall: (-13.0, 14.5) -> (13.0, 14.5) (length 26.0 m), unified window head z1=2.85m
    add_wall_with_openings(
        "Wall_NorthExt", (-13.0, 14.5), (13.0, 14.5), FLOOR1_Z, WALL1_H, EXT_WALL_T,
        openings=[
            {"u0": 1.2, "u1": 4.4, "z0": 0.40, "z1": 2.85, "type": "window", "mullions": 3},  # Foyer north forest window
            {"u0": 6.4, "u1": 9.2, "z0": 0.40, "z1": 2.85, "type": "window", "mullions": 2},  # Gallery window W
            {"u0": 10.6, "u1": 15.4, "z0": 0.40, "z1": 2.85, "type": "window", "mullions": 4}, # Gallery center forest window
            {"u0": 16.8, "u1": 20.6, "z0": 0.40, "z1": 2.85, "type": "window", "mullions": 3}, # Gallery window E
            {"u0": 22.7, "u1": 24.3, "z0": 0.0, "z1": 2.45, "type": "open"},                  # NE Garden Door to Treehouse Study!
        ],
        wall_mat=plaster, frame_mat=bronze, glass_mat=glass, collection="Ground_Floor"
    )

    # Interior North Gallery South Wall (Y = 12.9):
    # SPLIT INTO TWO CLEAN SEGMENTS so X in [-5.4, +3.2] (Grand Living Room + Stairwell) has ZERO overhead header beam!
    add_wall_with_openings(
        "Wall_NorthCorridor_SW", (-7.4, 12.9), (-5.4, 12.9), FLOOR1_Z, WALL1_H, INT_WALL_T,
        openings=[
            {"u0": 0.5, "u1": 1.5, "z0": 0.0, "z1": 2.35, "type": "open"},  # Public Guest Bath 1 Door (X=-6.9..-5.9)
        ],
        wall_mat=plaster, frame_mat=walnut, glass_mat=glass, collection="Ground_Floor"
    )
    add_wall_with_openings(
        "Wall_NorthCorridor_SE", (3.2, 12.9), (13.0, 12.9), FLOOR1_Z, WALL1_H, INT_WALL_T,
        openings=[
            {"u0": 2.5, "u1": 3.6, "z0": 0.0, "z1": 2.35, "type": "open"},  # Bed 1 Elder Suite Door (X=5.7..6.8)
            {"u0": 4.2, "u1": 5.8, "z0": 0.0, "z1": 3.10, "type": "open"},  # Wide Open Portal into East Interior Corridor (X=7.4..9.0)!
        ],
        wall_mat=plaster, frame_mat=walnut, glass_mat=glass, collection="Ground_Floor"
    )

    # North Wing South Wall (facing courtyard/veranda): (-7.4, 7.0) -> (7.4, 7.0) (length 14.8 m), unified head z1=2.85m
    # Alcove [0..2.0], Grand Living Room [2.0..10.6], Elder Suite Bed 1 [10.6..14.8]
    add_wall_with_openings(
        "Wall_NorthSouthFacing", (-7.4, 7.0), (7.4, 7.0), FLOOR1_Z, WALL1_H, EXT_WALL_T,
        openings=[
            {"u0": 0.35, "u1": 1.65, "z0": 0.40, "z1": 2.85, "type": "window", "mullions": 1}, # Kitchen-Living Alcove sunlit window
            {"u0": 2.4, "u1": 4.6, "z0": 0.05, "z1": 2.85, "type": "window", "mullions": 2},   # Living window W
            {"u0": 4.6, "u1": 7.4, "z0": 0.0, "z1": 2.85, "type": "door", "mullions": 0, "leave_open": True}, # Wide Open Courtyard Portal (X=-2.8..0.0)
            {"u0": 7.4, "u1": 10.1, "z0": 0.05, "z1": 2.85, "type": "window", "mullions": 2},  # Living window E
            {"u0": 11.3, "u1": 14.1, "z0": 0.40, "z1": 2.85, "type": "window", "mullions": 2}, # Elder Suite South Courtyard Panorama!
        ],
        wall_mat=plaster, frame_mat=bronze, glass_mat=glass, collection="Ground_Floor"
    )

    # Public Bath 1 & Indoor Kitchen<->Living Connecting Alcove Partitions:
    # Solid acoustic wall separating Bath 1 (Y=9.6..12.9) from Connecting Alcove (Y=7.0..9.6)
    add_wall_with_openings("Part_PubBath1_S", (-7.4, 9.6), (-5.4, 9.6), FLOOR1_Z, WALL1_H, INT_WALL_T, [], plaster, walnut, glass, "Ground_Floor")
    # Solid Fireplace Backing Wall (X=-5.4, Y=8.8..12.9) + Wide Indoor Alcove<->Living Portal (Y=7.2..8.8)!
    add_wall_with_openings(
        "Part_PubBath1_E", (-5.4, 7.0), (-5.4, 12.9), FLOOR1_Z, WALL1_H, INT_WALL_T,
        openings=[{"u0": 0.2, "u1": 1.8, "z0": 0.0, "z1": 2.65, "type": "open"}],  # Indoor Kitchen<->Living Portal (Y=7.2..8.8)
        wall_mat=plaster, frame_mat=walnut, glass_mat=glass, collection="Ground_Floor"
    )

    # Solid Acoustic Partition separating Grand Living Room & Staircase from Bed 1 Elder En-Suite (X = +3.2)
    add_wall_with_openings("Part_Living_Elder", (3.2, 7.0), (3.2, 12.9), FLOOR1_Z, WALL1_H, INT_WALL_T, [], plaster, walnut, glass, "Ground_Floor")
    # Elder En-Suite Bath 2 (X in [3.2, 5.3], Y in [10.6, 12.9])
    add_wall_with_openings(
        "Part_ElderBath2_S", (3.2, 10.6), (5.3, 10.6), FLOOR1_Z, WALL1_H, INT_WALL_T,
        openings=[{"u0": 0.9, "u1": 1.8, "z0": 0.0, "z1": 2.25, "type": "open"}],  # En-Suite Door (X=4.1..5.0)
        wall_mat=plaster, frame_mat=walnut, glass_mat=glass, collection="Ground_Floor"
    )
    add_wall_with_openings("Part_ElderBath2_E", (5.3, 10.6), (5.3, 12.9), FLOOR1_Z, WALL1_H, INT_WALL_T, [], plaster, walnut, glass, "Ground_Floor")

    # --- WEST WING (Foyer + Dedicated Hallway + Side Laundry + Chef's Kitchen + 8-Seat Dining) ---
    add_wall_with_openings(
        "Wall_West_Outer", (-13.0, -4.5), (-13.0, 14.5), FLOOR1_Z, WALL1_H, EXT_WALL_T,
        openings=[
            {"u0": 1.0, "u1": 5.8, "z0": 0.40, "z1": 2.85, "type": "window", "mullions": 4},  # Dining view to Red Pavilion
            {"u0": 7.2, "u1": 10.6, "z0": 1.00, "z1": 2.85, "type": "window", "mullions": 3}, # Kitchen counter window
            {"u0": 12.6, "u1": 14.2, "z0": 1.00, "z1": 2.85, "type": "window", "mullions": 2}, # Enclosed Laundry window
            {"u0": 16.5, "u1": 17.9, "z0": 0.0, "z1": 2.55, "type": "open"},                  # Formal Entry Foyer Double Door
        ],
        wall_mat=plaster, frame_mat=bronze, glass_mat=glass, collection="Ground_Floor"
    )
    # West Wing Inner East Wall: (-7.4, -4.5) -> (-7.4, 14.5) (length 19.0 m)
    add_wall_with_openings(
        "Wall_West_Inner", (-7.4, -4.5), (-7.4, 14.5), FLOOR1_Z, WALL1_H, EXT_WALL_T,
        openings=[
            {"u0": 1.2, "u1": 2.8, "z0": 0.0, "z1": 2.85, "type": "door", "mullions": 0, "leave_open": True}, # Dining -> Courtyard slider
            {"u0": 2.8, "u1": 7.4, "z0": 0.05, "z1": 2.85, "type": "window", "mullions": 4},                  # Panoramic Courtyard Glass
            {"u0": 9.7, "u1": 11.1, "z0": 0.0, "z1": 2.45, "type": "open"},                                   # Kitchen -> Covered Veranda (Y=5.2..6.6)
            {"u0": 11.9, "u1": 13.3, "z0": 0.0, "z1": 2.65, "type": "open"},                                  # Indoor Hallway -> Alcove -> Living (Y=7.4..8.8)!
            {"u0": 17.5, "u1": 18.8, "z0": 0.0, "z1": 2.55, "type": "open"},                                  # Foyer -> North Gallery Corridor (Y=13.0..14.3)
        ],
        wall_mat=plaster, frame_mat=bronze, glass_mat=glass, collection="Ground_Floor"
    )
    add_wall_with_openings(
        "Wall_West_South", (-13.0, -4.5), (-7.4, -4.5), FLOOR1_Z, WALL1_H, EXT_WALL_T,
        openings=[
            {"u0": 0.8, "u1": 3.8, "z0": 0.40, "z1": 2.85, "type": "window", "mullions": 3}, # Panoramic South Dining Lake Window
            {"u0": 4.3, "u1": 5.3, "z0": 0.0, "z1": 2.45, "type": "open"},                   # South Garden Exit
        ],
        wall_mat=plaster, frame_mat=bronze, glass_mat=glass, collection="Ground_Floor"
    )
    # West Wing Interior Partitions (Dedicated 2.4m Hallway at X=-9.8..-7.4 + Side Enclosed Laundry at X=-13.0..-9.8!)
    add_wall_with_openings(
        "Part_Foyer_South", (-13.0, 10.4), (-7.4, 10.4), FLOOR1_Z, WALL1_H, INT_WALL_T,
        openings=[{"u0": 3.4, "u1": 5.4, "z0": 0.0, "z1": 2.65, "type": "open"}],  # Wide 2.0m Foyer->Hallway portal (X=-9.6..-7.6)
        wall_mat=plaster, frame_mat=walnut, glass_mat=glass, collection="Ground_Floor"
    )
    add_wall_with_openings(
        "Part_Laundry_South", (-13.0, 7.4), (-9.8, 7.4), FLOOR1_Z, WALL1_H, INT_WALL_T,
        openings=[],  # Solid wall behind Kitchen North counter — Hallway X=-9.8..-7.4 opens 100% seamlessly into Kitchen!
        wall_mat=plaster, frame_mat=walnut, glass_mat=glass, collection="Ground_Floor"
    )
    add_wall_with_openings(
        "Part_Laundry_East", (-9.8, 7.4), (-9.8, 10.4), FLOOR1_Z, WALL1_H, INT_WALL_T,
        openings=[{"u0": 1.0, "u1": 2.0, "z0": 0.0, "z1": 2.35, "type": "open"}],  # Side Enclosed Laundry Door (Y=8.4..9.4)!
        wall_mat=plaster, frame_mat=walnut, glass_mat=glass, collection="Ground_Floor"
    )

    # --- EAST WING (1.6m Courtyard Interior Corridor + Bed 2 + Shared Bath 3 + Bed 3 + Lakeside Study & Gym) ---
    # Realigned v9 openings strictly inside each room's partition bounds & unified head z1=2.85m
    add_wall_with_openings(
        "Wall_East_Outer", (13.0, -4.5), (13.0, 14.5), FLOOR1_Z, WALL1_H, EXT_WALL_T,
        openings=[
            {"u0": 0.9, "u1": 4.1, "z0": 0.40, "z1": 2.85, "type": "window", "mullions": 3},   # Gym east window (Y=-3.6..-0.4, clear of Study wall Y=0.2)
            {"u0": 5.3, "u1": 7.5, "z0": 0.40, "z1": 2.85, "type": "window", "mullions": 2},   # Study east bamboo-fountain window (Y=0.8..3.0, unobstructed!)
            {"u0": 8.7, "u1": 10.9, "z0": 0.40, "z1": 2.85, "type": "window", "mullions": 2},  # Bed 3 East Garden window (Y=4.2..6.4)
            {"u0": 11.9, "u1": 13.1, "z0": 1.55, "z1": 2.85, "type": "window", "mullions": 1}, # Shared Bath 3 high clerestory (Y=7.4..8.6)
            {"u0": 14.1, "u1": 16.8, "z0": 0.40, "z1": 2.85, "type": "window", "mullions": 3}, # Bed 2 NE Treehouse window (Y=9.6..12.3, clear of Y=12.9 wall)
            {"u0": 17.8, "u1": 18.6, "z0": 0.40, "z1": 2.85, "type": "window", "mullions": 1}, # North Gallery east end picture window (Y=13.3..14.1)
        ],
        wall_mat=plaster, frame_mat=bronze, glass_mat=glass, collection="Ground_Floor"
    )
    # East Wing Inner West Wall: (7.4, -4.5) -> (7.4, 12.9) (length 17.4 m), unified head z1=2.85m
    add_wall_with_openings(
        "Wall_East_Inner", (7.4, -4.5), (7.4, 12.9), FLOOR1_Z, WALL1_H, EXT_WALL_T,
        openings=[
            {"u0": 1.2, "u1": 2.8, "z0": 0.0, "z1": 2.85, "type": "door", "mullions": 0, "leave_open": True}, # Gym -> Courtyard slider (Y=-3.3..-1.7)
            {"u0": 2.8, "u1": 7.9, "z0": 0.05, "z1": 2.85, "type": "window", "mullions": 4},                  # Gym + Study Courtyard Glass (Y=-1.7..3.4)
            {"u0": 8.3, "u1": 11.3, "z0": 0.05, "z1": 2.85, "type": "window", "mullions": 3},                 # East Interior Corridor Sunlit Courtyard Glass (Y=3.8..6.8)!
        ],
        wall_mat=plaster, frame_mat=bronze, glass_mat=glass, collection="Ground_Floor"
    )
    add_wall_with_openings(
        "Wall_East_South", (7.4, -4.5), (13.0, -4.5), FLOOR1_Z, WALL1_H, EXT_WALL_T,
        openings=[{"u0": 0.8, "u1": 4.8, "z0": 0.40, "z1": 2.85, "type": "window", "mullions": 3}],
        wall_mat=plaster, frame_mat=bronze, glass_mat=glass, collection="Ground_Floor"
    )
    # East Interior Corridor East Wall (X = 9.0, Y = 3.6..12.9, length 9.3 m):
    # Separate private doors into Bed 3 (Y=5.6..6.6), Shared Bath 3 (Y=7.5..8.5), Bed 2 (Y=9.4..10.4)!
    add_wall_with_openings(
        "Part_EastCorridor_E", (9.0, 3.6), (9.0, 12.9), FLOOR1_Z, WALL1_H, INT_WALL_T,
        openings=[
            {"u0": 2.0, "u1": 3.0, "z0": 0.0, "z1": 2.35, "type": "open"}, # Bed 3 Door (Y=5.6..6.6)
            {"u0": 3.9, "u1": 4.9, "z0": 0.0, "z1": 2.35, "type": "open"}, # Shared Full Bath 3 Door (Y=7.5..8.5)
            {"u0": 5.8, "u1": 6.8, "z0": 0.0, "z1": 2.35, "type": "open"}, # Bed 2 Door (Y=9.4..10.4)
        ],
        wall_mat=plaster, frame_mat=walnut, glass_mat=glass, collection="Ground_Floor"
    )
    # East Wing Room Dividers (ALL stop at X = 9.0 so East Corridor X = 7.4..9.0 flows uninterrupted straight into Study & Gym!)
    add_wall_with_openings("Part_Bed2_Bath3", (9.0, 9.0), (13.0, 9.0), FLOOR1_Z, WALL1_H, INT_WALL_T, [], plaster, walnut, glass, "Ground_Floor")
    add_wall_with_openings("Part_Bath3_Bed3", (9.0, 7.0), (13.0, 7.0), FLOOR1_Z, WALL1_H, INT_WALL_T, [], plaster, walnut, glass, "Ground_Floor")
    add_wall_with_openings("Part_Bed3_Study", (9.0, 3.6), (13.0, 3.6), FLOOR1_Z, WALL1_H, INT_WALL_T, [], plaster, walnut, glass, "Ground_Floor")
    # Partial acoustic fin separating Study (Y=0.2..3.6) & Gym (Y=-4.5..0.2)
    add_wall_with_openings("Part_Study_Gym", (11.2, 0.2), (13.0, 0.2), FLOOR1_Z, WALL1_H, INT_WALL_T, [], plaster, walnut, glass, "Ground_Floor")

    # =========================================================================
    # 3. INTERACTIVE DOORS (Collection: Doors_Interactive — press E / click in Web!)
    # =========================================================================
    add_interactive_door("Door_Entry_L", (-13.0, 12.0, FLOOR1_Z), 0.70, 2.50, 0.06, 90.0, walnut, brass, "swing", 95.0)
    add_interactive_door("Door_Entry_R", (-13.0, 13.4, FLOOR1_Z), 0.70, 2.50, 0.06, -90.0, walnut, brass, "swing", -95.0)
    add_interactive_door("Door_Laundry", (-9.8, 8.4, FLOOR1_Z), 0.95, 2.30, 0.05, 90.0, walnut, brass, "swing", 85.0)
    add_interactive_door("Door_PublicBath1", (-6.9, 12.9, FLOOR1_Z), 0.95, 2.30, 0.05, 0.0, walnut, brass, "swing", -85.0)
    add_interactive_door("Door_ElderSuite", (5.7, 12.9, FLOOR1_Z), 1.05, 2.32, 0.05, 0.0, walnut, brass, "swing", -85.0)
    add_interactive_door("Door_Bed2", (9.0, 9.4, FLOOR1_Z), 0.95, 2.32, 0.05, 90.0, walnut, brass, "swing", -85.0)
    add_interactive_door("Door_Bath3", (9.0, 7.5, FLOOR1_Z), 0.95, 2.30, 0.05, 90.0, walnut, brass, "swing", -85.0)
    add_interactive_door("Door_Bed3", (9.0, 5.6, FLOOR1_Z), 0.95, 2.32, 0.05, 90.0, walnut, brass, "swing", -85.0)
    add_interactive_door("Door_NE_Garden", (9.7, 14.5, FLOOR1_Z), 1.50, 2.40, 0.06, 0.0, glass, brass, "swing", 90.0, is_glass=True, frame_mat=bronze)
    # 2F Master Bath 4 direct frosted glass access door out onto 2F West Terrace Outdoor Onsen!
    add_interactive_door("Door_Onsen_2F", (-5.4, 12.4, FLOOR2_Z), 0.90, 2.32, 0.05, 90.0, glass, brass, "swing", 85.0, is_glass=True, frame_mat=bronze)
    # Living room & courtyard glass sliders + Private 2F Master Suite Entry Door + Treehouse Gate!
    dlv = add_interactive_door("Door_Living_Slider", (-2.8, 7.0, FLOOR1_Z), 2.80, 2.80, 0.06, 0.0, glass, brass, "slide", 0.0, slide_vec=(2.6, 0.0, 0.0), is_glass=True, frame_mat=bronze)
    dlv["door_label"] = "客厅中庭推拉门"
    d_din = add_interactive_door("Door_Dining_Courtyard", (-7.4, -3.3, FLOOR1_Z), 1.60, 2.80, 0.05, 90.0, glass, brass, "slide", 0.0, slide_vec=(0.0, 1.45, 0.0), is_glass=True, frame_mat=bronze)
    d_din["door_label"] = "餐厅中庭推拉门"
    d_gym = add_interactive_door("Door_Gym_Courtyard", (7.4, -3.3, FLOOR1_Z), 1.60, 2.80, 0.05, 90.0, glass, brass, "slide", 0.0, slide_vec=(0.0, 1.45, 0.0), is_glass=True, frame_mat=bronze)
    d_gym["door_label"] = "健身房中庭推拉门"
    # 2F Master Suite Solid Acoustic Entry Door off 2F Stair Top Landing
    ms_door = add_interactive_door("Door_Master2F_Suite", (1.72, 13.05, FLOOR2_Z + 0.03), 0.96, 2.34, 0.05, 90.0, walnut, brass, "swing", 90.0)
    ms_door["door_label"] = "二楼主卧套房门"
    # 2F Exterior Terrace Glass Sliders (aligned to z1=2.75m)
    m2s = add_interactive_door("Door_Master2F_South", (-1.6, 7.2, FLOOR2_Z), 2.40, 2.70, 0.05, 0.0, glass, brass, "slide", 0.0, slide_vec=(-2.1, 0.0, 0.0), is_glass=True, frame_mat=bronze)
    m2s["door_label"] = "主卧南露台推拉门"
    m2w = add_interactive_door("Door_Master2F_West", (-5.4, 7.6, FLOOR2_Z), 1.80, 2.70, 0.05, 90.0, glass, brass, "slide", 0.0, slide_vec=(0.0, 1.5, 0.0), is_glass=True, frame_mat=bronze)
    m2w["door_label"] = "主卧西露台推拉门"
    m2e = add_interactive_door("Door_Master2F_East", (5.4, 8.0, FLOOR2_Z), 2.00, 2.70, 0.05, 90.0, glass, brass, "slide", 0.0, slide_vec=(0.0, 1.7, 0.0), is_glass=True, frame_mat=bronze)
    m2e["door_label"] = "二层东露台推拉门"
    # Lockable bronze-glass 2F security gate controlling exclusive Canopy Skybridge access to Treehouse Study!
    sky_gate = add_interactive_door("Door_Skybridge_2F", (10.58, 14.0, FLOOR2_Z + 0.04), 1.24, 1.14, 0.045, 0.0, glass, brass, "swing", -92.0, is_glass=True, frame_mat=bronze)
    sky_gate["door_label"] = "树梢空中吊桥安全门"

    # =========================================================================
    # 4. ZERO-LIP WALKABLE OAK STAIRCASE (Living Room East -> 2F Open Landing)
    # =========================================================================
    # Generous 1.30m clear width at X in [1.85, 3.15], climbing from Y=8.35 to Y=13.05
    # leaving a 1.34m deep top landing (Y=13.05..14.39) with ZERO lintel beam and ZERO slab lip!
    num_steps = 18
    st_x = 2.50
    st_y0, st_y1 = 8.35, 13.05
    top_z = FLOOR2_Z + 0.03  # Exact finished oak surface on 2F (4.08m)
    for s in range(num_steps):
        t = (s + 0.5) / num_steps
        sy = st_y0 + (st_y1 - st_y0) * t
        sz = FLOOR1_Z + (top_z - FLOOR1_Z) * ((s + 1) / num_steps) - 0.03
        add_box(f"Stair_Tread_{s+1}", (st_x, sy, sz), (1.26, 0.28, 0.06), mat=walnut, collection="Ground_Floor", bevel=0.008)
    # Sleek bronze stair handrail positioned cleanly along West stairwell edge (X=1.86)
    stair_len = math.hypot(st_y1 - st_y0, top_z - FLOOR1_Z)
    stair_ang = math.atan2(top_z - FLOOR1_Z, st_y1 - st_y0)
    rail = add_box("Stair_Handrail", (1.86, 0.5 * (st_y0 + 0.35 + st_y1), 0.5 * (FLOOR1_Z + 0.25 + top_z) + 0.92), (0.045, stair_len - 0.35, 0.045), mat=bronze, collection="Ground_Floor")
    rail.rotation_euler = (stair_ang, 0.0, 0.0)

    # Continuous 3-segment single-sided walkable stair surface (Ramp -> 17.7° Crest Rollover -> Flat 2F Landing)
    # ZERO vertical front/crest face anywhere so the Three.js capsule rolls seamlessly onto 2F without ever snagging!
    bm_st = bmesh.new()
    rx0, rx1 = 1.82, 3.18
    pts_y_z = [
        (st_y0 - 0.15, FLOOR1_Z),          # Bottom flush with 1F oak floor
        (st_y1 - 0.30, top_z - 0.16),      # End of main 38° slope (Y = 12.75)
        (st_y1 + 0.20, top_z),             # Smooth 17.7° crest rollover to exact 2F oak height (Y = 13.25, Z = 4.08)
        (14.38,        top_z),             # Continuous flat 2F top landing straight to North Wall!
    ]
    rows = []
    for py, pz in pts_y_z:
        rows.append((bm_st.verts.new((rx0, py, pz)), bm_st.verts.new((rx1, py, pz))))
    for i in range(len(rows) - 1):
        v00, v10 = rows[i]
        v01, v11 = rows[i + 1]
        bm_st.faces.new((v00, v10, v11, v01))  # Upward-facing normal (+Z)
    stair_surf = create_mesh_obj("Collider_Stair2F_Surface", bm_st, mat=walnut, collection="Colliders_Walkable")
    stair_surf["collider_only"] = True

    # =========================================================================
    # 5. SECOND FLOOR MASTER SUITE + PRIVATE ENTRY PARTITION + ~255m2 U-SHAPED SKY TERRACES
    # =========================================================================
    # Structural 2nd Floor Slab with wide stairwell opening at X in [1.82, 3.18], Y in [8.20, 13.80]
    add_box_bounds("Slab2_Main_W", -13.1, 1.82, 6.9, 14.6, SLAB2_Z, FLOOR2_Z, mat=plaster, collection="Second_Floor")
    add_box_bounds("Slab2_Main_E", 3.18, 13.1, 6.9, 14.6, SLAB2_Z, FLOOR2_Z, mat=plaster, collection="Second_Floor")
    add_box_bounds("Slab2_Stair_N", 1.82, 3.18, 13.80, 14.6, SLAB2_Z, FLOOR2_Z, mat=plaster, collection="Second_Floor")
    add_box_bounds("Slab2_Stair_S", 1.82, 3.18, 6.9, 8.20, SLAB2_Z, FLOOR2_Z, mat=plaster, collection="Second_Floor")
    # Extended 2F Roof-Terrace Cover Slab & Full Walkable West/East Wing Flat Roof Slabs (in Second_Floor!)
    add_box_bounds("Slab2_Veranda_Cover", -13.10, 13.10, 5.0, 6.95, SLAB2_Z, FLOOR2_Z - 0.01, mat=plaster, collection="Second_Floor")
    add_box_bounds("Slab2_WestWing", -13.10, -7.30, -4.60, 5.05, SLAB2_Z, FLOOR2_Z - 0.01, mat=plaster, collection="Second_Floor")
    add_box_bounds("Slab2_EastWing", 7.30, 13.10, -4.60, 5.05, SLAB2_Z, FLOOR2_Z - 0.01, mat=plaster, collection="Second_Floor")

    # Crisp dark-bronze perimeter coping fascia & under-eave courtyard cove lighting wrapping full U-shaped Sky Terrace
    add_box_bounds("Terrace2_Fascia_W", -13.14, -12.96, -4.64, 14.64, SLAB2_Z - 0.02, FLOOR2_Z + 0.05, mat=bronze, collection="Second_Floor")
    add_box_bounds("Terrace2_Fascia_E", 12.96, 13.14, -4.64, 14.64, SLAB2_Z - 0.02, FLOOR2_Z + 0.05, mat=bronze, collection="Second_Floor")
    add_box_bounds("Terrace2_Fascia_WestWing_S", -13.14, -7.26, -4.64, -4.48, SLAB2_Z - 0.02, FLOOR2_Z + 0.05, mat=bronze, collection="Second_Floor")
    add_box_bounds("Terrace2_Fascia_EastWing_S", 7.26, 13.14, -4.64, -4.48, SLAB2_Z - 0.02, FLOOR2_Z + 0.05, mat=bronze, collection="Second_Floor")
    add_box_bounds("Terrace2_Fascia_WestWing_In", -7.42, -7.26, -4.48, 5.04, SLAB2_Z - 0.02, FLOOR2_Z + 0.05, mat=bronze, collection="Second_Floor")
    add_box_bounds("Terrace2_Fascia_EastWing_In", 7.26, 7.42, -4.48, 5.04, SLAB2_Z - 0.02, FLOOR2_Z + 0.05, mat=bronze, collection="Second_Floor")
    add_box_bounds("Terrace2_Fascia_Center_S", -7.30, 7.30, 4.94, 5.04, SLAB2_Z - 0.02, FLOOR2_Z + 0.05, mat=bronze, collection="Second_Floor")
    add_box_bounds("WingEave_Cove_W", -7.39, -7.33, -4.20, 4.80, SLAB2_Z - 0.05, SLAB2_Z, mat=mats["warm_cove"], collection="Second_Floor")
    add_box_bounds("WingEave_Cove_E", 7.33, 7.39, -4.20, 4.80, SLAB2_Z - 0.05, SLAB2_Z, mat=mats["warm_cove"], collection="Second_Floor")

    # South Veranda Neo-Chinese Beauty Benches (`美人靠`) along Y=5.12..5.56 (flanking central veranda steps cleanly!)
    for bside, bx0, bx1 in (("W", -6.45, -3.95), ("E", 3.95, 6.45)):
        add_box_bounds(f"Veranda_BenchSeat_{bside}", bx0, bx1, 5.14, 5.56, FLOOR1_Z + 0.38, FLOOR1_Z + 0.44, mat=walnut, collection="Ground_Floor")
        add_box_bounds(f"Veranda_BenchBack_{bside}", bx0, bx1, 5.10, 5.16, FLOOR1_Z + 0.44, FLOOR1_Z + 0.86, mat=walnut, collection="Ground_Floor")
        add_box(f"Veranda_BenchLegL_{bside}", (bx0 + 0.12, 5.35, FLOOR1_Z + 0.19), (0.08, 0.36, 0.38), mat=walnut, collection="Ground_Floor")
        add_box(f"Veranda_BenchLegR_{bside}", (bx1 - 0.12, 5.35, FLOOR1_Z + 0.19), (0.08, 0.36, 0.38), mat=walnut, collection="Ground_Floor")

    # 2nd-Floor U-Shaped ~255m2 Continuous Teak Sky Terrace (North Wrap + Full West & East Wing Flat Roof Decks!)
    add_box_bounds("Terrace2_Teak_W", -12.96, -5.4, 5.05, 14.0, FLOOR2_Z - 0.01, FLOOR2_Z + 0.04, mat=teak, collection="Second_Floor")
    add_box_bounds("Terrace2_Teak_E", 5.4, 12.96, 5.05, 14.0, FLOOR2_Z - 0.01, FLOOR2_Z + 0.04, mat=teak, collection="Second_Floor")
    add_box_bounds("Terrace2_Teak_Front", -5.4, 5.4, 5.05, 7.25, FLOOR2_Z - 0.01, FLOOR2_Z + 0.04, mat=teak, collection="Second_Floor")
    add_box_bounds("Terrace2_Teak_WestWing", -12.96, -7.42, -4.48, 5.06, FLOOR2_Z - 0.01, FLOOR2_Z + 0.04, mat=teak, collection="Second_Floor")
    add_box_bounds("Terrace2_Teak_EastWing", 7.42, 12.96, -4.48, 5.06, FLOOR2_Z - 0.01, FLOOR2_Z + 0.04, mat=teak, collection="Second_Floor")
    add_box_bounds("Floor2_MasterOak_W", -5.4, 1.82, 7.2, 12.2, FLOOR2_Z - 0.01, top_z, mat=oak, collection="Second_Floor")
    add_box_bounds("Floor2_Hall_N", -0.5, 1.82, 12.2, 14.4, FLOOR2_Z - 0.01, top_z, mat=oak, collection="Second_Floor")
    add_box_bounds("Floor2_TeaOak_E", 3.18, 5.4, 7.2, 14.4, FLOOR2_Z - 0.01, top_z, mat=oak, collection="Second_Floor")
    add_box_bounds("Floor2_Landing_N", 1.82, 3.18, 13.05, 14.4, top_z - 0.04, top_z, mat=oak, collection="Second_Floor")
    add_box_bounds("Floor2_Landing_S", 1.82, 3.18, 7.2, 8.20, FLOOR2_Z - 0.01, top_z, mat=oak, collection="Second_Floor")
    add_box_bounds("Floor2_MasterBath4", -5.4, -0.5, 12.2, 14.4, FLOOR2_Z - 0.01, top_z + 0.005, mat=tile_bath, collection="Second_Floor")

    # 2F Master Volume Outer Walls: X in [-5.4, 5.4], Y in [7.2, 14.5] — unified z1 = 2.75m, solid piers at X=1.72!
    add_wall_with_openings(
        "Wall2_Master_South", (-5.4, 7.2), (5.4, 7.2), FLOOR2_Z, WALL2_H, 0.22,
        openings=[
            {"u0": 0.6, "u1": 3.8, "z0": 0.05, "z1": 2.75, "type": "window", "mullions": 3},
            {"u0": 3.8, "u1": 6.2, "z0": 0.0, "z1": 2.75, "type": "door", "mullions": 0, "leave_open": True},
            {"u0": 7.5, "u1": 10.2, "z0": 0.05, "z1": 2.75, "type": "window", "mullions": 2},
        ],
        wall_mat=plaster, frame_mat=bronze, glass_mat=glass, collection="Second_Floor"
    )
    add_wall_with_openings(
        "Wall2_Master_North", (-5.4, 14.5), (5.4, 14.5), FLOOR2_Z, WALL2_H, 0.22,
        openings=[
            {"u0": 0.8, "u1": 4.4, "z0": 0.40, "z1": 2.75, "type": "window", "mullions": 3},  # Soaking Tub Forest Window
            {"u0": 5.4, "u1": 6.5, "z0": 0.40, "z1": 2.75, "type": "window", "mullions": 1},  # Private Master Hallway Window
            {"u0": 7.5, "u1": 10.1, "z0": 0.40, "z1": 2.75, "type": "window", "mullions": 2}, # Public Stair Hall & Tea Lounge Forest Window
        ],
        wall_mat=plaster, frame_mat=bronze, glass_mat=glass, collection="Second_Floor"
    )
    # West Wall keeps door south (Y=7.6..9.4), Closet window (Y=10.9..12.0), AND direct Master Bath 4 access door to Onsen (Y=12.4..13.3)!
    add_wall_with_openings(
        "Wall2_Master_West", (-5.4, 7.2), (-5.4, 14.5), FLOOR2_Z, WALL2_H, 0.22,
        openings=[
            {"u0": 0.4, "u1": 2.2, "z0": 0.0, "z1": 2.75, "type": "door", "mullions": 0, "leave_open": True}, # To West Terrace (Y=7.6..9.4)
            {"u0": 3.7, "u1": 4.8, "z0": 0.40, "z1": 2.75, "type": "window", "mullions": 1},                   # Closet window (Y=10.9..12.0)
            {"u0": 5.2, "u1": 6.1, "z0": 0.0, "z1": 2.38, "type": "open"},                                    # Bath 4 -> Outdoor Onsen door (Y=12.4..13.3)!
        ],
        wall_mat=plaster, frame_mat=bronze, glass_mat=glass, collection="Second_Floor"
    )
    add_wall_with_openings(
        "Wall2_Master_East", (5.4, 7.2), (5.4, 14.5), FLOOR2_Z, WALL2_H, 0.22,
        openings=[
            {"u0": 0.8, "u1": 2.8, "z0": 0.0, "z1": 2.75, "type": "door", "mullions": 0, "leave_open": True}, # To East Terrace (Treehouse view!)
            {"u0": 3.2, "u1": 6.2, "z0": 0.40, "z1": 2.75, "type": "window", "mullions": 3},
        ],
        wall_mat=plaster, frame_mat=bronze, glass_mat=glass, collection="Second_Floor"
    )

    # Code-Compliant Full-Height Through-Roof Stone Chimney (flush inside 2F exterior wall below ceiling; pierces Roof_Master_2F above!)
    add_box_bounds("Fireplace_Chimney2F_Interior", -5.29, -4.70, 9.62, 10.62, FLOOR2_Z, TOP2_Z + 0.35, mat=travertine, collection="Second_Floor")
    add_box_bounds("Fireplace_ChimneyStack", -5.50, -4.72, 9.65, 10.60, TOP2_Z + 0.10, 9.75, mat=travertine, collection="Second_Floor")
    add_box_bounds("Fireplace_ChimneyFlashing", -5.64, -4.60, 9.54, 10.72, 8.35, 8.68, mat=bronze, collection="Second_Floor")
    add_box_bounds("Fireplace_ChimneyCrown", -5.60, -4.64, 9.57, 10.68, 9.72, 9.86, mat=plinth, collection="Second_Floor")
    add_cylinder("Fireplace_FlueLiner", (-5.12, 10.125, 9.92), 0.18, 0.20, mat=mats["black_matte"], collection="Second_Floor", segments=16)
    add_box_bounds("Fireplace_ChimneyCap", -5.56, -4.68, 9.61, 10.64, 10.06, 10.15, mat=bronze, collection="Second_Floor")
    for cx_p in (-5.48, -4.76):
        for cy_p in (9.68, 10.56):
            add_box(f"Fireplace_CapPost_{cx_p:.2f}_{cy_p:.2f}", (cx_p, cy_p, 9.96), (0.045, 0.045, 0.24), mat=bronze, collection="Second_Floor")

    # 2F Interior Partitions (including full acoustic Master Suite privacy wall along X=1.72!)
    add_wall_with_openings("Part2_MasterBath_S", (-5.4, 12.2), (-0.5, 12.2), FLOOR2_Z, WALL2_H, INT_WALL_T,
                           [{"u0": 1.0, "u1": 2.0, "z0": 0.0, "z1": 2.38, "type": "open"}], plaster, walnut, glass, "Second_Floor")
    add_wall_with_openings("Part2_MasterBath_E", (-0.5, 12.2), (-0.5, 14.5), FLOOR2_Z, WALL2_H, INT_WALL_T, [], plaster, walnut, glass, "Second_Floor")
    add_wall_with_openings("Part2_Closet_E", (-3.1, 10.2), (-3.1, 12.2), FLOOR2_Z, WALL2_H, INT_WALL_T,
                           [{"u0": 0.2, "u1": 1.6, "z0": 0.0, "z1": 2.38, "type": "open"}], plaster, walnut, glass, "Second_Floor")
    add_wall_with_openings("Part2_MasterEntry_E", (1.72, 7.2), (1.72, 14.5), FLOOR2_Z, WALL2_H, INT_WALL_T,
                           [{"u0": 5.85, "u1": 6.85, "z0": 0.0, "z1": 2.38, "type": "open"}], plaster, walnut, glass, "Second_Floor")

    # South Balcony Partial Cedar Slatted Privacy Screen at X=1.72 (keeps Y=5.10..6.28 wide open promenade!)
    add_box_bounds("Balcony2_PrivacyFrame", 1.68, 1.76, 6.28, 7.16, FLOOR2_Z + 2.26, FLOOR2_Z + 2.34, mat=bronze, collection="Second_Floor")
    for psl in range(5):
        py_sl = 6.36 + psl * 0.18
        add_box_bounds(f"Balcony2_PrivacySlat_{psl}", 1.69, 1.75, py_sl - 0.025, py_sl + 0.025, FLOOR2_Z + 0.04, FLOOR2_Z + 2.26, mat=cedar, collection="Second_Floor")

    # East stairwell glass balustrade stopping STRICTLY at Y = 13.02 (West edge now enclosed by Part2_MasterEntry_E!)
    add_box_bounds("Stair2_GuardRail_E", 3.19, 3.24, 8.20, 13.02, FLOOR2_Z, FLOOR2_Z + 1.05, mat=glass_rail, collection="Second_Floor")
    add_box_bounds("Stair2_GuardTop_E", 3.17, 3.26, 8.18, 13.04, FLOOR2_Z + 1.03, FLOOR2_Z + 1.08, mat=bronze, collection="Second_Floor")

    # Vertical Cedar Louver Screens flanking 2nd-floor south facade
    for lx in (-5.25, -4.98, -4.71, 4.71, 4.98, 5.25):
        add_box_bounds(f"Louver2_{lx:.2f}", lx - 0.032, lx + 0.032, 7.02, 7.16, FLOOR2_Z, TOP2_Z, mat=cedar, collection="Second_Floor")

    # 2F East Terrace Slatted Cedar Pergola (lightweight shade canopy over East sky lounge, X=6.4..11.6, Y=7.8..13.0)
    perg_z = FLOOR2_Z + 2.65
    for px_p in (6.45, 11.55):
        for py_p in (7.85, 12.95):
            add_box_bounds(f"Pergola2_Post_{px_p:.2f}_{py_p:.2f}", px_p - 0.055, px_p + 0.055, py_p - 0.055, py_p + 0.055, FLOOR2_Z + 0.04, perg_z, mat=bronze, collection="Second_Floor")
    add_box_bounds("Pergola2_Beam_W", 6.38, 6.52, 7.78, 13.02, perg_z - 0.05, perg_z + 0.12, mat=bronze, collection="Second_Floor")
    add_box_bounds("Pergola2_Beam_E", 11.48, 11.62, 7.78, 13.02, perg_z - 0.05, perg_z + 0.12, mat=bronze, collection="Second_Floor")
    add_box_bounds("Pergola2_Beam_S", 6.45, 11.55, 7.78, 7.92, perg_z - 0.05, perg_z + 0.12, mat=bronze, collection="Second_Floor")
    add_box_bounds("Pergola2_Beam_N", 6.45, 11.55, 12.88, 13.02, perg_z - 0.05, perg_z + 0.12, mat=bronze, collection="Second_Floor")
    add_box_bounds("Pergola2_CoveStrip", 6.52, 6.56, 8.20, 12.60, perg_z - 0.04, perg_z + 0.02, mat=mats["warm_cove"], collection="Second_Floor")
    for si in range(15):
        sy_p = 8.05 + (12.75 - 8.05) * (si / 14.0)
        add_box_bounds(f"Pergola2_Slat_{si}", 6.42, 11.58, sy_p - 0.025, sy_p + 0.025, perg_z + 0.03, perg_z + 0.14, mat=cedar, collection="Second_Floor")

    # 2F West Terrace Semi-Sunken Basalt & Cedar Outdoor Onsen Hot Tub (X in [-12.15, -9.35], Y in [11.35, 13.75])
    on_z = FLOOR2_Z + 0.04
    add_box_bounds("Onsen2F_RimS", -12.15, -9.35, 11.35, 11.58, on_z, on_z + 0.56, mat=plinth, collection="Second_Floor")
    add_box_bounds("Onsen2F_RimN", -12.15, -9.35, 13.52, 13.75, on_z, on_z + 0.56, mat=plinth, collection="Second_Floor")
    add_box_bounds("Onsen2F_RimW", -12.15, -11.92, 11.35, 13.75, on_z, on_z + 0.56, mat=plinth, collection="Second_Floor")
    add_box_bounds("Onsen2F_RimE", -9.58, -9.35, 11.35, 13.75, on_z, on_z + 0.56, mat=plinth, collection="Second_Floor")
    add_box_bounds("Onsen2F_Bed", -11.92, -9.58, 11.58, 13.52, on_z, on_z + 0.08, mat=mats["roof_ridge"], collection="Second_Floor")
    add_box_bounds("Onsen2F_Bench", -11.90, -9.60, 13.05, 13.50, on_z + 0.08, on_z + 0.28, mat=cedar, collection="Second_Floor")
    add_box_bounds("Onsen2F_StepIn", -9.35, -8.92, 11.95, 13.05, on_z, on_z + 0.28, mat=cedar, collection="Second_Floor")
    add_box_bounds("Onsen2F_Spout", -12.05, -11.72, 12.35, 12.75, on_z + 0.56, on_z + 0.84, mat=plinth, collection="Second_Floor")
    add_cylinder("Onsen2F_SpoutPipe", (-11.68, 12.55, on_z + 0.72), 0.025, 0.24, mat=mats["bamboo_green"], collection="Second_Floor", segments=8, rot_euler=(0.0, math.radians(82.0), 0.0))
    add_cylinder("Onsen2F_Foam", (-11.56, 12.55, on_z + 0.56), 0.022, 0.26, mat=mats["water_foam"], collection="Water", segments=8)
    add_box_bounds("Onsen2F_Cove", -11.90, -9.60, 11.58, 11.63, on_z + 0.42, on_z + 0.46, mat=mats["warm_cove"], collection="Second_Floor")
    add_box_bounds("Onsen2F_Water", -11.91, -9.59, 11.59, 13.51, on_z + 0.45, on_z + 0.47, mat=mats["water_artificial"], collection="Water")
    # Cedar privacy slat screen wrapping West & North sides of Onsen (keeps South lake vista 100% open!)
    add_box_bounds("Onsen2F_ScreenFrameW", -12.32, -12.24, 11.15, 13.92, on_z + 1.66, on_z + 1.76, mat=bronze, collection="Second_Floor")
    add_box_bounds("Onsen2F_ScreenFrameN", -12.32, -9.20, 13.84, 13.92, on_z + 1.66, on_z + 1.76, mat=bronze, collection="Second_Floor")
    for sy_s in range(9):
        add_box_bounds(f"Onsen2F_SlatW_{sy_s}", -12.31, -12.25, 11.22 + sy_s * 0.32 - 0.025, 11.22 + sy_s * 0.32 + 0.025, on_z, on_z + 1.68, mat=cedar, collection="Second_Floor")
    for sx_s in range(10):
        add_box_bounds(f"Onsen2F_SlatN_{sx_s}", -12.18 + sx_s * 0.32 - 0.025, -12.18 + sx_s * 0.32 + 0.025, 13.85, 13.91, on_z, on_z + 1.68, mat=cedar, collection="Second_Floor")

    # Canopy Skybridge linking 2F East Terrace (Y=14.0, Z=4.09) straight into Treehouse Study Landing (Y=17.42, Z=3.87)
    # Upgraded v6 Child/Night-Safe Guardrails: 1.14m walnut top rail + full laminated safety glass + <=10cm bronze pickets + low LED footlights!
    sb_x0, sb_x1, sb_y0, sb_y1, sb_z0, sb_z1 = 10.55, 11.85, 14.00, 17.42, FLOOR2_Z + 0.04, 3.87
    sb_len = math.hypot(sb_y1 - sb_y0, sb_z1 - sb_z0)
    sb_ang = math.atan2(sb_z1 - sb_z0, sb_y1 - sb_y0)
    for ti in range(14):
        frac = (ti + 0.5) / 14.0
        ty_s = sb_y0 + (sb_y1 - sb_y0) * frac
        tz_s = sb_z0 + (sb_z1 - sb_z0) * frac
        add_box(f"Skybridge_Plank_{ti}", (0.5 * (sb_x0 + sb_x1), ty_s, tz_s - 0.02), (1.26, 0.21, 0.045), mat=teak, collection="Second_Floor", bevel=0.006)
    bm_sb_bals = bmesh.new()
    for sx_e in (sb_x0 + 0.04, sb_x1 - 0.04):
        st_b = add_box(f"Skybridge_Stringer_{sx_e:.2f}", (sx_e, 0.5 * (sb_y0 + sb_y1), 0.5 * (sb_z0 + sb_z1) - 0.07), (0.06, sb_len, 0.09), mat=bronze, collection="Second_Floor")
        st_b.rotation_euler = (sb_ang, 0.0, 0.0)
        curb_b = add_box(f"Skybridge_ToeCurb_{sx_e:.2f}", (sx_e, 0.5 * (sb_y0 + sb_y1), 0.5 * (sb_z0 + sb_z1) + 0.04), (0.045, sb_len, 0.055), mat=bronze, collection="Second_Floor")
        curb_b.rotation_euler = (sb_ang, 0.0, 0.0)
        foot_l = add_box(f"Skybridge_FootLight_{sx_e:.2f}", (sx_e + (-0.032 if sx_e > 11.2 else 0.032), 0.5 * (sb_y0 + sb_y1), 0.5 * (sb_z0 + sb_z1) + 0.04), (0.015, sb_len - 0.20, 0.024), mat=mats["warm_cove"], collection="Second_Floor")
        foot_l.rotation_euler = (sb_ang, 0.0, 0.0)
        sg_b = add_box(f"Skybridge_SafetyGlass_{sx_e:.2f}", (sx_e, 0.5 * (sb_y0 + sb_y1), 0.5 * (sb_z0 + sb_z1) + 0.56), (0.02, sb_len - 0.08, 1.02), mat=glass_rail, collection="Second_Floor")
        sg_b.rotation_euler = (sb_ang, 0.0, 0.0)
        hr = add_box(f"Skybridge_Handrail_{sx_e:.2f}", (sx_e, 0.5 * (sb_y0 + sb_y1), 0.5 * (sb_z0 + sb_z1) + 1.12), (0.055, sb_len, 0.05), mat=walnut, collection="Second_Floor")
        hr.rotation_euler = (sb_ang, 0.0, 0.0)
        for py_t, pz_t in ((sb_y0 + 0.04, sb_z0), (sb_y1 - 0.04, sb_z1)):
            add_box_bounds(f"Skybridge_Tower_{sx_e:.2f}_{py_t:.1f}", sx_e - 0.045, sx_e + 0.045, py_t - 0.045, py_t + 0.045, pz_t, pz_t + 1.38, mat=bronze, collection="Second_Floor")
            add_box(f"Skybridge_Glow_{sx_e:.2f}_{py_t:.1f}", (sx_e, py_t, pz_t + 1.44), (0.09, 0.09, 0.11), mat=mats["warm_lantern"], collection="Second_Floor")
        # Dense vertical bronze safety balusters spaced <= 0.10m (32 pickets along 3.4m span)
        n_pickets_sb = 32
        for h_idx in range(1, n_pickets_sb):
            hf = h_idx / n_pickets_sb
            hy = sb_y0 + (sb_y1 - sb_y0) * hf
            hz = sb_z0 + (sb_z1 - sb_z0) * hf
            res_p = bmesh.ops.create_cube(bm_sb_bals, size=1.0)
            bmesh.ops.scale(bm_sb_bals, vec=Vector((0.022, 0.022, 1.06)), verts=res_p["verts"])
            bmesh.ops.translate(bm_sb_bals, vec=Vector((sx_e, hy, hz + 0.56)), verts=res_p["verts"])
    create_mesh_obj("Skybridge_SafetyBalusters", bm_sb_bals, mat=bronze, collection="Second_Floor", smooth=False)

    # Walkable upward-facing Canopy Skybridge collider
    bm_sb = bmesh.new()
    v00 = bm_sb.verts.new((sb_x0 - 0.04, sb_y0 - 0.08, sb_z0))
    v10 = bm_sb.verts.new((sb_x1 + 0.04, sb_y0 - 0.08, sb_z0))
    v11 = bm_sb.verts.new((sb_x1 + 0.04, sb_y1 + 0.08, sb_z1))
    v01 = bm_sb.verts.new((sb_x0 - 0.04, sb_y1 + 0.08, sb_z1))
    bm_sb.faces.new((v00, v10, v11, v01))
    sb_col = create_mesh_obj("Collider_Canopy_Skybridge", bm_sb, mat=teak, collection="Colliders_Walkable")
    sb_col["collider_only"] = True

    # Continuous U-Shaped Frameless Glass Railings enclosing the ~255m2 Wing+2F Sky Terrace (split at Canopy Skybridge!)
    rail_h = 1.10
    rail_segments = [
        ((-12.96, -4.48), (-12.96, 14.0)),
        ((-12.96, -4.48), (-7.44, -4.48)),
        ((-7.44, -4.48), (-7.44, 5.08)),
        ((-7.44, 5.08), (7.44, 5.08)),
        ((7.44, 5.08), (7.44, -4.48)),
        ((7.44, -4.48), (12.96, -4.48)),
        ((12.96, -4.48), (12.96, 14.0)),
        ((-12.96, 14.0), (-5.4, 14.0)),
        ((5.4, 14.0), (10.55, 14.0)),
        ((11.85, 14.0), (12.96, 14.0)),
    ]
    for idx, (p0, p1) in enumerate(rail_segments):
        v0, v1 = Vector((p0[0], p0[1], 0.0)), Vector((p1[0], p1[1], 0.0))
        seg = v1 - v0
        mid = 0.5 * (v0 + v1)
        ang = math.degrees(math.atan2(seg.y, seg.x))
        add_box(f"Rail2_Glass_{idx}", (mid.x, mid.y, FLOOR2_Z + 0.5 * rail_h), (seg.length, 0.025, rail_h - 0.04), mat=glass_rail, collection="Second_Floor", rot_z_deg=ang)
        add_box(f"Rail2_Top_{idx}", (mid.x, mid.y, FLOOR2_Z + rail_h), (seg.length + 0.04, 0.055, 0.048), mat=bronze, collection="Second_Floor", rot_z_deg=ang)

    # =========================================================================
    # 6. SCHEME A: AMAN KNIFE-EDGE STANDING-SEAM ROOF OVER 2F MASTER + FLAT WING SKY TERRACES
    # =========================================================================
    roof_metal = mats["roof_metal_dark"]
    _add_aman_metal_roof("Roof_Master_2F", -5.5, 5.5, 7.1, 14.6, TOP2_Z, 1.38, "X", 1.25, roof_metal, bronze, plaster, cedar, mats["warm_cove"], "Roof_Main")

    # Integrated Flush Dark-Titanium Solar Shingles on 15.4° South Slope of Roof_Master_2F
    slope_ang_m = math.atan2(1.38, 5.00)  # Exact south slope run = 10.85 - 5.85 = 5.00m (~15.4 deg)
    for row_s, ry_s in enumerate((8.05, 9.35)):
        frac_s = (ry_s - 5.85) / 5.00
        rz_exact = TOP2_Z + 0.135 + 1.38 * frac_s
        for col_s in range(6):
            rx_s = -3.30 + col_s * 1.32
            sh = add_box(f"SolarShingle_{row_s}_{col_s}", (rx_s, ry_s, rz_exact), (1.18, 1.05, 0.025), mat=mats["solar_tile"], collection="Roof_Main")
            sh.rotation_euler = (slope_ang_m, 0.0, 0.0)

    # Bronze flat-terrace scupper spouts + 4 Sculpted Copper Lotus Rain Chains (`锁樋`)!
    add_box_bounds("Scupper_TerraceW", -13.26, -13.10, -4.74, -4.62, SLAB2_Z + 0.02, SLAB2_Z + 0.14, mat=bronze, collection="Second_Floor")
    add_box_bounds("Scupper_TerraceE", 13.10, 13.26, -4.74, -4.62, SLAB2_Z + 0.02, SLAB2_Z + 0.14, mat=bronze, collection="Second_Floor")
    for rci, (rcx, rcy, rz_top, rz_bot) in enumerate((
        (-13.22, -4.68, SLAB2_Z + 0.04, 0.16),
        (13.22, -4.68, SLAB2_Z + 0.04, 0.16),
        (-6.48, 6.02, TOP2_Z - 0.02, FLOOR2_Z + 0.18),
        (6.48, 6.02, TOP2_Z - 0.02, FLOOR2_Z + 0.18),
    )):
        bm_rc = bmesh.new()
        n_cups = max(8, int((rz_top - rz_bot) / 0.30))
        for ci in range(n_cups):
            cz_cup = rz_top - 0.16 - ci * ((rz_top - rz_bot - 0.20) / max(1, n_cups - 1))
            res = bmesh.ops.create_cone(bm_rc, cap_ends=False, cap_tris=False, segments=8, radius1=0.022, radius2=0.068, depth=0.14)
            bmesh.ops.translate(bm_rc, vec=Vector((0, 0, cz_cup)), verts=res["verts"])
        rc_obj = create_mesh_obj(f"RainChain_{rci}", bm_rc, mat=mats["copper_chain"], collection="Roof_Main", smooth=True)
        rc_obj.location = Vector((rcx, rcy, 0.0))
        add_cylinder(f"RainBasin_{rci}", (rcx, rcy, rz_bot - 0.06), 0.28, 0.14, mat=plinth, collection="Ground_Floor" if rz_bot < 1.0 else "Second_Floor", segments=14)
