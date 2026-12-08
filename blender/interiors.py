"""
Detailed Grounded Interior Furniture & Architectural Fireplace for v10 L-Shaped 4-Bed / 4.5-Bath Plan:
1F Foyer, Public Bath, Living Room + Fireplace, Guest/Elder Bedrooms, Laundry, Kitchen, Dining, Study, Gym;
2F Master Suite, Walk-in Closet, Master Bath 4, Family Tea Lounge, East Suite, and Sky Terraces.
"""
import math

from config import FLOOR1_Z, FLOOR2_Z, SLAB2_Z
from mesh_utils import add_box, add_box_bounds, add_cone_obj, add_cylinder


def _add_bed_detailed(prefix: str, cx: float, cy: float, z: float, width: float, length: float, facing: str, mats: dict, blanket_mat=None, col: str = "Interior_Furniture"):
    walnut, linen, blanket, brass, lantern = (
        mats["wood_walnut"], mats["fabric_linen"], blanket_mat or mats["fabric_sage"], mats["brass_handle"], mats["warm_lantern"],
    )
    is_ns = facing in ("S", "N")
    sx_dim, sy_dim = (width, length) if is_ns else (length, width)

    add_box(f"{prefix}_Frame", (cx, cy, z + 0.16), (sx_dim + 0.12, sy_dim + 0.12, 0.22), mat=walnut, collection=col, bevel=0.015)
    for lx in (-sx_dim * 0.48, sx_dim * 0.48):
        for ly in (-sy_dim * 0.48, sy_dim * 0.48):
            add_cylinder(f"{prefix}_Leg_{lx:.1f}_{ly:.1f}", (cx + lx, cy + ly, z + 0.06), 0.035, 0.12, mat=walnut, collection=col, segments=10)
    add_box(f"{prefix}_Mattress", (cx, cy, z + 0.36), (sx_dim, sy_dim, 0.22), mat=linen, collection=col, bevel=0.04)

    sign = (1.0 if facing == "S" else -1.0) if is_ns else (-1.0 if facing == "E" else 1.0)
    pt = (lambda u, v: (cx + u, cy + v)) if is_ns else (lambda u, v: (cx + v, cy + u))
    sz = (lambda u, v, h: (u, v, h)) if is_ns else (lambda u, v, h: (v, u, h))
    add_box(f"{prefix}_Headboard", (*pt(0.0, sign * (length * 0.5 + 0.05)), z + 0.66), sz(width + 0.18, 0.09, 1.18), mat=walnut, collection=col, bevel=0.02)
    add_box(f"{prefix}_HeadPad", (*pt(0.0, sign * (length * 0.5 - 0.01)), z + 0.72), sz(width - 0.08, 0.06, 0.66), mat=mats["fabric_charcoal"], collection=col, bevel=0.02)
    add_box(f"{prefix}_Duvet", (*pt(0.0, -sign * length * 0.18), z + 0.48), sz(width + 0.06, length * 0.60, 0.06), mat=blanket, collection=col, bevel=0.025)
    for pu in (-width * 0.24, width * 0.24):
        add_box(f"{prefix}_Pillow_{pu:.1f}", (*pt(pu, sign * length * 0.35), z + 0.52), sz(0.62, 0.40, 0.13), mat=linen, collection=col, bevel=0.04)
        if is_ns:
            add_box(f"{prefix}_AccentPil_{pu:.1f}", (cx + pu * 0.75, cy + sign * length * 0.24, z + 0.54), (0.42, 0.22, 0.16), mat=mats["fabric_terracotta"], collection=col, bevel=0.04)
    for side, nu in (("L", -width * 0.5 - 0.38), ("R", width * 0.5 + 0.38)):
        nxy = pt(nu, sign * length * 0.38)
        add_box(f"{prefix}_NS_{side}", (*nxy, z + 0.25), sz(0.48, 0.44, 0.48), mat=walnut, collection=col, bevel=0.015)
        if is_ns:
            add_cylinder(f"{prefix}_LampBase_{side}", (*nxy, z + 0.53), 0.05, 0.08, mat=brass, collection=col, segments=12)
        add_cylinder(f"{prefix}_LampShade_{side}", (*nxy, z + (0.68 if is_ns else 0.65)), 0.12 if is_ns else 0.11, 0.22, mat=lantern, collection=col, segments=14)


def _add_chair(name: str, cx: float, cy: float, z: float, rot_z_deg: float, frame_mat, cushion_mat, collection="Interior_Furniture"):
    ca, sa = math.cos(math.radians(rot_z_deg)), math.sin(math.radians(rot_z_deg))
    add_box(f"{name}_Seat", (cx, cy, z + 0.44), (0.48, 0.46, 0.065), mat=cushion_mat, collection=collection, rot_z_deg=rot_z_deg, bevel=0.018)
    add_box(f"{name}_BackTop", (cx - 0.20 * sa, cy + 0.20 * ca, z + 0.80), (0.48, 0.055, 0.18), mat=frame_mat, collection=collection, rot_z_deg=rot_z_deg, bevel=0.01)
    for sx in (-0.20, 0.0, 0.20):
        add_box(f"{name}_Slat_{sx:.1f}", (cx + sx * ca - 0.20 * sa, cy + sx * sa + 0.20 * ca, z + 0.62), (0.04, 0.04, 0.34), mat=frame_mat, collection=collection, rot_z_deg=rot_z_deg)
    for lx in (-0.20, 0.20):
        for ly in (-0.19, 0.19):
            add_cylinder(f"{name}_Leg_{lx}_{ly}", (cx + lx * ca - ly * sa, cy + lx * sa + ly * ca, z + 0.21), 0.022, 0.42, mat=frame_mat, collection=collection, segments=8)


