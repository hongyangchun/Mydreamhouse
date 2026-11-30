"""
Architecture v10: 4-Bed / 4.5-Bath Neo-Chinese + Modern Glass L-Shaped Courtyard Villa
- 100% All-Weather Indoor Circulation (ZERO walk-through bedrooms, ZERO walk-through laundry)
- 1F: Entry Foyer + Sightline Gallery + Chef's L-Kitchen + 8-Seat Dining + Column-Free 50m² Grand Living Room +
      Sculptural L-Staircase (moved to NE core) + Garden Guest Bedroom + Shortened 5.9m East Corridor +
      Accessible Elder En-Suite (Bed1_Elder + Bath2_Elder) + Grand Woodland Study + Lakeside Gym
- 2F L-Shaped Volume (~150 m² indoor):
      - Exclusive Private West Wing Master Suite (~76 m², closed off by full-height X=0.0 partition & balcony divider):
        Master Bedroom + 8m Double-Row Walk-in Closet + 5-Piece Master Bath 4 + Zero-Distance Covered Semi-Outdoor Onsen
      - Central Shared Core: 25 m² Cherry-Viewing Family Tea Lounge + South Balcony overlooking 10.8m late-cherry tree
      - East Wing Suite: 2F Secondary En-Suite (Bed3_2F + Bath5_2F) + Covered Treehouse Breeze-Porch to Canopy Skybridge
- Wing Fronts: Landscaped Low-Maintenance Green-Roof Planter Zones (Y = -4.5..1.5) + Curated Sunset/Stargazing Decks
- Layer 1 Switchable Roofs: Roof_Aman (default), Roof_Modern (cantilevered flat), Roof_Hybrid (mixed pitched/flat terrace), Roof_Jiangnan (Suzhou curved slate & Matou gables)
"""
import math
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
    append_bm_box,
    add_box_bounds,
    add_box,
    add_cylinder,
    add_wall_with_openings,
    add_interactive_door,
    add_walkable_collider_box,
)


def _add_gable_triangle(name: str, p0: tuple, p1: tuple, p_peak: tuple, offset_vec: tuple, mat, collection: str):
    """Build a solid extruded gable triangle prism from 3 base vertices and an extrusion offset."""
    bm_g = bmesh.new()
    ox, oy, oz = offset_vec
    v0 = bm_g.verts.new((p0[0] - ox, p0[1] - oy, p0[2] - oz))
    v1 = bm_g.verts.new((p1[0] - ox, p1[1] - oy, p1[2] - oz))
    v2 = bm_g.verts.new((p_peak[0] - ox, p_peak[1] - oy, p_peak[2] - oz))
    v3 = bm_g.verts.new((p0[0] + ox, p0[1] + oy, p0[2] + oz))
    v4 = bm_g.verts.new((p1[0] + ox, p1[1] + oy, p1[2] + oz))
    v5 = bm_g.verts.new((p_peak[0] + ox, p_peak[1] + oy, p_peak[2] + oz))
    for fv in ((v0, v1, v2), (v5, v4, v3), (v0, v3, v4, v1), (v1, v4, v5, v2), (v2, v5, v3, v0)):
        bm_g.faces.new(fv)
    create_mesh_obj(name, bm_g, mat=mat, collection=collection, uv_scale=0.45)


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
    collection: str = "Roof_Aman",
):
    """Build an Aman-style thin knife-edge standing-seam metal roof with cedar soffit and cove strips."""
    ox0, ox1 = x0 - overhang, x1 + overhang
    oy0, oy1 = y0 - overhang, y1 + overhang
    z_ridge = z_eave + ridge_height
    roof_thick = 0.11

    bm = bmesh.new()
    if axis == "X":
        ym = 0.5 * (oy0 + oy1)
        b_sw, b_se = bm.verts.new((ox0, oy0, z_eave)), bm.verts.new((ox1, oy0, z_eave))
        b_nw, b_ne = bm.verts.new((ox0, oy1, z_eave)), bm.verts.new((ox1, oy1, z_eave))
        b_mw, b_me = bm.verts.new((ox0, ym, z_ridge)), bm.verts.new((ox1, ym, z_ridge))

        t_sw, t_se = bm.verts.new((ox0, oy0, z_eave + roof_thick)), bm.verts.new((ox1, oy0, z_eave + roof_thick))
        t_nw, t_ne = bm.verts.new((ox0, oy1, z_eave + roof_thick)), bm.verts.new((ox1, oy1, z_eave + roof_thick))
        t_mw, t_me = bm.verts.new((ox0, ym, z_ridge + roof_thick)), bm.verts.new((ox1, ym, z_ridge + roof_thick))

        for verts_f, mi in (
            ((t_sw, t_se, t_me, t_mw), 0), ((t_mw, t_me, t_ne, t_nw), 0),
            ((b_mw, b_me, b_se, b_sw), 1), ((b_nw, b_ne, b_me, b_mw), 1),
            ((b_sw, b_se, t_se, t_sw), 2), ((b_ne, b_nw, t_nw, t_ne), 2),
            ((b_sw, b_mw, t_mw, t_sw), 2), ((b_mw, b_nw, t_nw, t_mw), 2),
            ((b_se, t_se, t_me, b_me), 2), ((b_me, t_me, t_ne, b_ne), 2),
        ):
            bm.faces.new(verts_f).material_index = mi
        create_mesh_obj(f"{name}_Slope", bm, mat=[roof_mat, soffit_mat, fascia_mat], collection=collection, uv_scale=0.6)

        add_box_bounds(f"{name}_RidgeCap", ox0 - 0.02, ox1 + 0.02, ym - 0.09, ym + 0.09, z_ridge + roof_thick - 0.01, z_ridge + roof_thick + 0.045, mat=fascia_mat, collection=collection)
        for gx, gname in ((x0 + 0.07, "GableW"), (x1 - 0.07, "GableE")):
            _add_gable_triangle(f"{name}_{gname}", (gx, y0, z_eave), (gx, y1, z_eave), (gx, ym, z_ridge), (0.11, 0.0, 0.0), gable_mat, collection)

        span_x = ox1 - ox0
        num_ribs = max(6, int(span_x / 0.55))
        slope_len = math.hypot(0.5 * (oy1 - oy0), ridge_height)
        slope_ang = math.atan2(ridge_height, 0.5 * (oy1 - oy0))
        bm_seams = bmesh.new()
        for i in range(num_ribs + 1):
            rx = ox0 + 0.14 + (span_x - 0.28) * (i / num_ribs)
            for side in (-1, 1):
                cy = 0.5 * (ym + (oy0 if side == 1 else oy1))
                cz = 0.5 * (z_eave + z_ridge) + roof_thick + 0.012
                append_bm_box(bm_seams, (rx, cy, cz), (0.024, slope_len, 0.032), rot_matrix=Matrix.Rotation(side * slope_ang, 3, "X"))
        create_mesh_obj(f"{name}_StandingSeams", bm_seams, mat=fascia_mat, collection=collection, smooth=False)

        if cove_mat is not None:
            for cy_cove, dz_off in ((oy0 + 0.35, 0.08), (oy1 - 0.35, 0.08)):
                add_box_bounds(f"{name}_EaveCove_{cy_cove:.1f}", ox0 + 0.45, ox1 - 0.45, cy_cove - 0.025, cy_cove + 0.025, z_eave + dz_off - 0.02, z_eave + dz_off + 0.01, mat=cove_mat, collection=collection)
    else:
        xm = 0.5 * (ox0 + ox1)
        b_sw, b_se = bm.verts.new((ox0, oy0, z_eave)), bm.verts.new((ox1, oy0, z_eave))
        b_nw, b_ne = bm.verts.new((ox0, oy1, z_eave)), bm.verts.new((ox1, oy1, z_eave))
        b_ms, b_mn = bm.verts.new((xm, oy0, z_ridge)), bm.verts.new((xm, oy1, z_ridge))

        t_sw, t_se = bm.verts.new((ox0, oy0, z_eave + roof_thick)), bm.verts.new((ox1, oy0, z_eave + roof_thick))
        t_nw, t_ne = bm.verts.new((ox0, oy1, z_eave + roof_thick)), bm.verts.new((ox1, oy1, z_eave + roof_thick))
        t_ms, t_mn = bm.verts.new((xm, oy0, z_ridge + roof_thick)), bm.verts.new((xm, oy1, z_ridge + roof_thick))

        for verts_f, mi in (
            ((t_sw, t_ms, t_mn, t_nw), 0), ((t_ms, t_se, t_ne, t_mn), 0),
            ((b_nw, b_mn, b_ms, b_sw), 1), ((b_mn, b_ne, b_se, b_ms), 1),
            ((b_nw, b_sw, t_sw, t_nw), 2), ((b_se, b_ne, t_ne, t_se), 2),
            ((b_sw, b_ms, t_ms, t_sw), 2), ((b_ms, b_se, t_se, t_ms), 2),
            ((b_nw, t_nw, t_mn, b_mn), 2), ((b_mn, t_mn, t_ne, b_ne), 2),
        ):
            bm.faces.new(verts_f).material_index = mi
        create_mesh_obj(f"{name}_Slope", bm, mat=[roof_mat, soffit_mat, fascia_mat], collection=collection, uv_scale=0.6)

        add_box_bounds(f"{name}_RidgeCap", xm - 0.09, xm + 0.09, oy0 - 0.02, oy1 + 0.02, z_ridge + roof_thick - 0.01, z_ridge + roof_thick + 0.045, mat=fascia_mat, collection=collection)
        for gy, gname in ((y0 + 0.07, "GableS"), (y1 - 0.07, "GableN")):
            _add_gable_triangle(f"{name}_{gname}", (x0, gy, z_eave), (x1, gy, z_eave), (xm, gy, z_ridge), (0.0, 0.11, 0.0), gable_mat, collection)

        span_y = oy1 - oy0
        num_ribs = max(6, int(span_y / 0.55))
        slope_len = math.hypot(0.5 * (ox1 - ox0), ridge_height)
        slope_ang = math.atan2(ridge_height, 0.5 * (ox1 - ox0))
        bm_seams = bmesh.new()
        for i in range(num_ribs + 1):
            ry = oy0 + 0.14 + (span_y - 0.28) * (i / num_ribs)
            for side in (-1, 1):
                cx = 0.5 * (xm + (ox0 if side == 1 else ox1))
                cz = 0.5 * (z_eave + z_ridge) + roof_thick + 0.012
                append_bm_box(bm_seams, (cx, ry, cz), (slope_len, 0.024, 0.032), rot_matrix=Matrix.Rotation(-side * slope_ang, 3, "Y"))
        create_mesh_obj(f"{name}_StandingSeams", bm_seams, mat=fascia_mat, collection=collection, smooth=False)


