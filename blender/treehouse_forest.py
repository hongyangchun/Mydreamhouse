"""
Organic Multi-Species Trees with Alpha-Cutout Botanical Branch Cards + Treehouse:
- Smoothly curving multi-ring tapered trunks, flared buttress roots & natural spreading limbs (ZERO straight poles!)
- Curved botanical branch cards carrying 512x512 RGBA alpha-cutout textures (Camphor, Zelkova, Pale Birch,
  Japanese Black Pine clouds, 5-lobed Red Maple, Segmented Arching Bamboo, Woodland Shrubs)
- Precise [0,1]x[0,1] UVs preserved on foliage cards while bark faces get world-metric Box UVs
- Detailed NE Ancient Treehouse: private 2F-only access via Canopy Skybridge w/ laminated glass & dense <=10cm balusters
"""
import math
import random
import bpy
import bmesh
from mathutils import Vector, Matrix

from config import TREEHOUSE_POS, TREEHOUSE_DECK_Z, link_obj
from scene_spec import CHERRY_TREE_POS, ENTRANCE_STELE_POS
from terrain_water import terrain_height_at
from mesh_utils import apply_box_uv, append_bm_box, create_mesh_obj, add_box, add_box_bounds, add_cylinder, instantiate_mesh


def _finalize_tree_mesh(
    name: str,
    bm: bmesh.types.BMesh,
    mats_list: list,
    collection: str = "Forest",
    bark_uv_scale: float = 1.0,
) -> bpy.types.Object:
    """Apply Box UV ONLY to bark faces (`material_index == 0`), preserve exact [0,1] UVs on foliage cards (`material_index >= 1`)."""
    mesh = bpy.data.meshes.new(name)
    for face in bm.faces:
        face.smooth = True
    apply_box_uv(bm, uv_scale=bark_uv_scale, material_indices={0})
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    for m in mats_list:
        obj.data.materials.append(m)
    link_obj(obj, collection)
    return obj


def _append_organic_tube(bm: bmesh.types.BMesh, pts: list, radii: list, segs: int = 8, mat_idx: int = 0, cap_tip: bool = True):
    """Build a smoothly curving, continuously joined tapered trunk/branch along control points."""
    if len(pts) < 2:
        return
    rings = []
    for idx, (pt, rad) in enumerate(zip(pts, radii)):
        if idx == 0:
            tangent = (pts[1] - pts[0]).normalized()
        elif idx == len(pts) - 1:
            tangent = (pts[-1] - pts[-2]).normalized()
        else:
            tangent = (pts[idx + 1] - pts[idx - 1]).normalized()
        if tangent.length < 1e-5:
            tangent = Vector((0, 0, 1))
        up = Vector((0, 0, 1)) if abs(tangent.z) < 0.92 else Vector((1, 0, 0))
        u_axis = tangent.cross(up).normalized()
        v_axis = tangent.cross(u_axis).normalized()
        ring = []
        for s in range(segs):
            ang = (s / segs) * 2.0 * math.pi
            vpos = pt + (u_axis * math.cos(ang) + v_axis * math.sin(ang)) * rad
            ring.append(bm.verts.new(vpos))
        rings.append(ring)

    for r_i in range(len(rings) - 1):
        r0, r1 = rings[r_i], rings[r_i + 1]
        for s in range(segs):
            s2 = (s + 1) % segs
            f = bm.faces.new((r0[s], r0[s2], r1[s2], r1[s]))
            f.material_index = mat_idx
            f.smooth = True
    if cap_tip:
        f_end = bm.faces.new(tuple(rings[-1]))
        f_end.material_index = mat_idx


def _append_foliage_card_cluster(
    bm: bmesh.types.BMesh,
    center: Vector,
    scale: float,
    rng: random.Random,
    mat_idx: int = 1,
    n_cards: int = 4,
    flatness: float = 0.55,
):
    """Add naturally curved 3D crossed-arch botanical branch cards with exact [0,1]x[0,1] UVs."""
    uv_layer = bm.loops.layers.uv.verify()
    for ci in range(n_cards):
        w = scale * rng.uniform(0.95, 1.38)
        h = scale * rng.uniform(0.92, 1.32)
        bend = scale * rng.uniform(0.10, 0.24)
        az = (ci / max(1, n_cards)) * math.pi * 1.45 + rng.uniform(-0.45, 0.45)
        tilt = rng.uniform(-0.42, 0.42) * flatness + (0.28 if ci % 2 == 0 else -0.18)
        roll = rng.uniform(-0.35, 0.35)
        rot_m = Matrix.Rotation(az, 3, "Z") @ Matrix.Rotation(tilt, 3, "X") @ Matrix.Rotation(roll, 3, "Y")
        off = Vector((
            rng.uniform(-0.28, 0.28) * scale,
            rng.uniform(-0.28, 0.28) * scale,
            rng.uniform(-0.18, 0.22) * scale,
        ))
        grid = []
        for iy in range(3):
            vy_u = iy / 2.0
            row = []
            for ix in range(3):
                vx_u = ix / 2.0
                lx = (vx_u - 0.5) * w
                ly = (vy_u - 0.35) * h
                lz = bend * (1.0 - 2.2 * ((vx_u - 0.5) ** 2)) - 0.14 * scale * (vy_u ** 2)
                wp = rot_m @ Vector((lx, ly, lz)) + center + off
                row.append((bm.verts.new(wp), vx_u, 1.0 - vy_u))
            grid.append(row)

        for iy in range(2):
            for ix in range(2):
                v00, u00, w00 = grid[iy][ix]
                v10, u10, w10 = grid[iy][ix + 1]
                v11, u11, w11 = grid[iy + 1][ix + 1]
                v01, u01, w01 = grid[iy + 1][ix]
                f = bm.faces.new((v00, v10, v11, v01))
                f.material_index = mat_idx
                f.smooth = True
                uvs = ((u00, w00), (u10, w10), (u11, w11), (u01, w01))
                for loop, uv_val in zip(f.loops, uvs):
                    loop[uv_layer].uv = uv_val


