"""
v2 Botanical Branching Trees & Foliage (NO SPHERE/BLOB TREES!) + Detailed Ancient Treehouse:
- Recursive branching 3D trunks, limbs, and twigs with Bark PBR texture
- Hundreds of individually angled 3D leaf-cluster sprigs (diamond/lanceolate leaf geometry
  with botanical Subsurface Translucency) for Broadleaf Camphor, Layered Pine Boughs,
  Delicate Red Japanese Maple, Segmented Bamboo Culms w/ Leaf Sprays, and Ground Ferns!
- Detailed NE Ancient Treehouse: twisting camphor trunk, octagonal cedar-plank deck w/ joists,
  wood-shingle conical roof, slatted wood cabin & panoramic windows, warm Edison string lights,
  walkable spiral wooden staircase + smooth spiral ramp collider for Three.js FPS climbing!
"""
import math
import random
import bpy
import bmesh
from mathutils import Vector, Matrix

from config import TREEHOUSE_POS, TREEHOUSE_DECK_Z
from terrain_water import terrain_height_at
from mesh_utils import create_mesh_obj, add_box, add_box_bounds, add_cylinder, instantiate_mesh


def _append_tapered_branch(bm: bmesh.types.BMesh, p0: Vector, p1: Vector, r0: float, r1: float, segs: int = 7, mat_idx: int = 0):
    vec = p1 - p0
    length = vec.length
    if length < 1e-4:
        return
    res = bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r0, radius2=r1, depth=length
    )
    rot_m = vec.normalized().to_track_quat("Z", "Y").to_matrix()
    bmesh.ops.rotate(bm, cent=Vector((0, 0, 0)), matrix=rot_m, verts=res["verts"])
    bmesh.ops.translate(bm, vec=0.5 * (p0 + p1), verts=res["verts"])
    for v in res["verts"]:
        for f in v.link_faces:
            f.material_index = mat_idx


def _append_leaf_sprig(bm: bmesh.types.BMesh, center: Vector, scale: float, rng: random.Random, mat_idx: int = 1, n_leaves: int = 7):
    """Add a natural, airy summer botanical spray of 3D leaf blades (balanced green canopy with dappled light gaps)."""
    for i in range(n_leaves):
        az = rng.uniform(0.0, 2.0 * math.pi)
        pitch = rng.uniform(-0.42, 0.72)
        l_len = scale * rng.uniform(0.42, 0.62)
        l_wid = l_len * rng.uniform(0.44, 0.58)
        # 4-vertex slender diamond leaf blade with subtle curl
        v0 = bm.verts.new((0.0, 0.0, 0.0))
        v1 = bm.verts.new((l_wid * 0.5, l_len * 0.45, 0.03 * l_len))
        v2 = bm.verts.new((0.0, l_len, -0.04 * l_len))
        v3 = bm.verts.new((-l_wid * 0.5, l_len * 0.45, 0.03 * l_len))
        f = bm.faces.new((v0, v1, v2, v3))
        f.material_index = mat_idx
        rot_m = Matrix.Rotation(az, 3, "Z") @ Matrix.Rotation(pitch, 3, "X") @ Matrix.Rotation(rng.uniform(-0.55, 0.55), 3, "Y")
        off = Vector((rng.uniform(-0.42, 0.42) * scale, rng.uniform(-0.42, 0.42) * scale, rng.uniform(-0.22, 0.30) * scale))
        for v in (v0, v1, v2, v3):
            v.co = rot_m @ v.co + center + off