def _add_flat_cantilever_roof(
    name: str,
    x0: float,
    x1: float,
    y0: float,
    y1: float,
    z0: float,
    z1: float,
    bronze_mat,
    soffit_mat,
    top_mat,
    cove_mat,
    collection: str,
    parapet_h: float = 0.08,
):
    """Build a minimalist cantilevered modern flat architectural roof slab with cedar soffit & warm cove."""
    add_box_bounds(f"{name}_Soffit", x0 + 0.12, x1 - 0.12, y0 + 0.12, y1 - 0.12, z0, z0 + 0.05, mat=soffit_mat, collection=collection)
    add_box_bounds(f"{name}_Core", x0 + 0.10, x1 - 0.10, y0 + 0.10, y1 - 0.10, z0 + 0.05, z1 - 0.02, mat=top_mat, collection=collection)
    add_box_bounds(f"{name}_Deck", x0 + 0.14, x1 - 0.14, y0 + 0.14, y1 - 0.14, z1 - 0.02, z1 + 0.01, mat=top_mat, collection=collection)

    ft = 0.12
    for fname, fx0, fx1, fy0, fy1 in (
        ("FasciaS", x0, x1, y0, y0 + ft),
        ("FasciaN", x0, x1, y1 - ft, y1),
        ("FasciaW", x0, x0 + ft, y0 + ft, y1 - ft),
        ("FasciaE", x1 - ft, x1, y0 + ft, y1 - ft),
    ):
        add_box_bounds(f"{name}_{fname}", fx0, fx1, fy0, fy1, z0 - 0.02, z1 + parapet_h, mat=bronze_mat, collection=collection)

    add_box_bounds(f"{name}_CoveS", x0 + 0.35, x1 - 0.35, y0 + 0.24, y0 + 0.29, z0 - 0.015, z0 + 0.01, mat=cove_mat, collection=collection)
    add_box_bounds(f"{name}_CoveN", x0 + 0.35, x1 - 0.35, y1 - 0.29, y1 - 0.24, z0 - 0.015, z0 + 0.01, mat=cove_mat, collection=collection)


def _add_matou_gable(name: str, gx: float, y0: float, y1: float, z_eave: float, ridge_h: float, plaster_mat, ridge_mat, collection: str):
    """Build a stepped 3-tier Suzhou white-plaster horse-head gable wall (马头墙) capped with slate coping."""
    ym = 0.5 * (y0 + y1)
    half_y = 0.5 * (y1 - y0)
    tiers = (
        (y0 - 0.12, y1 + 0.12, z_eave - 0.05, z_eave + 0.32 * ridge_h + 0.38),
        (y0 + 0.22 * half_y, y1 - 0.22 * half_y, z_eave + 0.28 * ridge_h, z_eave + 0.68 * ridge_h + 0.44),
        (ym - 0.34 * half_y, ym + 0.34 * half_y, z_eave + 0.62 * ridge_h, z_eave + ridge_h + 0.48),
    )
    for ti, (ty0, ty1, tz0, tz1) in enumerate(tiers):
        add_box_bounds(f"{name}_Wall_{ti}", gx - 0.13, gx + 0.13, ty0, ty1, tz0, tz1, mat=plaster_mat, collection=collection)
        add_box_bounds(f"{name}_Cap_{ti}", gx - 0.19, gx + 0.19, ty0 - 0.06, ty1 + 0.06, tz1, tz1 + 0.08, mat=ridge_mat, collection=collection)


def _add_jiangnan_tile_roof(
    name: str,
    x0: float,
    x1: float,
    y0: float,
    y1: float,
    z_eave: float,
    ridge_h: float,
    overhang: float,
    tile_mat,
    ridge_mat,
    soffit_mat,
    plaster_mat,
    cove_mat,
    collection: str = "Roof_Jiangnan",
):
    """Build a concave Suzhou slate-tile roof with corner-upturned eaves, ridge finials, ribs & Matou gables."""
    ox0, ox1 = x0 - overhang, x1 + overhang
    oy0, oy1 = y0 - overhang, y1 + overhang
    ym = 0.5 * (oy0 + oy1)
    half_y = 0.5 * (oy1 - oy0)
    nx_segs = 10
    ny_rings = 5
    thick = 0.09

    bm = bmesh.new()
    for side in (-1.0, 1.0):
        grid_t, grid_b = [], []
        for ix in range(nx_segs + 1):
            fx = ix / nx_segs
            x = ox0 + (ox1 - ox0) * fx
            corner_boost = (max(0.0, abs(fx * 2.0 - 1.0) - 0.68) / 0.32) ** 1.6
            row_t, row_b = [], []
            for iy in range(ny_rings + 1):
                fy = iy / ny_rings
                y = oy0 + half_y * fy if side < 0 else oy1 - half_y * fy
                flare = 0.24 * corner_boost * ((1.0 - fy) ** 2.0)
                z_base = z_eave + ridge_h * (fy ** 1.48) + flare
                row_b.append(bm.verts.new((x, y, z_base)))
                row_t.append(bm.verts.new((x, y, z_base + thick)))
            grid_b.append(row_b)
            grid_t.append(row_t)

        for ix in range(nx_segs):
            for iy in range(ny_rings):
                if side < 0:
                    bm.faces.new((grid_t[ix][iy], grid_t[ix + 1][iy], grid_t[ix + 1][iy + 1], grid_t[ix][iy + 1])).material_index = 0
                    bm.faces.new((grid_b[ix][iy + 1], grid_b[ix + 1][iy + 1], grid_b[ix + 1][iy], grid_b[ix][iy])).material_index = 1
                else:
                    bm.faces.new((grid_t[ix][iy + 1], grid_t[ix + 1][iy + 1], grid_t[ix + 1][iy], grid_t[ix][iy])).material_index = 0
                    bm.faces.new((grid_b[ix][iy], grid_b[ix + 1][iy], grid_b[ix + 1][iy + 1], grid_b[ix][iy + 1])).material_index = 1
            bm.faces.new((grid_b[ix][0], grid_b[ix + 1][0], grid_t[ix + 1][0], grid_t[ix][0]) if side < 0 else (grid_b[ix + 1][0], grid_b[ix][0], grid_t[ix][0], grid_t[ix + 1][0])).material_index = 2
        for iy in range(ny_rings):
            bm.faces.new((grid_b[0][iy], grid_t[0][iy], grid_t[0][iy + 1], grid_b[0][iy + 1]) if side < 0 else (grid_b[0][iy + 1], grid_t[0][iy + 1], grid_t[0][iy], grid_b[0][iy])).material_index = 2
            bm.faces.new((grid_b[nx_segs][iy + 1], grid_t[nx_segs][iy + 1], grid_t[nx_segs][iy], grid_b[nx_segs][iy]) if side < 0 else (grid_b[nx_segs][iy], grid_t[nx_segs][iy], grid_t[nx_segs][iy + 1], grid_b[nx_segs][iy + 1])).material_index = 2

    create_mesh_obj(f"{name}_Slope", bm, mat=[tile_mat, soffit_mat, ridge_mat], collection=collection, uv_scale=0.65)

    # Traditional Suzhou main ridge & upturned corner horns
    z_ridge = z_eave + ridge_h + thick
    add_box_bounds(f"{name}_Ridge", ox0 - 0.06, ox1 + 0.06, ym - 0.11, ym + 0.11, z_ridge - 0.02, z_ridge + 0.12, mat=ridge_mat, collection=collection)
    for hx in (ox0 - 0.12, ox1 + 0.12):
        add_box_bounds(f"{name}_Horn_{hx:.1f}", hx - 0.08, hx + 0.08, ym - 0.09, ym + 0.09, z_ridge + 0.06, z_ridge + 0.24, mat=ridge_mat, collection=collection)

    # Raised vertical tile seams (筒瓦屋脊条)
    bm_ribs = bmesh.new()
    num_ribs = max(10, int((ox1 - ox0) / 0.44))
    slope_len = math.hypot(half_y, ridge_h)
    slope_ang = math.atan2(ridge_h, half_y)
    for i in range(num_ribs + 1):
        rx = ox0 + 0.14 + (ox1 - ox0 - 0.28) * (i / num_ribs)
        for sgn in (-1, 1):
            cy = 0.5 * (ym + (oy0 if sgn == 1 else oy1))
            cz = z_eave + 0.46 * ridge_h + thick + 0.015
            append_bm_box(bm_ribs, (rx, cy, cz), (0.032, slope_len * 0.96, 0.035), rot_matrix=Matrix.Rotation(sgn * slope_ang, 3, "X"))
    create_mesh_obj(f"{name}_TileSeams", bm_ribs, mat=ridge_mat, collection=collection, smooth=False)

    if cove_mat is not None:
        for cy_c in (oy0 + 0.36, oy1 - 0.36):
            add_box_bounds(f"{name}_EaveCove_{cy_c:.1f}", ox0 + 0.45, ox1 - 0.45, cy_c - 0.025, cy_c + 0.025, z_eave + 0.06, z_eave + 0.09, mat=cove_mat, collection=collection)


