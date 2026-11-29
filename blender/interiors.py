"""
v3 Detailed Grounded Interior Furniture & Architectural Fireplace for Optimal 4-Bed / 4-Bath Plan:
- NW Entry Foyer (coat cabinet, shoe bench, console — Entry->Gallery & Foyer->Hallway 100% open!)
- Side Enclosed Laundry Room (washer/dryer under folding counter + upper cabinetry — zero walk-through!)
- Chef's L-Kitchen + Breakfast Island + 8-Seat Panoramic Dining (100% indoor link to Living Room!)
- Public Guest Bath 1 (off North Gallery — guests never enter bedrooms!)
- Grand 50m² Living Room w/ Architectural Neo-Chinese Stone & Walnut Fireplace (granite hearth, travertine surround,
  recessed firebox, charred oak logs, glowing embers, 3D flame tongues, iron grate, walnut mantel, ink art, L-sofa + tea table)
- Bedroom 1: Ground-Floor Elder En-Suite + Bath 2 (headboard flush on East wall, private en-suite bath)
- Bedroom 2: NE Treehouse-View Bedroom (headboard flush on North wall, overlooking Treehouse Study)
- Shared Full Bath 3 (centrally placed on East Corridor between Bed 2 & Bed 3)
- Bedroom 3: East Garden Guest Room (headboard flush on South wall, facing East forest window)
- Lakeside Study & Home Gym (reached 100% indoors via East Corridor + open to Courtyard!)
- 2F Panoramic Master Suite (Bed 4, walk-in closet, forest-view soaking tub Master Bath 4, tea corner, terraces)
"""
import math
import bpy
import bmesh
from mathutils import Vector

from config import FLOOR1_Z, FLOOR2_Z, SLAB2_Z
from mesh_utils import create_mesh_obj, add_box, add_box_bounds, add_cylinder


def _add_bed_detailed(prefix: str, cx: float, cy: float, z: float, width: float, length: float, facing: str, mats: dict, blanket_mat=None, col: str = "Interior_Furniture"):
    walnut = mats["wood_walnut"]
    linen = mats["fabric_linen"]
    blanket = blanket_mat or mats["fabric_sage"]
    brass = mats["brass_handle"]
    lantern = mats["warm_lantern"]

    is_ns = facing in ("S", "N")
    sx_dim = width if is_ns else length
    sy_dim = length if is_ns else width

    # Slatted walnut frame + corner legs
    add_box(f"{prefix}_Frame", (cx, cy, z + 0.16), (sx_dim + 0.12, sy_dim + 0.12, 0.22), mat=walnut, collection=col, bevel=0.015)
    for lx in (-sx_dim * 0.48, sx_dim * 0.48):
        for ly in (-sy_dim * 0.48, sy_dim * 0.48):
            add_cylinder(f"{prefix}_Leg_{lx:.1f}_{ly:.1f}", (cx + lx, cy + ly, z + 0.06), 0.035, 0.12, mat=walnut, collection=col, segments=10)
    # Plush beveled mattress
    add_box(f"{prefix}_Mattress", (cx, cy, z + 0.36), (sx_dim, sy_dim, 0.22), mat=linen, collection=col, bevel=0.04)

    if is_ns:
        sign = 1.0 if facing == "S" else -1.0  # S -> headboard at +Y; N -> headboard at -Y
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
    else:  # Headboard West (-X) facing East or East (+X) facing West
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
    walnut, marble, ceramic, lantern, steel = (
        mats["wood_walnut"], mats["marble_white"], mats["ceramic_white"],
        mats["warm_lantern"], mats["stainless"],
    )
    add_box(f"{prefix}_Vanity", (vx, vy, z + 0.40), (0.52, 1.35, 0.78), mat=walnut, collection=col, rot_z_deg=rot_z_deg, bevel=0.015)
    add_box(f"{prefix}_VanityTop", (vx, vy, z + 0.82), (0.56, 1.38, 0.06), mat=marble, collection=col, rot_z_deg=rot_z_deg, bevel=0.01)
    add_cylinder(f"{prefix}_Basin", (vx, vy, z + 0.88), 0.21, 0.10, mat=ceramic, collection=col, segments=18)
    add_cylinder(f"{prefix}_Mirror", (vx, vy, z + 1.52), 0.40, 0.04, mat=lantern, collection=col, segments=24, rot_euler=(0.0, math.radians(90), math.radians(rot_z_deg)))
    if with_tub:
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=24, radius1=0.42, radius2=0.48, depth=0.58)
        bmesh.ops.scale(bm, vec=Vector((1.85, 0.95, 1.0)), verts=bm.verts)
        tub = create_mesh_obj(f"{prefix}_SoakingTub", bm, mat=ceramic, collection=col, smooth=True)
        tub.location = Vector((vx - 1.5, vy + 0.25, z + 0.30))
        add_cylinder(f"{prefix}_TubFaucet", (vx - 2.35, vy + 0.25, z + 0.55), 0.025, 0.85, mat=steel, collection=col, segments=10)


