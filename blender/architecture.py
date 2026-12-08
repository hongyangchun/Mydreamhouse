"""
Architecture v10: 4-Bed / 4.5-Bath Neo-Chinese + Modern Glass L-Shaped Courtyard Villa.
1F & 2F structural slabs, SSOT walls & interactive doors, sculptural L-staircase,
semi-outdoor onsen, canopy skybridge, and switchable roof collections.
"""
import math
import bmesh
from mathutils import Vector, Matrix

from config import PLINTH_H, FLOOR1_Z, SLAB2_Z, FLOOR2_Z, TOP2_Z
from floor_plan import (
    DOOR_LEAVES, blender_openings, door_hinge_z, doors, level_collection,
    level_floor_z, level_wall_height, wall_materials, wall_thickness, walls,
)
from mesh_utils import (
    create_mesh_obj, append_bm_box, add_box_bounds, add_box, add_cylinder,
    add_wall_with_openings, add_interactive_door, add_walkable_collider_box,
)


def _add_gable_triangle(name: str, p0: tuple, p1: tuple, p_peak: tuple, offset_vec: tuple, mat, collection: str):
    """Build a solid extruded gable triangle prism from 3 base vertices and an extrusion offset."""
    bm = bmesh.new()
    ox, oy, oz = offset_vec
    verts = [bm.verts.new((p[0] + s * ox, p[1] + s * oy, p[2] + s * oz)) for s in (-1, 1) for p in (p0, p1, p_peak)]
    v0, v1, v2, v3, v4, v5 = verts
    for fv in ((v0, v1, v2), (v5, v4, v3), (v0, v3, v4, v1), (v1, v4, v5, v2), (v2, v5, v3, v0)):
        bm.faces.new(fv)
    create_mesh_obj(name, bm, mat=mat, collection=collection, uv_scale=0.45)


def _add_aman_metal_roof(
    name: str, x0: float, x1: float, y0: float, y1: float,
    z_eave: float, ridge_height: float, overhang: float,
    roof_mat, fascia_mat, gable_mat, soffit_mat, cove_mat=None, collection: str = "Roof_Aman",
):
    """Build an Aman-style thin knife-edge standing-seam metal roof (ridge along X) with cedar soffit."""
    ox0, ox1, oy0, oy1 = x0 - overhang, x1 + overhang, y0 - overhang, y1 + overhang
    z_ridge, roof_thick, ym = z_eave + ridge_height, 0.11, 0.5 * (oy0 + oy1)

    bm = bmesh.new()
    b_sw, b_se, b_nw, b_ne, b_mw, b_me = (
        bm.verts.new(p) for p in ((ox0, oy0, z_eave), (ox1, oy0, z_eave), (ox0, oy1, z_eave), (ox1, oy1, z_eave), (ox0, ym, z_ridge), (ox1, ym, z_ridge))
    )
    t_sw, t_se, t_nw, t_ne, t_mw, t_me = (
        bm.verts.new(p) for p in (
            (ox0, oy0, z_eave + roof_thick), (ox1, oy0, z_eave + roof_thick),
            (ox0, oy1, z_eave + roof_thick), (ox1, oy1, z_eave + roof_thick),
            (ox0, ym, z_ridge + roof_thick), (ox1, ym, z_ridge + roof_thick),
        )
    )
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
    slope_len, slope_ang = math.hypot(0.5 * (oy1 - oy0), ridge_height), math.atan2(ridge_height, 0.5 * (oy1 - oy0))
    bm_seams = bmesh.new()
    for i in range(num_ribs + 1):
        rx = ox0 + 0.14 + (span_x - 0.28) * (i / num_ribs)
        for side in (-1, 1):
            cy = 0.5 * (ym + (oy0 if side == 1 else oy1))
            append_bm_box(bm_seams, (rx, cy, 0.5 * (z_eave + z_ridge) + roof_thick + 0.012), (0.024, slope_len, 0.032), rot_matrix=Matrix.Rotation(side * slope_ang, 3, "X"))
    create_mesh_obj(f"{name}_StandingSeams", bm_seams, mat=fascia_mat, collection=collection, smooth=False)

    if cove_mat is not None:
        for cy_cove in (oy0 + 0.35, oy1 - 0.35):
            add_box_bounds(f"{name}_EaveCove_{cy_cove:.1f}", ox0 + 0.45, ox1 - 0.45, cy_cove - 0.025, cy_cove + 0.025, z_eave + 0.06, z_eave + 0.09, mat=cove_mat, collection=collection)


def _add_flat_cantilever_roof(
    name: str, x0: float, x1: float, y0: float, y1: float, z0: float, z1: float,
    bronze_mat, soffit_mat, top_mat, cove_mat, collection: str, parapet_h: float = 0.08,
):
    """Build a minimalist cantilevered modern flat architectural roof slab with cedar soffit & warm cove."""
    add_box_bounds(f"{name}_Soffit", x0 + 0.12, x1 - 0.12, y0 + 0.12, y1 - 0.12, z0, z0 + 0.05, mat=soffit_mat, collection=collection)
    add_box_bounds(f"{name}_Core", x0 + 0.10, x1 - 0.10, y0 + 0.10, y1 - 0.10, z0 + 0.05, z1 - 0.02, mat=top_mat, collection=collection)
    add_box_bounds(f"{name}_Deck", x0 + 0.14, x1 - 0.14, y0 + 0.14, y1 - 0.14, z1 - 0.02, z1 + 0.01, mat=top_mat, collection=collection)
    ft = 0.12
    for fname, fx0, fx1, fy0, fy1 in (
        ("FasciaS", x0, x1, y0, y0 + ft), ("FasciaN", x0, x1, y1 - ft, y1),
        ("FasciaW", x0, x0 + ft, y0 + ft, y1 - ft), ("FasciaE", x1 - ft, x1, y0 + ft, y1 - ft),
    ):
        add_box_bounds(f"{name}_{fname}", fx0, fx1, fy0, fy1, z0 - 0.02, z1 + parapet_h, mat=bronze_mat, collection=collection)
    for cname, cy0, cy1 in (("CoveS", y0 + 0.24, y0 + 0.29), ("CoveN", y1 - 0.29, y1 - 0.24)):
        add_box_bounds(f"{name}_{cname}", x0 + 0.35, x1 - 0.35, cy0, cy1, z0 - 0.015, z0 + 0.01, mat=cove_mat, collection=collection)


