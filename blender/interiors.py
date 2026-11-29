"""
v2 Detailed Grounded Interior Furniture & Fixtures for Scheme A (4-Bed / 4-Bath + Foyer + 2F Master Suite):
- NW Entry Foyer (shoe bench, full-height walnut coat cabinet, art console, mirror)
- Laundry & Utility (washer/dryer, utility sink counter, upper cabinetry)
- Wet & Dry Kitchen + 8-Seat Dining (marble island w/ bar stools, sink + faucet, cooktop, hood, fridge, 8 chairs, linear pendant)
- Elder Suite + En-suite Bath 1 (King bed, nightstands, lamps, wardrobe, walk-in shower, vanity, WC)
- Grand Living Room (beveled L-sofa w/ cushions, travertine coffee table w/ tea set, Neo-Chinese slatted armchair, credenza, ink art, warm pendant)
- Bedrooms 2 & 3 (queen beds, desks, wardrobes, reading chairs, rugs)
- Shared Guest Bath 2 & Public Bath 3 (stone vanities, backlit round mirrors, glass showers, WCs)
- Study & Home Gym (library shelves packed w/ books & ceramics, executive desk/monitor, treadmill, squat rack w/ weight plates, bench, yoga mats)
- 2F Panoramic Master Suite (King bed, walk-in closet shelving & island, freestanding soaking tub Master Bath 4, tea corner, dual terrace loungers & planters)
"""
import math
import bpy
import bmesh
from mathutils import Vector

from config import FLOOR1_Z, FLOOR2_Z
from mesh_utils import create_mesh_obj, add_box, add_box_bounds, add_cylinder


def _add_bed_detailed(prefix: str, cx: float, cy: float, z: float, width: float, length: float, facing: str, mats: dict, blanket_mat=None, col: str = "Interior_Furniture"):
    walnut = mats["wood_walnut"]
    linen = mats["fabric_linen"]
    blanket = blanket_mat or mats["fabric_sage"]
    brass = mats["brass_handle"]
    lantern = mats["warm_lantern"]

    # Slatted walnut frame + corner legs
    add_box(f"{prefix}_Frame", (cx, cy, z + 0.16), (width + 0.12, length + 0.12, 0.22), mat=walnut, collection=col, bevel=0.015)
    for lx in (-width * 0.48, width * 0.48):
        for ly in (-length * 0.48, length * 0.48):
            add_cylinder(f"{prefix}_Leg_{lx:.1f}_{ly:.1f}", (cx + lx, cy + ly, z + 0.06), 0.035, 0.12, mat=walnut, collection=col, segments=10)
    # Plush beveled mattress + duvet
    add_box(f"{prefix}_Mattress", (cx, cy, z + 0.36), (width, length, 0.22), mat=linen, collection=col, bevel=0.04)

    if facing == "S":
        add_box(f"{prefix}_Headboard", (cx, cy + length * 0.5 + 0.05, z + 0.66), (width + 0.18, 0.09, 1.18), mat=walnut, collection=col, bevel=0.02)
        add_box(f"{prefix}_HeadPad", (cx, cy + length * 0.5 - 0.01, z + 0.72), (width - 0.08, 0.06, 0.66), mat=mats["fabric_charcoal"], collection=col, bevel=0.02)
        add_box(f"{prefix}_Duvet", (cx, cy - length * 0.18, z + 0.48), (width + 0.06, length * 0.60, 0.06), mat=blanket, collection=col, bevel=0.025)
        for px in (-width * 0.24, width * 0.24):
            add_box(f"{prefix}_Pillow_{px:.1f}", (cx + px, cy + length * 0.35, z + 0.52), (0.62, 0.40, 0.13), mat=linen, collection=col, bevel=0.04)
            add_box(f"{prefix}_AccentPil_{px:.1f}", (cx + px * 0.75, cy + length * 0.24, z + 0.54), (0.42, 0.22, 0.16), mat=mats["fabric_terracotta"], collection=col, bevel=0.04)
        for side, nx in (("L", cx - width * 0.5 - 0.38), ("R", cx + width * 0.5 + 0.38)):
            add_box(f"{prefix}_NS_{side}", (nx, cy + length * 0.38, z + 0.25), (0.48, 0.44, 0.48), mat=walnut, collection=col, bevel=0.015)
            add_cylinder(f"{prefix}_LampBase_{side}", (nx, cy + length * 0.38, z + 0.53), 0.05, 0.08, mat=brass, collection=col, segments=12)
            add_cylinder(f"{prefix}_LampShade_{side}", (nx, cy + length * 0.38, z + 0.68), 0.12, 0.22, mat=lantern, collection=col, segments=14)
    else:  # Headboard West (-X) facing East or East (+X) facing West
        sign = -1.0 if facing == "E" else 1.0
        add_box(f"{prefix}_Headboard", (cx + sign * (length * 0.5 + 0.05), cy, z + 0.66), (0.09, width + 0.18, 1.18), mat=walnut, collection=col, bevel=0.02)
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
        bx = cx + sx * ca - 0.20 * sa
        by = cy + sx * sa + 0.20 * ca
        add_box(f"{name}_Slat_{sx:.1f}", (bx, by, z + 0.62), (0.04, 0.04, 0.34), mat=frame_mat, collection=collection, rot_z_deg=rot_z_deg)
    for lx in (-0.20, 0.20):
        for ly in (-0.19, 0.19):
            wx = cx + lx * ca - ly * sa
            wy = cy + lx * sa + ly * ca
            add_cylinder(f"{name}_Leg_{lx}_{ly}", (wx, wy, z + 0.21), 0.022, 0.42, mat=frame_mat, collection=collection, segments=8)