def _build_broadleaf_tree(
    name: str,
    bark_mat,
    leaf_mat1,
    leaf_mat2,
    seed: int,
    height: float = 10.8,
    spread: float = 3.6,
    fork_ratio: float = 0.50,
    n_limbs: int = 5,
    card_scale: float = 1.65,
    twin_stem: bool = False,
    collection: str = "Forest",
) -> bpy.types.Object:
    """Build a natural curving broadleaf tree (Camphor, Zelkova, or Twin-Stem Birch) w/ botanical branch cards."""
    rng = random.Random(seed)
    bm = bmesh.new()

    stems = [0.0, 0.32] if twin_stem else [0.0]
    for s_idx, lean_dir in enumerate(stems):
        h_s = height * (1.0 if s_idx == 0 else 0.86)
        r_base = max(0.20, h_s * (0.036 if not twin_stem else 0.025))
        dx_lean = math.cos(lean_dir * math.pi * 2) * (0.55 if twin_stem else 0.22)
        dy_lean = math.sin(lean_dir * math.pi * 2) * (0.55 if twin_stem else 0.22)

        p0 = Vector((dx_lean * 0.12, dy_lean * 0.12, -0.08))
        p1 = Vector((rng.uniform(-0.14, 0.14) + dx_lean * 0.35, rng.uniform(-0.14, 0.14) + dy_lean * 0.35, h_s * 0.20))
        p2 = Vector((rng.uniform(-0.18, 0.18) + dx_lean * 0.75, rng.uniform(-0.18, 0.18) + dy_lean * 0.75, h_s * 0.36))
        p_fork = Vector((rng.uniform(-0.20, 0.20) + dx_lean, rng.uniform(-0.20, 0.20) + dy_lean, h_s * fork_ratio))
        _append_organic_tube(
            bm,
            [p0, p1, p2, p_fork],
            [r_base * 1.32, r_base * 0.92, r_base * 0.74, r_base * 0.56],
            segs=9,
            mat_idx=0,
        )

        if s_idx == 0:
            for ri in range(4):
                ra = ri * 1.57 + rng.uniform(-0.35, 0.35)
                rp0 = Vector((math.cos(ra) * r_base * 1.95, math.sin(ra) * r_base * 1.95, -0.10))
                rp1 = Vector((math.cos(ra) * r_base * 0.55, math.sin(ra) * r_base * 0.55, h_s * 0.09))
                _append_organic_tube(bm, [rp0, rp1], [r_base * 0.42, r_base * 0.28], segs=6, mat_idx=0)

        limbs_count = n_limbs if s_idx == 0 else max(3, n_limbs - 1)
        for i in range(limbs_count):
            az = (i / limbs_count) * 2.0 * math.pi + rng.uniform(-0.30, 0.30) + s_idx * 0.7
            elev = rng.uniform(0.32, 0.78) if fork_ratio < 0.52 else rng.uniform(0.45, 0.88)
            l_len = spread * rng.uniform(0.75, 1.15) * (1.0 if s_idx == 0 else 0.78)
            d1 = Vector((math.cos(az) * math.cos(elev), math.sin(az) * math.cos(elev), math.sin(elev)))
            mid1 = p_fork + d1 * (l_len * 0.52) + Vector((0, 0, rng.uniform(0.15, 0.42)))
            p_limb = p_fork + d1 * l_len
            _append_organic_tube(bm, [p_fork, mid1, p_limb], [r_base * 0.42, r_base * 0.26, r_base * 0.14], segs=6, mat_idx=0)

            for j in range(2):
                az2 = az + (0.65 if j == 0 else -0.65) + rng.uniform(-0.25, 0.25)
                elev2 = rng.uniform(0.10, 0.65)
                d2 = Vector((math.cos(az2) * math.cos(elev2), math.sin(az2) * math.cos(elev2), math.sin(elev2)))
                p_sub = p_limb + d2 * (l_len * rng.uniform(0.42, 0.62))
                _append_organic_tube(bm, [p_limb, p_sub], [r_base * 0.14, 0.032], segs=5, mat_idx=0)
                _append_foliage_card_cluster(bm, p_sub, card_scale, rng, mat_idx=(1 if (i + j) % 2 == 0 else 2), n_cards=4, flatness=0.58)

            _append_foliage_card_cluster(bm, p_limb + Vector((0, 0, 0.25)), card_scale * 1.05, rng, mat_idx=(1 if i % 2 == 0 else 2), n_cards=4, flatness=0.62)

        for k in range(4 if s_idx == 0 else 2):
            top_c = p_fork + Vector((
                rng.uniform(-spread * 0.42, spread * 0.42),
                rng.uniform(-spread * 0.42, spread * 0.42),
                rng.uniform(h_s * 0.18, h_s * 0.36),
            ))
            _append_foliage_card_cluster(bm, top_c, card_scale * 1.10, rng, mat_idx=(1 if k % 2 == 0 else 2), n_cards=4, flatness=0.52)

    return _finalize_tree_mesh(name, bm, [bark_mat, leaf_mat1, leaf_mat2], collection=collection, bark_uv_scale=0.95)


def _build_pine_tree(name: str, bark_mat, pine_mat, seed: int, height: float = 13.4, sculpted: bool = False, collection: str = "Forest") -> bpy.types.Object:
    """Build a curved Japanese Black Pine or stately Mountain Pine with layered cloud boughs."""
    rng = random.Random(seed)
    bm = bmesh.new()

    sway_x = rng.uniform(-0.85, 0.85) if sculpted else rng.uniform(-0.28, 0.28)
    sway_y = rng.uniform(-0.75, 0.75) if sculpted else rng.uniform(-0.28, 0.28)
    ctrl_pts = [
        Vector((0, 0, -0.08)),
        Vector((sway_x * 0.45, sway_y * 0.35, height * 0.28)),
        Vector((-sway_x * 0.25, sway_y * 0.75, height * 0.56)),
        Vector((sway_x * 0.55, -sway_y * 0.25, height * 0.80)),
        Vector((sway_x * 0.20, sway_y * 0.20, height * 0.96)),
    ]
    radii = [0.38, 0.28, 0.21, 0.13, 0.05]
    _append_organic_tube(bm, ctrl_pts, radii, segs=8, mat_idx=0)

    n_boughs = 11 if sculpted else 13
    for wi in range(n_boughs):
        t = wi / (n_boughs - 1)
        st_pos = ctrl_pts[1].lerp(ctrl_pts[4], t) if t < 0.7 else ctrl_pts[3].lerp(ctrl_pts[4], (t - 0.7) / 0.3)
        st_pos.z = height * (0.42 + 0.52 * t)
        az = wi * 2.25 + rng.uniform(-0.32, 0.32)
        blen = (1.0 - 0.62 * t) * (3.15 if sculpted else 2.55)
        droop = -0.10 if t < 0.4 else 0.16 * t
        mid_b = st_pos + Vector((math.cos(az) * blen * 0.55, math.sin(az) * blen * 0.55, droop * blen * 0.4 + 0.12))
        end_b = st_pos + Vector((math.cos(az) * blen, math.sin(az) * blen, droop * blen))
        _append_organic_tube(bm, [st_pos, mid_b, end_b], [0.095 * (1.0 - 0.45 * t), 0.055 * (1.0 - 0.4 * t), 0.025], segs=5, mat_idx=0)
        card_sz = 1.48 * (1.0 - 0.32 * t)
        _append_foliage_card_cluster(bm, end_b + Vector((0, 0, 0.06)), card_sz, rng, mat_idx=1, n_cards=4, flatness=0.22)
        if blen > 1.8:
            _append_foliage_card_cluster(bm, mid_b.lerp(end_b, 0.45) + Vector((0, 0, 0.08)), card_sz * 0.88, rng, mat_idx=1, n_cards=3, flatness=0.22)

    _append_foliage_card_cluster(bm, ctrl_pts[-1] + Vector((0, 0, 0.15)), 1.25, rng, mat_idx=1, n_cards=4, flatness=0.25)
    return _finalize_tree_mesh(name, bm, [bark_mat, pine_mat], collection=collection, bark_uv_scale=0.95)


def _build_maple_tree(name: str, bark_mat, maple_mat, seed: int, height: float = 4.2, collection: str = "Forest") -> bpy.types.Object:
    """Build a crooked, sculptural low-forking Japanese Red Maple (`鸡爪槭`) with tiered foliage clouds."""
    rng = random.Random(seed)
    bm = bmesh.new()
    _append_organic_tube(
        bm,
        [Vector((0, 0, -0.06)), Vector((0.18, -0.10, height * 0.22)), Vector((-0.08, 0.14, height * 0.42))],
        [0.16, 0.12, 0.085],
        segs=7,
        mat_idx=0,
    )
    fork = Vector((-0.08, 0.14, height * 0.42))
    for i in range(4):
        az = i * 1.57 + rng.uniform(-0.35, 0.35)
        elev = rng.uniform(0.28, 0.68)
        bl = height * rng.uniform(0.42, 0.56)
        p1 = fork + Vector((math.cos(az) * bl * 0.55, math.sin(az) * bl * 0.55, math.sin(elev) * bl * 0.55))
        p2 = fork + Vector((math.cos(az) * bl, math.sin(az) * bl, math.sin(elev) * bl))
        _append_organic_tube(bm, [fork, p1, p2], [0.065, 0.042, 0.022], segs=5, mat_idx=0)
        _append_foliage_card_cluster(bm, p2 + Vector((0, 0, 0.10)), 1.32, rng, mat_idx=1, n_cards=4, flatness=0.28)
        _append_foliage_card_cluster(bm, p1 + Vector((0, 0, 0.25)), 1.10, rng, mat_idx=1, n_cards=3, flatness=0.32)
    _append_foliage_card_cluster(bm, Vector((0, 0, height * 0.88)), 1.25, rng, mat_idx=1, n_cards=4, flatness=0.30)
    return _finalize_tree_mesh(name, bm, [bark_mat, maple_mat], collection=collection, bark_uv_scale=1.1)