def _build_ground_slabs_and_veranda(mats: dict):
    """Build 1F plinths, slabs, entry porch, threshold ramps, veranda posts and beauty benches."""
    plinth = mats["plinth_granite"]
    oak = mats["wood_oak_floor"]
    teak = mats["wood_teak"]
    walnut = mats["wood_walnut"]
    bronze = mats["bronze_frame"]
    tile_bath = mats["tile_bath"]
    travertine = mats["travertine"]

    add_box_bounds("Plinth_North", -13.15, 13.15, 6.90, 14.65, 0.0, PLINTH_H - 0.04, mat=plinth, collection="Ground_Floor")
    add_box_bounds("Floor_North_Oak", -7.4, 13.0, 7.0, 14.5, PLINTH_H - 0.04, FLOOR1_Z, mat=oak, collection="Ground_Floor")

    add_box_bounds("Floor_Foyer_Stone", -13.0, -7.4, 10.4, 14.5, PLINTH_H - 0.04, FLOOR1_Z, mat=travertine, collection="Ground_Floor")
    add_box_bounds("Floor_WestHall_Stone", -9.8, -7.4, 7.4, 10.4, PLINTH_H - 0.04, FLOOR1_Z, mat=travertine, collection="Ground_Floor")
    add_box_bounds("Entry_Porch_Step1", -14.1, -13.0, 11.5, 13.9, 0.0, 0.18, mat=plinth, collection="Ground_Floor")
    add_box_bounds("Entry_Porch_Step2", -13.65, -13.0, 11.7, 13.7, 0.18, FLOOR1_Z - 0.01, mat=travertine, collection="Ground_Floor")
    add_box_bounds("Entry_Canopy", -14.3, -13.0, 11.3, 14.1, FLOOR1_Z + 2.75, FLOOR1_Z + 2.95, mat=bronze, collection="Ground_Floor")

    add_box_bounds("Plinth_West", -13.15, -7.30, -4.65, 7.0, 0.0, PLINTH_H - 0.04, mat=plinth, collection="Ground_Floor")
    add_box_bounds("Floor_West_Laundry", -13.0, -9.8, 7.4, 10.4, PLINTH_H - 0.04, FLOOR1_Z, mat=tile_bath, collection="Ground_Floor")
    add_box_bounds("Floor_West_Kitchen", -13.0, -7.4, 2.2, 7.4, PLINTH_H - 0.04, FLOOR1_Z, mat=tile_bath, collection="Ground_Floor")
    add_box_bounds("Floor_West_Dining", -13.0, -7.4, -4.5, 2.2, PLINTH_H - 0.04, FLOOR1_Z, mat=oak, collection="Ground_Floor")

    add_box_bounds("Plinth_East", 7.30, 13.15, -4.65, 7.0, 0.0, PLINTH_H - 0.04, mat=plinth, collection="Ground_Floor")
    add_box_bounds("Floor_East_Oak", 7.4, 13.0, -4.5, 7.0, PLINTH_H - 0.04, FLOOR1_Z, mat=oak, collection="Ground_Floor")

    add_box_bounds("Floor_PublicBath1", -7.35, -5.42, 9.62, 12.88, FLOOR1_Z - 0.02, FLOOR1_Z + 0.005, mat=tile_bath, collection="Ground_Floor")
    add_box_bounds("Floor_ElderBath2", 8.82, 12.95, 7.02, 8.90, FLOOR1_Z - 0.02, FLOOR1_Z + 0.005, mat=tile_bath, collection="Ground_Floor")

    add_box_bounds("Plinth_Veranda", -7.4, 7.4, 4.9, 7.0, 0.0, PLINTH_H - 0.05, mat=plinth, collection="Ground_Floor")
    add_box_bounds("Floor_Veranda_Teak", -7.4, 7.4, 5.0, 7.0, PLINTH_H - 0.05, FLOOR1_Z - 0.02, mat=teak, collection="Ground_Floor")
    add_box_bounds("Veranda_Step_1", -3.4, 3.4, 4.55, 5.0, 0.0, 0.18, mat=plinth, collection="Ground_Floor")
    add_box_bounds("WestDining_Step", -7.35, -6.85, -3.45, -1.55, 0.0, 0.18, mat=plinth, collection="Ground_Floor")
    add_box_bounds("EastGym_Step", 6.85, 7.35, -3.45, -1.55, 0.0, 0.18, mat=plinth, collection="Ground_Floor")
    add_box_bounds("WestSouth_Step", -8.85, -7.55, -5.05, -4.50, 0.0, 0.18, mat=plinth, collection="Ground_Floor")
    add_box_bounds("NE_Garden_Step", 9.6, 11.4, 14.6, 15.10, 0.0, 0.18, mat=plinth, collection="Ground_Floor")

    for rname, loc, dims, rot in (
        ("Collider_EntryPorch_Ramp", (-13.65, 12.7, 0.16), (1.35, 2.25, 0.10), (0.0, math.radians(-16.0), 0.0)),
        ("Collider_Veranda_Ramp", (0.0, 4.72, 0.16), (6.80, 1.05, 0.10), (math.radians(17.0), 0.0, 0.0)),
        ("Collider_WestDining_Ramp", (-7.12, -2.50, 0.16), (1.05, 1.85, 0.10), (0.0, math.radians(17.0), 0.0)),
        ("Collider_EastGym_Ramp", (7.12, -2.50, 0.16), (1.05, 1.85, 0.10), (0.0, math.radians(-17.0), 0.0)),
        ("Collider_WestSouth_Ramp", (-8.20, -4.78, 0.16), (1.25, 1.05, 0.10), (math.radians(17.0), 0.0, 0.0)),
        ("Collider_NEGarden_Ramp", (10.50, 14.85, 0.16), (1.75, 1.05, 0.10), (math.radians(-17.0), 0.0, 0.0)),
    ):
        add_walkable_collider_box(rname, loc, dims, plinth, rot)

    for vx in (-7.1, -3.5, 3.5, 7.1):
        add_box_bounds(f"Veranda_Post_{vx:.1f}", vx - 0.08, vx + 0.08, 5.08, 5.24, FLOOR1_Z - 0.02, SLAB2_Z, mat=bronze, collection="Ground_Floor")
    add_box_bounds("Veranda_CoveLight", -7.0, 7.0, 5.28, 5.42, SLAB2_Z - 0.06, SLAB2_Z - 0.01, mat=mats["warm_cove"], collection="Ground_Floor")

    for bside, bx0, bx1 in (("W", -6.45, -3.95), ("E", 3.95, 6.45)):
        add_box_bounds(f"Veranda_BenchSeat_{bside}", bx0, bx1, 5.14, 5.56, FLOOR1_Z + 0.38, FLOOR1_Z + 0.44, mat=walnut, collection="Ground_Floor")
        add_box_bounds(f"Veranda_BenchBack_{bside}", bx0, bx1, 5.10, 5.16, FLOOR1_Z + 0.44, FLOOR1_Z + 0.86, mat=walnut, collection="Ground_Floor")
        add_box(f"Veranda_BenchLegL_{bside}", (bx0 + 0.12, 5.35, FLOOR1_Z + 0.19), (0.08, 0.36, 0.38), mat=walnut, collection="Ground_Floor")
        add_box(f"Veranda_BenchLegR_{bside}", (bx1 - 0.12, 5.35, FLOOR1_Z + 0.19), (0.08, 0.36, 0.38), mat=walnut, collection="Ground_Floor")


def _build_ground_walls(mats: dict):
    """Build all v10 1F exterior and interior partition walls with flush window/door openings."""
    plaster = mats["plaster_white"]
    plaster_int = mats["plaster_interior"]
    walnut = mats["wood_walnut"]
    bronze = mats["bronze_frame"]
    glass = mats["glass"]

    # Outer North Wall: (-13.0, 14.5) -> (13.0, 14.5)
    add_wall_with_openings(
        "Wall_NorthExt", (-13.0, 14.5), (13.0, 14.5), FLOOR1_Z, WALL1_H, EXT_WALL_T,
        openings=[
            {"u0": 1.2, "u1": 4.4, "z0": 0.40, "z1": 2.85, "type": "window", "mullions": 3},   # Foyer north forest window
            {"u0": 6.4, "u1": 9.2, "z0": 0.40, "z1": 2.85, "type": "window", "mullions": 2},   # Gallery window W
            {"u0": 10.6, "u1": 14.8, "z0": 0.40, "z1": 2.85, "type": "window", "mullions": 3}, # Gallery center forest window
            {"u0": 15.6, "u1": 18.2, "z0": 0.40, "z1": 2.85, "type": "window", "mullions": 2}, # L-Stair Landing north window
            {"u0": 19.2, "u1": 21.6, "z0": 0.40, "z1": 2.85, "type": "window", "mullions": 2}, # Gallery window E
            {"u0": 22.7, "u1": 24.3, "z0": 0.0, "z1": 2.45, "type": "open"},                   # NE Garden Door
        ],
        wall_mat=plaster, frame_mat=bronze, glass_mat=glass, collection="Ground_Floor"
    )

    # Interior North Gallery South Wall (Y = 12.9) — open span X = -5.4..3.8 for column-free living & L-stair Flight 1
    add_wall_with_openings(
        "Wall_NorthCorridor_SW", (-7.4, 12.9), (-5.4, 12.9), FLOOR1_Z, WALL1_H, INT_WALL_T,
        openings=[{"u0": 0.5, "u1": 1.5, "z0": 0.0, "z1": 2.35, "type": "open"}],
        wall_mat=plaster_int, frame_mat=walnut, glass_mat=glass, collection="Ground_Floor"
    )
    add_wall_with_openings(
        "Wall_NorthCorridor_SE", (3.8, 12.9), (13.0, 12.9), FLOOR1_Z, WALL1_H, INT_WALL_T,
        openings=[
            {"u0": 2.0, "u1": 3.0, "z0": 0.0, "z1": 2.35, "type": "open"},  # 1F Garden Guest Bedroom Door (X=5.8..6.8)
            {"u0": 3.6, "u1": 5.0, "z0": 0.0, "z1": 3.10, "type": "open"},  # Portal into shortened 5.9m East Corridor (X=7.4..8.8)
        ],
        wall_mat=plaster_int, frame_mat=walnut, glass_mat=glass, collection="Ground_Floor"
    )

    # North Wing South Wall (Y = 7.0): Sightline Gallery [-7.4..-5.4], Grand Living [-5.4..3.8], Garden Guest Bed [3.8..7.4]
    add_wall_with_openings(
        "Wall_NorthSouthFacing", (-7.4, 7.0), (7.4, 7.0), FLOOR1_Z, WALL1_H, EXT_WALL_T,
        openings=[
            {"u0": 0.25, "u1": 1.80, "z0": 0.05, "z1": 2.85, "type": "window", "mullions": 1}, # Courtyard Sightline Gallery glass
            {"u0": 2.4, "u1": 4.6, "z0": 0.05, "z1": 2.85, "type": "window", "mullions": 2},   # Living window W
            {"u0": 4.6, "u1": 7.4, "z0": 0.0, "z1": 2.85, "type": "door", "mullions": 0, "leave_open": True}, # Courtyard Portal
            {"u0": 7.4, "u1": 10.6, "z0": 0.05, "z1": 2.85, "type": "window", "mullions": 3},  # Living window E (wider span!)
            {"u0": 11.5, "u1": 14.2, "z0": 0.40, "z1": 2.85, "type": "window", "mullions": 2}, # Garden Guest Bedroom courtyard panorama
        ],
        wall_mat=plaster, frame_mat=bronze, glass_mat=glass, collection="Ground_Floor"
    )

    # Public Bath 1 & Sightline Gallery / Living Partitions
    add_wall_with_openings("Part_PubBath1_S", (-7.4, 9.6), (-5.4, 9.6), FLOOR1_Z, WALL1_H, INT_WALL_T, [], plaster_int, walnut, glass, "Ground_Floor")
    add_wall_with_openings(
        "Part_PubBath1_E", (-5.4, 7.0), (-5.4, 12.9), FLOOR1_Z, WALL1_H, INT_WALL_T,
        openings=[{"u0": 0.2, "u1": 1.8, "z0": 0.0, "z1": 2.65, "type": "open"}],
        wall_mat=plaster_int, frame_mat=walnut, glass_mat=glass, collection="Ground_Floor"
    )
    add_wall_with_openings("Part_Living_Guest", (3.8, 7.0), (3.8, 12.9), FLOOR1_Z, WALL1_H, INT_WALL_T, [], plaster_int, walnut, glass, "Ground_Floor")

    # West Wing (Foyer + Dedicated Hallway + Enclosed Laundry + Chef's L-Kitchen + 8-Seat Dining)
    add_wall_with_openings(
        "Wall_West_Outer", (-13.0, -4.5), (-13.0, 14.5), FLOOR1_Z, WALL1_H, EXT_WALL_T,
        openings=[
            {"u0": 1.0, "u1": 5.8, "z0": 0.40, "z1": 2.85, "type": "window", "mullions": 4},
            {"u0": 7.2, "u1": 10.6, "z0": 1.00, "z1": 2.85, "type": "window", "mullions": 3},
            {"u0": 12.6, "u1": 14.2, "z0": 1.00, "z1": 2.85, "type": "window", "mullions": 2},
            {"u0": 16.5, "u1": 17.9, "z0": 0.0, "z1": 2.55, "type": "open"},
        ],
        wall_mat=plaster, frame_mat=bronze, glass_mat=glass, collection="Ground_Floor"
    )
    add_wall_with_openings(
        "Wall_West_Inner", (-7.4, -4.5), (-7.4, 14.5), FLOOR1_Z, WALL1_H, EXT_WALL_T,
        openings=[
            {"u0": 1.2, "u1": 2.8, "z0": 0.0, "z1": 2.85, "type": "door", "mullions": 0, "leave_open": True},
            {"u0": 2.8, "u1": 7.4, "z0": 0.05, "z1": 2.85, "type": "window", "mullions": 4},
            {"u0": 9.7, "u1": 11.1, "z0": 0.0, "z1": 2.45, "type": "open"},
            {"u0": 11.9, "u1": 13.3, "z0": 0.0, "z1": 2.65, "type": "open"},
            {"u0": 17.5, "u1": 18.8, "z0": 0.0, "z1": 2.55, "type": "open"},
        ],
        wall_mat=plaster, frame_mat=bronze, glass_mat=glass, collection="Ground_Floor"
    )
    add_wall_with_openings(
        "Wall_West_South", (-13.0, -4.5), (-7.4, -4.5), FLOOR1_Z, WALL1_H, EXT_WALL_T,
        openings=[
            {"u0": 0.8, "u1": 3.8, "z0": 0.40, "z1": 2.85, "type": "window", "mullions": 3},
            {"u0": 4.3, "u1": 5.3, "z0": 0.0, "z1": 2.45, "type": "open"},
        ],
        wall_mat=plaster, frame_mat=bronze, glass_mat=glass, collection="Ground_Floor"
    )
    add_wall_with_openings(
        "Part_Foyer_South", (-13.0, 10.4), (-7.4, 10.4), FLOOR1_Z, WALL1_H, INT_WALL_T,
        openings=[{"u0": 3.4, "u1": 5.4, "z0": 0.0, "z1": 2.65, "type": "open"}],
        wall_mat=plaster_int, frame_mat=walnut, glass_mat=glass, collection="Ground_Floor"
    )
    add_wall_with_openings("Part_Laundry_South", (-13.0, 7.4), (-9.8, 7.4), FLOOR1_Z, WALL1_H, INT_WALL_T, [], plaster_int, walnut, glass, "Ground_Floor")
    add_wall_with_openings(
        "Part_Laundry_East", (-9.8, 7.4), (-9.8, 10.4), FLOOR1_Z, WALL1_H, INT_WALL_T,
        openings=[{"u0": 1.0, "u1": 2.0, "z0": 0.0, "z1": 2.35, "type": "open"}],
        wall_mat=plaster_int, frame_mat=walnut, glass_mat=glass, collection="Ground_Floor"
    )

    # East Wing v10: Shortened 5.9m Courtyard Corridor + Accessible Elder En-Suite (North) + Grand Woodland Study + Lakeside Gym
    add_wall_with_openings(
        "Wall_East_Outer", (13.0, -4.5), (13.0, 14.5), FLOOR1_Z, WALL1_H, EXT_WALL_T,
        openings=[
            {"u0": 0.9, "u1": 4.7, "z0": 0.40, "z1": 2.85, "type": "window", "mullions": 3},   # Lakeside Gym east panorama
            {"u0": 6.1, "u1": 10.5, "z0": 0.40, "z1": 2.85, "type": "window", "mullions": 4},  # Grand Woodland Study east bamboo & wisteria panorama
            {"u0": 11.9, "u1": 13.1, "z0": 1.55, "z1": 2.85, "type": "window", "mullions": 1}, # Elder En-Suite Bath 2 clerestory
            {"u0": 14.1, "u1": 16.8, "z0": 0.40, "z1": 2.85, "type": "window", "mullions": 3}, # Accessible Elder En-Suite NE window
            {"u0": 17.8, "u1": 18.6, "z0": 0.40, "z1": 2.85, "type": "window", "mullions": 1}, # North Gallery east end picture window
        ],
        wall_mat=plaster, frame_mat=bronze, glass_mat=glass, collection="Ground_Floor"
    )
    add_wall_with_openings(
        "Wall_East_Inner", (7.4, -4.5), (7.4, 12.9), FLOOR1_Z, WALL1_H, EXT_WALL_T,
        openings=[
            {"u0": 1.2, "u1": 2.8, "z0": 0.0, "z1": 2.85, "type": "door", "mullions": 0, "leave_open": True},
            {"u0": 2.8, "u1": 11.1, "z0": 0.05, "z1": 2.85, "type": "window", "mullions": 6},  # Gym + Grand Study courtyard panorama
            {"u0": 11.9, "u1": 16.6, "z0": 0.05, "z1": 2.85, "type": "window", "mullions": 4}, # Shortened East Corridor courtyard glass
        ],
        wall_mat=plaster, frame_mat=bronze, glass_mat=glass, collection="Ground_Floor"
    )
    add_wall_with_openings(
        "Wall_East_South", (7.4, -4.5), (13.0, -4.5), FLOOR1_Z, WALL1_H, EXT_WALL_T,
        openings=[{"u0": 0.8, "u1": 4.8, "z0": 0.40, "z1": 2.85, "type": "window", "mullions": 3}],
        wall_mat=plaster, frame_mat=bronze, glass_mat=glass, collection="Ground_Floor"
    )
    add_wall_with_openings(
        "Part_EastCorridor_E", (8.8, 7.0), (8.8, 12.9), FLOOR1_Z, WALL1_H, INT_WALL_T,
        openings=[{"u0": 3.4, "u1": 4.4, "z0": 0.0, "z1": 2.35, "type": "open"}],
        wall_mat=plaster_int, frame_mat=walnut, glass_mat=glass, collection="Ground_Floor"
    )
    add_wall_with_openings(
        "Part_Elder_Bath2", (8.8, 8.9), (13.0, 8.9), FLOOR1_Z, WALL1_H, INT_WALL_T,
        openings=[{"u0": 0.6, "u1": 1.6, "z0": 0.0, "z1": 2.30, "type": "open"}],
        wall_mat=plaster_int, frame_mat=walnut, glass_mat=glass, collection="Ground_Floor"
    )
    add_wall_with_openings("Part_Elder_Study", (8.8, 7.0), (13.0, 7.0), FLOOR1_Z, WALL1_H, INT_WALL_T, [], plaster_int, walnut, glass, "Ground_Floor")
    add_wall_with_openings("Part_Study_Gym", (11.0, 1.2), (13.0, 1.2), FLOOR1_Z, WALL1_H, INT_WALL_T, [], plaster_int, walnut, glass, "Ground_Floor")


