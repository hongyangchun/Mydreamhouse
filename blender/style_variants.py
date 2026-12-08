"""
4 Style-Specific 3D Architectural Ornament & Ground Lighting Collections:
- Style_Jiangnan: Chinese lattice window grilles + bluestone skirting + hexagonal stone lanterns
- Style_Nordic:   Vertical charred-timber facade battens + thick oak 3D window boxes + slanted black bollards
- Style_Tuscan:   Travertine corner quoins/arches + olive wooden shutters + wrought-iron vintage lantern posts
- Style_Concrete: Horizontal brushed-titanium reveal seams + cantilevered eyebrow canopies + cubic lawn lights

Every 2F ornament mesh sits cleanly above z >= 4.00m so Web 1F Cutaway automatically hides it.
Window geometry is derived directly from `floor_plan` SSOT (`shared/scene_spec.json`).
"""
import math
import bmesh
from mathutils import Vector, Matrix

from config import FLOOR1_Z, FLOOR2_Z, WALL1_H, WALL2_H
from floor_plan import level_floor_z, wall_point_at, wall_thickness, walls
from mesh_utils import append_bm_box, create_mesh_obj

GROUND_LIGHT_POSITIONS = (
    (-1.88, 3.80, 0.02), (1.88, 3.80, 0.02), (-1.88, -4.20, 0.02), (1.88, -4.20, 0.02),
    (-1.88, -13.70, 0.02), (1.88, -13.70, 0.02), (-13.70, -6.80, 0.02), (-13.60, 14.50, 0.02),
    (12.20, 16.90, 0.02), (9.20, 16.80, 0.02), (-16.60, -12.60, 0.02), (-12.40, -12.75, 0.05),
    (-9.20, -12.75, 0.05), (16.95, 0.45, 0.02), (15.65, 4.10, 0.02), (15.65, 11.45, 0.02),
    (21.15, 11.45, 0.02), (15.75, -4.10, 0.02), (20.15, 3.30, 0.02), (20.15, -0.70, 0.02),
    (-14.10, 77.50, 0.02), (-19.70, 77.50, 0.02), (2.75, -0.15, 0.02), (-2.30, -0.45, 0.02),
)

_EXT_WALL_OUTWARD_SIGN = {
    "Wall_NorthExt": 1, "Wall_NorthSouthFacing": -1,
    "Wall_West_Outer": -1, "Wall_West_Inner": 1, "Wall_West_South": -1,
    "Wall_East_Outer": 1, "Wall_East_Inner": -1, "Wall_East_South": -1,
    "Wall2_South": -1, "Wall2_North": 1, "Wall2_West": -1, "Wall2_East_Suite": 1,
}

# Windows where adjacent corners/doors obstruct one or both Tuscan louvered shutters (default: True, True)
_SHUTTER_EXCEPTIONS = {
    ("Y", 6.865, -7.15, -5.6): (False, True), ("Y", 6.865, -5.0, -2.8): (True, False),
    ("Y", 6.865, 0.0, 3.2): (False, True), ("X", -7.265, -1.7, 2.9): (False, True),
    ("X", 7.265, -1.7, 6.6): (False, True), ("Y", -4.635, -12.2, -9.2): (True, False),
    ("X", 13.135, 13.3, 14.1): (True, False), ("Y", 7.085, -4.9, -3.6): (True, False),
    ("Y", 7.085, -1.2, -0.4): (False, True), ("Y", 7.085, 4.0, 6.2): (False, True),
    ("Y", 7.085, 9.8, 11.1): (False, True), ("X", -10.115, 12.8, 14.0): (False, False),
}


