"""
Courtyard, Bluestone Paths, Stone Lanterns, Detailed South Wooden Bridge & Pier,
and Iconic Hexagonal Red-Roofed Neo-Chinese Pavilion with Curved Upturned Flying Eaves (`飞檐翘角`),
Lattice Railings, Carved Benches & Tasseled Red Silk Lantern.
"""
import math
import bpy
import bmesh
from mathutils import Euler, Vector, Matrix

from config import NAT_LAKE_Z, PAVILION_POS, link_obj
from scene_spec import (
    BAMBOO_FOUNTAIN_POS,
    CHERRY_TREE_POS,
    ENTRANCE_STELE_POS,
    LAKE_BOAT_POS,
    art_lake_point,
)
from terrain_water import terrain_height_at
from mesh_utils import (
    add_box,
    add_box_bounds,
    add_cylinder,
    add_walkable_collider_bounds,
    add_walkable_collider_box,
    append_bm_box,
    create_mesh_obj,
    instantiate_mesh,
)


def _add_stone_lantern(name: str, x: float, y: float, z: float, stone_mat, glow_mat, collection: str):
    add_box(f"{name}_Base", (x, y, z + 0.08), (0.38, 0.38, 0.16), mat=stone_mat, collection=collection, bevel=0.015)
    add_cylinder(f"{name}_Post", (x, y, z + 0.42), 0.085, 0.52, mat=stone_mat, collection=collection, segments=8)
    add_box(f"{name}_Light", (x, y, z + 0.78), (0.24, 0.24, 0.24), mat=glow_mat, collection=collection)
    # Four corner mullions around lantern firebox
    for cx in (-0.125, 0.125):
        for cy in (-0.125, 0.125):
            add_box(f"{name}_Bar_{cx:.2f}_{cy:.2f}", (x + cx, y + cy, z + 0.78), (0.03, 0.03, 0.26), mat=stone_mat, collection=collection)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=6, radius1=0.34, radius2=0.05, depth=0.24)
    cap = create_mesh_obj(f"{name}_Cap", bm, mat=stone_mat, collection=collection)
    cap.location = Vector((x, y, z + 1.02))


def _add_aman_bollard(name: str, x: float, y: float, z: float, bronze_mat, glow_mat, collection: str):
    """Low architectural Aman-resort bronze & warm-glow path bollard (0.58m tall)."""
    add_box(f"{name}_Base", (x, y, z + 0.22), (0.11, 0.11, 0.44), mat=bronze_mat, collection=collection, bevel=0.01)
    add_box(f"{name}_Glow", (x, y, z + 0.48), (0.095, 0.095, 0.10), mat=glow_mat, collection=collection)
    add_box(f"{name}_Cap", (x, y, z + 0.55), (0.13, 0.13, 0.045), mat=bronze_mat, collection=collection, bevel=0.008)


def _add_outdoor_chair(name: str, cx: float, cy: float, z: float, rot_z_deg: float, teak_mat, cushion_mat, collection: str):
    ang = math.radians(rot_z_deg)
    ca, sa = math.cos(ang), math.sin(ang)
    add_box(f"{name}_Seat", (cx, cy, z + 0.42), (0.46, 0.44, 0.055), mat=cushion_mat, collection=collection, rot_z_deg=rot_z_deg, bevel=0.015)
    add_box(f"{name}_Back", (cx - 0.20 * sa, cy + 0.20 * ca, z + 0.72), (0.46, 0.05, 0.26), mat=teak_mat, collection=collection, rot_z_deg=rot_z_deg, bevel=0.01)
    for lx in (-0.19, 0.19):
        for ly in (-0.18, 0.18):
            wx = cx + lx * ca - ly * sa
            wy = cy + lx * sa + ly * ca
            add_cylinder(f"{name}_Leg_{lx:.2f}_{ly:.2f}", (wx, wy, z + 0.20), 0.022, 0.40, mat=teak_mat, collection=collection, segments=8)


def _create_curved_oct_roof(name: str, center: tuple, r_outer: float, r_inner: float, height: float, flare_up: float, tile_mat, ridge_mat, collection: str):
    """Build a curved concave Neo-Chinese octagonal roof tier with upturned flying corner eaves (`八角飞檐翘角`) + 8 corner hip ridges."""
    bm = bmesh.new()
    rings = 5
    segs = 8
    ring_verts = []
    for ri in range(rings + 1):
        t = ri / rings  # 0 at outer eave, 1 at top
        r = r_outer * (1.0 - t) + r_inner * t
        z_curve = height * (t ** 1.45) + flare_up * ((1.0 - t) ** 2.6)
        row = []
        for si in range(segs):
            ang = math.radians(si * 45.0 + 22.5)
            row.append(bm.verts.new((r * math.cos(ang), r * math.sin(ang), z_curve)))
        ring_verts.append(row)

    for ri in range(rings):
        for si in range(segs):
            si2 = (si + 1) % segs
            bm.faces.new((ring_verts[ri][si], ring_verts[ri][si2], ring_verts[ri + 1][si2], ring_verts[ri + 1][si]))
    if r_inner > 0.02:
        bm.faces.new(tuple(ring_verts[-1]))

    bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.09)
    roof_obj = create_mesh_obj(name, bm, mat=tile_mat, collection=collection, smooth=False, uv_scale=1.1)
    roof_obj.location = Vector(center)

    # 8 Corner upturned hip ridges (戗脊)
    bm_r = bmesh.new()
    for si in range(segs):
        ang = math.radians(si * 45.0 + 22.5)
        ca, sa = math.cos(ang), math.sin(ang)
        pts = []
        for ri in range(rings + 1):
            t = ri / rings
            r = r_outer * (1.0 - t) + r_inner * t
            zc = height * (t ** 1.45) + flare_up * ((1.0 - t) ** 2.6) + 0.055
            pts.append(Vector((r * ca, r * sa, zc)))
        for k in range(len(pts) - 1):
            seg_v = pts[k + 1] - pts[k]
            mid = 0.5 * (pts[k] + pts[k + 1])
            rot_m = seg_v.normalized().to_track_quat("Z", "Y").to_matrix()
            append_bm_box(bm_r, mid, (0.08, 0.08, seg_v.length + 0.04), rot_matrix=rot_m)
    ridge_obj = create_mesh_obj(f"{name}_HipRidges", bm_r, mat=ridge_mat, collection=collection)
    ridge_obj.location = Vector(center)


