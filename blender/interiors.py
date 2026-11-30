"""
Detailed Grounded Interior Furniture & Architectural Fireplace for v10 L-Shaped 4-Bed / 4.5-Bath Plan:
- NW Entry Foyer + Sightline Glass Gallery + Enclosed Laundry + Chef's L-Kitchen + 8-Seat Dining
- Grand 50m² Column-Free Living Room w/ Architectural Stone Fireplace (hearth, embers, 3D flames, ink art)
- 1F Garden Guest Bedroom (Bed2_Guest) + Shortened 5.9m East Corridor + Accessible Elder En-Suite (Bed1_Elder + Bath2_Elder)
- Grand Woodland Study & Lakeside Home Gym
- 2F L-Shaped Volume:
  - Private Master Suite (Master Bed4, 8m Double-Row Walk-in Closet + Island, 5-Piece Master Bath 4, Zero-Distance Onsen)
  - Central Cherry-Viewing Family Tea Lounge + Terrace Balcony
  - East Secondary Suite (Bed3_2F + Bath5_2F) + Curated Sunset & Stargazing Terraces above Green Roofs
"""
import math
import bmesh
from mathutils import Vector

from config import FLOOR1_Z, FLOOR2_Z, SLAB2_Z
from mesh_utils import create_mesh_obj, add_box, add_box_bounds, add_cylinder


def _add_bed_detailed(prefix: str, cx: float, cy: float, z: float, width: float, length: float, facing: str, mats: dict, blanket_mat=None, col: str = "Interior_Furniture"):
    walnut, linen, blanket, brass, lantern = (
        mats["wood_walnut"], mats["fabric_linen"], blanket_mat or mats["fabric_sage"],
        mats["brass_handle"], mats["warm_lantern"],
    )
    is_ns = facing in ("S", "N")
    sx_dim = width if is_ns else length
    sy_dim = length if is_ns else width

    add_box(f"{prefix}_Frame", (cx, cy, z + 0.16), (sx_dim + 0.12, sy_dim + 0.12, 0.22), mat=walnut, collection=col, bevel=0.015)
    for lx in (-sx_dim * 0.48, sx_dim * 0.48):
        for ly in (-sy_dim * 0.48, sy_dim * 0.48):
            add_cylinder(f"{prefix}_Leg_{lx:.1f}_{ly:.1f}", (cx + lx, cy + ly, z + 0.06), 0.035, 0.12, mat=walnut, collection=col, segments=10)
    add_box(f"{prefix}_Mattress", (cx, cy, z + 0.36), (sx_dim, sy_dim, 0.22), mat=linen, collection=col, bevel=0.04)

    if is_ns:
        sign = 1.0 if facing == "S" else -1.0
        add_box(f"{prefix}_Headboard", (cx, cy + sign * (length * 0.5 + 0.05), z + 0.66), (width + 0.18, 0.09, 1.18), mat=walnut, collection=col, bevel=0.02)
        add_box(f"{prefix}_HeadPad", (cx, cy + sign * (length * 0.5 - 0.01), z + 0.72), (width - 0.08, 0.06, 0.66), mat=mats["fabric_charcoal"], collection=col, bevel=0.02)
        add_box(f"{prefix}_Duvet", (cx, cy - sign * (length * 0.18), z + 0.48), (width + 0.06, length * 0.60, 0.06), mat=blanket, collection=col, bevel=0.025)
        for px in (-width * 0.24, width * 0.24):
            add_box(f"{prefix}_Pillow_{px:.1f}", (cx + px, cy + sign * (length * 0.35), z + 0.52), (0.62, 0.40, 0.13), mat=linen, collection=col, bevel=0.04)
            add_box(f"{prefix}_AccentPil_{px:.1f}", (cx + px * 0.75, cy + sign * (length * 0.24), z + 0.54), (0.42, 0.22, 0.16), mat=mats["fabric_terracotta"], collection=col, bevel=0.04)
        for side, nx in (("L", cx - width * 0.5 - 0.38), ("R", cx + width * 0.5 + 0.38)):
            add_box(f"{prefix}_NS_{side}", (nx, cy + sign * (length * 0.38), z + 0.25), (0.48, 0.44, 0.48), mat=walnut, collection=col, bevel=0.015)
            add_cylinder(f"{prefix}_LampBase_{side}", (nx, cy + sign * (length * 0.38), z + 0.53), 0.05, 0.08, mat=brass, collection=col, segments=12)
            add_cylinder(f"{prefix}_LampShade_{side}", (nx, cy + sign * (length * 0.38), z + 0.68), 0.12, 0.22, mat=lantern, collection=col, segments=14)
    else:
        sign = -1.0 if facing == "E" else 1.0
        add_box(f"{prefix}_Headboard", (cx + sign * (length * 0.5 + 0.05), cy, z + 0.66), (0.09, width + 0.18, 1.18), mat=walnut, collection=col, bevel=0.02)
        add_box(f"{prefix}_HeadPad", (cx + sign * (length * 0.5 - 0.01), cy, z + 0.72), (0.06, width - 0.08, 0.66), mat=mats["fabric_charcoal"], collection=col, bevel=0.02)
        add_box(f"{prefix}_Duvet", (cx - sign * length * 0.18, cy, z + 0.48), (length * 0.60, width + 0.06, 0.06), mat=blanket, collection=col, bevel=0.025)
        for py in (-width * 0.24, width * 0.24):
            add_box(f"{prefix}_Pillow_{py:.1f}", (cx + sign * length * 0.35, cy + py, z + 0.52), (0.40, 0.62, 0.13), mat=linen, collection=col, bevel=0.04)
        for side, ny in (("L", cy - width * 0.5 - 0.38), ("R", cy + width * 0.5 + 0.38)):
            add_box(f"{prefix}_NS_{side}", (cx + sign * length * 0.38, ny, z + 0.25), (0.44, 0.48, 0.48), mat=walnut, collection=col, bevel=0.015)
            add_cylinder(f"{prefix}_LampShade_{side}", (cx + sign * length * 0.38, ny, z + 0.65), 0.11, 0.22, mat=lantern, collection=col, segments=14)