def _derive_level_windows(level: str) -> tuple:
    """Derive exterior window face specs directly from `floor_plan` SSOT."""
    zf = level_floor_z(level)
    out = []
    for w in walls(level, kind="ext"):
        sign = _EXT_WALL_OUTWARD_SIGN.get(w["id"])
        if sign is None:
            continue
        x0, y0 = w["from"]
        is_y = abs(w["to"][1] - y0) < 1e-6
        axis = "Y" if is_y else "X"
        fc = round((y0 if is_y else x0) + sign * (0.5 * wall_thickness(w) + 0.005), 6)
        for op in w.get("openings", ()):
            if op["type"] != "window":
                continue
            p0, p1 = wall_point_at(w, op["u0"]), wall_point_at(w, op["u1"])
            c0, c1 = (p0[0], p1[0]) if is_y else (p0[1], p1[1])
            u0, u1 = round(min(c0, c1), 6), round(max(c0, c1), 6)
            sh_l, sh_r = _SHUTTER_EXCEPTIONS.get((axis, fc, u0, u1), (True, True))
            out.append((axis, fc, sign, u0, u1, round(zf + op["z0"], 6), round(zf + op["z1"], 6), sh_l, sh_r))
    return tuple(out)


WINDOWS_1F = _derive_level_windows("1F")
WINDOWS_2F = _derive_level_windows("2F")

# Solid wall bays free of doors/windows for facade battens, horizontal seams, and skirting
SOLID_BAYS_1F = (
    ("X", -13.135, -1, -4.5, -3.6), ("X", -13.135, -1, 1.3, 2.7),
    ("X", -13.135, -1, 6.1, 8.1), ("X", -13.135, -1, 9.7, 11.9),
    ("X", 13.135, 1, -4.5, -3.6), ("X", 13.135, 1, 0.2, 1.6),
    ("X", 13.135, 1, 6.0, 7.3), ("X", 13.135, 1, 8.6, 9.6),
    ("X", -7.265, 1, 2.9, 5.2), ("X", -7.265, 1, 8.9, 12.9),
    ("Y", 14.635, 1, -13.0, -11.8), ("Y", 14.635, 1, -8.6, -6.6),
    ("Y", 14.635, 1, 11.4, 13.0), ("Y", 6.865, -1, 3.2, 4.1),
)

SOLID_BAYS_2F = (
    ("Y", 7.085, -1, -10.0, -9.2), ("Y", 7.085, -1, -6.2, -4.9),
    ("Y", 7.085, -1, -0.4, 1.0), ("Y", 7.085, -1, 6.2, 7.8),
    ("Y", 14.615, 1, -10.0, -9.2), ("Y", 14.615, 1, -6.0, -4.8),
    ("Y", 14.615, 1, -3.4, -1.8), ("Y", 14.615, 1, 5.2, 6.2),
    ("X", -10.115, -1, 9.4, 11.3), ("X", 11.715, 1, 7.2, 8.0), ("X", 11.715, 1, 11.8, 12.8),
)


def _wall_box(bm: bmesh.types.BMesh, axis: str, fcoord: float, sign: float, u0: float, u1: float, z0: float, z1: float, off: float, depth: float):
    """Append an axis-aligned box anchored on a wall exterior face (outward offset `off`, depth `depth`)."""
    uc, us, zc, zs = 0.5 * (u0 + u1), abs(u1 - u0), 0.5 * (z0 + z1), abs(z1 - z0)
    nc = fcoord + sign * (off + 0.5 * depth)
    append_bm_box(bm, (uc, nc, zc) if axis == "Y" else (nc, uc, zc), (us, depth, zs) if axis == "Y" else (depth, us, zs))


def _append_cone(bm: bmesh.types.BMesh, center: tuple, r1: float, r2: float, depth: float, segs: int = 6):
    res = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth)
    bmesh.ops.translate(bm, vec=Vector(center), verts=res["verts"])