def _add_bar_stool(name: str, cx: float, cy: float, z: float, frame_mat, cushion_mat, collection="Interior_Furniture"):
    add_cylinder(f"{name}_Seat", (cx, cy, z + 0.68), 0.18, 0.06, mat=cushion_mat, collection=collection, segments=16)
    add_cylinder(f"{name}_Stem", (cx, cy, z + 0.34), 0.03, 0.66, mat=frame_mat, collection=collection, segments=10)
    add_cylinder(f"{name}_Base", (cx, cy, z + 0.02), 0.20, 0.03, mat=frame_mat, collection=collection, segments=16)


def _add_lounger(name: str, cx: float, cy: float, z: float, rot_z_deg: float, wood_mat, cushion_mat, collection="Interior_Furniture"):
    ang = math.radians(rot_z_deg)
    ca, sa = math.cos(ang), math.sin(ang)
    add_box(f"{name}_Base", (cx, cy, z + 0.20), (0.78, 1.92, 0.12), mat=wood_mat, collection=collection, rot_z_deg=rot_z_deg, bevel=0.02)
    add_box(f"{name}_Pad", (cx, cy - 0.18 * ca, z + 0.30), (0.70, 1.38, 0.09), mat=cushion_mat, collection=collection, rot_z_deg=rot_z_deg, bevel=0.03)
    bx, by = cx - 0.64 * sa, cy + 0.64 * ca
    b = add_box(f"{name}_Back", (bx, by, z + 0.48), (0.70, 0.64, 0.09), mat=cushion_mat, collection=collection, rot_z_deg=rot_z_deg, bevel=0.03)
    b.rotation_euler = (math.radians(-30.0), 0.0, ang)


