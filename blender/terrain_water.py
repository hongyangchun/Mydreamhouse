"""
v2 Sculpted Terrain, Realistic Natural & Artificial Lakes, Multi-Stream Waterfall,
Notched Lotus Pads & Multi-Petal Lotus Flowers, Lakeside Reeds, Pebble Shorelines,
Rural Road, Driveway & Detailed Modern Parked Vehicles.
"""
import math
import random
import bpy
import bmesh
from mathutils import Vector, Matrix

from config import GROUND_Z, NAT_LAKE_Z, ART_LAKE_Z
from mesh_utils import create_mesh_obj, add_box_bounds, add_box, add_cylinder, instantiate_mesh


def _smoothstep(edge0: float, edge1: float, x: float) -> float:
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


def east_creek_x(y: float) -> float:
    """Organic meandering centerline of the East Woodland Bamboo Creek."""
    return 19.6 + 1.65 * math.sin(y * 0.14 + 0.55)


def terrain_height_at(x: float, y: float) -> float:
    z = GROUND_Z

    # Natural lake shoreline south of Y ≈ -16.2
    shore_y = -16.4 + 1.3 * math.sin(x * 0.085) + 0.6 * math.cos(x * 0.21)
    bridge_protect = math.exp(-((x / 4.2) ** 2))
    shore_y = shore_y * (1.0 - 0.55 * bridge_protect) + (-16.2) * (0.55 * bridge_protect)
    if y < shore_y + 1.8:
        t_nat = _smoothstep(shore_y + 1.8, shore_y - 3.6, y)
        z = min(z, -2.55 * t_nat)

    # Artificial lake basin centered around (-22.0, -6.8)
    dx = (x - (-22.0)) / 5.5
    dy = (y - (-6.8)) / 6.9
    ang = math.atan2(dy, dx)
    rad = math.hypot(dx, dy) / (1.0 + 0.10 * math.sin(3 * ang + 0.6) + 0.06 * math.cos(5 * ang))
    islet_dist = math.hypot(x - (-22.0), y - (-6.8))
    if rad < 1.25:
        t_art = _smoothstep(1.25, 0.72, rad)
        basin_z = -1.35 * t_art
        if islet_dist < 2.6:
            t_islet = _smoothstep(2.6, 1.7, islet_dist)
            basin_z = basin_z * (1.0 - t_islet) + 0.05 * t_islet
        z = min(z, basin_z) if islet_dist >= 2.2 else max(basin_z, -0.05)

    # Waterfall spillway channel connecting artificial lake to natural lake
    if -18.5 <= y <= -12.0 and -22.5 <= x <= -18.5:
        t_chan = _smoothstep(2.0, 0.8, abs(x - (-20.4)))
        t_drop = _smoothstep(-12.2, -17.0, y)
        chan_z = -0.85 * (1.0 - t_drop) + (-1.85) * t_drop
        z = min(z, chan_z * t_chan + z * (1.0 - t_chan))

    # East Woodland Bamboo Creek terraced channel (Y in [-17.2, 22.8], flowing south into Natural Lake)
    if -17.2 <= y <= 23.0:
        cx = east_creek_x(y)
        dist_c = abs(x - cx)
        if dist_c < 2.15:
            t_creek = _smoothstep(2.15, 0.72, dist_c)
            # Three gentle natural terraces: Upper (-0.45), Mid (-0.78), Lower (-1.42)
            t_r1 = _smoothstep(10.5, 8.5, y)
            t_r2 = _smoothstep(-2.0, -4.0, y)
            bed_z = -0.45 * (1.0 - t_r1) + (-0.78) * (t_r1 * (1.0 - t_r2)) + (-1.42) * t_r2
            z = min(z, bed_z * t_creek)

    # Gentle natural hills outside flat residential zone & rising wooded hillside north of distant rural road (Y > 55.5)
    compound_mask = min(1.0, _smoothstep(24.5, 34.0, abs(x)) + _smoothstep(24.0, 33.0, max(0.0, y - 6.0)))
    in_flat_feature = (
        (-26.5 <= x <= -19.5 and 1.5 <= y <= 8.2) or   # Kitchen Herb Garden + Wash Sink + Signature Stone
        (22.4 <= x <= 26.8 and -0.8 <= y <= 3.8) or    # East Forest Shade Tea Deck
        (7.5 <= x <= 13.5 and -15.2 <= y <= -10.0)     # SE Lakeside Sunken Fire Pit
    )
    if y > -13.0 and not (-29.0 < x < -13.5 and 7.0 < y < 48.0) and not in_flat_feature and y < 46.5:
        hill = 0.55 * math.sin(x * 0.11 + 0.4) * math.cos(y * 0.13) + 0.35 * math.sin(x * 0.23 - y * 0.19)
        z += max(0.0, hill) * 0.80 * compound_mask
    elif y > 55.5:
        t_back = _smoothstep(55.5, 78.0, y)
        z += t_back * (5.2 + 1.5 * math.sin(x * 0.085) + 0.9 * math.cos(x * 0.15))

    return z