def _build_interactive_doors(mats: dict):
    """Build all 19 interactive hinged and sliding doors tagged for Three.js interaction."""
    walnut = mats["wood_walnut"]
    bronze = mats["bronze_frame"]
    brass = mats["brass_handle"]
    glass = mats["glass"]

    d = add_interactive_door("Door_Entry_L", (-13.0, 12.0, FLOOR1_Z), 0.70, 2.50, 0.06, 90.0, walnut, brass, "swing", 95.0)
    d["door_label"] = "主入户左门"
    d = add_interactive_door("Door_Entry_R", (-13.0, 13.4, FLOOR1_Z), 0.70, 2.50, 0.06, -90.0, walnut, brass, "swing", -95.0)
    d["door_label"] = "主入户右门"
    d = add_interactive_door("Door_Laundry", (-9.8, 8.4, FLOOR1_Z), 0.95, 2.30, 0.05, 90.0, walnut, brass, "swing", 85.0)
    d["door_label"] = "洗衣房门"
    d = add_interactive_door("Door_PublicBath1", (-6.9, 12.9, FLOOR1_Z), 0.95, 2.30, 0.05, 0.0, walnut, brass, "swing", -85.0)
    d["door_label"] = "一层客卫门"
    d = add_interactive_door("Door_GuestBed1F", (5.8, 12.9, FLOOR1_Z), 1.00, 2.32, 0.05, 0.0, walnut, brass, "swing", -85.0)
    d["door_label"] = "一层庭院客房门"
    d = add_interactive_door("Door_ElderSuite", (8.8, 10.4, FLOOR1_Z), 1.00, 2.32, 0.05, 90.0, walnut, brass, "swing", -85.0)
    d["door_label"] = "长辈套房门"
    d = add_interactive_door("Door_ElderBath", (9.4, 8.9, FLOOR1_Z), 0.95, 2.28, 0.05, 0.0, walnut, brass, "swing", 85.0)
    d["door_label"] = "长辈套卫门"
    d = add_interactive_door("Door_NE_Garden", (9.7, 14.5, FLOOR1_Z), 1.50, 2.40, 0.06, 0.0, glass, brass, "swing", 90.0, is_glass=True, frame_mat=bronze)
    d["door_label"] = "北园门"

    dlv = add_interactive_door("Door_Living_Slider", (-2.8, 7.0, FLOOR1_Z), 2.80, 2.80, 0.06, 0.0, glass, brass, "slide", 0.0, slide_vec=(2.6, 0.0, 0.0), is_glass=True, frame_mat=bronze)
    dlv["door_label"] = "客厅中庭推拉门"
    d_din = add_interactive_door("Door_Dining_Courtyard", (-7.4, -3.3, FLOOR1_Z), 1.60, 2.80, 0.05, 90.0, glass, brass, "slide", 0.0, slide_vec=(0.0, 1.45, 0.0), is_glass=True, frame_mat=bronze)
    d_din["door_label"] = "餐厅中庭推拉门"
    d_gym = add_interactive_door("Door_Gym_Courtyard", (7.4, -3.3, FLOOR1_Z), 1.60, 2.80, 0.05, 90.0, glass, brass, "slide", 0.0, slide_vec=(0.0, 1.45, 0.0), is_glass=True, frame_mat=bronze)
    d_gym["door_label"] = "健身房中庭推拉门"

    ms_door = add_interactive_door("Door_Master2F_Suite", (0.0, 8.42, FLOOR2_Z + 0.03), 1.06, 2.34, 0.05, 90.0, walnut, brass, "swing", 90.0)
    ms_door["door_label"] = "二楼主卧套房隐私门"
    on_door = add_interactive_door("Door_Onsen_2F", (-10.0, 11.37, FLOOR2_Z + 0.03), 0.90, 2.32, 0.05, 90.0, glass, brass, "swing", -88.0, is_glass=True, frame_mat=bronze)
    on_door["door_label"] = "二层主卫直通私汤门"
    m2s = add_interactive_door("Door_Master2F_South", (-3.6, 7.2, FLOOR2_Z), 2.40, 2.70, 0.05, 0.0, glass, brass, "slide", 0.0, slide_vec=(-2.1, 0.0, 0.0), is_glass=True, frame_mat=bronze)
    m2s["door_label"] = "主卧南阳台推拉门"
    m2w = add_interactive_door("Door_Master2F_West", (-10.0, 7.6, FLOOR2_Z), 1.80, 2.70, 0.05, 90.0, glass, brass, "slide", 0.0, slide_vec=(0.0, 1.5, 0.0), is_glass=True, frame_mat=bronze)
    m2w["door_label"] = "衣帽间西露台推拉门"
    f2s = add_interactive_door("Door_Family2F_South", (1.0, 7.2, FLOOR2_Z), 3.00, 2.70, 0.05, 0.0, glass, brass, "slide", 0.0, slide_vec=(2.6, 0.0, 0.0), is_glass=True, frame_mat=bronze)
    f2s["door_label"] = "二楼樱庭起居推拉门"
    e2s = add_interactive_door("Door_EastSuite2F_South", (7.8, 7.2, FLOOR2_Z), 2.00, 2.70, 0.05, 0.0, glass, brass, "slide", 0.0, slide_vec=(1.7, 0.0, 0.0), is_glass=True, frame_mat=bronze)
    e2s["door_label"] = "二层东套房星空露台推拉门"
    b3_door = add_interactive_door("Door_Bed3_2F", (9.02, 12.8, FLOOR2_Z + 0.03), 1.00, 2.34, 0.05, 0.0, walnut, brass, "swing", -88.0)
    b3_door["door_label"] = "二层东次卧套房门"
    sky_gate = add_interactive_door("Door_Skybridge_2F", (10.64, 14.0, FLOOR2_Z + 0.04), 1.14, 1.14, 0.045, 0.0, glass, brass, "swing", 88.0, is_glass=True, frame_mat=bronze)
    sky_gate["door_label"] = "树梢空中吊桥安全门"