def _build_jiangnan_style(mats: dict):
    """Style 1: Chinese stepped lattice transom windows, bluestone skirting & hexagonal stone lanterns."""
    col = "Style_Jiangnan"
    for suffix, wins, has_skirt in (("1F", WINDOWS_1F, True), ("2F", WINDOWS_2F, False)):
        bm_wood, bm_stone = bmesh.new(), bmesh.new()
        for axis, fc, sign, u0, u1, z0, z1, _, _ in wins:
            _wall_box(bm_wood, axis, fc, sign, u0 - 0.05, u1 + 0.05, z1 - 0.04, z1 + 0.05, 0.0, 0.065)
            _wall_box(bm_wood, axis, fc, sign, u0 - 0.05, u0 + 0.04, z0, z1, 0.0, 0.065)
            _wall_box(bm_wood, axis, fc, sign, u1 - 0.04, u1 + 0.05, z0, z1, 0.0, 0.065)
            _wall_box(bm_stone, axis, fc, sign, u0 - 0.07, u1 + 0.07, z0 - 0.05, z0 + 0.01, 0.0, 0.085)
            tz0, span = z1 - 0.46, u1 - u0
            _wall_box(bm_wood, axis, fc, sign, u0 + 0.04, u1 - 0.04, tz0, tz0 + 0.035, 0.0, 0.042)
            _wall_box(bm_wood, axis, fc, sign, u0 + 0.04, u1 - 0.04, tz0 + 0.21, tz0 + 0.24, 0.0, 0.036)
            n_cells = max(2, int(span / 0.46))
            for ci in range(n_cells + 1):
                ux = u0 + span * (ci / n_cells)
                _wall_box(bm_wood, axis, fc, sign, ux - 0.018, ux + 0.018, tz0, z1 - 0.04, 0.0, 0.04)
                if ci < n_cells:
                    ux2 = u0 + span * ((ci + 1) / n_cells)
                    um, half_c = 0.5 * (ux + ux2), 0.28 * (ux2 - ux)
                    _wall_box(bm_wood, axis, fc, sign, um - half_c, um + half_c, tz0 + 0.09, tz0 + 0.12, 0.0, 0.034)
                    _wall_box(bm_wood, axis, fc, sign, um - half_c, um - half_c + 0.025, tz0 + 0.03, tz0 + 0.21, 0.0, 0.034)
                    _wall_box(bm_wood, axis, fc, sign, um + half_c - 0.025, um + half_c, tz0 + 0.03, tz0 + 0.21, 0.0, 0.034)
        if has_skirt:
            for axis, fc, sign, u0, u1 in SOLID_BAYS_1F:
                _wall_box(bm_stone, axis, fc, sign, u0, u1, FLOOR1_Z - 0.02, FLOOR1_Z + 0.28, 0.0, 0.038)
        create_mesh_obj(f"StyleJN_Lattice_{suffix}", bm_wood, mat=mats["wood_walnut"], collection=col)
        create_mesh_obj(f"StyleJN_StoneTrim_{suffix}", bm_stone, mat=mats["bluestone"], collection=col)

    bm_l_stone, bm_l_glow = bmesh.new(), bmesh.new()
    for lx, ly, lz in GROUND_LIGHT_POSITIONS:
        append_bm_box(bm_l_stone, (lx, ly, lz + 0.08), (0.38, 0.38, 0.16))
        _append_cone(bm_l_stone, (lx, ly, lz + 0.42), 0.085, 0.085, 0.52, segs=8)
        append_bm_box(bm_l_glow, (lx, ly, lz + 0.78), (0.24, 0.24, 0.24))
        for cx in (-0.125, 0.125):
            for cy in (-0.125, 0.125):
                append_bm_box(bm_l_stone, (lx + cx, ly + cy, lz + 0.78), (0.03, 0.03, 0.26))
        _append_cone(bm_l_stone, (lx, ly, lz + 1.02), 0.34, 0.05, 0.24, segs=6)
    create_mesh_obj("StyleJN_StoneLantern_Body", bm_l_stone, mat=mats["plinth_granite"], collection=col)
    create_mesh_obj("StyleJN_StoneLantern_Glow", bm_l_glow, mat=mats["warm_lantern"], collection=col)