def _add_hex_pavilion(mats: dict):
    """
    Octagonal Double-Tier Curved Flying-Eave Red Pavilion (八角重檐飞檐亭):
    - Pillars at 22.5° + i*45° so BOTH East (0°, i=7) and South (270°, i=5) are 100% open flat bays
      with zero pillars or benches blocking either wooden bridge!
    - Includes East Bridge (stopping cleanly west of West Garden Path), South Bridge, and
      Waterfall Overlook Footbridge completing a continuous scenic loop back to the courtyard!
    """
    col = "Pavilion"
    px, py, pz = PAVILION_POS
    stone = mats["plinth_granite"]
    red_tile = mats["pavilion_red"]
    red_pillar = mats["pavilion_pillar"]
    walnut = mats["wood_walnut"]
    teak = mats["wood_teak"]
    brass = mats["brass_handle"]

    # Tiered stone foundation islet + octagonal floor plinth (rotated 22.5° to align flat faces N/S/E/W)
    add_cylinder("Pavilion_Islet", (px, py, pz - 0.36), 2.75, 0.86, mat=mats["boulder_rock"], collection=col, segments=16)
    plinth_obj = add_cylinder("Pavilion_Plinth", (px, py, pz + 0.14), 2.42, 0.28, mat=stone, collection=col, segments=8)
    plinth_obj.rotation_euler = (0.0, 0.0, math.radians(22.5))

    col_r = 2.02
    col_h = 2.80
    z_floor = pz + 0.28  # 0.33m
    z_eave = z_floor + col_h

    # 8 Crimson Pillars w/ Granite Drum Bases + Carved Lattice Benches (East i=7 & South i=5 OPEN!)
    for i in range(8):
        ang = math.radians(i * 45.0 + 22.5)
        cx, cy = px + col_r * math.cos(ang), py + col_r * math.sin(ang)
        add_cylinder(f"Pavilion_Base_{i}", (cx, cy, z_floor + 0.11), 0.135, 0.22, mat=stone, collection=col, segments=12)
        add_cylinder(f"Pavilion_Col_{i}", (cx, cy, z_floor + col_h * 0.5), 0.088, col_h, mat=red_pillar, collection=col, segments=16)

        ang2 = math.radians(((i + 1) % 8) * 45.0 + 22.5)
        cx2, cy2 = px + col_r * math.cos(ang2), py + col_r * math.sin(ang2)
        mx, my = 0.5 * (cx + cx2), 0.5 * (cy + cy2)
        seg_len = math.hypot(cx2 - cx, cy2 - cy)
        seg_ang = math.degrees(math.atan2(cy2 - cy, cx2 - cx))

        add_box(f"Pavilion_Beam_{i}", (mx, my, z_eave - 0.12), (seg_len, 0.12, 0.16), mat=red_pillar, collection=col, rot_z_deg=seg_ang)
        add_box(f"Pavilion_SubBeam_{i}", (mx, my, z_eave - 0.34), (seg_len - 0.16, 0.06, 0.06), mat=walnut, collection=col, rot_z_deg=seg_ang)

        # Open bays: i=5 (South, 247.5°..292.5°) and i=7 (East, 337.5°..22.5°)
        if i not in (5, 7):
            add_box(f"Pavilion_Bench_{i}", (mx, my, z_floor + 0.42), (seg_len - 0.16, 0.40, 0.07), mat=walnut, collection=col, rot_z_deg=seg_ang, bevel=0.01)
            add_box(f"Pavilion_TopRail_{i}", (mx, my, z_floor + 0.96), (seg_len - 0.14, 0.08, 0.06), mat=red_pillar, collection=col, rot_z_deg=seg_ang)
            add_box(f"Pavilion_MidRail_{i}", (mx, my, z_floor + 0.68), (seg_len - 0.16, 0.05, 0.04), mat=red_pillar, collection=col, rot_z_deg=seg_ang)
            add_box(f"Pavilion_UnderRail_{i}", (mx, my, z_floor + 0.10), (seg_len - 0.16, 0.05, 0.04), mat=walnut, collection=col, rot_z_deg=seg_ang)
            for bi in range(9):
                f_u = -0.38 + 0.76 * (bi / 8.0)
                bx = mx + (cx2 - cx) * f_u
                by = my + (cy2 - cy) * f_u
                add_box(f"Pavilion_Bal_{i}_{bi}", (bx, by, z_floor + 0.52), (0.032, 0.032, 0.84), mat=walnut, collection=col, rot_z_deg=seg_ang)

    # Double-Tier Curved Upturned Flying-Eave Octagonal Red Roof (重檐八角攒尖顶)
    _create_curved_oct_roof("Pavilion_Roof_Lower", (px, py, z_eave - 0.06), 3.30, 1.60, 0.86, 0.30, red_tile, mats["roof_ridge"], col)
    _create_curved_oct_roof("Pavilion_Roof_Upper", (px, py, z_eave + 0.76), 1.98, 0.06, 1.18, 0.24, red_tile, mats["roof_ridge"], col)
    add_cylinder("Pavilion_Finial_Base", (px, py, z_eave + 1.98), 0.12, 0.16, mat=brass, collection=col, segments=14)
    add_cylinder("Pavilion_Finial_Spire", (px, py, z_eave + 2.22), 0.045, 0.36, mat=brass, collection=col, segments=12)

    # Central Glowing Red-Silk Palace Lantern + Tassel
    add_cylinder("Pavilion_LanternCord", (px, py, z_eave - 0.12), 0.015, 0.55, mat=brass, collection=col, segments=8)
    add_cylinder("Pavilion_LanternBody", (px, py, z_eave - 0.52), 0.24, 0.38, mat=mats["red_silk_lantern"], collection=col, segments=16)
    add_cylinder("Pavilion_LanternCapT", (px, py, z_eave - 0.32), 0.20, 0.05, mat=walnut, collection=col, segments=12)
    add_cylinder("Pavilion_LanternCapB", (px, py, z_eave - 0.72), 0.16, 0.05, mat=walnut, collection=col, segments=12)
    add_cylinder("Pavilion_LanternTassel", (px, py, z_eave - 0.88), 0.03, 0.26, mat=red_pillar, collection=col, segments=8)

    # --- East Footbridge (X from -19.85 to -16.0, Y = -6.8, deck Z = 0.14m) ---
    # Stops cleanly at X = -16.0 so railings NEVER obstruct Path_West_Garden (X in [-16.0, -14.2])!
    br_z = 0.14
    add_box_bounds("Pavilion_Bridge_E", -19.85, -16.0, -7.46, -6.14, br_z - 0.10, br_z, mat=teak, collection=col)
    add_box_bounds("Pavilion_Step_E", -20.20, -19.70, -7.46, -6.14, br_z, 0.24, mat=stone, collection=col)
    for bx in (-19.65, -17.90, -16.12):
        add_cylinder(f"PavBridgeE_PostN_{bx:.1f}", (bx, -6.18, br_z + 0.50), 0.05, 1.04, mat=walnut, collection=col, segments=8)
        add_cylinder(f"PavBridgeE_PostS_{bx:.1f}", (bx, -7.42, br_z + 0.50), 0.05, 1.04, mat=walnut, collection=col, segments=8)
        add_cylinder(f"PavBridgeE_PileN_{bx:.1f}", (bx, -6.22, -0.55), 0.075, 1.30, mat=walnut, collection=col, segments=8)
        add_cylinder(f"PavBridgeE_PileS_{bx:.1f}", (bx, -7.38, -0.55), 0.075, 1.30, mat=walnut, collection=col, segments=8)
    add_box_bounds("PavBridgeE_RailN", -19.72, -16.06, -6.22, -6.14, br_z + 0.98, br_z + 1.04, mat=walnut, collection=col)
    add_box_bounds("PavBridgeE_RailS", -19.72, -16.06, -7.46, -7.38, br_z + 0.98, br_z + 1.04, mat=walnut, collection=col)
    add_box_bounds("PavBridgeE_BotN", -19.72, -16.06, -6.21, -6.15, br_z + 0.05, br_z + 0.10, mat=mats["bronze_frame"], collection=col)
    add_box_bounds("PavBridgeE_BotS", -19.72, -16.06, -7.45, -7.39, br_z + 0.05, br_z + 0.10, mat=mats["bronze_frame"], collection=col)
    add_box_bounds("PavBridgeE_GlassN", -19.68, -16.10, -6.19, -6.17, br_z + 0.10, br_z + 0.98, mat=mats["glass_railing"], collection=col)
    add_box_bounds("PavBridgeE_GlassS", -19.68, -16.10, -7.43, -7.41, br_z + 0.10, br_z + 0.98, mat=mats["glass_railing"], collection=col)
    # Smooth step-up colliders at both ends of East Bridge (rises toward -X West)
    add_walkable_collider_box("Collider_PavRamp_E_In", (-19.92, -6.8, 0.21), (0.85, 1.24, 0.10), walnut, (0.0, math.radians(16.0), 0.0))
    add_walkable_collider_box("Collider_PavRamp_E_Out", (-15.92, -6.8, 0.07), (0.65, 1.24, 0.08), walnut, (0.0, math.radians(10.0), 0.0))

    # --- South Footbridge (Y from -13.6 to -8.95, X = -22.0, deck Z = 0.14m) ---
    # Enters dead-center through open South bay (i=5) with zero pillar obstruction!
    add_box_bounds("Pavilion_Bridge_S", -22.66, -21.34, -13.65, -8.95, br_z - 0.10, br_z, mat=teak, collection=col)
    add_box_bounds("Pavilion_Step_S", -22.66, -21.34, -9.15, -8.65, br_z, 0.24, mat=stone, collection=col)
    for by in (-13.19, -11.80, -10.45, -9.10):
        add_cylinder(f"PavBridgeS_PostW_{by:.1f}", (-22.62, by, br_z + 0.50), 0.05, 1.04, mat=walnut, collection=col, segments=8)
        add_cylinder(f"PavBridgeS_PostE_{by:.1f}", (-21.38, by, br_z + 0.50), 0.05, 1.04, mat=walnut, collection=col, segments=8)
        add_cylinder(f"PavBridgeS_PileW_{by:.1f}", (-22.58, by, -0.55), 0.075, 1.30, mat=walnut, collection=col, segments=8)
        add_cylinder(f"PavBridgeS_PileE_{by:.1f}", (-21.42, by, -0.55), 0.075, 1.30, mat=walnut, collection=col, segments=8)
    add_box_bounds("PavBridgeS_RailW", -22.66, -22.58, -14.41, -9.05, br_z + 0.98, br_z + 1.04, mat=walnut, collection=col)
    add_box_bounds("PavBridgeS_RailE", -21.42, -21.34, -13.19, -9.05, br_z + 0.98, br_z + 1.04, mat=walnut, collection=col)
    add_box_bounds("PavBridgeS_BotW", -22.65, -22.59, -14.41, -9.05, br_z + 0.05, br_z + 0.10, mat=mats["bronze_frame"], collection=col)
    add_box_bounds("PavBridgeS_BotE", -21.41, -21.35, -13.19, -9.05, br_z + 0.05, br_z + 0.10, mat=mats["bronze_frame"], collection=col)
    add_box_bounds("PavBridgeS_GlassW", -22.63, -22.61, -14.38, -9.08, br_z + 0.10, br_z + 0.98, mat=mats["glass_railing"], collection=col)
    add_box_bounds("PavBridgeS_GlassE", -21.39, -21.37, -13.15, -9.08, br_z + 0.10, br_z + 0.98, mat=mats["glass_railing"], collection=col)
    add_walkable_collider_box("Collider_PavRamp_S_In", (-22.0, -8.92, 0.21), (1.24, 0.85, 0.10), walnut, (math.radians(16.0), 0.0, 0.0))

    # --- Waterfall Overlook Timber Bridge (X from -22.66 to -18.55, Y in [-14.45, -13.15], Z = 0.14m) ---
    # Connects Pavilion South Bridge landing right across the top of the stepped waterfall onto the South Lakeside Path!
    add_box_bounds("Waterfall_Overlook_Bridge", -22.66, -18.55, -14.45, -13.15, br_z - 0.10, br_z, mat=teak, collection=col)
    for wx in (-22.55, -21.25, -19.95, -18.65):
        add_cylinder(f"WfBridge_PostS_{wx:.1f}", (wx, -14.41, br_z + 0.50), 0.05, 1.04, mat=walnut, collection=col, segments=8)
        add_cylinder(f"WfBridge_PileS_{wx:.1f}", (wx, -14.35, -0.55), 0.075, 1.30, mat=walnut, collection=col, segments=8)
        if wx > -21.30:  # Keep north side open where Pavilion_Bridge_S joins at X in [-22.66, -21.34]
            add_cylinder(f"WfBridge_PostN_{wx:.1f}", (wx, -13.19, br_z + 0.50), 0.05, 1.04, mat=walnut, collection=col, segments=8)
            add_cylinder(f"WfBridge_PileN_{wx:.1f}", (wx, -13.25, -0.55), 0.075, 1.30, mat=walnut, collection=col, segments=8)
    add_box_bounds("WfBridge_RailS", -22.62, -18.60, -14.45, -14.37, br_z + 0.98, br_z + 1.04, mat=walnut, collection=col)
    add_box_bounds("WfBridge_RailN", -21.34, -18.60, -13.23, -13.15, br_z + 0.98, br_z + 1.04, mat=walnut, collection=col)
    add_box_bounds("WfBridge_BotS", -22.62, -18.60, -14.44, -14.38, br_z + 0.05, br_z + 0.10, mat=mats["bronze_frame"], collection=col)
    add_box_bounds("WfBridge_BotN", -21.34, -18.60, -13.22, -13.16, br_z + 0.05, br_z + 0.10, mat=mats["bronze_frame"], collection=col)
    add_box_bounds("WfBridge_GlassS", -22.60, -18.62, -14.42, -14.40, br_z + 0.10, br_z + 0.98, mat=mats["glass_railing"], collection=col)
    add_box_bounds("WfBridge_GlassN", -21.32, -18.62, -13.20, -13.18, br_z + 0.10, br_z + 0.98, mat=mats["glass_railing"], collection=col)
    add_walkable_collider_box("Collider_WfBridge_Out", (-18.42, -13.80, 0.07), (0.65, 1.24, 0.08), walnut, (0.0, math.radians(10.0), 0.0))

    # Merged <=10cm child-safe vertical pickets across all 3 Pavilion Bridges
    bm_bpick = bmesh.new()
    for p_cnt, p_pos_fn in (
        (36, lambda k: (-19.65 + 3.50 * (k / 35.0), -6.18)),
        (36, lambda k: (-19.65 + 3.50 * (k / 35.0), -7.42)),
        (52, lambda k: (-22.62, -14.35 + 5.25 * (k / 51.0))),
        (40, lambda k: (-21.38, -13.15 + 4.05 * (k / 39.0))),
        (38, lambda k: (-22.55 + 3.90 * (k / 37.0), -14.41)),
        (26, lambda k: (-21.30 + 2.65 * (k / 25.0), -13.19)),
    ):
        for k in range(p_cnt):
            px_b, py_b = p_pos_fn(k)
            append_bm_box(bm_bpick, (px_b, py_b, br_z + 0.54), (0.02, 0.02, 0.88))
    create_mesh_obj("Pavilion_Bridges_SafetyPickets", bm_bpick, mat=mats["bronze_frame"], collection=col)

    # --- Artificial Lake Circumference Waterside Safety Guardrail (`ArtLake_SafetyFence_*`) ---
    # 1.05m tall dark bronze + walnut handrail + <=10cm child-safe vertical pickets wrapping pond banks
    # while leaving East Bridge (ang near 0) and South Waterfall Bridge (ang near -1.57) open!
    bm_fpost = bmesh.new()
    bm_frail = bmesh.new()
    bm_fpick = bmesh.new()
    bm_fglow = bmesh.new()

    def _pond_pt(ang_rad: float):
        fx, fy = art_lake_point(ang_rad, 6.22, 7.56)
        if fx > -16.12:
            fx = -16.12  # Keep Path_West_Garden (X >= -16.0) 100% open!
        fz = max(0.0, terrain_height_at(fx, fy))
        return Vector((fx, fy, fz))

    fence_arcs = (
        (0.24, 2.0 * math.pi - 1.92, 24),   # North & West shoreline arc
        (-1.12, -0.24, 7),                  # SE shoreline arc between Waterfall Bridge & East Bridge
    )
    for a0, a1, n_posts in fence_arcs:
        pts_arc = [_pond_pt(a0 + (a1 - a0) * (i / (n_posts - 1))) for i in range(n_posts)]
        for i, pt in enumerate(pts_arc):
            append_bm_box(bm_fpost, pt + Vector((0, 0, 0.53)), (0.065, 0.065, 1.06))
            if i % 4 == 0:
                append_bm_box(bm_fglow, pt + Vector((0, 0, 1.11)), (0.085, 0.085, 0.09))
            if i < n_posts - 1:
                p_next = pts_arc[i + 1]
                seg_v = p_next - pt
                seg_l = seg_v.length
                mid = 0.5 * (pt + p_next)
                rot_z = Matrix.Rotation(math.atan2(seg_v.y, seg_v.x), 3, "Z")
                for rz_h, r_sz in ((1.04, Vector((seg_l + 0.04, 0.06, 0.05))), (0.10, Vector((seg_l + 0.04, 0.04, 0.045)))):
                    append_bm_box(bm_frail, mid + Vector((0, 0, rz_h)), r_sz, rot_matrix=rot_z)
                n_pk = max(4, int(seg_l / 0.105))
                for pi in range(1, n_pk):
                    pf = pi / n_pk
                    pk_pt = pt.lerp(p_next, pf)
                    append_bm_box(bm_fpick, pk_pt + Vector((0, 0, 0.57)), (0.02, 0.02, 0.94))

    create_mesh_obj("ArtLake_SafetyFence_Posts", bm_fpost, mat=mats["bronze_frame"], collection=col)
    create_mesh_obj("ArtLake_SafetyFence_Rails", bm_frail, mat=walnut, collection=col)
    create_mesh_obj("ArtLake_SafetyFence_Pickets", bm_fpick, mat=mats["bronze_frame"], collection=col)
    create_mesh_obj("ArtLake_SafetyFence_CapsGlow", bm_fglow, mat=mats["warm_lantern"], collection=col)