def _build_bamboo_clump(name: str, stalk_mat, leaf_mat, seed: int, collection: str = "Forest") -> bpy.types.Object:
    """Slender gently arching segmented bamboo culms w/ natural drooping bamboo leaf fans."""
    rng = random.Random(seed)
    bm = bmesh.new()
    for i in range(8):
        ang = (i / 8.0) * 2.0 * math.pi + rng.uniform(-0.25, 0.25)
        rad = rng.uniform(0.10, 0.48)
        bx, by = math.cos(ang) * rad, math.sin(ang) * rad
        h = rng.uniform(5.8, 8.6)
        lean = rng.uniform(0.32, 0.72)
        lx, ly = math.cos(ang) * lean, math.sin(ang) * lean
        pts = [
            Vector((bx, by, -0.05)),
            Vector((bx + lx * 0.18, by + ly * 0.18, h * 0.34)),
            Vector((bx + lx * 0.55, by + ly * 0.55, h * 0.68)),
            Vector((bx + lx, by + ly, h)),
        ]
        _append_organic_tube(bm, pts, [0.034, 0.030, 0.024, 0.014], segs=6, mat_idx=0)
        for p_idx in (2, 3):
            _append_foliage_card_cluster(bm, pts[p_idx] + Vector((lx * 0.2, ly * 0.2, -0.15)), 1.25, rng, mat_idx=1, n_cards=3, flatness=0.45)
    return _finalize_tree_mesh(name, bm, [stalk_mat, leaf_mat], collection=collection, bark_uv_scale=1.4)


def _build_woodland_shrub(name: str, bark_mat, leaf_mat, seed: int, height: float = 1.45, radius: float = 1.15, collection: str = "Forest") -> bpy.types.Object:
    """Organic multi-stem woodland shrub using alpha-cutout botanical branch cards."""
    rng = random.Random(seed)
    bm = bmesh.new()
    for i in range(6):
        az = (i / 6.0) * 2.0 * math.pi + rng.uniform(-0.3, 0.3)
        elev = rng.uniform(0.45, 0.95)
        slen = height * rng.uniform(0.68, 1.05)
        p0 = Vector((rng.uniform(-0.10, 0.10), rng.uniform(-0.10, 0.10), 0.0))
        p1 = p0 + Vector((math.cos(az) * math.cos(elev) * slen, math.sin(az) * math.cos(elev) * slen, math.sin(elev) * slen))
        _append_organic_tube(bm, [p0, p1], [0.032, 0.012], segs=5, mat_idx=0)
        _append_foliage_card_cluster(bm, p1, 0.92 * (radius / 1.1), rng, mat_idx=1, n_cards=3, flatness=0.52)
    return _finalize_tree_mesh(name, bm, [bark_mat, leaf_mat], collection=collection, bark_uv_scale=1.2)


def _build_fern_shrub(name: str, leaf_mat, seed: int, collection: str = "Forest") -> bpy.types.Object:
    rng = random.Random(seed)
    bm = bmesh.new()
    for i in range(14):
        az = (i / 14.0) * 2.0 * math.pi + rng.uniform(-0.15, 0.15)
        pitch = rng.uniform(0.28, 0.88)
        flen = rng.uniform(0.55, 0.95)
        fwid = flen * 0.28
        v0 = bm.verts.new((0, 0, 0.04))
        v1 = bm.verts.new((fwid * 0.5, flen * 0.42, flen * 0.28))
        v2 = bm.verts.new((0, flen, flen * 0.12))
        v3 = bm.verts.new((-fwid * 0.5, flen * 0.42, flen * 0.28))
        bm.faces.new((v0, v1, v2, v3))
        rot_m = Matrix.Rotation(az, 3, "Z") @ Matrix.Rotation(pitch * 0.25, 3, "X")
        for v in (v0, v1, v2, v3):
            v.co = rot_m @ v.co
    return create_mesh_obj(name, bm, mat=leaf_mat, collection=collection, smooth=False)


