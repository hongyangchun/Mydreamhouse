"""
Sculpted Terrain, Realistic Natural & Artificial Lakes, Multi-Stream Waterfall,
Notched Lotus Pads & Multi-Petal Lotus Flowers, Lakeside Reeds, Pebble Shorelines,
Rural Road, Driveway & Detailed Modern Parked Vehicles.
"""
import math
import random
import bmesh
from mathutils import Vector, Matrix

from config import GROUND_Z, NAT_LAKE_Z, ART_LAKE_Z, PAVILION_POS
from scene_spec import smoothstep, natural_shore_y, art_lake_wobble, art_lake_point
from mesh_utils import create_mesh_obj, add_box_bounds, add_box, add_cylinder, instantiate_mesh


def terrain_height_at(x: float, y: float) -> float:
    z = GROUND_Z

    shore_y = natural_shore_y(x)
    bridge_protect = math.exp(-((x / 4.2) ** 2))
    shore_y = shore_y * (1.0 - 0.55 * bridge_protect) + (-16.2) * (0.55 * bridge_protect)
    if y < shore_y + 1.8:
        z = min(z, -2.55 * smoothstep(shore_y + 1.8, shore_y - 3.6, y))

    px, py, _ = PAVILION_POS
    dx, dy = (x - px) / 5.5, (y - py) / 6.9
    rad = math.hypot(dx, dy) / art_lake_wobble(math.atan2(dy, dx))
    islet_dist = math.hypot(x - px, y - py)
    if rad < 1.25:
        basin_z = -1.35 * smoothstep(1.25, 0.72, rad)
        if islet_dist < 2.6:
            t_islet = smoothstep(2.6, 1.7, islet_dist)
            basin_z = basin_z * (1.0 - t_islet) + 0.05 * t_islet
        z = min(z, basin_z) if islet_dist >= 2.2 else max(basin_z, -0.05)

    if -18.5 <= y <= -12.0 and -22.5 <= x <= -18.5:
        t_chan = smoothstep(2.0, 0.8, abs(x + 20.4))
        t_drop = smoothstep(-12.2, -17.0, y)
        z = min(z, (-0.85 * (1.0 - t_drop) - 1.85 * t_drop) * t_chan + z * (1.0 - t_chan))

    compound_mask = min(1.0, smoothstep(24.5, 34.0, abs(x)) + smoothstep(24.0, 33.0, max(0.0, y - 6.0)))
    in_flat_feature = (
        (-23.0 <= x <= -10.0 and 76.5 <= y <= 82.0) or
        (14.8 <= x <= 26.5 and -8.5 <= y <= 14.5) or
        (7.5 <= x <= 13.5 and -15.2 <= y <= -10.0)
    )
    if y > -13.0 and not (-31.2 < x < -13.5 and 7.0 < y < 81.5) and not in_flat_feature and y < 79.8:
        hill = 0.55 * math.sin(x * 0.11 + 0.4) * math.cos(y * 0.13) + 0.35 * math.sin(x * 0.23 - y * 0.19)
        z += max(0.0, hill) * 0.80 * compound_mask
    elif y > 89.0:
        z += smoothstep(89.0, 112.0, y) * (5.8 + 1.5 * math.sin(x * 0.085) + 0.9 * math.cos(x * 0.15))
    return z