def _build_courtyard_paths(mats: dict, col: str):
    """Build courtyard lawn, bluestone walkway network, rockery islands and stone lanterns."""
    lawn = mats["grass_lawn"]
    stone = mats["bluestone"]
    rock = mats["boulder_rock"]
    lantern = mats["warm_lantern"]

    # 1. Manicured Courtyard Lawn + Bluestone Lakeside Retaining Curb
    add_box_bounds("Courtyard_Lawn_Main", -7.3, 7.3, -14.2, 4.95, -0.35, 0.02, mat=lawn, collection=col, uv_scale=0.35)
    add_box_bounds("Courtyard_LakeCurb_W", -7.45, -1.52, -14.48, -14.05, -0.48, 0.08, mat=stone, collection=col)
    add_box_bounds("Courtyard_LakeCurb_E", 1.52, 7.45, -14.48, -14.05, -0.48, 0.08, mat=stone, collection=col)

    # 2. Continuous 360-Degree Unobstructed Bluestone Pedestrian Walkway Network
    # Central Courtyard Axis (Veranda Step -> South Wooden Bridge)
    add_box_bounds("Path_NS_Main", -1.48, 1.48, -15.25, 4.65, 0.01, 0.045, mat=stone, collection=col)
    # Cross Courtyard Paths ALIGNED 100% with West Dining & East Gym Courtyard Doors (Y in [-3.3, -1.7])!
    add_box_bounds("Path_EW_Cross_W", -7.35, -1.50, -3.30, -1.70, 0.01, 0.045, mat=stone, collection=col)
    add_box_bounds("Path_EW_Cross_E", 1.50, 7.35, -3.30, -1.70, 0.01, 0.045, mat=stone, collection=col)
    # South Courtyard Promenade connecting West Garden <-> Central Axis <-> East Garden Loop
    add_box_bounds("Path_South_Promenade_W", -14.22, -1.50, -10.2, -8.8, 0.01, 0.045, mat=stone, collection=col)
    add_box_bounds("Path_South_Promenade_E", 1.50, 14.9, -10.2, -8.8, 0.01, 0.045, mat=stone, collection=col)
    # West Garden Promenade (Driveway Bollards Y=1.0 -> Pavilion East Bridge -> South Promenade -> Waterfall Overlook Loop!)
    add_box_bounds("Path_West_Garden", -16.0, -14.2, -14.4, 1.0, 0.01, 0.045, mat=stone, collection=col)
    # Waterfall Overlook Lakeside Connector (Waterfall Bridge east end X=-18.55 -> West Garden Path X=-16.0)
    add_box_bounds("Path_Pavilion_SouthLoop", -18.6, -16.0, -14.4, -13.15, 0.01, 0.045, mat=stone, collection=col)
    # Dedicated Pedestrian Sidewalk along Driveway East Edge (Entry Porch -> South Garden Promenade)
    add_box_bounds("Path_Driveway_Sidewalk", -14.42, -13.25, 1.0, 11.4, 0.01, 0.045, mat=stone, collection=col)
    # Dedicated Bluestone Pedestrian Crosswalk linking Cantilevered Carport (X=-20.8) straight to Entry Porch (X=-14.1)!
    add_box_bounds("Path_Parking_Crosswalk", -20.8, -14.1, 11.5, 13.9, 0.025, 0.048, mat=stone, collection=col)
    # South Dining Garden Exit Bluestone Spur (clean open lawn where former tool shed sat!)
    add_box_bounds("Path_WestSouth_Spur", -8.8, -7.4, -8.8, -4.6, 0.01, 0.045, mat=stone, collection=col)
    # Continuous East Garden Perimeter Path wrapping around Study/Gym/Bed3 up to North Forest!
    add_box_bounds("Path_East_Garden", 13.5, 14.9, -8.8, 16.5, 0.01, 0.045, mat=stone, collection=col)
    # North Forest Garden Path (NE Garden Door -> East Loop)
    add_box_bounds("Path_North_Garden", 8.8, 13.5, 15.05, 16.5, 0.01, 0.045, mat=stone, collection=col)

    # Travertine Accent Stepping Slabs along Central Axis (spaced cleanly inside unobstructed segments — ZERO step clipping!)
    for sy_c in (3.4, 1.7, 0.0, -4.7, -6.2, -7.7, -11.6, -13.4):
        add_box(f"SteppingStone_{sy_c:.1f}", (0.0, sy_c, 0.056), (2.25, 0.92, 0.022), mat=mats["travertine"], collection=col, bevel=0.008)

    # Sculpted Courtyard Rockery Focal Islands (with real branched dwarf Japanese maples added in treehouse_forest!)
    for side, sx in (("W", -4.4), ("E", 4.4)):
        bm_rk = bmesh.new()
        bmesh.ops.create_icosphere(bm_rk, subdivisions=3, radius=0.95)
        for v in bm_rk.verts:
            v.co.x *= 1.25 + 0.16 * math.sin(v.co.y * 4.5)
            v.co.y *= 0.85 + 0.14 * math.cos(v.co.x * 5.0)
            v.co.z *= 0.36
        rk_obj = create_mesh_obj(f"Garden_Island_Rock_{side}", bm_rk, mat=rock, collection=col, smooth=True, uv_scale=0.8)
        rk_obj.location = Vector((sx, -5.8, 0.12))

    # Stone Garden Lanterns (placed cleanly off walkways so zero walking obstruction!)
    for idx, (lx, ly) in enumerate((
        (-1.88, 3.8), (1.88, 3.8),
        (-1.88, -4.2), (1.88, -4.2),
        (-1.88, -13.7), (1.88, -13.7),
        (-13.7, -6.8), (-13.6, 14.5), (12.2, 16.9), (9.2, 16.8), (-16.6, -12.6),
    )):
        _add_stone_lantern(f"StoneLantern_{idx}", lx, ly, 0.02, mats["plinth_granite"], lantern, col)