def _add_matou_gable(name: str, gx: float, y0: float, y1: float, z_eave: float, ridge_h: float, plaster_mat, ridge_mat, collection: str):
    """Build a stepped 3-tier Suzhou white-plaster horse-head gable wall (马头墙) capped with slate coping."""
    ym, half_y = 0.5 * (y0 + y1), 0.5 * (y1 - y0)
    tiers = (
        (y0 - 0.12, y1 + 0.12, z_eave - 0.05, z_eave + 0.32 * ridge_h + 0.38),
        (y0 + 0.22 * half_y, y1 - 0.22 * half_y, z_eave + 0.28 * ridge_h, z_eave + 0.68 * ridge_h + 0.44),
        (ym - 0.34 * half_y, ym + 0.34 * half_y, z_eave + 0.62 * ridge_h, z_eave + ridge_h + 0.48),
    )
    for ti, (ty0, ty1, tz0, tz1) in enumerate(tiers):
        add_box_bounds(f"{name}_Wall_{ti}", gx - 0.13, gx + 0.13, ty0, ty1, tz0, tz1, mat=plaster_mat, collection=collection)
        add_box_bounds(f"{name}_Cap_{ti}", gx - 0.19, gx + 0.19, ty0 - 0.06, ty1 + 0.06, tz1, tz1 + 0.08, mat=ridge_mat, collection=collection)


def _add_jiangnan_tile_roof(
    name: str, x0: float, x1: float, y0: float, y1: float, z_eave: float, ridge_h: float, overhang: float,
    tile_mat, ridge_mat, soffit_mat, plaster_mat, cove_mat, collection: str = "Roof_Jiangnan",
):
    """Build a concave Suzhou slate-tile roof with corner-upturned eaves, ridge finials & tile seams."""
    ox0, ox1, oy0, oy1 = x0 - overhang, x1 + overhang, y0 - overhang, y1 + overhang
    ym, half_y, nx_segs, ny_rings, thick = 0.5 * (oy0 + oy1), 0.5 * (oy1 - oy0), 10, 5, 0.09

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
                z_base = z_eave + ridge_h * (fy ** 1.48) + 0.24 * corner_boost * ((1.0 - fy) ** 2.0)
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
    z_ridge = z_eave + ridge_h + thick
    add_box_bounds(f"{name}_Ridge", ox0 - 0.06, ox1 + 0.06, ym - 0.11, ym + 0.11, z_ridge - 0.02, z_ridge + 0.12, mat=ridge_mat, collection=collection)
    for hx in (ox0 - 0.12, ox1 + 0.12):
        add_box_bounds(f"{name}_Horn_{hx:.1f}", hx - 0.08, hx + 0.08, ym - 0.09, ym + 0.09, z_ridge + 0.06, z_ridge + 0.24, mat=ridge_mat, collection=collection)

    bm_ribs = bmesh.new()
    num_ribs = max(10, int((ox1 - ox0) / 0.44))
    slope_len, slope_ang = math.hypot(half_y, ridge_h), math.atan2(ridge_h, half_y)
    for i in range(num_ribs + 1):
        rx = ox0 + 0.14 + (ox1 - ox0 - 0.28) * (i / num_ribs)
        for sgn in (-1, 1):
            cy = 0.5 * (ym + (oy0 if sgn == 1 else oy1))
            append_bm_box(bm_ribs, (rx, cy, z_eave + 0.46 * ridge_h + thick + 0.015), (0.032, slope_len * 0.96, 0.035), rot_matrix=Matrix.Rotation(sgn * slope_ang, 3, "X"))
    create_mesh_obj(f"{name}_TileSeams", bm_ribs, mat=ridge_mat, collection=collection, smooth=False)

    if cove_mat is not None:
        for cy_c in (oy0 + 0.36, oy1 - 0.36):
            add_box_bounds(f"{name}_EaveCove_{cy_c:.1f}", ox0 + 0.45, ox1 - 0.45, cy_c - 0.025, cy_c + 0.025, z_eave + 0.06, z_eave + 0.09, mat=cove_mat, collection=collection)


def _add_clerestory(prefix: str, h: float, mats: dict, col: str, glass_top: float = None):
    add_box_bounds(f"{prefix}_Clerestory", -5.50, 6.70, 7.16, 14.54, TOP2_Z, TOP2_Z + h, mat=mats["bronze_frame"], collection=col)
    if glass_top is not None:
        add_box_bounds(f"{prefix}_ClerestoryGlass", -5.40, 6.60, 7.14, 14.56, TOP2_Z + 0.04, TOP2_Z + glass_top, mat=mats["glass"], collection=col)


def _add_rain_chains(prefix: str, positions: tuple, z_start: float, n_cups: int, step_z: float, mat, col: str):
    for rci, (rcx, rcy) in enumerate(positions):
        bm_rc = bmesh.new()
        for ci in range(n_cups):
            res = bmesh.ops.create_cone(bm_rc, cap_ends=False, cap_tris=False, segments=8, radius1=0.022, radius2=0.068, depth=0.14)
            bmesh.ops.translate(bm_rc, vec=Vector((0, 0, z_start - ci * step_z)), verts=res["verts"])
        rc_obj = create_mesh_obj(f"{prefix}_{rci}", bm_rc, mat=mat, collection=col, smooth=True)
        rc_obj.location = Vector((rcx, rcy, 0.0))