def _build_treehouse(mats: dict):
    """
    Detailed NE Ancient Camphor Tree & Octagonal Cedar/Glass Treehouse at (10.2, 19.2):
    - Gnarled twisting multi-branch trunk & canopy built from real branches + leaf sprigs (strictly Z >= 7.2m)
    - Octagonal timber plank deck (Z = 3.85m), joists, knee braces, stilts, railings
    - Cedar & panoramic glass cabin, conical shingle roof, Edison warm string lights, cozy interior
    - Walkable spiral wooden staircase + smooth spiral collider ramp for Three.js game mode!
    """
    col = "Treehouse"
    tx, ty, _ = TREEHOUSE_POS
    dz = TREEHOUSE_DECK_Z

    bark, cedar, walnut, teak, glass, roof_mat, roof_ridge, lantern = (
        mats["bark"], mats["wood_cedar"], mats["wood_walnut"], mats["wood_teak"],
        mats["glass"], mats["roof_slate"], mats["roof_ridge"], mats["warm_lantern"],
    )

    tr_x, tr_y = tx + 0.50, ty + 0.45
    rng = random.Random(777)

    # 1. Gnarled Curving Ancient Camphor Tree with Real Alpha-Cutout Leaf Canopy (Z >= 7.6m!)
    bm_tree = bmesh.new()
    trunk_pts = [
        Vector((tr_x, tr_y, -0.20)),
        Vector((tr_x - 0.12, tr_y + 0.08, 2.2)),
        Vector((tr_x - 0.06, tr_y + 0.04, 4.4)),
        Vector((tr_x + 0.06, tr_y - 0.05, 6.2)),
        Vector((tr_x, tr_y, 7.8)),
    ]
    _append_organic_tube(bm_tree, trunk_pts, [0.85, 0.68, 0.58, 0.52, 0.46], segs=12, mat_idx=0)
    for i in range(6):
        ang = math.radians(i * 60.0 + 15.0)
        p_out = Vector((tr_x + math.cos(ang) * 1.48, tr_y + math.sin(ang) * 1.48, -0.12))
        p_mid = Vector((tr_x + math.cos(ang) * 0.85, tr_y + math.sin(ang) * 0.85, 0.65))
        p_in = Vector((tr_x + math.cos(ang) * 0.35, tr_y + math.sin(ang) * 0.35, 1.55))
        _append_organic_tube(bm_tree, [p_out, p_mid, p_in], [0.22, 0.28, 0.34], segs=7, mat_idx=0)

    for i in range(6):
        az = math.radians(i * 60.0 + 18.0)
        elev = math.radians(40.0 + (i % 2) * 10.0)
        l_len = 5.4 + (i % 3) * 0.5
        p0 = Vector((tr_x, tr_y, 7.8))
        pm = p0 + Vector((math.cos(az) * math.cos(elev) * l_len * 0.5, math.sin(az) * math.cos(elev) * l_len * 0.5, math.sin(elev) * l_len * 0.55 + 0.2))
        p1 = p0 + Vector((math.cos(az) * math.cos(elev) * l_len, math.sin(az) * math.cos(elev) * l_len, math.sin(elev) * l_len))
        _append_organic_tube(bm_tree, [p0, pm, p1], [0.30, 0.21, 0.14], segs=7, mat_idx=0)
        for j in range(3):
            az2 = az + (j - 1) * 0.65 + rng.uniform(-0.2, 0.2)
            p2 = p1 + Vector((math.cos(az2) * 2.1, math.sin(az2) * 2.1, rng.uniform(0.7, 1.6)))
            _append_organic_tube(bm_tree, [p1, p2], [0.14, 0.055], segs=5, mat_idx=0)
            _append_foliage_card_cluster(bm_tree, p2, 1.95, rng, mat_idx=(1 if (i + j) % 2 == 0 else 2), n_cards=4, flatness=0.55)
        _append_foliage_card_cluster(bm_tree, p1 + Vector((0, 0, 0.55)), 2.05, rng, mat_idx=1, n_cards=4, flatness=0.58)
    for k in range(7):
        cp = Vector((tr_x + rng.uniform(-2.2, 2.2), tr_y + rng.uniform(-2.2, 2.2), rng.uniform(11.4, 14.4)))
        _append_foliage_card_cluster(bm_tree, cp, 2.10, rng, mat_idx=(1 if k % 2 == 0 else 2), n_cards=4, flatness=0.50)

    _finalize_tree_mesh("Treehouse_AncientTree", bm_tree, [bark, mats["foliage_camphor"], mats["foliage_zelkova"]], collection=col, bark_uv_scale=0.8)

    # 2. Octagonal Cedar-Plank Deck (Z = 3.85m, radius 3.15m) + Stilts + Knee Braces
    bm_deck = bmesh.new()
    bmesh.ops.create_cone(bm_deck, cap_ends=True, cap_tris=False, segments=8, radius1=3.15, radius2=3.15, depth=0.18)
    deck = create_mesh_obj("Treehouse_Deck", bm_deck, mat=teak, collection=col, uv_scale=0.8)
    deck.location = Vector((tx, ty, dz - 0.06))
    deck.rotation_euler = (0.0, 0.0, math.radians(22.5))

    for i in range(4):
        ang = math.radians(i * 90.0 + 45.0)
        sx, sy = tx + math.cos(ang) * 2.55, ty + math.sin(ang) * 2.55
        add_cylinder(f"Treehouse_Stilt_{i}", (sx, sy, dz * 0.5 - 0.05), 0.11, dz - 0.05, mat=walnut, collection=col, segments=10)
        bx, by = tx + math.cos(ang) * 1.40, ty + math.sin(ang) * 1.40
        brace = add_box(f"Treehouse_Brace_{i}", (bx, by, dz - 0.85), (0.14, 1.90, 0.14), mat=walnut, collection=col)
        brace.rotation_euler = (math.radians(40.0), 0.0, ang - math.radians(90.0))

    # Wrap-around Child/Night-Safe Balcony Railing w/ Laminated Safety Glass + Dense Vertical Balusters (<= 10cm gap!)
    rail_r = 3.00
    bm_deck_bals = bmesh.new()
    for i in range(8):
        ang1, ang2 = math.radians(i * 45.0 + 22.5), math.radians(((i + 1) % 8) * 45.0 + 22.5)
        x1, y1 = tx + rail_r * math.cos(ang1), ty + rail_r * math.sin(ang1)
        x2, y2 = tx + rail_r * math.cos(ang2), ty + rail_r * math.sin(ang2)
        add_cylinder(f"Treehouse_RailPost_{i}", (x1, y1, dz + 0.56), 0.048, 1.12, mat=walnut, collection=col, segments=8)
        if i == 5:
            continue
        mx, my = 0.5 * (x1 + x2), 0.5 * (y1 + y2)
        seg_len = math.hypot(x2 - x1, y2 - y1)
        seg_ang = math.degrees(math.atan2(y2 - y1, x2 - x1))
        add_box(f"Treehouse_TopRail_{i}", (mx, my, dz + 1.12), (seg_len, 0.075, 0.06), mat=walnut, collection=col, rot_z_deg=seg_ang)
        add_box(f"Treehouse_BotRail_{i}", (mx, my, dz + 0.08), (seg_len, 0.055, 0.05), mat=mats["bronze_frame"], collection=col, rot_z_deg=seg_ang)
        add_box(f"Treehouse_BalGlass_{i}", (mx, my, dz + 0.60), (seg_len - 0.08, 0.02, 0.96), mat=glass, collection=col, rot_z_deg=seg_ang)
        n_pickets = max(8, int(seg_len / 0.11))
        for pi in range(1, n_pickets):
            pf = pi / n_pickets
            bx_p = x1 + (x2 - x1) * pf
            by_p = y1 + (y2 - y1) * pf
            append_bm_box(bm_deck_bals, (bx_p, by_p, dz + 0.59), (0.022, 0.022, 0.98))
    create_mesh_obj("Treehouse_DeckBalusters", bm_deck_bals, mat=mats["bronze_frame"], collection=col, smooth=False)

    # 3. Cozy Octagonal Cedar & Glass Cabin + Conical Shingled Roof + Edison String Lights
    cab_r, cab_h = 2.10, 2.58
    for i in range(8):
        ang1, ang2 = math.radians(i * 45.0 + 22.5), math.radians(((i + 1) % 8) * 45.0 + 22.5)
        x1, y1 = tx + cab_r * math.cos(ang1), ty + cab_r * math.sin(ang1)
        x2, y2 = tx + cab_r * math.cos(ang2), ty + cab_r * math.sin(ang2)
        mx, my = 0.5 * (x1 + x2), 0.5 * (y1 + y2)
        seg_len = math.hypot(x2 - x1, y2 - y1)
        seg_ang = math.degrees(math.atan2(y2 - y1, x2 - x1))

        add_box(f"Treehouse_CabPost_{i}", (x1, y1, dz + cab_h * 0.5), (0.12, 0.12, cab_h), mat=walnut, collection=col, rot_z_deg=math.degrees(ang1))
        if i == 5:
            add_box(f"Treehouse_DoorHeader_{i}", (mx, my, dz + cab_h - 0.18), (seg_len, 0.12, 0.36), mat=cedar, collection=col, rot_z_deg=seg_ang)
        elif i in (3, 4, 6, 7):
            add_box(f"Treehouse_Sill_{i}", (mx, my, dz + 0.15), (seg_len, 0.12, 0.30), mat=cedar, collection=col, rot_z_deg=seg_ang)
            add_box(f"Treehouse_Glass_{i}", (mx, my, dz + 1.40), (seg_len - 0.08, 0.025, 2.10), mat=glass, collection=col, rot_z_deg=seg_ang)
            add_box(f"Treehouse_Header_{i}", (mx, my, dz + cab_h - 0.10), (seg_len, 0.12, 0.20), mat=cedar, collection=col, rot_z_deg=seg_ang)
        else:
            add_box(f"Treehouse_WallBot_{i}", (mx, my, dz + 0.45), (seg_len, 0.12, 0.90), mat=cedar, collection=col, rot_z_deg=seg_ang)
            add_box(f"Treehouse_Glass_{i}", (mx, my, dz + 1.50), (seg_len - 0.10, 0.025, 1.15), mat=glass, collection=col, rot_z_deg=seg_ang)
            add_box(f"Treehouse_WallTop_{i}", (mx, my, dz + cab_h - 0.22), (seg_len, 0.12, 0.44), mat=cedar, collection=col, rot_z_deg=seg_ang)

    bm_roof = bmesh.new()
    bmesh.ops.create_cone(bm_roof, cap_ends=True, cap_tris=False, segments=8, radius1=2.95, radius2=0.16, depth=1.62)
    tr_roof = create_mesh_obj("Treehouse_Roof", bm_roof, mat=roof_mat, collection=col, uv_scale=1.1)
    tr_roof.location = Vector((tx, ty, dz + cab_h + 0.68))
    tr_roof.rotation_euler = (0.0, 0.0, math.radians(22.5))
    add_cylinder("Treehouse_Finial", (tx, ty, dz + cab_h + 1.56), 0.10, 0.30, mat=roof_ridge, collection=col, segments=8)

    # Simple Minimalist Forest Study Interior (Walnut Desk, Chair, Desk Lamp, Open 3-Tier Bookcase w/ Books, Rug & Lantern)
    # Positioned cleanly around the ancient trunk (tx+0.50, ty+0.45) leaving South entry door (i=5) 100% open!
    add_box("Treehouse_StudyRug", (tx - 0.55, ty - 0.15, dz + 0.015), (1.70, 1.55, 0.02), mat=mats["fabric_sage"], collection=col, rot_z_deg=0.0)
    # Minimalist Walnut Writing Desk facing the panoramic West woodland window
    add_box("Treehouse_DeskTop", (tx - 1.25, ty + 0.05, dz + 0.74), (0.62, 1.40, 0.055), mat=walnut, collection=col, bevel=0.012)
    for dlx, dly in ((-1.48, -0.56), (-1.48, 0.66), (-1.02, -0.56), (-1.02, 0.66)):
        add_cylinder(f"Treehouse_DeskLeg_{dlx:.2f}_{dly:.2f}", (tx + dlx, ty + dly, dz + 0.36), 0.024, 0.72, mat=walnut, collection=col, segments=8)
    # Open Reading Book & Warm Brass Desk Lamp on Desk
    add_box("Treehouse_BookOpen", (tx - 1.22, ty + 0.02, dz + 0.785), (0.28, 0.38, 0.025), mat=mats["fabric_linen"], collection=col)
    add_cylinder("Treehouse_LampBase", (tx - 1.32, ty + 0.50, dz + 0.79), 0.075, 0.03, mat=mats["brass_handle"], collection=col, segments=12)
    add_cylinder("Treehouse_LampStem", (tx - 1.32, ty + 0.50, dz + 0.96), 0.014, 0.32, mat=mats["brass_handle"], collection=col, segments=8)
    add_cylinder("Treehouse_LampShade", (tx - 1.28, ty + 0.48, dz + 1.12), 0.11, 0.14, mat=lantern, collection=col, segments=14)
    # Simple Study Chair tucked comfortably facing West desk (completely clear of trunk & entry door!)
    add_box("Treehouse_ChairSeat", (tx - 0.55, ty - 0.05, dz + 0.44), (0.46, 0.46, 0.055), mat=mats["fabric_linen"], collection=col, bevel=0.015)
    add_box("Treehouse_ChairBack", (tx - 0.34, ty - 0.05, dz + 0.78), (0.05, 0.44, 0.22), mat=walnut, collection=col, bevel=0.01)
    for cby in (-0.22, 0.12):
        add_cylinder(f"Treehouse_ChairPost_{cby:.2f}", (tx - 0.34, ty + cby, dz + 0.61), 0.018, 0.34, mat=walnut, collection=col, segments=8)
    for clx, cly in ((-0.74, -0.24), (-0.74, 0.14), (-0.36, -0.24), (-0.36, 0.14)):
        add_cylinder(f"Treehouse_ChairLeg_{clx:.2f}_{cly:.2f}", (tx + clx, ty + cly, dz + 0.21), 0.02, 0.42, mat=walnut, collection=col, segments=8)
    # Open 3-Tier Walnut Bookcase neatly placed along East wall (tx+1.45, ty-0.25) with visible standing books!
    bx_s, by_s = tx + 1.42, ty - 0.35
    for sy_side in (by_s - 0.52, by_s + 0.52):
        add_box(f"Treehouse_ShelfSide_{sy_side:.2f}", (bx_s, sy_side, dz + 0.62), (0.30, 0.04, 1.24), mat=walnut, collection=col)
    for s_idx, sz_h in enumerate((0.06, 0.44, 0.82, 1.22)):
        add_box(f"Treehouse_ShelfPlank_{s_idx}", (bx_s, by_s, dz + sz_h), (0.30, 1.04, 0.035), mat=walnut, collection=col)
    for row_z in (dz + 0.58, dz + 0.96):
        for bi, (dy_b, bm_k) in enumerate(((-0.34, "book_red"), (-0.12, "book_blue"), (0.12, "book_ochre"), (0.34, "book_red"))):
            add_box(f"Treehouse_Books_{row_z:.2f}_{bi}", (bx_s - 0.02, by_s + dy_b, row_z), (0.20, 0.16, 0.24), mat=mats[bm_k], collection=col)
    add_cylinder("Treehouse_Lantern", (tx - 0.15, ty - 0.15, dz + 2.15), 0.20, 0.30, mat=lantern, collection=col, segments=14)
    # 12 Warm Edison String Bulbs around Eaves
    for i in range(12):
        ang = math.radians(i * 30.0)
        lx, ly = tx + 2.62 * math.cos(ang), ty + 2.62 * math.sin(ang)
        add_cylinder(f"Treehouse_EaveBulb_{i}", (lx, ly, dz + cab_h - 0.06), 0.06, 0.11, mat=lantern, collection=col, segments=8)

    # 4. Private 2F-Only Treehouse Entry Landing (ZERO ground staircase — accessible exclusively via locked 2F Canopy Skybridge!)
    land_x0, land_x1 = tx - 0.90, tx + 0.90  # [10.30, 12.10]
    land_y0, land_y1 = ty - 4.40, ty - 2.75  # [17.40, 19.05]
    add_box("Treehouse_StairLanding", (0.5 * (land_x0 + land_x1), 0.5 * (land_y0 + land_y1), dz - 0.06), (land_x1 - land_x0, land_y1 - land_y0, 0.16), mat=teak, collection=col, bevel=0.01)
    # Corner support stilts + fully enclosed laminated glass & dense <=10cm bronze picket railings (West, East & South flanks; South center gateway X=10.55..11.85 connects to Canopy Skybridge)
    for px_l in (land_x0 + 0.10, land_x1 - 0.10):
        add_cylinder(f"Treehouse_LandPost_{px_l:.1f}", (px_l, land_y0 + 0.10, dz * 0.5 - 0.05), 0.09, dz - 0.05, mat=walnut, collection=col, segments=10)
        add_cylinder(f"Treehouse_LandRailPost_{px_l:.1f}", (px_l, land_y0 + 0.10, dz + 0.56), 0.048, 1.12, mat=walnut, collection=col, segments=8)
    add_box_bounds("Treehouse_LandRailS_W", land_x0, 10.56, land_y0 + 0.045, land_y0 + 0.115, dz + 1.07, dz + 1.13, mat=walnut, collection=col)
    add_box_bounds("Treehouse_LandRailS_E", 11.84, land_x1, land_y0 + 0.045, land_y0 + 0.115, dz + 1.07, dz + 1.13, mat=walnut, collection=col)
    add_box("Treehouse_LandRailW", (land_x0 + 0.08, 0.5 * (land_y0 + land_y1), dz + 1.10), (0.075, land_y1 - land_y0, 0.06), mat=walnut, collection=col)
    add_box("Treehouse_LandRailE", (land_x1 - 0.08, 0.5 * (land_y0 + land_y1), dz + 1.10), (0.075, land_y1 - land_y0, 0.06), mat=walnut, collection=col)
    add_box("Treehouse_LandGlassW", (land_x0 + 0.08, 0.5 * (land_y0 + land_y1), dz + 0.58), (0.02, land_y1 - land_y0 - 0.08, 0.96), mat=glass, collection=col)
    add_box("Treehouse_LandGlassE", (land_x1 - 0.08, 0.5 * (land_y0 + land_y1), dz + 0.58), (0.02, land_y1 - land_y0 - 0.08, 0.96), mat=glass, collection=col)

    bm_land_bals = bmesh.new()
    for lx_s in (land_x0 + 0.08, land_x1 - 0.08):
        for bi in range(14):
            by_s = land_y0 + 0.16 + (land_y1 - land_y0 - 0.24) * (bi / 13.0)
            append_bm_box(bm_land_bals, (lx_s, by_s, dz + 0.58), (0.022, 0.022, 1.00))
    create_mesh_obj("Treehouse_LandingBalusters", bm_land_bals, mat=mats["bronze_frame"], collection=col, smooth=False)