def _add_lounger(name: str, cx: float, cy: float, z: float, rot_z_deg: float, wood_mat, cushion_mat, collection="Interior_Furniture"):
    ang = math.radians(rot_z_deg)
    ca, sa = math.cos(ang), math.sin(ang)
    add_box(f"{name}_Base", (cx, cy, z + 0.20), (0.78, 1.92, 0.12), mat=wood_mat, collection=collection, rot_z_deg=rot_z_deg, bevel=0.02)
    add_box(f"{name}_Pad", (cx, cy - 0.18 * ca, z + 0.30), (0.70, 1.38, 0.09), mat=cushion_mat, collection=collection, rot_z_deg=rot_z_deg, bevel=0.03)
    b = add_box(f"{name}_Back", (cx - 0.64 * sa, cy + 0.64 * ca, z + 0.48), (0.70, 0.64, 0.09), mat=cushion_mat, collection=collection, rot_z_deg=rot_z_deg, bevel=0.03)
    b.rotation_euler = (math.radians(-30.0), 0.0, ang)


def _add_bathroom_fixtures(prefix: str, vx: float, vy: float, z: float, rot_z_deg: float, mats: dict, vanity_len: float = 1.35, col: str = "Interior_Furniture"):
    add_box(f"{prefix}_Vanity", (vx, vy, z + 0.40), (0.52, vanity_len, 0.78), mat=mats["wood_walnut"], collection=col, rot_z_deg=rot_z_deg, bevel=0.015)
    add_box(f"{prefix}_VanityTop", (vx, vy, z + 0.82), (0.56, vanity_len + 0.04, 0.06), mat=mats["marble_white"], collection=col, rot_z_deg=rot_z_deg, bevel=0.01)
    add_cylinder(f"{prefix}_Basin", (vx, vy, z + 0.88), 0.21, 0.10, mat=mats["ceramic_white"], collection=col, segments=18)
    add_cylinder(f"{prefix}_Mirror", (vx, vy, z + 1.52), 0.38, 0.04, mat=mats["warm_lantern"], collection=col, segments=24, rot_euler=(0.0, math.radians(90), math.radians(rot_z_deg)))