def _add_chair(name: str, cx: float, cy: float, z: float, rot_z_deg: float, frame_mat, cushion_mat, collection="Interior_Furniture"):
    ang = math.radians(rot_z_deg)
    ca, sa = math.cos(ang), math.sin(ang)
    add_box(f"{name}_Seat", (cx, cy, z + 0.44), (0.48, 0.46, 0.065), mat=cushion_mat, collection=collection, rot_z_deg=rot_z_deg, bevel=0.018)
    add_box(f"{name}_BackTop", (cx - 0.20 * sa, cy + 0.20 * ca, z + 0.80), (0.48, 0.055, 0.18), mat=frame_mat, collection=collection, rot_z_deg=rot_z_deg, bevel=0.01)
    for sx in (-0.20, 0.0, 0.20):
        add_box(f"{name}_Slat_{sx:.1f}", (cx + sx * ca - 0.20 * sa, cy + sx * sa + 0.20 * ca, z + 0.62), (0.04, 0.04, 0.34), mat=frame_mat, collection=collection, rot_z_deg=rot_z_deg)
    for lx in (-0.20, 0.20):
        for ly in (-0.19, 0.19):
            add_cylinder(f"{name}_Leg_{lx}_{ly}", (cx + lx * ca - ly * sa, cy + lx * sa + ly * ca, z + 0.21), 0.022, 0.42, mat=frame_mat, collection=collection, segments=8)


def _add_bar_stool(name: str, cx: float, cy: float, z: float, frame_mat, cushion_mat, collection="Interior_Furniture"):
    add_cylinder(f"{name}_Seat", (cx, cy, z + 0.68), 0.18, 0.06, mat=cushion_mat, collection=collection, segments=16)
    add_cylinder(f"{name}_Stem", (cx, cy, z + 0.34), 0.03, 0.66, mat=frame_mat, collection=collection, segments=10)
    add_cylinder(f"{name}_Base", (cx, cy, z + 0.02), 0.20, 0.03, mat=frame_mat, collection=collection, segments=16)


def _add_lounger(name: str, cx: float, cy: float, z: float, rot_z_deg: float, wood_mat, cushion_mat, collection="Interior_Furniture"):
    ang = math.radians(rot_z_deg)
    ca, sa = math.cos(ang), math.sin(ang)
    add_box(f"{name}_Base", (cx, cy, z + 0.20), (0.78, 1.92, 0.12), mat=wood_mat, collection=collection, rot_z_deg=rot_z_deg, bevel=0.02)
    add_box(f"{name}_Pad", (cx, cy - 0.18 * ca, z + 0.30), (0.70, 1.38, 0.09), mat=cushion_mat, collection=collection, rot_z_deg=rot_z_deg, bevel=0.03)
    b = add_box(f"{name}_Back", (cx - 0.64 * sa, cy + 0.64 * ca, z + 0.48), (0.70, 0.64, 0.09), mat=cushion_mat, collection=collection, rot_z_deg=rot_z_deg, bevel=0.03)
    b.rotation_euler = (math.radians(-30.0), 0.0, ang)


def _add_bathroom_fixtures(prefix: str, vx: float, vy: float, z: float, rot_z_deg: float, mats: dict, vanity_len: float = 1.35, col: str = "Interior_Furniture"):
    walnut, marble, ceramic, lantern = (
        mats["wood_walnut"], mats["marble_white"], mats["ceramic_white"], mats["warm_lantern"],
    )
    add_box(f"{prefix}_Vanity", (vx, vy, z + 0.40), (0.52, vanity_len, 0.78), mat=walnut, collection=col, rot_z_deg=rot_z_deg, bevel=0.015)
    add_box(f"{prefix}_VanityTop", (vx, vy, z + 0.82), (0.56, vanity_len + 0.04, 0.06), mat=marble, collection=col, rot_z_deg=rot_z_deg, bevel=0.01)
    add_cylinder(f"{prefix}_Basin", (vx, vy, z + 0.88), 0.21, 0.10, mat=ceramic, collection=col, segments=18)
    add_cylinder(f"{prefix}_Mirror", (vx, vy, z + 1.52), 0.38, 0.04, mat=lantern, collection=col, segments=24, rot_euler=(0.0, math.radians(90), math.radians(rot_z_deg)))