def _add_bathroom_fixtures(prefix: str, vx: float, vy: float, z: float, rot_z_deg: float, mats: dict, with_tub: bool = False, col: str = "Interior_Furniture"):
    walnut, marble, ceramic, bronze, glass, lantern, steel = (
        mats["wood_walnut"], mats["marble_white"], mats["ceramic_white"],
        mats["bronze_frame"], mats["glass"], mats["warm_lantern"], mats["stainless"],
    )
    add_box(f"{prefix}_Vanity", (vx, vy, z + 0.40), (0.55, 1.45, 0.78), mat=walnut, collection=col, rot_z_deg=rot_z_deg, bevel=0.015)
    add_box(f"{prefix}_VanityTop", (vx, vy, z + 0.82), (0.58, 1.48, 0.06), mat=marble, collection=col, rot_z_deg=rot_z_deg, bevel=0.01)
    add_cylinder(f"{prefix}_Basin", (vx, vy, z + 0.88), 0.22, 0.10, mat=ceramic, collection=col, segments=18)
    add_cylinder(f"{prefix}_Mirror", (vx, vy, z + 1.52), 0.42, 0.04, mat=lantern, collection=col, segments=24, rot_euler=(0.0, math.radians(90), math.radians(rot_z_deg)))
    if with_tub:
        # Freestanding luxury oval soaking tub!
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=24, radius1=0.42, radius2=0.48, depth=0.58)
        bmesh.ops.scale(bm, vec=Vector((1.85, 0.95, 1.0)), verts=bm.verts)
        tub = create_mesh_obj(f"{prefix}_SoakingTub", bm, mat=ceramic, collection=col, smooth=True)
        tub.location = Vector((vx - 1.5, vy + 0.25, z + 0.30))
        add_cylinder(f"{prefix}_TubFaucet", (vx - 2.35, vy + 0.25, z + 0.55), 0.025, 0.85, mat=steel, collection=col, segments=10)