def _add_living_fireplace(wx: float, cy: float, z: float, z_ceil: float, mats: dict, col: str = "Interior_Furniture"):
    """Sculptural Neo-Chinese travertine & walnut fireplace on Living Room West Wall."""
    for name, x0, x1, y0, y1, z0, z1, mk in (
        ("Fireplace_HearthPlinth", wx, wx + 0.78, cy - 1.12, cy + 1.12, z, z + 0.24, "plinth_granite"),
        ("Fireplace_Pier_S", wx, wx + 0.56, cy - 0.96, cy - 0.56, z + 0.24, z + 1.16, "travertine"),
        ("Fireplace_Pier_N", wx, wx + 0.56, cy + 0.56, cy + 0.96, z + 0.24, z + 1.16, "travertine"),
        ("Fireplace_ChimneyBreast", wx, wx + 0.54, cy - 0.96, cy + 0.96, z + 1.16, z_ceil, "travertine"),
        ("Fireplace_FireboxBack", wx, wx + 0.14, cy - 0.58, cy + 0.58, z + 0.24, z + 1.16, "black_matte"),
        ("Fireplace_FireboxFloor", wx + 0.12, wx + 0.54, cy - 0.56, cy + 0.56, z + 0.24, z + 0.29, "black_matte"),
        ("Fireplace_FireboxLintel", wx + 0.12, wx + 0.57, cy - 0.58, cy + 0.58, z + 1.08, z + 1.16, "bronze_frame"),
        ("Fireplace_BronzeTrim", wx + 0.52, wx + 0.57, cy - 0.56, cy + 0.56, z + 0.24, z + 0.30, "bronze_frame"),
        ("Fireplace_WoodAlcoveBack", wx, wx + 0.42, cy + 0.68, cy + 1.12, z + 0.24, z + 0.96, "plinth_granite"),
        ("Fireplace_WoodAlcoveTop", wx + 0.02, wx + 0.50, cy + 0.66, cy + 1.14, z + 0.94, z + 1.00, "travertine"),
        ("Fireplace_WoodAlcoveSide", wx + 0.02, wx + 0.48, cy + 1.10, cy + 1.16, z + 0.24, z + 0.96, "travertine"),
        ("Fireplace_MantelShelf", wx + 0.02, wx + 0.72, cy - 1.06, cy + 1.06, z + 1.18, z + 1.29, "wood_walnut"),
    ):
        add_box_bounds(name, x0, x1, y0, y1, z0, z1, mat=mats[mk], collection=col)

    for gy in (cy - 0.34, cy - 0.17, cy, cy + 0.17, cy + 0.34):
        add_box(f"Fireplace_GrateBar_{gy:.2f}", (wx + 0.34, gy, z + 0.34), (0.30, 0.025, 0.025), mat=mats["black_matte"], collection=col)
    add_box("Fireplace_EmberBed", (wx + 0.33, cy, z + 0.33), (0.26, 0.72, 0.06), mat=mats["fireplace_ember"], collection=col, bevel=0.02)
    for idx, (ly, lz, rx, rz, rad, ln) in enumerate((
        (cy - 0.10, z + 0.40, 82.0, 12.0, 0.055, 0.62),
        (cy + 0.12, z + 0.41, 96.0, -14.0, 0.052, 0.58),
        (cy - 0.02, z + 0.48, 76.0, 26.0, 0.045, 0.48),
    )):
        add_cylinder(f"Fireplace_Log_{idx}", (wx + 0.33, ly, lz), rad, ln, mat=mats["wood_walnut"], collection=col, segments=10, rot_euler=(math.radians(rx), math.radians(8.0), math.radians(rz)))

    for fi, (fx, fy, fz, fr, fh, tilt) in enumerate((
        (wx + 0.34, cy, z + 0.62, 0.11, 0.36, 6.0), (wx + 0.32, cy - 0.18, z + 0.56, 0.08, 0.26, -12.0),
        (wx + 0.35, cy + 0.17, z + 0.58, 0.085, 0.28, 10.0), (wx + 0.30, cy - 0.07, z + 0.66, 0.07, 0.28, -5.0),
        (wx + 0.31, cy + 0.08, z + 0.65, 0.065, 0.25, 8.0),
    )):
        add_cone_obj(f"Fireplace_Flame_{fi}", (fx, fy, fz), fr, 0.008, fh, mat=mats["fireplace_flame"], collection=col, segments=8, rot_euler=(math.radians(tilt), math.radians(4.0), 0.0), smooth=True, uv_scale=0.5)

    for r_row in range(3):
        for r_col in range(2):
            add_cylinder(f"Fireplace_AlcoveLog_{r_row}_{r_col}", (wx + 0.28, cy + 0.80 + r_col * 0.16, z + 0.33 + r_row * 0.14), 0.055, 0.38, mat=mats["wood_cedar"], collection=col, segments=8, rot_euler=(0.0, math.radians(90.0), 0.0))

    tx_t, ty_t = wx + 0.64, cy - 0.88
    add_cylinder("Fireplace_ToolBase", (tx_t, ty_t, z + 0.26), 0.11, 0.03, mat=mats["black_matte"], collection=col, segments=12)
    add_cylinder("Fireplace_ToolStem", (tx_t, ty_t, z + 0.62), 0.014, 0.72, mat=mats["black_matte"], collection=col, segments=8)
    add_cylinder("Fireplace_ToolRing", (tx_t, ty_t, z + 0.96), 0.08, 0.02, mat=mats["bronze_frame"], collection=col, segments=12)
    for ti, ty_o in enumerate((-0.05, 0.0, 0.05)):
        add_cylinder(f"Fireplace_Tool_{ti}", (tx_t + 0.04, ty_t + ty_o, z + 0.64), 0.009, 0.60, mat=mats["black_matte"], collection=col, segments=6)

    for name, loc, sz, mk in (
        ("Fireplace_AshDoor", (wx + 0.79, cy, z + 0.12), (0.03, 0.32, 0.14), "black_matte"),
        ("Fireplace_AshHandle", (wx + 0.81, cy + 0.10, z + 0.12), (0.02, 0.04, 0.02), "brass_handle"),
        ("Fireplace_InkArt", (wx + 0.56, cy, z + 2.08), (0.04, 1.48, 0.98), "art_ink"),
        ("Fireplace_ArtFrame", (wx + 0.55, cy, z + 2.08), (0.03, 1.56, 1.06), "wood_walnut"),
    ):
        add_box(name, loc, sz, mat=mats[mk], collection=col)
    add_cylinder("Fireplace_MantelVaseL", (wx + 0.62, cy - 0.72, z + 1.44), 0.075, 0.30, mat=mats["ceramic_white"], collection=col, segments=14)
    add_cylinder("Fireplace_MantelVaseR", (wx + 0.62, cy + 0.76, z + 1.39), 0.06, 0.20, mat=mats["brass_handle"], collection=col, segments=14)


def _build_foyer_and_public_bath(mats: dict, col: str, z1: float):
    for name, loc, sz, mk, bev in (
        ("Foyer_CoatCabinet", (-12.05, 10.75, z1 + 1.25), (1.45, 0.50, 2.50), "wood_walnut", 0.015),
        ("Foyer_ShoeBench", (-10.55, 10.75, z1 + 0.24), (1.35, 0.46, 0.44), "wood_walnut", 0.015),
        ("Foyer_BenchCushion", (-10.55, 10.75, z1 + 0.49), (1.28, 0.42, 0.07), "fabric_linen", 0.02),
        ("Foyer_Console", (-7.75, 11.70, z1 + 0.42), (0.38, 1.20, 0.82), "wood_walnut", 0.01),
        ("Bath1_WC", (-6.82, 10.10, z1 + 0.34), (0.42, 0.62, 0.42), "ceramic_white", 0.04),
        ("Bath1_ShowerGlass", (-6.08, 10.35, z1 + 1.10), (0.03, 1.05, 2.15), "glass", 0.0),
    ):
        add_box(name, loc, sz, mat=mats[mk], collection=col, bevel=bev)
    add_cylinder("Foyer_Vase", (-7.75, 11.70, z1 + 0.98), 0.11, 0.30, mat=mats["ceramic_white"], collection=col, segments=16)
    _add_bathroom_fixtures("Bath1_Public", -6.96, 11.45, z1, 0.0, mats)