def _add_living_fireplace(wx: float, cy: float, z: float, z_ceil: float, mats: dict, col: str = "Interior_Furniture"):
    """Sculptural Neo-Chinese travertine & walnut fireplace on Living Room West Wall."""
    granite, travertine, walnut = mats["plinth_granite"], mats["travertine"], mats["wood_walnut"]
    black, bronze, flame, ember, ceramic = (
        mats["black_matte"], mats["bronze_frame"], mats["fireplace_flame"], mats["fireplace_ember"], mats["ceramic_white"],
    )
    add_box_bounds("Fireplace_HearthPlinth", wx, wx + 0.78, cy - 1.12, cy + 1.12, z, z + 0.24, mat=granite, collection=col)
    add_box_bounds("Fireplace_Pier_S", wx, wx + 0.56, cy - 0.96, cy - 0.56, z + 0.24, z + 1.16, mat=travertine, collection=col)
    add_box_bounds("Fireplace_Pier_N", wx, wx + 0.56, cy + 0.56, cy + 0.96, z + 0.24, z + 1.16, mat=travertine, collection=col)
    add_box_bounds("Fireplace_ChimneyBreast", wx, wx + 0.54, cy - 0.96, cy + 0.96, z + 1.16, z_ceil, mat=travertine, collection=col)
    add_box_bounds("Fireplace_FireboxBack", wx, wx + 0.14, cy - 0.58, cy + 0.58, z + 0.24, z + 1.16, mat=black, collection=col)
    add_box_bounds("Fireplace_FireboxFloor", wx + 0.12, wx + 0.54, cy - 0.56, cy + 0.56, z + 0.24, z + 0.29, mat=black, collection=col)
    add_box_bounds("Fireplace_FireboxLintel", wx + 0.12, wx + 0.57, cy - 0.58, cy + 0.58, z + 1.08, z + 1.16, mat=bronze, collection=col)

    for gy in (cy - 0.34, cy - 0.17, cy, cy + 0.17, cy + 0.34):
        add_box(f"Fireplace_GrateBar_{gy:.2f}", (wx + 0.34, gy, z + 0.34), (0.30, 0.025, 0.025), mat=black, collection=col)
    add_box("Fireplace_EmberBed", (wx + 0.33, cy, z + 0.33), (0.26, 0.72, 0.06), mat=ember, collection=col, bevel=0.02)
    for idx, (ly, lz, rx, rz, rad, ln) in enumerate((
        (cy - 0.10, z + 0.40, 82.0, 12.0, 0.055, 0.62),
        (cy + 0.12, z + 0.41, 96.0, -14.0, 0.052, 0.58),
        (cy - 0.02, z + 0.48, 76.0, 26.0, 0.045, 0.48),
    )):
        add_cylinder(f"Fireplace_Log_{idx}", (wx + 0.33, ly, lz), rad, ln, mat=walnut, collection=col, segments=10, rot_euler=(math.radians(rx), math.radians(8.0), math.radians(rz)))

    for fi, (fx, fy, fz, fr, fh, tilt) in enumerate((
        (wx + 0.34, cy, z + 0.62, 0.11, 0.36, 6.0),
        (wx + 0.32, cy - 0.18, z + 0.56, 0.08, 0.26, -12.0),
        (wx + 0.35, cy + 0.17, z + 0.58, 0.085, 0.28, 10.0),
        (wx + 0.30, cy - 0.07, z + 0.66, 0.07, 0.28, -5.0),
        (wx + 0.31, cy + 0.08, z + 0.65, 0.065, 0.25, 8.0),
    )):
        bm_f = bmesh.new()
        bmesh.ops.create_cone(bm_f, cap_ends=True, cap_tris=False, segments=8, radius1=fr, radius2=0.008, depth=fh)
        f_obj = create_mesh_obj(f"Fireplace_Flame_{fi}", bm_f, mat=flame, collection=col, smooth=True)
        f_obj.location = Vector((fx, fy, fz))
        f_obj.rotation_euler = (math.radians(tilt), math.radians(4.0), 0.0)

    add_box_bounds("Fireplace_BronzeTrim", wx + 0.52, wx + 0.57, cy - 0.56, cy + 0.56, z + 0.24, z + 0.30, mat=bronze, collection=col)
    add_box("Fireplace_AshDoor", (wx + 0.79, cy, z + 0.12), (0.03, 0.32, 0.14), mat=black, collection=col)
    add_box("Fireplace_AshHandle", (wx + 0.81, cy + 0.10, z + 0.12), (0.02, 0.04, 0.02), mat=mats["brass_handle"], collection=col)

    add_box_bounds("Fireplace_WoodAlcoveBack", wx, wx + 0.42, cy + 0.68, cy + 1.12, z + 0.24, z + 0.96, mat=granite, collection=col)
    add_box_bounds("Fireplace_WoodAlcoveTop", wx + 0.02, wx + 0.50, cy + 0.66, cy + 1.14, z + 0.94, z + 1.00, mat=travertine, collection=col)
    add_box_bounds("Fireplace_WoodAlcoveSide", wx + 0.02, wx + 0.48, cy + 1.10, cy + 1.16, z + 0.24, z + 0.96, mat=travertine, collection=col)
    for r_row in range(3):
        for r_col in range(2):
            add_cylinder(f"Fireplace_AlcoveLog_{r_row}_{r_col}", (wx + 0.28, cy + 0.80 + r_col * 0.16, z + 0.33 + r_row * 0.14), 0.055, 0.38, mat=mats["wood_cedar"], collection=col, segments=8, rot_euler=(0.0, math.radians(90.0), 0.0))

    tx_t, ty_t = wx + 0.64, cy - 0.88
    add_cylinder("Fireplace_ToolBase", (tx_t, ty_t, z + 0.26), 0.11, 0.03, mat=black, collection=col, segments=12)
    add_cylinder("Fireplace_ToolStem", (tx_t, ty_t, z + 0.62), 0.014, 0.72, mat=black, collection=col, segments=8)
    add_cylinder("Fireplace_ToolRing", (tx_t, ty_t, z + 0.96), 0.08, 0.02, mat=bronze, collection=col, segments=12)
    for ti, ty_o in enumerate((-0.05, 0.0, 0.05)):
        add_cylinder(f"Fireplace_Tool_{ti}", (tx_t + 0.04, ty_t + ty_o, z + 0.64), 0.009, 0.60, mat=black, collection=col, segments=6)

    add_box_bounds("Fireplace_MantelShelf", wx + 0.02, wx + 0.72, cy - 1.06, cy + 1.06, z + 1.18, z + 1.29, mat=walnut, collection=col)
    add_cylinder("Fireplace_MantelVaseL", (wx + 0.62, cy - 0.72, z + 1.44), 0.075, 0.30, mat=ceramic, collection=col, segments=14)
    add_cylinder("Fireplace_MantelVaseR", (wx + 0.62, cy + 0.76, z + 1.39), 0.06, 0.20, mat=mats["brass_handle"], collection=col, segments=14)
    add_box("Fireplace_InkArt", (wx + 0.56, cy, z + 2.08), (0.04, 1.48, 0.98), mat=mats["art_ink"], collection=col)
    add_box("Fireplace_ArtFrame", (wx + 0.55, cy, z + 2.08), (0.03, 1.56, 1.06), mat=walnut, collection=col)