def _build_l_staircase(mats: dict) -> float:
    """Build 1F->2F sculptural L-shaped staircase in NE core and continuous ramp colliders."""
    walnut = mats["wood_walnut"]
    bronze = mats["bronze_frame"]

    top_z = FLOOR2_Z + 0.03  # 4.08m
    mid_z = FLOOR1_Z + 2.48  # 2.84m (leaves 2.36m+ clear headroom underneath in 1F North Gallery)

    # Flight 1: 12 treads ascending North along X = 3.20 (X = 2.60..3.80, Y = 9.60..12.90)
    n1 = 12
    for s in range(n1):
        sy = 9.60 + (12.90 - 9.60) * ((s + 0.5) / n1)
        sz = FLOOR1_Z + (mid_z - FLOOR1_Z) * ((s + 1) / n1) - 0.03
        add_box(f"Stair_Tread_{s+1}", (3.20, sy, sz), (1.16, 0.27, 0.06), mat=walnut, collection="Ground_Floor", bevel=0.008)
    f1_len = math.hypot(3.30, mid_z - FLOOR1_Z)
    f1_ang = math.atan2(mid_z - FLOOR1_Z, 3.30)
    rail1 = add_box("Stair_Handrail_1", (2.63, 11.25, 0.5 * (FLOOR1_Z + mid_z) + 0.90), (0.045, f1_len, 0.045), mat=bronze, collection="Ground_Floor")
    rail1.rotation_euler = (f1_ang, 0.0, 0.0)

    # Corner Floating Oak Mid-Landing (X = 2.60..3.80, Y = 12.90..14.40)
    add_box_bounds("Stair_MidLanding", 2.60, 3.80, 12.90, 14.40, mid_z - 0.11, mid_z, mat=walnut, collection="Ground_Floor", bevel=0.01)

    # Flight 2: 6 treads ascending East along Y = 13.65 (X = 3.80..5.40, Y = 12.90..14.40)
    n2 = 6
    for s in range(n2):
        sx = 3.80 + (5.40 - 3.80) * ((s + 0.5) / n2)
        sz = mid_z + (top_z - mid_z) * ((s + 1) / n2) - 0.03
        add_box(f"Stair_Tread_{n1 + s + 1}", (sx, 13.65, sz), (0.27, 1.46, 0.06), mat=walnut, collection="Ground_Floor", bevel=0.008)
    f2_len = math.hypot(1.60, top_z - mid_z)
    f2_ang = math.atan2(top_z - mid_z, 1.60)
    rail2 = add_box("Stair_Handrail_2", (4.60, 12.93, 0.5 * (mid_z + top_z) + 0.90), (f2_len, 0.045, 0.045), mat=bronze, collection="Ground_Floor")
    rail2.rotation_euler = (0.0, -f2_ang, 0.0)

    # Continuous Walkable Ramp Colliders (Flight 1 North -> Mid-Landing -> Flight 2 East onto 2F Slab)
    bm1 = bmesh.new()
    pts1 = [(9.42, FLOOR1_Z), (12.90, mid_z), (14.42, mid_z)]
    rows1 = [(bm1.verts.new((2.58, py, pz)), bm1.verts.new((3.82, py, pz))) for py, pz in pts1]
    for i in range(len(rows1) - 1):
        bm1.faces.new((rows1[i][0], rows1[i][1], rows1[i + 1][1], rows1[i + 1][0]))
    col1 = create_mesh_obj("Collider_Stair2F_Flight1", bm1, mat=walnut, collection="Colliders_Walkable")
    col1["collider_only"] = True

    bm2 = bmesh.new()
    pts2 = [(3.74, mid_z), (5.42, top_z), (5.90, top_z)]
    rows2 = [(bm2.verts.new((px, 12.88, pz)), bm2.verts.new((px, 14.42, pz))) for px, pz in pts2]
    for i in range(len(rows2) - 1):
        bm2.faces.new((rows2[i][0], rows2[i + 1][0], rows2[i + 1][1], rows2[i][1]))
    col2 = create_mesh_obj("Collider_Stair2F_Flight2", bm2, mat=walnut, collection="Colliders_Walkable")
    col2["collider_only"] = True
    return top_z