def _build_living_room(mats: dict, col: str, z1: float):
    walnut, linen, sage, terra, ceramic = mats["wood_walnut"], mats["fabric_linen"], mats["fabric_sage"], mats["fabric_terracotta"], mats["ceramic_white"]
    _add_living_fireplace(-5.33, 10.15, z1, SLAB2_Z, mats, col=col)
    for name, loc, sz, mk, bev in (
        ("Living_Rug", (-1.60, 10.25, z1 + 0.015), (3.50, 2.90, 0.025), "fabric_linen", 0.0),
        ("Living_Sofa_Base", (-1.50, 11.45, z1 + 0.20), (2.76, 0.90, 0.34), "wood_walnut", 0.015),
        ("Living_Sofa_EastBase", (-0.42, 10.22, z1 + 0.20), (0.90, 1.66, 0.34), "wood_walnut", 0.015),
        ("Living_Sofa_EastSeat", (-0.46, 10.22, z1 + 0.44), (0.80, 1.58, 0.16), "fabric_linen", 0.04),
        ("Living_Sofa_EastBack", (-0.06, 10.22, z1 + 0.72), (0.18, 1.62, 0.52), "fabric_linen", 0.04),
        ("Living_CoffeeTable_Top", (-1.90, 10.12, z1 + 0.38), (1.36, 0.86, 0.07), "travertine", 0.018),
        ("Living_CoffeeTable_Base", (-1.90, 10.12, z1 + 0.18), (0.88, 0.50, 0.34), "wood_walnut", 0.0),
        ("Living_TeaTray", (-1.90, 10.12, z1 + 0.43), (0.46, 0.28, 0.03), "wood_walnut", 0.0),
    ):
        add_box(name, loc, sz, mat=mats[mk], collection=col, bevel=bev)
    for si, (sx, cmat) in enumerate(((-2.35, terra), (-1.50, sage), (-0.65, terra))):
        add_box(f"Living_Sofa_Seat_{si}", (sx, 11.40, z1 + 0.44), (0.84, 0.80, 0.16), mat=linen, collection=col, bevel=0.04)
        add_box(f"Living_Sofa_Back_{si}", (sx, 11.80, z1 + 0.72), (0.84, 0.18, 0.52), mat=linen, collection=col, bevel=0.04)
        add_box(f"Living_Cushion_{sx:.2f}", (sx, 11.58, z1 + 0.64), (0.40, 0.16, 0.34), mat=cmat, collection=col, rot_z_deg=8.0, bevel=0.04)
    add_box("Living_Cushion_Fire", (-0.24, 10.22, z1 + 0.64), (0.16, 0.42, 0.34), mat=sage, collection=col, rot_z_deg=-6.0, bevel=0.04)
    add_cylinder("Living_Teapot", (-1.97, 10.12, z1 + 0.50), 0.07, 0.11, mat=ceramic, collection=col, segments=14)
    for ty in (10.05, 10.19):
        add_cylinder(f"Living_Cup_{ty:.2f}", (-1.77, ty, z1 + 0.47), 0.035, 0.05, mat=ceramic, collection=col, segments=12)
    _add_chair("Living_FiresideChair", -2.95, 9.48, z1, 35.0, walnut, terra, collection=col)

    cat_m, dog_m = mats["pet_cat"], mats["pet_shiba"]
    add_cylinder("Pet_HearthCat_Body", (-3.15, 10.45, z1 + 0.11), 0.20, 0.14, mat=cat_m, collection=col, segments=14)
    add_cylinder("Pet_HearthCat_Head", (-3.00, 10.36, z1 + 0.17), 0.105, 0.11, mat=cat_m, collection=col, segments=12)
    for cey in (10.30, 10.42):
        add_cone_obj(f"Pet_HearthCat_Ear_{cey:.2f}", (-2.97, cey, z1 + 0.25), 0.030, 0.005, 0.06, mat=cat_m, collection=col, segments=4, smooth=False, uv_scale=0.5)
    add_box("Pet_HearthCat_Tail", (-3.33, 10.52, z1 + 0.07), (0.22, 0.05, 0.05), mat=cat_m, collection=col, rot_z_deg=-28.0, bevel=0.015)

    add_box("Pet_GardenDog_Body", (-3.45, 5.65, z1 + 0.14), (0.56, 0.28, 0.24), mat=dog_m, collection=col, rot_z_deg=-25.0, bevel=0.06)
    add_box("Pet_GardenDog_Head", (-3.24, 5.53, z1 + 0.30), (0.22, 0.20, 0.20), mat=dog_m, collection=col, rot_z_deg=-25.0, bevel=0.05)
    add_box("Pet_GardenDog_Snout", (-3.12, 5.47, z1 + 0.26), (0.11, 0.11, 0.09), mat=linen, collection=col, rot_z_deg=-25.0, bevel=0.025)
    for dex, dey in ((-3.22, 5.45), (-3.16, 5.59)):
        add_cone_obj(f"Pet_GardenDog_Ear_{dey:.2f}", (dex, dey, z1 + 0.43), 0.04, 0.006, 0.09, mat=dog_m, collection=col, segments=4, smooth=False, uv_scale=0.5)
    add_cylinder("Pet_GardenDog_Tail", (-3.72, 5.79, z1 + 0.26), 0.045, 0.18, mat=dog_m, collection=col, segments=10, rot_euler=(math.radians(35.0), 0.0, math.radians(-25.0)))
    add_cylinder("Living_PendantCord", (-1.90, 10.12, z1 + 2.85), 0.012, 1.05, mat=mats["bronze_frame"], collection=col, segments=8)
    add_cylinder("Living_PendantShade", (-1.90, 10.12, z1 + 2.28), 0.28, 0.22, mat=mats["warm_lantern"], collection=col, segments=20)


