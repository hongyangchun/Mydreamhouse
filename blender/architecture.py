"""
v2 Architecture: Scheme A (4-Bed / 4-Bath Luxury Neo-Chinese + Modern Glass Courtyard House)
- West Wing: Formal Entry Foyer + Laundry/Utility + Wet & Dry Kitchen + 8-Seat Dining + Attached Tool Shed
- North Wing: 1.6m Sunlit North Gallery Corridor (zero bedroom walk-through!) + Elder Suite w/ En-suite Bath 1
  + Grand Living Room w/ Walkable Staircase + Bedroom 2 + South Veranda
- East Wing: Bedroom 3 (NE Treehouse view) + Shared Guest Bath 2 + Public Gym/Courtyard Bath 3 + Study + Gym
- Partial 2nd Floor: Panoramic Master Suite (Bedroom 4) + Walk-in Closet + Soaking-Tub Master Bath 4
  + Tea Corner + East/West Teak Viewing Terraces & South Balcony
- Detailed Neo-Chinese Pitched Roofs: 3D curved barrel roof tiles, exposed cedar rafters, upturned eaves, ridge caps
- Interactive Doors (`Doors_Interactive`) & Smooth Walkable Stair Ramps (`Colliders_Walkable`) for Three.js game mode!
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


def _add_neo_chinese_roof(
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
    ridge_mat,
    gable_mat,
    soffit_mat,
    rafter_mat,
    collection: str = "Roof_Main",
):
    """
    Build a detailed Neo-Chinese double-pitched roof with:
    - Gently flared/curved eave overhang + warm timber soffit
    - Exposed cedar eaves rafters (`椽子`) under overhang
    - 3D half-cylinder barrel tile ribs (`筒瓦`) + eave end drip caps (`瓦当`)
    - Ornate ridge beam + upturned end ridge finials (`正脊翘角`)
    - Clean 4-vertex fascia quads (zero black self-intersecting faces!)
    """
    ox0, ox1 = x0 - overhang, x1 + overhang
    oy0, oy1 = y0 - overhang, y1 + overhang
    z_ridge = z_eave + ridge_height
    roof_thick = 0.15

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
            ((b_sw, b_se, t_se, t_sw), 0),
            ((b_ne, b_nw, t_nw, t_ne), 0),
            ((b_sw, b_mw, t_mw, t_sw), 0),
            ((b_mw, b_nw, t_nw, t_mw), 0),
            ((b_se, t_se, t_me, b_me), 0),
            ((b_me, t_me, t_ne, b_ne), 0),
        ):
            f = bm.faces.new(verts_f)
            f.material_index = mi
        create_mesh_obj(f"{name}_Slope", bm, mat=[roof_mat, soffit_mat], collection=collection, uv_scale=0.6)

        # Ridge beam + slight Neo-Chinese upturned end caps
        add_box_bounds(f"{name}_Ridge", ox0 - 0.10, ox1 + 0.10, ym - 0.14, ym + 0.14, z_ridge + roof_thick - 0.02, z_ridge + roof_thick + 0.18, mat=ridge_mat, collection=collection)
        for ex in (ox0 - 0.06, ox1 + 0.06):
            add_box(f"{name}_Finial_{ex:.1f}", (ex, ym, z_ridge + roof_thick + 0.24), (0.20, 0.24, 0.22), mat=ridge_mat, collection=collection, bevel=0.02)

        # White plaster gable triangles at x0 & x1
        for gx, gname in ((x0 + 0.07, "GableW"), (x1 - 0.07, "GableE")):
            bm_g = bmesh.new()
            v0, v1, v2 = bm_g.verts.new((gx - 0.11, y0, z_eave)), bm_g.verts.new((gx - 0.11, y1, z_eave)), bm_g.verts.new((gx - 0.11, ym, z_ridge))
            v3, v4, v5 = bm_g.verts.new((gx + 0.11, y0, z_eave)), bm_g.verts.new((gx + 0.11, y1, z_eave)), bm_g.verts.new((gx + 0.11, ym, z_ridge))
            for fv in ((v0, v1, v2), (v5, v4, v3), (v0, v3, v4, v1), (v1, v4, v5, v2), (v2, v5, v3, v0)):
                bm_g.faces.new(fv)
            create_mesh_obj(f"{name}_{gname}", bm_g, mat=gable_mat, collection=collection, uv_scale=0.45)

        # 3D Barrel Tile Ribs (筒瓦) + Exposed Cedar Rafters (椽子)
        span_x = ox1 - ox0
        num_ribs = max(6, int(span_x / 0.42))
        slope_len = math.hypot(0.5 * (oy1 - oy0), ridge_height)
        slope_ang = math.atan2(ridge_height, 0.5 * (oy1 - oy0))
        bm_tiles = bmesh.new()
        bm_rafters = bmesh.new()
        for i in range(num_ribs + 1):
            rx = ox0 + 0.10 + (span_x - 0.20) * (i / num_ribs)
            for side in (-1, 1):
                # Half-round barrel tile rib
                res = bmesh.ops.create_cone(bm_tiles, cap_ends=True, cap_tris=False, segments=6, radius1=0.052, radius2=0.052, depth=slope_len + 0.04)
                bmesh.ops.rotate(bm_tiles, cent=Vector((0, 0, 0)), matrix=Matrix.Rotation(math.radians(90.0), 3, "X"), verts=res["verts"])
                bmesh.ops.rotate(bm_tiles, cent=Vector((0, 0, 0)), matrix=Matrix.Rotation(side * slope_ang, 3, "X"), verts=res["verts"])
                cy = 0.5 * (ym + (oy0 if side == 1 else oy1))
                cz = 0.5 * (z_eave + z_ridge) + roof_thick + 0.03
                bmesh.ops.translate(bm_tiles, vec=Vector((rx, cy, cz)), verts=res["verts"])
                # Exposed wooden rafter tails every 2nd rib under overhang
                if i % 2 == 0:
                    rr = bmesh.ops.create_cube(bm_rafters, size=1.0)
                    bmesh.ops.scale(bm_rafters, vec=Vector((0.06, overhang + 0.25, 0.08)), verts=rr["verts"])
                    bmesh.ops.rotate(bm_rafters, cent=Vector((0, 0, 0)), matrix=Matrix.Rotation(side * slope_ang, 3, "X"), verts=rr["verts"])
                    ry = (oy0 + overhang * 0.45) if side == 1 else (oy1 - overhang * 0.45)
                    bmesh.ops.translate(bm_rafters, vec=Vector((rx, ry, z_eave - 0.04)), verts=rr["verts"])
        create_mesh_obj(f"{name}_BarrelTiles", bm_tiles, mat=ridge_mat, collection=collection, smooth=True)
        create_mesh_obj(f"{name}_Rafters", bm_rafters, mat=rafter_mat, collection=collection)

    else:  # axis == 'Y'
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
            ((b_nw, b_sw, t_sw, t_nw), 0),
            ((b_se, b_ne, t_ne, t_se), 0),
            ((b_sw, b_ms, t_ms, t_sw), 0),
            ((b_ms, b_se, t_se, t_ms), 0),
            ((b_nw, t_nw, t_mn, b_mn), 0),
            ((b_mn, t_mn, t_ne, b_ne), 0),
        ):
            f = bm.faces.new(verts_f)
            f.material_index = mi
        create_mesh_obj(f"{name}_Slope", bm, mat=[roof_mat, soffit_mat], collection=collection, uv_scale=0.6)

        add_box_bounds(f"{name}_Ridge", xm - 0.14, xm + 0.14, oy0 - 0.10, oy1 + 0.10, z_ridge + roof_thick - 0.02, z_ridge + roof_thick + 0.18, mat=ridge_mat, collection=collection)
        for ey in (oy0 - 0.06, oy1 + 0.06):
            add_box(f"{name}_Finial_{ey:.1f}", (xm, ey, z_ridge + roof_thick + 0.24), (0.24, 0.20, 0.22), mat=ridge_mat, collection=collection, bevel=0.02)

        for gy, gname in ((y0 + 0.07, "GableS"), (y1 - 0.07, "GableN")):
            bm_g = bmesh.new()
            v0, v1, v2 = bm_g.verts.new((x0, gy - 0.11, z_eave)), bm_g.verts.new((x1, gy - 0.11, z_eave)), bm_g.verts.new((xm, gy - 0.11, z_ridge))
            v3, v4, v5 = bm_g.verts.new((x0, gy + 0.11, z_eave)), bm_g.verts.new((x1, gy + 0.11, z_eave)), bm_g.verts.new((xm, gy + 0.11, z_ridge))
            for fv in ((v0, v1, v2), (v5, v4, v3), (v0, v3, v4, v1), (v1, v4, v5, v2), (v2, v5, v3, v0)):
                bm_g.faces.new(fv)
            create_mesh_obj(f"{name}_{gname}", bm_g, mat=gable_mat, collection=collection, uv_scale=0.45)

        span_y = oy1 - oy0
        num_ribs = max(6, int(span_y / 0.42))
        slope_len = math.hypot(0.5 * (ox1 - ox0), ridge_height)
        slope_ang = math.atan2(ridge_height, 0.5 * (ox1 - ox0))
        bm_tiles = bmesh.new()
        bm_rafters = bmesh.new()
        for i in range(num_ribs + 1):
            ry = oy0 + 0.10 + (span_y - 0.20) * (i / num_ribs)
            for side in (-1, 1):
                res = bmesh.ops.create_cone(bm_tiles, cap_ends=True, cap_tris=False, segments=6, radius1=0.052, radius2=0.052, depth=slope_len + 0.04)
                bmesh.ops.rotate(bm_tiles, cent=Vector((0, 0, 0)), matrix=Matrix.Rotation(math.radians(90.0), 3, "Y"), verts=res["verts"])
                bmesh.ops.rotate(bm_tiles, cent=Vector((0, 0, 0)), matrix=Matrix.Rotation(-side * slope_ang, 3, "Y"), verts=res["verts"])
                cx = 0.5 * (xm + (ox0 if side == 1 else ox1))
                cz = 0.5 * (z_eave + z_ridge) + roof_thick + 0.03
                bmesh.ops.translate(bm_tiles, vec=Vector((cx, ry, cz)), verts=res["verts"])
                if i % 2 == 0:
                    rr = bmesh.ops.create_cube(bm_rafters, size=1.0)
                    bmesh.ops.scale(bm_rafters, vec=Vector((overhang + 0.25, 0.06, 0.08)), verts=rr["verts"])
                    bmesh.ops.rotate(bm_rafters, cent=Vector((0, 0, 0)), matrix=Matrix.Rotation(-side * slope_ang, 3, "Y"), verts=rr["verts"])
                    rx = (ox0 + overhang * 0.45) if side == 1 else (ox1 - overhang * 0.45)
                    bmesh.ops.translate(bm_rafters, vec=Vector((rx, ry, z_eave - 0.04)), verts=rr["verts"])
        create_mesh_obj(f"{name}_BarrelTiles", bm_tiles, mat=ridge_mat, collection=collection, smooth=True)
        create_mesh_obj(f"{name}_Rafters", bm_rafters, mat=rafter_mat, collection=collection)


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
    # 1. GROUND FLOOR PLINTH & FLOOR SLABS
    # =========================================================================
    # North Wing + Corridor: X in [-13.0, 13.0], Y in [7.0, 14.5]
    add_box_bounds("Plinth_North", -13.15, 13.15, 6.90, 14.65, 0.0, PLINTH_H - 0.04, mat=plinth, collection="Ground_Floor")
    add_box_bounds("Floor_North_Oak", -7.4, 13.0, 7.0, 14.5, PLINTH_H - 0.04, FLOOR1_Z, mat=oak, collection="Ground_Floor")
    # Entry Foyer Stone Tile (NW corner: X in [-13.0, -7.4], Y in [10.8, 14.5])
    add_box_bounds("Floor_Foyer_Stone", -13.0, -7.4, 10.8, 14.5, PLINTH_H - 0.04, FLOOR1_Z, mat=travertine, collection="Ground_Floor")
    # Entry porch & steps outside West Entry Door (X in [-14.2, -13.0], Y in [11.6, 13.8])
    add_box_bounds("Entry_Porch_Step1", -14.1, -13.0, 11.5, 13.9, 0.0, 0.18, mat=plinth, collection="Ground_Floor")
    add_box_bounds("Entry_Porch_Step2", -13.65, -13.0, 11.7, 13.7, 0.18, FLOOR1_Z - 0.01, mat=travertine, collection="Ground_Floor")
    # Entry canopy overhang
    add_box_bounds("Entry_Canopy", -14.3, -13.0, 11.3, 14.1, FLOOR1_Z + 2.75, FLOOR1_Z + 2.95, mat=bronze, collection="Ground_Floor")

    # West Wing Plinth & Floors: X in [-13.0, -7.4], Y in [-4.5, 10.8]
    add_box_bounds("Plinth_West", -13.15, -7.30, -4.65, 7.0, 0.0, PLINTH_H - 0.04, mat=plinth, collection="Ground_Floor")
    add_box_bounds("Floor_West_Laundry", -13.0, -7.4, 7.4, 10.8, PLINTH_H - 0.04, FLOOR1_Z, mat=tile_bath, collection="Ground_Floor")
    add_box_bounds("Floor_West_Kitchen", -13.0, -7.4, 2.8, 7.4, PLINTH_H - 0.04, FLOOR1_Z, mat=tile_bath, collection="Ground_Floor")
    add_box_bounds("Floor_West_Dining", -13.0, -7.4, -4.5, 2.8, PLINTH_H - 0.04, FLOOR1_Z, mat=oak, collection="Ground_Floor")

    # East Wing Plinth & Floors: X in [7.4, 13.0], Y in [-4.5, 7.0]
    add_box_bounds("Plinth_East", 7.30, 13.15, -4.65, 7.0, 0.0, PLINTH_H - 0.04, mat=plinth, collection="Ground_Floor")
    add_box_bounds("Floor_East_Baths", 7.4, 13.0, 6.8, 9.2, FLOOR1_Z - 0.03, FLOOR1_Z + 0.005, mat=tile_bath, collection="Ground_Floor")
    add_box_bounds("Floor_East_StudyGym", 7.4, 13.0, -4.5, 6.8, PLINTH_H - 0.04, FLOOR1_Z, mat=oak, collection="Ground_Floor")
    # Elder Suite En-suite Bath 1 tile (X in [-7.4, -5.2], Y in [10.6, 12.9])
    add_box_bounds("Floor_ElderBath1", -7.35, -5.2, 10.6, 12.9, FLOOR1_Z - 0.02, FLOOR1_Z + 0.005, mat=tile_bath, collection="Ground_Floor")

    # South Veranda (回廊): X in [-7.4, 7.4], Y in [5.0, 7.0]
    add_box_bounds("Plinth_Veranda", -7.4, 7.4, 4.9, 7.0, 0.0, PLINTH_H - 0.05, mat=plinth, collection="Ground_Floor")
    add_box_bounds("Floor_Veranda_Teak", -7.4, 7.4, 5.0, 7.0, PLINTH_H - 0.05, FLOOR1_Z - 0.02, mat=teak, collection="Ground_Floor")
    # Broad smooth steps down to courtyard + aligned patio steps + smooth invisible FPS threshold ramps!
    add_box_bounds("Veranda_Step_1", -3.4, 3.4, 4.55, 5.0, 0.0, 0.18, mat=plinth, collection="Ground_Floor")
    # West Dining & East Gym courtyard steps ALIGNED 100% with door openings (Y in [-3.3, -1.7])!
    add_box_bounds("WestDining_Step", -7.35, -6.85, -3.45, -1.55, 0.0, 0.18, mat=plinth, collection="Ground_Floor")
    add_box_bounds("EastGym_Step", 6.85, 7.35, -3.45, -1.55, 0.0, 0.18, mat=plinth, collection="Ground_Floor")
    # South Dining exterior exit step (X in [-8.7, -7.7], Y = -4.5)
    add_box_bounds("WestSouth_Step", -8.85, -7.55, -5.05, -4.50, 0.0, 0.18, mat=plinth, collection="Ground_Floor")
    # NE Garden Door step to North Forest & Treehouse Walk
    add_box_bounds("NE_Garden_Step", 9.6, 11.4, 14.6, 15.10, 0.0, 0.18, mat=plinth, collection="Ground_Floor")

    # Smooth invisible walkable ramp colliders across ALL exterior thresholds (zero snagging in FPS walk mode!)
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
    # 2. GROUND FLOOR WALLS (SCHEME A: 4-BED 4-BATH + CORRIDOR + FOYER)
    # =========================================================================
    # Outer North Wall: (-13.0, 14.5) -> (13.0, 14.5) (length 26.0 m)
    # Features sunlit gallery corridor windows + NE Garden Door to Treehouse at X=9.8..11.2 (u=22.8..24.2)!
    add_wall_with_openings(
        "Wall_NorthExt", (-13.0, 14.5), (13.0, 14.5), FLOOR1_Z, WALL1_H, EXT_WALL_T,
        openings=[
            {"u0": 1.2, "u1": 4.4, "z0": 0.45, "z1": 2.75, "type": "window", "mullions": 3},  # Foyer north window
            {"u0": 6.4, "u1": 9.2, "z0": 0.55, "z1": 2.80, "type": "window", "mullions": 2},  # Gallery window W
            {"u0": 10.6, "u1": 15.4, "z0": 0.25, "z1": 2.95, "type": "window", "mullions": 4}, # Gallery center forest picture window
            {"u0": 16.8, "u1": 20.6, "z0": 0.55, "z1": 2.80, "type": "window", "mullions": 3}, # Gallery window E
            {"u0": 22.7, "u1": 24.3, "z0": 0.0, "z1": 2.45, "type": "open"},                  # NE Garden Door to Treehouse!
        ],
        wall_mat=plaster, frame_mat=bronze, glass_mat=glass, collection="Ground_Floor"
    )

    # Interior Corridor South Wall: (-7.4, 12.9) -> (13.0, 12.9) (length 20.4 m)
    # Separate private doorways into: Elder Suite (u=2.4..3.5), Living Room wide portal (u=4.6..8.2),
    # Bedroom 2 (u=11.3..12.4), Bedroom 3 (u=15.6..16.7)! Zero walk-through bedrooms!
    add_wall_with_openings(
        "Wall_NorthCorridor_S", (-7.4, 12.9), (13.0, 12.9), FLOOR1_Z, WALL1_H, INT_WALL_T,
        openings=[
            {"u0": 2.4, "u1": 3.5, "z0": 0.0, "z1": 2.35, "type": "open"},   # Elder Suite Door
            {"u0": 4.6, "u1": 10.75, "z0": 0.0, "z1": 3.20, "type": "open"}, # Wide Living Room + Stair Headroom Portal (X=-2.8..+3.35!)
            {"u0": 11.3, "u1": 12.4, "z0": 0.0, "z1": 2.35, "type": "open"}, # Bed 2 Door
            {"u0": 15.6, "u1": 16.7, "z0": 0.0, "z1": 2.35, "type": "open"}, # Bed 3 Door
        ],
        wall_mat=plaster, frame_mat=walnut, glass_mat=glass, collection="Ground_Floor"
    )

    # North Wing South Wall (facing courtyard/veranda): (-7.4, 7.0) -> (7.4, 7.0) (length 14.8 m)
    # Elder Suite [0..4.0], Grand Living Room [4.0..10.8], Bedroom 2 [10.8..14.8]
    add_wall_with_openings(
        "Wall_NorthSouthFacing", (-7.4, 7.0), (7.4, 7.0), FLOOR1_Z, WALL1_H, EXT_WALL_T,
        openings=[
            {"u0": 0.7, "u1": 3.3, "z0": 0.10, "z1": 2.95, "type": "window", "mullions": 2},
            {"u0": 4.5, "u1": 6.1, "z0": 0.05, "z1": 3.05, "type": "window", "mullions": 1},
            {"u0": 6.1, "u1": 8.7, "z0": 0.0, "z1": 3.05, "type": "door", "mullions": 0, "leave_open": True}, # Center living portal (ZERO center mullion!)
            {"u0": 8.7, "u1": 10.3, "z0": 0.05, "z1": 3.05, "type": "window", "mullions": 1},
            {"u0": 11.5, "u1": 14.1, "z0": 0.10, "z1": 2.95, "type": "window", "mullions": 2},
        ],
        wall_mat=plaster, frame_mat=bronze, glass_mat=glass, collection="Ground_Floor"
    )

    # North Central Partitions (X = -3.4 and X = +3.4, Y = 7.0..12.9) — solid acoustic walls!
    add_wall_with_openings("Part_Elder_Living", (-3.4, 7.0), (-3.4, 12.9), FLOOR1_Z, WALL1_H, INT_WALL_T, [], plaster, walnut, glass, "Ground_Floor")
    add_wall_with_openings("Part_Living_Bed2", (3.4, 7.0), (3.4, 12.9), FLOOR1_Z, WALL1_H, INT_WALL_T, [], plaster, walnut, glass, "Ground_Floor")
    # Elder En-suite Bath 1 walls (X in [-7.4, -5.2], Y in [10.6, 12.9])
    add_wall_with_openings("Part_ElderBath_S", (-7.4, 10.6), (-5.2, 10.6), FLOOR1_Z, WALL1_H, INT_WALL_T,
                           [{"u0": 1.1, "u1": 2.0, "z0": 0.0, "z1": 2.25, "type": "open"}], plaster, walnut, glass, "Ground_Floor")
    add_wall_with_openings("Part_ElderBath_E", (-5.2, 10.6), (-5.2, 12.9), FLOOR1_Z, WALL1_H, INT_WALL_T, [], plaster, walnut, glass, "Ground_Floor")

    # --- WEST WING (Foyer + Laundry + Wet/Dry Kitchen + Dining + Attached Tool Shed) ---
    # Outer West Wall: (-13.0, -4.5) -> (-13.0, 14.5) (length 19.0 m)
    # Formal Entry Door at Y=12.0..13.4 (u=16.5..17.9)!
    add_wall_with_openings(
        "Wall_West_Outer", (-13.0, -4.5), (-13.0, 14.5), FLOOR1_Z, WALL1_H, EXT_WALL_T,
        openings=[
            {"u0": 1.0, "u1": 5.8, "z0": 0.15, "z1": 2.95, "type": "window", "mullions": 4},  # Dining view to Red Pavilion!
            {"u0": 7.6, "u1": 10.6, "z0": 0.95, "z1": 2.70, "type": "window", "mullions": 3}, # Kitchen counter window
            {"u0": 12.6, "u1": 14.4, "z0": 1.00, "z1": 2.65, "type": "window", "mullions": 2}, # Laundry window
            {"u0": 16.5, "u1": 17.9, "z0": 0.0, "z1": 2.55, "type": "open"},                  # Formal Entry Foyer Double Door!
        ],
        wall_mat=plaster, frame_mat=bronze, glass_mat=glass, collection="Ground_Floor"
    )
    # West Wing Inner East Wall: (-7.4, -4.5) -> (-7.4, 14.5) (length 19.0 m)
    add_wall_with_openings(
        "Wall_West_Inner", (-7.4, -4.5), (-7.4, 14.5), FLOOR1_Z, WALL1_H, EXT_WALL_T,
        openings=[
            {"u0": 1.2, "u1": 2.8, "z0": 0.0, "z1": 3.00, "type": "door", "mullions": 0, "leave_open": True}, # Dining -> Courtyard walk!
            {"u0": 2.8, "u1": 7.4, "z0": 0.05, "z1": 3.00, "type": "window", "mullions": 4}, # Panoramic Courtyard Glass
            {"u0": 9.7, "u1": 11.3, "z0": 0.0, "z1": 2.45, "type": "open"},                  # Kitchen -> Covered Veranda access (Y=5.2..6.8!)
            {"u0": 17.5, "u1": 18.8, "z0": 0.0, "z1": 2.55, "type": "open"},                 # Foyer -> North Gallery Corridor!
        ],
        wall_mat=plaster, frame_mat=bronze, glass_mat=glass, collection="Ground_Floor"
    )
    # West Wing South Wall: (-13.0, -4.5) -> (-7.4, -4.5) (length 5.6 m) — now opens onto sunlit SW lawn & lake!
    add_wall_with_openings(
        "Wall_West_South", (-13.0, -4.5), (-7.4, -4.5), FLOOR1_Z, WALL1_H, EXT_WALL_T,
        openings=[
            {"u0": 0.8, "u1": 3.8, "z0": 0.15, "z1": 2.95, "type": "window", "mullions": 3}, # Panoramic South Dining Lake Window!
            {"u0": 4.3, "u1": 5.3, "z0": 0.0, "z1": 2.40, "type": "open"},                   # South Garden Exit!
        ],
        wall_mat=plaster, frame_mat=bronze, glass_mat=glass, collection="Ground_Floor"
    )
    # West Wing Interior Partitions (Foyer/Laundry at Y=10.8, Laundry/Kitchen at Y=7.4)
    add_wall_with_openings("Part_Foyer_Laundry", (-13.0, 10.8), (-7.4, 10.8), FLOOR1_Z, WALL1_H, INT_WALL_T,
                           [{"u0": 3.6, "u1": 4.8, "z0": 0.0, "z1": 2.40, "type": "open"}], plaster, walnut, glass, "Ground_Floor")
    add_wall_with_openings("Part_Laundry_Kitchen", (-13.0, 7.4), (-7.4, 7.4), FLOOR1_Z, WALL1_H, INT_WALL_T,
                           [{"u0": 3.6, "u1": 4.8, "z0": 0.0, "z1": 2.40, "type": "open"}], plaster, walnut, glass, "Ground_Floor")

    # --- EAST WING (Bed 3 + Shared Guest Bath 2 + Public Bath 3 + Study + Gym) ---
    # Outer East Wall: (13.0, -4.5) -> (13.0, 14.5) (length 19.0 m)
    add_wall_with_openings(
        "Wall_East_Outer", (13.0, -4.5), (13.0, 14.5), FLOOR1_Z, WALL1_H, EXT_WALL_T,
        openings=[
            {"u0": 1.0, "u1": 5.4, "z0": 0.25, "z1": 2.95, "type": "window", "mullions": 4},   # Gym forest view
            {"u0": 7.0, "u1": 10.6, "z0": 0.35, "z1": 2.90, "type": "window", "mullions": 3},  # Study forest view
            {"u0": 12.0, "u1": 13.2, "z0": 1.45, "z1": 2.65, "type": "window", "mullions": 1}, # Public Bath 3 high window
            {"u0": 14.5, "u1": 17.6, "z0": 0.25, "z1": 2.95, "type": "window", "mullions": 3}, # Bed 3 Treehouse view!
        ],
        wall_mat=plaster, frame_mat=bronze, glass_mat=glass, collection="Ground_Floor"
    )
    # East Wing Inner West Wall: (7.4, -4.5) -> (7.4, 12.9) (length 17.4 m)
    add_wall_with_openings(
        "Wall_East_Inner", (7.4, -4.5), (7.4, 12.9), FLOOR1_Z, WALL1_H, EXT_WALL_T,
        openings=[
            {"u0": 1.2, "u1": 2.8, "z0": 0.0, "z1": 3.00, "type": "door", "mullions": 0, "leave_open": True}, # Gym -> Courtyard walk!
            {"u0": 2.8, "u1": 10.2, "z0": 0.05, "z1": 3.00, "type": "window", "mullions": 6}, # Gym + Study Courtyard Glass
            {"u0": 11.9, "u1": 12.9, "z0": 0.0, "z1": 2.35, "type": "open"},                  # Shared Guest Bath 2 doorway (Y=7.4..8.4, clear of Y=7.0!)
        ],
        wall_mat=plaster, frame_mat=bronze, glass_mat=glass, collection="Ground_Floor"
    )
    # East Wing South Wall: (7.4, -4.5) -> (13.0, -4.5)
    add_wall_with_openings(
        "Wall_East_South", (7.4, -4.5), (13.0, -4.5), FLOOR1_Z, WALL1_H, EXT_WALL_T,
        openings=[{"u0": 0.8, "u1": 4.8, "z0": 0.15, "z1": 2.95, "type": "window", "mullions": 3}],
        wall_mat=plaster, frame_mat=bronze, glass_mat=glass, collection="Ground_Floor"
    )
    # East Wing Interior Partitions:
    # Bed 3 south wall (Y = 9.2)
    add_wall_with_openings("Part_Bed3_Baths", (7.4, 9.2), (13.0, 9.2), FLOOR1_Z, WALL1_H, INT_WALL_T,
                           [{"u0": 0.8, "u1": 1.7, "z0": 0.0, "z1": 2.30, "type": "open"}], plaster, walnut, glass, "Ground_Floor")
    # Divider between Shared Guest Bath 2 (X=7.4..10.2) and Public Bath 3 (X=10.2..13.0)
    add_wall_with_openings("Part_Bath2_Bath3", (10.2, 6.8), (10.2, 9.2), FLOOR1_Z, WALL1_H, INT_WALL_T, [], plaster, walnut, glass, "Ground_Floor")
    # Baths south wall (Y = 6.8) -> doorway from Study/Gym side into Public Bath 3!
    add_wall_with_openings("Part_Baths_Study", (7.4, 6.8), (13.0, 6.8), FLOOR1_Z, WALL1_H, INT_WALL_T,
                           [{"u0": 3.4, "u1": 4.4, "z0": 0.0, "z1": 2.30, "type": "open"}], plaster, walnut, glass, "Ground_Floor")
    # Partial low partition/bookshelf frame separating Study (Y=1.8..6.8) & Gym (Y=-4.5..1.8)
    add_wall_with_openings("Part_Study_Gym", (10.5, 1.8), (13.0, 1.8), FLOOR1_Z, WALL1_H, INT_WALL_T, [], plaster, walnut, glass, "Ground_Floor")

    # =========================================================================
    # 3. INTERACTIVE DOORS (Collection: Doors_Interactive — press E / click in Web!)
    # =========================================================================
    add_interactive_door("Door_Entry_L", (-13.0, 12.0, FLOOR1_Z), 0.70, 2.50, 0.06, 90.0, walnut, brass, "swing", 95.0)
    add_interactive_door("Door_Entry_R", (-13.0, 13.4, FLOOR1_Z), 0.70, 2.50, 0.06, -90.0, walnut, brass, "swing", -95.0)
    add_interactive_door("Door_ElderSuite", (-5.0, 12.9, FLOOR1_Z), 1.05, 2.32, 0.05, 0.0, walnut, brass, "swing", -85.0)
    add_interactive_door("Door_Bed2", (3.9, 12.9, FLOOR1_Z), 1.05, 2.32, 0.05, 0.0, walnut, brass, "swing", -85.0)
    add_interactive_door("Door_Bed3", (8.2, 12.9, FLOOR1_Z), 1.05, 2.32, 0.05, 0.0, walnut, brass, "swing", -85.0)
    add_interactive_door("Door_NE_Garden", (9.7, 14.5, FLOOR1_Z), 1.50, 2.40, 0.06, 0.0, glass, brass, "swing", 90.0, is_glass=True, frame_mat=bronze)
    add_interactive_door("Door_PublicBath", (10.8, 6.8, FLOOR1_Z), 0.95, 2.28, 0.05, 0.0, walnut, brass, "swing", 85.0)
    # Living room wide glass slider (starts slightly open or slideable!)
    add_interactive_door("Door_Living_Slider", (-1.3, 7.0, FLOOR1_Z), 2.6, 3.00, 0.06, 0.0, glass, brass, "slide", 0.0, slide_vec=(2.4, 0.0, 0.0), is_glass=True, frame_mat=bronze)

    # =========================================================================
    # 4. WALKABLE FLOATING OAK STAIRCASE (Living Room East -> 2nd Floor Landing)
    # =========================================================================
    # Starts at Y=8.45 (leaving a spacious 1.32m clear entry landing inside the Y=7.13 south glass wall!)
    # and climbs smoothly to Y=13.45 (leaving a 1.05m top landing on 2F!) at X in [2.15, 3.28]
    num_steps = 18
    st_x = 2.72
    st_y0, st_y1 = 8.45, 13.45
    for s in range(num_steps):
        t = (s + 0.5) / num_steps
        sy = st_y0 + (st_y1 - st_y0) * t
        sz = FLOOR1_Z + (FLOOR2_Z - FLOOR1_Z) * ((s + 1) / num_steps) - 0.03
        add_box(f"Stair_Tread_{s+1}", (st_x, sy, sz), (1.08, 0.30, 0.06), mat=walnut, collection="Ground_Floor", bevel=0.008)
    # Sleek bronze stair rail (starts slightly up the run so stepping onto step 1 from side or front is 100% open!)
    stair_len = math.hypot(st_y1 - st_y0, FLOOR2_Z - FLOOR1_Z)
    stair_ang = math.atan2(FLOOR2_Z - FLOOR1_Z, st_y1 - st_y0)
    rail = add_box("Stair_Handrail", (st_x - 0.52, 0.5 * (st_y0 + 0.35 + st_y1), 0.5 * (FLOOR1_Z + 0.25 + FLOOR2_Z) + 0.92), (0.05, stair_len - 0.35, 0.05), mat=bronze, collection="Ground_Floor")
    rail.rotation_euler = (stair_ang, 0.0, 0.0)
    # Smooth invisible walkable ramp collider mathematically flush with BOTH FLOOR1_Z (0.36m) & FLOOR2_Z (4.05m)!
    ramp_t = 0.10
    ramp_cz = 0.5 * (FLOOR1_Z + FLOOR2_Z) - (0.5 * ramp_t) / math.cos(stair_ang)
    ramp = add_box("Collider_Stair2F_Ramp", (st_x, 0.5 * (st_y0 + st_y1), ramp_cz), (1.22, stair_len + 0.35, ramp_t), mat=walnut, collection="Colliders_Walkable")
    ramp.rotation_euler = (stair_ang, 0.0, 0.0)
    ramp["collider_only"] = True

    # =========================================================================
    # 5. PARTIAL SECOND FLOOR: MASTER SUITE + WALK-IN CLOSET + MASTER BATH 4 + TEA CORNER + DUAL TERRACES
    # =========================================================================
    # Structural 2nd Floor Slab with clean stairwell opening at X in [2.10, 3.35], Y in [8.30, 13.45]
    add_box_bounds("Slab2_Main_W", -13.1, 2.10, 6.9, 14.6, SLAB2_Z, FLOOR2_Z, mat=plaster, collection="Second_Floor")
    add_box_bounds("Slab2_Main_E", 3.35, 13.1, 6.9, 14.6, SLAB2_Z, FLOOR2_Z, mat=plaster, collection="Second_Floor")
    add_box_bounds("Slab2_Stair_N", 2.10, 3.35, 13.45, 14.6, SLAB2_Z, FLOOR2_Z, mat=plaster, collection="Second_Floor")
    add_box_bounds("Slab2_Stair_S", 2.10, 3.35, 6.9, 8.30, SLAB2_Z, FLOOR2_Z, mat=plaster, collection="Second_Floor")
    add_box_bounds("Slab2_Veranda_Cover", -7.45, 7.45, 5.0, 6.9, SLAB2_Z, FLOOR2_Z - 0.03, mat=plaster, collection="Second_Floor")

    # West & East wing ceiling slabs (placed in Roof_Main so hiding Roof_Main exposes full 1F wings!)
    add_box_bounds("Ceiling_WestWing", -13.05, -7.35, -4.55, 6.95, SLAB2_Z, SLAB2_Z + 0.16, mat=plaster, collection="Roof_Main")
    add_box_bounds("Ceiling_EastWing", 7.35, 13.05, -4.55, 6.95, SLAB2_Z, SLAB2_Z + 0.16, mat=plaster, collection="Roof_Main")

    # 2nd-Floor Teak Viewing Terraces & Master Suite Floors (continuous oak across upper landing hallway!)
    add_box_bounds("Terrace2_Teak_W", -11.0, -5.4, 7.1, 13.8, FLOOR2_Z - 0.01, FLOOR2_Z + 0.04, mat=teak, collection="Second_Floor")
    add_box_bounds("Terrace2_Teak_E", 5.4, 11.0, 7.1, 13.8, FLOOR2_Z - 0.01, FLOOR2_Z + 0.04, mat=teak, collection="Second_Floor")
    add_box_bounds("Terrace2_Teak_Front", -5.4, 5.4, 5.05, 7.25, FLOOR2_Z - 0.01, FLOOR2_Z + 0.04, mat=teak, collection="Second_Floor")
    add_box_bounds("Floor2_MasterOak_W", -5.4, 2.10, 7.2, 12.2, FLOOR2_Z - 0.01, FLOOR2_Z + 0.03, mat=oak, collection="Second_Floor")
    add_box_bounds("Floor2_Hall_N", -0.5, 2.10, 12.2, 14.4, FLOOR2_Z - 0.01, FLOOR2_Z + 0.03, mat=oak, collection="Second_Floor")
    add_box_bounds("Floor2_TeaOak_E", 3.35, 5.4, 7.2, 14.4, FLOOR2_Z - 0.01, FLOOR2_Z + 0.03, mat=oak, collection="Second_Floor")
    add_box_bounds("Floor2_Landing_N", 2.10, 3.35, 13.45, 14.4, FLOOR2_Z - 0.01, FLOOR2_Z + 0.03, mat=oak, collection="Second_Floor")
    add_box_bounds("Floor2_Landing_S", 2.10, 3.35, 7.2, 8.30, FLOOR2_Z - 0.01, FLOOR2_Z + 0.03, mat=oak, collection="Second_Floor")
    add_box_bounds("Floor2_MasterBath4", -5.4, -0.5, 12.2, 14.4, FLOOR2_Z - 0.01, FLOOR2_Z + 0.035, mat=tile_bath, collection="Second_Floor")

    # 2F Master Suite Outer Walls: X in [-5.4, 5.4], Y in [7.2, 14.5]
    add_wall_with_openings(
        "Wall2_Master_South", (-5.4, 7.2), (5.4, 7.2), FLOOR2_Z, WALL2_H, 0.22,
        openings=[
            {"u0": 0.6, "u1": 3.8, "z0": 0.05, "z1": 2.85, "type": "window", "mullions": 3},
            {"u0": 3.8, "u1": 6.4, "z0": 0.0, "z1": 2.85, "type": "door", "mullions": 0, "leave_open": True}, # Open balcony portal (no center bar!)
            {"u0": 6.4, "u1": 10.2, "z0": 0.05, "z1": 2.85, "type": "window", "mullions": 3},
        ],
        wall_mat=plaster, frame_mat=bronze, glass_mat=glass, collection="Second_Floor"
    )
    add_wall_with_openings(
        "Wall2_Master_North", (-5.4, 14.5), (5.4, 14.5), FLOOR2_Z, WALL2_H, 0.22,
        openings=[
            {"u0": 0.8, "u1": 4.4, "z0": 0.45, "z1": 2.75, "type": "window", "mullions": 3},  # Soaking Tub Forest Picture Window!
            {"u0": 5.6, "u1": 9.8, "z0": 0.35, "z1": 2.75, "type": "window", "mullions": 3},
        ],
        wall_mat=plaster, frame_mat=bronze, glass_mat=glass, collection="Second_Floor"
    )
    add_wall_with_openings(
        "Wall2_Master_West", (-5.4, 7.2), (-5.4, 14.5), FLOOR2_Z, WALL2_H, 0.22,
        openings=[
            {"u0": 0.8, "u1": 2.8, "z0": 0.0, "z1": 2.75, "type": "door", "mullions": 0, "leave_open": True}, # To West Terrace
            {"u0": 3.2, "u1": 4.8, "z0": 0.35, "z1": 2.70, "type": "window", "mullions": 2},
        ],
        wall_mat=plaster, frame_mat=bronze, glass_mat=glass, collection="Second_Floor"
    )
    add_wall_with_openings(
        "Wall2_Master_East", (5.4, 7.2), (5.4, 14.5), FLOOR2_Z, WALL2_H, 0.22,
        openings=[
            {"u0": 0.8, "u1": 2.8, "z0": 0.0, "z1": 2.75, "type": "door", "mullions": 0, "leave_open": True}, # To East Terrace (Treehouse view!)
            {"u0": 3.2, "u1": 6.2, "z0": 0.25, "z1": 2.75, "type": "window", "mullions": 3},
        ],
        wall_mat=plaster, frame_mat=bronze, glass_mat=glass, collection="Second_Floor"
    )
    # 2F Interior Partitions (Master Bath 4 door opens via Walk-in Closet dressing vestibule at X=-4.4..-3.4,
    # leaving X=-3.1..-0.5 at Y=12.2 as a solid luxury Master Bed headboard wall!)
    add_wall_with_openings("Part2_MasterBath_S", (-5.4, 12.2), (-0.5, 12.2), FLOOR2_Z, WALL2_H, INT_WALL_T,
                           [{"u0": 1.0, "u1": 2.0, "z0": 0.0, "z1": 2.35, "type": "open"}], plaster, walnut, glass, "Second_Floor")
    add_wall_with_openings("Part2_MasterBath_E", (-0.5, 12.2), (-0.5, 14.5), FLOOR2_Z, WALL2_H, INT_WALL_T, [], plaster, walnut, glass, "Second_Floor")
    add_wall_with_openings("Part2_Closet_E", (-3.1, 10.2), (-3.1, 12.2), FLOOR2_Z, WALL2_H, INT_WALL_T,
                           [{"u0": 0.2, "u1": 1.6, "z0": 0.0, "z1": 2.40, "type": "open"}], plaster, walnut, glass, "Second_Floor")
    # Stairwell glass balustrades on BOTH West & East sides of 2nd floor stairwell opening (full fall safety!)
    add_box_bounds("Stair2_GuardRail_W", 2.04, 2.09, 8.30, 13.45, FLOOR2_Z, FLOOR2_Z + 1.05, mat=glass_rail, collection="Second_Floor")
    add_box_bounds("Stair2_GuardTop_W", 2.02, 2.11, 8.28, 13.47, FLOOR2_Z + 1.03, FLOOR2_Z + 1.08, mat=bronze, collection="Second_Floor")
    add_box_bounds("Stair2_GuardRail_E", 3.36, 3.41, 8.30, 13.45, FLOOR2_Z, FLOOR2_Z + 1.05, mat=glass_rail, collection="Second_Floor")
    add_box_bounds("Stair2_GuardTop_E", 3.34, 3.43, 8.28, 13.47, FLOOR2_Z + 1.03, FLOOR2_Z + 1.08, mat=bronze, collection="Second_Floor")

    # Vertical Cedar Louver Screens flanking 2nd-floor south facade
    for lx in (-5.25, -4.98, -4.71, 4.71, 4.98, 5.25):
        add_box_bounds(f"Louver2_{lx:.2f}", lx - 0.032, lx + 0.032, 7.02, 7.16, FLOOR2_Z, TOP2_Z, mat=cedar, collection="Second_Floor")

    # Frameless Glass Railings around 2F Terraces & Balcony
    rail_h = 1.08
    rail_segments = [
        ((-5.4, 5.08), (5.4, 5.08)),
        ((-11.0, 7.12), (-5.4, 7.12)),
        ((-11.0, 7.12), (-11.0, 13.8)),
        ((-11.0, 13.8), (-5.4, 13.8)),
        ((5.4, 7.12), (11.0, 7.12)),
        ((11.0, 7.12), (11.0, 13.8)),
        ((5.4, 13.8), (11.0, 13.8)),
        ((-5.4, 5.08), (-5.4, 7.12)),
        ((5.4, 5.08), (5.4, 7.12)),
    ]
    for idx, (p0, p1) in enumerate(rail_segments):
        v0, v1 = Vector((p0[0], p0[1], 0.0)), Vector((p1[0], p1[1], 0.0))
        seg = v1 - v0
        mid = 0.5 * (v0 + v1)
        ang = math.degrees(math.atan2(seg.y, seg.x))
        add_box(f"Rail2_Glass_{idx}", (mid.x, mid.y, FLOOR2_Z + 0.5 * rail_h), (seg.length, 0.025, rail_h - 0.04), mat=glass_rail, collection="Second_Floor", rot_z_deg=ang)
        add_box(f"Rail2_Top_{idx}", (mid.x, mid.y, FLOOR2_Z + rail_h), (seg.length + 0.04, 0.055, 0.048), mat=bronze, collection="Second_Floor", rot_z_deg=ang)

    # =========================================================================
    # 6. DETAILED NEO-CHINESE ROOFS WITH 3D BARREL TILES & RAFTERS (`Roof_Main`)
    # =========================================================================
    _add_neo_chinese_roof("Roof_Master_2F", -5.5, 5.5, 7.1, 14.6, TOP2_Z, 1.95, "X", 0.72, roof_slate, roof_ridge, plaster, cedar, walnut, "Roof_Main")
    _add_neo_chinese_roof("Roof_NorthOuter_W", -13.1, -10.9, 6.9, 14.6, SLAB2_Z + 0.24, 1.15, "X", 0.52, roof_slate, roof_ridge, plaster, cedar, walnut, "Roof_Main")
    _add_neo_chinese_roof("Roof_NorthOuter_E", 10.9, 13.1, 6.9, 14.6, SLAB2_Z + 0.24, 1.15, "X", 0.52, roof_slate, roof_ridge, plaster, cedar, walnut, "Roof_Main")
    _add_neo_chinese_roof("Roof_WestWing", -13.1, -7.3, -4.6, 6.65, SLAB2_Z + 0.15, 0.96, "Y", 0.48, roof_slate, roof_ridge, plaster, cedar, walnut, "Roof_Main")
    _add_neo_chinese_roof("Roof_EastWing", 7.3, 13.1, -4.6, 6.65, SLAB2_Z + 0.15, 0.96, "Y", 0.48, roof_slate, roof_ridge, plaster, cedar, walnut, "Roof_Main")