def _build_second_floor_structure(mats: dict, top_z: float):
    """Build v10 L-shaped 2F structural slabs, sky-terrace decking, exterior walls, chimney and privacy walls."""
    plaster, plaster_int, plinth, oak = mats["plaster_white"], mats["plaster_interior"], mats["plinth_granite"], mats["wood_oak_floor"]
    teak, walnut, bronze = mats["wood_teak"], mats["wood_walnut"], mats["bronze_frame"]
    glass, tile_bath, travertine = mats["glass"], mats["tile_bath"], mats["travertine"]

    # Slabs with L-shaped stairwell void at (X=2.60..3.80, Y=10.80..14.50) & (X=3.80..5.40, Y=12.85..14.50)
    add_box_bounds("Slab2_Main_W", -13.10, 2.60, 6.90, 14.60, SLAB2_Z, FLOOR2_Z, mat=plaster, collection="Second_Floor")
    add_box_bounds("Slab2_Main_MidS", 2.60, 5.40, 6.90, 10.80, SLAB2_Z, FLOOR2_Z, mat=plaster, collection="Second_Floor")
    add_box_bounds("Slab2_Main_MidC", 3.80, 5.40, 10.80, 12.85, SLAB2_Z, FLOOR2_Z, mat=plaster, collection="Second_Floor")
    add_box_bounds("Slab2_Main_E", 5.40, 13.10, 6.90, 14.60, SLAB2_Z, FLOOR2_Z, mat=plaster, collection="Second_Floor")
    add_box_bounds("Slab2_Veranda_Cover", -13.10, 13.10, 5.00, 6.95, SLAB2_Z, FLOOR2_Z - 0.01, mat=plaster, collection="Second_Floor")
    add_box_bounds("Slab2_WestWing", -13.10, -7.30, -4.60, 5.05, SLAB2_Z, FLOOR2_Z - 0.01, mat=plaster, collection="Second_Floor")
    add_box_bounds("Slab2_EastWing", 7.30, 13.10, -4.60, 5.05, SLAB2_Z, FLOOR2_Z - 0.01, mat=plaster, collection="Second_Floor")

    for name, x0, x1, y0, y1 in (
        ("Terrace2_Fascia_W", -13.14, -12.96, -4.64, 14.64),
        ("Terrace2_Fascia_E", 12.96, 13.14, -4.64, 14.64),
        ("Terrace2_Fascia_WestWing_S", -13.14, -7.26, -4.64, -4.48),
        ("Terrace2_Fascia_EastWing_S", 7.26, 13.14, -4.64, -4.48),
        ("Terrace2_Fascia_WestWing_In", -7.42, -7.26, -4.48, 5.04),
        ("Terrace2_Fascia_EastWing_In", 7.26, 7.42, -4.48, 5.04),
        ("Terrace2_Fascia_Center_S", -7.30, 7.30, 4.94, 5.04),
    ):
        add_box_bounds(name, x0, x1, y0, y1, SLAB2_Z - 0.02, FLOOR2_Z + 0.05, mat=bronze, collection="Second_Floor")
    add_box_bounds("WingEave_Cove_W", -7.39, -7.33, -4.20, 4.80, SLAB2_Z - 0.05, SLAB2_Z, mat=mats["warm_cove"], collection="Second_Floor")
    add_box_bounds("WingEave_Cove_E", 7.33, 7.39, -4.20, 4.80, SLAB2_Z - 0.05, SLAB2_Z, mat=mats["warm_cove"], collection="Second_Floor")

    # Walkable Teak Terraces (full West & East 2F south wing sky decks)
    add_box_bounds("Terrace2_Teak_W", -12.96, -10.0, 5.05, 10.60, FLOOR2_Z - 0.01, FLOOR2_Z + 0.04, mat=teak, collection="Second_Floor")
    add_box_bounds("Floor2_OnsenStone", -12.96, -10.0, 10.60, 14.40, FLOOR2_Z - 0.01, FLOOR2_Z + 0.04, mat=travertine, collection="Second_Floor")
    add_box_bounds("Terrace2_Teak_MasterS", -10.0, 0.0, 5.05, 7.25, FLOOR2_Z - 0.01, FLOOR2_Z + 0.04, mat=teak, collection="Second_Floor")
    add_box_bounds("Terrace2_Teak_CenterS", 0.0, 7.42, 5.05, 7.25, FLOOR2_Z - 0.01, FLOOR2_Z + 0.04, mat=teak, collection="Second_Floor")
    add_box_bounds("Terrace2_Teak_WestDeck", -12.96, -7.42, -4.48, 5.06, FLOOR2_Z - 0.01, FLOOR2_Z + 0.04, mat=teak, collection="Second_Floor")
    add_box_bounds("Terrace2_Teak_EastDeck", 7.42, 12.96, -4.48, 7.25, FLOOR2_Z - 0.01, FLOOR2_Z + 0.04, mat=teak, collection="Second_Floor")
    add_box_bounds("Terrace2_Teak_EastSide", 11.60, 12.96, 7.25, 12.00, FLOOR2_Z - 0.01, FLOOR2_Z + 0.04, mat=teak, collection="Second_Floor")
    add_box_bounds("Terrace2_Teak_PorchNE", 10.60, 12.96, 12.00, 14.40, FLOOR2_Z - 0.01, FLOOR2_Z + 0.04, mat=teak, collection="Second_Floor")

    # 2F Indoor Floor Finishes
    add_box_bounds("Floor2_MasterBed", -5.40, 0.00, 7.20, 14.40, FLOOR2_Z - 0.01, top_z, mat=oak, collection="Second_Floor")
    add_box_bounds("Floor2_MasterCloset", -10.00, -5.40, 7.20, 11.20, FLOOR2_Z - 0.01, top_z, mat=oak, collection="Second_Floor")
    add_box_bounds("Floor2_FamilyRoom_W", 0.00, 2.60, 7.20, 14.40, FLOOR2_Z - 0.01, top_z, mat=oak, collection="Second_Floor")
    add_box_bounds("Floor2_FamilyRoom_S", 2.60, 6.80, 7.20, 10.80, FLOOR2_Z - 0.01, top_z, mat=oak, collection="Second_Floor")
    add_box_bounds("Floor2_FamilyRoom_C", 3.80, 6.80, 10.80, 12.85, FLOOR2_Z - 0.01, top_z, mat=oak, collection="Second_Floor")
    add_box_bounds("Floor2_NorthGallery_E", 5.40, 10.60, 12.85, 14.40, FLOOR2_Z - 0.01, top_z, mat=oak, collection="Second_Floor")
    add_box_bounds("Floor2_EastSuite", 6.80, 11.60, 7.20, 12.80, FLOOR2_Z - 0.01, top_z, mat=oak, collection="Second_Floor")
    add_box_bounds("Floor2_MasterBath4", -10.00, -5.40, 11.20, 14.40, FLOOR2_Z - 0.01, top_z + 0.005, mat=tile_bath, collection="Second_Floor")
    add_box_bounds("Floor2_EastBath5", 6.80, 8.80, 10.40, 12.80, FLOOR2_Z - 0.01, top_z + 0.005, mat=tile_bath, collection="Second_Floor")

    # 2F Exterior Envelope Walls
    add_wall_with_openings(
        "Wall2_South", (-10.0, 7.2), (11.6, 7.2), FLOOR2_Z, WALL2_H, 0.22,
        openings=[
            {"u0": 0.8, "u1": 3.8, "z0": 0.40, "z1": 2.75, "type": "window", "mullions": 2},
            {"u0": 5.1, "u1": 6.4, "z0": 0.05, "z1": 2.75, "type": "window", "mullions": 1},
            {"u0": 6.4, "u1": 8.8, "z0": 0.0, "z1": 2.75, "type": "door", "mullions": 0, "leave_open": True},
            {"u0": 8.8, "u1": 9.6, "z0": 0.05, "z1": 2.75, "type": "window", "mullions": 0},
            {"u0": 11.0, "u1": 14.0, "z0": 0.0, "z1": 2.75, "type": "door", "mullions": 0, "leave_open": True},
            {"u0": 14.0, "u1": 16.2, "z0": 0.05, "z1": 2.75, "type": "window", "mullions": 2},
            {"u0": 17.8, "u1": 19.8, "z0": 0.0, "z1": 2.75, "type": "door", "mullions": 0, "leave_open": True},
            {"u0": 19.8, "u1": 21.1, "z0": 0.40, "z1": 2.75, "type": "window", "mullions": 1},
        ],
        wall_mat=plaster, frame_mat=bronze, glass_mat=glass, collection="Second_Floor"
    )
    add_wall_with_openings(
        "Wall2_North", (-10.0, 14.5), (10.6, 14.5), FLOOR2_Z, WALL2_H, 0.22,
        openings=[
            {"u0": 0.8, "u1": 4.0, "z0": 0.40, "z1": 2.75, "type": "window", "mullions": 3},
            {"u0": 5.2, "u1": 6.6, "z0": 0.40, "z1": 2.75, "type": "window", "mullions": 1},
            {"u0": 8.2, "u1": 9.4, "z0": 0.40, "z1": 2.75, "type": "window", "mullions": 1},
            {"u0": 10.8, "u1": 15.2, "z0": 0.40, "z1": 2.75, "type": "window", "mullions": 4},
            {"u0": 16.2, "u1": 19.8, "z0": 0.40, "z1": 2.75, "type": "window", "mullions": 3},
        ],
        wall_mat=plaster, frame_mat=bronze, glass_mat=glass, collection="Second_Floor"
    )
    add_wall_with_openings(
        "Wall2_West", (-10.0, 7.2), (-10.0, 14.5), FLOOR2_Z, WALL2_H, 0.22,
        openings=[
            {"u0": 0.4, "u1": 2.2, "z0": 0.0, "z1": 2.75, "type": "door", "mullions": 0, "leave_open": True},
            {"u0": 4.15, "u1": 5.10, "z0": 0.0, "z1": 2.38, "type": "open"},
            {"u0": 5.60, "u1": 6.80, "z0": 0.85, "z1": 2.75, "type": "window", "mullions": 1},
        ],
        wall_mat=plaster, frame_mat=bronze, glass_mat=glass, collection="Second_Floor"
    )
    add_wall_with_openings(
        "Wall2_East_Suite", (11.6, 7.2), (11.6, 12.8), FLOOR2_Z, WALL2_H, 0.22,
        openings=[{"u0": 0.8, "u1": 4.6, "z0": 0.40, "z1": 2.75, "type": "window", "mullions": 3}],
        wall_mat=plaster, frame_mat=bronze, glass_mat=glass, collection="Second_Floor"
    )
    add_wall_with_openings(
        "Wall2_NorthGallery_E", (10.6, 12.8), (10.6, 14.5), FLOOR2_Z, WALL2_H, 0.22,
        openings=[{"u0": 0.2, "u1": 1.4, "z0": 0.0, "z1": 2.55, "type": "open"}],
        wall_mat=plaster, frame_mat=bronze, glass_mat=glass, collection="Second_Floor"
    )

    # Fireplace Chimney Flue (sits seamlessly in partition line X = -5.4)
    add_box_bounds("Fireplace_Chimney2F_Interior", -5.29, -4.70, 9.62, 10.62, FLOOR2_Z, TOP2_Z + 0.45, mat=travertine, collection="Second_Floor")
    add_box_bounds("Fireplace_ChimneyStack", -5.50, -4.72, 9.65, 10.60, TOP2_Z + 0.10, 9.75, mat=travertine, collection="Second_Floor")
    add_box_bounds("Fireplace_ChimneyFlashing", -5.64, -4.60, 9.54, 10.72, 8.35, 8.68, mat=bronze, collection="Second_Floor")
    add_box_bounds("Fireplace_ChimneyCrown", -5.60, -4.64, 9.57, 10.68, 9.72, 9.86, mat=plinth, collection="Second_Floor")
    add_cylinder("Fireplace_FlueLiner", (-5.12, 10.125, 9.92), 0.18, 0.20, mat=mats["black_matte"], collection="Second_Floor", segments=16)
    add_box_bounds("Fireplace_ChimneyCap", -5.56, -4.68, 9.61, 10.64, 10.06, 10.15, mat=bronze, collection="Second_Floor")
    for cx_p in (-5.48, -4.76):
        for cy_p in (9.68, 10.56):
            add_box(f"Fireplace_CapPost_{cx_p:.2f}_{cy_p:.2f}", (cx_p, cy_p, 9.96), (0.045, 0.045, 0.24), mat=bronze, collection="Second_Floor")

    # 2F Interior Partitions (X = 0.0 blocks 100% of public walkthrough into Master Suite)
    add_wall_with_openings("Part2_MasterEntry_E", (0.0, 7.2), (0.0, 14.5), FLOOR2_Z, WALL2_H, INT_WALL_T,
                           [{"u0": 1.20, "u1": 2.30, "z0": 0.0, "z1": 2.38, "type": "open"}], plaster_int, walnut, glass, "Second_Floor")
    add_wall_with_openings("Part2_Closet_E", (-5.4, 7.2), (-5.4, 14.5), FLOOR2_Z, WALL2_H, INT_WALL_T,
                           [{"u0": 0.4, "u1": 2.0, "z0": 0.0, "z1": 2.38, "type": "open"}, {"u0": 5.0, "u1": 6.0, "z0": 0.0, "z1": 2.38, "type": "open"}], plaster_int, walnut, glass, "Second_Floor")
    add_wall_with_openings("Part2_MasterBath_S", (-10.0, 11.2), (-5.4, 11.2), FLOOR2_Z, WALL2_H, INT_WALL_T,
                           [{"u0": 1.8, "u1": 2.8, "z0": 0.0, "z1": 2.38, "type": "open"}], plaster_int, walnut, glass, "Second_Floor")
    add_wall_with_openings("Part2_EastSuite_W", (6.8, 7.2), (6.8, 12.8), FLOOR2_Z, WALL2_H, INT_WALL_T, [], plaster_int, walnut, glass, "Second_Floor")
    add_wall_with_openings("Part2_EastSuite_N", (6.8, 12.8), (11.6, 12.8), FLOOR2_Z, WALL2_H, INT_WALL_T,
                           [{"u0": 2.20, "u1": 3.25, "z0": 0.0, "z1": 2.38, "type": "open"}], plaster_int, walnut, glass, "Second_Floor")
    add_wall_with_openings("Part2_EastBath5_S", (6.8, 10.4), (8.8, 10.4), FLOOR2_Z, WALL2_H, INT_WALL_T, [], plaster_int, walnut, glass, "Second_Floor")
    add_wall_with_openings("Part2_EastBath5_E", (8.8, 10.4), (8.8, 12.8), FLOOR2_Z, WALL2_H, INT_WALL_T,
                           [{"u0": 0.35, "u1": 1.30, "z0": 0.0, "z1": 2.34, "type": "open"}], plaster_int, walnut, glass, "Second_Floor")