def _build_detailed_car(cname: str, cx: float, cy: float, body_mat, mats: dict):
    col = "Roads_Parking"
    # Sculpted lower chassis + hood + trunk
    add_box(f"{cname}_Chassis", (cx, cy, 0.46), (4.55, 1.88, 0.52), mat=body_mat, collection=col, bevel=0.10)
    add_box(f"{cname}_Hood", (cx + 1.25, cy, 0.72), (1.65, 1.78, 0.24), mat=body_mat, collection=col, bevel=0.06)
    add_box(f"{cname}_CabinGlass", (cx - 0.18, cy, 1.06), (2.25, 1.56, 0.54), mat=mats["glass"], collection=col, bevel=0.08)
    add_box(f"{cname}_Roof", (cx - 0.22, cy, 1.35), (1.88, 1.46, 0.07), mat=body_mat, collection=col, bevel=0.03)
    # Front grille & glowing headlights / taillights
    add_box(f"{cname}_Grille", (cx + 2.27, cy, 0.48), (0.05, 1.05, 0.26), mat=mats["black_matte"], collection=col)
    for hy in (-0.66, 0.66):
        add_box(f"{cname}_Headlight_{hy:.1f}", (cx + 2.26, cy + hy, 0.58), (0.06, 0.32, 0.12), mat=mats["car_headlight"], collection=col)
        add_box(f"{cname}_Taillight_{hy:.1f}", (cx - 2.26, cy + hy, 0.60), (0.06, 0.36, 0.12), mat=mats["car_taillight"], collection=col)
    # Wheels with alloy rims
    for wx_off in (-1.40, 1.40):
        for wy_off in (-0.88, 0.88):
            add_cylinder(f"{cname}_Tire_{wx_off}_{wy_off}", (cx + wx_off, cy + wy_off, 0.34), 0.34, 0.24, mat=mats["black_matte"], collection=col, segments=18, rot_euler=(math.radians(90), 0.0, 0.0))
            add_cylinder(f"{cname}_Rim_{wx_off}_{wy_off}", (cx + wx_off, cy + wy_off * 1.02, 0.34), 0.21, 0.22, mat=mats["stainless"], collection=col, segments=14, rot_euler=(math.radians(90), 0.0, 0.0))