def _build_foyer_and_public_bath(mats: dict, col: str, z1: float):
    walnut, linen, ceramic, glass = mats["wood_walnut"], mats["fabric_linen"], mats["ceramic_white"], mats["glass"]
    add_box("Foyer_CoatCabinet", (-12.05, 10.75, z1 + 1.25), (1.45, 0.50, 2.50), mat=walnut, collection=col, bevel=0.015)
    add_box("Foyer_ShoeBench", (-10.55, 10.75, z1 + 0.24), (1.35, 0.46, 0.44), mat=walnut, collection=col, bevel=0.015)
    add_box("Foyer_BenchCushion", (-10.55, 10.75, z1 + 0.49), (1.28, 0.42, 0.07), mat=linen, collection=col, bevel=0.02)
    add_box("Foyer_Console", (-7.75, 11.70, z1 + 0.42), (0.38, 1.20, 0.82), mat=walnut, collection=col, bevel=0.01)
    add_cylinder("Foyer_Vase", (-7.75, 11.70, z1 + 0.98), 0.11, 0.30, mat=ceramic, collection=col, segments=16)
    _add_bathroom_fixtures("Bath1_Public", -6.96, 11.45, z1, 0.0, mats)
    add_box("Bath1_WC", (-6.82, 10.10, z1 + 0.34), (0.42, 0.62, 0.42), mat=ceramic, collection=col, bevel=0.04)
    add_box("Bath1_ShowerGlass", (-6.08, 10.35, z1 + 1.10), (0.03, 1.05, 2.15), mat=glass, collection=col)


def _build_living_room(mats: dict, col: str, z1: float):
    walnut, linen, sage, terra = mats["wood_walnut"], mats["fabric_linen"], mats["fabric_sage"], mats["fabric_terracotta"]
    travertine, ceramic, bronze, lantern = mats["travertine"], mats["ceramic_white"], mats["bronze_frame"], mats["warm_lantern"]

    _add_living_fireplace(-5.33, 10.15, z1, SLAB2_Z, mats, col=col)
    zp = z1
    add_box("Living_Rug", (-1.60, 10.25, zp + 0.015), (3.50, 2.90, 0.025), mat=linen, collection=col)
    add_box("Living_Sofa_Base", (-1.50, 11.45, zp + 0.20), (2.76, 0.90, 0.34), mat=walnut, collection=col, bevel=0.015)
    for si, sx in enumerate((-2.35, -1.50, -0.65)):
        add_box(f"Living_Sofa_Seat_{si}", (sx, 11.40, zp + 0.44), (0.84, 0.80, 0.16), mat=linen, collection=col, bevel=0.04)
        add_box(f"Living_Sofa_Back_{si}", (sx, 11.80, zp + 0.72), (0.84, 0.18, 0.52), mat=linen, collection=col, bevel=0.04)
    add_box("Living_Sofa_EastBase", (-0.42, 10.22, zp + 0.20), (0.90, 1.66, 0.34), mat=walnut, collection=col, bevel=0.015)
    add_box("Living_Sofa_EastSeat", (-0.46, 10.22, zp + 0.44), (0.80, 1.58, 0.16), mat=linen, collection=col, bevel=0.04)
    add_box("Living_Sofa_EastBack", (-0.06, 10.22, zp + 0.72), (0.18, 1.62, 0.52), mat=linen, collection=col, bevel=0.04)
    for cx, cmat in ((-2.35, terra), (-1.50, sage), (-0.65, terra)):
        add_box(f"Living_Cushion_{cx:.2f}", (cx, 11.58, zp + 0.64), (0.40, 0.16, 0.34), mat=cmat, collection=col, rot_z_deg=8.0, bevel=0.04)
    add_box("Living_Cushion_Fire", (-0.24, 10.22, zp + 0.64), (0.16, 0.42, 0.34), mat=sage, collection=col, rot_z_deg=-6.0, bevel=0.04)

    add_box("Living_CoffeeTable_Top", (-1.90, 10.12, zp + 0.38), (1.36, 0.86, 0.07), mat=travertine, collection=col, bevel=0.018)
    add_box("Living_CoffeeTable_Base", (-1.90, 10.12, zp + 0.18), (0.88, 0.50, 0.34), mat=walnut, collection=col)
    add_box("Living_TeaTray", (-1.90, 10.12, zp + 0.43), (0.46, 0.28, 0.03), mat=walnut, collection=col)
    add_cylinder("Living_Teapot", (-1.97, 10.12, zp + 0.50), 0.07, 0.11, mat=ceramic, collection=col, segments=14)
    for ty in (10.05, 10.19):
        add_cylinder(f"Living_Cup_{ty:.2f}", (-1.77, ty, zp + 0.47), 0.035, 0.05, mat=ceramic, collection=col, segments=12)

    _add_chair("Living_FiresideChair", -2.95, 9.48, zp, 35.0, walnut, terra, collection=col)

    cat_m = mats["pet_cat"]
    add_cylinder("Pet_HearthCat_Body", (-3.15, 10.45, zp + 0.11), 0.20, 0.14, mat=cat_m, collection=col, segments=14)
    add_cylinder("Pet_HearthCat_Head", (-3.00, 10.36, zp + 0.17), 0.105, 0.11, mat=cat_m, collection=col, segments=12)
    for cey in (10.30, 10.42):
        bm_ce = bmesh.new()
        bmesh.ops.create_cone(bm_ce, cap_ends=True, cap_tris=False, segments=4, radius1=0.030, radius2=0.005, depth=0.06)
        ce = create_mesh_obj(f"Pet_HearthCat_Ear_{cey:.2f}", bm_ce, mat=cat_m, collection=col)
        ce.location = Vector((-2.97, cey, zp + 0.25))
    add_box("Pet_HearthCat_Tail", (-3.33, 10.52, zp + 0.07), (0.22, 0.05, 0.05), mat=cat_m, collection=col, rot_z_deg=-28.0, bevel=0.015)

    dog_m = mats["pet_shiba"]
    add_box("Pet_GardenDog_Body", (-3.45, 5.65, z1 + 0.14), (0.56, 0.28, 0.24), mat=dog_m, collection=col, rot_z_deg=-25.0, bevel=0.06)
    add_box("Pet_GardenDog_Head", (-3.24, 5.53, z1 + 0.30), (0.22, 0.20, 0.20), mat=dog_m, collection=col, rot_z_deg=-25.0, bevel=0.05)
    add_box("Pet_GardenDog_Snout", (-3.12, 5.47, z1 + 0.26), (0.11, 0.11, 0.09), mat=linen, collection=col, rot_z_deg=-25.0, bevel=0.025)
    for dex, dey in ((-3.22, 5.45), (-3.16, 5.59)):
        bm_de = bmesh.new()
        bmesh.ops.create_cone(bm_de, cap_ends=True, cap_tris=False, segments=4, radius1=0.04, radius2=0.006, depth=0.09)
        de = create_mesh_obj(f"Pet_GardenDog_Ear_{dey:.2f}", bm_de, mat=dog_m, collection=col)
        de.location = Vector((dex, dey, z1 + 0.43))
    add_cylinder("Pet_GardenDog_Tail", (-3.72, 5.79, z1 + 0.26), 0.045, 0.18, mat=dog_m, collection=col, segments=10, rot_euler=(math.radians(35.0), 0.0, math.radians(-25.0)))

    add_cylinder("Living_PendantCord", (-1.90, 10.12, z1 + 2.85), 0.012, 1.05, mat=bronze, collection=col, segments=8)
    add_cylinder("Living_PendantShade", (-1.90, 10.12, z1 + 2.28), 0.28, 0.22, mat=lantern, collection=col, segments=20)