def _build_recursive_broadleaf(name: str, bark_mat, leaf_mat1, leaf_mat2, seed: int, height: float = 11.2, spread: float = 3.0, dense: bool = False, collection: str = "Forest") -> bpy.types.Object:
    """Build a tall, stately, airy deciduous tree with high sculpted trunks, visible branching limbs, and balanced summer foliage."""
    rng = random.Random(seed)
    bm = bmesh.new()

    r_base = max(0.26, height * 0.044)
    r_mid = r_base * 0.76
    r_fork = r_base * 0.56

    # High, stately clear trunk (forks at ~60% height so views beneath the canopy stay open & clear!)
    p_base = Vector((0, 0, 0))
    p_mid = Vector((rng.uniform(-0.14, 0.14), rng.uniform(-0.14, 0.14), height * 0.38))
    p_fork = Vector((rng.uniform(-0.20, 0.20), rng.uniform(-0.20, 0.20), height * 0.60))
    _append_tapered_branch(bm, p_base, p_mid, r_base, r_mid, segs=8, mat_idx=0)
    _append_tapered_branch(bm, p_mid, p_fork, r_mid, r_fork, segs=7, mat_idx=0)

    leaf_scale = max(0.76, spread * 0.28)
    n_limbs = 5
    n_subs = 3
    n_clusters = 3
    n_leaves = 7

    for i in range(n_limbs):
        az = (i / n_limbs) * 2.0 * math.pi + rng.uniform(-0.24, 0.24)
        elev = rng.uniform(0.45, 0.86)
        l_len = spread * rng.uniform(0.78, 1.12)
        dir1 = Vector((math.cos(az) * math.cos(elev), math.sin(az) * math.cos(elev), math.sin(elev)))
        p_limb = p_fork + dir1 * l_len
        _append_tapered_branch(bm, p_fork, p_limb, r_fork * 0.72, r_fork * 0.34, segs=6, mat_idx=0)

        for j in range(n_subs):
            az2 = az + rng.uniform(-0.85, 0.85)
            elev2 = rng.uniform(0.18, 0.82)
            dir2 = Vector((math.cos(az2) * math.cos(elev2), math.sin(az2) * math.cos(elev2), math.sin(elev2)))
            p_sub = p_limb + dir2 * (l_len * rng.uniform(0.42, 0.68))
            _append_tapered_branch(bm, p_limb, p_sub, r_fork * 0.34, 0.042, segs=5, mat_idx=0)

            for k in range(n_clusters):
                c_pos = p_sub + Vector((
                    rng.uniform(-0.62, 0.62),
                    rng.uniform(-0.62, 0.62),
                    rng.uniform(-0.28, 0.48),
                ))
                _append_leaf_sprig(bm, c_pos, scale=leaf_scale, rng=rng, mat_idx=(1 if (i + j + k) % 2 == 0 else 2), n_leaves=n_leaves)

        # Balanced mid/outer limb accent sprays
        for frac, dz_f in ((0.55, 0.35), (0.85, 0.50)):
            cp = p_fork.lerp(p_limb, frac) + Vector((0.0, 0.0, dz_f))
            _append_leaf_sprig(bm, cp, scale=leaf_scale * 0.98, rng=rng, mat_idx=(1 if i % 2 == 0 else 2), n_leaves=n_leaves)

    # Balanced airy upper crown dome
    for k in range(7):
        top_c = p_fork + Vector((
            rng.uniform(-spread * 0.44, spread * 0.44),
            rng.uniform(-spread * 0.44, spread * 0.44),
            rng.uniform(height * 0.18, height * 0.40),
        ))
        _append_leaf_sprig(bm, top_c, scale=leaf_scale * 1.04, rng=rng, mat_idx=(1 if k % 2 == 0 else 2), n_leaves=n_leaves)

    obj = create_mesh_obj(name, bm, mat=[bark_mat, leaf_mat1, leaf_mat2], collection=collection, smooth=False, uv_scale=0.9)
    return obj