def _add_sloped_solar_array(prefix: str, lift: float, ridge_h: float, run_y: float, y_base: float, mats: dict, col: str):
    slope_ang = math.atan2(ridge_h, run_y)
    for row_s, ry_s in enumerate((8.05, 9.35)):
        rz = TOP2_Z + lift + 0.135 + ridge_h * ((ry_s - y_base) / run_y)
        for col_s in range(6):
            sh = add_box(f"{prefix}_Solar_{row_s}_{col_s}", (-3.10 + col_s * 1.32, ry_s, rz), (1.18, 1.05, 0.025), mat=mats["solar_tile"], collection=col)
            sh.rotation_euler = (slope_ang, 0.0, 0.0)


def _build_ground_slabs_and_veranda(mats: dict):
    """Build 1F plinths, slabs, entry porch, threshold ramps, veranda posts and beauty benches."""
    plinth, walnut, bronze = mats["plinth_granite"], mats["wood_walnut"], mats["bronze_frame"]
    slab_specs = (
        ("Plinth_North", -13.15, 13.15, 6.90, 14.65, 0.0, PLINTH_H - 0.04, "plinth_granite"),
        ("Floor_North_Oak", -7.4, 13.0, 7.0, 14.5, PLINTH_H - 0.04, FLOOR1_Z, "wood_oak_floor"),
        ("Floor_Foyer_Stone", -13.0, -7.4, 10.4, 14.5, PLINTH_H - 0.04, FLOOR1_Z, "travertine"),
        ("Floor_WestHall_Stone", -9.8, -7.4, 7.4, 10.4, PLINTH_H - 0.04, FLOOR1_Z, "travertine"),
        ("Entry_Porch_Step1", -14.1, -13.0, 11.5, 13.9, 0.0, 0.18, "plinth_granite"),
        ("Entry_Porch_Step2", -13.65, -13.0, 11.7, 13.7, 0.18, FLOOR1_Z - 0.01, "travertine"),
        ("Entry_Canopy", -14.3, -13.0, 11.3, 14.1, FLOOR1_Z + 2.75, FLOOR1_Z + 2.95, "bronze_frame"),
        ("Plinth_West", -13.15, -7.30, -4.65, 7.0, 0.0, PLINTH_H - 0.04, "plinth_granite"),
        ("Floor_West_Laundry", -13.0, -9.8, 7.4, 10.4, PLINTH_H - 0.04, FLOOR1_Z, "tile_bath"),
        ("Floor_West_Kitchen", -13.0, -7.4, 2.2, 7.4, PLINTH_H - 0.04, FLOOR1_Z, "tile_bath"),
        ("Floor_West_Dining", -13.0, -7.4, -4.5, 2.2, PLINTH_H - 0.04, FLOOR1_Z, "wood_oak_floor"),
        ("Plinth_East", 7.30, 13.15, -4.65, 7.0, 0.0, PLINTH_H - 0.04, "plinth_granite"),
        ("Floor_East_Oak", 7.4, 13.0, -4.5, 7.0, PLINTH_H - 0.04, FLOOR1_Z, "wood_oak_floor"),
        ("Floor_PublicBath1", -7.35, -5.42, 9.62, 12.88, FLOOR1_Z - 0.02, FLOOR1_Z + 0.005, "tile_bath"),
        ("Floor_ElderBath2", 8.82, 12.95, 7.02, 8.90, FLOOR1_Z - 0.02, FLOOR1_Z + 0.005, "tile_bath"),
        ("Plinth_Veranda", -7.4, 7.4, 4.9, 7.0, 0.0, PLINTH_H - 0.05, "plinth_granite"),
        ("Floor_Veranda_Teak", -7.4, 7.4, 5.0, 7.0, PLINTH_H - 0.05, FLOOR1_Z - 0.02, "wood_teak"),
        ("Veranda_Step_1", -3.4, 3.4, 4.55, 5.0, 0.0, 0.18, "plinth_granite"),
        ("WestDining_Step", -7.35, -6.85, -3.45, -1.55, 0.0, 0.18, "plinth_granite"),
        ("EastGym_Step", 6.85, 7.35, -3.45, -1.55, 0.0, 0.18, "plinth_granite"),
        ("WestSouth_Step", -8.85, -7.55, -5.05, -4.50, 0.0, 0.18, "plinth_granite"),
        ("NE_Garden_Step", 9.6, 11.4, 14.6, 15.10, 0.0, 0.18, "plinth_granite"),
    )
    for name, x0, x1, y0, y1, z0, z1, mk in slab_specs:
        add_box_bounds(name, x0, x1, y0, y1, z0, z1, mat=mats[mk], collection="Ground_Floor")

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
        for tag, lx in (("L", bx0 + 0.12), ("R", bx1 - 0.12)):
            add_box(f"Veranda_BenchLeg{tag}_{bside}", (lx, 5.35, FLOOR1_Z + 0.19), (0.08, 0.36, 0.38), mat=walnut, collection="Ground_Floor")


def _build_walls_for(mats: dict, level: str, kind: str = None):
    """Build all walls on `level` (optionally filtered by `kind`) from `floor_plan` SSOT."""
    z_base, height, col = level_floor_z(level), level_wall_height(level), level_collection(level)
    for w in walls(level, kind=kind):
        wall_mat, frame_mat, glass_mat = wall_materials(w["kind"], mats)
        add_wall_with_openings(
            w["id"], tuple(w["from"]), tuple(w["to"]), z_base, height, wall_thickness(w),
            openings=blender_openings(w), wall_mat=wall_mat, frame_mat=frame_mat, glass_mat=glass_mat, collection=col,
        )


def _build_interactive_doors(mats: dict):
    """Build all 19 interactive hinged and sliding doors from `floor_plan` SSOT."""
    for spec in doors():
        leaf_cfg = DOOR_LEAVES[spec["leaf"]]
        hx, hy = spec["hinge"]
        obj = add_interactive_door(
            spec["id"], (hx, hy, door_hinge_z(spec)), spec["width"], spec["height"], spec["thickness"],
            spec["rotZ"], mats[leaf_cfg["leaf"]], mats[leaf_cfg["handle"]], spec["kind"],
            spec.get("openDeg", 0.0), slide_vec=tuple(spec.get("slideVec", (0.0, 0.0, 0.0))),
            is_glass=leaf_cfg["glass"], frame_mat=mats[leaf_cfg["frame"]] if leaf_cfg.get("frame") else None,
        )
        obj["door_label"] = spec["label"]