def _build_detailed_car(cname: str, cx: float, cy: float, body_mat, mats: dict):
    col = "Roads_Parking"
    for suffix, loc, size, mat, bev in (
        ("Chassis", (cx, cy, 0.46), (4.55, 1.88, 0.52), body_mat, 0.10),
        ("Hood", (cx + 1.25, cy, 0.72), (1.65, 1.78, 0.24), body_mat, 0.06),
        ("CabinGlass", (cx - 0.18, cy, 1.06), (2.25, 1.56, 0.54), mats["glass"], 0.08),
        ("Roof", (cx - 0.22, cy, 1.35), (1.88, 1.46, 0.07), body_mat, 0.03),
        ("Grille", (cx + 2.27, cy, 0.48), (0.05, 1.05, 0.26), mats["black_matte"], 0.0),
    ):
        add_box(f"{cname}_{suffix}", loc, size, mat=mat, collection=col, bevel=bev)
    for hy in (-0.66, 0.66):
        add_box(f"{cname}_Headlight_{hy:.1f}", (cx + 2.26, cy + hy, 0.58), (0.06, 0.32, 0.12), mat=mats["car_headlight"], collection=col)
        add_box(f"{cname}_Taillight_{hy:.1f}", (cx - 2.26, cy + hy, 0.60), (0.06, 0.36, 0.12), mat=mats["car_taillight"], collection=col)
    rot_x = (math.radians(90), 0.0, 0.0)
    for wx_off in (-1.40, 1.40):
        for wy_off in (-0.88, 0.88):
            add_cylinder(f"{cname}_Tire_{wx_off}_{wy_off}", (cx + wx_off, cy + wy_off, 0.34), 0.34, 0.24, mat=mats["black_matte"], collection=col, segments=18, rot_euler=rot_x)
            add_cylinder(f"{cname}_Rim_{wx_off}_{wy_off}", (cx + wx_off, cy + wy_off * 1.02, 0.34), 0.21, 0.22, mat=mats["stainless"], collection=col, segments=14, rot_euler=rot_x)


def _build_terrain_and_lakes(mats: dict):
    """Build sculpted ground terrain, far shore, natural lake, and artificial pond."""
    nx, ny, x_min, x_max, y_min, y_max = 160, 200, -72.0, 72.0, -52.0, 114.0
    bm = bmesh.new()
    grid_verts = [
        [bm.verts.new((x_min + (x_max - x_min) * (ix / nx), y_min + (y_max - y_min) * (iy / ny),
                       terrain_height_at(x_min + (x_max - x_min) * (ix / nx), y_min + (y_max - y_min) * (iy / ny))))
         for ix in range(nx + 1)]
        for iy in range(ny + 1)
    ]
    bm.verts.ensure_lookup_table()
    for iy in range(ny):
        for ix in range(nx):
            v00, v10, v11, v01 = grid_verts[iy][ix], grid_verts[iy][ix + 1], grid_verts[iy + 1][ix + 1], grid_verts[iy + 1][ix]
            f = bm.faces.new((v00, v10, v11, v01))
            f.material_index = 1 if 0.25 * (v00.co.z + v10.co.z + v11.co.z + v01.co.z) < -0.25 else 0
    create_mesh_obj("Terrain_Ground", bm, mat=[mats["grass_wild"], mats["mud_bed"]], collection="Terrain", smooth=True, uv_scale=0.35)

    bm_nat = bmesh.new()
    bmesh.ops.create_grid(bm_nat, x_segments=80, y_segments=64, size=1.0)
    bmesh.ops.scale(bm_nat, vec=Vector((320.0, 148.0, 1.0)), verts=bm_nat.verts)
    bmesh.ops.translate(bm_nat, vec=Vector((0.0, -162.0, NAT_LAKE_Z)), verts=bm_nat.verts)
    create_mesh_obj("Water_Natural", bm_nat, mat=mats["water_natural"], collection="Water", smooth=True, uv_scale=0.18)

    bm_far = bmesh.new()
    bmesh.ops.create_grid(bm_far, x_segments=64, y_segments=16, size=1.0)
    for v in bm_far.verts:
        v.co.x *= 340.0
        v.co.y = -305.0 + v.co.y * 28.0
        v.co.z = -2.2 + smoothstep(-277.0, -298.0, v.co.y) * (11.5 + 3.8 * math.sin(v.co.x * 0.025) + 2.4 * math.cos(v.co.x * 0.055))
    create_mesh_obj("Terrain_FarShore", bm_far, mat=mats["grass_wild"], collection="Terrain", smooth=True, uv_scale=0.16)

    bm_art = bmesh.new()
    segs_a, rings_a, (px_art, py_art, _) = 56, 3, PAVILION_POS
    v_center = bm_art.verts.new((px_art, py_art, ART_LAKE_Z))
    ring_verts = [
        [bm_art.verts.new((*art_lake_point((si / segs_a) * 2.0 * math.pi, 5.7 * (ri / rings_a), 7.1 * (ri / rings_a)), ART_LAKE_Z))
         for si in range(segs_a)]
        for ri in range(1, rings_a + 1)
    ]
    for si in range(segs_a):
        si2 = (si + 1) % segs_a
        bm_art.faces.new((v_center, ring_verts[0][si], ring_verts[0][si2]))
        for ri in range(rings_a - 1):
            bm_art.faces.new((ring_verts[ri][si], ring_verts[ri + 1][si], ring_verts[ri + 1][si2], ring_verts[ri][si2]))
    bm_art.normal_update()
    for f in bm_art.faces:
        if f.normal.z < 0.0:
            f.normal_flip()
    create_mesh_obj("Water_Artificial", bm_art, mat=mats["water_artificial"], collection="Water", smooth=True, uv_scale=0.3, recalc_normals=False)