def _build_layered_pine(name: str, bark_mat, pine_mat, seed: int, height: float = 14.2, collection: str = "Forest") -> bpy.types.Object:
    """Build a tall, slender, airy evergreen pine with high clean trunk and crisp layered needle boughs."""
    rng = random.Random(seed)
    bm = bmesh.new()
    _append_tapered_branch(bm, Vector((0, 0, 0)), Vector((0, 0, height)), 0.40, 0.06, segs=8, mat_idx=0)

    n_whorls = 9
    for wi in range(n_whorls):
        t = wi / (n_whorls - 1)  # 0 at lower boughs (34% up trunk!), 1 near tip
        wz = height * (0.34 + 0.63 * t)
        bough_len = (1.0 - 0.72 * t) * 2.55
        n_boughs = max(3, int(6.5 - 2.8 * t))
        for bi in range(n_boughs):
            az = (bi / n_boughs) * 2.0 * math.pi + wi * 0.62 + rng.uniform(-0.18, 0.18)
            droop = -0.14 + 0.28 * t
            p0 = Vector((0, 0, wz))
            p1 = p0 + Vector((math.cos(az) * bough_len, math.sin(az) * bough_len, droop * bough_len))
            _append_tapered_branch(bm, p0, p1, 0.095 * (1.0 - 0.50 * t), 0.028, segs=5, mat_idx=0)
            for frac in (0.42, 0.72, 1.0):
                cp = p0.lerp(p1, frac) + Vector((0, 0, 0.10))
                _append_leaf_sprig(bm, cp, scale=0.88 * (1.0 - 0.30 * t), rng=rng, mat_idx=1, n_leaves=7)

    for k in range(3):
        _append_leaf_sprig(bm, Vector((0, 0, height - 0.5 + k * 0.4)), scale=0.72 - 0.14 * k, rng=rng, mat_idx=1, n_leaves=6)

    obj = create_mesh_obj(name, bm, mat=[bark_mat, pine_mat], collection=collection, smooth=False, uv_scale=0.9)
    return obj


def _build_bamboo_clump(name: str, stalk_mat, leaf_mat, seed: int, collection: str = "Forest") -> bpy.types.Object:
    rng = random.Random(seed)
    bm = bmesh.new()
    for i in range(6):
        ang = (i / 6.0) * 2.0 * math.pi + rng.uniform(-0.2, 0.2)
        rad = rng.uniform(0.08, 0.42)
        bx, by = math.cos(ang) * rad, math.sin(ang) * rad
        h = rng.uniform(6.4, 8.8)
        lean_x, lean_y = math.cos(ang) * rng.uniform(0.18, 0.50), math.sin(ang) * rng.uniform(0.18, 0.50)
        p0 = Vector((bx, by, 0))
        p1 = Vector((bx + lean_x * 0.4, by + lean_y * 0.4, h * 0.5))
        p2 = Vector((bx + lean_x, by + lean_y, h))
        _append_tapered_branch(bm, p0, p1, 0.052, 0.038, segs=6, mat_idx=0)
        _append_tapered_branch(bm, p1, p2, 0.038, 0.022, segs=6, mat_idx=0)
        for frac in (0.62, 0.80, 0.98):
            cp = p0.lerp(p2, frac)
            _append_leaf_sprig(bm, cp, scale=0.72, rng=rng, mat_idx=1, n_leaves=6)
    return create_mesh_obj(name, bm, mat=[stalk_mat, leaf_mat], collection=collection, smooth=False)