def _build_ground_bedrooms(mats: dict, col: str, z1: float):
    """Furnish v10 1F Garden Guest Bedroom and Accessible Elder En-Suite."""
    _add_bed_detailed("Bed2_Guest", 5.20, 9.45, z1, 1.55, 2.00, "E", mats, blanket_mat=mats["fabric_terracotta"])
    add_box("Bed2_Wardrobe", (4.55, 12.50, z1 + 1.15), (1.15, 0.46, 2.30), mat=mats["wood_walnut"], collection=col, bevel=0.015)
    _add_bed_detailed("Bed1_Elder", 11.05, 10.95, z1, 1.65, 2.00, "W", mats, blanket_mat=mats["fabric_sage"])
    add_box("Elder_Wardrobe", (10.95, 12.52, z1 + 1.15), (1.95, 0.48, 2.30), mat=mats["wood_walnut"], collection=col, bevel=0.015)
    _add_bathroom_fixtures("Bath2_Elder", 9.95, 7.36, z1, 90.0, mats, vanity_len=1.35)
    add_box("Bath2_WC", (11.30, 7.45, z1 + 0.34), (0.42, 0.62, 0.42), mat=mats["ceramic_white"], collection=col, bevel=0.04)
    add_box("Bath2_ShowerGlass", (11.95, 8.20, z1 + 1.10), (0.03, 1.25, 2.15), mat=mats["glass"], collection=col)


def _build_west_wing_interiors(mats: dict, col: str, z1: float):
    walnut, charcoal, bronze = mats["wood_walnut"], mats["fabric_charcoal"], mats["bronze_frame"]
    for name, x0, x1, y0, y1, z0, z1b, mk in (
        ("Laundry_SinkCab", -12.75, -12.05, 9.35, 10.20, z1, z1 + 0.86, "wood_walnut"),
        ("Laundry_CounterTop", -12.77, -12.02, 7.70, 10.22, z1 + 0.87, z1 + 0.93, "marble_white"),
        ("Kitchen_Counter_N", -11.95, -9.95, 6.55, 7.25, z1, z1 + 0.90, "wood_walnut"),
        ("Kitchen_Top_N", -11.96, -9.93, 6.52, 7.26, z1 + 0.90, z1 + 0.96, "marble_white"),
        ("Kitchen_Counter_W", -12.75, -12.05, 2.60, 6.38, z1, z1 + 0.90, "wood_walnut"),
        ("Kitchen_Top_W", -12.77, -12.02, 2.58, 6.40, z1 + 0.90, z1 + 0.96, "marble_white"),
    ):
        add_box_bounds(name, x0, x1, y0, y1, z0, z1b, mat=mats[mk], collection=col)
    for name, loc, sz, mk, bev in (
        ("Laundry_Washer", (-12.42, 8.10, z1 + 0.43), (0.64, 0.64, 0.85), "ceramic_white", 0.025),
        ("Laundry_Dryer", (-12.42, 8.90, z1 + 0.43), (0.64, 0.64, 0.85), "ceramic_white", 0.025),
        ("Laundry_UpperCab", (-12.55, 8.95, z1 + 1.95), (0.36, 2.25, 0.72), "wood_walnut", 0.0),
        ("Kitchen_Fridge", (-12.38, 6.82, z1 + 1.08), (0.76, 0.76, 2.15), "stainless", 0.02),
        ("Kitchen_Cooktop", (-10.95, 6.88, z1 + 0.97), (0.88, 0.54, 0.03), "black_matte", 0.0),
        ("Kitchen_Hood", (-10.95, 6.88, z1 + 2.38), (0.94, 0.60, 0.78), "stainless", 0.0),
        ("Kitchen_Island_Base", (-10.25, 4.35, z1 + 0.44), (1.95, 0.88, 0.88), "wood_walnut", 0.015),
        ("Kitchen_Island_Top", (-10.25, 4.35, z1 + 0.91), (2.10, 1.00, 0.06), "marble_white", 0.012),
        ("Dining_Table_Top", (-10.50, -0.85, z1 + 0.76), (1.20, 2.80, 0.065), "wood_walnut", 0.018),
        ("Dining_Leg_N", (-10.50, 0.15, z1 + 0.37), (0.84, 0.09, 0.74), "bronze_frame", 0.0),
        ("Dining_Leg_S", (-10.50, -1.85, z1 + 0.37), (0.84, 0.09, 0.74), "bronze_frame", 0.0),
        ("Dining_PendantBar", (-10.50, -0.85, z1 + 2.22), (0.10, 1.85, 0.07), "warm_lantern", 0.0),
    ):
        add_box(name, loc, sz, mat=mats[mk], collection=col, bevel=bev)
    add_cylinder("Kitchen_Faucet", (-12.50, 4.55, z1 + 1.12), 0.02, 0.34, mat=mats["brass_handle"], collection=col, segments=10)
    for bx in (-10.90, -10.25, -9.60):
        add_cylinder(f"Kitchen_Stool_{bx:.1f}_Seat", (bx, 3.62, z1 + 0.68), 0.18, 0.06, mat=charcoal, collection=col, segments=16)
        add_cylinder(f"Kitchen_Stool_{bx:.1f}_Stem", (bx, 3.62, z1 + 0.34), 0.03, 0.66, mat=bronze, collection=col, segments=10)
        add_cylinder(f"Kitchen_Stool_{bx:.1f}_Base", (bx, 3.62, z1 + 0.02), 0.20, 0.03, mat=bronze, collection=col, segments=16)
    for dy in (-1.85, -1.18, -0.52, 0.15):
        _add_chair(f"Dining_Chair_W_{dy:.2f}", -11.32, dy, z1, 90.0, walnut, charcoal, collection=col)
        _add_chair(f"Dining_Chair_E_{dy:.2f}", -9.68, dy, z1, -90.0, walnut, charcoal, collection=col)