def build_terrain_and_water(mats: dict):
    rng = random.Random(42)

    # 1. Sculpted Ground Terrain with Metric UV mapping (expanded North to Y=80 for deep secluded woodland behind house!)
    nx, ny = 160, 160
    x_min, x_max = -72.0, 72.0
    y_min, y_max = -52.0, 80.0
    bm = bmesh.new()
    grid_verts = []
    for iy in range(ny + 1):
        row = []
        y = y_min + (y_max - y_min) * (iy / ny)
        for ix in range(nx + 1):
            x = x_min + (x_max - x_min) * (ix / nx)
            row.append(bm.verts.new((x, y, terrain_height_at(x, y))))
        grid_verts.append(row)
    bm.verts.ensure_lookup_table()
    for iy in range(ny):
        for ix in range(nx):
            v00, v10, v11, v01 = grid_verts[iy][ix], grid_verts[iy][ix + 1], grid_verts[iy + 1][ix + 1], grid_verts[iy + 1][ix]
            f = bm.faces.new((v00, v10, v11, v01))
            avg_z = 0.25 * (v00.co.z + v10.co.z + v11.co.z + v01.co.z)
            f.material_index = 1 if avg_z < -0.25 else 0
    create_mesh_obj("Terrain_Ground", bm, mat=[mats["grass_wild"], mats["mud_bed"]], collection="Terrain", smooth=True, uv_scale=0.35)

    # 2. Expansive Natural Lake (5x wider open lake span: Y ≈ -16.4 to -278 -> ~262m across, 640m wide!)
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
        edge_t = _smoothstep(-277.0, -298.0, v.co.y)
        v.co.z = -2.2 + edge_t * (11.5 + 3.8 * math.sin(v.co.x * 0.025) + 2.4 * math.cos(v.co.x * 0.055))
    create_mesh_obj("Terrain_FarShore", bm_far, mat=mats["grass_wild"], collection="Terrain", smooth=True, uv_scale=0.16)

    # 3. Artificial Lake Water Plane
    bm_art = bmesh.new()
    bmesh.ops.create_circle(bm_art, cap_ends=True, cap_tris=False, radius=1.0, segments=56)
    for v in bm_art.verts:
        ang = math.atan2(v.co.y, v.co.x)
        wobble = 1.0 + 0.10 * math.sin(3 * ang + 0.6) + 0.06 * math.cos(5 * ang)
        v.co.x = -22.0 + v.co.x * 5.7 * wobble
        v.co.y = -6.8 + v.co.y * 7.1 * wobble
        v.co.z = ART_LAKE_Z
    create_mesh_obj("Water_Artificial", bm_art, mat=mats["water_artificial"], collection="Water", smooth=True, uv_scale=0.3)

    # 4. Multi-Stream Stepped Waterfall Spillway (Z = -0.35 -> -1.15)
    weir_steps = [(-13.3, -0.45, 2.5), (-14.6, -0.75, 2.7), (-15.9, -1.05, 2.9)]
    for idx, (wy, wz, width) in enumerate(weir_steps):
        add_box(f"Waterfall_Weir_{idx+1}", (-20.4, wy, wz - 0.18), (width, 0.58, 0.42), mat=mats["boulder_rock"], collection="Water", rot_z_deg=rng.uniform(-4.0, 4.0), bevel=0.05)
        for s_off in (-0.55, 0.0, 0.55):
            bm_c = bmesh.new()
            bmesh.ops.create_cube(bm_c, size=1.0)
            bmesh.ops.scale(bm_c, vec=Vector((0.62, 0.80, 0.06)), verts=bm_c.verts)
            casc = create_mesh_obj(f"Waterfall_Stream_{idx+1}_{s_off:.1f}", bm_c, mat=mats["water_foam"], collection="Water", smooth=True)
            casc.location = Vector((-20.4 + s_off, wy - 0.28, wz + 0.07))
            casc.rotation_euler = (math.radians(-28.0), 0.0, 0.0)
        add_box(f"Waterfall_Foam_{idx+1}", (-20.4, wy - 0.58, wz - 0.11), (width * 0.88, 0.62, 0.06), mat=mats["water_foam"], collection="Water", bevel=0.025)

    # 5. Sculpted Craggy Shoreline Boulders (shared mesh)
    bm_rock = bmesh.new()
    bmesh.ops.create_icosphere(bm_rock, subdivisions=3, radius=0.52)
    for v in bm_rock.verts:
        n = 1.0 + 0.18 * math.sin(v.co.x * 5.2 + v.co.y * 3.8) + 0.12 * math.cos(v.co.z * 6.4 - v.co.x * 4.1)
        v.co.x *= 1.28 * n
        v.co.y *= 1.05 * n
        v.co.z *= 0.64 * n
    src_rock = create_mesh_obj("Src_Boulder", bm_rock, mat=mats["boulder_rock"], collection="Terrain", smooth=True, uv_scale=0.8)
    src_rock.location = Vector((0, 0, -50))

    for i in range(74):
        rx = rng.uniform(-60.0, 60.0)
        if -3.0 < rx < 3.0:
            continue
        sy = -16.4 + 1.3 * math.sin(rx * 0.085) + 0.6 * math.cos(rx * 0.21)
        ry = sy + rng.uniform(-0.9, 0.7)
        # Keep Pavilion South Bridge, Waterfall Overlook Promenade, and East Creek mouth clear!
        if -23.6 <= rx <= -14.0 and -15.0 <= ry <= -12.4:
            continue
        if abs(rx - east_creek_x(ry)) < 1.35 and ry > -18.5:
            continue
        rz = terrain_height_at(rx, ry) - 0.06
        sc = rng.uniform(0.55, 1.55)
        instantiate_mesh(f"Shore_Rock_{i}", src_rock, (rx, ry, rz), rot_z_deg=rng.uniform(0, 360), scale=(sc, sc * rng.uniform(0.75, 1.25), sc * rng.uniform(0.55, 0.95)), collection="Terrain")

    for i in range(32):
        ang = (i / 32.0) * 2.0 * math.pi
        if -1.95 < ang < -1.15 or -0.32 < ang < 0.32:
            continue
        wobble = 1.0 + 0.10 * math.sin(3 * ang + 0.6) + 0.06 * math.cos(5 * ang)
        rx = -22.0 + math.cos(ang) * 5.75 * wobble
        ry = -6.8 + math.sin(ang) * 7.15 * wobble
        if -23.4 <= rx <= -14.0 and -14.8 <= ry <= -12.6:
            continue
        rz = max(ART_LAKE_Z - 0.06, terrain_height_at(rx, ry))
        sc = rng.uniform(0.45, 1.15)
        instantiate_mesh(f"ArtLake_Rock_{i}", src_rock, (rx, ry, rz), rot_z_deg=rng.uniform(0, 360), scale=(sc, sc, sc * 0.78), collection="Terrain")

    # 6. Lakeside Reeds / Cattails Clump Prototype
    bm_reed = bmesh.new()
    for b_i in range(9):
        ang = (b_i / 9.0) * 2.0 * math.pi
        rad = 0.08 + 0.14 * (b_i % 3)
        h = 0.95 + 0.45 * ((b_i * 7) % 5) / 4.0
        tilt = math.radians(6.0 + 10.0 * (b_i % 3))
        res = bmesh.ops.create_cone(bm_reed, cap_ends=True, cap_tris=False, segments=5, radius1=0.018, radius2=0.005, depth=h)
        bmesh.ops.translate(bm_reed, vec=Vector((0, 0, h * 0.5)), verts=res["verts"])
        bmesh.ops.rotate(bm_reed, cent=Vector((0, 0, 0)), matrix=Matrix.Rotation(tilt, 3, "X"), verts=res["verts"])
        bmesh.ops.rotate(bm_reed, cent=Vector((0, 0, 0)), matrix=Matrix.Rotation(ang, 3, "Z"), verts=res["verts"])
        bmesh.ops.translate(bm_reed, vec=Vector((math.cos(ang) * rad, math.sin(ang) * rad, 0)), verts=res["verts"])
    src_reed = create_mesh_obj("Src_LakeReeds", bm_reed, mat=mats["reed_stalk"], collection="Terrain", smooth=True)
    src_reed.location = Vector((0, 0, -50))

    for i in range(34):
        rx = rng.uniform(-30.0, 26.0)
        if -3.6 < rx < 3.6:
            continue
        sy = -16.4 + 1.3 * math.sin(rx * 0.085) + 0.6 * math.cos(rx * 0.21)
        ry = sy - rng.uniform(0.2, 1.1)
        instantiate_mesh(f"Lake_Reed_{i}", src_reed, (rx, ry, NAT_LAKE_Z - 0.10), rot_z_deg=rng.uniform(0, 360), scale=(1.0, 1.0, rng.uniform(0.85, 1.25)), collection="Terrain")

    # 7. Notched Lotus Pads & Multi-Petal Lotus Flowers
    bm_pad = bmesh.new()
    segs = 18
    vc = bm_pad.verts.new((0, 0, 0.01))
    ring = []
    for s in range(segs):
        ang = math.radians(15.0 + s * (330.0 / (segs - 1)))  # 30-deg V-notch!
        r = 0.34 + 0.02 * math.sin(s * 3.0)
        ring.append(bm_pad.verts.new((math.cos(ang) * r, math.sin(ang) * r, 0.015 + 0.01 * (s % 2))))
    for s in range(segs - 1):
        bm_pad.faces.new((vc, ring[s], ring[s + 1]))
    src_pad = create_mesh_obj("Src_LotusPad", bm_pad, mat=mats["lotus_pad"], collection="Water", smooth=True)
    src_pad.location = Vector((0, 0, -50))

    bm_bloom = bmesh.new()
    for layer, (n_pet, tilt_deg, plen, z_off) in enumerate(((6, 62.0, 0.12, 0.03), (6, 36.0, 0.10, 0.05))):
        for p in range(n_pet):
            az = math.radians(p * (360.0 / n_pet) + layer * 30.0)
            res = bmesh.ops.create_cone(bm_bloom, cap_ends=True, cap_tris=False, segments=6, radius1=0.035, radius2=0.008, depth=plen)
            bmesh.ops.scale(bm_bloom, vec=Vector((1.0, 0.35, 1.0)), verts=res["verts"])
            bmesh.ops.translate(bm_bloom, vec=Vector((0, 0, plen * 0.5)), verts=res["verts"])
            bmesh.ops.rotate(bm_bloom, cent=Vector((0, 0, 0)), matrix=Matrix.Rotation(math.radians(tilt_deg), 3, "X"), verts=res["verts"])
            bmesh.ops.rotate(bm_bloom, cent=Vector((0, 0, 0)), matrix=Matrix.Rotation(az, 3, "Z"), verts=res["verts"])
            bmesh.ops.translate(bm_bloom, vec=Vector((0, 0, z_off)), verts=res["verts"])
    src_bloom = create_mesh_obj("Src_LotusBloom", bm_bloom, mat=mats["lotus_pink"], collection="Water", smooth=True)
    src_bloom.location = Vector((0, 0, -50))

    for c_idx, (cx, cy) in enumerate(((-11.5, -21.5), (-6.2, -23.5), (7.8, -22.2), (14.5, -20.5), (-16.2, -22.8))):
        for j in range(10):
            px, py = cx + rng.uniform(-2.4, 2.4), cy + rng.uniform(-1.9, 1.9)
            sc = rng.uniform(0.75, 1.35)
            instantiate_mesh(f"LotusPad_{c_idx}_{j}", src_pad, (px, py, NAT_LAKE_Z + 0.015), rot_z_deg=rng.uniform(0, 360), scale=(sc, sc, 1.0), collection="Water")
            if j % 3 == 0:
                instantiate_mesh(f"LotusBloom_{c_idx}_{j}", src_bloom, (px, py, NAT_LAKE_Z + 0.02), rot_z_deg=rng.uniform(0, 360), collection="Water")

    # 8. Distant North Rural Road (pushed far north to Y in [48.0, 54.0] for a deep, secluded 33m woodland sanctuary!)
    add_box_bounds("Road_Rural_Main", -72.0, 72.0, 48.0, 54.0, -0.05, 0.03, mat=mats["asphalt_road"], collection="Roads_Parking")
    for ix in range(-68, 69, 4):
        add_box_bounds(f"Road_Dash_{ix}", ix - 0.9, ix + 0.9, 50.92, 51.08, 0.032, 0.044, mat=mats["road_line"], collection="Roads_Parking")

    # Branch Driveway: X in [-19.2, -14.6], Y in [1.0, 48.0] winding serenely through the secluded north woodland!
    add_box_bounds("Road_Driveway", -19.2, -14.6, 1.0, 48.0, -0.05, 0.03, mat=mats["asphalt_road"], collection="Roads_Parking")
    # Flush granite curb segments leaving wide unobstructed pedestrian openings at Entry Crosswalk (Y=11.4..14.0) and South Transition (Y=1.0)
    add_box_bounds("Driveway_Curb_E", -14.6, -14.42, 1.0, 11.4, 0.0, 0.09, mat=mats["plinth_granite"], collection="Roads_Parking")
    add_box_bounds("Driveway_Curb_E2", -14.6, -14.42, 14.0, 48.0, 0.0, 0.09, mat=mats["plinth_granite"], collection="Roads_Parking")
    add_box_bounds("Driveway_Curb_W", -19.38, -19.2, 1.0, 8.8, 0.0, 0.09, mat=mats["plinth_granite"], collection="Roads_Parking")
    add_box_bounds("Driveway_Curb_W2", -19.38, -19.2, 17.2, 48.0, 0.0, 0.09, mat=mats["plinth_granite"], collection="Roads_Parking")
    # Three sleek low granite pedestrian-friendly bollards at Y=1.0 separating cars from garden walkway (1.45m pedestrian gaps!)
    for bx in (-18.6, -16.9, -15.2):
        add_cylinder(f"Driveway_Bollard_{bx:.1f}", (bx, 1.05, 0.36), 0.11, 0.72, mat=mats["plinth_granite"], collection="Roads_Parking", segments=12)

    # Parking Lot: X in [-28.5, -19.2], Y in [8.8, 17.2] + wheel stops + curb border
    add_box_bounds("Parking_Lot_Pad", -28.5, -19.2, 8.8, 17.2, -0.05, 0.03, mat=mats["asphalt_road"], collection="Roads_Parking")
    add_box_bounds("Parking_Curb_W", -28.68, -28.5, 8.65, 17.35, 0.0, 0.10, mat=mats["plinth_granite"], collection="Roads_Parking")
    add_box_bounds("Parking_Curb_N", -28.5, -19.2, 17.2, 17.38, 0.0, 0.10, mat=mats["plinth_granite"], collection="Roads_Parking")
    add_box_bounds("Parking_Curb_S", -28.5, -19.2, 8.62, 8.8, 0.0, 0.10, mat=mats["plinth_granite"], collection="Roads_Parking")
    for y_line in (8.9, 11.6, 14.3, 17.0):
        add_box_bounds(f"Parking_Stripe_{y_line:.1f}", -27.4, -20.2, y_line - 0.05, y_line + 0.05, 0.032, 0.044, mat=mats["road_line"], collection="Roads_Parking")
    for y_car in (10.25, 12.95, 15.65):
        add_box_bounds(f"Parking_WheelStop_{y_car:.2f}", -26.85, -26.62, y_car - 0.90, y_car + 0.90, 0.03, 0.14, mat=mats["plinth_granite"], collection="Roads_Parking")

    _build_detailed_car("Car_1", -23.8, 10.25, mats["car_silver"], mats)
    _build_detailed_car("Car_2", -23.8, 12.95, mats["car_slate"], mats)
    _build_detailed_car("Car_3", -23.8, 15.65, mats["car_champagne"], mats)

    # 9. NW Timber-Slatted Carport & Covered Entry Walkway Canopy (X in [-27.6, -19.5], Y in [8.8, 17.1])
    cp_z = 2.86
    for cx_p in (-27.45, -19.65):
        for cy_p in (9.00, 13.00, 16.95):
            add_box_bounds(f"Carport_Post_{cx_p:.1f}_{cy_p:.1f}", cx_p - 0.07, cx_p + 0.07, cy_p - 0.07, cy_p + 0.07, 0.03, cp_z, mat=mats["bronze_frame"], collection="Roads_Parking")
    add_box_bounds("Carport_Beam_W", -27.55, -27.38, 8.85, 17.10, cp_z - 0.06, cp_z + 0.12, mat=mats["bronze_frame"], collection="Roads_Parking")
    add_box_bounds("Carport_Beam_E", -19.72, -19.55, 8.85, 17.10, cp_z - 0.06, cp_z + 0.12, mat=mats["bronze_frame"], collection="Roads_Parking")
    add_box_bounds("Carport_Beam_S", -27.55, -19.55, 8.85, 9.02, cp_z - 0.06, cp_z + 0.12, mat=mats["bronze_frame"], collection="Roads_Parking")
    add_box_bounds("Carport_Beam_N", -27.55, -19.55, 16.93, 17.10, cp_z - 0.06, cp_z + 0.12, mat=mats["bronze_frame"], collection="Roads_Parking")
    add_box_bounds("Carport_GlassTop", -27.50, -19.60, 8.90, 17.05, cp_z + 0.13, cp_z + 0.16, mat=mats["glass"], collection="Roads_Parking")
    for si in range(22):
        sy_s = 9.10 + (16.85 - 9.10) * (si / 21.0)
        add_box_bounds(f"Carport_Slat_{si}", -27.46, -19.64, sy_s - 0.03, sy_s + 0.03, cp_z + 0.02, cp_z + 0.12, mat=mats["wood_cedar"], collection="Roads_Parking")
    for cy_c in (10.30, 12.95, 15.60):
        add_box_bounds(f"Carport_Cove_{cy_c:.1f}", -26.8, -20.4, cy_c - 0.04, cy_c + 0.04, cp_z - 0.04, cp_z + 0.01, mat=mats["warm_cove"], collection="Roads_Parking")

    # Matte-Black Wallbox EV Charger mounted on Carport Middle-West Column (X=-27.45, Y=13.0)
    add_box("Carport_EV_Body", (-27.32, 13.00, 1.32), (0.14, 0.34, 0.48), mat=mats["black_matte"], collection="Roads_Parking", bevel=0.02)
    add_box("Carport_EV_StatusLED", (-27.24, 13.00, 1.42), (0.02, 0.22, 0.04), mat=mats["ev_glow"], collection="Roads_Parking")
    add_cylinder("Carport_EV_CableCoil", (-27.28, 12.76, 1.18), 0.14, 0.04, mat=mats["black_matte"], collection="Roads_Parking", segments=14, rot_euler=(0.0, math.radians(90.0), 0.0))

    # Rain-proof Covered Entry Walkway linking Carport East edge (X=-19.55) to Entry_Canopy (X=-14.25)!
    add_box_bounds("EntryWalk_Canopy", -19.60, -14.25, 11.45, 13.95, 2.86, 3.04, mat=mats["bronze_frame"], collection="Roads_Parking")
    add_box_bounds("EntryWalk_CanopySoffit", -19.50, -14.30, 11.55, 13.85, 2.84, 2.87, mat=mats["wood_cedar"], collection="Roads_Parking")
    add_box_bounds("EntryWalk_CanopyCove", -19.20, -14.60, 12.66, 12.74, 2.81, 2.84, mat=mats["warm_cove"], collection="Roads_Parking")
    for py_w in (11.50, 13.90):
        add_box_bounds(f"EntryWalk_Post_{py_w:.1f}", -16.95, -16.83, py_w - 0.06, py_w + 0.06, 0.03, 2.86, mat=mats["bronze_frame"], collection="Roads_Parking")

    # 10. East Woodland Bamboo Creek Water Pools, Riffle Cascades & Mossy Bank Boulders
    def _build_creek_ribbon(name: str, y0: float, y1: float, z_surf: float, half_w: float):
        bm_rk = bmesh.new()
        segs_y = 22
        rows = []
        for si in range(segs_y + 1):
            yy = y0 + (y1 - y0) * (si / segs_y)
            cx = east_creek_x(yy)
            rows.append((bm_rk.verts.new((cx - half_w, yy, z_surf)), bm_rk.verts.new((cx + half_w, yy, z_surf))))
        for si in range(segs_y):
            v00, v10 = rows[si]
            v01, v11 = rows[si + 1]
            bm_rk.faces.new((v00, v10, v11, v01))
        create_mesh_obj(name, bm_rk, mat=mats["water_artificial"], collection="Water", smooth=True, uv_scale=0.35)

    _build_creek_ribbon("Water_EastCreek_Upper", 9.6, 22.4, -0.14, 1.32)
    _build_creek_ribbon("Water_EastCreek_Mid", -3.0, 9.6, -0.46, 1.36)
    _build_creek_ribbon("Water_EastCreek_Lower", -16.6, -3.0, -0.82, 1.42)

    # Two Natural Stone Riffle Cascades (at Y=9.5 and Y=-3.0) with foaming whitewater ribbons
    for cidx, (cy_w, z_hi, z_lo) in enumerate(((9.5, -0.14, -0.46), (-3.0, -0.46, -0.82))):
        cx_w = east_creek_x(cy_w)
        add_box(f"EastCreek_WeirRock_{cidx}", (cx_w, cy_w, 0.5 * (z_hi + z_lo) - 0.14), (2.55, 0.55, 0.36), mat=mats["boulder_rock"], collection="Water", rot_z_deg=-6.0 if cidx == 0 else 8.0, bevel=0.05)
        for s_off in (-0.48, 0.0, 0.48):
            casc = add_box(f"EastCreek_Cascade_{cidx}_{s_off:.2f}", (cx_w + s_off, cy_w - 0.36, 0.5 * (z_hi + z_lo) + 0.02), (0.46, 0.92, 0.05), mat=mats["water_foam"], collection="Water")
            casc.rotation_euler = (math.radians(-22.0), 0.0, 0.0)
        add_box(f"EastCreek_Foam_{cidx}", (cx_w, cy_w - 0.85, z_lo + 0.02), (2.05, 0.55, 0.04), mat=mats["water_foam"], collection="Water", bevel=0.02)

    # Line both banks of the East Creek with sculpted boulders & reeds (leaving bridge X=18.1..23.1, Y=0.6..2.6 clear!)
    for bi in range(44):
        yy = -15.5 + (21.5 - (-15.5)) * (bi / 43.0)
        if 0.65 <= yy <= 2.55 or (22.6 <= east_creek_x(yy) <= 26.5 and -0.4 <= yy <= 3.4):
            continue
        side_s = -1.0 if bi % 2 == 0 else 1.0
        cx_b = east_creek_x(yy) + side_s * rng.uniform(1.18, 1.62)
        if cx_b >= 22.8 and -0.5 <= yy <= 3.5:
            continue
        bz = terrain_height_at(cx_b, yy) - 0.04
        sc_b = rng.uniform(0.45, 1.05)
        instantiate_mesh(f"EastCreek_Rock_{bi}", src_rock, (cx_b, yy, bz), rot_z_deg=rng.uniform(0, 360), scale=(sc_b, sc_b * 0.9, sc_b * 0.72), collection="Terrain")
        if bi % 3 == 0:
            z_water = -0.14 if yy > 9.5 else (-0.46 if yy > -3.0 else -0.82)
            rx_r = east_creek_x(yy) + side_s * rng.uniform(0.95, 1.25)
            instantiate_mesh(f"EastCreek_Reed_{bi}", src_reed, (rx_r, yy, z_water - 0.08), rot_z_deg=rng.uniform(0, 360), scale=(0.9, 0.9, rng.uniform(0.8, 1.15)), collection="Terrain")