def _build_south_bridge_and_boat(mats: dict, col: str):
    """Build the south wooden bridge, walkable collider, lakeside pier, boat dock and skiff."""
    teak = mats["wood_teak"]
    walnut = mats["wood_walnut"]
    cedar = mats["wood_cedar"]
    lantern = mats["warm_lantern"]

    bridge_z = 0.08
    y_cursor = -15.2
    p_idx = 0
    while y_cursor > -23.4:
        add_box(f"Bridge_Plank_{p_idx}", (0.0, y_cursor, bridge_z), (3.1, 0.24, 0.06), mat=teak, collection=col, bevel=0.006)
        y_cursor -= 0.28
        p_idx += 1

    # Continuous smooth invisible bridge collider deck (zero micro-bouncing across 4cm plank gaps in FPS!)
    add_walkable_collider_bounds("Collider_SouthBridge_Deck", -1.48, 1.48, -23.45, -15.05, 0.03, bridge_z + 0.03, teak)

    for sx in (-1.40, 1.40):
        add_box_bounds(f"Bridge_Stringer_{sx:.1f}", sx - 0.08, sx + 0.08, -26.8, -15.1, bridge_z - 0.22, bridge_z - 0.02, mat=walnut, collection=col)
        for py in (-16.2, -19.0, -21.8, -24.6, -26.6):
            add_cylinder(f"Bridge_Piling_{sx:.1f}_{py:.1f}", (sx, py, -0.95), 0.11, 2.20, mat=walnut, collection=col, segments=12)

    for sx in (-1.46, 1.46):
        add_box_bounds(f"Bridge_TopRail_{sx:.1f}", sx - 0.045, sx + 0.045, -23.3, -15.2, bridge_z + 0.84, bridge_z + 0.91, mat=walnut, collection=col)
        add_box_bounds(f"Bridge_MidRail_{sx:.1f}", sx - 0.03, sx + 0.03, -23.3, -15.2, bridge_z + 0.44, bridge_z + 0.49, mat=walnut, collection=col)
        for py in (-15.3, -17.9, -20.6, -23.3):
            add_box(f"Bridge_Post_{sx:.1f}_{py:.1f}", (sx, py, bridge_z + 0.48), (0.11, 0.11, 0.96), mat=walnut, collection=col, bevel=0.01)
            if py in (-15.3, -23.3):
                add_box(f"Bridge_PostGlow_{sx:.1f}_{py:.1f}", (sx, py, bridge_z + 1.04), (0.17, 0.17, 0.20), mat=lantern, collection=col)

    # Pier Platform + Stepped East Boat Mooring Dock + Handcrafted Wooden Skiff (`Lake_Boat_Root`)
    add_box_bounds("Pier_Deck", -2.6, 2.6, -27.0, -23.4, bridge_z - 0.04, bridge_z + 0.04, mat=teak, collection=col)
    for px_c in (-2.48, 2.48):
        add_box(f"Pier_CornerPost_{px_c:.1f}", (px_c, -26.88, bridge_z + 0.28), (0.12, 0.12, 0.48), mat=walnut, collection=col, bevel=0.01)
        add_box(f"Pier_CornerGlow_{px_c:.1f}", (px_c, -26.88, bridge_z + 0.58), (0.15, 0.15, 0.16), mat=lantern, collection=col)
    add_box("Pier_Chair_L", (-1.25, -25.2, bridge_z + 0.28), (0.76, 1.55, 0.36), mat=mats["fabric_linen"], collection=col, rot_z_deg=12.0, bevel=0.04)
    add_box("Pier_Chair_R", (1.25, -25.2, bridge_z + 0.28), (0.76, 1.55, 0.36), mat=mats["fabric_linen"], collection=col, rot_z_deg=-12.0, bevel=0.04)
    add_cylinder("Pier_SideTable", (0.0, -25.2, bridge_z + 0.28), 0.30, 0.44, mat=cedar, collection=col, segments=16)

    add_box_bounds("Pier_BoatStep0", 2.55, 2.95, -25.85, -24.55, -0.22, -0.14, mat=teak, collection=col)
    add_box_bounds("Pier_BoatStep1", 2.85, 3.25, -25.85, -24.55, -0.52, -0.44, mat=teak, collection=col)
    add_box_bounds("Pier_BoatDock", 3.15, 4.05, -25.95, -24.45, -0.84, -0.74, mat=teak, collection=col)
    for py_bd in (-25.82, -24.58):
        add_cylinder(f"Pier_BoatDockPile_{py_bd:.1f}", (3.92, py_bd, -1.50), 0.08, 1.52, mat=walnut, collection=col, segments=10)
        sb = add_box(f"Pier_BoatStringer_{py_bd:.1f}", (2.92, py_bd, -0.36), (1.15, 0.08, 0.14), mat=walnut, collection=col)
        sb.rotation_euler = (0.0, math.radians(40.0), 0.0)
    add_cylinder("Pier_MooringBollard", (3.85, -25.75, -0.54), 0.065, 0.40, mat=walnut, collection=col, segments=10)

    boat_root = bpy.data.objects.new("Lake_Boat_Root", None)
    link_obj(boat_root, col)
    boat_root.location = Vector((LAKE_BOAT_POS[0], LAKE_BOAT_POS[1], NAT_LAKE_Z + 0.04))
    boat_root.rotation_euler = (0.0, 0.0, math.radians(-8.0))

    bm_bh = bmesh.new()
    bmesh.ops.create_cube(bm_bh, size=1.0)
    bmesh.ops.subdivide_edges(bm_bh, edges=bm_bh.edges[:], cuts=5, use_grid_fill=True)
    for v in bm_bh.verts:
        nx, ny, nz = v.co.x * 2.0, v.co.y * 2.0, v.co.z * 2.0  # in [-1, 1]
        taper = max(0.06, 1.0 - (abs(ny) ** 1.75) * 0.94)
        sheer = 0.24 * (abs(ny) ** 2.0)
        v.co.x = nx * 0.72 * taper * (1.0 + 0.14 * nz)
        v.co.y = ny * 2.15
        if nz > 0.6 and abs(nx) < 0.72 and abs(ny) < 0.76:
            v.co.z = 0.02  # Depress cockpit basin cleanly below gunwales!
        else:
            v.co.z = nz * 0.22 + (0.14 * (abs(nx) ** 1.6) if nz < 0 else sheer)
    hull_obj = create_mesh_obj("Lake_Boat_Hull", bm_bh, mat=walnut, collection=col, smooth=True)
    hull_obj.parent = boat_root
    boat_parts = [hull_obj]
    b_floor = add_box("Lake_Boat_Floor", (0.0, 0.0, 0.06), (0.82, 2.75, 0.04), mat=teak, collection=col, bevel=0.01)
    b_seat1 = add_box("Lake_Boat_SeatF", (0.0, 0.65, 0.19), (0.98, 0.34, 0.05), mat=teak, collection=col, bevel=0.01)
    b_seat2 = add_box("Lake_Boat_SeatA", (0.0, -0.65, 0.19), (0.98, 0.34, 0.05), mat=teak, collection=col, bevel=0.01)
    b_pad = add_box("Lake_Boat_Cushion", (0.0, -0.65, 0.24), (0.76, 0.30, 0.045), mat=mats["fabric_linen"], collection=col, bevel=0.02)
    b_oar1 = add_cylinder("Lake_Boat_OarL", (-0.54, 0.10, 0.25), 0.024, 2.15, mat=cedar, collection=col, segments=8, rot_euler=(math.radians(86.0), 0.0, math.radians(6.0)))
    b_oar2 = add_cylinder("Lake_Boat_OarR", (0.54, -0.10, 0.25), 0.024, 2.15, mat=cedar, collection=col, segments=8, rot_euler=(math.radians(94.0), 0.0, math.radians(-6.0)))
    b_pole = add_cylinder("Lake_Boat_LanternPole", (0.0, -1.88, 0.56), 0.016, 0.58, mat=mats["bronze_frame"], collection=col, segments=8)
    b_glow = add_cylinder("Lake_Boat_LanternGlow", (0.0, -1.88, 0.88), 0.075, 0.14, mat=lantern, collection=col, segments=12)
    boat_parts.extend([b_floor, b_seat1, b_seat2, b_pad, b_oar1, b_oar2, b_pole, b_glow])
    for bp in boat_parts[1:]:
        bp.parent = boat_root