def _build_east_wing_interiors(mats: dict, col: str, z1: float):
    """Furnish v10 Grand Woodland Study & Lakeside Home Gym."""
    walnut = mats["wood_walnut"]
    add_box_bounds("Study_Bookshelf", 9.05, 12.65, 6.45, 6.90, z1, z1 + 2.58, mat=walnut, collection=col)
    book_mats = (mats["book_red"], mats["book_blue"], mats["book_ochre"])
    for bi, bx_bk in enumerate((9.40, 10.10, 10.80, 11.50, 12.20)):
        for sz in (z1 + 0.65, z1 + 1.28, z1 + 1.90):
            add_box(f"Study_Books_{bi}_{sz:.1f}", (bx_bk, 6.62, sz), (0.42, 0.24, 0.28), mat=book_mats[(bi + int(sz)) % 3], collection=col)
    for name, loc, sz, mk, bev in (
        ("Study_Desk_Top", (10.75, 4.15, z1 + 0.75), (0.92, 1.95, 0.06), "wood_walnut", 0.015),
        ("Study_Desk_Ped", (10.75, 3.42, z1 + 0.37), (0.76, 0.46, 0.74), "wood_walnut", 0.0),
        ("Study_Desk_Leg", (10.75, 4.95, z1 + 0.37), (0.76, 0.06, 0.74), "bronze_frame", 0.0),
        ("Study_Monitor", (10.95, 4.15, z1 + 1.05), (0.04, 0.80, 0.44), "tv_screen", 0.0),
        ("Gym_Rack_PL", (11.55, 0.25, z1 + 1.15), (0.08, 0.08, 2.30), "black_matte", 0.0),
        ("Gym_Rack_PR", (12.65, 0.25, z1 + 1.15), (0.08, 0.08, 2.30), "black_matte", 0.0),
        ("Gym_Rack_Top", (12.10, 0.25, z1 + 2.25), (1.18, 0.08, 0.08), "black_matte", 0.0),
        ("Gym_Bench", (12.10, -0.70, z1 + 0.36), (0.38, 1.18, 0.42), "fabric_charcoal", 0.025),
        ("Gym_Treadmill_Deck", (11.45, -2.55, z1 + 0.14), (1.80, 0.86, 0.16), "black_matte", 0.02),
        ("Gym_Treadmill_Con", (12.22, -2.55, z1 + 1.08), (0.28, 0.78, 0.38), "black_matte", 0.0),
        ("Gym_Treadmill_PL", (12.18, -2.91, z1 + 0.62), (0.07, 0.07, 0.96), "stainless", 0.0),
        ("Gym_Treadmill_PR", (12.18, -2.19, z1 + 0.62), (0.07, 0.07, 0.96), "stainless", 0.0),
        ("Gym_YogaMat_1", (8.95, -1.35, z1 + 0.015), (1.75, 0.66, 0.02), "fabric_sage", 0.0),
        ("Gym_YogaMat_2", (8.95, -2.25, z1 + 0.015), (1.75, 0.66, 0.02), "fabric_terracotta", 0.0),
    ):
        add_box(name, loc, sz, mat=mats[mk], collection=col, bevel=bev)
    _add_chair("Study_Chair", 9.85, 4.15, z1, 90.0, walnut, mats["fabric_charcoal"], collection=col)
    _add_chair("Study_ReadingChair", 8.95, 2.20, z1, -35.0, walnut, mats["fabric_terracotta"], collection=col)
    rot_y = (0.0, math.radians(90), 0.0)
    add_cylinder("Gym_Barbell", (12.10, 0.05, z1 + 1.35), 0.025, 1.85, mat=mats["stainless"], collection=col, segments=12, rot_euler=rot_y)
    for px_p in (11.28, 12.92):
        add_cylinder(f"Gym_Plate_{px_p:.2f}", (px_p, 0.05, z1 + 1.35), 0.22, 0.06, mat=mats["black_matte"], collection=col, segments=16, rot_euler=rot_y)