def _is_clear_zone(x: float, y: float) -> bool:
    # Keep distant north rural road corridor (Y in [81.5, 87.5]) clear!
    if 79.8 < y < 89.2:
        return False
    if y <= -14.5:
        return False
    # Parking & carport zone + long 67m wooded branch driveway corridor
    if -32.2 <= x <= -12.8 and -2.2 <= y <= 20.0:
        return False
    if -21.0 <= x <= -12.8 and 20.0 <= y <= 81.8:
        return False
    # Road Junction Signature Stone Monolith & Entrance Piers breathing ring
    ex_st, ey_st, _ = ENTRANCE_STELE_POS
    if math.hypot(x - ex_st, y - ey_st) < 4.2 or math.hypot(x - (-20.1), y - 80.5) < 2.6:
        return False
    # Artificial lake, octagonal pavilion & waterfall overlook loop
    if -29.2 <= x <= -13.8 and -15.5 <= y <= 1.5:
        return False
    # House footprint, open south courtyard & continuous East Garden Path
    if -15.5 <= x <= 18.2 and -16.0 <= y <= 18.2:
        return False
    # Keep East Zen Dry-Landscape Moss Court, Study Bamboo Fountain, Woodland Trail & Forest Tea Deck clear!
    if 15.0 <= x <= 26.6 and -2.8 <= y <= 12.6:
        return False
    # Generous 7.2m visual breathing ring around Treehouse so the treehouse stands crystal-clear!
    if math.hypot(x - TREEHOUSE_POS[0], y - TREEHOUSE_POS[1]) < 7.2:
        return False
    if 7.2 <= x <= 18.0 and 14.5 <= y <= 23.5:
        return False
    return True