def _build_l_staircase(mats: dict) -> float:
    """Build 1F->2F sculptural L-shaped staircase in NE core and continuous ramp colliders."""
    walnut, bronze = mats["wood_walnut"], mats["bronze_frame"]
    top_z, mid_z = FLOOR2_Z + 0.03, FLOOR1_Z + 2.48

    n1, n2 = 12, 6
    for s in range(n1):
        add_box(f"Stair_Tread_{s+1}", (3.20, 9.60 + 3.30 * ((s + 0.5) / n1), FLOOR1_Z + (mid_z - FLOOR1_Z) * ((s + 1) / n1) - 0.03), (1.16, 0.27, 0.06), mat=walnut, collection="Ground_Floor", bevel=0.008)
    rail1 = add_box("Stair_Handrail_1", (2.63, 11.25, 0.5 * (FLOOR1_Z + mid_z) + 0.90), (0.045, math.hypot(3.30, mid_z - FLOOR1_Z), 0.045), mat=bronze, collection="Ground_Floor")
    rail1.rotation_euler = (math.atan2(mid_z - FLOOR1_Z, 3.30), 0.0, 0.0)

    add_box_bounds("Stair_MidLanding", 2.60, 3.80, 12.90, 14.40, mid_z - 0.11, mid_z, mat=walnut, collection="Ground_Floor", bevel=0.01)

    for s in range(n2):
        add_box(f"Stair_Tread_{n1 + s + 1}", (3.80 + 1.60 * ((s + 0.5) / n2), 13.65, mid_z + (top_z - mid_z) * ((s + 1) / n2) - 0.03), (0.27, 1.46, 0.06), mat=walnut, collection="Ground_Floor", bevel=0.008)
    rail2 = add_box("Stair_Handrail_2", (4.60, 12.93, 0.5 * (mid_z + top_z) + 0.90), (math.hypot(1.60, top_z - mid_z), 0.045, 0.045), mat=bronze, collection="Ground_Floor")
    rail2.rotation_euler = (0.0, -math.atan2(top_z - mid_z, 1.60), 0.0)

    for cname, rows_pts, flip in (
        ("Collider_Stair2F_Flight1", [((2.58, py, pz), (3.82, py, pz)) for py, pz in ((9.42, FLOOR1_Z), (12.90, mid_z), (14.42, mid_z))], False),
        ("Collider_Stair2F_Flight2", [((px, 12.88, pz), (px, 14.42, pz)) for px, pz in ((3.74, mid_z), (5.42, top_z), (5.90, top_z))], True),
    ):
        bm = bmesh.new()
        rows = [(bm.verts.new(a), bm.verts.new(b)) for a, b in rows_pts]
        for (a0, b0), (a1, b1) in zip(rows, rows[1:]):
            bm.faces.new((a0, a1, b1, b0) if flip else (a0, b0, b1, a1))
        col_obj = create_mesh_obj(cname, bm, mat=walnut, collection="Colliders_Walkable")
        col_obj["collider_only"] = True
    return top_z