def _build_2f_master_suite(mats: dict, z2: float):
    """Furnish v10 76 m² West Wing Master Suite: Bedroom + Walk-in Closet + 5-Piece Bath 4."""
    col2, walnut = "Second_Floor", mats["wood_walnut"]
    add_box_bounds("Master2F_HeadScreen", -3.95, -0.95, 14.22, 14.34, z2 + 0.03, z2 + 1.65, mat=walnut, collection=col2)
    _add_bed_detailed("Bed4_Master2F", -2.45, 13.05, z2 + 0.03, 1.95, 2.10, "S", mats, blanket_mat=mats["fabric_linen"], col=col2)
    add_box("Master2F_Rug", (-2.45, 12.60, z2 + 0.045), (3.40, 2.80, 0.02), mat=mats["fabric_sage"], collection=col2)
    add_box("Master2F_Bench", (-2.45, 11.45, z2 + 0.26), (1.65, 0.44, 0.42), mat=walnut, collection=col2, bevel=0.02)
    _add_chair("Master2F_ReadingChair", -0.90, 11.20, z2 + 0.03, -45.0, walnut, mats["fabric_terracotta"], collection=col2)
    add_cylinder("Master2F_Lantern", (-2.45, 12.20, z2 + 2.65), 0.28, 0.24, mat=mats["warm_lantern"], collection=col2, segments=18)

    for cname, x0, x1, y0, y1 in (
        ("Master2F_Closet_EN", -5.96, -5.52, 9.45, 11.05), ("Master2F_Closet_NE", -7.05, -5.52, 10.60, 11.08),
        ("Master2F_Closet_NW", -9.88, -8.35, 10.60, 11.08), ("Master2F_Closet_WN", -9.88, -9.42, 9.55, 10.60),
    ):
        add_box_bounds(cname, x0, x1, y0, y1, z2 + 0.03, z2 + 2.55, mat=walnut, collection=col2)
    add_box("Master2F_ClosetIsland_Base", (-7.80, 9.15, z2 + 0.48), (1.28, 0.72, 0.88), mat=walnut, collection=col2, bevel=0.015)
    add_box("Master2F_ClosetIsland_Top", (-7.80, 9.15, z2 + 0.94), (1.32, 0.76, 0.045), mat=mats["marble_white"], collection=col2, bevel=0.01)

    _add_bathroom_fixtures("Bath4_Master2F", -6.30, 11.58, z2 + 0.035, 90.0, mats, vanity_len=1.42, col=col2)
    add_cone_obj("Bath4_Master2F_SoakingTub", (-7.75, 13.68, z2 + 0.34), 0.42, 0.48, 0.58, mat=mats["ceramic_white"], collection=col2, segments=24, smooth=True, uv_scale=0.5, scale_vec=(1.85, 0.95, 1.0))
    add_cylinder("Bath4_Master2F_TubFaucet", (-8.62, 13.68, z2 + 0.58), 0.025, 0.85, mat=mats["stainless"], collection=col2, segments=10)
    add_box("Bath4_ShowerGlass", (-8.88, 13.80, z2 + 1.15), (0.03, 1.08, 2.20), mat=mats["glass"], collection=col2)
    add_box("Bath4_WC", (-6.02, 13.95, z2 + 0.36), (0.42, 0.62, 0.42), mat=mats["ceramic_white"], collection=col2, bevel=0.04)


def _build_2f_family_and_east_suite(mats: dict, z2: float):
    """Furnish v10 Central Cherry-Viewing Family Room and East Secondary En-Suite."""
    col2, walnut = "Second_Floor", mats["wood_walnut"]
    for name, loc, sz, mk, bev in (
        ("Family2F_Rug", (1.30, 11.35, z2 + 0.045), (2.25, 2.75, 0.02), "fabric_linen", 0.0),
        ("Family2F_SofaBase", (1.30, 12.15, z2 + 0.22), (2.10, 0.86, 0.32), "wood_walnut", 0.015),
        ("Family2F_SofaSeat", (1.30, 12.11, z2 + 0.44), (2.00, 0.78, 0.14), "fabric_linen", 0.03),
        ("Family2F_SofaBack", (1.30, 12.51, z2 + 0.68), (2.02, 0.16, 0.44), "fabric_linen", 0.03),
        ("Family2F_CoffeeTable", (1.30, 10.55, z2 + 0.24), (1.12, 0.68, 0.34), "wood_walnut", 0.018),
        ("Bed3_2F_Wardrobe", (7.16, 8.75, z2 + 1.15), (0.48, 1.70, 2.30), "wood_walnut", 0.015),
        ("Bath5_WC", (7.30, 12.35, z2 + 0.36), (0.42, 0.62, 0.42), "ceramic_white", 0.04),
        ("Bath5_ShowerGlass", (7.95, 12.32, z2 + 1.15), (0.03, 0.85, 2.15), "glass", 0.0),
    ):
        add_box(name, loc, sz, mat=mats[mk], collection=col2, bevel=bev)
    add_cylinder("Family2F_Teapot", (1.30, 10.55, z2 + 0.46), 0.08, 0.11, mat=mats["ceramic_white"], collection=col2, segments=14)
    _add_chair("Family2F_TeaChairE", 4.55, 11.55, z2 + 0.03, -135.0, walnut, mats["fabric_terracotta"], collection=col2)
    add_cylinder("Family2F_Lantern", (1.30, 11.20, z2 + 2.65), 0.24, 0.30, mat=mats["warm_lantern"], collection=col2, segments=16)
    _add_bed_detailed("Bed3_2F", 10.35, 9.50, z2 + 0.03, 1.55, 2.00, "W", mats, blanket_mat=mats["fabric_sage"], col=col2)
    _add_bathroom_fixtures("Bath5_2F", 7.18, 11.05, z2 + 0.035, 0.0, mats, vanity_len=1.12, col=col2)