def _build_courtyard_cherry_tree(mats: dict):
    """Build a grand, towering late-cherry tree (`高大晚樱树`, ~10.8m) at the courtyard landmark."""
    rng = random.Random(2028)
    bm = bmesh.new()
    height = 10.8
    spread = 3.55
    r_base = 0.34

    p0 = Vector((0.0, 0.0, -0.05))
    p1 = Vector((0.16, -0.08, height * 0.10))
    p2 = Vector((-0.08, 0.14, height * 0.21))
    p_fork = Vector((0.08, 0.06, 3.15))
    _append_organic_tube(bm, [p0, p1, p2, p_fork], [r_base * 1.32, r_base * 0.94, r_base * 0.78, r_base * 0.64], segs=10, mat_idx=0)

    for ri in range(5):
        ra = ri * (2.0 * math.pi / 5.0) + rng.uniform(-0.22, 0.22)
        rp0 = Vector((math.cos(ra) * 0.58, math.sin(ra) * 0.58, -0.02))
        rp1 = Vector((math.cos(ra) * 0.18, math.sin(ra) * 0.18, 0.58))
        _append_organic_tube(bm, [rp0, rp1], [0.115, 0.065], segs=6, mat_idx=0)

    for i in range(7):
        az = (i / 7.0) * 2.0 * math.pi + rng.uniform(-0.20, 0.20)
        elev = rng.uniform(0.64, 0.96)
        l_len = spread * rng.uniform(0.84, 1.08)
        d1 = Vector((math.cos(az) * math.cos(elev), math.sin(az) * math.cos(elev), math.sin(elev)))
        mid1 = p_fork + d1 * (l_len * 0.55) + Vector((0, 0, 0.42))
        p_limb = p_fork + d1 * l_len + Vector((0, 0, 0.95))
        _append_organic_tube(bm, [p_fork, mid1, p_limb], [0.175, 0.115, 0.058], segs=7, mat_idx=0)

        for j in range(2):
            az2 = az + (0.56 if j == 0 else -0.56) + rng.uniform(-0.18, 0.18)
            elev2 = rng.uniform(0.38, 0.84)
            d2 = Vector((math.cos(az2) * math.cos(elev2), math.sin(az2) * math.cos(elev2), math.sin(elev2)))
            p_sub = p_limb + d2 * rng.uniform(1.30, 1.85)
            _append_organic_tube(bm, [p_limb, p_sub], [0.058, 0.022], segs=5, mat_idx=0)
            _append_foliage_card_cluster(bm, p_sub, 1.65, rng, mat_idx=(1 if (i + j) % 2 == 0 else 2), n_cards=4, flatness=0.52)

        _append_foliage_card_cluster(bm, p_limb + Vector((0, 0, 0.28)), 1.82, rng, mat_idx=(1 if i % 2 == 0 else 2), n_cards=4, flatness=0.55)

    for k in range(8):
        ang_top = (k / 8.0) * 2.0 * math.pi + 0.25
        rad_top = rng.uniform(0.42, 1.75)
        top_c = Vector((math.cos(ang_top) * rad_top, math.sin(ang_top) * rad_top, rng.uniform(7.8, 10.6)))
        _append_foliage_card_cluster(bm, top_c, 1.78, rng, mat_idx=(1 if k % 2 == 0 else 2), n_cards=4, flatness=0.46)

    cherry_obj = _finalize_tree_mesh(
        "Courtyard_CherryTree",
        bm,
        [mats["bark_cherry"], mats["foliage_cherry"], mats["foliage_cherry_deep"]],
        collection="Courtyard_Bridge",
        bark_uv_scale=1.1,
    )
    cherry_obj.location = Vector((CHERRY_TREE_POS[0], CHERRY_TREE_POS[1], 0.08))


def _append_wisteria_raceme_card(bm: bmesh.types.BMesh, top_pos: Vector, width: float, drop: float, yaw: float, mat_idx: int):
    """Add crossed vertical alpha-cutout hanging wisteria raceme cards dropping below `top_pos`."""
    uv_layer = bm.loops.layers.uv.verify()
    for cross_off in (0.0, math.pi * 0.52):
        rot_m = Matrix.Rotation(yaw + cross_off, 3, "Z")
        corners = (
            (Vector((-0.5 * width, 0.0, 0.04)), 0.0, 1.0),
            (Vector((0.5 * width, 0.0, 0.04)), 1.0, 1.0),
            (Vector((0.5 * width, 0.0, -drop)), 1.0, 0.0),
            (Vector((-0.5 * width, 0.0, -drop)), 0.0, 0.0),
        )
        verts = [(bm.verts.new(top_pos + (rot_m @ pt)), u, v) for pt, u, v in corners]
        f = bm.faces.new(tuple(vr[0] for vr in verts))
        f.material_index = mat_idx
        f.smooth = True
        for loop, (_, u, v) in zip(f.loops, corners):
            loop[uv_layer].uv = (u, v)