def _build_ground_bedrooms(mats: dict, col: str, z1: float):
    """Furnish v10 1F Garden Guest Bedroom and Accessible Elder En-Suite (Bed1_Elder + Bath2_Elder)."""
    walnut, sage, terra, ceramic, glass = (
        mats["wood_walnut"], mats["fabric_sage"], mats["fabric_terracotta"], mats["ceramic_white"], mats["glass"],
    )
    # 1F Garden Guest Bedroom (X = 3.8..7.4, Y = 7.0..12.9)
    _add_bed_detailed("Bed2_Guest", 5.20, 9.45, z1, 1.55, 2.00, "E", mats, blanket_mat=terra)
    add_box("Bed2_Wardrobe", (4.55, 12.50, z1 + 1.15), (1.15, 0.46, 2.30), mat=walnut, collection=col, bevel=0.015)

    # Accessible Elder En-Suite (X = 8.8..13.0, Y = 8.9..12.9) + Bath 2 (X = 8.8..13.0, Y = 7.0..8.9)
    _add_bed_detailed("Bed1_Elder", 11.05, 10.95, z1, 1.65, 2.00, "W", mats, blanket_mat=sage)
    add_box("Elder_Wardrobe", (10.95, 12.52, z1 + 1.15), (1.95, 0.48, 2.30), mat=walnut, collection=col, bevel=0.015)
    _add_bathroom_fixtures("Bath2_Elder", 9.95, 7.36, z1, 90.0, mats, vanity_len=1.35)
    add_box("Bath2_WC", (11.30, 7.45, z1 + 0.34), (0.42, 0.62, 0.42), mat=ceramic, collection=col, bevel=0.04)
    add_box("Bath2_ShowerGlass", (11.95, 8.20, z1 + 1.10), (0.03, 1.25, 2.15), mat=glass, collection=col)


def _build_west_wing_interiors(mats: dict, col: str, z1: float):
    walnut, charcoal, marble, ceramic = mats["wood_walnut"], mats["fabric_charcoal"], mats["marble_white"], mats["ceramic_white"]
    steel, black, bronze, brass, lantern = mats["stainless"], mats["black_matte"], mats["bronze_frame"], mats["brass_handle"], mats["warm_lantern"]

    add_box("Laundry_Washer", (-12.42, 8.10, z1 + 0.43), (0.64, 0.64, 0.85), mat=ceramic, collection=col, bevel=0.025)
    add_box("Laundry_Dryer", (-12.42, 8.90, z1 + 0.43), (0.64, 0.64, 0.85), mat=ceramic, collection=col, bevel=0.025)
    add_box_bounds("Laundry_SinkCab", -12.75, -12.05, 9.35, 10.20, z1, z1 + 0.86, mat=walnut, collection=col)
    add_box_bounds("Laundry_CounterTop", -12.77, -12.02, 7.70, 10.22, z1 + 0.87, z1 + 0.93, mat=marble, collection=col)
    add_box("Laundry_UpperCab", (-12.55, 8.95, z1 + 1.95), (0.36, 2.25, 0.72), mat=walnut, collection=col)

    add_box("Kitchen_Fridge", (-12.38, 6.82, z1 + 1.08), (0.76, 0.76, 2.15), mat=steel, collection=col, bevel=0.02)
    add_box_bounds("Kitchen_Counter_N", -11.95, -9.95, 6.55, 7.25, z1, z1 + 0.90, mat=walnut, collection=col)
    add_box_bounds("Kitchen_Top_N", -11.96, -9.93, 6.52, 7.26, z1 + 0.90, z1 + 0.96, mat=marble, collection=col)
    add_box("Kitchen_Cooktop", (-10.95, 6.88, z1 + 0.97), (0.88, 0.54, 0.03), mat=black, collection=col)
    add_box("Kitchen_Hood", (-10.95, 6.88, z1 + 2.38), (0.94, 0.60, 0.78), mat=steel, collection=col)
    add_box_bounds("Kitchen_Counter_W", -12.75, -12.05, 2.60, 6.38, z1, z1 + 0.90, mat=walnut, collection=col)
    add_box_bounds("Kitchen_Top_W", -12.77, -12.02, 2.58, 6.40, z1 + 0.90, z1 + 0.96, mat=marble, collection=col)
    add_cylinder("Kitchen_Faucet", (-12.50, 4.55, z1 + 1.12), 0.02, 0.34, mat=brass, collection=col, segments=10)
    add_box("Kitchen_Island_Base", (-10.25, 4.35, z1 + 0.44), (1.95, 0.88, 0.88), mat=walnut, collection=col, bevel=0.015)
    add_box("Kitchen_Island_Top", (-10.25, 4.35, z1 + 0.91), (2.10, 1.00, 0.06), mat=marble, collection=col, bevel=0.012)
    for bx in (-10.90, -10.25, -9.60):
        _add_bar_stool(f"Kitchen_Stool_{bx:.1f}", bx, 3.62, z1, bronze, charcoal, collection=col)

    add_box("Dining_Table_Top", (-10.50, -0.85, z1 + 0.76), (1.20, 2.80, 0.065), mat=walnut, collection=col, bevel=0.018)
    add_box("Dining_Leg_N", (-10.50, 0.15, z1 + 0.37), (0.84, 0.09, 0.74), mat=bronze, collection=col)
    add_box("Dining_Leg_S", (-10.50, -1.85, z1 + 0.37), (0.84, 0.09, 0.74), mat=bronze, collection=col)
    for dy in (-1.85, -1.18, -0.52, 0.15):
        _add_chair(f"Dining_Chair_W_{dy:.2f}", -11.32, dy, z1, 90.0, walnut, charcoal, collection=col)
        _add_chair(f"Dining_Chair_E_{dy:.2f}", -9.68, dy, z1, -90.0, walnut, charcoal, collection=col)
    add_box("Dining_PendantBar", (-10.50, -0.85, z1 + 2.22), (0.10, 1.85, 0.07), mat=lantern, collection=col)