def _build_shoreline_boulders_and_flora(mats: dict, rng: random.Random):
    """Build waterfall spillway, craggy shoreline boulders, lake reeds and lotus clusters."""
    for idx, (wy, wz, width) in enumerate(((-13.3, -0.45, 2.5), (-14.6, -0.75, 2.7), (-15.9, -1.05, 2.9))):
        add_box(f"Waterfall_Weir_{idx+1}", (-20.4, wy, wz - 0.18), (width, 0.58, 0.42), mat=mats["boulder_rock"], collection="Water", rot_z_deg=rng.uniform(-4.0, 4.0), bevel=0.05)
        for s_off in (-0.55, 0.0, 0.55):
            bm_c = bmesh.new()
            bmesh.ops.create_cube(bm_c, size=1.0)
            bmesh.ops.scale(bm_c, vec=Vector((0.62, 0.80, 0.06)), verts=bm_c.verts)
            casc = create_mesh_obj(f"Waterfall_Stream_{idx+1}_{s_off:.1f}", bm_c, mat=mats["water_foam"], collection="Water", smooth=True)
            casc.location, casc.rotation_euler = Vector((-20.4 + s_off, wy - 0.28, wz + 0.07)), (math.radians(-28.0), 0.0, 0.0)
        add_box(f"Waterfall_Foam_{idx+1}", (-20.4, wy - 0.58, wz - 0.11), (width * 0.88, 0.62, 0.06), mat=mats["water_foam"], collection="Water", bevel=0.025)

    bm_rock = bmesh.new()
    bmesh.ops.create_icosphere(bm_rock, subdivisions=3, radius=0.52)
    for v in bm_rock.verts:
        n = 1.0 + 0.18 * math.sin(v.co.x * 5.2 + v.co.y * 3.8) + 0.12 * math.cos(v.co.z * 6.4 - v.co.x * 4.1)
        v.co.x, v.co.y, v.co.z = v.co.x * 1.28 * n, v.co.y * 1.05 * n, v.co.z * 0.64 * n
    src_rock = create_mesh_obj("Src_Boulder", bm_rock, mat=mats["boulder_rock"], collection="Terrain", smooth=True, uv_scale=0.8)
    src_rock.location = Vector((0, 0, -50))

    for i in range(74):
        rx = rng.uniform(-60.0, 60.0)
        if -3.0 < rx < 3.0:
            continue
        ry = natural_shore_y(rx) + rng.uniform(-0.9, 0.7)
        if -23.6 <= rx <= -14.0 and -15.0 <= ry <= -12.4:
            continue
        sc = rng.uniform(0.55, 1.55)
        instantiate_mesh(f"Shore_Rock_{i}", src_rock, (rx, ry, terrain_height_at(rx, ry) - 0.06), rot_z_deg=rng.uniform(0, 360), scale=(sc, sc * rng.uniform(0.75, 1.25), sc * rng.uniform(0.55, 0.95)), collection="Terrain")

    for i in range(32):
        ang = (i / 32.0) * 2.0 * math.pi
        if -1.95 < ang < -1.15 or -0.32 < ang < 0.32:
            continue
        rx, ry = art_lake_point(ang, 5.75, 7.15)
        if -23.4 <= rx <= -14.0 and -14.8 <= ry <= -12.6:
            continue
        sc = rng.uniform(0.45, 1.15)
        instantiate_mesh(f"ArtLake_Rock_{i}", src_rock, (rx, ry, max(ART_LAKE_Z - 0.06, terrain_height_at(rx, ry))), rot_z_deg=rng.uniform(0, 360), scale=(sc, sc, sc * 0.78), collection="Terrain")

    bm_reed = bmesh.new()
    for b_i in range(9):
        ang, rad, h, tilt = (b_i / 9.0) * 2.0 * math.pi, 0.08 + 0.14 * (b_i % 3), 0.95 + 0.45 * ((b_i * 7) % 5) / 4.0, math.radians(6.0 + 10.0 * (b_i % 3))
        verts = bmesh.ops.create_cone(bm_reed, cap_ends=True, cap_tris=False, segments=5, radius1=0.018, radius2=0.005, depth=h)["verts"]
        bmesh.ops.translate(bm_reed, vec=Vector((0, 0, h * 0.5)), verts=verts)
        bmesh.ops.rotate(bm_reed, cent=Vector((0, 0, 0)), matrix=Matrix.Rotation(tilt, 3, "X"), verts=verts)
        bmesh.ops.rotate(bm_reed, cent=Vector((0, 0, 0)), matrix=Matrix.Rotation(ang, 3, "Z"), verts=verts)
        bmesh.ops.translate(bm_reed, vec=Vector((math.cos(ang) * rad, math.sin(ang) * rad, 0)), verts=verts)
    src_reed = create_mesh_obj("Src_LakeReeds", bm_reed, mat=mats["reed_stalk"], collection="Terrain", smooth=True)
    src_reed.location = Vector((0, 0, -50))

    for i in range(34):
        rx = rng.uniform(-30.0, 26.0)
        if -3.6 < rx < 3.6:
            continue
        ry = natural_shore_y(rx) - rng.uniform(0.2, 1.1)
        instantiate_mesh(f"Lake_Reed_{i}", src_reed, (rx, ry, NAT_LAKE_Z - 0.10), rot_z_deg=rng.uniform(0, 360), scale=(1.0, 1.0, rng.uniform(0.85, 1.25)), collection="Terrain")

    bm_pad = bmesh.new()
    segs = 18
    vc = bm_pad.verts.new((0, 0, 0.01))
    ring = [
        bm_pad.verts.new((math.cos(math.radians(15.0 + s * (330.0 / (segs - 1)))) * (0.34 + 0.02 * math.sin(s * 3.0)),
                          math.sin(math.radians(15.0 + s * (330.0 / (segs - 1)))) * (0.34 + 0.02 * math.sin(s * 3.0)),
                          0.015 + 0.01 * (s % 2)))
        for s in range(segs)
    ]
    for s in range(segs - 1):
        bm_pad.faces.new((vc, ring[s], ring[s + 1]))
    src_pad = create_mesh_obj("Src_LotusPad", bm_pad, mat=mats["lotus_pad"], collection="Water", smooth=True)
    src_pad.location = Vector((0, 0, -50))

    bm_bloom = bmesh.new()
    for layer, (n_pet, tilt_deg, plen, z_off) in enumerate(((6, 62.0, 0.12, 0.03), (6, 36.0, 0.10, 0.05))):
        for p in range(n_pet):
            az = math.radians(p * (360.0 / n_pet) + layer * 30.0)
            verts = bmesh.ops.create_cone(bm_bloom, cap_ends=True, cap_tris=False, segments=6, radius1=0.035, radius2=0.008, depth=plen)["verts"]
            bmesh.ops.scale(bm_bloom, vec=Vector((1.0, 0.35, 1.0)), verts=verts)
            bmesh.ops.translate(bm_bloom, vec=Vector((0, 0, plen * 0.5)), verts=verts)
            bmesh.ops.rotate(bm_bloom, cent=Vector((0, 0, 0)), matrix=Matrix.Rotation(math.radians(tilt_deg), 3, "X"), verts=verts)
            bmesh.ops.rotate(bm_bloom, cent=Vector((0, 0, 0)), matrix=Matrix.Rotation(az, 3, "Z"), verts=verts)
            bmesh.ops.translate(bm_bloom, vec=Vector((0, 0, z_off)), verts=verts)
    src_bloom = create_mesh_obj("Src_LotusBloom", bm_bloom, mat=mats["lotus_pink"], collection="Water", smooth=True)
    src_bloom.location = Vector((0, 0, -50))

    for c_idx, (cx, cy) in enumerate(((-11.5, -21.5), (-6.2, -23.5), (7.8, -22.2), (14.5, -20.5), (-16.2, -22.8))):
        for j in range(10):
            px, py = cx + rng.uniform(-2.4, 2.4), cy + rng.uniform(-1.9, 1.9)
            sc = rng.uniform(0.75, 1.35)
            instantiate_mesh(f"LotusPad_{c_idx}_{j}", src_pad, (px, py, NAT_LAKE_Z + 0.015), rot_z_deg=rng.uniform(0, 360), scale=(sc, sc, 1.0), collection="Water")
            if j % 3 == 0:
                instantiate_mesh(f"LotusBloom_{c_idx}_{j}", src_bloom, (px, py, NAT_LAKE_Z + 0.02), rot_z_deg=rng.uniform(0, 360), collection="Water")