def _build_nordic_style(mats: dict):
    """Style 2: Vertical charred timber battens, projecting warm oak window surrounds & black slanted bollards."""
    col = "Style_Nordic"
    for suffix, wins, bays, z_bot, z_top in (
        ("1F", WINDOWS_1F, SOLID_BAYS_1F, FLOOR1_Z, FLOOR1_Z + WALL1_H),
        ("2F", WINDOWS_2F, SOLID_BAYS_2F, FLOOR2_Z, FLOOR2_Z + WALL2_H),
    ):
        bm_oak, bm_batten = bmesh.new(), bmesh.new()
        for axis, fc, sign, u0, u1, z0, z1, _, _ in wins:
            t = 0.095
            for bu0, bu1, bz0, bz1 in ((u0 - t, u1 + t, z1, z1 + t), (u0 - t, u1 + t, z0 - t, z0), (u0 - t, u0, z0, z1), (u1, u1 + t, z0, z1)):
                _wall_box(bm_oak, axis, fc, sign, bu0, bu1, bz0, bz1, 0.0, 0.145)
            if (u1 - u0) >= 2.6:
                um = 0.5 * (u0 + u1)
                _wall_box(bm_oak, axis, fc, sign, um - 0.028, um + 0.028, z0, z1, 0.0, 0.115)
        for axis, fc, sign, u0, u1 in bays:
            u_cur = u0 + 0.16
            while u_cur <= u1 - 0.12:
                _wall_box(bm_batten, axis, fc, sign, u_cur - 0.022, u_cur + 0.022, z_bot, z_top, 0.0, 0.042)
                u_cur += 0.34
        create_mesh_obj(f"StyleND_OakFrames_{suffix}", bm_oak, mat=mats["nordic_cream"], collection=col)
        create_mesh_obj(f"StyleND_TimberBattens_{suffix}", bm_batten, mat=mats["wood_cedar"], collection=col)

    bm_post, bm_hood, bm_glow = bmesh.new(), bmesh.new(), bmesh.new()
    tilt = Matrix.Rotation(math.radians(22.0), 3, "Y")
    for lx, ly, lz in GROUND_LIGHT_POSITIONS:
        append_bm_box(bm_post, (lx, ly, lz + 0.34), (0.14, 0.14, 0.68))
        append_bm_box(bm_hood, (lx + 0.02, ly, lz + 0.72), (0.24, 0.15, 0.055), rot_matrix=tilt)
        append_bm_box(bm_glow, (lx + 0.02, ly, lz + 0.68), (0.15, 0.10, 0.035), rot_matrix=tilt)
    create_mesh_obj("StyleND_SlantBollard_Post", bm_post, mat=mats["wood_walnut"], collection=col)
    create_mesh_obj("StyleND_SlantBollard_Hood", bm_hood, mat=mats["brass_handle"], collection=col)
    create_mesh_obj("StyleND_SlantBollard_Glow", bm_glow, mat=mats["warm_lantern"], collection=col)


def _append_corner_quoins(bm: bmesh.types.BMesh, corners: tuple, z0: float, z1: float):
    """Stack alternating long/short travertine stone corner blocks (`墙角块石`)."""
    bh, z, row = 0.34, z0 + 0.06, 0
    while z + bh <= z1:
        sx, sy = (0.44, 0.24) if row % 2 == 0 else (0.24, 0.44)
        for cx, cy in corners:
            append_bm_box(bm, (cx, cy, z + 0.5 * bh), (sx, sy, bh - 0.035))
        z += bh
        row += 1