def _build_east_wing_interiors(mats: dict, col: str, z1: float):
    """Furnish v10 Grand Woodland Study (Y=1.2..7.0) & Lakeside Home Gym (Y=-4.5..1.2)."""
    walnut, charcoal, sage, terra = mats["wood_walnut"], mats["fabric_charcoal"], mats["fabric_sage"], mats["fabric_terracotta"]
    steel, black, bronze = mats["stainless"], mats["black_matte"], mats["bronze_frame"]

    add_box_bounds("Study_Bookshelf", 9.05, 12.65, 6.45, 6.90, z1, z1 + 2.58, mat=walnut, collection=col)
    book_mats = (mats["book_red"], mats["book_blue"], mats["book_ochre"])
    for bi, bx_bk in enumerate((9.40, 10.10, 10.80, 11.50, 12.20)):
        for sz in (z1 + 0.65, z1 + 1.28, z1 + 1.90):
            add_box(f"Study_Books_{bi}_{sz:.1f}", (bx_bk, 6.62, sz), (0.42, 0.24, 0.28), mat=book_mats[(bi + int(sz)) % 3], collection=col)
    add_box("Study_Desk_Top", (10.75, 4.15, z1 + 0.75), (0.92, 1.95, 0.06), mat=walnut, collection=col, bevel=0.015)
    add_box("Study_Desk_Ped", (10.75, 3.42, z1 + 0.37), (0.76, 0.46, 0.74), mat=walnut, collection=col)
    add_box("Study_Desk_Leg", (10.75, 4.95, z1 + 0.37), (0.76, 0.06, 0.74), mat=bronze, collection=col)
    add_box("Study_Monitor", (10.95, 4.15, z1 + 1.05), (0.04, 0.80, 0.44), mat=mats["tv_screen"], collection=col)
    _add_chair("Study_Chair", 9.85, 4.15, z1, 90.0, walnut, charcoal, collection=col)
    _add_chair("Study_ReadingChair", 8.95, 2.20, z1, -35.0, walnut, terra, collection=col)

    add_box("Gym_Rack_PL", (11.55, 0.25, z1 + 1.15), (0.08, 0.08, 2.30), mat=black, collection=col)
    add_box("Gym_Rack_PR", (12.65, 0.25, z1 + 1.15), (0.08, 0.08, 2.30), mat=black, collection=col)
    add_box("Gym_Rack_Top", (12.10, 0.25, z1 + 2.25), (1.18, 0.08, 0.08), mat=black, collection=col)
    add_cylinder("Gym_Barbell", (12.10, 0.05, z1 + 1.35), 0.025, 1.85, mat=steel, collection=col, segments=12, rot_euler=(0.0, math.radians(90), 0.0))
    for px_p in (11.28, 12.92):
        add_cylinder(f"Gym_Plate_{px_p:.2f}", (px_p, 0.05, z1 + 1.35), 0.22, 0.06, mat=black, collection=col, segments=16, rot_euler=(0.0, math.radians(90), 0.0))
    add_box("Gym_Bench", (12.10, -0.70, z1 + 0.36), (0.38, 1.18, 0.42), mat=charcoal, collection=col, bevel=0.025)
    add_box("Gym_Treadmill_Deck", (11.45, -2.55, z1 + 0.14), (1.80, 0.86, 0.16), mat=black, collection=col, bevel=0.02)
    add_box("Gym_Treadmill_Con", (12.22, -2.55, z1 + 1.08), (0.28, 0.78, 0.38), mat=black, collection=col)
    add_box("Gym_Treadmill_PL", (12.18, -2.91, z1 + 0.62), (0.07, 0.07, 0.96), mat=steel, collection=col)
    add_box("Gym_Treadmill_PR", (12.18, -2.19, z1 + 0.62), (0.07, 0.07, 0.96), mat=steel, collection=col)
    add_box("Gym_YogaMat_1", (8.95, -1.35, z1 + 0.015), (1.75, 0.66, 0.02), mat=sage, collection=col)
    add_box("Gym_YogaMat_2", (8.95, -2.25, z1 + 0.015), (1.75, 0.66, 0.02), mat=terra, collection=col)