def _build_woodland_shrub(name: str, bark_mat, leaf_mat1, leaf_mat2, seed: int, height: float = 1.45, radius: float = 1.15, collection: str = "Forest") -> bpy.types.Object:
    """Build a natural multi-stem woody woodland bush/shrub with radiating stems & light 3D leaf sprays (NO sphere blobs!)."""
    rng = random.Random(seed)
    bm = bmesh.new()
    n_stems = 7
    for i in range(n_stems):
        az = (i / n_stems) * 2.0 * math.pi + rng.uniform(-0.28, 0.28)
        elev = rng.uniform(0.45, 1.05)
        slen = height * rng.uniform(0.75, 1.15)
        p0 = Vector((rng.uniform(-0.12, 0.12), rng.uniform(-0.12, 0.12), 0.0))
        p1 = p0 + Vector((math.cos(az) * math.cos(elev) * slen, math.sin(az) * math.cos(elev) * slen, math.sin(elev) * slen))
        _append_tapered_branch(bm, p0, p1, 0.042, 0.016, segs=5, mat_idx=0)
        for frac in (0.58, 0.92):
            cp = p0.lerp(p1, frac) + Vector((rng.uniform(-0.18, 0.18), rng.uniform(-0.18, 0.18), rng.uniform(-0.08, 0.16)))
            _append_leaf_sprig(bm, cp, scale=0.56 * (radius / 1.1), rng=rng, mat_idx=(1 if i % 2 == 0 else 2), n_leaves=6)
    # Soft central crown accent
    _append_leaf_sprig(bm, Vector((0, 0, height * 0.72)), scale=0.62, rng=rng, mat_idx=1, n_leaves=7)
    return create_mesh_obj(name, bm, mat=[bark_mat, leaf_mat1, leaf_mat2], collection=collection, smooth=False, uv_scale=0.9)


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

    # 1. Gnarled Multi-Limb Ancient Camphor Tree with Real Leaf-Sprig Canopy (Z >= 7.4m!)
    bm_tree = bmesh.new()
    _append_tapered_branch(bm_tree, Vector((tr_x, tr_y, -0.2)), Vector((tr_x - 0.08, tr_y + 0.05, 4.2)), 0.82, 0.62, segs=12, mat_idx=0)
    _append_tapered_branch(bm_tree, Vector((tr_x - 0.08, tr_y + 0.05, 4.2)), Vector((tr_x, tr_y, 7.6)), 0.62, 0.48, segs=10, mat_idx=0)
    # Flared ancient buttress roots
    for i in range(6):
        ang = math.radians(i * 60.0 + 15.0)
        p_out = Vector((tr_x + math.cos(ang) * 1.45, tr_y + math.sin(ang) * 1.45, -0.1))
        p_in = Vector((tr_x + math.cos(ang) * 0.45, tr_y + math.sin(ang) * 0.45, 1.35))
        _append_tapered_branch(bm_tree, p_out, p_in, 0.24, 0.34, segs=7, mat_idx=0)

    # 6 Stately Spreading Canopy Limbs rising high ABOVE treehouse roof (Z >= 8.2m -> 15.6m) with sturdy branches & graceful summer foliage
    for i in range(6):
        az = math.radians(i * 60.0 + 18.0)
        elev = math.radians(42.0 + (i % 2) * 10.0)
        l_len = 5.2 + (i % 3) * 0.45
        p0 = Vector((tr_x, tr_y, 7.8))
        p1 = p0 + Vector((math.cos(az) * math.cos(elev) * l_len, math.sin(az) * math.cos(elev) * l_len, math.sin(elev) * l_len))
        _append_tapered_branch(bm_tree, p0, p1, 0.30, 0.14, segs=7, mat_idx=0)
        for j in range(3):
            az2 = az + rng.uniform(-0.72, 0.72)
            p2 = p1 + Vector((math.cos(az2) * 1.9, math.sin(az2) * 1.9, rng.uniform(0.7, 1.6)))
            _append_tapered_branch(bm_tree, p1, p2, 0.14, 0.058, segs=5, mat_idx=0)
            for k in range(4):
                cp = p2 + Vector((rng.uniform(-0.80, 0.80), rng.uniform(-0.80, 0.80), rng.uniform(0.1, 0.85)))
                _append_leaf_sprig(bm_tree, cp, scale=0.96, rng=rng, mat_idx=(1 if k % 2 == 0 else 2), n_leaves=7)
        _append_leaf_sprig(bm_tree, p1 + Vector((0, 0, 0.65)), scale=1.02, rng=rng, mat_idx=1, n_leaves=7)
    # Graceful upper crown dome (keeps treehouse roof & deck clearly visible below!)
    for k in range(8):
        cp = Vector((tr_x + rng.uniform(-2.1, 2.1), tr_y + rng.uniform(-2.1, 2.1), rng.uniform(10.8, 14.2)))
        _append_leaf_sprig(bm_tree, cp, scale=1.02, rng=rng, mat_idx=(1 if k % 2 == 0 else 2), n_leaves=7)

    create_mesh_obj("Treehouse_AncientTree", bm_tree, mat=[bark, mats["leaf_deep"], mats["leaf_mid"]], collection=col, smooth=False, uv_scale=0.8)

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
            res_b = bmesh.ops.create_cube(bm_deck_bals, size=1.0)
            bmesh.ops.scale(bm_deck_bals, vec=Vector((0.022, 0.022, 0.98)), verts=res_b["verts"])
            bmesh.ops.translate(bm_deck_bals, vec=Vector((bx_p, by_p, dz + 0.59)), verts=res_b["verts"])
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
            res_lb = bmesh.ops.create_cube(bm_land_bals, size=1.0)
            bmesh.ops.scale(bm_land_bals, vec=Vector((0.022, 0.022, 1.00)), verts=res_lb["verts"])
            bmesh.ops.translate(bm_land_bals, vec=Vector((lx_s, by_s, dz + 0.58)), verts=res_lb["verts"])
    create_mesh_obj("Treehouse_LandingBalusters", bm_land_bals, mat=mats["bronze_frame"], collection=col, smooth=False)