def _build_second_floor_features(mats: dict):
    """Build 2F privacy divider, stairwell guardrails, covered semi-outdoor onsen, breeze-porch, skybridge & railings."""
    plaster = mats["plaster_white"]
    plinth = mats["plinth_granite"]
    teak = mats["wood_teak"]
    cedar = mats["wood_cedar"]
    walnut = mats["wood_walnut"]
    bronze = mats["bronze_frame"]
    glass_rail = mats["glass_railing"]

    # Exterior Balcony Full-Height Solid & Cedar Privacy Screen at X = 0.0 (zero bypass across south balcony)
    add_box_bounds("Balcony2_PrivacySolid", -0.08, 0.08, 5.08, 7.20, FLOOR2_Z + 0.04, FLOOR2_Z + 2.35, mat=plaster, collection="Second_Floor")
    add_box_bounds("Balcony2_PrivacyCap", -0.10, 0.10, 5.06, 7.22, FLOOR2_Z + 2.35, FLOOR2_Z + 2.43, mat=bronze, collection="Second_Floor")
    for psl in range(8):
        py_sl = 5.20 + psl * 0.25
        add_box_bounds(f"Balcony2_PrivacySlat_{psl}", -0.11, 0.11, py_sl - 0.025, py_sl + 0.025, FLOOR2_Z + 0.04, TOP2_Z, mat=cedar, collection="Second_Floor")

    # L-Stairwell Glass Guardrails (protecting X=2.6..3.8, Y=10.8..12.85 and X=3.8..5.4, Y=12.85)
    for gname, gx0, gx1, gy0, gy1 in (
        ("Stair2_GuardW", 2.58, 2.63, 10.80, 12.85),
        ("Stair2_GuardS", 2.58, 3.80, 10.78, 10.83),
        ("Stair2_GuardS2", 3.80, 5.40, 12.82, 12.87),
    ):
        add_box_bounds(f"{gname}_Glass", gx0, gx1, gy0, gy1, FLOOR2_Z, FLOOR2_Z + 1.05, mat=glass_rail, collection="Second_Floor")
        add_box_bounds(f"{gname}_Top", gx0 - 0.02, gx1 + 0.02, gy0 - 0.02, gy1 + 0.02, FLOOR2_Z + 1.03, FLOOR2_Z + 1.08, mat=bronze, collection="Second_Floor")

    # Covered Semi-Outdoor Onsen Room (X = -13.0..-10.0, Y = 10.6..14.5), direct from Master Bath 4!
    on_z = FLOOR2_Z + 0.04
    add_box_bounds("Onsen2F_RimS", -12.60, -10.45, 12.30, 12.53, on_z, on_z + 0.54, mat=plinth, collection="Second_Floor")
    add_box_bounds("Onsen2F_RimN", -12.60, -10.45, 13.92, 14.15, on_z, on_z + 0.54, mat=plinth, collection="Second_Floor")
    add_box_bounds("Onsen2F_RimW", -12.60, -12.37, 12.30, 14.15, on_z, on_z + 0.54, mat=plinth, collection="Second_Floor")
    add_box_bounds("Onsen2F_RimE", -10.68, -10.45, 12.30, 14.15, on_z, on_z + 0.54, mat=plinth, collection="Second_Floor")
    add_box_bounds("Onsen2F_Bed", -12.37, -10.68, 12.53, 13.92, on_z, on_z + 0.08, mat=mats["roof_ridge"], collection="Second_Floor")
    add_box_bounds("Onsen2F_Bench", -12.35, -10.70, 13.45, 13.90, on_z + 0.08, on_z + 0.28, mat=cedar, collection="Second_Floor")
    add_box_bounds("Onsen2F_StepIn", -12.10, -11.00, 12.00, 12.30, on_z, on_z + 0.20, mat=cedar, collection="Second_Floor")
    add_box_bounds("Onsen2F_Spout", -12.50, -12.18, 13.00, 13.44, on_z + 0.54, on_z + 0.82, mat=plinth, collection="Second_Floor")
    add_cylinder("Onsen2F_SpoutPipe", (-12.14, 13.22, on_z + 0.70), 0.025, 0.24, mat=mats["bamboo_green"], collection="Second_Floor", segments=8, rot_euler=(0.0, math.radians(82.0), 0.0))
    add_cylinder("Onsen2F_Foam", (-12.02, 13.22, on_z + 0.54), 0.022, 0.26, mat=mats["water_foam"], collection="Water", segments=8)
    add_box_bounds("Onsen2F_Cove", -12.35, -10.70, 12.53, 12.58, on_z + 0.40, on_z + 0.44, mat=mats["warm_cove"], collection="Second_Floor")
    add_box_bounds("Onsen2F_Water", -12.37, -10.68, 12.53, 13.92, on_z + 0.44, on_z + 0.46, mat=mats["water_artificial"], collection="Water")

    # Full-height cedar privacy louver walls around W & N of Onsen + slim bronze roof support posts
    add_box_bounds("Onsen2F_Post_SW", -12.95, -12.83, 10.62, 10.74, on_z, TOP2_Z, mat=bronze, collection="Second_Floor")
    add_box_bounds("Onsen2F_Post_NW", -12.95, -12.83, 14.32, 14.44, on_z, TOP2_Z, mat=bronze, collection="Second_Floor")
    add_box_bounds("Onsen2F_LouverHdrW", -12.94, -12.84, 10.74, 14.32, TOP2_Z - 0.14, TOP2_Z, mat=bronze, collection="Second_Floor")
    add_box_bounds("Onsen2F_LouverHdrN", -12.84, -10.05, 14.33, 14.43, TOP2_Z - 0.14, TOP2_Z, mat=bronze, collection="Second_Floor")
    for sy_s in range(11):
        py_sl = 10.90 + sy_s * 0.32
        add_box_bounds(f"Onsen2F_SlatW_{sy_s}", -12.92, -12.86, py_sl - 0.025, py_sl + 0.025, on_z, TOP2_Z - 0.14, mat=cedar, collection="Second_Floor")
    for sx_s in range(9):
        px_sl = -12.70 + sx_s * 0.32
        add_box_bounds(f"Onsen2F_SlatN_{sx_s}", px_sl - 0.025, px_sl + 0.025, 14.35, 14.41, on_z, TOP2_Z - 0.14, mat=cedar, collection="Second_Floor")

    # Covered Treehouse Breeze-Porch bronze support columns (X = 12.86, leaving 1.09m clear east side aisle)
    for py_p in (12.15, 14.25):
        add_box_bounds(f"Porch2_PostNE_{py_p:.1f}", 12.80, 12.92, py_p - 0.06, py_p + 0.06, on_z, TOP2_Z, mat=bronze, collection="Second_Floor")

    # Canopy Skybridge linking 2F North Breeze-Porch (Y=14.0, Z=4.09) -> Treehouse Study Landing (Y=17.42, Z=3.87)
    sb_x0, sb_x1, sb_y0, sb_y1, sb_z0, sb_z1 = 10.55, 11.85, 14.00, 17.42, FLOOR2_Z + 0.04, 3.87
    sb_len = math.hypot(sb_y1 - sb_y0, sb_z1 - sb_z0)
    sb_ang = math.atan2(sb_z1 - sb_z0, sb_y1 - sb_y0)
    for ti in range(14):
        frac = (ti + 0.5) / 14.0
        add_box(f"Skybridge_Plank_{ti}", (0.5 * (sb_x0 + sb_x1), sb_y0 + (sb_y1 - sb_y0) * frac, sb_z0 + (sb_z1 - sb_z0) * frac - 0.02), (1.26, 0.21, 0.045), mat=teak, collection="Second_Floor", bevel=0.006)
    bm_sb_bals = bmesh.new()
    for sx_e in (sb_x0 + 0.04, sb_x1 - 0.04):
        for rname, z_off, sz, rmat in (
            ("Stringer", -0.07, (0.06, sb_len, 0.09), bronze),
            ("ToeCurb", 0.04, (0.045, sb_len, 0.055), bronze),
            ("SafetyGlass", 0.56, (0.02, sb_len - 0.08, 1.02), glass_rail),
            ("Handrail", 1.12, (0.055, sb_len, 0.05), walnut),
        ):
            obj = add_box(f"Skybridge_{rname}_{sx_e:.2f}", (sx_e, 0.5 * (sb_y0 + sb_y1), 0.5 * (sb_z0 + sb_z1) + z_off), sz, mat=rmat, collection="Second_Floor")
            obj.rotation_euler = (sb_ang, 0.0, 0.0)
        fl = add_box(f"Skybridge_FootLight_{sx_e:.2f}", (sx_e + (-0.032 if sx_e > 11.2 else 0.032), 0.5 * (sb_y0 + sb_y1), 0.5 * (sb_z0 + sb_z1) + 0.04), (0.015, sb_len - 0.20, 0.024), mat=mats["warm_cove"], collection="Second_Floor")
        fl.rotation_euler = (sb_ang, 0.0, 0.0)
        for py_t, pz_t in ((sb_y0 + 0.04, sb_z0), (sb_y1 - 0.04, sb_z1)):
            add_box_bounds(f"Skybridge_Tower_{sx_e:.2f}_{py_t:.1f}", sx_e - 0.045, sx_e + 0.045, py_t - 0.045, py_t + 0.045, pz_t, pz_t + 1.38, mat=bronze, collection="Second_Floor")
            add_box(f"Skybridge_Glow_{sx_e:.2f}_{py_t:.1f}", (sx_e, py_t, pz_t + 1.44), (0.09, 0.09, 0.11), mat=mats["warm_lantern"], collection="Second_Floor")
        for h_idx in range(1, 32):
            hf = h_idx / 32
            append_bm_box(bm_sb_bals, (sx_e, sb_y0 + (sb_y1 - sb_y0) * hf, sb_z0 + (sb_z1 - sb_z0) * hf + 0.56), (0.022, 0.022, 1.06))
    create_mesh_obj("Skybridge_SafetyBalusters", bm_sb_bals, mat=bronze, collection="Second_Floor", smooth=False)

    bm_sb = bmesh.new()
    v00, v10 = bm_sb.verts.new((sb_x0 - 0.04, sb_y0 - 0.08, sb_z0)), bm_sb.verts.new((sb_x1 + 0.04, sb_y0 - 0.08, sb_z0))
    v11, v01 = bm_sb.verts.new((sb_x1 + 0.04, sb_y1 + 0.08, sb_z1)), bm_sb.verts.new((sb_x0 - 0.04, sb_y1 + 0.08, sb_z1))
    bm_sb.faces.new((v00, v10, v11, v01))
    sb_col = create_mesh_obj("Collider_Canopy_Skybridge", bm_sb, mat=teak, collection="Colliders_Walkable")
    sb_col["collider_only"] = True

    # Perimeter Glass Guardrails wrapping full West & East walkable sky terraces down to Y = -4.48
    rail_h = 1.10
    for idx, (p0, p1) in enumerate((
        ((-12.96, -4.48), (-12.96, 10.65)),
        ((-12.96, -4.48), (-7.44, -4.48)),
        ((-7.44, -4.48), (-7.44, 5.08)),
        ((-7.44, 5.08), (7.44, 5.08)),
        ((7.44, 5.08), (7.44, -4.48)),
        ((7.44, -4.48), (12.96, -4.48)),
        ((12.96, -4.48), (12.96, 14.0)),
        ((11.85, 14.0), (12.96, 14.0)),
    )):
        v0, v1 = Vector((p0[0], p0[1], 0.0)), Vector((p1[0], p1[1], 0.0))
        seg, mid = v1 - v0, 0.5 * (v0 + v1)
        ang = math.degrees(math.atan2(seg.y, seg.x))
        add_box(f"Rail2_Glass_{idx}", (mid.x, mid.y, FLOOR2_Z + 0.5 * rail_h), (seg.length, 0.025, rail_h - 0.04), mat=glass_rail, collection="Second_Floor", rot_z_deg=ang)
        add_box(f"Rail2_Top_{idx}", (mid.x, mid.y, FLOOR2_Z + rail_h), (seg.length + 0.04, 0.055, 0.048), mat=bronze, collection="Second_Floor", rot_z_deg=ang)


def _build_roof_aman(mats: dict):
    """Scheme 1 (Default): Staggered multi-tier Aman standing-seam metal pitched roofs."""
    plaster, cedar, bronze = mats["plaster_white"], mats["wood_cedar"], mats["bronze_frame"]
    roof_metal, cove = mats["roof_metal_dark"], mats["warm_cove"]
    col = "Roof_Aman"

    _add_aman_metal_roof("RoofAman_Center", -5.6, 6.8, 7.1, 14.6, TOP2_Z + 0.35, 1.48, "X", 1.15, roof_metal, bronze, plaster, cedar, cove, col)
    # Clerestory bronze & glass ribbon lifting the Central Aman Roof 0.35m for layered elegance
    add_box_bounds("RoofAman_Clerestory", -5.50, 6.70, 7.16, 14.54, TOP2_Z, TOP2_Z + 0.35, mat=bronze, collection=col)
    add_box_bounds("RoofAman_ClerestoryGlass", -5.40, 6.60, 7.14, 14.56, TOP2_Z + 0.04, TOP2_Z + 0.31, mat=mats["glass"], collection=col)

    _add_aman_metal_roof("RoofAman_West", -13.1, -5.5, 7.1, 14.6, TOP2_Z, 1.12, "X", 0.90, roof_metal, bronze, plaster, cedar, cove, col)
    _add_aman_metal_roof("RoofAman_East", 6.7, 12.8, 7.1, 14.6, TOP2_Z, 1.12, "X", 0.90, roof_metal, bronze, plaster, cedar, cove, col)

    # Flush solar shingles along central Aman south slope
    slope_ang_m = math.atan2(1.48, 4.90)
    for row_s, ry_s in enumerate((8.05, 9.35)):
        frac_s = (ry_s - 5.95) / 4.90
        rz_exact = TOP2_Z + 0.35 + 0.135 + 1.48 * frac_s
        for col_s in range(6):
            rx_s = -3.10 + col_s * 1.32
            sh = add_box(f"RoofAman_Solar_{row_s}_{col_s}", (rx_s, ry_s, rz_exact), (1.18, 1.05, 0.025), mat=mats["solar_tile"], collection=col)
            sh.rotation_euler = (slope_ang_m, 0.0, 0.0)

    # Upper lotus rain chains hanging cleanly from Roof_Aman eaves onto 2F balcony corners
    for rci, (rcx, rcy) in enumerate(((-6.48, 6.02), (7.65, 6.02))):
        bm_rc = bmesh.new()
        for ci in range(9):
            cz_cup = TOP2_Z - 0.04 - ci * 0.32
            res = bmesh.ops.create_cone(bm_rc, cap_ends=False, cap_tris=False, segments=8, radius1=0.022, radius2=0.068, depth=0.14)
            bmesh.ops.translate(bm_rc, vec=Vector((0, 0, cz_cup)), verts=res["verts"])
        rc_obj = create_mesh_obj(f"RoofAman_RainChain_{rci}", bm_rc, mat=mats["copper_chain"], collection=col, smooth=True)
        rc_obj.location = Vector((rcx, rcy, 0.0))


