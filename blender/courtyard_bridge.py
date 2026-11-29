"""
v2 Courtyard, Bluestone Paths, Stone Lanterns, Detailed South Wooden Bridge & Pier,
and Iconic Hexagonal Red-Roofed Neo-Chinese Pavilion with Curved Upturned Flying Eaves (`飞檐翘角`),
Lattice Railings, Carved Benches & Tasseled Red Silk Lantern.
"""
import math
import bpy
import bmesh
from mathutils import Vector, Matrix

from config import NAT_LAKE_Z, ART_LAKE_Z, PAVILION_POS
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
            add_box(f"Pavilion_TopRail_{i}", (mx, my, z_floor + 0.86), (seg_len - 0.14, 0.08, 0.06), mat=red_pillar, collection=col, rot_z_deg=seg_ang)
            add_box(f"Pavilion_MidRail_{i}", (mx, my, z_floor + 0.64), (seg_len - 0.16, 0.05, 0.04), mat=red_pillar, collection=col, rot_z_deg=seg_ang)
            for f_u in (-0.30, 0.0, 0.30):
                bx = mx + (cx2 - cx) * f_u
                by = my + (cy2 - cy) * f_u
                add_box(f"Pavilion_Bal_{i}_{f_u:.2f}", (bx, by, z_floor + 0.64), (0.04, 0.04, 0.42), mat=walnut, collection=col, rot_z_deg=seg_ang)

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
        add_cylinder(f"PavBridgeE_PostN_{bx:.1f}", (bx, -6.18, br_z + 0.44), 0.05, 0.92, mat=walnut, collection=col, segments=8)
        add_cylinder(f"PavBridgeE_PostS_{bx:.1f}", (bx, -7.42, br_z + 0.44), 0.05, 0.92, mat=walnut, collection=col, segments=8)
        add_cylinder(f"PavBridgeE_PileN_{bx:.1f}", (bx, -6.22, -0.55), 0.075, 1.30, mat=walnut, collection=col, segments=8)
        add_cylinder(f"PavBridgeE_PileS_{bx:.1f}", (bx, -7.38, -0.55), 0.075, 1.30, mat=walnut, collection=col, segments=8)
    add_box_bounds("PavBridgeE_RailN", -19.72, -16.06, -6.22, -6.14, br_z + 0.84, br_z + 0.91, mat=walnut, collection=col)
    add_box_bounds("PavBridgeE_RailS", -19.72, -16.06, -7.46, -7.38, br_z + 0.84, br_z + 0.91, mat=walnut, collection=col)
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
        add_cylinder(f"PavBridgeS_PostW_{by:.1f}", (-22.62, by, br_z + 0.44), 0.05, 0.92, mat=walnut, collection=col, segments=8)
        add_cylinder(f"PavBridgeS_PostE_{by:.1f}", (-21.38, by, br_z + 0.44), 0.05, 0.92, mat=walnut, collection=col, segments=8)
        add_cylinder(f"PavBridgeS_PileW_{by:.1f}", (-22.58, by, -0.55), 0.075, 1.30, mat=walnut, collection=col, segments=8)
        add_cylinder(f"PavBridgeS_PileE_{by:.1f}", (-21.42, by, -0.55), 0.075, 1.30, mat=walnut, collection=col, segments=8)
    add_box_bounds("PavBridgeS_RailW", -22.66, -22.58, -14.41, -9.05, br_z + 0.84, br_z + 0.91, mat=walnut, collection=col)
    add_box_bounds("PavBridgeS_RailE", -21.42, -21.34, -13.19, -9.05, br_z + 0.84, br_z + 0.91, mat=walnut, collection=col)
    ramp_s_in = add_box("Collider_PavRamp_S_In", (-22.0, -8.92, 0.21), (1.24, 0.85, 0.10), mat=walnut, collection="Colliders_Walkable")
    ramp_s_in.rotation_euler = (math.radians(16.0), 0.0, 0.0)
    ramp_s_in["collider_only"] = True

    # --- Waterfall Overlook Timber Bridge (X from -22.66 to -18.55, Y in [-14.45, -13.15], Z = 0.14m) ---
    # Connects Pavilion South Bridge landing right across the top of the stepped waterfall onto the South Lakeside Path!
    add_box_bounds("Waterfall_Overlook_Bridge", -22.66, -18.55, -14.45, -13.15, br_z - 0.10, br_z, mat=teak, collection=col)
    for wx in (-22.55, -21.25, -19.95, -18.65):
        add_cylinder(f"WfBridge_PostS_{wx:.1f}", (wx, -14.41, br_z + 0.44), 0.05, 0.92, mat=walnut, collection=col, segments=8)
        add_cylinder(f"WfBridge_PileS_{wx:.1f}", (wx, -14.35, -0.55), 0.075, 1.30, mat=walnut, collection=col, segments=8)
        if wx > -21.30:  # Keep north side open where Pavilion_Bridge_S joins at X in [-22.66, -21.34]
            add_cylinder(f"WfBridge_PostN_{wx:.1f}", (wx, -13.19, br_z + 0.44), 0.05, 0.92, mat=walnut, collection=col, segments=8)
            add_cylinder(f"WfBridge_PileN_{wx:.1f}", (wx, -13.25, -0.55), 0.075, 1.30, mat=walnut, collection=col, segments=8)
    add_box_bounds("WfBridge_RailS", -22.62, -18.60, -14.45, -14.37, br_z + 0.84, br_z + 0.91, mat=walnut, collection=col)
    add_box_bounds("WfBridge_RailN", -21.34, -18.60, -13.23, -13.15, br_z + 0.84, br_z + 0.91, mat=walnut, collection=col)
    ramp_wf_out = add_box("Collider_WfBridge_Out", (-18.42, -13.80, 0.07), (0.65, 1.24, 0.08), mat=walnut, collection="Colliders_Walkable")
    ramp_wf_out.rotation_euler = (0.0, math.radians(10.0), 0.0)
    ramp_wf_out["collider_only"] = True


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
    # Dedicated Bluestone Pedestrian Crosswalk linking Parking Lot (X=-19.2) straight to Entry Porch (X=-14.1)!
    add_box_bounds("Path_Parking_Crosswalk", -19.2, -14.1, 11.5, 13.9, 0.025, 0.048, mat=stone, collection=col)
    # South Dining Garden Exit Bluestone Spur (clean open lawn where former tool shed sat!)
    add_box_bounds("Path_WestSouth_Spur", -8.8, -7.4, -8.8, -4.6, 0.01, 0.045, mat=stone, collection=col)
    # Continuous East Garden Perimeter Path wrapping around Study/Gym/Bed3 up to North Forest & Treehouse!
    add_box_bounds("Path_East_Garden", 13.5, 14.9, -8.8, 16.5, 0.01, 0.045, mat=stone, collection=col)
    # North Forest Garden Path (NE Garden Door -> East Loop & Westward to Treehouse Stair Base!)
    add_box_bounds("Path_North_Garden", 4.2, 13.5, 15.05, 16.5, 0.01, 0.045, mat=stone, collection=col)
    add_box_bounds("Path_Treehouse_Approach", 4.2, 5.4, 16.5, 18.6, 0.01, 0.045, mat=stone, collection=col)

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
        (-13.7, -6.8), (-13.6, 14.5), (12.2, 16.9), (5.8, 16.9), (-16.6, -12.6),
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

    # Pier Platform + Subtle Corner Bollard Lanterns + Teak Lounge Chairs + Tea Table
    add_box_bounds("Pier_Deck", -2.6, 2.6, -27.0, -23.4, bridge_z - 0.04, bridge_z + 0.04, mat=teak, collection=col)
    for px_c in (-2.48, 2.48):
        add_box(f"Pier_CornerPost_{px_c:.1f}", (px_c, -26.88, bridge_z + 0.28), (0.12, 0.12, 0.48), mat=walnut, collection=col, bevel=0.01)
        add_box(f"Pier_CornerGlow_{px_c:.1f}", (px_c, -26.88, bridge_z + 0.58), (0.15, 0.15, 0.16), mat=lantern, collection=col)
    add_box("Pier_Chair_L", (-1.25, -25.2, bridge_z + 0.28), (0.76, 1.55, 0.36), mat=mats["fabric_linen"], collection=col, rot_z_deg=12.0, bevel=0.04)
    add_box("Pier_Chair_R", (1.25, -25.2, bridge_z + 0.28), (0.76, 1.55, 0.36), mat=mats["fabric_linen"], collection=col, rot_z_deg=-12.0, bevel=0.04)
    add_cylinder("Pier_SideTable", (0.0, -25.2, bridge_z + 0.28), 0.30, 0.44, mat=cedar, collection=col, segments=16)

    # 4. Artificial Lake Octagonal Red Pavilion & Scenic Waterfall Loop Bridges
    _add_hex_pavilion(mats)