def _build_tuscan_style(mats: dict):
    """Style 3: Travertine arches/quoins, paired olive wooden shutters & tall wrought-iron lantern posts."""
    col = "Style_Tuscan"
    corners_1f = ((-13.06, -4.56), (-13.06, 14.56), (13.06, -4.56), (13.06, 14.56), (-7.34, -4.56), (7.34, -4.56))
    corners_2f = ((-10.04, 7.16), (-10.04, 14.56), (11.64, 7.16), (11.64, 12.84))

    for suffix, wins, corners, z0_w, z1_w in (
        ("1F", WINDOWS_1F, corners_1f, FLOOR1_Z, FLOOR1_Z + WALL1_H),
        ("2F", WINDOWS_2F, corners_2f, FLOOR2_Z, FLOOR2_Z + WALL2_H),
    ):
        bm_stone, bm_shutter = bmesh.new(), bmesh.new()
        _append_corner_quoins(bm_stone, corners, z0_w, z1_w)
        if suffix == "2F":
            _wall_box(bm_stone, "Y", 7.085, -1, -10.0, 11.6, FLOOR2_Z, FLOOR2_Z + 0.14, 0.0, 0.09)
            _wall_box(bm_stone, "Y", 14.615, 1, -10.0, 10.6, FLOOR2_Z, FLOOR2_Z + 0.14, 0.0, 0.09)
        for axis, fc, sign, u0, u1, z0, z1, sh_l, sh_r in wins:
            um = 0.5 * (u0 + u1)
            for bu0, bu1, bz0, bz1, dp in (
                (u0 - 0.10, u1 + 0.10, z1, z1 + 0.16, 0.105),
                (u0 + 0.12, u1 - 0.12, z1 + 0.16, z1 + 0.30, 0.085),
                (um - 0.11, um + 0.11, z1 - 0.03, z1 + 0.34, 0.13),
                (u0 - 0.10, u1 + 0.10, z0 - 0.09, z0, 0.115),
                (u0 - 0.02, u0 + 0.12, z0 - 0.22, z0 - 0.09, 0.09),
                (u1 - 0.12, u1 + 0.02, z0 - 0.22, z0 - 0.09, 0.09),
            ):
                _wall_box(bm_stone, axis, fc, sign, bu0, bu1, bz0, bz1, 0.0, dp)
            for flag, su0, su1 in ((sh_l, u0 - 0.44, u0 - 0.03), (sh_r, u1 + 0.03, u1 + 0.44)):
                if not flag:
                    continue
                for bu0, bu1, bz0, bz1 in ((su0, su0 + 0.05, z0, z1), (su1 - 0.05, su1, z0, z1), (su0, su1, z0, z0 + 0.06), (su0, su1, z1 - 0.06, z1)):
                    _wall_box(bm_shutter, axis, fc, sign, bu0, bu1, bz0, bz1, 0.0, 0.055)
                n_louv = max(6, int((z1 - z0) / 0.22))
                for li in range(1, n_louv):
                    lz_b = z0 + (z1 - z0) * (li / n_louv)
                    _wall_box(bm_shutter, axis, fc, sign, su0 + 0.04, su1 - 0.04, lz_b - 0.02, lz_b + 0.02, 0.0, 0.035)
        create_mesh_obj(f"StyleTS_StoneTrim_{suffix}", bm_stone, mat=mats["travertine"], collection=col)
        create_mesh_obj(f"StyleTS_Shutters_{suffix}", bm_shutter, mat=mats["tuscan_shutter"], collection=col)

    bm_iron, bm_brass, bm_glow = bmesh.new(), bmesh.new(), bmesh.new()
    for lx, ly, lz in GROUND_LIGHT_POSITIONS:
        append_bm_box(bm_iron, (lx, ly, lz + 0.08), (0.26, 0.26, 0.16))
        _append_cone(bm_iron, (lx, ly, lz + 0.62), 0.045, 0.045, 0.96, segs=8)
        append_bm_box(bm_brass, (lx, ly, lz + 1.06), (0.14, 0.14, 0.06))
        append_bm_box(bm_glow, (lx, ly, lz + 1.24), (0.20, 0.20, 0.28))
        for cx in (-0.11, 0.11):
            for cy in (-0.11, 0.11):
                append_bm_box(bm_iron, (lx + cx, ly + cy, lz + 1.24), (0.024, 0.024, 0.30))
        _append_cone(bm_iron, (lx, ly, lz + 1.46), 0.22, 0.04, 0.18, segs=6)
        _append_cone(bm_brass, (lx, ly, lz + 1.58), 0.025, 0.025, 0.08, segs=8)
    create_mesh_obj("StyleTS_IronPost_Body", bm_iron, mat=mats["black_matte"], collection=col)
    create_mesh_obj("StyleTS_IronPost_Brass", bm_brass, mat=mats["brass_handle"], collection=col)
    create_mesh_obj("StyleTS_IronPost_Glow", bm_glow, mat=mats["warm_lantern"], collection=col)