def _build_east_arbor_wisteria(mats: dict):
    """Cover the east tea pavilion (`EastForest_Arbor`) with woody wisteria vines, leaves & cascading blossoms."""
    rng = random.Random(2029)
    col = "Courtyard_Bridge"
    arbor_z = 2.68

    bm_vine = bmesh.new()
    # 3 mature wisteria trunks climbing NW, SE & NE arbor posts and weaving across cedar slats
    climbers = (
        ((24.84, 3.40), (24.65, 3.25), (22.6, 1.4)),
        ((24.84, -0.78), (24.65, -0.65), (22.8, 1.1)),
        ((20.42, 3.38), (20.55, 3.25), (23.4, 2.2)),
    )
    for idx, ((rx, ry), (px, py), (tx, ty)) in enumerate(climbers):
        pts = [Vector((rx, ry, 0.02))]
        rads = [0.072]
        for st in range(1, 7):
            frac = st / 6.0
            ang = frac * math.pi * 2.5 + idx * 1.4
            pts.append(Vector((px + math.cos(ang) * 0.085, py + math.sin(ang) * 0.085, 0.14 + frac * (arbor_z + 0.06))))
            rads.append(0.062 - 0.022 * frac)
        mid_top = Vector((0.5 * (px + tx) + rng.uniform(-0.3, 0.3), 0.5 * (py + ty) + rng.uniform(-0.3, 0.3), arbor_z + 0.18))
        end_top = Vector((tx, ty, arbor_z + 0.14))
        pts.extend([mid_top, end_top])
        rads.extend([0.032, 0.018])
        _append_organic_tube(bm_vine, pts, rads, segs=6, mat_idx=0)
    create_mesh_obj("EastArbor_Wisteria_Vines", bm_vine, mat=mats["wisteria_vine"], collection=col, smooth=True, uv_scale=1.2)

    bm_leaf = bmesh.new()
    for lx in (21.1, 22.0, 22.8, 23.6, 24.4):
        for ly in (-0.4, 0.45, 1.35, 2.25, 3.05):
            if lx < 22.3 and ly < 2.1:
                continue
            _append_foliage_card_cluster(
                bm_leaf,
                Vector((lx + rng.uniform(-0.18, 0.18), ly + rng.uniform(-0.18, 0.18), arbor_z + rng.uniform(0.14, 0.28))),
                rng.uniform(0.95, 1.25),
                rng,
                mat_idx=0,
                n_cards=3,
                flatness=0.18,
            )
    _finalize_tree_mesh("EastArbor_Wisteria_Canopy", bm_leaf, [mats["foliage_wisteria_leaf"]], collection=col)

    bm_blos = bmesh.new()
    eave_spots = []
    for k in range(11):
        vy = -0.48 + 3.68 * (k / 10.0)
        eave_spots.append((22.40 + rng.uniform(-0.12, 0.14), vy, rng.uniform(0.82, 1.15)))
        eave_spots.append((24.64 + rng.uniform(-0.12, 0.08), vy, rng.uniform(0.75, 1.10)))
    for k in range(9):
        vx_n = 20.65 + 3.90 * (k / 8.0)
        eave_spots.append((vx_n, 3.24 + rng.uniform(-0.12, 0.12), rng.uniform(0.78, 1.12)))
    for k in range(6):
        vx_s = 22.50 + 2.05 * (k / 5.0)
        eave_spots.append((vx_s, -0.62 + rng.uniform(-0.10, 0.10), rng.uniform(0.72, 1.04)))
    for k in range(10):
        eave_spots.append((rng.uniform(22.65, 24.40), rng.uniform(-0.20, 2.90), rng.uniform(0.45, 0.68)))

    for idx, (bx, by, drop) in enumerate(eave_spots):
        _append_wisteria_raceme_card(bm_blos, Vector((bx, by, arbor_z + 0.08)), rng.uniform(0.54, 0.76), drop, rng.uniform(0, math.pi), mat_idx=idx % 2)
    _finalize_tree_mesh("EastArbor_Wisteria_Blossoms", bm_blos, [mats["foliage_wisteria"], mats["foliage_wisteria_deep"]], collection=col)