def _build_second_floor_structure(mats: dict, top_z: float):
    """Build v10 L-shaped 2F structural slabs, sky-terrace decking, exterior walls, chimney and privacy walls."""
    col = "Second_Floor"
    for name, x0, x1, y0, y1, z0, z1, mk in (
        ("Slab2_Main_W", -13.10, 2.60, 6.90, 14.60, SLAB2_Z, FLOOR2_Z, "plaster_white"),
        ("Slab2_Main_MidS", 2.60, 5.40, 6.90, 10.80, SLAB2_Z, FLOOR2_Z, "plaster_white"),
        ("Slab2_Main_MidC", 3.80, 5.40, 10.80, 12.85, SLAB2_Z, FLOOR2_Z, "plaster_white"),
        ("Slab2_Main_E", 5.40, 13.10, 6.90, 14.60, SLAB2_Z, FLOOR2_Z, "plaster_white"),
        ("Slab2_Veranda_Cover", -13.10, 13.10, 5.00, 6.95, SLAB2_Z, FLOOR2_Z - 0.01, "plaster_white"),
        ("Slab2_WestWing", -13.10, -7.30, -4.60, 5.05, SLAB2_Z, FLOOR2_Z - 0.01, "plaster_white"),
        ("Slab2_EastWing", 7.30, 13.10, -4.60, 5.05, SLAB2_Z, FLOOR2_Z - 0.01, "plaster_white"),
        ("WingEave_Cove_W", -7.39, -7.33, -4.20, 4.80, SLAB2_Z - 0.05, SLAB2_Z, "warm_cove"),
        ("WingEave_Cove_E", 7.33, 7.39, -4.20, 4.80, SLAB2_Z - 0.05, SLAB2_Z, "warm_cove"),
    ):
        add_box_bounds(name, x0, x1, y0, y1, z0, z1, mat=mats[mk], collection=col)

    for name, x0, x1, y0, y1 in (
        ("Terrace2_Fascia_W", -13.14, -12.96, -4.64, 14.64),
        ("Terrace2_Fascia_E", 12.96, 13.14, -4.64, 14.64),
        ("Terrace2_Fascia_WestWing_S", -13.14, -7.26, -4.64, -4.48),
        ("Terrace2_Fascia_EastWing_S", 7.26, 13.14, -4.64, -4.48),
        ("Terrace2_Fascia_WestWing_In", -7.42, -7.26, -4.48, 5.04),
        ("Terrace2_Fascia_EastWing_In", 7.26, 7.42, -4.48, 5.04),
        ("Terrace2_Fascia_Center_S", -7.30, 7.30, 4.94, 5.04),
    ):
        add_box_bounds(name, x0, x1, y0, y1, SLAB2_Z - 0.02, FLOOR2_Z + 0.05, mat=mats["bronze_frame"], collection=col)

    for name, x0, x1, y0, y1, mk in (
        ("Terrace2_Teak_W", -12.96, -10.0, 5.05, 10.60, "wood_teak"),
        ("Floor2_OnsenStone", -12.96, -10.0, 10.60, 14.40, "travertine"),
        ("Terrace2_Teak_MasterS", -10.0, 0.0, 5.05, 7.25, "wood_teak"),
        ("Terrace2_Teak_CenterS", 0.0, 7.42, 5.05, 7.25, "wood_teak"),
        ("Terrace2_Teak_WestDeck", -12.96, -7.42, -4.48, 5.06, "wood_teak"),
        ("Terrace2_Teak_EastDeck", 7.42, 12.96, -4.48, 7.25, "wood_teak"),
        ("Terrace2_Teak_EastSide", 11.60, 12.96, 7.25, 12.00, "wood_teak"),
        ("Terrace2_Teak_PorchNE", 10.60, 12.96, 12.00, 14.40, "wood_teak"),
    ):
        add_box_bounds(name, x0, x1, y0, y1, FLOOR2_Z - 0.01, FLOOR2_Z + 0.04, mat=mats[mk], collection=col)

    for name, x0, x1, y0, y1, dz, mk in (
        ("Floor2_MasterBed", -5.40, 0.00, 7.20, 14.40, 0.0, "wood_oak_floor"),
        ("Floor2_MasterCloset", -10.00, -5.40, 7.20, 11.20, 0.0, "wood_oak_floor"),
        ("Floor2_FamilyRoom_W", 0.00, 2.60, 7.20, 14.40, 0.0, "wood_oak_floor"),
        ("Floor2_FamilyRoom_S", 2.60, 6.80, 7.20, 10.80, 0.0, "wood_oak_floor"),
        ("Floor2_FamilyRoom_C", 3.80, 6.80, 10.80, 12.85, 0.0, "wood_oak_floor"),
        ("Floor2_NorthGallery_E", 5.40, 10.60, 12.85, 14.40, 0.0, "wood_oak_floor"),
        ("Floor2_EastSuite", 6.80, 11.60, 7.20, 12.80, 0.0, "wood_oak_floor"),
        ("Floor2_MasterBath4", -10.00, -5.40, 11.20, 14.40, 0.005, "tile_bath"),
        ("Floor2_EastBath5", 6.80, 8.80, 10.40, 12.80, 0.005, "tile_bath"),
    ):
        add_box_bounds(name, x0, x1, y0, y1, FLOOR2_Z - 0.01, top_z + dz, mat=mats[mk], collection=col)

    _build_walls_for(mats, "2F", kind="ext")

    for name, x0, x1, y0, y1, z0, z1, mk in (
        ("Fireplace_Chimney2F_Interior", -5.29, -4.70, 9.62, 10.62, FLOOR2_Z, TOP2_Z + 0.45, "travertine"),
        ("Fireplace_ChimneyStack", -5.50, -4.72, 9.65, 10.60, TOP2_Z + 0.10, 9.75, "travertine"),
        ("Fireplace_ChimneyFlashing", -5.64, -4.60, 9.54, 10.72, 8.35, 8.68, "bronze_frame"),
        ("Fireplace_ChimneyCrown", -5.60, -4.64, 9.57, 10.68, 9.72, 9.86, "plinth_granite"),
        ("Fireplace_ChimneyCap", -5.56, -4.68, 9.61, 10.64, 10.06, 10.15, "bronze_frame"),
    ):
        add_box_bounds(name, x0, x1, y0, y1, z0, z1, mat=mats[mk], collection=col)
    add_cylinder("Fireplace_FlueLiner", (-5.12, 10.125, 9.92), 0.18, 0.20, mat=mats["black_matte"], collection=col, segments=16)
    for cx_p in (-5.48, -4.76):
        for cy_p in (9.68, 10.56):
            add_box(f"Fireplace_CapPost_{cx_p:.2f}_{cy_p:.2f}", (cx_p, cy_p, 9.96), (0.045, 0.045, 0.24), mat=mats["bronze_frame"], collection=col)

    _build_walls_for(mats, "2F", kind="int")