def _append_scaled_ellipsoid(
    bm: bmesh.types.BMesh,
    center: tuple,
    radii: tuple,
    mat_idx: int,
    subdivisions: int = 2,
    rot_euler: tuple = (0.0, 0.0, 0.0),
):
    """Append a smoothly sculpted ellipsoid part into `bm` with material assignment."""
    res = bmesh.ops.create_icosphere(bm, subdivisions=subdivisions, radius=1.0)
    rot_m = Euler(rot_euler, "XYZ").to_matrix()
    cx, cy, cz = center
    rx, ry, rz = radii
    for v in res["verts"]:
        local = Vector((v.co.x * rx, v.co.y * ry, v.co.z * rz))
        v.co = (rot_m @ local) + Vector((cx, cy, cz))
        for f in v.link_faces:
            f.material_index = mat_idx
            f.smooth = True


def _append_neck_tube(bm: bmesh.types.BMesh, pts: list, radii: list, segs: int, mat_idx: int):
    """Append a smoothly lofted S-curve bird neck tube."""
    rings = []
    for idx, (pt, rad) in enumerate(zip(pts, radii)):
        t_dir = (pts[1] - pts[0]) if idx == 0 else (pts[-1] - pts[-2]) if idx == len(pts) - 1 else (pts[idx + 1] - pts[idx - 1])
        tangent = t_dir.normalized() if t_dir.length > 1e-5 else Vector((0, 0, 1))
        up = Vector((1, 0, 0)) if abs(tangent.x) < 0.85 else Vector((0, 1, 0))
        u_ax = tangent.cross(up).normalized()
        v_ax = tangent.cross(u_ax).normalized()
        rings.append([
            bm.verts.new(pt + (u_ax * math.cos(2 * math.pi * s / segs) + v_ax * math.sin(2 * math.pi * s / segs)) * rad)
            for s in range(segs)
        ])
    for r_i in range(len(rings) - 1):
        r0, r1 = rings[r_i], rings[r_i + 1]
        for s in range(segs):
            s2 = (s + 1) % segs
            f = bm.faces.new((r0[s], r0[s2], r1[s2], r1[s]))
            f.material_index = mat_idx
            f.smooth = True