def _build_roof_modern(mats: dict):
    """Scheme 2: Ultra-clean minimalist cantilevered flat roofs with cedar sun-shading louvers."""
    cedar, bronze, gravel = mats["wood_cedar"], mats["bronze_frame"], mats["roof_ridge"]
    cove, glass = mats["warm_cove"], mats["glass"]
    col = "Roof_Modern"

    _add_flat_cantilever_roof("RoofMod_Center", -6.5, 7.7, 5.8, 15.5, TOP2_Z + 0.30, TOP2_Z + 0.62, bronze, cedar, gravel, cove, col, parapet_h=0.09)
    add_box_bounds("RoofMod_Clerestory", -5.50, 6.70, 7.16, 14.54, TOP2_Z, TOP2_Z + 0.30, mat=bronze, collection=col)
    add_box_bounds("RoofMod_ClerestoryGlass", -5.40, 6.60, 7.14, 14.56, TOP2_Z + 0.04, TOP2_Z + 0.27, mat=glass, collection=col)

    _add_flat_cantilever_roof("RoofMod_West", -13.7, -5.5, 6.2, 15.3, TOP2_Z, TOP2_Z + 0.28, bronze, cedar, gravel, cove, col, parapet_h=0.06)
    _add_flat_cantilever_roof("RoofMod_East", 6.7, 13.5, 6.2, 15.3, TOP2_Z, TOP2_Z + 0.28, bronze, cedar, gravel, cove, col, parapet_h=0.06)

    # Flat minimalist solar array recessed inside Central parapet
    for row_s, ry_s in enumerate((8.6, 10.6)):
        for col_s in range(6):
            rx_s = -3.10 + col_s * 1.32
            sh = add_box(f"RoofMod_Solar_{row_s}_{col_s}", (rx_s, ry_s, TOP2_Z + 0.69), (1.18, 1.45, 0.03), mat=mats["solar_tile"], collection=col)
            sh.rotation_euler = (math.radians(5.0), 0.0, 0.0)

    # Architectural horizontal cedar louver sunshades over West Onsen opening & East Stargazing terrace
    for si in range(7):
        add_box_bounds(f"RoofMod_WestShade_{si}", -13.5, -10.0, 9.2 + si * 0.22 - 0.03, 9.2 + si * 0.22 + 0.03, TOP2_Z + 0.02, TOP2_Z + 0.14, mat=cedar, collection=col)
        add_box_bounds(f"RoofMod_EastShade_{si}", 7.6, 12.6, 4.6 + si * 0.24 - 0.03, 4.6 + si * 0.24 + 0.03, TOP2_Z + 0.02, TOP2_Z + 0.14, mat=cedar, collection=col)


def _build_roof_hybrid(mats: dict):
    """Scheme 3: Hybrid terraced composition — pitched Aman center + flat green-edged wing roofs."""
    plaster, cedar, bronze = mats["plaster_white"], mats["wood_cedar"], mats["bronze_frame"]
    roof_metal, gravel, cove = mats["roof_metal_dark"], mats["roof_ridge"], mats["warm_cove"]
    col = "Roof_Hybrid"

    _add_aman_metal_roof("RoofHyb_Center", -5.6, 6.8, 7.1, 14.6, TOP2_Z + 0.18, 1.42, "X", 1.10, roof_metal, bronze, plaster, cedar, cove, col)
    add_box_bounds("RoofHyb_Clerestory", -5.50, 6.70, 7.16, 14.54, TOP2_Z, TOP2_Z + 0.18, mat=bronze, collection=col)
    slope_ang_m = math.atan2(1.42, 4.85)
    for row_s, ry_s in enumerate((8.05, 9.35)):
        frac_s = (ry_s - 6.00) / 4.85
        rz_exact = TOP2_Z + 0.18 + 0.135 + 1.42 * frac_s
        for col_s in range(6):
            rx_s = -3.10 + col_s * 1.32
            sh = add_box(f"RoofHyb_Solar_{row_s}_{col_s}", (rx_s, ry_s, rz_exact), (1.18, 1.05, 0.025), mat=mats["solar_tile"], collection=col)
            sh.rotation_euler = (slope_ang_m, 0.0, 0.0)

    _add_flat_cantilever_roof("RoofHyb_WestFlat", -13.6, -5.5, 6.4, 15.2, TOP2_Z - 0.04, TOP2_Z + 0.20, bronze, cedar, gravel, cove, col, parapet_h=0.07)
    _add_flat_cantilever_roof("RoofHyb_EastFlat", 6.7, 13.4, 6.4, 15.2, TOP2_Z - 0.04, TOP2_Z + 0.20, bronze, cedar, gravel, cove, col, parapet_h=0.07)
    add_box_bounds("RoofHyb_WestSedum", -13.1, -6.4, 6.9, 14.7, TOP2_Z + 0.20, TOP2_Z + 0.25, mat=mats["moss_velvet"], collection=col)
    add_box_bounds("RoofHyb_EastSedum", 7.6, 12.9, 6.9, 14.7, TOP2_Z + 0.20, TOP2_Z + 0.25, mat=mats["moss_velvet"], collection=col)


def _build_roof_jiangnan(mats: dict):
    """Scheme 4: Traditional Suzhou curved slate-tile pitched roofs with stepped Matou gables."""
    plaster, cedar, bronze = mats["plaster_white"], mats["wood_cedar"], mats["bronze_frame"]
    tile, ridge, cove = mats["roof_slate"], mats["roof_ridge"], mats["warm_cove"]
    col = "Roof_Jiangnan"

    _add_jiangnan_tile_roof("RoofJN_Center", -5.6, 6.8, 7.1, 14.6, TOP2_Z + 0.30, 1.62, 1.05, tile, ridge, cedar, plaster, cove, col)
    add_box_bounds("RoofJN_Clerestory", -5.50, 6.70, 7.16, 14.54, TOP2_Z, TOP2_Z + 0.30, mat=bronze, collection=col)
    add_box_bounds("RoofJN_ClerestoryGlass", -5.40, 6.60, 7.14, 14.56, TOP2_Z + 0.04, TOP2_Z + 0.26, mat=mats["glass"], collection=col)
    _add_matou_gable("RoofJN_Matou_CW", -5.66, 7.1, 14.6, TOP2_Z + 0.30, 1.62, plaster, ridge, col)
    _add_matou_gable("RoofJN_Matou_CE", 6.84, 7.1, 14.6, TOP2_Z + 0.30, 1.62, plaster, ridge, col)

    _add_jiangnan_tile_roof("RoofJN_West", -13.1, -5.5, 7.1, 14.6, TOP2_Z, 1.20, 0.90, tile, ridge, cedar, plaster, cove, col)
    _add_jiangnan_tile_roof("RoofJN_East", 6.7, 12.8, 7.1, 14.6, TOP2_Z, 1.20, 0.90, tile, ridge, cedar, plaster, cove, col)
    _add_matou_gable("RoofJN_Matou_W", -13.12, 7.1, 14.6, TOP2_Z, 1.20, plaster, ridge, col)
    _add_matou_gable("RoofJN_Matou_E", 12.82, 7.1, 14.6, TOP2_Z, 1.20, plaster, ridge, col)

    for rci, (rcx, rcy) in enumerate(((-6.48, 6.02), (7.65, 6.02))):
        bm_rc = bmesh.new()
        for ci in range(9):
            cz_cup = TOP2_Z - 0.04 - ci * 0.32
            res = bmesh.ops.create_cone(bm_rc, cap_ends=False, cap_tris=False, segments=8, radius1=0.022, radius2=0.068, depth=0.14)
            bmesh.ops.translate(bm_rc, vec=Vector((0, 0, cz_cup)), verts=res["verts"])
        rc_obj = create_mesh_obj(f"RoofJN_RainChain_{rci}", bm_rc, mat=mats["bronze_frame"], collection=col, smooth=True)
        rc_obj.location = Vector((rcx, rcy, 0.0))


def _build_drainage(mats: dict):
    """Build permanent wing roof scuppers and ground-level copper rain chains & granite basins."""
    plinth = mats["plinth_granite"]
    bronze = mats["bronze_frame"]
    add_box_bounds("Scupper_TerraceW", -13.26, -13.10, -4.74, -4.62, SLAB2_Z + 0.02, SLAB2_Z + 0.14, mat=bronze, collection="Second_Floor")
    add_box_bounds("Scupper_TerraceE", 13.10, 13.26, -4.74, -4.62, SLAB2_Z + 0.02, SLAB2_Z + 0.14, mat=bronze, collection="Second_Floor")
    for rci, (rcx, rcy) in enumerate(((-13.22, -4.68), (13.22, -4.68))):
        bm_rc = bmesh.new()
        rz_top, rz_bot = SLAB2_Z + 0.04, 0.16
        n_cups = 11
        for ci in range(n_cups):
            cz_cup = rz_top - 0.16 - ci * ((rz_top - rz_bot - 0.20) / (n_cups - 1))
            res = bmesh.ops.create_cone(bm_rc, cap_ends=False, cap_tris=False, segments=8, radius1=0.022, radius2=0.068, depth=0.14)
            bmesh.ops.translate(bm_rc, vec=Vector((0, 0, cz_cup)), verts=res["verts"])
        rc_obj = create_mesh_obj(f"RainChain_Wing_{rci}", bm_rc, mat=mats["copper_chain"], collection="Ground_Floor", smooth=True)
        rc_obj.location = Vector((rcx, rcy, 0.0))
        add_cylinder(f"RainBasin_{rci}", (rcx, rcy, rz_bot - 0.06), 0.28, 0.14, mat=plinth, collection="Ground_Floor", segments=14)


def build_architecture(mats: dict):
    _build_ground_slabs_and_veranda(mats)
    _build_ground_walls(mats)
    _build_interactive_doors(mats)
    top_z = _build_l_staircase(mats)
    _build_second_floor_structure(mats, top_z)
    _build_second_floor_features(mats)
    _build_roof_aman(mats)
    _build_roof_modern(mats)
    _build_roof_hybrid(mats)
    _build_roof_jiangnan(mats)
    _build_drainage(mats)