def _build_second_floor_features(mats: dict):
    """Build 2F privacy divider, stairwell guardrails, covered semi-outdoor onsen, breeze-porch, skybridge & railings."""
    col, cedar, walnut, bronze, glass_rail = "Second_Floor", mats["wood_cedar"], mats["wood_walnut"], mats["bronze_frame"], mats["glass_railing"]

    add_box_bounds("Balcony2_PrivacySolid", -0.08, 0.08, 5.08, 7.20, FLOOR2_Z + 0.04, FLOOR2_Z + 2.35, mat=mats["plaster_white"], collection=col)
    add_box_bounds("Balcony2_PrivacyCap", -0.10, 0.10, 5.06, 7.22, FLOOR2_Z + 2.35, FLOOR2_Z + 2.43, mat=bronze, collection=col)
    for psl in range(8):
        py_sl = 5.20 + psl * 0.25
        add_box_bounds(f"Balcony2_PrivacySlat_{psl}", -0.11, 0.11, py_sl - 0.025, py_sl + 0.025, FLOOR2_Z + 0.04, TOP2_Z, mat=cedar, collection=col)

    for gname, gx0, gx1, gy0, gy1 in (
        ("Stair2_GuardW", 2.58, 2.63, 10.80, 12.85),
        ("Stair2_GuardS", 2.58, 3.80, 10.78, 10.83),
        ("Stair2_GuardS2", 3.80, 5.40, 12.82, 12.87),
    ):
        add_box_bounds(f"{gname}_Glass", gx0, gx1, gy0, gy1, FLOOR2_Z, FLOOR2_Z + 1.05, mat=glass_rail, collection=col)
        add_box_bounds(f"{gname}_Top", gx0 - 0.02, gx1 + 0.02, gy0 - 0.02, gy1 + 0.02, FLOOR2_Z + 1.03, FLOOR2_Z + 1.08, mat=bronze, collection=col)

    on_z = FLOOR2_Z + 0.04
    for name, x0, x1, y0, y1, z0, z1, mk, c in (
        ("Onsen2F_RimS", -12.60, -10.45, 12.30, 12.53, on_z, on_z + 0.54, "plinth_granite", col),
        ("Onsen2F_RimN", -12.60, -10.45, 13.92, 14.15, on_z, on_z + 0.54, "plinth_granite", col),
        ("Onsen2F_RimW", -12.60, -12.37, 12.30, 14.15, on_z, on_z + 0.54, "plinth_granite", col),
        ("Onsen2F_RimE", -10.68, -10.45, 12.30, 14.15, on_z, on_z + 0.54, "plinth_granite", col),
        ("Onsen2F_Bed", -12.37, -10.68, 12.53, 13.92, on_z, on_z + 0.08, "roof_ridge", col),
        ("Onsen2F_Bench", -12.35, -10.70, 13.45, 13.90, on_z + 0.08, on_z + 0.28, "wood_cedar", col),
        ("Onsen2F_StepIn", -12.10, -11.00, 12.00, 12.30, on_z, on_z + 0.20, "wood_cedar", col),
        ("Onsen2F_Spout", -12.50, -12.18, 13.00, 13.44, on_z + 0.54, on_z + 0.82, "plinth_granite", col),
        ("Onsen2F_Cove", -12.35, -10.70, 12.53, 12.58, on_z + 0.40, on_z + 0.44, "warm_cove", col),
        ("Onsen2F_Water", -12.37, -10.68, 12.53, 13.92, on_z + 0.44, on_z + 0.46, "water_artificial", "Water"),
        ("Onsen2F_Post_SW", -12.95, -12.83, 10.62, 10.74, on_z, TOP2_Z, "bronze_frame", col),
        ("Onsen2F_Post_NW", -12.95, -12.83, 14.32, 14.44, on_z, TOP2_Z, "bronze_frame", col),
        ("Onsen2F_LouverHdrW", -12.94, -12.84, 10.74, 14.32, TOP2_Z - 0.14, TOP2_Z, "bronze_frame", col),
        ("Onsen2F_LouverHdrN", -12.84, -10.05, 14.33, 14.43, TOP2_Z - 0.14, TOP2_Z, "bronze_frame", col),
    ):
        add_box_bounds(name, x0, x1, y0, y1, z0, z1, mat=mats[mk], collection=c)
    add_cylinder("Onsen2F_SpoutPipe", (-12.14, 13.22, on_z + 0.70), 0.025, 0.24, mat=mats["bamboo_green"], collection=col, segments=8, rot_euler=(0.0, math.radians(82.0), 0.0))
    add_cylinder("Onsen2F_Foam", (-12.02, 13.22, on_z + 0.54), 0.022, 0.26, mat=mats["water_foam"], collection="Water", segments=8)
    for sy_s in range(11):
        py_sl = 10.90 + sy_s * 0.32
        add_box_bounds(f"Onsen2F_SlatW_{sy_s}", -12.92, -12.86, py_sl - 0.025, py_sl + 0.025, on_z, TOP2_Z - 0.14, mat=cedar, collection=col)
    for sx_s in range(9):
        px_sl = -12.70 + sx_s * 0.32
        add_box_bounds(f"Onsen2F_SlatN_{sx_s}", px_sl - 0.025, px_sl + 0.025, 14.35, 14.41, on_z, TOP2_Z - 0.14, mat=cedar, collection=col)
    for py_p in (12.15, 14.25):
        add_box_bounds(f"Porch2_PostNE_{py_p:.1f}", 12.80, 12.92, py_p - 0.06, py_p + 0.06, on_z, TOP2_Z, mat=bronze, collection=col)

    # Canopy Skybridge (Y=14.0, Z=4.09 -> Treehouse Study Landing Y=17.42, Z=3.87)
    sb_x0, sb_x1, sb_y0, sb_y1, sb_z0, sb_z1 = 10.55, 11.85, 14.00, 17.42, on_z, 3.87
    sb_len, sb_ang = math.hypot(sb_y1 - sb_y0, sb_z1 - sb_z0), math.atan2(sb_z1 - sb_z0, sb_y1 - sb_y0)
    for ti in range(14):
        frac = (ti + 0.5) / 14.0
        add_box(f"Skybridge_Plank_{ti}", (0.5 * (sb_x0 + sb_x1), sb_y0 + (sb_y1 - sb_y0) * frac, sb_z0 + (sb_z1 - sb_z0) * frac - 0.02), (1.26, 0.21, 0.045), mat=mats["wood_teak"], collection=col, bevel=0.006)
    bm_sb_bals = bmesh.new()
    for sx_e in (sb_x0 + 0.04, sb_x1 - 0.04):
        for rname, z_off, sz, rmat in (
            ("Stringer", -0.07, (0.06, sb_len, 0.09), bronze), ("ToeCurb", 0.04, (0.045, sb_len, 0.055), bronze),
            ("SafetyGlass", 0.56, (0.02, sb_len - 0.08, 1.02), glass_rail), ("Handrail", 1.12, (0.055, sb_len, 0.05), walnut),
        ):
            obj = add_box(f"Skybridge_{rname}_{sx_e:.2f}", (sx_e, 0.5 * (sb_y0 + sb_y1), 0.5 * (sb_z0 + sb_z1) + z_off), sz, mat=rmat, collection=col)
            obj.rotation_euler = (sb_ang, 0.0, 0.0)
        fl = add_box(f"Skybridge_FootLight_{sx_e:.2f}", (sx_e + (-0.032 if sx_e > 11.2 else 0.032), 0.5 * (sb_y0 + sb_y1), 0.5 * (sb_z0 + sb_z1) + 0.04), (0.015, sb_len - 0.20, 0.024), mat=mats["warm_cove"], collection=col)
        fl.rotation_euler = (sb_ang, 0.0, 0.0)
        for py_t, pz_t in ((sb_y0 + 0.04, sb_z0), (sb_y1 - 0.04, sb_z1)):
            add_box_bounds(f"Skybridge_Tower_{sx_e:.2f}_{py_t:.1f}", sx_e - 0.045, sx_e + 0.045, py_t - 0.045, py_t + 0.045, pz_t, pz_t + 1.38, mat=bronze, collection=col)
            add_box(f"Skybridge_Glow_{sx_e:.2f}_{py_t:.1f}", (sx_e, py_t, pz_t + 1.44), (0.09, 0.09, 0.11), mat=mats["warm_lantern"], collection=col)
        for h_idx in range(1, 32):
            hf = h_idx / 32
            append_bm_box(bm_sb_bals, (sx_e, sb_y0 + (sb_y1 - sb_y0) * hf, sb_z0 + (sb_z1 - sb_z0) * hf + 0.56), (0.022, 0.022, 1.06))
    create_mesh_obj("Skybridge_SafetyBalusters", bm_sb_bals, mat=bronze, collection=col, smooth=False)

    bm_sb = bmesh.new()
    bm_sb.faces.new((
        bm_sb.verts.new((sb_x0 - 0.04, sb_y0 - 0.08, sb_z0)), bm_sb.verts.new((sb_x1 + 0.04, sb_y0 - 0.08, sb_z0)),
        bm_sb.verts.new((sb_x1 + 0.04, sb_y1 + 0.08, sb_z1)), bm_sb.verts.new((sb_x0 - 0.04, sb_y1 + 0.08, sb_z1)),
    ))
    sb_col = create_mesh_obj("Collider_Canopy_Skybridge", bm_sb, mat=mats["wood_teak"], collection="Colliders_Walkable")
    sb_col["collider_only"] = True

    rail_h = 1.10
    for idx, (p0, p1) in enumerate((
        ((-12.96, -4.48), (-12.96, 10.65)), ((-12.96, -4.48), (-7.44, -4.48)),
        ((-7.44, -4.48), (-7.44, 5.08)), ((-7.44, 5.08), (7.44, 5.08)),
        ((7.44, 5.08), (7.44, -4.48)), ((7.44, -4.48), (12.96, -4.48)),
        ((12.96, -4.48), (12.96, 14.0)), ((11.85, 14.0), (12.96, 14.0)),
    )):
        v0, v1 = Vector((p0[0], p0[1], 0.0)), Vector((p1[0], p1[1], 0.0))
        seg, mid = v1 - v0, 0.5 * (v0 + v1)
        ang = math.degrees(math.atan2(seg.y, seg.x))
        add_box(f"Rail2_Glass_{idx}", (mid.x, mid.y, FLOOR2_Z + 0.5 * rail_h), (seg.length, 0.025, rail_h - 0.04), mat=glass_rail, collection=col, rot_z_deg=ang)
        add_box(f"Rail2_Top_{idx}", (mid.x, mid.y, FLOOR2_Z + rail_h), (seg.length + 0.04, 0.055, 0.048), mat=bronze, collection=col, rot_z_deg=ang)


