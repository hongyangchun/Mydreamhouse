"""
v2 Courtyard, Bluestone Paths, Stone Lanterns, Detailed South Wooden Bridge & Pier,
and Iconic Hexagonal Red-Roofed Neo-Chinese Pavilion with Curved Upturned Flying Eaves (`飞檐翘角`),
Lattice Railings, Carved Benches & Tasseled Red Silk Lantern.
"""
import math
import bpy
import bmesh
from mathutils import Vector, Matrix

from config import NAT_LAKE_Z, ART_LAKE_Z, PAVILION_POS, link_obj
from terrain_water import terrain_height_at
from mesh_utils import create_mesh_obj, add_box, add_box_bounds, add_cylinder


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
            res = bmesh.ops.create_cube(bm_r, size=1.0)
            bmesh.ops.scale(bm_r, vec=Vector((0.08, 0.08, seg_v.length + 0.04)), verts=res["verts"])
            rot_m = seg_v.normalized().to_track_quat("Z", "Y").to_matrix()
            bmesh.ops.rotate(bm_r, cent=Vector((0, 0, 0)), matrix=rot_m, verts=res["verts"])
            bmesh.ops.translate(bm_r, vec=mid, verts=res["verts"])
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
    ramp_e_in = add_box("Collider_PavRamp_E_In", (-19.92, -6.8, 0.21), (0.85, 1.24, 0.10), mat=walnut, collection="Colliders_Walkable")
    ramp_e_in.rotation_euler = (0.0, math.radians(16.0), 0.0)
    ramp_e_in["collider_only"] = True
    ramp_e_out = add_box("Collider_PavRamp_E_Out", (-15.92, -6.8, 0.07), (0.65, 1.24, 0.08), mat=walnut, collection="Colliders_Walkable")
    ramp_e_out.rotation_euler = (0.0, math.radians(10.0), 0.0)
    ramp_e_out["collider_only"] = True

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
    ramp_s_in = add_box("Collider_PavRamp_S_In", (-22.0, -8.92, 0.21), (1.24, 0.85, 0.10), mat=walnut, collection="Colliders_Walkable")
    ramp_s_in.rotation_euler = (math.radians(16.0), 0.0, 0.0)
    ramp_s_in["collider_only"] = True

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
    ramp_wf_out = add_box("Collider_WfBridge_Out", (-18.42, -13.80, 0.07), (0.65, 1.24, 0.08), mat=walnut, collection="Colliders_Walkable")
    ramp_wf_out.rotation_euler = (0.0, math.radians(10.0), 0.0)
    ramp_wf_out["collider_only"] = True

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
            rb = bmesh.ops.create_cube(bm_bpick, size=1.0)
            bmesh.ops.scale(bm_bpick, vec=Vector((0.02, 0.02, 0.88)), verts=rb["verts"])
            bmesh.ops.translate(bm_bpick, vec=Vector((px_b, py_b, br_z + 0.54)), verts=rb["verts"])
    create_mesh_obj("Pavilion_Bridges_SafetyPickets", bm_bpick, mat=mats["bronze_frame"], collection=col)

    # --- Artificial Lake Circumference Waterside Safety Guardrail (`ArtLake_SafetyFence_*`) ---
    # 1.05m tall dark bronze + walnut handrail + <=10cm child-safe vertical pickets wrapping pond banks
    # while leaving East Bridge (ang near 0) and South Waterfall Bridge (ang near -1.57) open!
    bm_fpost = bmesh.new()
    bm_frail = bmesh.new()
    bm_fpick = bmesh.new()
    bm_fglow = bmesh.new()

    def _pond_pt(ang_rad: float):
        wob = 1.0 + 0.10 * math.sin(3 * ang_rad + 0.6) + 0.06 * math.cos(5 * ang_rad)
        fx = -22.0 + math.cos(ang_rad) * 6.22 * wob
        fy = -6.8 + math.sin(ang_rad) * 7.56 * wob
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
            rp = bmesh.ops.create_cube(bm_fpost, size=1.0)
            bmesh.ops.scale(bm_fpost, vec=Vector((0.065, 0.065, 1.06)), verts=rp["verts"])
            bmesh.ops.translate(bm_fpost, vec=pt + Vector((0, 0, 0.53)), verts=rp["verts"])
            if i % 4 == 0:
                rg = bmesh.ops.create_cube(bm_fglow, size=1.0)
                bmesh.ops.scale(bm_fglow, vec=Vector((0.085, 0.085, 0.09)), verts=rg["verts"])
                bmesh.ops.translate(bm_fglow, vec=pt + Vector((0, 0, 1.11)), verts=rg["verts"])
            if i < n_posts - 1:
                p_next = pts_arc[i + 1]
                seg_v = p_next - pt
                seg_l = seg_v.length
                mid = 0.5 * (pt + p_next)
                rot_z = Matrix.Rotation(math.atan2(seg_v.y, seg_v.x), 3, "Z")
                for rz_h, r_sz in ((1.04, Vector((seg_l + 0.04, 0.06, 0.05))), (0.10, Vector((seg_l + 0.04, 0.04, 0.045)))):
                    rr = bmesh.ops.create_cube(bm_frail, size=1.0)
                    bmesh.ops.scale(bm_frail, vec=r_sz, verts=rr["verts"])
                    bmesh.ops.rotate(bm_frail, cent=Vector((0, 0, 0)), matrix=rot_z, verts=rr["verts"])
                    bmesh.ops.translate(bm_frail, vec=mid + Vector((0, 0, rz_h)), verts=rr["verts"])
                n_pk = max(4, int(seg_l / 0.105))
                for pi in range(1, n_pk):
                    pf = pi / n_pk
                    pk_pt = pt.lerp(p_next, pf)
                    rpk = bmesh.ops.create_cube(bm_fpick, size=1.0)
                    bmesh.ops.scale(bm_fpick, vec=Vector((0.02, 0.02, 0.94)), verts=rpk["verts"])
                    bmesh.ops.translate(bm_fpick, vec=pk_pt + Vector((0, 0, 0.57)), verts=rpk["verts"])

    create_mesh_obj("ArtLake_SafetyFence_Posts", bm_fpost, mat=mats["bronze_frame"], collection=col)
    create_mesh_obj("ArtLake_SafetyFence_Rails", bm_frail, mat=walnut, collection=col)
    create_mesh_obj("ArtLake_SafetyFence_Pickets", bm_fpick, mat=mats["bronze_frame"], collection=col)
    create_mesh_obj("ArtLake_SafetyFence_CapsGlow", bm_fglow, mat=mats["warm_lantern"], collection=col)