def _add_living_fireplace(wx: float, cy: float, z: float, z_ceil: float, mats: dict, col: str = "Interior_Furniture"):
    """
    Build a sculptural Neo-Chinese architectural wood-burning fireplace flush on the Living Room West Wall (wx = -5.33, cy = 10.15):
    - Raised dark granite hearth plinth
    - Travertine stone surround & tall chimney breast rising cleanly to ceiling
    - Recessed matte-black firebox with iron grate, stacked charred logs, glowing ember bed & layered 3D flames
    - Protective bronze-trimmed glass spark screen
    - Thick floating walnut mantel shelf + decorative ceramic vessels + framed ink landscape art above
    """
    granite = mats["plinth_granite"]
    travertine = mats["travertine"]
    walnut = mats["wood_walnut"]
    black = mats["black_matte"]
    bronze = mats["bronze_frame"]
    glass = mats["glass"]
    flame = mats["fireplace_flame"]
    ember = mats["fireplace_ember"]
    ceramic = mats["ceramic_white"]

    # 1. Raised Dark Granite Hearth Plinth (extends 0.78m into living room, 2.20m wide)
    add_box_bounds("Fireplace_HearthPlinth", wx, wx + 0.78, cy - 1.12, cy + 1.12, z, z + 0.24, mat=granite, collection=col)
    # 2. Travertine Surround Piers (flanking recessed firebox opening Y in [cy-0.56, cy+0.56], Z in [z+0.24, z+1.08])
    add_box_bounds("Fireplace_Pier_S", wx, wx + 0.56, cy - 0.96, cy - 0.56, z + 0.24, z + 1.16, mat=travertine, collection=col)
    add_box_bounds("Fireplace_Pier_N", wx, wx + 0.56, cy + 0.56, cy + 0.96, z + 0.24, z + 1.16, mat=travertine, collection=col)
    # Tall Sculpted Travertine Chimney Breast rising smoothly to SLAB2_Z
    add_box_bounds("Fireplace_ChimneyBreast", wx, wx + 0.54, cy - 0.96, cy + 0.96, z + 1.16, z_ceil, mat=travertine, collection=col)
    # Recessed Matte-Black Firebox Back & Interior Liner
    add_box_bounds("Fireplace_FireboxBack", wx, wx + 0.14, cy - 0.58, cy + 0.58, z + 0.24, z + 1.16, mat=black, collection=col)
    add_box_bounds("Fireplace_FireboxFloor", wx + 0.12, wx + 0.54, cy - 0.56, cy + 0.56, z + 0.24, z + 0.29, mat=black, collection=col)
    add_box_bounds("Fireplace_FireboxLintel", wx + 0.12, wx + 0.57, cy - 0.58, cy + 0.58, z + 1.08, z + 1.16, mat=bronze, collection=col)

    # 3. Iron Grate + Glowing Ember Bed + Crossed Charred Firewood Logs + Layered 3D Flame Tongues
    for gy in (cy - 0.34, cy - 0.17, cy, cy + 0.17, cy + 0.34):
        add_box(f"Fireplace_GrateBar_{gy:.2f}", (wx + 0.34, gy, z + 0.34), (0.30, 0.025, 0.025), mat=black, collection=col)
    add_box("Fireplace_EmberBed", (wx + 0.33, cy, z + 0.33), (0.26, 0.72, 0.06), mat=ember, collection=col, bevel=0.02)
    for idx, (ly, lz, rx, rz, rad, ln) in enumerate((
        (cy - 0.10, z + 0.40, 82.0, 12.0, 0.055, 0.62),
        (cy + 0.12, z + 0.41, 96.0, -14.0, 0.052, 0.58),
        (cy - 0.02, z + 0.48, 76.0, 26.0, 0.045, 0.48),
    )):
        add_cylinder(
            f"Fireplace_Log_{idx}",
            (wx + 0.33, ly, lz),
            rad, ln,
            mat=walnut, collection=col, segments=10,
            rot_euler=(math.radians(rx), math.radians(8.0), math.radians(rz)),
        )
    # Sculpted glowing 3D flame cones (bright orange-amber emissive core)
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

    # 4. Sleek Low Bronze Hearth Curb + Inset Firewood Alcove (North) + Ash Cleanout Door + Wrought-Iron Tool Stand (South)!
    add_box_bounds("Fireplace_BronzeTrim", wx + 0.52, wx + 0.57, cy - 0.56, cy + 0.56, z + 0.24, z + 0.30, mat=bronze, collection=col)
    add_box("Fireplace_AshDoor", (wx + 0.79, cy, z + 0.12), (0.03, 0.32, 0.14), mat=black, collection=col)
    add_box("Fireplace_AshHandle", (wx + 0.81, cy + 0.10, z + 0.12), (0.02, 0.04, 0.02), mat=mats["brass_handle"], collection=col)

    # Inset North Firewood Storage Alcove beside chimney breast (Y = cy+0.68..cy+1.10)
    add_box_bounds("Fireplace_WoodAlcoveBack", wx, wx + 0.42, cy + 0.68, cy + 1.12, z + 0.24, z + 0.96, mat=granite, collection=col)
    add_box_bounds("Fireplace_WoodAlcoveTop", wx + 0.02, wx + 0.50, cy + 0.66, cy + 1.14, z + 0.94, z + 1.00, mat=travertine, collection=col)
    add_box_bounds("Fireplace_WoodAlcoveSide", wx + 0.02, wx + 0.48, cy + 1.10, cy + 1.16, z + 0.24, z + 0.96, mat=travertine, collection=col)
    for r_row in range(3):
        for r_col in range(2):
            add_cylinder(
                f"Fireplace_AlcoveLog_{r_row}_{r_col}",
                (wx + 0.28, cy + 0.80 + r_col * 0.16, z + 0.33 + r_row * 0.14),
                0.055, 0.38,
                mat=mats["wood_cedar"], collection=col, segments=8,
                rot_euler=(0.0, math.radians(90.0), 0.0),
            )

    # Wrought-Iron Fireplace Tool Stand + 3 Hanging Tools (Poker/Shovel/Brush) on South Hearth Plinth
    tx_t, ty_t = wx + 0.64, cy - 0.88
    add_cylinder("Fireplace_ToolBase", (tx_t, ty_t, z + 0.26), 0.11, 0.03, mat=black, collection=col, segments=12)
    add_cylinder("Fireplace_ToolStem", (tx_t, ty_t, z + 0.62), 0.014, 0.72, mat=black, collection=col, segments=8)
    add_cylinder("Fireplace_ToolRing", (tx_t, ty_t, z + 0.96), 0.08, 0.02, mat=bronze, collection=col, segments=12)
    for ti, ty_o in enumerate((-0.05, 0.0, 0.05)):
        add_cylinder(f"Fireplace_Tool_{ti}", (tx_t + 0.04, ty_t + ty_o, z + 0.64), 0.009, 0.60, mat=black, collection=col, segments=6)

    # 5. Floating Solid Walnut Mantel Shelf + Ceramic Vessels + Framed Ink Mountain Art
    add_box_bounds("Fireplace_MantelShelf", wx + 0.02, wx + 0.72, cy - 1.06, cy + 1.06, z + 1.18, z + 1.29, mat=walnut, collection=col)
    add_cylinder("Fireplace_MantelVaseL", (wx + 0.62, cy - 0.72, z + 1.44), 0.075, 0.30, mat=ceramic, collection=col, segments=14)
    add_cylinder("Fireplace_MantelVaseR", (wx + 0.62, cy + 0.76, z + 1.39), 0.06, 0.20, mat=mats["brass_handle"], collection=col, segments=14)
    add_box("Fireplace_InkArt", (wx + 0.56, cy, z + 2.08), (0.04, 1.48, 0.98), mat=mats["art_ink"], collection=col)
    add_box("Fireplace_ArtFrame", (wx + 0.55, cy, z + 2.08), (0.03, 1.56, 1.06), mat=walnut, collection=col)