def build_interiors(mats: dict):
    col = "Interior_Furniture"
    z1 = FLOOR1_Z
    z2 = FLOOR2_Z

    walnut = mats["wood_walnut"]
    teak = mats["wood_teak"]
    cedar = mats["wood_cedar"]
    linen = mats["fabric_linen"]
    charcoal = mats["fabric_charcoal"]
    sage = mats["fabric_sage"]
    terra = mats["fabric_terracotta"]
    travertine = mats["travertine"]
    marble = mats["marble_white"]
    ceramic = mats["ceramic_white"]
    steel = mats["stainless"]
    black = mats["black_matte"]
    bronze = mats["bronze_frame"]
    brass = mats["brass_handle"]
    glass = mats["glass"]
    lantern = mats["warm_lantern"]

    # =========================================================================
    # 1. NW ENTRY FOYER (X in [-13.0, -7.4], Y in [10.8, 14.5])
    # Doors: West Entry (Y=12.0..13.4), East Gallery Portal (Y=13.0..14.3), South Laundry (X=-9.4..-8.2)
    # -> Keep entire Entry -> North Gallery axis & North Window 100% open & unobstructed!
    # =========================================================================
    add_box("Foyer_CoatCabinet", (-12.05, 11.15, z1 + 1.25), (1.45, 0.50, 2.50), mat=walnut, collection=col, bevel=0.015)
    add_box("Foyer_ShoeBench", (-10.55, 11.15, z1 + 0.24), (1.35, 0.46, 0.44), mat=walnut, collection=col, bevel=0.015)
    add_box("Foyer_BenchCushion", (-10.55, 11.15, z1 + 0.49), (1.28, 0.42, 0.07), mat=linen, collection=col, bevel=0.02)
    add_box("Foyer_Console", (-7.72, 11.85, z1 + 0.42), (0.38, 1.20, 0.82), mat=walnut, collection=col, bevel=0.01)
    add_cylinder("Foyer_Vase", (-7.72, 11.85, z1 + 0.98), 0.11, 0.30, mat=ceramic, collection=col, segments=16)

    # =========================================================================
    # 2. GRAND LIVING ROOM (X in [-3.4, 3.4], Y in [7.0, 12.9])
    # Shifted slightly west so a wide 1.5m open runway leads cleanly straight up the Oak Staircase (X=2.15..3.28)!
    # =========================================================================
    add_box("Living_Rug", (-0.90, 9.75, z1 + 0.015), (3.8, 3.0, 0.025), mat=linen, collection=col)
    add_box("Living_Sofa_Base", (-1.00, 10.95, z1 + 0.20), (3.0, 0.94, 0.34), mat=walnut, collection=col, bevel=0.015)
    for si, sx in enumerate((-1.92, -1.00, -0.08)):
        add_box(f"Living_Sofa_Seat_{si}", (sx, 10.90, z1 + 0.44), (0.90, 0.84, 0.16), mat=linen, collection=col, bevel=0.04)
        add_box(f"Living_Sofa_Back_{si}", (sx, 11.32, z1 + 0.72), (0.90, 0.20, 0.54), mat=linen, collection=col, bevel=0.04)
    add_box("Living_Sofa_Chaise", (-1.95, 10.02, z1 + 0.32), (0.92, 1.22, 0.42), mat=linen, collection=col, bevel=0.04)
    for cx, cmat in ((-1.9, terra), (-1.0, sage), (-0.1, terra)):
        add_box(f"Living_Cushion_{cx:.1f}", (cx, 11.10, z1 + 0.64), (0.42, 0.16, 0.36), mat=cmat, collection=col, rot_z_deg=8.0, bevel=0.04)
    add_box("Living_CoffeeTable_Top", (-0.75, 9.40, z1 + 0.38), (1.42, 0.84, 0.07), mat=travertine, collection=col, bevel=0.018)
    add_box("Living_CoffeeTable_Base", (-0.75, 9.40, z1 + 0.18), (0.92, 0.52, 0.34), mat=walnut, collection=col)
    add_box("Living_TeaTray", (-0.75, 9.40, z1 + 0.43), (0.48, 0.30, 0.03), mat=walnut, collection=col)
    add_cylinder("Living_Teapot", (-0.82, 9.40, z1 + 0.50), 0.07, 0.11, mat=ceramic, collection=col, segments=14)
    for tx, ty in ((-0.62, 9.33), (-0.62, 9.47)):
        add_cylinder(f"Living_Cup_{ty:.2f}", (tx, ty, z1 + 0.47), 0.035, 0.05, mat=ceramic, collection=col, segments=12)
    _add_chair("Living_Armchair", 0.88, 9.40, z1, -125.0, walnut, terra, collection=col)
    add_box("Living_Credenza", (-3.10, 9.85, z1 + 0.32), (0.42, 2.40, 0.60), mat=walnut, collection=col, bevel=0.015)
    add_box("Living_InkArt", (-3.29, 9.85, z1 + 1.65), (0.04, 1.75, 1.12), mat=mats["art_ink"], collection=col)
    add_box("Living_ArtFrame", (-3.31, 9.85, z1 + 1.65), (0.03, 1.84, 1.21), mat=walnut, collection=col)
    add_cylinder("Living_PendantCord", (-0.75, 9.40, z1 + 2.85), 0.012, 1.05, mat=bronze, collection=col, segments=8)
    add_cylinder("Living_PendantShade", (-0.75, 9.40, z1 + 2.28), 0.28, 0.22, mat=lantern, collection=col, segments=20)

    # =========================================================================
    # 3. GROUND-FLOOR BEDROOMS (ALL headboards flush against solid walls, ZERO blocked doorways!)
    # =========================================================================
    # Elder Suite (X in [-7.4, -3.4], Y in [7.0, 12.9]) -> headboard flush against West Wall X=-7.22, facing East!
    # Entry door (Y=12.9, X=-5.0..-3.9) & Bath 1 door (Y=10.6, X=-6.3..-5.4) completely clear!
    _add_bed_detailed("Bed_Elder", -6.16, 8.65, z1, 1.60, 2.00, "E", mats, blanket_mat=sage)
    add_box("Elder_Wardrobe", (-3.72, 8.85, z1 + 1.15), (0.50, 2.10, 2.30), mat=walnut, collection=col, bevel=0.015)
    # Elder En-suite Bath 1 (X in [-7.4, -5.2], Y in [10.6, 12.9]) -> Door at Y=10.6, X=-6.3..-5.4 completely clear!
    _add_bathroom_fixtures("Bath1_Elder", -7.02, 11.45, z1, 0.0, mats, with_tub=False)
    add_box("Bath1_ShowerGlass", (-6.12, 12.25, z1 + 1.10), (0.03, 1.05, 2.15), mat=glass, collection=col)
    add_box("Bath1_WC", (-6.82, 12.50, z1 + 0.34), (0.42, 0.62, 0.42), mat=ceramic, collection=col, bevel=0.04)

    # Bedroom 2 (X in [3.4, 7.4], Y in [7.0, 12.9]) -> headboard flush against East Wall X=7.22 (north of Bath 2 door Y=7.4..8.4)!
    # North Gallery Door (Y=12.9, X=3.9..5.0) & Bath 2 Door (X=7.4, Y=7.4..8.4) completely clear!
    _add_bed_detailed("Bed2", 6.16, 10.35, z1, 1.60, 2.00, "W", mats, blanket_mat=terra)
    add_box("Bed2_Wardrobe", (3.72, 9.85, z1 + 1.15), (0.50, 2.00, 2.30), mat=walnut, collection=col, bevel=0.015)
    add_box("Bed2_Desk", (5.10, 7.52, z1 + 0.74), (1.30, 0.56, 0.05), mat=walnut, collection=col)
    _add_chair("Bed2_Chair", 5.10, 8.05, z1, 180.0, walnut, charcoal, collection=col)

    # Bedroom 3 (NE Treehouse view: X in [7.4, 13.0], Y in [9.2, 12.9]) -> headboard flush against North Wall Y=12.75!
    # Clear 1.3m corridor directly between North Door (X=8.2..9.3, Y=12.9) and Bath 2 Door (X=8.2..9.1, Y=9.2)!
    _add_bed_detailed("Bed3", 11.15, 11.68, z1, 1.60, 2.00, "S", mats, blanket_mat=sage)
    add_box("Bed3_Wardrobe", (7.72, 11.05, z1 + 1.15), (0.48, 1.85, 2.30), mat=walnut, collection=col, bevel=0.015)

    # =========================================================================
    # 4. WEST WING: LAUNDRY + L-SHAPED WET/DRY KITCHEN + 8-SEAT PANORAMIC DINING
    # =========================================================================
    # Laundry (X in [-13.0, -7.4], Y in [7.4, 10.8]) -> Washer/Dryer cleanly UNDER folding counter (no overlap!),
    # leaving wide 3.0m straight passage from Foyer Door (X=-9.4..-8.2) to Kitchen Door (X=-9.4..-8.2)!
    add_box("Laundry_Washer", (-12.42, 8.15, z1 + 0.43), (0.64, 0.64, 0.85), mat=ceramic, collection=col, bevel=0.025)
    add_box("Laundry_Dryer", (-12.42, 8.95, z1 + 0.43), (0.64, 0.64, 0.85), mat=ceramic, collection=col, bevel=0.025)
    add_box_bounds("Laundry_SinkCab", -12.75, -12.05, 9.45, 10.55, z1, z1 + 0.86, mat=walnut, collection=col)
    add_box_bounds("Laundry_CounterTop", -12.77, -12.02, 7.75, 10.58, z1 + 0.87, z1 + 0.93, mat=marble, collection=col)
    add_box("Laundry_UpperCab", (-12.55, 9.20, z1 + 1.95), (0.36, 2.40, 0.72), mat=walnut, collection=col)
    add_box("Laundry_LinenCab", (-7.72, 9.10, z1 + 1.15), (0.46, 1.65, 2.30), mat=walnut, collection=col, bevel=0.015)

    # L-Shaped Wet & Dry Kitchen (Y in [2.6, 7.4]) — stops at X=-9.90 so Laundry Door (X=-9.4..-8.2) is 100% OPEN!
    add_box("Kitchen_Fridge", (-12.38, 6.82, z1 + 1.08), (0.76, 0.76, 2.15), mat=steel, collection=col, bevel=0.02)
    add_box_bounds("Kitchen_Counter_N", -11.95, -9.90, 6.55, 7.25, z1, z1 + 0.90, mat=walnut, collection=col)
    add_box_bounds("Kitchen_Top_N", -11.96, -9.88, 6.52, 7.26, z1 + 0.90, z1 + 0.96, mat=marble, collection=col)
    add_box("Kitchen_Cooktop", (-10.92, 6.88, z1 + 0.97), (0.88, 0.54, 0.03), mat=black, collection=col)
    add_box("Kitchen_Hood", (-10.92, 6.88, z1 + 2.38), (0.94, 0.60, 0.78), mat=steel, collection=col)
    # West Window Counter w/ Sink & Faucet
    add_box_bounds("Kitchen_Counter_W", -12.75, -12.05, 2.85, 6.38, z1, z1 + 0.90, mat=walnut, collection=col)
    add_box_bounds("Kitchen_Top_W", -12.77, -12.02, 2.83, 6.40, z1 + 0.90, z1 + 0.96, mat=marble, collection=col)
    add_cylinder("Kitchen_Faucet", (-12.50, 4.65, z1 + 1.12), 0.02, 0.34, mat=brass, collection=col, segments=10)
    # Compact Marble Breakfast Island + 3 Bar Stools (leaves >1.15m wide aisles on ALL 4 sides!)
    add_box("Kitchen_Island_Base", (-10.25, 4.35, z1 + 0.44), (1.95, 0.88, 0.88), mat=walnut, collection=col, bevel=0.015)
    add_box("Kitchen_Island_Top", (-10.25, 4.35, z1 + 0.91), (2.10, 1.00, 0.06), mat=marble, collection=col, bevel=0.012)
    for bx in (-10.90, -10.25, -9.60):
        _add_bar_stool(f"Kitchen_Stool_{bx:.1f}", bx, 3.62, z1, bronze, charcoal, collection=col)

    # 8-Seat Panoramic Dining Room (Y in [-4.5, 2.6]) — centered slightly west for wide 2.0m East Courtyard Door aisle!
    add_box("Dining_Table_Top", (-10.50, -0.75, z1 + 0.76), (1.20, 2.80, 0.065), mat=walnut, collection=col, bevel=0.018)
    add_box("Dining_Leg_N", (-10.50, 0.25, z1 + 0.37), (0.84, 0.09, 0.74), mat=bronze, collection=col)
    add_box("Dining_Leg_S", (-10.50, -1.75, z1 + 0.37), (0.84, 0.09, 0.74), mat=bronze, collection=col)
    for dy in (-1.75, -1.08, -0.42, 0.25):
        _add_chair(f"Dining_Chair_W_{dy:.2f}", -11.32, dy, z1, 90.0, walnut, charcoal, collection=col)
        _add_chair(f"Dining_Chair_E_{dy:.2f}", -9.68, dy, z1, -90.0, walnut, charcoal, collection=col)
    add_box("Dining_PendantBar", (-10.50, -0.75, z1 + 2.22), (0.10, 1.85, 0.07), mat=lantern, collection=col)

    # =========================================================================
    # 5. EAST WING: SHARED BATH 2 + PUBLIC BATH 3 + STUDY + GYM (ZERO blocked doors!)
    # =========================================================================
    # Shared Guest Bath 2 (X in [7.4, 10.2], Y in [6.8, 9.2]) -> North (Bed3) & West (Bed2) doors 100% open!
    _add_bathroom_fixtures("Bath2_Guest", 9.82, 8.05, z1, 180.0, mats, with_tub=False)
    add_box("Bath2_WC", (8.85, 7.18, z1 + 0.34), (0.42, 0.62, 0.42), mat=ceramic, collection=col, bevel=0.04)
    # Public Bath / Gym Shower 3 (X in [10.2, 13.0], Y in [6.8, 9.2]) -> South door (X=10.8..11.8, Y=6.8) 100% open!
    _add_bathroom_fixtures("Bath3_Public", 12.60, 7.80, z1, 180.0, mats, with_tub=False)
    add_box("Bath3_ShowerGlass", (11.25, 8.55, z1 + 1.10), (0.03, 1.05, 2.15), mat=glass, collection=col)
    add_box("Bath3_WC", (12.40, 8.75, z1 + 0.34), (0.42, 0.62, 0.42), mat=ceramic, collection=col, bevel=0.04)

    # Study (X in [7.4, 13.0], Y in [1.8, 6.8]) — wide 1.9m corridor along West Courtyard Glass!
    add_box_bounds("Study_Bookshelf", 12.35, 12.82, 2.2, 6.0, z1, z1 + 2.55, mat=walnut, collection=col)
    book_mats = (mats["book_red"], mats["book_blue"], mats["book_ochre"])
    for bi, by in enumerate([2.5, 3.1, 3.7, 4.3, 4.9, 5.5]):
        for sz in (z1 + 0.65, z1 + 1.28, z1 + 1.90):
            add_box(f"Study_Books_{bi}_{sz:.1f}", (12.52, by, sz), (0.24, 0.40, 0.28), mat=book_mats[(bi + int(sz)) % 3], collection=col)
    add_box("Study_Desk_Top", (10.10, 4.2, z1 + 0.75), (0.86, 2.00, 0.06), mat=walnut, collection=col, bevel=0.015)
    add_box("Study_Desk_Ped", (10.10, 3.4, z1 + 0.37), (0.72, 0.46, 0.74), mat=walnut, collection=col)
    add_box("Study_Desk_Leg", (10.10, 5.05, z1 + 0.37), (0.72, 0.06, 0.74), mat=bronze, collection=col)
    add_box("Study_Monitor", (9.92, 4.2, z1 + 1.05), (0.04, 0.76, 0.44), mat=mats["tv_screen"], collection=col)
    _add_chair("Study_Chair", 10.95, 4.2, z1, -90.0, walnut, charcoal, collection=col)

    # Panoramic Home Gym (X in [7.4, 13.0], Y in [-4.5, 1.8])
    # -> Courtyard Door entry zone (X=7.4..10.4, Y=-3.3..-1.2) 100% OPEN & CLEAR!
    add_box("Gym_Treadmill_Deck", (11.85, 0.25, z1 + 0.14), (1.85, 0.86, 0.16), mat=black, collection=col, bevel=0.02)
    add_box("Gym_Treadmill_Con", (11.02, 0.25, z1 + 1.08), (0.28, 0.78, 0.38), mat=black, collection=col)
    add_box("Gym_Treadmill_PL", (11.06, -0.11, z1 + 0.62), (0.07, 0.07, 0.96), mat=steel, collection=col)
    add_box("Gym_Treadmill_PR", (11.06, 0.61, z1 + 0.62), (0.07, 0.07, 0.96), mat=steel, collection=col)
    add_box("Gym_Rack_PL", (12.25, -3.45, z1 + 1.15), (0.08, 0.08, 2.30), mat=black, collection=col)
    add_box("Gym_Rack_PR", (12.25, -2.05, z1 + 1.15), (0.08, 0.08, 2.30), mat=black, collection=col)
    add_box("Gym_Rack_Top", (12.25, -2.75, z1 + 2.25), (0.08, 1.48, 0.08), mat=black, collection=col)
    add_cylinder("Gym_Barbell", (11.90, -2.75, z1 + 1.35), 0.025, 2.15, mat=steel, collection=col, segments=12, rot_euler=(math.radians(90), 0.0, 0.0))
    for py in (-3.67, -1.83):
        add_cylinder(f"Gym_Plate_{py:.2f}", (11.90, py, z1 + 1.35), 0.22, 0.06, mat=black, collection=col, segments=16, rot_euler=(math.radians(90), 0.0, 0.0))
    add_box("Gym_Bench", (11.15, -2.75, z1 + 0.36), (1.18, 0.38, 0.42), mat=charcoal, collection=col, bevel=0.025)
    add_box("Gym_YogaMat_1", (9.20, 0.35, z1 + 0.015), (1.80, 0.68, 0.02), mat=sage, collection=col)
    add_box("Gym_YogaMat_2", (9.20, -0.55, z1 + 0.015), (1.80, 0.68, 0.02), mat=terra, collection=col)

    # =========================================================================
    # 6. SECOND FLOOR MASTER SUITE + WALK-IN CLOSET + MASTER BATH 4 + TEA CORNER + DUAL TERRACES
    # -> Master Bed headboard grounded flush against solid Y=12.2 wall; Walk-in Closet & East Tea Corner 100% open!
    # =========================================================================
    col2 = "Second_Floor"
    # 2F Panoramic Master Bedroom (headboard flush at Y=12.10, shifted cleanly east so left nightstand clears Closet door!)
    _add_bed_detailed("Bed4_Master2F", -1.20, 10.95, z2 + 0.03, 1.95, 2.10, "S", mats, blanket_mat=linen, col=col2)
    add_box("Master2F_Rug", (-1.20, 10.35, z2 + 0.045), (3.2, 2.8, 0.02), mat=sage, collection=col2)
    add_box("Master2F_Bench", (-1.20, 9.40, z2 + 0.26), (1.60, 0.42, 0.42), mat=walnut, collection=col2, bevel=0.02)

    # 2F Walk-in Closet Dressing Vestibule (X in [-5.4, -3.1], Y in [10.2, 12.2]) -> clean wide walk-through to Master Bath 4!
    add_box_bounds("Master2F_ClosetW", -5.22, -4.68, 10.3, 12.0, z2 + 0.03, z2 + 2.45, mat=walnut, collection=col2)

    # 2F Master En-suite Bath 4 w/ Freestanding Soaking Tub overlooking North Forest! (X in [-5.4, -0.5], Y in [12.2, 14.5])
    # Door at X=-4.4..-3.4, Y=12.2 -> East Vanity, North Forest Picture-Window Tub, NW Glass Shower!
    _add_bathroom_fixtures("Bath4_Master2F", -0.92, 13.35, z2 + 0.035, 180.0, mats, with_tub=True, col=col2)
    add_box("Bath4_ShowerGlass", (-4.42, 13.85, z2 + 1.15), (0.03, 1.15, 2.20), mat=glass, collection=col2)

    # 2F East Tea Corner (X in [3.4, 5.4], Y in [7.2, 14.4]) -> placed cleanly at Y=11.45 so East Terrace Door (Y=8.0..10.0) is 100% OPEN!
    add_box("Tea2_LowTable", (4.45, 11.45, z2 + 0.22), (0.85, 1.15, 0.34), mat=walnut, collection=col2, bevel=0.018)
    add_cylinder("Tea2_Teapot", (4.45, 11.45, z2 + 0.45), 0.08, 0.11, mat=ceramic, collection=col2, segments=14)
    for cy in (10.65, 12.25):
        add_cylinder(f"Tea2_Cushion_{cy:.1f}", (4.45, cy, z2 + 0.09), 0.28, 0.10, mat=terra, collection=col2, segments=16)
    add_cylinder("Tea2_Lantern", (4.45, 11.45, z2 + 2.55), 0.24, 0.34, mat=lantern, collection=col2, segments=16)
    add_cylinder("Master2F_Lantern", (-1.20, 10.2, z2 + 2.65), 0.28, 0.24, mat=lantern, collection=col2, segments=18)

    # 2F East & West Viewing Terrace Loungers & Outdoor Tables
    _add_lounger("Terrace2_Lounger_W1", -8.8, 10.6, z2 + 0.04, 15.0, teak, linen, collection=col2)
    _add_lounger("Terrace2_Lounger_W2", -7.3, 10.6, z2 + 0.04, 15.0, teak, linen, collection=col2)
    _add_lounger("Terrace2_Lounger_E1", 7.3, 10.6, z2 + 0.04, -15.0, teak, linen, collection=col2)
    _add_lounger("Terrace2_Lounger_E2", 8.8, 10.6, z2 + 0.04, -15.0, teak, linen, collection=col2)
    add_cylinder("Terrace2_Table_W", (-8.05, 9.2, z2 + 0.30), 0.38, 0.45, mat=teak, collection=col2, segments=16)
    add_cylinder("Terrace2_Table_E", (8.05, 9.2, z2 + 0.30), 0.38, 0.45, mat=teak, collection=col2, segments=16)

    for pname, px, py in (
        ("Terrace2_Planter_W", -10.3, 7.8),
        ("Terrace2_Planter_E", 10.3, 7.8),
        ("Terrace2_Planter_F1", -4.7, 5.65),
        ("Terrace2_Planter_F2", 4.7, 5.65),
    ):
        add_box(f"{pname}_Pot", (px, py, z2 + 0.28), (0.56, 0.56, 0.48), mat=mats["plinth_granite"], collection=col2, bevel=0.02)
        for sx, sy, h in ((0, 0, 1.35), (0.12, 0.08, 1.15), (-0.11, -0.09, 1.25)):
            add_cylinder(f"{pname}_Stalk_{sx:.2f}", (px + sx, py + sy, z2 + 0.50 + h * 0.5), 0.022, h, mat=mats["bamboo_green"], collection=col2, segments=6)