def build_courtyard_and_bridge(mats: dict):
    col = "Courtyard_Bridge"
    lawn = mats["grass_lawn"]
    stone = mats["bluestone"]
    teak = mats["wood_teak"]
    walnut = mats["wood_walnut"]
    cedar = mats["wood_cedar"]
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

    # 3. South Wooden Bridge & Lakeside Viewing Pier (木桥)
    bridge_z = 0.08
    y_cursor = -15.2
    p_idx = 0
    while y_cursor > -23.4:
        add_box(f"Bridge_Plank_{p_idx}", (0.0, y_cursor, bridge_z), (3.1, 0.24, 0.06), mat=teak, collection=col, bevel=0.006)
        y_cursor -= 0.28
        p_idx += 1

    # Continuous smooth invisible bridge collider deck (zero micro-bouncing across 4cm plank gaps in FPS!)
    br_col = add_box_bounds("Collider_SouthBridge_Deck", -1.48, 1.48, -23.45, -15.05, 0.03, bridge_z + 0.03, mat=teak, collection="Colliders_Walkable")
    br_col["collider_only"] = True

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

    # Low stepped boat mooring dock on East edge of Pier_Deck + angled support stringers + Handcrafted Concave Wooden Skiff (`Lake_Boat_Root`)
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
    boat_root.location = Vector((5.15, -25.20, NAT_LAKE_Z + 0.04))
    boat_root.rotation_euler = (0.0, 0.0, math.radians(-8.0))

    # Sculpted curved wooden boat hull w/ true hollowed concave cockpit!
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

    # =========================================================================
    # 4. ARTIFICIAL LAKE OCTAGONAL RED PAVILION & WATERFALL LOOP BRIDGES
    # =========================================================================
    _add_hex_pavilion(mats)

    # =========================================================================
    # 5. V4 COURTYARD SWING + OUTDOOR DINING DECK & MIRROR POOL
    # =========================================================================
    # 5a. Sculptural Walnut & Cedar Timber Garden Swing (X=4.35, Y=1.15, angled -22° toward Pavilion & 5x Lake!)
    sw_x, sw_y, sw_rot = 4.35, 1.15, -22.0
    ang_sw = math.radians(sw_rot)
    ca_s, sa_s = math.cos(ang_sw), math.sin(ang_sw)
    add_box("Courtyard_Swing_Pad", (sw_x, sw_y, 0.025), (2.95, 2.35, 0.04), mat=stone, collection=col, rot_z_deg=sw_rot, bevel=0.01)
    # Approach stepping stones from Path_EW_Cross_E (Y=-1.7)
    for sy_step in (-1.15, -0.45):
        add_box(f"SteppingStone_Swing_{sy_step:.2f}", (sw_x - 0.15, sy_step, 0.045), (1.05, 0.48, 0.03), mat=mats["travertine"], collection=col, bevel=0.008)
    for side_s, sx_l in (("L", -1.12), ("R", 1.12)):
        for fy in (-0.62, 0.62):
            px_w = sw_x + sx_l * ca_s - fy * sa_s
            py_w = sw_y + sx_l * sa_s + fy * ca_s
            tilt_x = math.radians(13.0 if fy < 0 else -13.0)
            p_obj = add_box(f"Swing_Post_{side_s}_{fy:.1f}", (px_w * 1.0, py_w * 1.0, 1.28), (0.10, 0.10, 2.58), mat=walnut, collection=col, bevel=0.01)
            # Tilt legs inward toward top header bar along swing's local frame
            dx_in = (0.28 if fy > 0 else -0.28)
            p_obj.location = Vector((
                sw_x + sx_l * ca_s - (fy * 0.52) * sa_s,
                sw_y + sx_l * sa_s + (fy * 0.52) * ca_s,
                1.28,
            ))
            p_obj.rotation_euler = (tilt_x, 0.0, ang_sw)
        # Granite post footings
        add_box(f"Swing_Plinth_{side_s}", (sw_x + sx_l * ca_s, sw_y + sx_l * sa_s, 0.07), (0.24, 1.48, 0.08), mat=mats["plinth_granite"], collection=col, rot_z_deg=sw_rot)
        add_cylinder(f"Swing_Lantern_{side_s}", (sw_x + sx_l * 0.88 * ca_s, sw_y + sx_l * 0.88 * sa_s, 2.38), 0.09, 0.16, mat=lantern, collection=col, segments=12)
    # Top Beam + Pergola Trellis Slats
    add_box("Swing_TopBeam", (sw_x, sw_y, 2.54), (2.72, 0.14, 0.15), mat=walnut, collection=col, rot_z_deg=sw_rot, bevel=0.012)
    for ts_o in (-0.34, 0.0, 0.34):
        add_box(f"Swing_Trellis_{ts_o:.2f}", (sw_x - ts_o * sa_s, sw_y + ts_o * ca_s, 2.66), (2.90, 0.06, 0.08), mat=cedar, collection=col, rot_z_deg=sw_rot)
    # 4 Suspension Ropes & Hanging Contoured Teak Swing Seat parented to `Swing_Pivot` for live Three.js swinging!
    swing_pivot = bpy.data.objects.new("Swing_Pivot", None)
    link_obj(swing_pivot, col)
    swing_pivot.location = Vector((sw_x, sw_y, 2.54))
    swing_pivot.rotation_euler = (0.0, 0.0, ang_sw)
    for rx_o in (-0.72, 0.72):
        for ry_o in (-0.22, 0.22):
            r_obj = add_cylinder(f"Swing_Rope_{rx_o:.1f}_{ry_o:.1f}", (rx_o, ry_o, -1.04), 0.013, 2.08, mat=mats["brass_handle"], collection=col, segments=8)
            r_obj.parent = swing_pivot
    sf_obj = add_box("Swing_SeatFrame", (0.0, 0.0, -2.08), (1.54, 0.62, 0.07), mat=teak, collection=col, bevel=0.015)
    sp_obj = add_box("Swing_SeatPad", (0.0, 0.0, -2.015), (1.44, 0.54, 0.07), mat=mats["fabric_linen"], collection=col, bevel=0.025)
    sb_obj = add_box("Swing_SeatBack", (0.0, 0.27, -1.76), (1.50, 0.07, 0.46), mat=teak, collection=col, bevel=0.015)
    for obj_s in (sf_obj, sp_obj, sb_obj):
        obj_s.parent = swing_pivot
    for px_o in (-0.42, 0.42):
        pil = add_box(
            f"Swing_Pillow_{px_o:.2f}",
            (px_o, 0.14, -1.86),
            (0.38, 0.14, 0.30),
            mat=mats["fabric_terracotta"], collection=col, rot_z_deg=(8.0 if px_o < 0 else -8.0), bevel=0.03,
        )
        pil.parent = swing_pivot

    # 5b. Courtyard West Floating Outdoor Dining Deck & Shallow Mirror Pool (X in [-6.5, -2.5], Y in [-1.25, 3.8])
    add_box_bounds("Courtyard_DiningDeck", -6.50, -2.50, 0.55, 3.80, 0.02, 0.11, mat=teak, collection=col)
    add_box_bounds("Courtyard_DiningStep", -6.10, -2.90, 0.35, 0.55, 0.02, 0.07, mat=stone, collection=col)
    add_cylinder("Courtyard_OutTable_Top", (-4.50, 2.20, 0.85), 0.72, 0.055, mat=mats["travertine"], collection=col, segments=28)
    add_cylinder("Courtyard_OutTable_Ped", (-4.50, 2.20, 0.46), 0.24, 0.72, mat=walnut, collection=col, segments=16)
    add_cylinder("Courtyard_OutTable_Lantern", (-4.50, 2.20, 0.96), 0.09, 0.16, mat=lantern, collection=col, segments=14)
    for ci, c_ang in enumerate((25.0, 115.0, 205.0, 295.0)):
        rad_c = math.radians(c_ang)
        _add_outdoor_chair(f"Courtyard_OutChair_{ci}", -4.50 + 1.05 * math.cos(rad_c), 2.20 + 1.05 * math.sin(rad_c), 0.11, c_ang + 90.0, teak, mats["fabric_linen"], col)

    # Shallow Granite Mirror Reflecting Pool (Y in [-1.25, 0.35], clear of Path_EW_Cross_W at Y=-1.7!)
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

    # =========================================================================
    # 6. SW LAKESIDE PANORAMIC VIEWING BENCH (X=-10.8, Y=-12.6 facing 262m Lake)
    # =========================================================================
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

    # =========================================================================
    # 7. EAST ORIENTAL MOSS-STONE ZEN GARDEN, WOODLAND TRAIL & FOREST TEA DECK
    # =========================================================================
    # 7a. Zen Dry-Landscape Moss & Boulder Court (`枯山水苔石微景`, X in [16.0, 20.8], Y in [4.2, 11.4])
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

    # 7b. Meandering Natural Bluestone Woodland Stroll Loop (zero ditch — effortless woodland walking!)
    woodland_steps = [
        (15.55, 1.35), (16.45, 1.25), (17.40, 1.25), (18.35, 1.25), (19.30, 1.30),  # East Garden Path -> Forest Tea Deck Step
        (16.65, 0.15), (17.15, -1.55), (16.95, -3.45), (16.40, -5.35), (15.85, -7.20), (15.40, -8.75),  # South Woodland Loop
        (15.55, 3.70), (15.50, 11.95), (16.85, 12.60), (18.60, 12.55), (19.95, 11.80),  # North Zen Court Frame Loop
    ]
    for si, (sx_t, sy_t) in enumerate(woodland_steps):
        add_box(f"SteppingStone_EastGarden_{si}", (sx_t, sy_t, 0.028), (0.78, 0.62, 0.042), mat=stone, collection=col, rot_z_deg=(si * 29.0) % 40.0 - 20.0, bevel=0.012)

    # 7c. Expanded Forest Shade Tea & Yoga Pavilion Deck (X=20.4..24.8, Y=-0.8..3.4, nestled directly on mossy woodland floor)
    eb_z = 0.14
    add_box_bounds("EastForest_Deck_Step", 19.85, 20.40, 0.40, 2.20, 0.01, 0.08, mat=mats["plinth_granite"], collection=col)
    add_box_bounds("EastForest_Deck_Platform", 20.40, 24.80, -0.80, 3.40, 0.02, eb_z, mat=teak, collection=col)
    # Architectural L-Shaped Bronze & Cedar Overhead Arbor Frame covering the East seating half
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

    # 7d. Zen Bamboo Fountain Outside Study East Window (Study_BambooFountain at X=16.15, Y=2.55!)
    fx_b, fy_b = 16.15, 2.55
    add_cylinder("Study_BambooFountain_Pad", (fx_b, fy_b, 0.025), 0.68, 0.04, mat=mats["plinth_granite"], collection=col, segments=18)
    add_cylinder("Study_BambooFountain_Basin", (fx_b, fy_b, 0.22), 0.42, 0.36, mat=rock, collection=col, segments=18)
    add_cylinder("Study_BambooFountain_Water", (fx_b, fy_b, 0.39), 0.33, 0.02, mat=mats["water_artificial"], collection="Water", segments=18)
    add_cylinder("Study_BambooFountain_Stand", (fx_b + 0.36, fy_b, 0.38), 0.045, 0.68, mat=mats["bamboo_green"], collection=col, segments=10)
    sp = add_cylinder("Study_BambooFountain_Spout", (fx_b + 0.14, fy_b, 0.62), 0.032, 0.56, mat=mats["bamboo_green"], collection=col, segments=10)
    sp.rotation_euler = (0.0, math.radians(78.0), 0.0)
    add_cylinder("Study_BambooFountain_Stream", (fx_b - 0.10, fy_b, 0.48), 0.016, 0.18, mat=mats["water_foam"], collection="Water", segments=8)

    # =========================================================================
    # 8. CHEF'S KITCHEN HERB GARDEN + WASH SINK + DRIVEWAY SIGNATURE STONE MONOLITH + SE STARLIGHT FIRE PIT
    # =========================================================================
    add_box_bounds("Kitchen_HerbGarden_Pad", -25.6, -20.4, 3.6, 7.4, 0.005, 0.035, mat=stone, collection=col)
    for hs_x in (-20.0, -19.4):
        add_box(f"SteppingStone_Herb_{hs_x:.1f}", (hs_x, 5.5, 0.04), (0.48, 0.88, 0.025), mat=mats["travertine"], collection=col, bevel=0.008)
    for bi, by_h in enumerate((4.35, 5.50, 6.65)):
        add_box_bounds(f"Kitchen_HerbBed_{bi}", -25.0, -21.2, by_h - 0.42, by_h + 0.42, 0.035, 0.48, mat=cedar, collection=col)
        add_box_bounds(f"Kitchen_HerbSoil_{bi}", -24.92, -21.28, by_h - 0.34, by_h + 0.34, 0.40, 0.46, mat=mats["mud_bed"], collection=col)
        for hi in range(6):
            hx = -24.60 + hi * 0.60
            hmat = mats["leaf_bright"] if (hi + bi) % 2 == 0 else mats["leaf_mid"]
            bm_hb = bmesh.new()
            bmesh.ops.create_icosphere(bm_hb, subdivisions=2, radius=0.18 + 0.04 * ((hi + bi) % 3))
            for v in bm_hb.verts:
                v.co.z *= 0.68
            hb_obj = create_mesh_obj(f"HerbTuft_{bi}_{hi}", bm_hb, mat=hmat, collection=col, smooth=False)
            hb_obj.location = Vector((hx, by_h + (0.06 if hi % 2 == 0 else -0.06), 0.56))

    # Herb Garden Granite Outdoor Wash Sink + Brass Faucet + Cedar Garden Tool Chest
    add_box_bounds("Herb_WashSink_Ped", -20.85, -20.42, 4.15, 4.75, 0.035, 0.72, mat=mats["plinth_granite"], collection=col)
    add_box_bounds("Herb_WashSink_Basin", -20.90, -20.38, 4.10, 4.80, 0.72, 0.86, mat=mats["travertine"], collection=col)
    add_cylinder("Herb_WashSink_Faucet", (-20.48, 4.45, 0.98), 0.018, 0.28, mat=mats["brass_handle"], collection=col, segments=10)
    add_box_bounds("Herb_ToolChest", -20.95, -20.45, 6.45, 7.15, 0.035, 0.46, mat=cedar, collection=col)

    # Signature Granite Monolith at Driveway Entry Corner (`X=-20.1, Y=2.1`)
    add_box("Entry_StoneBase", (-20.10, 2.10, 0.14), (0.95, 1.85, 0.28), mat=rock, collection=col, bevel=0.05)
    add_box("Entry_StoneStele", (-20.10, 2.10, 1.05), (0.34, 1.25, 1.62), mat=mats["plinth_granite"], collection=col, bevel=0.03)
    add_box("Entry_StoneInlay", (-19.91, 2.10, 1.15), (0.02, 0.24, 1.10), mat=mats["brass_handle"], collection=col)
    add_box("Entry_StoneLight", (-19.72, 2.10, 0.06), (0.14, 0.42, 0.06), mat=lantern, collection=col)

    # SE Lakeside Peninsula Sunken Starlight Fire Pit (`X=10.5, Y=-12.6`)
    fpx, fpy = 10.5, -12.6
    add_cylinder("SE_FirePit_Pad", (fpx, fpy, 0.03), 2.45, 0.05, mat=stone, collection=col, segments=28)
    for sy_fp in (-10.65, -9.95):
        add_box(f"SteppingStone_FirePit_{sy_fp:.2f}", (fpx, sy_fp, 0.045), (1.05, 0.46, 0.028), mat=mats["travertine"], collection=col, bevel=0.008)
    add_cylinder("SE_FirePit_Ring", (fpx, fpy, 0.22), 0.72, 0.34, mat=mats["plinth_granite"], collection=col, segments=24)
    add_cylinder("SE_FirePit_Bed", (fpx, fpy, 0.26), 0.56, 0.10, mat=mats["black_matte"], collection=col, segments=20)
    add_cylinder("SE_FirePit_Ember", (fpx, fpy, 0.33), 0.44, 0.06, mat=mats["fireplace_ember"], collection=col, segments=16)
    for fi, (fx_o, fy_o, fh_f, tilt_f) in enumerate(((0, 0, 0.38, 4), (-0.12, 0.08, 0.28, -10), (0.14, -0.06, 0.30, 8), (0.04, 0.14, 0.26, -6))):
        bm_fp = bmesh.new()
        bmesh.ops.create_cone(bm_fp, cap_ends=True, cap_tris=False, segments=8, radius1=0.09, radius2=0.008, depth=fh_f)
        fp_f = create_mesh_obj(f"FirePit_Flame_{fi}", bm_fp, mat=mats["fireplace_flame"], collection=col, smooth=True)
        fp_f.location = Vector((fpx + fx_o, fpy + fy_o, 0.42 + fh_f * 0.4))
        fp_f.rotation_euler = (math.radians(tilt_f), 0.0, 0.0)
    for b_idx, ang_fp in enumerate((38.0, 142.0, 218.0, 322.0)):
        rad_b = math.radians(ang_fp)
        bx_b, by_b = fpx + 1.72 * math.cos(rad_b), fpy + 1.72 * math.sin(rad_b)
        add_box(f"SE_FirePit_Bench_{b_idx}", (bx_b, by_b, 0.24), (0.48, 1.18, 0.38), mat=teak, collection=col, rot_z_deg=ang_fp, bevel=0.02)

    # =========================================================================
    # 9. AMAN-STYLE LOW GARDEN BOLLARD LIGHTS ALONG ZEN GARDEN, HERB GARDEN & FIRE PIT
    # =========================================================================
    for bi, (bx_l, by_l) in enumerate((
        (16.95, 0.45), (15.65, 4.10), (15.65, 11.45), (21.15, 11.45),
        (15.75, -4.10), (20.15, 3.30), (20.15, -0.70), (-20.85, 3.85),
        (-20.85, 7.15), (2.75, -0.15), (-2.30, -0.45), (8.35, -12.6), (12.65, -12.6),
    )):
        _add_aman_bollard(f"GardenBollard_{bi}", bx_l, by_l, 0.02, mats["bronze_frame"], lantern, col)