def _build_waterfowl_archetype(name: str, kind: str, mats: dict) -> bpy.types.Object:
    """Build a multi-material swimming duck or white goose facing -Y (Three.js +Z forward)."""
    bm = bmesh.new()
    if kind == "goose_white":
        mat_list = [mats["goose_white"], mats["goose_white"], mats["goose_white"], mats["bird_bill_orange"], mats["bird_eye"]]
        _append_scaled_ellipsoid(bm, (0.0, 0.03, 0.06), (0.145, 0.30, 0.125), 0, subdivisions=2)
        _append_scaled_ellipsoid(bm, (0.0, 0.08, 0.115), (0.115, 0.22, 0.085), 0, subdivisions=2, rot_euler=(-0.10, 0.0, 0.0))
        _append_scaled_ellipsoid(bm, (0.0, 0.34, 0.175), (0.062, 0.12, 0.042), 0, subdivisions=2, rot_euler=(-0.48, 0.0, 0.0))
        neck_pts = [Vector((0.0, -0.20, 0.11)), Vector((0.0, -0.27, 0.26)), Vector((0.0, -0.24, 0.43)), Vector((0.0, -0.29, 0.56))]
        _append_neck_tube(bm, neck_pts, [0.068, 0.048, 0.040, 0.038], segs=10, mat_idx=2)
        _append_scaled_ellipsoid(bm, (0.0, -0.31, 0.585), (0.048, 0.072, 0.046), 2, subdivisions=2)
        _append_scaled_ellipsoid(bm, (0.0, -0.40, 0.570), (0.028, 0.065, 0.019), 3, subdivisions=2, rot_euler=(0.12, 0.0, 0.0))
        _append_scaled_ellipsoid(bm, (0.0, -0.355, 0.605), (0.018, 0.018, 0.016), 3, subdivisions=1)
        for ex in (-0.036, 0.036):
            _append_scaled_ellipsoid(bm, (ex, -0.34, 0.602), (0.008, 0.008, 0.008), 4, subdivisions=1)
    else:
        is_drake = kind == "duck_drake"
        mat_list = [
            mats["duck_drake_body"] if is_drake else mats["duck_hen_body"],
            mats["duck_drake_breast"] if is_drake else mats["duck_hen_body"],
            mats["duck_drake_head"] if is_drake else mats["duck_hen_body"],
            mats["bird_bill_yellow"],
            mats["bird_eye"],
        ]
        _append_scaled_ellipsoid(bm, (0.0, 0.02, 0.04), (0.105, 0.205, 0.088), 0, subdivisions=2)
        _append_scaled_ellipsoid(bm, (0.0, -0.12, 0.065), (0.088, 0.095, 0.072), 1, subdivisions=2)
        _append_scaled_ellipsoid(bm, (0.0, 0.05, 0.082), (0.082, 0.145, 0.052), 0, subdivisions=2)
        _append_scaled_ellipsoid(bm, (0.0, 0.22, 0.105), (0.042, 0.085, 0.026), 0, subdivisions=1, rot_euler=(-0.42, 0.0, 0.0))
        neck_pts = [Vector((0.0, -0.14, 0.10)), Vector((0.0, -0.17, 0.18)), Vector((0.0, -0.185, 0.245))]
        _append_neck_tube(bm, neck_pts, [0.052, 0.038, 0.036], segs=9, mat_idx=2)
        _append_scaled_ellipsoid(bm, (0.0, -0.20, 0.258), (0.042, 0.058, 0.040), 2, subdivisions=2)
        _append_scaled_ellipsoid(bm, (0.0, -0.268, 0.244), (0.026, 0.048, 0.014), 3, subdivisions=1, rot_euler=(0.10, 0.0, 0.0))
        for ex in (-0.032, 0.032):
            _append_scaled_ellipsoid(bm, (ex, -0.22, 0.270), (0.007, 0.007, 0.007), 4, subdivisions=1)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    for m in mat_list:
        obj.data.materials.append(m)
    obj.location = Vector((0.0, 0.0, -50.0))
    link_obj(obj, "Courtyard_Bridge")
    return obj


def _build_lake_waterfowl(mats: dict, col: str):
    """Spawn a flock of 7 swimming ducks and 3 white geese on the south natural lake."""
    drake = _build_waterfowl_archetype("Src_Waterfowl_DuckDrake", "duck_drake", mats)
    hen = _build_waterfowl_archetype("Src_Waterfowl_DuckHen", "duck_hen", mats)
    goose = _build_waterfowl_archetype("Src_Waterfowl_GooseWhite", "goose_white", mats)

    duck_placements = (
        (drake, 10.2, -24.2, 22.0, 1.05),
        (hen,   11.1, -24.9, 18.0, 0.96),
        (drake, 12.1, -25.4, 12.0, 1.02),
        (hen,   10.6, -26.2, 28.0, 0.94),
        (hen,   12.8, -26.4, 6.0,  0.98),
        (drake, 11.7, -27.4, 34.0, 1.04),
        (hen,   13.3, -27.6, 15.0, 0.95),
    )
    for idx, (src, dx, dy, rot_deg, sc) in enumerate(duck_placements):
        instantiate_mesh(f"Waterfowl_Duck_{idx}", src, (dx, dy, NAT_LAKE_Z - 0.01), rot_z_deg=rot_deg, scale=(sc, sc, sc), collection=col)

    goose_placements = (
        (-8.6,  -23.4, -24.0, 1.08),
        (-9.6,  -24.8, -20.0, 1.02),
        (-10.8, -26.1, -18.0, 1.00),
    )
    for idx, (gx, gy, rot_deg, sc) in enumerate(goose_placements):
        instantiate_mesh(f"Waterfowl_Goose_{idx}", goose, (gx, gy, NAT_LAKE_Z - 0.015), rot_z_deg=rot_deg, scale=(sc, sc, sc), collection=col)


def _build_courtyard_cherry_bed_and_pool(mats: dict, col: str):
    """Build the courtyard late-cherry planter bed, outdoor dining deck, and shallow mirror pool."""
    stone = mats["bluestone"]
    teak = mats["wood_teak"]
    walnut = mats["wood_walnut"]
    rock = mats["boulder_rock"]
    lantern = mats["warm_lantern"]

    cx_t, cy_t, _ = CHERRY_TREE_POS
    add_cylinder("Courtyard_Cherry_Curb", (cx_t, cy_t, 0.085), 1.42, 0.13, mat=mats["plinth_granite"], collection=col, segments=28)
    bm_ms = bmesh.new()
    bmesh.ops.create_icosphere(bm_ms, subdivisions=3, radius=1.25)
    for v in bm_ms.verts:
        v.co.z = max(0.0, v.co.z * 0.16)
    ms_obj = create_mesh_obj("Courtyard_Cherry_Moss", bm_ms, mat=mats["moss_velvet"], collection=col, smooth=True)
    ms_obj.location = Vector((cx_t, cy_t, 0.05))
    for i, (ang_d, rad_d, sz_p) in enumerate((
        (0.3, 0.65, 0.11), (1.1, 0.94, 0.09), (2.2, 0.78, 0.10), (3.4, 1.04, 0.11),
        (4.5, 0.72, 0.08), (5.3, 0.96, 0.10), (0.8, 1.72, 0.08), (2.7, 1.80, 0.09), (4.8, 1.68, 0.08),
    )):
        px_p = cx_t + math.cos(ang_d) * rad_d
        py_p = cy_t + math.sin(ang_d) * rad_d
        pz_p = 0.18 if rad_d < 1.25 else 0.032
        add_box(f"Courtyard_Cherry_Petals_{i}", (px_p, py_p, pz_p), (sz_p * 1.4, sz_p, 0.012), mat=mats["cherry_petal"], collection=col, rot_z_deg=i * 37.0)

    # Courtyard West Floating Outdoor Dining Deck & Shallow Mirror Pool
    add_box_bounds("Courtyard_DiningDeck", -6.50, -2.50, 0.55, 3.80, 0.02, 0.11, mat=teak, collection=col)
    add_box_bounds("Courtyard_DiningStep", -6.10, -2.90, 0.35, 0.55, 0.02, 0.07, mat=stone, collection=col)
    add_cylinder("Courtyard_OutTable_Top", (-4.50, 2.20, 0.85), 0.72, 0.055, mat=mats["travertine"], collection=col, segments=28)
    add_cylinder("Courtyard_OutTable_Ped", (-4.50, 2.20, 0.46), 0.24, 0.72, mat=walnut, collection=col, segments=16)
    add_cylinder("Courtyard_OutTable_Lantern", (-4.50, 2.20, 0.96), 0.09, 0.16, mat=lantern, collection=col, segments=14)
    for ci, c_ang in enumerate((25.0, 115.0, 205.0, 295.0)):
        rad_c = math.radians(c_ang)
        _add_outdoor_chair(f"Courtyard_OutChair_{ci}", -4.50 + 1.05 * math.cos(rad_c), 2.20 + 1.05 * math.sin(rad_c), 0.11, c_ang + 90.0, teak, mats["fabric_linen"], col)

    add_box_bounds("Courtyard_MirrorPool_CurbS", -6.30, -2.60, -1.28, -1.14, 0.01, 0.15, mat=mats["plinth_granite"], collection=col)
    add_box_bounds("Courtyard_MirrorPool_CurbN", -6.30, -2.60, 0.24, 0.38, 0.01, 0.15, mat=mats["plinth_granite"], collection=col)
    add_box_bounds("Courtyard_MirrorPool_CurbW", -6.30, -6.16, -1.28, 0.38, 0.01, 0.15, mat=mats["plinth_granite"], collection=col)
    add_box_bounds("Courtyard_MirrorPool_CurbE", -2.74, -2.60, -1.28, 0.38, 0.01, 0.15, mat=mats["plinth_granite"], collection=col)
    add_box_bounds("Courtyard_MirrorPool_Bed", -6.16, -2.74, -1.14, 0.24, -0.02, 0.03, mat=mats["roof_ridge"], collection=col)
    add_box_bounds("Courtyard_MirrorPool_Water", -6.15, -2.75, -1.13, 0.23, 0.085, 0.095, mat=mats["water_artificial"], collection="Water")
    for mi, (mx, my, mr) in enumerate(((-5.35, -0.45, 0.32), (-3.55, -0.58, 0.24))):
        bm_mp = bmesh.new()
        bmesh.ops.create_icosphere(bm_mp, subdivisions=2, radius=mr)
        for v in bm_mp.verts:
            v.co.z *= 0.45
        m_obj = create_mesh_obj(f"Courtyard_MirrorRock_{mi}", bm_mp, mat=rock, collection=col, smooth=True)
        m_obj.location = Vector((mx, my, 0.10))