def _build_2f_terrace_furniture(mats: dict, z2: float):
    """Furnish full walkable 2F sunset, cherry balcony, and stargazing sky terraces."""
    col2, teak, linen, terra, sage = "Second_Floor", mats["wood_teak"], mats["fabric_linen"], mats["fabric_terracotta"], mats["fabric_sage"]
    for idx, ly in enumerate((6.20, 8.95), 1):
        _add_lounger(f"Terrace2_Lounger_W{idx}", -12.32, ly, z2 + 0.04, 0.0, teak, linen, collection=col2)

    for prefix, x0, x1, bx0 in (("WingDeckW", -12.55, -7.85, -12.05), ("WingDeckE", 7.85, 12.55, 8.35)):
        add_box_bounds(f"{prefix}_PlanterS", x0, x1, -4.28, -3.72, z2 + 0.04, z2 + 0.52, mat=mats["plinth_granite"], collection=col2)
        for bi in range(5):
            for sx, sy, h in ((0.0, 0.0, 1.05), (0.14, 0.09, 0.88), (-0.12, -0.08, 0.96)):
                add_cylinder(f"{prefix}_Bamboo_{bi}_{sx:.2f}", (bx0 + bi * 0.95 + sx, -4.00 + sy, z2 + 0.50 + h * 0.5), 0.022, h, mat=mats["bamboo_green"], collection=col2, segments=6)

    for name, loc, sz, mk, bev in (
        ("WingDeckW_SofaBase", (-8.65, 0.15, z2 + 0.20), (0.88, 2.25, 0.32), "wood_teak", 0.015),
        ("WingDeckW_SofaSeat", (-8.70, 0.15, z2 + 0.42), (0.78, 2.14, 0.14), "fabric_linen", 0.03),
        ("WingDeckW_SofaBack", (-8.30, 0.15, z2 + 0.68), (0.16, 2.18, 0.46), "fabric_linen", 0.03),
        ("WingDeckW_CoffeeTable", (-9.95, 0.15, z2 + 0.24), (0.75, 1.35, 0.38), "wood_teak", 0.015),
        ("WingDeckE_TeaTable", (10.20, 0.80, z2 + 0.22), (1.05, 1.25, 0.32), "wood_teak", 0.015),
        ("WingDeckE_YogaMat1", (10.20, -1.75, z2 + 0.055), (1.75, 0.66, 0.025), "fabric_sage", 0.0),
        ("WingDeckE_YogaMat2", (10.20, -2.65, z2 + 0.055), (1.75, 0.66, 0.025), "fabric_terracotta", 0.0),
    ):
        add_box(name, loc, sz, mat=mats[mk], collection=col2, bevel=bev)
    _add_chair("WingDeckW_ChairS", -9.95, -1.35, z2 + 0.04, 15.0, teak, terra, collection=col2)
    _add_chair("WingDeckW_ChairN", -9.95, 1.65, z2 + 0.04, 165.0, teak, sage, collection=col2)
    _add_chair("Balcony2_Chair_W", 4.15, 5.55, z2 + 0.04, -155.0, teak, linen, collection=col2)
    _add_chair("Balcony2_Chair_E", 5.75, 5.55, z2 + 0.04, 155.0, teak, linen, collection=col2)
    add_cylinder("Balcony2_TeaTable", (4.95, 5.52, z2 + 0.28), 0.30, 0.44, mat=teak, collection=col2, segments=16)
    add_cylinder("WingDeckE_Teapot", (10.20, 0.80, z2 + 0.44), 0.08, 0.11, mat=mats["ceramic_white"], collection=col2, segments=14)
    for cx_t, cy_t in ((9.45, 0.80), (10.95, 0.80), (10.20, 0.05), (10.20, 1.55)):
        add_cylinder(f"WingDeckE_Cushion_{cx_t:.1f}_{cy_t:.1f}", (cx_t, cy_t, z2 + 0.09), 0.27, 0.10, mat=terra, collection=col2, segments=14)

    for pname, px, py in (
        ("Terrace2_Planter_SW", -7.88, 4.65), ("Terrace2_Planter_SE", 7.88, 4.65),
        ("Terrace2_Planter_NW", -12.48, 10.22), ("Terrace2_Planter_NE", 12.48, 5.20),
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