def _build_2f_master_suite(mats: dict, z2: float):
    """Furnish v10 76 m² West Wing Master Suite: Bedroom + Double-Row Walk-in Closet + 5-Piece Bath 4."""
    col2, walnut, linen = "Second_Floor", mats["wood_walnut"], mats["fabric_linen"]
    sage, terra, marble, ceramic, glass, steel, lantern = (
        mats["fabric_sage"], mats["fabric_terracotta"], mats["marble_white"],
        mats["ceramic_white"], mats["glass"], mats["stainless"], mats["warm_lantern"],
    )
    # Master Bedroom (X = -5.4..0.0, Y = 7.2..14.5)
    add_box_bounds("Master2F_HeadScreen", -3.95, -0.95, 14.22, 14.34, z2 + 0.03, z2 + 1.65, mat=walnut, collection=col2)
    _add_bed_detailed("Bed4_Master2F", -2.45, 13.05, z2 + 0.03, 1.95, 2.10, "S", mats, blanket_mat=linen, col=col2)
    add_box("Master2F_Rug", (-2.45, 12.60, z2 + 0.045), (3.40, 2.80, 0.02), mat=sage, collection=col2)
    add_box("Master2F_Bench", (-2.45, 11.45, z2 + 0.26), (1.65, 0.44, 0.42), mat=walnut, collection=col2, bevel=0.02)
    _add_chair("Master2F_ReadingChair", -0.90, 11.20, z2 + 0.03, -45.0, walnut, terra, collection=col2)
    add_cylinder("Master2F_Lantern", (-2.45, 12.20, z2 + 2.65), 0.28, 0.24, mat=lantern, collection=col2, segments=18)

    # Double-Row Walk-in Closet + Island (X = -10.0..-5.4, Y = 7.2..11.2)
    add_box_bounds("Master2F_Closet_EN", -5.96, -5.52, 9.45, 11.05, z2 + 0.03, z2 + 2.55, mat=walnut, collection=col2)
    add_box_bounds("Master2F_Closet_NE", -7.05, -5.52, 10.60, 11.08, z2 + 0.03, z2 + 2.55, mat=walnut, collection=col2)
    add_box_bounds("Master2F_Closet_NW", -9.88, -8.35, 10.60, 11.08, z2 + 0.03, z2 + 2.55, mat=walnut, collection=col2)
    add_box_bounds("Master2F_Closet_WN", -9.88, -9.42, 9.55, 10.60, z2 + 0.03, z2 + 2.55, mat=walnut, collection=col2)
    add_box("Master2F_ClosetIsland_Base", (-7.80, 9.15, z2 + 0.48), (1.28, 0.72, 0.88), mat=walnut, collection=col2, bevel=0.015)
    add_box("Master2F_ClosetIsland_Top", (-7.80, 9.15, z2 + 0.94), (1.32, 0.76, 0.045), mat=marble, collection=col2, bevel=0.01)

    # 5-Piece Master Bath 4 (X = -10.0..-5.4, Y = 11.2..14.5) with soaking tub facing north forest
    _add_bathroom_fixtures("Bath4_Master2F", -6.30, 11.58, z2 + 0.035, 90.0, mats, vanity_len=1.42, col=col2)
    bm_tub = bmesh.new()
    bmesh.ops.create_cone(bm_tub, cap_ends=True, cap_tris=False, segments=24, radius1=0.42, radius2=0.48, depth=0.58)
    bmesh.ops.scale(bm_tub, vec=Vector((1.85, 0.95, 1.0)), verts=bm_tub.verts)
    tub = create_mesh_obj("Bath4_Master2F_SoakingTub", bm_tub, mat=ceramic, collection=col2, smooth=True)
    tub.location = Vector((-7.75, 13.68, z2 + 0.34))
    add_cylinder("Bath4_Master2F_TubFaucet", (-8.62, 13.68, z2 + 0.58), 0.025, 0.85, mat=steel, collection=col2, segments=10)
    add_box("Bath4_ShowerGlass", (-8.88, 13.80, z2 + 1.15), (0.03, 1.08, 2.20), mat=glass, collection=col2)
    add_box("Bath4_WC", (-6.02, 13.95, z2 + 0.36), (0.42, 0.62, 0.42), mat=ceramic, collection=col2, bevel=0.04)


def _build_2f_family_and_east_suite(mats: dict, z2: float):
    """Furnish v10 Central Cherry-Viewing Family Room and East Secondary En-Suite (Bed3_2F + Bath5_2F)."""
    col2, walnut, linen = "Second_Floor", mats["wood_walnut"], mats["fabric_linen"]
    sage, terra, ceramic, glass, lantern = (
        mats["fabric_sage"], mats["fabric_terracotta"], mats["ceramic_white"], mats["glass"], mats["warm_lantern"],
    )
    # Central Cherry-Viewing Family Room / Tea Lounge (X = 0.0..6.8, Y = 7.2..12.8)
    add_box("Family2F_Rug", (1.30, 11.35, z2 + 0.045), (2.25, 2.75, 0.02), mat=linen, collection=col2)
    add_box("Family2F_SofaBase", (1.30, 12.15, z2 + 0.22), (2.10, 0.86, 0.32), mat=walnut, collection=col2, bevel=0.015)
    add_box("Family2F_SofaSeat", (1.30, 12.11, z2 + 0.44), (2.00, 0.78, 0.14), mat=linen, collection=col2, bevel=0.03)
    add_box("Family2F_SofaBack", (1.30, 12.51, z2 + 0.68), (2.02, 0.16, 0.44), mat=linen, collection=col2, bevel=0.03)
    add_box("Family2F_CoffeeTable", (1.30, 10.55, z2 + 0.24), (1.12, 0.68, 0.34), mat=walnut, collection=col2, bevel=0.018)
    add_cylinder("Family2F_Teapot", (1.30, 10.55, z2 + 0.46), 0.08, 0.11, mat=ceramic, collection=col2, segments=14)
    _add_chair("Family2F_TeaChairE", 4.55, 11.55, z2 + 0.03, -135.0, walnut, terra, collection=col2)
    add_cylinder("Family2F_Lantern", (1.30, 11.20, z2 + 2.65), 0.24, 0.30, mat=lantern, collection=col2, segments=16)

    # East Secondary En-Suite (Bed3_2F: X=6.8..11.6, Y=7.2..12.8; Bath5_2F: X=6.8..8.8, Y=10.4..12.8)
    _add_bed_detailed("Bed3_2F", 10.35, 9.50, z2 + 0.03, 1.55, 2.00, "W", mats, blanket_mat=sage, col=col2)
    add_box("Bed3_2F_Wardrobe", (7.16, 8.75, z2 + 1.15), (0.48, 1.70, 2.30), mat=walnut, collection=col2, bevel=0.015)
    _add_bathroom_fixtures("Bath5_2F", 7.18, 11.05, z2 + 0.035, 0.0, mats, vanity_len=1.12, col=col2)
    add_box("Bath5_WC", (7.30, 12.35, z2 + 0.36), (0.42, 0.62, 0.42), mat=ceramic, collection=col2, bevel=0.04)
    add_box("Bath5_ShowerGlass", (7.95, 12.32, z2 + 1.15), (0.03, 0.85, 2.15), mat=glass, collection=col2)