def _build_lakeside_bench(mats: dict, col: str):
    """Build SW lakeside panoramic viewing bench."""
    stone = mats["bluestone"]
    teak = mats["wood_teak"]
    lantern = mats["warm_lantern"]

    add_box_bounds("Lakeside_Bench_Pad", -12.6, -9.0, -13.6, -11.5, 0.01, 0.05, mat=stone, collection=col)
    for sy_b in (-11.10, -10.50):
        add_box(f"SteppingStone_Bench_{sy_b:.2f}", (-10.8, sy_b, 0.045), (1.15, 0.46, 0.028), mat=mats["travertine"], collection=col, bevel=0.008)
    for bx_p in (-11.95, -9.65):
        add_box(f"Lakeside_Bench_Pier_{bx_p:.2f}", (bx_p, -12.25, 0.24), (0.22, 0.68, 0.40), mat=mats["plinth_granite"], collection=col, bevel=0.015)
        _add_aman_bollard(f"GardenBollard_Bench_{bx_p:.2f}", bx_p + (-0.45 if bx_p < -10.8 else 0.45), -12.75, 0.05, mats["bronze_frame"], lantern, col)
    add_box("Lakeside_Bench_Seat", (-10.8, -12.25, 0.46), (2.72, 0.62, 0.075), mat=teak, collection=col, bevel=0.015)
    add_box("Lakeside_Bench_Cushion", (-10.8, -12.28, 0.525), (2.32, 0.54, 0.065), mat=mats["fabric_linen"], collection=col, bevel=0.02)
    b_back = add_box("Lakeside_Bench_Back", (-10.8, -11.92, 0.74), (2.72, 0.07, 0.48), mat=teak, collection=col, bevel=0.015)
    b_back.rotation_euler = (math.radians(-14.0), 0.0, 0.0)