def build_treehouse_and_forest(mats: dict):
    _build_treehouse(mats)
    _build_courtyard_cherry_tree(mats)
    _build_east_arbor_wisteria(mats)

    # Create 9 Rich Organic Alpha-Cutout Tree & Woodland Shrub Archetypes (stashed at Z=-50)
    archetypes = {
        "broadleaf_a": _build_broadleaf_tree("Src_Tree_Camphor", mats["bark"], mats["foliage_camphor"], mats["foliage_zelkova"], seed=11, height=11.0, spread=3.8, fork_ratio=0.48, n_limbs=5, card_scale=1.72),
        "broadleaf_b": _build_broadleaf_tree("Src_Tree_Zelkova", mats["bark"], mats["foliage_zelkova"], mats["foliage_camphor"], seed=29, height=11.6, spread=3.3, fork_ratio=0.56, n_limbs=5, card_scale=1.62),
        "birch":       _build_broadleaf_tree("Src_Tree_Birch", mats["bark_birch"], mats["foliage_birch"], mats["foliage_zelkova"], seed=37, height=9.6, spread=2.9, fork_ratio=0.46, n_limbs=4, card_scale=1.42, twin_stem=True),
        "pine":        _build_pine_tree("Src_Tree_Pine", mats["bark"], mats["foliage_pine"], seed=47, height=13.8, sculpted=False),
        "pine_sculpt": _build_pine_tree("Src_Tree_PineSculpt", mats["bark"], mats["foliage_pine"], seed=61, height=12.4, sculpted=True),
        "maple":       _build_maple_tree("Src_Tree_Maple", mats["bark"], mats["foliage_maple"], seed=73, height=4.2),
        "bamboo":      _build_bamboo_clump("Src_Bamboo_Clump", mats["bamboo_green"], mats["foliage_bamboo"], seed=89),
        "fern":        _build_fern_shrub("Src_Fern_Cluster", mats["leaf_deep"], seed=103),
        "shrub_deep":  _build_woodland_shrub("Src_Shrub_Deep", mats["bark"], mats["foliage_camphor"], seed=131, height=1.55, radius=1.20),
        "shrub_fresh": _build_woodland_shrub("Src_Shrub_Fresh", mats["bark"], mats["foliage_zelkova"], seed=149, height=1.25, radius=1.05),
    }
    for obj in archetypes.values():
        obj.location = Vector((0, 0, -50))

    rng = random.Random(2026)

    # 1. Well-Spaced Tall Stately Natural Woodland Borders (West, East, Doubled 67m Deep Secluded North Forest & Distant Back Hillside)
    placed_xy = []
    count = 0
    for _ in range(920):
        zone = rng.choices(
            ["west", "east", "north_secluded", "north_west_secluded", "north_backdrop"],
            weights=[16, 16, 38, 18, 12],
        )[0]
        if zone == "west":
            x, y = rng.uniform(-64.0, -30.5), rng.uniform(-14.0, 79.0)
        elif zone == "east":
            x, y = rng.uniform(18.5, 64.0), rng.uniform(-14.0, 79.0)
        elif zone == "north_secluded":
            x, y = rng.uniform(-12.5, 58.0), rng.uniform(18.5, 79.2)
        elif zone == "north_west_secluded":
            x, y = rng.uniform(-62.0, -21.2), rng.uniform(20.5, 79.2)
        else:
            x, y = rng.uniform(-64.0, 64.0), rng.uniform(89.5, 111.0)

        if not _is_clear_zone(x, y):
            continue
        if any((x - px) ** 2 + (y - py) ** 2 < 17.5 for px, py in placed_xy):
            continue
        z = terrain_height_at(x, y)
        if z < -0.1:
            continue

        kind = rng.choices(
            ["broadleaf_a", "broadleaf_b", "birch", "pine", "pine_sculpt", "maple", "bamboo", "fern"],
            weights=[26, 22, 14, 18, 10, 4, 4, 2],
        )[0]
        if kind in ("broadleaf_a", "broadleaf_b", "pine", "pine_sculpt", "birch"):
            sc = rng.uniform(0.76, 1.34)
        elif kind == "fern":
            sc = rng.uniform(0.95, 1.40)
        else:
            sc = rng.uniform(0.86, 1.18)
        inst = instantiate_mesh(
            f"Forest_{kind}_{count}",
            archetypes[kind],
            (x, y, z - 0.08),
            rot_z_deg=rng.uniform(0, 360),
            scale=(sc, sc * rng.uniform(0.92, 1.08), sc * rng.uniform(0.92, 1.16)),
            collection="Forest",
        )
        if kind not in ("fern", "bamboo"):
            inst.rotation_euler.x = rng.uniform(-0.055, 0.055)
            inst.rotation_euler.y = rng.uniform(-0.055, 0.055)
        placed_xy.append((x, y))
        count += 1

    # 1b. Woodland Understory Shrubs & Bushes (natural forest floor layer filling the 67m north woodland!)
    shrub_count = 0
    for _ in range(280):
        zone = rng.choices(["west", "east", "north_secluded", "north_west_secluded"], weights=[18, 18, 42, 22])[0]
        if zone == "west":
            sx, sy = rng.uniform(-56.0, -30.5), rng.uniform(-13.5, 78.5)
        elif zone == "east":
            sx, sy = rng.uniform(18.5, 56.0), rng.uniform(-13.5, 78.5)
        elif zone == "north_secluded":
            sx, sy = rng.uniform(-12.5, 50.0), rng.uniform(18.5, 78.8)
        else:
            sx, sy = rng.uniform(-54.0, -21.2), rng.uniform(20.5, 78.8)
        if not _is_clear_zone(sx, sy):
            continue
        sz = terrain_height_at(sx, sy)
        if sz < -0.1:
            continue
        skind = "shrub_deep" if shrub_count % 2 == 0 else "shrub_fresh"
        ssc = rng.uniform(0.85, 1.35)
        instantiate_mesh(
            f"Woodland_Shrub_{shrub_count}",
            archetypes[skind],
            (sx, sy, sz - 0.04),
            rot_z_deg=rng.uniform(0, 360),
            scale=(ssc, ssc, ssc * rng.uniform(0.85, 1.18)),
            collection="Forest",
        )
        shrub_count += 1
        if shrub_count >= 145:
            break

    # 2. Curated Tall Stately Framing Trees + Courtyard Bonsai Maples & Accent Bamboo/Ferns
    curated = [
        # Courtyard twin bonsai maples (graceful & well-proportioned on rock islands)
        ("maple", -4.4, -5.8, 0.56),
        ("maple", 4.4, -5.8, 0.56),
        ("fern", -5.0, -5.5, 1.05),
        ("fern", 5.0, -5.5, 1.05),
        ("fern", -13.8, -6.5, 1.20),
        ("fern", -13.5, -11.8, 1.25),
        ("fern", 13.6, -12.0, 1.20),
        ("bamboo", -13.5, 16.2, 1.05),
        ("bamboo", -13.5, 17.6, 1.10),
        ("bamboo", -10.8, 79.0, 0.96),   # Bamboo & Maple framing the relocated Road Junction Entrance Stele!
        ("maple", -11.4, 77.6, 0.86),
        ("maple", -21.2, 79.4, 0.88),
        ("bamboo", -21.6, 77.8, 0.95),
        ("bamboo", 15.8, 13.8, 1.05),
        ("bamboo", 15.8, 11.4, 1.00),
        ("bamboo", 16.85, 3.55, 1.02),  # Framing Study Zen Bamboo Fountain cleanly behind stepping stones!
        ("bamboo", 15.65, 3.40, 0.92),
        ("bamboo", 21.6, 6.2, 1.08),   # East Zen Dry-Landscape Bamboo Screen
        ("bamboo", 21.8, 9.5, 1.04),
        ("bamboo", 21.4, 12.2, 1.06),
        ("bamboo", 17.2, 13.0, 0.98),
        ("bamboo", 25.5, 4.2, 1.06),   # Bamboo framing Forest Tea Deck
        ("bamboo", 25.4, -1.4, 1.02),
        ("maple", -29.8, 5.2, 0.92),
        ("maple", 19.6, 12.2, 0.82),   # Accent Maple framing North corner of Zen Dry Court
        ("maple", 25.6, 3.8, 0.88),    # Canopy Maple beside Forest Tea Deck
        ("maple", 18.6, -3.4, 0.84),   # East Woodland Stroll Loop Maple
        ("maple", -6.0, -4.4, 0.54),   # Accent maple on open SW lawn clear of West Mirror Reflecting Pool!
        ("fern", 20.0, 3.7, 1.15),
        ("fern", 20.2, -1.2, 1.15),
        ("fern", 18.2, 3.5, 1.10),
        ("fern", 17.6, -2.6, 1.15),
        ("fern", 21.6, 4.6, 1.10),
        ("fern", 5.8, 2.2, 1.05),      # Framing Courtyard Late-Cherry Tree!
        ("fern", -12.8, -12.4, 1.10),  # Framing Lakeside Bench!
        # Stately tall framing trees spaced cleanly outside the house, paths, East Zen Court, Forest Tea Deck, and treehouse sightlines!
        ("broadleaf_a", -32.6, -9.5, 1.16),
        ("birch", -32.8, -1.5, 1.15),
        ("pine_sculpt", -33.4, 6.5, 1.16),
        ("broadleaf_b", -33.5, 15.0, 1.12),
        ("broadleaf_b", -25.0, 21.5, 1.15),
        ("pine", -12.0, 21.5, 1.12),
        ("birch", -4.5, 21.2, 1.10),
        ("pine_sculpt", 2.0, 22.8, 1.12),
        ("broadleaf_a", 23.8, 22.0, 1.16),
        ("birch", 25.8, 13.5, 1.12),
        ("broadleaf_a", 27.6, 2.8, 1.15),
        ("pine_sculpt", 24.8, -5.8, 1.15),
        ("pine", 23.6, -11.5, 1.14),
        ("broadleaf_b", -34.5, -12.5, 1.16),
    ]
    for idx, (kind, cx, cy, sc) in enumerate(curated):
        cz = 0.24 if (abs(cx) == 4.4 and cy == -5.8) else terrain_height_at(cx, cy) - 0.06
        instantiate_mesh(f"BorderAccent_{idx}_{kind}", archetypes[kind], (cx, cy, cz), rot_z_deg=idx * 53.0, scale=(sc, sc, sc), collection="Forest")

    # 3. Distant South Far-Shore Wooded Mountain Horizon (moved 5x south to match widened lake!)
    for i in range(58):
        fx = -255.0 + i * 8.95 + rng.uniform(-2.8, 2.8)
        fy = rng.uniform(-314.0, -284.0)
        kind = "pine" if i % 2 == 0 else ("broadleaf_a" if i % 3 == 0 else "broadleaf_b")
        sc = rng.uniform(1.8, 2.9)
        fz = 5.5 + 2.5 * math.sin(fx * 0.025)
        instantiate_mesh(f"FarShore_Tree_{i}", archetypes[kind], (fx, fy, fz), rot_z_deg=rng.uniform(0, 360), scale=(sc, sc, sc), collection="Forest")