def _build_2f_terrace_furniture(mats: dict, z2: float):
    """Furnish full walkable 2F sunset, cherry balcony, and stargazing sky terraces down to Y = -4.48."""
    col2, teak, linen, terra, sage, ceramic = (
        "Second_Floor", mats["wood_teak"], mats["fabric_linen"], mats["fabric_terracotta"], mats["fabric_sage"], mats["ceramic_white"],
    )
    _add_lounger("Terrace2_Lounger_W1", -12.32, 6.20, z2 + 0.04, 0.0, teak, linen, collection=col2)
    _add_lounger("Terrace2_Lounger_W2", -12.32, 8.95, z2 + 0.04, 0.0, teak, linen, collection=col2)

    # West Sunset Wing Sky Terrace (X = -12.96..-7.42, Y = -4.48..5.05)
    add_box_bounds("WingDeckW_PlanterS", -12.55, -7.85, -4.28, -3.72, z2 + 0.04, z2 + 0.52, mat=mats["plinth_granite"], collection=col2)
    for bi in range(5):
        bx_p = -12.05 + bi * 0.95
        for sx, sy, h in ((0.0, 0.0, 1.05), (0.14, 0.09, 0.88), (-0.12, -0.08, 0.96)):
            add_cylinder(f"WingDeckW_Bamboo_{bi}_{sx:.2f}", (bx_p + sx, -4.00 + sy, z2 + 0.50 + h * 0.5), 0.022, h, mat=mats["bamboo_green"], collection=col2, segments=6)
    add_box("WingDeckW_SofaBase", (-8.65, 0.15, z2 + 0.20), (0.88, 2.25, 0.32), mat=teak, collection=col2, bevel=0.015)
    add_box("WingDeckW_SofaSeat", (-8.70, 0.15, z2 + 0.42), (0.78, 2.14, 0.14), mat=linen, collection=col2, bevel=0.03)
    add_box("WingDeckW_SofaBack", (-8.30, 0.15, z2 + 0.68), (0.16, 2.18, 0.46), mat=linen, collection=col2, bevel=0.03)
    add_box("WingDeckW_CoffeeTable", (-9.95, 0.15, z2 + 0.24), (0.75, 1.35, 0.38), mat=teak, collection=col2, bevel=0.015)
    _add_chair("WingDeckW_ChairS", -9.95, -1.35, z2 + 0.04, 15.0, teak, terra, collection=col2)
    _add_chair("WingDeckW_ChairN", -9.95, 1.65, z2 + 0.04, 165.0, teak, sage, collection=col2)

    # Central Cherry-Viewing Balcony Seats (tucked East of Family sliding door, 1.29m clear walkway behind)
    _add_chair("Balcony2_Chair_W", 4.15, 5.55, z2 + 0.04, -155.0, teak, linen, collection=col2)
    _add_chair("Balcony2_Chair_E", 5.75, 5.55, z2 + 0.04, 155.0, teak, linen, collection=col2)
    add_cylinder("Balcony2_TeaTable", (4.95, 5.52, z2 + 0.28), 0.30, 0.44, mat=teak, collection=col2, segments=16)

    # East Stargazing Wing Sky Terrace (X = 7.42..12.96, Y = -4.48..5.05)
    add_box_bounds("WingDeckE_PlanterS", 7.85, 12.55, -4.28, -3.72, z2 + 0.04, z2 + 0.52, mat=mats["plinth_granite"], collection=col2)
    for bi in range(5):
        bx_p = 8.35 + bi * 0.95
        for sx, sy, h in ((0.0, 0.0, 1.05), (0.14, 0.09, 0.88), (-0.12, -0.08, 0.96)):
            add_cylinder(f"WingDeckE_Bamboo_{bi}_{sx:.2f}", (bx_p + sx, -4.00 + sy, z2 + 0.50 + h * 0.5), 0.022, h, mat=mats["bamboo_green"], collection=col2, segments=6)
    add_box("WingDeckE_TeaTable", (10.20, 0.80, z2 + 0.22), (1.05, 1.25, 0.32), mat=teak, collection=col2, bevel=0.015)
    add_cylinder("WingDeckE_Teapot", (10.20, 0.80, z2 + 0.44), 0.08, 0.11, mat=ceramic, collection=col2, segments=14)
    for cx_t, cy_t in ((9.45, 0.80), (10.95, 0.80), (10.20, 0.05), (10.20, 1.55)):
        add_cylinder(f"WingDeckE_Cushion_{cx_t:.1f}_{cy_t:.1f}", (cx_t, cy_t, z2 + 0.09), 0.27, 0.10, mat=terra, collection=col2, segments=14)
    add_box("WingDeckE_YogaMat1", (10.20, -1.75, z2 + 0.055), (1.75, 0.66, 0.025), mat=sage, collection=col2)
    add_box("WingDeckE_YogaMat2", (10.20, -2.65, z2 + 0.055), (1.75, 0.66, 0.025), mat=terra, collection=col2)

    for pname, px, py in (
        ("Terrace2_Planter_SW", -7.88, 4.65),
        ("Terrace2_Planter_SE", 7.88, 4.65),
        ("Terrace2_Planter_NW", -12.48, 10.22),
        ("Terrace2_Planter_NE", 12.48, 5.20),
    ):
        add_box(f"{pname}_Pot", (px, py, z2 + 0.28), (0.56, 0.56, 0.48), mat=mats["plinth_granite"], collection=col2, bevel=0.02)
        for sx, sy, h in ((0, 0, 1.35), (0.12, 0.08, 1.15), (-0.11, -0.09, 1.25)):
            add_cylinder(f"{pname}_Stalk_{sx:.2f}", (px + sx, py + sy, z2 + 0.50 + h * 0.5), 0.022, h, mat=mats["bamboo_green"], collection=col2, segments=6)


def build_interiors(mats: dict):
    col, z1, z2 = "Interior_Furniture", FLOOR1_Z, FLOOR2_Z
    _build_foyer_and_public_bath(mats, col, z1)
    _build_living_room(mats, col, z1)
    _build_ground_bedrooms(mats, col, z1)
    _build_west_wing_interiors(mats, col, z1)
    _build_east_wing_interiors(mats, col, z1)
    _build_2f_master_suite(mats, z2)
    _build_2f_family_and_east_suite(mats, z2)
    _build_2f_terrace_furniture(mats, z2)