def _is_clear_zone(x: float, y: float) -> bool:
    # Keep distant north rural road corridor (Y in [48.0, 54.0]) clear!
    if 46.2 < y < 55.4:
        return False
    if y <= -14.5:
        return False
    # Driveway (running all the way up to Y=48.0 through the secluded north forest!), sidewalk & widened parking pad
    if -32.2 <= x <= -12.8 and -2.2 <= y <= 48.2:
        return False
    # Artificial lake, octagonal pavilion & waterfall overlook loop
    if -29.2 <= x <= -13.8 and -15.5 <= y <= 1.5:
        return False
    # House footprint, open south courtyard & continuous East Garden Path
    if -15.5 <= x <= 18.2 and -16.0 <= y <= 18.2:
        return False
    # Keep East Zen Dry-Landscape Moss Court, Study Bamboo Fountain, Woodland Trail & Forest Tea Deck clear!
    if 15.0 <= x <= 25.6 and -2.6 <= y <= 12.4:
        return False
    if -26.4 <= x <= -19.6 and 3.0 <= y <= 8.0:
        return False
    # Generous 7.2m visual breathing ring around Treehouse so the treehouse stands crystal-clear!
    if math.hypot(x - TREEHOUSE_POS[0], y - TREEHOUSE_POS[1]) < 7.2:
        return False
    if 7.2 <= x <= 18.0 and 14.5 <= y <= 23.5:
        return False
    return True