def build_interiors(mats: dict):
    col = "Interior_Furniture"
    z1 = FLOOR1_Z
    z2 = FLOOR2_Z

    walnut = mats["wood_walnut"]
    teak = mats["wood_teak"]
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
    # 1. NW ENTRY FOYER (X in [-13.0, -7.4], Y in [10.4, 14.5])
    # Doors: West Entry (Y=12.0..13.4), East Gallery (Y=13.0..14.3), South Hallway (X=-9.6..-7.6)
    # =========================================================================
    add_box("Foyer_CoatCabinet", (-12.05, 10.75, z1 + 1.25), (1.45, 0.50, 2.50), mat=walnut, collection=col, bevel=0.015)
    add_box("Foyer_ShoeBench", (-10.55, 10.75, z1 + 0.24), (1.35, 0.46, 0.44), mat=walnut, collection=col, bevel=0.015)
    add_box("Foyer_BenchCushion", (-10.55, 10.75, z1 + 0.49), (1.28, 0.42, 0.07), mat=linen, collection=col, bevel=0.02)
    add_box("Foyer_Console", (-7.75, 11.70, z1 + 0.42), (0.38, 1.20, 0.82), mat=walnut, collection=col, bevel=0.01)
    add_cylinder("Foyer_Vase", (-7.75, 11.70, z1 + 0.98), 0.11, 0.30, mat=ceramic, collection=col, segments=16)

    # =========================================================================
    # 2. PUBLIC GUEST BATH 1 (X in [-7.4, -5.4], Y in [9.6, 12.9])
    # Door off North Gallery (X=-6.9..-5.9, Y=12.9) — guests NEVER walk into bedrooms!
    # =========================================================================
    _add_bathroom_fixtures("Bath1_Public", -6.96, 11.45, z1, 0.0, mats, with_tub=False)
    add_box("Bath1_WC", (-6.82, 10.10, z1 + 0.34), (0.42, 0.62, 0.42), mat=ceramic, collection=col, bevel=0.04)
    add_box("Bath1_ShowerGlass", (-6.08, 10.35, z1 + 1.10), (0.03, 1.05, 2.15), mat=glass, collection=col)

    # =========================================================================
    # 3. GRAND 50m² LIVING ROOM W/ ARCHITECTURAL FIREPLACE & FLUSH FLAT LOUNGE (z1 = 0.36m)
    # Fireplace centered on solid West Wall at Y=10.15; flush oak floor throughout!
    # =========================================================================
    _add_living_fireplace(-5.33, 10.15, z1, SLAB2_Z, mats, col=col)

    zp = z1  # Flush flat oak floor height (v9: zero step-down)
    add_box("Living_Rug", (-1.75, 10.30, zp + 0.015), (3.30, 2.90, 0.025), mat=linen, collection=col)
    # Main 3-Seat Sofa along North side of sunken pit (faces South toward 5x Lake & West Fireplace)
    add_box("Living_Sofa_Base", (-1.65, 11.45, zp + 0.20), (2.76, 0.90, 0.34), mat=walnut, collection=col, bevel=0.015)
    for si, sx in enumerate((-2.50, -1.65, -0.80)):
        add_box(f"Living_Sofa_Seat_{si}", (sx, 11.40, zp + 0.44), (0.84, 0.80, 0.16), mat=linen, collection=col, bevel=0.04)
        add_box(f"Living_Sofa_Back_{si}", (sx, 11.80, zp + 0.72), (0.84, 0.18, 0.52), mat=linen, collection=col, bevel=0.04)
    # East Lounge Chaise facing directly WEST at the glowing Fireplace
    add_box("Living_Sofa_EastBase", (-0.62, 10.22, zp + 0.20), (0.90, 1.66, 0.34), mat=walnut, collection=col, bevel=0.015)
    add_box("Living_Sofa_EastSeat", (-0.66, 10.22, zp + 0.44), (0.80, 1.58, 0.16), mat=linen, collection=col, bevel=0.04)
    add_box("Living_Sofa_EastBack", (-0.26, 10.22, zp + 0.72), (0.18, 1.62, 0.52), mat=linen, collection=col, bevel=0.04)
    for cx, cmat in ((-2.50, terra), (-1.65, sage), (-0.80, terra)):
        add_box(f"Living_Cushion_{cx:.2f}", (cx, 11.58, zp + 0.64), (0.40, 0.16, 0.34), mat=cmat, collection=col, rot_z_deg=8.0, bevel=0.04)
    add_box("Living_Cushion_Fire", (-0.44, 10.22, zp + 0.64), (0.16, 0.42, 0.34), mat=sage, collection=col, rot_z_deg=-6.0, bevel=0.04)

    # Travertine Tea Table + Ceramic Tea Service
    add_box("Living_CoffeeTable_Top", (-2.05, 10.12, zp + 0.38), (1.36, 0.86, 0.07), mat=travertine, collection=col, bevel=0.018)
    add_box("Living_CoffeeTable_Base", (-2.05, 10.12, zp + 0.18), (0.88, 0.50, 0.34), mat=walnut, collection=col)
    add_box("Living_TeaTray", (-2.05, 10.12, zp + 0.43), (0.46, 0.28, 0.03), mat=walnut, collection=col)
    add_cylinder("Living_Teapot", (-2.12, 10.12, zp + 0.50), 0.07, 0.11, mat=ceramic, collection=col, segments=14)
    for ty in (10.05, 10.19):
        add_cylinder(f"Living_Cup_{ty:.2f}", (-1.92, ty, zp + 0.47), 0.035, 0.05, mat=ceramic, collection=col, segments=12)

    # Fireside Reading Armchair + Sleeping Ginger Hearth Cat on Warm Rug + Sunbathing Veranda Shiba!
    _add_chair("Living_FiresideChair", -2.95, 9.48, zp, 35.0, walnut, terra, collection=col)

    # Sleeping Ginger Hearth Cat curled visibly on warm sunken pit rug facing the glowing fire (-3.15, 10.45)
    cat_m = mats["pet_cat"]
    add_cylinder("Pet_HearthCat_Body", (-3.15, 10.45, zp + 0.11), 0.20, 0.14, mat=cat_m, collection=col, segments=14)
    add_cylinder("Pet_HearthCat_Head", (-3.00, 10.36, zp + 0.17), 0.105, 0.11, mat=cat_m, collection=col, segments=12)
    for cex, cey in ((-2.97, 10.30), (-2.97, 10.42)):
        bm_ce = bmesh.new()
        bmesh.ops.create_cone(bm_ce, cap_ends=True, cap_tris=False, segments=4, radius1=0.030, radius2=0.005, depth=0.06)
        ce = create_mesh_obj(f"Pet_HearthCat_Ear_{cey:.2f}", bm_ce, mat=cat_m, collection=col)
        ce.location = Vector((cex, cey, zp + 0.25))
    add_box("Pet_HearthCat_Tail", (-3.33, 10.52, zp + 0.07), (0.22, 0.05, 0.05), mat=cat_m, collection=col, rot_z_deg=-28.0, bevel=0.015)

    # Sunbathing Shiba Dog on South Veranda beside West Beauty Bench (-3.45, 5.65, z1)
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

    # Warm Central Pendant Lamp
    add_cylinder("Living_PendantCord", (-2.05, 10.12, z1 + 2.85), 0.012, 1.05, mat=bronze, collection=col, segments=8)
    add_cylinder("Living_PendantShade", (-2.05, 10.12, z1 + 2.28), 0.28, 0.22, mat=lantern, collection=col, segments=20)

    # =========================================================================
    # 4. GROUND-FLOOR BEDROOMS (BED 1 ELDER EN-SUITE, BED 2 NE TREEHOUSE, BED 3 EAST GARDEN)
    # ALL headboards grounded flush against solid walls, ZERO blocked doorways!
    # =========================================================================
    # Bedroom 1: Ground-Floor Elder En-Suite (X in [3.2, 7.4], Y in [7.0, 12.9])
    # North Gallery Door (X=5.7..6.8, Y=12.9) & Bath 2 Door (X=4.1..5.0, Y=10.6) completely clear!
    _add_bed_detailed("Bed1_Elder", 6.16, 8.85, z1, 1.60, 2.00, "W", mats, blanket_mat=sage)
    add_box("Elder_Wardrobe", (3.55, 8.75, z1 + 1.15), (0.48, 2.10, 2.30), mat=walnut, collection=col, bevel=0.015)
    # Elder En-Suite Bath 2 (X in [3.2, 5.3], Y in [10.6, 12.9])
    _add_bathroom_fixtures("Bath2_Elder", 3.60, 11.45, z1, 0.0, mats, with_tub=False)
    add_box("Bath2_ShowerGlass", (4.55, 12.25, z1 + 1.10), (0.03, 1.05, 2.15), mat=glass, collection=col)
    add_box("Bath2_WC", (3.78, 12.50, z1 + 0.34), (0.42, 0.62, 0.42), mat=ceramic, collection=col, bevel=0.04)

    # Bedroom 2: NE Treehouse-View Bedroom (X in [9.0, 13.0], Y in [9.0, 12.9])
    # Door from East Corridor (X=9.0, Y=9.4..10.4) completely clear! Headboard flush on solid North Wall Y=12.75!
    _add_bed_detailed("Bed2_Treehouse", 11.45, 11.68, z1, 1.50, 2.00, "S", mats, blanket_mat=terra)
    add_box("Bed2_Wardrobe", (9.35, 11.75, z1 + 1.15), (0.46, 1.75, 2.30), mat=walnut, collection=col, bevel=0.015)

    # Shared Full Bath 3 (X in [9.0, 13.0], Y in [7.0, 9.0]) — centrally between Bed 2 & Bed 3!
    # Door from East Corridor (X=9.0, Y=7.5..8.5) 100% open!
    _add_bathroom_fixtures("Bath3_Shared", 10.65, 8.62, z1, 90.0, mats, with_tub=False)
    add_box("Bath3_WC", (11.55, 7.38, z1 + 0.34), (0.42, 0.62, 0.42), mat=ceramic, collection=col, bevel=0.04)
    add_box("Bath3_ShowerGlass", (11.98, 8.15, z1 + 1.10), (0.03, 1.25, 2.15), mat=glass, collection=col)

    # Bedroom 3: East Garden Guest Room (X in [9.0, 13.0], Y in [3.6, 7.0])
    # Door from East Corridor (X=9.0, Y=5.6..6.6) 100% open! Headboard flush on solid South Wall Y=3.75, facing North + East Window!
    _add_bed_detailed("Bed3_Garden", 11.35, 4.82, z1, 1.50, 2.00, "N", mats, blanket_mat=sage)
    add_box("Bed3_Wardrobe", (9.35, 4.55, z1 + 1.15), (0.46, 1.45, 2.30), mat=walnut, collection=col, bevel=0.015)

    # =========================================================================
    # 5. WEST WING: SIDE ENCLOSED LAUNDRY + CHEF'S L-KITCHEN + 8-SEAT DINING
    # =========================================================================
    # Enclosed Laundry Room (X in [-13.0, -9.8], Y in [7.4, 10.4]) — Door on East Wall (X=-9.8, Y=8.4..9.4)!
    add_box("Laundry_Washer", (-12.42, 8.10, z1 + 0.43), (0.64, 0.64, 0.85), mat=ceramic, collection=col, bevel=0.025)
    add_box("Laundry_Dryer", (-12.42, 8.90, z1 + 0.43), (0.64, 0.64, 0.85), mat=ceramic, collection=col, bevel=0.025)
    add_box_bounds("Laundry_SinkCab", -12.75, -12.05, 9.35, 10.20, z1, z1 + 0.86, mat=walnut, collection=col)
    add_box_bounds("Laundry_CounterTop", -12.77, -12.02, 7.70, 10.22, z1 + 0.87, z1 + 0.93, mat=marble, collection=col)
    add_box("Laundry_UpperCab", (-12.55, 8.95, z1 + 1.95), (0.36, 2.25, 0.72), mat=walnut, collection=col)

    # Chef's L-Kitchen (X in [-13.0, -7.4], Y in [2.2, 7.4])
    # North counter stops cleanly at X=-9.95 so 2.4m Hallway (X=-9.8..-7.4) flows straight in!
    add_box("Kitchen_Fridge", (-12.38, 6.82, z1 + 1.08), (0.76, 0.76, 2.15), mat=steel, collection=col, bevel=0.02)
    add_box_bounds("Kitchen_Counter_N", -11.95, -9.95, 6.55, 7.25, z1, z1 + 0.90, mat=walnut, collection=col)
    add_box_bounds("Kitchen_Top_N", -11.96, -9.93, 6.52, 7.26, z1 + 0.90, z1 + 0.96, mat=marble, collection=col)
    add_box("Kitchen_Cooktop", (-10.95, 6.88, z1 + 0.97), (0.88, 0.54, 0.03), mat=black, collection=col)
    add_box("Kitchen_Hood", (-10.95, 6.88, z1 + 2.38), (0.94, 0.60, 0.78), mat=steel, collection=col)
    add_box_bounds("Kitchen_Counter_W", -12.75, -12.05, 2.60, 6.38, z1, z1 + 0.90, mat=walnut, collection=col)
    add_box_bounds("Kitchen_Top_W", -12.77, -12.02, 2.58, 6.40, z1 + 0.90, z1 + 0.96, mat=marble, collection=col)
    add_cylinder("Kitchen_Faucet", (-12.50, 4.55, z1 + 1.12), 0.02, 0.34, mat=brass, collection=col, segments=10)
    # Marble Breakfast Island + 3 Bar Stools (>1.15m wide aisles on all 4 sides)
    add_box("Kitchen_Island_Base", (-10.25, 4.35, z1 + 0.44), (1.95, 0.88, 0.88), mat=walnut, collection=col, bevel=0.015)
    add_box("Kitchen_Island_Top", (-10.25, 4.35, z1 + 0.91), (2.10, 1.00, 0.06), mat=marble, collection=col, bevel=0.012)
    for bx in (-10.90, -10.25, -9.60):
        _add_bar_stool(f"Kitchen_Stool_{bx:.1f}", bx, 3.62, z1, bronze, charcoal, collection=col)

    # 8-Seat Panoramic Dining Room (Y in [-4.5, 2.2])
    add_box("Dining_Table_Top", (-10.50, -0.85, z1 + 0.76), (1.20, 2.80, 0.065), mat=walnut, collection=col, bevel=0.018)
    add_box("Dining_Leg_N", (-10.50, 0.15, z1 + 0.37), (0.84, 0.09, 0.74), mat=bronze, collection=col)
    add_box("Dining_Leg_S", (-10.50, -1.85, z1 + 0.37), (0.84, 0.09, 0.74), mat=bronze, collection=col)
    for dy in (-1.85, -1.18, -0.52, 0.15):
        _add_chair(f"Dining_Chair_W_{dy:.2f}", -11.32, dy, z1, 90.0, walnut, charcoal, collection=col)
        _add_chair(f"Dining_Chair_E_{dy:.2f}", -9.68, dy, z1, -90.0, walnut, charcoal, collection=col)
    add_box("Dining_PendantBar", (-10.50, -0.85, z1 + 2.22), (0.10, 1.85, 0.07), mat=lantern, collection=col)

    # =========================================================================
    # 6. EAST WING SOUTH: LAKESIDE STUDY & PANORAMIC HOME GYM (X in [7.4, 13.0], Y in [-4.5, 3.6])
    # Realigned v9: North-wall bookshelf frees East Bamboo-Fountain window (Y=0.8..3.0); Gym gear clear of windows!
    # =========================================================================
    # Quiet Courtyard & Bamboo-Fountain Study (Y in [0.2, 3.6])
    add_box_bounds("Study_Bookshelf", 9.35, 12.35, 3.05, 3.50, z1, z1 + 2.55, mat=walnut, collection=col)
    book_mats = (mats["book_red"], mats["book_blue"], mats["book_ochre"])
    for bi, bx_bk in enumerate([9.65, 10.25, 10.85, 11.45, 12.02]):
        for sz in (z1 + 0.65, z1 + 1.28, z1 + 1.90):
            add_box(f"Study_Books_{bi}_{sz:.1f}", (bx_bk, 3.22, sz), (0.38, 0.24, 0.28), mat=book_mats[(bi + int(sz)) % 3], collection=col)
    add_box("Study_Desk_Top", (10.75, 1.70, z1 + 0.75), (0.86, 1.75, 0.06), mat=walnut, collection=col, bevel=0.015)
    add_box("Study_Desk_Ped", (10.75, 1.02, z1 + 0.37), (0.72, 0.44, 0.74), mat=walnut, collection=col)
    add_box("Study_Desk_Leg", (10.75, 2.45, z1 + 0.37), (0.72, 0.06, 0.74), mat=bronze, collection=col)
    add_box("Study_Monitor", (10.95, 1.70, z1 + 1.05), (0.04, 0.76, 0.44), mat=mats["tv_screen"], collection=col)
    _add_chair("Study_Chair", 9.85, 1.70, z1, 90.0, walnut, charcoal, collection=col)

    # Panoramic Lakeside Home Gym (Y in [-4.5, 0.2]) — Equipment clear of South & East windows and Courtyard Slider (Y=-3.3..-1.7)!
    add_box("Gym_Rack_PL", (11.55, -0.05, z1 + 1.15), (0.08, 0.08, 2.30), mat=black, collection=col)
    add_box("Gym_Rack_PR", (12.65, -0.05, z1 + 1.15), (0.08, 0.08, 2.30), mat=black, collection=col)
    add_box("Gym_Rack_Top", (12.10, -0.05, z1 + 2.25), (1.18, 0.08, 0.08), mat=black, collection=col)
    add_cylinder("Gym_Barbell", (12.10, -0.25, z1 + 1.35), 0.025, 1.85, mat=steel, collection=col, segments=12, rot_euler=(0.0, math.radians(90), 0.0))
    for px_p in (11.28, 12.92):
        add_cylinder(f"Gym_Plate_{px_p:.2f}", (px_p, -0.25, z1 + 1.35), 0.22, 0.06, mat=black, collection=col, segments=16, rot_euler=(0.0, math.radians(90), 0.0))
    add_box("Gym_Bench", (12.10, -0.95, z1 + 0.36), (0.38, 1.18, 0.42), mat=charcoal, collection=col, bevel=0.025)
    add_box("Gym_Treadmill_Deck", (11.45, -2.55, z1 + 0.14), (1.80, 0.86, 0.16), mat=black, collection=col, bevel=0.02)
    add_box("Gym_Treadmill_Con", (12.22, -2.55, z1 + 1.08), (0.28, 0.78, 0.38), mat=black, collection=col)
    add_box("Gym_Treadmill_PL", (12.18, -2.91, z1 + 0.62), (0.07, 0.07, 0.96), mat=steel, collection=col)
    add_box("Gym_Treadmill_PR", (12.18, -2.19, z1 + 0.62), (0.07, 0.07, 0.96), mat=steel, collection=col)
    add_box("Gym_YogaMat_1", (8.95, -1.35, z1 + 0.015), (1.75, 0.66, 0.02), mat=sage, collection=col)
    add_box("Gym_YogaMat_2", (8.95, -2.25, z1 + 0.015), (1.75, 0.66, 0.02), mat=terra, collection=col)

    # =========================================================================
    # 7. SECOND FLOOR MASTER SUITE (BEDROOM 4) + CLOSET + MASTER BATH 4 + TEA CORNER + TERRACES
    # =========================================================================
    col2 = "Second_Floor"
    _add_bed_detailed("Bed4_Master2F", -1.25, 10.95, z2 + 0.03, 1.95, 2.10, "S", mats, blanket_mat=linen, col=col2)
    add_box("Master2F_Rug", (-1.25, 10.35, z2 + 0.045), (3.2, 2.8, 0.02), mat=sage, collection=col2)
    add_box("Master2F_Bench", (-1.25, 9.40, z2 + 0.26), (1.60, 0.42, 0.42), mat=walnut, collection=col2, bevel=0.02)

    # 2F Walk-in Closet Dressing Vestibule (X in [-5.4, -3.1], Y in [10.75, 12.05], cleanly north of 2F chimney breast!)
    add_box_bounds("Master2F_ClosetW", -5.22, -4.68, 10.75, 12.05, z2 + 0.03, z2 + 2.45, mat=walnut, collection=col2)

    # 2F Master En-suite Bath 4 w/ Forest-View Freestanding Soaking Tub (X in [-5.4, -0.5], Y in [12.2, 14.5])
    _add_bathroom_fixtures("Bath4_Master2F", -0.92, 13.35, z2 + 0.035, 180.0, mats, with_tub=True, col=col2)
    add_box("Bath4_ShowerGlass", (-4.42, 13.85, z2 + 1.15), (0.03, 1.15, 2.20), mat=glass, collection=col2)

    # 2F East Tea Lounge (X in [3.2, 5.4], Y in [7.2, 14.4]) — East Terrace Door (Y=8.0..10.0) 100% OPEN!
    add_box("Tea2_LowTable", (4.35, 11.45, z2 + 0.22), (0.85, 1.15, 0.34), mat=walnut, collection=col2, bevel=0.018)
    add_cylinder("Tea2_Teapot", (4.35, 11.45, z2 + 0.45), 0.08, 0.11, mat=ceramic, collection=col2, segments=14)
    for cy in (10.65, 12.25):
        add_cylinder(f"Tea2_Cushion_{cy:.1f}", (4.35, cy, z2 + 0.09), 0.28, 0.10, mat=terra, collection=col2, segments=16)
    add_cylinder("Tea2_Lantern", (4.35, 11.45, z2 + 2.55), 0.24, 0.34, mat=lantern, collection=col2, segments=16)
    add_cylinder("Master2F_Lantern", (-1.25, 10.2, z2 + 2.65), 0.28, 0.24, mat=lantern, collection=col2, segments=18)

    # 2F U-Shaped ~255m2 Sky Deck Loungers, Wing Roof Sunset/Zen Decks & Corner Planters
    _add_lounger("Terrace2_Lounger_W1", -8.05, 8.75, z2 + 0.04, 15.0, teak, linen, collection=col2)
    _add_lounger("Terrace2_Lounger_W2", -6.55, 8.75, z2 + 0.04, 15.0, teak, linen, collection=col2)
    _add_lounger("Terrace2_Lounger_E1", 8.0, 10.6, z2 + 0.04, -15.0, teak, linen, collection=col2)
    _add_lounger("Terrace2_Lounger_E2", 9.6, 10.6, z2 + 0.04, -15.0, teak, linen, collection=col2)
    add_cylinder("Terrace2_Table_W", (-7.30, 7.55, z2 + 0.30), 0.38, 0.45, mat=teak, collection=col2, segments=16)
    add_cylinder("Terrace2_Table_E", (8.8, 9.15, z2 + 0.30), 0.38, 0.45, mat=teak, collection=col2, segments=16)

    # West Wing Flat-Roof Sunset & Pavilion View Lounge (X in [-12.5, -7.9], Y in [-4.2, 3.6])
    add_box_bounds("WingDeckW_PlanterS", -12.55, -7.85, -4.28, -3.72, z2 + 0.04, z2 + 0.52, mat=mats["plinth_granite"], collection=col2)
    for bi in range(5):
        bx_p = -12.05 + bi * 0.95
        for sx, sy, h in ((0.0, 0.0, 1.05), (0.14, 0.09, 0.88), (-0.12, -0.08, 0.96)):
            add_cylinder(f"WingDeckW_Bamboo_{bi}_{sx:.2f}", (bx_p + sx, -4.00 + sy, z2 + 0.50 + h * 0.5), 0.022, h, mat=mats["bamboo_green"], collection=col2, segments=6)
    add_box("WingDeckW_SofaBase", (-9.15, 0.25, z2 + 0.20), (0.88, 2.25, 0.32), mat=teak, collection=col2, bevel=0.015)
    add_box("WingDeckW_SofaSeat", (-9.20, 0.25, z2 + 0.42), (0.78, 2.14, 0.14), mat=linen, collection=col2, bevel=0.03)
    add_box("WingDeckW_SofaBack", (-8.80, 0.25, z2 + 0.68), (0.16, 2.18, 0.46), mat=linen, collection=col2, bevel=0.03)
    add_box("WingDeckW_CoffeeTable", (-10.45, 0.25, z2 + 0.24), (0.75, 1.35, 0.38), mat=teak, collection=col2, bevel=0.015)
    _add_chair("WingDeckW_ChairS", -10.35, -1.10, z2 + 0.04, 15.0, teak, terra, collection=col2)
    _add_chair("WingDeckW_ChairN", -10.35, 1.60, z2 + 0.04, 165.0, teak, sage, collection=col2)

    # East Wing Flat-Roof Starlight Zen & Yoga Deck (X in [7.9, 12.5], Y in [-4.2, 3.6])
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
        ("Terrace2_Planter_SW", -7.95, 4.65),
        ("Terrace2_Planter_SE", 7.95, 4.65),
        ("Terrace2_Planter_NW", -12.35, 13.35),
        ("Terrace2_Planter_NE", 12.35, 13.35),
    ):
        add_box(f"{pname}_Pot", (px, py, z2 + 0.28), (0.56, 0.56, 0.48), mat=mats["plinth_granite"], collection=col2, bevel=0.02)
        for sx, sy, h in ((0, 0, 1.35), (0.12, 0.08, 1.15), (-0.11, -0.09, 1.25)):
            add_cylinder(f"{pname}_Stalk_{sx:.2f}", (px + sx, py + sy, z2 + 0.50 + h * 0.5), 0.022, h, mat=mats["bamboo_green"], collection=col2, segments=6)