def _build_roads_and_carport(mats: dict):
    """Build distant north rural road, branch driveway, parking lot, parked cars and cantilevered carport."""
    col, cp_z = "Roads_Parking", 3.05
    for name, x0, x1, y0, y1, z0, z1, mk in (
        ("Road_Rural_Main", -72.0, 72.0, 81.5, 87.5, -0.05, 0.03, "asphalt_road"),
        ("Road_Driveway", -19.2, -14.6, 1.0, 81.5, -0.05, 0.03, "asphalt_road"),
        ("Driveway_Curb_E", -14.6, -14.42, 1.0, 11.4, 0.0, 0.09, "plinth_granite"),
        ("Driveway_Curb_E2", -14.6, -14.42, 14.0, 81.5, 0.0, 0.09, "plinth_granite"),
        ("Driveway_Curb_W", -19.38, -19.2, 1.0, 8.6, 0.0, 0.09, "plinth_granite"),
        ("Driveway_Curb_W2", -19.38, -19.2, 17.4, 81.5, 0.0, 0.09, "plinth_granite"),
        ("Parking_Lot_Pad", -29.9, -19.2, 8.6, 17.4, -0.05, 0.03, "asphalt_road"),
        ("Parking_Curb_W", -30.08, -29.9, 8.45, 17.55, 0.0, 0.10, "plinth_granite"),
        ("Parking_Curb_N", -29.9, -19.2, 17.4, 17.58, 0.0, 0.10, "plinth_granite"),
        ("Parking_Curb_S", -29.9, -19.2, 8.42, 8.6, 0.0, 0.10, "plinth_granite"),
        ("Carport_Beam_W", -29.10, -28.80, 8.85, 17.10, cp_z - 0.08, cp_z + 0.16, "bronze_frame"),
        ("Carport_Beam_E", -21.12, -20.96, 8.85, 17.10, cp_z - 0.04, cp_z + 0.16, "bronze_frame"),
        ("Carport_Beam_S", -29.10, -20.96, 8.85, 9.02, cp_z - 0.04, cp_z + 0.16, "bronze_frame"),
        ("Carport_Beam_N", -29.10, -20.96, 16.93, 17.10, cp_z - 0.04, cp_z + 0.16, "bronze_frame"),
        ("Carport_GlassTop", -29.05, -21.00, 8.90, 17.05, cp_z + 0.16, cp_z + 0.19, "glass"),
        ("EntryWalk_Canopy", -21.05, -14.25, 11.45, 13.95, 3.16, 3.34, "bronze_frame"),
        ("EntryWalk_CanopySoffit", -20.95, -14.30, 11.55, 13.85, 3.14, 3.17, "wood_cedar"),
        ("EntryWalk_CanopyCove", -20.60, -14.60, 12.66, 12.74, 3.11, 3.14, "warm_cove"),
    ):
        add_box_bounds(name, x0, x1, y0, y1, z0, z1, mat=mats[mk], collection=col)

    for ix in range(-68, 69, 4):
        add_box_bounds(f"Road_Dash_{ix}", ix - 0.9, ix + 0.9, 84.42, 84.58, 0.032, 0.044, mat=mats["road_line"], collection=col)
    for bx in (-18.6, -16.9, -15.2):
        add_cylinder(f"Driveway_Bollard_{bx:.1f}", (bx, 1.05, 0.36), 0.11, 0.72, mat=mats["plinth_granite"], collection=col, segments=12)
    for y_line in (8.9, 11.6, 14.3, 17.0):
        add_box_bounds(f"Parking_Stripe_{y_line:.1f}", -28.8, -21.2, y_line - 0.05, y_line + 0.05, 0.032, 0.044, mat=mats["road_line"], collection=col)
    for idx, (y_car, mk) in enumerate(((10.25, "car_silver"), (12.95, "car_slate"), (15.65, "car_champagne")), 1):
        add_box_bounds(f"Parking_WheelStop_{y_car:.2f}", -28.15, -27.92, y_car - 0.90, y_car + 0.90, 0.03, 0.14, mat=mats["plinth_granite"], collection=col)
        _build_detailed_car(f"Car_{idx}", -25.1, y_car, mats[mk], mats)

    for cy_p in (9.00, 13.00, 16.95):
        add_box_bounds(f"Carport_PlinthW_{cy_p:.1f}", -29.16, -28.74, cy_p - 0.21, cy_p + 0.21, 0.02, 0.16, mat=mats["plinth_granite"], collection=col)
        add_box_bounds(f"Carport_PostW_{cy_p:.1f}", -29.06, -28.84, cy_p - 0.11, cy_p + 0.11, 0.14, cp_z + 0.16, mat=mats["bronze_frame"], collection=col)
        add_box_bounds(f"Carport_CantBeam_{cy_p:.1f}", -29.05, -21.00, cy_p - 0.08, cy_p + 0.08, cp_z - 0.06, cp_z + 0.16, mat=mats["bronze_frame"], collection=col)
        br = add_box(f"Carport_KneeBrace_{cy_p:.1f}", (-28.38, cy_p, 2.58), (1.35, 0.10, 0.12), mat=mats["bronze_frame"], collection=col)
        br.rotation_euler = (0.0, math.radians(-38.0), 0.0)
    for si in range(22):
        sy_s = 9.10 + (16.85 - 9.10) * (si / 21.0)
        add_box_bounds(f"Carport_Slat_{si}", -28.95, -21.08, sy_s - 0.03, sy_s + 0.03, cp_z + 0.02, cp_z + 0.14, mat=mats["wood_cedar"], collection=col)
    for cy_c in (10.30, 12.95, 15.60):
        add_box_bounds(f"Carport_Cove_{cy_c:.1f}", -28.2, -21.8, cy_c - 0.04, cy_c + 0.04, cp_z - 0.05, cp_z, mat=mats["warm_cove"], collection=col)
    for py_w in (11.52, 13.88):
        add_box_bounds(f"EntryWalk_SidewalkPost_{py_w:.2f}", -14.38, -14.26, py_w - 0.06, py_w + 0.06, 0.03, 3.16, mat=mats["bronze_frame"], collection=col)

    add_box("Carport_EV_Body", (-28.76, 13.00, 1.32), (0.14, 0.34, 0.48), mat=mats["black_matte"], collection=col, bevel=0.02)
    add_box("Carport_EV_StatusLED", (-28.68, 13.00, 1.42), (0.02, 0.22, 0.04), mat=mats["ev_glow"], collection=col)
    add_cylinder("Carport_EV_CableCoil", (-28.72, 12.76, 1.18), 0.14, 0.04, mat=mats["black_matte"], collection=col, segments=14, rot_euler=(0.0, math.radians(90.0), 0.0))


def build_terrain_and_water(mats: dict):
    rng = random.Random(42)
    _build_terrain_and_lakes(mats)
    _build_shoreline_boulders_and_flora(mats, rng)
    _build_roads_and_carport(mats)