def _build_concrete_style(mats: dict):
    """Style 4: Horizontal titanium reveal seams, cantilevered eyebrow canopies & cubic lawn lights."""
    col = "Style_Concrete"
    for suffix, wins, bays, band_zs in (
        ("1F", WINDOWS_1F, SOLID_BAYS_1F, (FLOOR1_Z + 1.12, FLOOR1_Z + 2.38)),
        ("2F", WINDOWS_2F, SOLID_BAYS_2F, (FLOOR2_Z + 1.05, FLOOR2_Z + 2.25)),
    ):
        bm_metal = bmesh.new()
        for axis, fc, sign, u0, u1, z0, z1, _, _ in wins:
            for bu0, bu1, bz0, bz1, dp in (
                (u0 - 0.06, u1 + 0.06, z1 + 0.01, z1 + 0.065, 0.38),
                (u0 - 0.04, u1 + 0.04, z0 - 0.03, z0 + 0.005, 0.075),
                (u0 - 0.035, u0, z0, z1 + 0.01, 0.06),
                (u1, u1 + 0.035, z0, z1 + 0.01, 0.06),
            ):
                _wall_box(bm_metal, axis, fc, sign, bu0, bu1, bz0, bz1, 0.0, dp)
        for axis, fc, sign, u0, u1 in bays:
            for bz in band_zs:
                _wall_box(bm_metal, axis, fc, sign, u0, u1, bz - 0.018, bz + 0.018, 0.0, 0.032)
        create_mesh_obj(f"StyleCC_MetalFins_{suffix}", bm_metal, mat=mats["champagne_metal"], collection=col)

    bm_ti, bm_glow = bmesh.new(), bmesh.new()
    for lx, ly, lz in GROUND_LIGHT_POSITIONS:
        append_bm_box(bm_ti, (lx, ly, lz + 0.03), (0.24, 0.24, 0.06))
        append_bm_box(bm_ti, (lx, ly, lz + 0.43), (0.24, 0.24, 0.05))
        append_bm_box(bm_ti, (lx - 0.095, ly - 0.095, lz + 0.23), (0.045, 0.045, 0.36))
        append_bm_box(bm_ti, (lx + 0.095, ly + 0.095, lz + 0.23), (0.045, 0.045, 0.36))
        append_bm_box(bm_glow, (lx, ly, lz + 0.25), (0.14, 0.14, 0.26))
        append_bm_box(bm_glow, (lx + 0.36, ly, lz + 0.025), (0.42, 0.06, 0.03))
    create_mesh_obj("StyleCC_CubicLight_Body", bm_ti, mat=mats["champagne_metal"], collection=col)
    create_mesh_obj("StyleCC_CubicLight_Glow", bm_glow, mat=mats["warm_lantern"], collection=col)


def build_style_variants(mats: dict):
    """Build all 4 distinct 3D facade, window, and ground lighting style collections."""
    _build_jiangnan_style(mats)
    _build_nordic_style(mats)
    _build_tuscan_style(mats)
    _build_concrete_style(mats)