def build_treehouse_and_forest(mats: dict):
    _build_treehouse(mats)

    # Create 8 Tall Airy Tree + Woodland Understory Shrub Shared-Mesh Archetypes (stashed at Z=-50)
    archetypes = {
        "broadleaf_a": _build_recursive_broadleaf("Src_Tree_BroadA", mats["bark"], mats["leaf_mid"], mats["leaf_bright"], seed=11, height=11.4, spread=3.1, dense=False),
        "broadleaf_b": _build_recursive_broadleaf("Src_Tree_BroadB", mats["bark"], mats["leaf_deep"], mats["leaf_mid"], seed=29, height=10.2, spread=2.8, dense=False),
        "pine":        _build_layered_pine("Src_Tree_Pine", mats["bark"], mats["leaf_pine"], seed=47, height=14.2),
        "maple":       _build_recursive_broadleaf("Src_Tree_Maple", mats["bark"], mats["leaf_maple"], mats["leaf_maple"], seed=73, height=4.4, spread=1.9, dense=False),
        "bamboo":      _build_bamboo_clump("Src_Bamboo_Clump", mats["bamboo_green"], mats["leaf_mid"], seed=89),
        "fern":        _build_fern_shrub("Src_Fern_Cluster", mats["leaf_deep"], seed=103),
        "shrub_deep":  _build_woodland_shrub("Src_Shrub_Deep", mats["bark"], mats["leaf_deep"], mats["leaf_mid"], seed=131, height=1.55, radius=1.20),
        "shrub_fresh": _build_woodland_shrub("Src_Shrub_Fresh", mats["bark"], mats["leaf_mid"], mats["leaf_bright"], seed=149, height=1.25, radius=1.05),
    }
    for obj in archetypes.values():
        obj.location = Vector((0, 0, -50))

    rng = random.Random(2026)

    # 1. Well-Spaced Tall Stately Natural Woodland Borders (West, East, Deep 33m Secluded North Forest & Distant Back Hillside)
    placed_xy = []
    count = 0
    for _ in range(520):
        zone = rng.choices(
            ["west", "east", "north_secluded", "north_west_secluded", "north_backdrop"],
            weights=[20, 20, 32, 12, 16],
        )[0]
        if zone == "west":
            x, y = rng.uniform(-64.0, -30.5), rng.uniform(-14.0, 46.0)
        elif zone == "east":
            x, y = rng.uniform(18.5, 64.0), rng.uniform(-14.0, 46.0)
        elif zone == "north_secluded":
            # Deep secluded 27m woodland belt between house/treehouse and distant north road (Y=48)!
            x, y = rng.uniform(-12.5, 58.0), rng.uniform(18.5, 46.0)
        elif zone == "north_west_secluded":
            x, y = rng.uniform(-60.0, -20.5), rng.uniform(18.5, 46.0)
        else:
            x, y = rng.uniform(-64.0, 64.0), rng.uniform(55.8, 76.0)

        if not _is_clear_zone(x, y):
            continue
        # Enforce natural trunk spacing (~4.2m) so tall trees stay airy instead of fusing into a solid wall!
        if any((x - px) ** 2 + (y - py) ** 2 < 17.5 for px, py in placed_xy):
            continue
        z = terrain_height_at(x, y)
        if z < -0.1:
            continue

        kind = rng.choices(
            ["broadleaf_a", "broadleaf_b", "pine", "maple", "bamboo", "fern"],
            weights=[34, 28, 28, 3, 4, 3],
        )[0]
        if kind in ("broadleaf_a", "broadleaf_b", "pine"):
            sc = rng.uniform(0.96, 1.38)
        elif kind == "fern":
            sc = rng.uniform(0.95, 1.40)
        else:
            sc = rng.uniform(0.90, 1.18)
        instantiate_mesh(
            f"Forest_{kind}_{count}",
            archetypes[kind],
            (x, y, z - 0.08),
            rot_z_deg=rng.uniform(0, 360),
            scale=(sc, sc, sc * rng.uniform(0.96, 1.15)),
            collection="Forest",
        )
        placed_xy.append((x, y))
        count += 1

    # 1b. Woodland Understory Shrubs & Bushes (natural forest floor layer beneath tall trunks!)
    shrub_count = 0
    for _ in range(180):
        zone = rng.choices(["west", "east", "north_secluded", "north_west_secluded"], weights=[25, 25, 36, 14])[0]
        if zone == "west":
            sx, sy = rng.uniform(-56.0, -30.5), rng.uniform(-13.5, 45.0)
        elif zone == "east":
            sx, sy = rng.uniform(18.5, 56.0), rng.uniform(-13.5, 45.0)
        elif zone == "north_secluded":
            sx, sy = rng.uniform(-12.5, 50.0), rng.uniform(18.5, 45.5)
        else:
            sx, sy = rng.uniform(-54.0, -20.5), rng.uniform(18.5, 45.5)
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
        if shrub_count >= 95:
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
        ("fern", 5.8, 2.2, 1.05),      # Framing Courtyard Swing!
        ("fern", -12.8, -12.4, 1.10),  # Framing Lakeside Bench!
        # Stately tall framing trees spaced cleanly outside the house, paths, East Zen Court, Forest Tea Deck, and treehouse sightlines!
        ("broadleaf_a", -32.6, -9.5, 1.18),
        ("broadleaf_b", -32.8, -1.5, 1.20),
        ("pine", -33.4, 6.5, 1.18),
        ("broadleaf_a", -33.5, 15.0, 1.16),
        ("broadleaf_b", -25.0, 21.5, 1.18),
        ("pine", -12.0, 21.5, 1.16),
        ("broadleaf_a", -4.5, 21.2, 1.18),
        ("pine", 2.0, 22.8, 1.15),
        ("broadleaf_a", 23.8, 22.0, 1.18),
        ("broadleaf_b", 25.8, 13.5, 1.16),
        ("broadleaf_a", 27.6, 2.8, 1.18),
        ("broadleaf_b", 24.8, -5.8, 1.18),
        ("pine", 23.6, -11.5, 1.18),
        ("broadleaf_b", -34.5, -12.5, 1.18),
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