def _build_east_zen_garden(mats: dict, col: str):
    """Build East Zen dry-landscape moss garden, woodland stroll steps, tea deck and bamboo fountain."""
    stone = mats["bluestone"]
    teak = mats["wood_teak"]
    walnut = mats["wood_walnut"]
    cedar = mats["wood_cedar"]
    rock = mats["boulder_rock"]
    lantern = mats["warm_lantern"]

    add_box_bounds("EastZen_Gravel", 16.0, 20.8, 4.2, 11.4, 0.005, 0.042, mat=mats["raked_gravel"], collection=col, bevel=0.008)
    add_box_bounds("EastZen_Curb_W", 15.88, 16.0, 4.10, 11.50, 0.01, 0.10, mat=mats["plinth_granite"], collection=col)
    add_box_bounds("EastZen_Curb_E", 20.8, 20.92, 4.10, 11.50, 0.01, 0.10, mat=mats["plinth_granite"], collection=col)
    add_box_bounds("EastZen_Curb_S", 16.0, 20.8, 4.08, 4.20, 0.01, 0.10, mat=mats["plinth_granite"], collection=col)
    add_box_bounds("EastZen_Curb_N", 16.0, 20.8, 11.40, 11.52, 0.01, 0.10, mat=mats["plinth_granite"], collection=col)
    for r_i, r_rad in enumerate((1.15, 1.55, 1.95)):
        bm_ring = bmesh.new()
        segs_r = 28
        for si in range(segs_r):
            a0 = 2.0 * math.pi * si / segs_r
            a1 = 2.0 * math.pi * (si + 1) / segs_r
            r_in, r_out = r_rad - 0.04, r_rad + 0.04
            v00 = bm_ring.verts.new((18.6 + math.cos(a0) * r_in, 8.8 + math.sin(a0) * r_in, 0.045))
            v10 = bm_ring.verts.new((18.6 + math.cos(a0) * r_out, 8.8 + math.sin(a0) * r_out, 0.045))
            v11 = bm_ring.verts.new((18.6 + math.cos(a1) * r_out, 8.8 + math.sin(a1) * r_out, 0.058))
            v01 = bm_ring.verts.new((18.6 + math.cos(a1) * r_in, 8.8 + math.sin(a1) * r_in, 0.058))
            bm_ring.faces.new((v00, v10, v11, v01))
        create_mesh_obj(f"EastZen_RakeWave_{r_i}", bm_ring, mat=mats["travertine"], collection=col, smooth=True)

    for mi, (mx_m, my_m, rx_m, ry_m, hz_m) in enumerate(((18.6, 8.8, 0.95, 0.80, 0.16), (17.4, 5.8, 0.78, 0.62, 0.14))):
        bm_ms = bmesh.new()
        bmesh.ops.create_icosphere(bm_ms, subdivisions=3, radius=1.0)
        for v in bm_ms.verts:
            v.co.x *= rx_m * (1.0 + 0.12 * math.sin(v.co.y * 4.0))
            v.co.y *= ry_m * (1.0 + 0.12 * math.cos(v.co.x * 4.0))
            v.co.z = max(0.0, v.co.z * hz_m)
        ms_obj = create_mesh_obj(f"EastZen_MossMound_{mi}", bm_ms, mat=mats["moss_velvet"], collection=col, smooth=True)
        ms_obj.location = Vector((mx_m, my_m, 0.03))

    for ri, (rx_r, ry_r, sx_r, sy_r, sz_r, rot_r) in enumerate((
        (18.7, 9.0, 0.62, 0.48, 0.88, 18.0),
        (17.9, 8.2, 0.56, 0.42, 0.48, -28.0),
        (17.4, 5.8, 0.52, 0.40, 0.36, 42.0),
    )):
        bm_zr = bmesh.new()
        bmesh.ops.create_icosphere(bm_zr, subdivisions=3, radius=0.55)
        for v in bm_zr.verts:
            n = 1.0 + 0.20 * math.sin(v.co.x * 5.5 + ri) + 0.14 * math.cos(v.co.z * 6.0 - v.co.y * 4.0)
            v.co.x *= sx_r * n
            v.co.y *= sy_r * n
            v.co.z *= sz_r * n
        zr_obj = create_mesh_obj(f"EastZen_Rock_{ri}", bm_zr, mat=rock, collection=col, smooth=True, uv_scale=0.8)
        zr_obj.location = Vector((rx_r, ry_r, sz_r * 0.28 + 0.04))
        zr_obj.rotation_euler = (0.0, 0.0, math.radians(rot_r))

    woodland_steps = [
        (15.55, 1.35), (16.45, 1.25), (17.40, 1.25), (18.35, 1.25), (19.30, 1.30),
        (16.65, 0.15), (17.15, -1.55), (16.95, -3.45), (16.40, -5.35), (15.85, -7.20), (15.40, -8.75),
        (15.55, 3.70), (15.50, 11.95), (16.85, 12.60), (18.60, 12.55), (19.95, 11.80),
    ]
    for si, (sx_t, sy_t) in enumerate(woodland_steps):
        add_box(f"SteppingStone_EastGarden_{si}", (sx_t, sy_t, 0.028), (0.78, 0.62, 0.042), mat=stone, collection=col, rot_z_deg=(si * 29.0) % 40.0 - 20.0, bevel=0.012)

    eb_z = 0.14
    add_box_bounds("EastForest_Deck_Step", 19.85, 20.40, 0.40, 2.20, 0.01, 0.08, mat=mats["plinth_granite"], collection=col)
    add_box_bounds("EastForest_Deck_Platform", 20.40, 24.80, -0.80, 3.40, 0.02, eb_z, mat=teak, collection=col)
    arbor_z = 2.68
    for ax_p, ay_p in ((24.65, -0.65), (24.65, 3.25), (20.55, 3.25), (22.40, -0.65)):
        add_box_bounds(f"EastForest_ArborPost_{ax_p:.2f}_{ay_p:.2f}", ax_p - 0.045, ax_p + 0.045, ay_p - 0.045, ay_p + 0.045, eb_z, arbor_z, mat=mats["bronze_frame"], collection=col)
    add_box_bounds("EastForest_ArborBeamE", 24.58, 24.72, -0.72, 3.32, arbor_z - 0.04, arbor_z + 0.10, mat=mats["bronze_frame"], collection=col)
    add_box_bounds("EastForest_ArborBeamW", 22.34, 22.46, -0.72, 3.32, arbor_z - 0.04, arbor_z + 0.10, mat=mats["bronze_frame"], collection=col)
    add_box_bounds("EastForest_ArborBeamN", 20.50, 24.72, 3.18, 3.32, arbor_z - 0.04, arbor_z + 0.10, mat=mats["bronze_frame"], collection=col)
    add_box_bounds("EastForest_ArborBeamS", 22.34, 24.72, -0.72, -0.58, arbor_z - 0.04, arbor_z + 0.10, mat=mats["bronze_frame"], collection=col)
    for si_a in range(11):
        sy_a = -0.50 + (3.15 - (-0.50)) * (si_a / 10.0)
        add_box_bounds(f"EastForest_ArborSlat_{si_a}", 22.36, 24.72, sy_a - 0.025, sy_a + 0.025, arbor_z + 0.03, arbor_z + 0.12, mat=cedar, collection=col)
    add_cylinder("EastForest_LanternCord", (23.25, 1.30, arbor_z - 0.22), 0.012, 0.44, mat=mats["bronze_frame"], collection=col, segments=8)
    add_cylinder("EastForest_HangLantern", (23.25, 1.30, arbor_z - 0.50), 0.14, 0.24, mat=lantern, collection=col, segments=14)

    add_box("EastForest_TeaTable", (22.85, 1.30, eb_z + 0.18), (0.92, 1.35, 0.32), mat=walnut, collection=col, bevel=0.018)
    add_cylinder("EastForest_Teapot", (22.85, 1.30, eb_z + 0.40), 0.075, 0.11, mat=mats["ceramic_white"], collection=col, segments=14)
    add_cylinder("EastForest_TeaCup1", (22.72, 1.05, eb_z + 0.37), 0.032, 0.045, mat=mats["ceramic_white"], collection=col, segments=12)
    add_cylinder("EastForest_TeaCup2", (22.98, 1.55, eb_z + 0.37), 0.032, 0.045, mat=mats["ceramic_white"], collection=col, segments=12)
    for cy_f, cmat_f in ((0.40, mats["fabric_linen"]), (2.20, mats["fabric_terracotta"]), (1.30, mats["fabric_sage"])):
        cx_f = 21.90 if cy_f == 1.30 else 22.85
        add_cylinder(f"EastForest_Cushion_{cy_f:.2f}", (cx_f, cy_f, eb_z + 0.05), 0.30, 0.09, mat=cmat_f, collection=col, segments=16)
    for st_i, (sx_s, sy_s) in enumerate(((21.25, -1.75), (22.65, -1.95))):
        add_cylinder(f"EastForest_StoneStool_{st_i}", (sx_s, sy_s, 0.20), 0.34, 0.36, mat=rock, collection=col, segments=12)

    fx_b, fy_b, _ = BAMBOO_FOUNTAIN_POS
    add_cylinder("Study_BambooFountain_Pad", (fx_b, fy_b, 0.025), 0.68, 0.04, mat=mats["plinth_granite"], collection=col, segments=18)
    add_cylinder("Study_BambooFountain_Basin", (fx_b, fy_b, 0.22), 0.42, 0.36, mat=rock, collection=col, segments=18)
    add_cylinder("Study_BambooFountain_Water", (fx_b, fy_b, 0.39), 0.33, 0.02, mat=mats["water_artificial"], collection="Water", segments=18)
    add_cylinder("Study_BambooFountain_Stand", (fx_b + 0.36, fy_b, 0.38), 0.045, 0.68, mat=mats["bamboo_green"], collection=col, segments=10)
    sp = add_cylinder("Study_BambooFountain_Spout", (fx_b + 0.14, fy_b, 0.62), 0.032, 0.56, mat=mats["bamboo_green"], collection=col, segments=10)
    sp.rotation_euler = (0.0, math.radians(78.0), 0.0)
    add_cylinder("Study_BambooFountain_Stream", (fx_b - 0.10, fy_b, 0.48), 0.016, 0.18, mat=mats["water_foam"], collection="Water", segments=8)


def _build_entrance_and_bollards(mats: dict, col: str):
    """Build north road-junction stele, entrance gate piers, and garden bollards."""
    stone = mats["bluestone"]
    rock = mats["boulder_rock"]
    lantern = mats["warm_lantern"]

    ex_s, ey_s, _ = ENTRANCE_STELE_POS
    add_box("Entry_StonePad", (ex_s, ey_s, 0.025), (2.85, 3.25, 0.05), mat=stone, collection=col, rot_z_deg=-32.0, bevel=0.012)
    add_box("Entry_StoneBase", (ex_s, ey_s, 0.18), (1.05, 2.35, 0.32), mat=rock, collection=col, rot_z_deg=-32.0, bevel=0.05)
    add_box("Entry_StoneStele", (ex_s, ey_s, 1.18), (0.38, 1.65, 1.85), mat=mats["plinth_granite"], collection=col, rot_z_deg=-32.0, bevel=0.03)
    add_box("Entry_StoneInlay", (ex_s + 0.18, ey_s + 0.12, 1.26), (0.04, 0.28, 1.22), mat=mats["brass_handle"], collection=col, rot_z_deg=-32.0)
    add_box("Entry_StoneLight", (ex_s + 0.38, ey_s + 0.24, 0.06), (0.18, 0.65, 0.06), mat=lantern, collection=col, rot_z_deg=-32.0)

    for gp_side, gp_x in (("W", -20.10), ("E", -13.70)):
        add_box(f"EntryGate_PierBase_{gp_side}", (gp_x, 80.50, 0.14), (0.58, 0.58, 0.28), mat=rock, collection=col, bevel=0.03)
        add_box(f"EntryGate_PierCol_{gp_side}", (gp_x, 80.50, 0.72), (0.44, 0.44, 0.90), mat=mats["plinth_granite"], collection=col, bevel=0.02)
        add_box(f"EntryGate_PierGlow_{gp_side}", (gp_x, 80.50, 1.24), (0.28, 0.28, 0.16), mat=lantern, collection=col)
        add_box(f"EntryGate_PierCap_{gp_side}", (gp_x, 80.50, 1.35), (0.50, 0.50, 0.06), mat=mats["bronze_frame"], collection=col, bevel=0.01)

    for bi, (bx_l, by_l) in enumerate((
        (16.95, 0.45), (15.65, 4.10), (15.65, 11.45), (21.15, 11.45),
        (15.75, -4.10), (20.15, 3.30), (20.15, -0.70), (-14.10, 77.50),
        (-19.70, 77.50), (2.75, -0.15), (-2.30, -0.45),
    )):
        _add_aman_bollard(f"GardenBollard_{bi}", bx_l, by_l, 0.02, mats["bronze_frame"], lantern, col)


def build_courtyard_and_bridge(mats: dict):
    col = "Courtyard_Bridge"
    _build_courtyard_paths(mats, col)
    _build_south_bridge_and_boat(mats, col)
    _build_lake_waterfowl(mats, col)
    _add_hex_pavilion(mats)
    _build_courtyard_cherry_bed_and_pool(mats, col)
    _build_lakeside_bench(mats, col)
    _build_east_zen_garden(mats, col)
    _build_entrance_and_bollards(mats, col)