def _build_roof_aman(mats: dict):
    """Scheme 1: Staggered multi-tier Aman standing-seam metal pitched roofs."""
    plaster, cedar, bronze, roof_metal, cove = mats["plaster_white"], mats["wood_cedar"], mats["bronze_frame"], mats["roof_metal_dark"], mats["warm_cove"]
    col = "Roof_Aman"
    _add_aman_metal_roof("RoofAman_Center", -5.6, 6.8, 7.1, 14.6, TOP2_Z + 0.35, 1.48, 1.15, roof_metal, bronze, plaster, cedar, cove, col)
    _add_clerestory("RoofAman", 0.35, mats, col, glass_top=0.31)
    _add_aman_metal_roof("RoofAman_West", -13.1, -5.5, 7.1, 14.6, TOP2_Z, 1.12, 0.90, roof_metal, bronze, plaster, cedar, cove, col)
    _add_aman_metal_roof("RoofAman_East", 6.7, 12.8, 7.1, 14.6, TOP2_Z, 1.12, 0.90, roof_metal, bronze, plaster, cedar, cove, col)
    _add_sloped_solar_array("RoofAman", 0.35, 1.48, 4.90, 5.95, mats, col)
    _add_rain_chains("RoofAman_RainChain", ((-6.48, 6.02), (7.65, 6.02)), TOP2_Z - 0.04, 9, 0.32, mats["copper_chain"], col)


def _build_roof_modern(mats: dict):
    """Scheme 2: Ultra-clean minimalist cantilevered flat roofs with cedar sun-shading louvers."""
    cedar, bronze, gravel, cove = mats["wood_cedar"], mats["bronze_frame"], mats["roof_ridge"], mats["warm_cove"]
    col = "Roof_Modern"
    _add_flat_cantilever_roof("RoofMod_Center", -6.5, 7.7, 5.8, 15.5, TOP2_Z + 0.30, TOP2_Z + 0.62, bronze, cedar, gravel, cove, col, parapet_h=0.09)
    _add_clerestory("RoofMod", 0.30, mats, col, glass_top=0.27)
    _add_flat_cantilever_roof("RoofMod_West", -13.7, -5.5, 6.2, 15.3, TOP2_Z, TOP2_Z + 0.28, bronze, cedar, gravel, cove, col, parapet_h=0.06)
    _add_flat_cantilever_roof("RoofMod_East", 6.7, 13.5, 6.2, 15.3, TOP2_Z, TOP2_Z + 0.28, bronze, cedar, gravel, cove, col, parapet_h=0.06)
    for row_s, ry_s in enumerate((8.6, 10.6)):
        for col_s in range(6):
            sh = add_box(f"RoofMod_Solar_{row_s}_{col_s}", (-3.10 + col_s * 1.32, ry_s, TOP2_Z + 0.69), (1.18, 1.45, 0.03), mat=mats["solar_tile"], collection=col)
            sh.rotation_euler = (math.radians(5.0), 0.0, 0.0)
    for si in range(7):
        add_box_bounds(f"RoofMod_WestShade_{si}", -13.5, -10.0, 9.2 + si * 0.22 - 0.03, 9.2 + si * 0.22 + 0.03, TOP2_Z + 0.02, TOP2_Z + 0.14, mat=cedar, collection=col)
        add_box_bounds(f"RoofMod_EastShade_{si}", 7.6, 12.6, 4.6 + si * 0.24 - 0.03, 4.6 + si * 0.24 + 0.03, TOP2_Z + 0.02, TOP2_Z + 0.14, mat=cedar, collection=col)


def _build_roof_hybrid(mats: dict):
    """Scheme 3: Hybrid terraced composition — pitched Aman center + flat green-edged wing roofs."""
    plaster, cedar, bronze, roof_metal, gravel, cove = mats["plaster_white"], mats["wood_cedar"], mats["bronze_frame"], mats["roof_metal_dark"], mats["roof_ridge"], mats["warm_cove"]
    col = "Roof_Hybrid"
    _add_aman_metal_roof("RoofHyb_Center", -5.6, 6.8, 7.1, 14.6, TOP2_Z + 0.18, 1.42, 1.10, roof_metal, bronze, plaster, cedar, cove, col)
    _add_clerestory("RoofHyb", 0.18, mats, col)
    _add_sloped_solar_array("RoofHyb", 0.18, 1.42, 4.85, 6.00, mats, col)
    _add_flat_cantilever_roof("RoofHyb_WestFlat", -13.6, -5.5, 6.4, 15.2, TOP2_Z - 0.04, TOP2_Z + 0.20, bronze, cedar, gravel, cove, col, parapet_h=0.07)
    _add_flat_cantilever_roof("RoofHyb_EastFlat", 6.7, 13.4, 6.4, 15.2, TOP2_Z - 0.04, TOP2_Z + 0.20, bronze, cedar, gravel, cove, col, parapet_h=0.07)
    add_box_bounds("RoofHyb_WestSedum", -13.1, -6.4, 6.9, 14.7, TOP2_Z + 0.20, TOP2_Z + 0.25, mat=mats["moss_velvet"], collection=col)
    add_box_bounds("RoofHyb_EastSedum", 7.6, 12.9, 6.9, 14.7, TOP2_Z + 0.20, TOP2_Z + 0.25, mat=mats["moss_velvet"], collection=col)


def _build_roof_jiangnan(mats: dict):
    """Scheme 4: Traditional Suzhou curved slate-tile pitched roofs with stepped Matou gables."""
    plaster, cedar, tile, ridge, cove = mats["plaster_white"], mats["wood_cedar"], mats["roof_slate"], mats["roof_ridge"], mats["warm_cove"]
    col = "Roof_Jiangnan"
    _add_jiangnan_tile_roof("RoofJN_Center", -5.6, 6.8, 7.1, 14.6, TOP2_Z + 0.30, 1.62, 1.05, tile, ridge, cedar, plaster, cove, col)
    _add_clerestory("RoofJN", 0.30, mats, col, glass_top=0.26)
    _add_jiangnan_tile_roof("RoofJN_West", -13.1, -5.5, 7.1, 14.6, TOP2_Z, 1.20, 0.90, tile, ridge, cedar, plaster, cove, col)
    _add_jiangnan_tile_roof("RoofJN_East", 6.7, 12.8, 7.1, 14.6, TOP2_Z, 1.20, 0.90, tile, ridge, cedar, plaster, cove, col)
    for mname, gx, ze, rh in (
        ("RoofJN_Matou_CW", -5.66, TOP2_Z + 0.30, 1.62), ("RoofJN_Matou_CE", 6.84, TOP2_Z + 0.30, 1.62),
        ("RoofJN_Matou_W", -13.12, TOP2_Z, 1.20), ("RoofJN_Matou_E", 12.82, TOP2_Z, 1.20),
    ):
        _add_matou_gable(mname, gx, 7.1, 14.6, ze, rh, plaster, ridge, col)
    _add_rain_chains("RoofJN_RainChain", ((-6.48, 6.02), (7.65, 6.02)), TOP2_Z - 0.04, 9, 0.32, mats["bronze_frame"], col)


def _build_drainage(mats: dict):
    """Build permanent wing roof scuppers and ground-level copper rain chains & granite basins."""
    for name, x0, x1 in (("Scupper_TerraceW", -13.26, -13.10), ("Scupper_TerraceE", 13.10, 13.26)):
        add_box_bounds(name, x0, x1, -4.74, -4.62, SLAB2_Z + 0.02, SLAB2_Z + 0.14, mat=mats["bronze_frame"], collection="Second_Floor")
    rz_top, rz_bot = SLAB2_Z + 0.04, 0.16
    positions = ((-13.22, -4.68), (13.22, -4.68))
    _add_rain_chains("RainChain_Wing", positions, rz_top - 0.16, 11, (rz_top - rz_bot - 0.20) / 10, mats["copper_chain"], "Ground_Floor")
    for rci, (rcx, rcy) in enumerate(positions):
        add_cylinder(f"RainBasin_{rci}", (rcx, rcy, rz_bot - 0.06), 0.28, 0.14, mat=mats["plinth_granite"], collection="Ground_Floor", segments=14)


def build_architecture(mats: dict):
    _build_ground_slabs_and_veranda(mats)
    _build_walls_for(mats, "1F")
    _build_interactive_doors(mats)
    top_z = _build_l_staircase(mats)
    _build_second_floor_structure(mats, top_z)
    _build_second_floor_features(mats)
    _build_roof_aman(mats)
    _build_roof_modern(mats)
    _build_roof_hybrid(mats)
    _build_roof_jiangnan(mats)
    _build_drainage(mats)
