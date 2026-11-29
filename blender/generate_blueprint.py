"""
Architectural CAD Construction Blueprint Generator (`施工图总图`).
Produces crisp multi-panel technical vector drawings directly from `scene_spec` SSOT:
  - Panel A: 一层建筑施工平面图 (1F Floor Plan, 1:100) w/ axes, mm dimensions, doors, stairs & rooms
  - Panel B: 二层及树屋施工平面图 (2F & Treehouse Plan, 1:100) w/ 254.6m² terrace, onsen, skybridge & security gate
  - Panel C: 总平面及安全景观布置图 (Site & Landscape Master Plan, 1:350)
  - Panel D: 南向立面及安缦立边屋顶剖面标高图 (South Elevation & Roof Section)
  - Panel E: 面积汇总表、防坠安全及施工技术说明、标准图签 (Area Schedule & Title Block)
Exports SVG (`renders/construction_blueprint.svg` & `web/public/blueprint.svg`) and converts PNG (`renders/construction_blueprint.png`).
"""
import math
import os
import shutil
import subprocess

from scene_spec import (
    BAMBOO_FOUNTAIN_POS,
    BLUEPRINT_PNG,
    BLUEPRINT_SVG,
    CHIMNEY_TOP_Z,
    FLOOR1_Z,
    FLOOR2_Z,
    MAIN_RIDGE_Z,
    NAT_LAKE_Z,
    PAVILION_POS,
    PROJECT_META,
    SE_FIREPIT_POS,
    SWING_POS,
    TOP2_Z,
    TREEHOUSE_DECK_Z,
    TREEHOUSE_POS,
    WEB_BLUEPRINT_SVG,
    WINDOW_HEAD_1F_Z,
    art_lake_point,
    ensure_script_dir,
)

ensure_script_dir()
OUT_SVG = BLUEPRINT_SVG
OUT_PNG = BLUEPRINT_PNG
WEB_SVG = WEB_BLUEPRINT_SVG

FONT_SANS = "'PingFang SC', 'Hiragino Sans GB', 'STHeiti', 'Microsoft YaHei', sans-serif"
FONT_MONO = "'Menlo', 'SF Mono', 'Monaco', monospace"


def _esc(s: str) -> str:
    return (
        str(s)
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
    )


class BlueprintBuilder:
    def __init__(self, w=3200, h=2200):
        self.w = w
        self.h = h
        self.els = []

    def add(self, raw: str):
        self.els.append(raw)

    def rect(self, x, y, w, h, fill="none", stroke="#d8e6f5", sw=2, rx=0, dash=None, opacity=1.0):
        d = f' stroke-dasharray="{dash}"' if dash else ""
        op = f' opacity="{opacity}"' if opacity < 1.0 else ""
        rx_s = f' rx="{rx}"' if rx else ""
        self.add(f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"{rx_s}{d}{op}/>')

    def line(self, x1, y1, x2, y2, stroke="#d8e6f5", sw=2, dash=None, opacity=1.0):
        d = f' stroke-dasharray="{dash}"' if dash else ""
        op = f' opacity="{opacity}"' if opacity < 1.0 else ""
        self.add(f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}" stroke="{stroke}" stroke-width="{sw}"{d}{op}/>')

    def circle(self, cx, cy, r, fill="none", stroke="#d8e6f5", sw=2, dash=None):
        d = f' stroke-dasharray="{dash}"' if dash else ""
        self.add(f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r:.1f}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"{d}/>')

    def polygon(self, pts, fill="none", stroke="#d8e6f5", sw=2, dash=None, opacity=1.0):
        pstr = " ".join(f"{px:.1f},{py:.1f}" for px, py in pts)
        d = f' stroke-dasharray="{dash}"' if dash else ""
        op = f' opacity="{opacity}"' if opacity < 1.0 else ""
        self.add(f'<polygon points="{pstr}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"{d}{op}/>')

    def path(self, d_str, fill="none", stroke="#d8e6f5", sw=2, dash=None, opacity=1.0):
        d = f' stroke-dasharray="{dash}"' if dash else ""
        op = f' opacity="{opacity}"' if opacity < 1.0 else ""
        self.add(f'<path d="{d_str}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"{d}{op}/>')

    def text(self, x, y, txt, size=20, fill="#eef6ff", anchor="middle", weight="normal", mono=False, rot=None):
        ff = FONT_MONO if mono else FONT_SANS
        svg_anchor = {"west": "start", "east": "end"}.get(anchor, anchor)
        tf = f' transform="rotate({rot} {x:.1f} {y:.1f})"' if rot is not None else ""
        self.add(
            f'<text x="{x:.1f}" y="{y:.1f}" font-family="{ff}" font-size="{size}" '
            f'font-weight="{weight}" fill="{fill}" text-anchor="{svg_anchor}" dominant-baseline="central"{tf}>{_esc(txt)}</text>'
        )

    def dim_h(self, x0, x1, y, label, ext_y=None, color="#7dc8ff"):
        if x1 < x0:
            x0, x1 = x1, x0
        if ext_y is not None:
            self.line(x0, ext_y, x0, y - 6 if y > ext_y else y + 6, stroke=color, sw=1.1, opacity=0.65)
            self.line(x1, ext_y, x1, y - 6 if y > ext_y else y + 6, stroke=color, sw=1.1, opacity=0.65)
        self.line(x0, y, x1, y, stroke=color, sw=1.6)
        for tx in (x0, x1):
            self.line(tx - 6, y + 6, tx + 6, y - 6, stroke=color, sw=2.2)
            self.line(tx, y - 8, tx, y + 8, stroke=color, sw=1.3)
        self.rect(0.5 * (x0 + x1) - len(label) * 5.2 - 6, y - 11, len(label) * 10.4 + 12, 22, fill="#0c1b2e", stroke="none")
        self.text(0.5 * (x0 + x1), y, label, size=15, fill=color, mono=True, weight="bold")

    def dim_v(self, x, y0, y1, label, ext_x=None, color="#7dc8ff"):
        if y1 < y0:
            y0, y1 = y1, y0
        if ext_x is not None:
            self.line(ext_x, y0, x - 6 if x > ext_x else x + 6, y0, stroke=color, sw=1.1, opacity=0.65)
            self.line(ext_x, y1, x - 6 if x > ext_x else x + 6, y1, stroke=color, sw=1.1, opacity=0.65)
        self.line(x, y0, x, y1, stroke=color, sw=1.6)
        for ty in (y0, y1):
            self.line(x - 6, ty + 6, x + 6, ty - 6, stroke=color, sw=2.2)
            self.line(x - 8, ty, x + 8, ty, stroke=color, sw=1.3)
        self.rect(x - 11, 0.5 * (y0 + y1) - len(label) * 5.2 - 4, 22, len(label) * 10.4 + 8, fill="#0c1b2e", stroke="none")
        self.text(x, 0.5 * (y0 + y1), label, size=15, fill=color, mono=True, weight="bold", rot=-90)

    def door_arc(self, hx, hy, r, a_start_deg, a_end_deg, sweep=1):
        # Standard architectural 90° leaf line + dashed arc
        a0, a1 = math.radians(a_start_deg), math.radians(a_end_deg)
        lx, ly = hx + r * math.cos(a1), hy + r * math.sin(a1)
        sx, sy = hx + r * math.cos(a0), hy + r * math.sin(a0)
        self.line(hx, hy, lx, ly, stroke="#ffd27d", sw=2.2)
        self.path(f"M {sx:.1f} {sy:.1f} A {r:.1f} {r:.1f} 0 0 {sweep} {lx:.1f} {ly:.1f}", stroke="#ffd27d", sw=1.4, dash="5,4")

    def to_svg(self) -> str:
        header = (
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {self.w} {self.h}" '
            f'width="{self.w}" height="{self.h}" style="background:#0c1b2e">\n'
            '<defs>\n'
            '  <pattern id="grid50" width="50" height="50" patternUnits="userSpaceOnUse">\n'
            '    <path d="M 50 0 L 0 0 0 50" fill="none" stroke="#162d49" stroke-width="1"/>\n'
            '  </pattern>\n'
            '  <pattern id="hatch" width="12" height="12" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">\n'
            '    <line x1="0" y1="0" x2="0" y2="12" stroke="#537fa8" stroke-width="1.4"/>\n'
            '  </pattern>\n'
            '</defs>\n'
            f'<rect width="{self.w}" height="{self.h}" fill="#0c1b2e"/>\n'
            f'<rect width="{self.w}" height="{self.h}" fill="url(#grid50)" opacity="0.65"/>\n'
        )
        return header + "\n".join(self.els) + "\n</svg>\n"


def build_blueprint_svg() -> str:
    """Build the complete CAD construction blueprint SVG string from `scene_spec` SSOT."""
    b = BlueprintBuilder(3200, 2200)
    proj_name = PROJECT_META["name"]
    proj_sub = PROJECT_META["subtitle"]
    proj_ver = PROJECT_META["version"]
    proj_scheme = PROJECT_META["scheme"]

    # Outer architectural drawing border & header banner
    b.rect(24, 24, 3152, 2152, stroke="#6eb3e8", sw=3)
    b.rect(34, 34, 3132, 2132, stroke="#3c6b96", sw=1.5)
    b.rect(34, 34, 3132, 74, fill="#10253f", stroke="#4d82b0", sw=1.5)
    b.text(72, 71, f"{proj_name} {proj_ver} · 4室4卫现代东方山居合院 建筑与园林全套施工总图（{proj_scheme}）", size=28, fill="#ffffff", anchor="west", weight="bold")
    b.text(3120, 71, f"比例 SCALE: 1:100 / 1:350 | 单位 UNIT: mm / m | 阶段: {proj_ver} 施工详图", size=18, fill="#9bd0ff", anchor="east", mono=True)

    # Panel dividers
    b.rect(52, 128, 1730, 1180, fill="#0d2038", stroke="#38648c", sw=1.6)   # Panel A: 1F Floor Plan
    b.rect(1802, 128, 1346, 1180, fill="#0d2038", stroke="#38648c", sw=1.6) # Panel B: 2F & Treehouse Plan
    b.rect(52, 1328, 1140, 818, fill="#0d2038", stroke="#38648c", sw=1.6)   # Panel C: Site Master Plan
    b.rect(1212, 1328, 990, 818, fill="#0d2038", stroke="#38648c", sw=1.6)  # Panel D: South Elevation
    b.rect(2222, 1328, 926, 818, fill="#0d2038", stroke="#38648c", sw=1.6)  # Panel E: Notes & Title Block

    # =========================================================================
    # PANEL A: 1F FLOOR PLAN (World X in [-13.0, 13.0], Y in [-4.5, 14.5] -> Scale 48 px/m)
    # SVG Screen: North (+Y) UP -> sy = oy - y * s
    # =========================================================================
    s1 = 48.0
    ox1, oy1 = 910.0, 920.0  # (0,0) -> (910, 920); X=-13->286, X=+13->1534; Y=+14.5->224, Y=-4.5->1136

    def p1(x, y):
        return (ox1 + x * s1, oy1 - y * s1)

    b.text(80, 162, "A · 一层建筑施工平面图  1F CONSTRUCTION FLOOR PLAN  (1:100)", size=21, fill="#8ad4ff", anchor="west", weight="bold")
    b.text(1748, 162, f"室内地坪 ±0.000 = +{FLOOR1_Z:.3f}m", size=15, fill="#a3c3e0", anchor="east", mono=True)

    # Structural Axis Grid Bubbles
    x_axes = [("1", -13.0), ("2", -9.8), ("3", -7.4), ("4", -5.4), ("5", 3.2), ("6", 7.4), ("7", 9.0), ("8", 13.0)]
    y_axes = [("A", -4.5), ("B", 2.2), ("C", 5.0), ("D", 7.0), ("E", 10.4), ("F", 12.9), ("G", 14.5)]
    for lbl, ax in x_axes:
        sx, _ = p1(ax, 0)
        b.line(sx, 200, sx, 1175, stroke="#254c73", sw=1.0, dash="10,6")
        b.circle(sx, 1196, 16, fill="#112945", stroke="#7dc8ff", sw=1.5)
        b.text(sx, 1196, lbl, size=14, fill="#7dc8ff", mono=True, weight="bold")
    for lbl, ay in y_axes:
        _, sy = p1(0, ay)
        b.line(235, sy, 1595, sy, stroke="#254c73", sw=1.0, dash="10,6")
        b.circle(215, sy, 16, fill="#112945", stroke="#7dc8ff", sw=1.5)
        b.text(215, sy, lbl, size=14, fill="#7dc8ff", mono=True, weight="bold")

    # Dimension Strings (mm)
    b.dim_h(p1(-13.0, 0)[0], p1(-7.4, 0)[0], 1242, "5600", ext_y=1140)
    b.dim_h(p1(-7.4, 0)[0], p1(7.4, 0)[0], 1242, "14800", ext_y=1140)
    b.dim_h(p1(7.4, 0)[0], p1(13.0, 0)[0], 1242, "5600", ext_y=1140)
    b.dim_h(p1(-13.0, 0)[0], p1(13.0, 0)[0], 1280, "总宽 26000 mm (8间轴线)", ext_y=1242)

    b.dim_v(1635, p1(0, 14.5)[1], p1(0, 7.0)[1], "7500", ext_x=1538)
    b.dim_v(1635, p1(0, 7.0)[1], p1(0, -4.5)[1], "11500", ext_x=1538)
    b.dim_v(1685, p1(0, 14.5)[1], p1(0, -4.5)[1], "总进深 19000 mm", ext_x=1635)

    # Interior Room Subtle Zones (under wall outlines)
    def room_box(x0, x1, y0, y1, fill="#122b47", stroke="#38648c", sw=1, dash=None):
        sx0, sy1 = p1(x0, y1)
        sx1, sy0 = p1(x1, y0)
        b.rect(sx0, sy1, sx1 - sx0, sy0 - sy1, fill=fill, stroke=stroke, sw=sw, dash=dash)

    # Rooms 1F
    room_box(-13.0, -7.4, 10.4, 14.5, fill="#143252") # Foyer
    room_box(-13.0, -9.8, 7.4, 10.4, fill="#163a5c")  # Laundry
    room_box(-9.8, -7.4, 7.4, 10.4, fill="#132c48")   # Hallway
    room_box(-13.0, -7.4, 2.2, 7.4, fill="#153555")   # Kitchen
    room_box(-13.0, -7.4, -4.5, 2.2, fill="#132d4a")  # Dining
    room_box(-7.4, 13.0, 12.9, 14.5, fill="#143252")  # North Gallery
    room_box(-7.4, -5.4, 9.6, 12.9, fill="#163a5c")   # Public Bath 1
    room_box(-7.4, -5.4, 7.0, 9.6, fill="#132c48")    # Alcove
    room_box(-5.4, 3.2, 7.0, 12.9, fill="#14304e")    # Living
    room_box(3.2, 7.4, 7.0, 12.9, fill="#132d4a")     # Bed 1 Elder
    room_box(3.2, 5.3, 10.6, 12.9, fill="#163a5c")    # Bath 2
    room_box(7.4, 9.0, 3.6, 12.9, fill="#143252")     # East Corridor
    room_box(9.0, 13.0, 9.0, 12.9, fill="#132d4a")    # Bed 2
    room_box(9.0, 13.0, 7.0, 9.0, fill="#163a5c")     # Bath 3
    room_box(9.0, 13.0, 3.6, 7.0, fill="#132d4a")     # Bed 3
    room_box(7.4, 13.0, 0.2, 3.6, fill="#14314f")     # Study
    room_box(7.4, 13.0, -4.5, 0.2, fill="#132d4a")    # Gym
    room_box(-7.4, 7.4, 5.0, 7.0, fill="#122742")     # South Veranda
    room_box(-14.1, -13.0, 11.5, 13.9, fill="#122742")# Entry Porch

    # Courtyard Lawn & Swing / Dining Deck / Mirror Pool indication
    room_box(-7.3, 7.3, -4.5, 5.0, fill="#0e2239", stroke="#294e73", sw=1)
    room_box(-6.5, -2.5, 0.55, 3.8, fill="#15324e", stroke="#5e9ad4", sw=1.2)
    b.text(*p1(-4.5, 2.2), "中庭露餐甲板", size=13, fill="#7eb4e6")
    room_box(-6.16, -2.74, -1.14, 0.24, fill="#0b3c54", stroke="#3fb8e8", sw=1.4)
    b.text(*p1(-4.45, -0.45), "镜面锦鲤池", size=12, fill="#6ee0ff")
    b.rect(p1(2.9, 2.3)[0], p1(2.9, 2.3)[1], 2.9 * s1, 2.35 * s1, fill="none", stroke="#f0be7a", sw=1.4, dash="4,3")
    b.text(*p1(SWING_POS[0], SWING_POS[1]), "中庭秋千", size=13, fill="#f0be7a")

    # Flat Flush 50m² Living Lounge + North-Wall Study Bookshelf + Architectural Fireplace & Chimney Flue
    room_box(-3.65, 0.25, 8.55, 12.10, fill="#112b49", stroke="#4d82b0", sw=1.2, dash="5,4")
    b.text(*p1(-1.7, 10.35), "平层围炉沙发区 (±0.000 · 全平无缝)", size=13, fill="#8fe0ff")
    # Relocated Study Bookshelf flush on solid North Study wall (Y=3.05..3.50, X=9.35..12.35) freeing East window!
    sx_bk0, sy_bk1 = p1(9.35, 3.50)
    b.rect(sx_bk0, sy_bk1, 3.00 * s1, 0.45 * s1, fill="#3b2f24", stroke="#e8be86", sw=1.4)
    b.text(*p1(10.85, 3.25), "北墙书柜", size=10, fill="#ffdca8")
    # Fireplace at X=-5.4..-4.65, Y=9.5..10.75
    sx_f0, sy_f1 = p1(-5.4, 10.75)
    b.rect(sx_f0, sy_f1, 0.75 * s1, 1.25 * s1, fill="url(#hatch)", stroke="#ff8d4d", sw=2.2)
    b.text(*p1(-4.7, 9.0), "真火壁炉", size=12, fill="#ff9f66")

    # 18-Step Staircase 1F->2F (X=1.85..3.15, Y=8.35..13.05)
    sx_st0, sy_st1 = p1(1.85, 13.05)
    b.rect(sx_st0, sy_st1, 1.30 * s1, 4.70 * s1, fill="#112a46", stroke="#e8c888", sw=1.6)
    for ti in range(1, 18):
        _, sy_t = p1(0, 8.35 + 4.70 * (ti / 18.0))
        b.line(sx_st0, sy_t, sx_st0 + 1.30 * s1, sy_t, stroke="#88b8e6", sw=1.0)
    b.line(*p1(2.50, 8.55), *p1(2.50, 12.80), stroke="#ffda75", sw=2.2)
    b.polygon([p1(2.50, 12.95), p1(2.30, 12.45), p1(2.70, 12.45)], fill="#ffda75", stroke="none")
    b.text(*p1(2.50, 7.95), "上 2F (18步)", size=12, fill="#ffda75", weight="bold")

    # Architectural Walls (Solid Exterior 260mm / Interior 160mm)
    def wall_seg(x0, y0, x1, y1, thick=0.26, col="#e8f3ff"):
        ax0, ay0 = p1(x0, y0)
        ax1, ay1 = p1(x1, y1)
        b.line(ax0, ay0, ax1, ay1, stroke=col, sw=max(3.0, thick * s1))

    # Draw crisp perimeter & interior partition walls
    for seg in (
        (-13.0, 14.5, 13.0, 14.5), (-13.0, -4.5, -13.0, 14.5), (-13.0, -4.5, -7.4, -4.5),
        (-7.4, -4.5, -7.4, 7.0), (-7.4, 7.0, 7.4, 7.0), (7.4, -4.5, 7.4, 12.9),
        (7.4, -4.5, 13.0, -4.5), (13.0, -4.5, 13.0, 14.5),
    ):
        wall_seg(*seg, thick=0.24, col="#dcecff")
    for seg in (
        (-13.0, 10.4, -9.6, 10.4), (-13.0, 7.4, -9.8, 7.4), (-9.8, 7.4, -9.8, 10.4),
        (-7.4, 12.9, -5.4, 12.9), (3.2, 12.9, 7.4, 12.9), (9.0, 12.9, 13.0, 12.9),
        (-7.4, 9.6, -5.4, 9.6), (-5.4, 8.8, -5.4, 12.9), (3.2, 7.0, 3.2, 12.9),
        (3.2, 10.6, 5.3, 10.6), (5.3, 10.6, 5.3, 12.9), (9.0, 3.6, 9.0, 12.9),
        (9.0, 9.0, 13.0, 9.0), (9.0, 7.0, 13.0, 7.0), (9.0, 3.6, 13.0, 3.6), (11.2, 0.2, 13.0, 0.2),
    ):
        wall_seg(*seg, thick=0.14, col="#9ac4e8")

    # Glazing & Sliding Portals (Cyan double-lines — realigned v9 East Wing openings clear of walls!)
    for gx0, gy0, gx1, gy1 in (
        (-2.8, 7.0, 0.0, 7.0), (-7.4, -3.3, -7.4, 2.9), (7.4, -3.3, 7.4, 6.8),
        (-13.0, -3.5, -13.0, 1.3), (-12.2, -4.5, -9.2, -4.5), (8.2, -4.5, 12.2, -4.5),
        (13.0, -3.6, 13.0, -0.4), (13.0, 0.8, 13.0, 3.0), (13.0, 4.2, 13.0, 6.4),
        (13.0, 7.4, 13.0, 8.6), (13.0, 9.6, 13.0, 12.3), (13.0, 13.3, 13.0, 14.1),
    ):
        b.line(*p1(gx0, gy0), *p1(gx1, gy1), stroke="#45d6ff", sw=5.5)

    # Door swing arcs (Screen Y inverted)
    b.door_arc(*p1(-13.0, 12.0), 0.70 * s1, -90, 0, sweep=1)
    b.door_arc(*p1(-13.0, 13.4), 0.70 * s1, 90, 0, sweep=0)
    b.door_arc(*p1(-9.8, 8.4), 0.95 * s1, -90, 0, sweep=1)
    b.door_arc(*p1(-6.9, 12.9), 0.95 * s1, 0, 90, sweep=1)
    b.door_arc(*p1(5.7, 12.9), 1.05 * s1, 0, 90, sweep=1)
    b.door_arc(*p1(9.0, 9.4), 0.95 * s1, -90, 0, sweep=1)
    b.door_arc(*p1(9.0, 7.5), 0.95 * s1, -90, 0, sweep=1)
    b.door_arc(*p1(9.0, 5.6), 0.95 * s1, -90, 0, sweep=1)
    b.door_arc(*p1(9.7, 14.5), 1.40 * s1, 0, -90, sweep=0)

    # Room Labels & Computed Net Areas
    rooms_1f = [
        (-10.2, 12.5, "入户玄关", "22.9 m²"),
        (-11.4, 8.9, "独立洗衣房", "9.6 m²"),
        (-8.6, 8.9, "西玄关走廊", "7.2 m²"),
        (-10.2, 4.8, "中西餐厨区", "29.1 m²"),
        (-10.2, -1.2, "8人观湖餐厅", "37.5 m²"),
        (-6.4, 11.2, "公共客卫1", "6.6 m²"),
        (-1.1, 11.2, "围炉大客厅", "50.7 m²"),
        (0.0, 13.7, f"北向采光长廊 (+{FLOOR1_Z:.3f})", "32.6 m²"),
        (5.6, 9.0, "长辈套房(卧1)", "19.9 m²"),
        (4.25, 11.75, "套卫2", "4.8 m²"),
        (8.2, 8.2, "东厢采光廊", "14.9 m²"),
        (11.0, 11.0, "北东次卧2", "15.6 m²"),
        (11.0, 8.0, "公卫3", "8.0 m²"),
        (11.0, 5.3, "东庭次卧3", "13.6 m²"),
        (10.2, 1.9, "观林书房", "19.0 m²"),
        (10.2, -2.1, "健身区", "26.3 m²"),
        (0.0, 6.0, "南向风雨回廊 (+0.340)", "29.6 m²"),
    ]
    for rx, ry, rname, rarea in rooms_1f:
        sx, sy = p1(rx, ry)
        b.text(sx, sy - 9, rname, size=14, fill="#ffffff", weight="bold")
        b.text(sx, sy + 11, rarea, size=12, fill="#7dc8ff", mono=True)

    # =========================================================================
    # PANEL B: 2F & TREEHOUSE PLAN (X in [-13.0, 14.5], Y in [-4.5, 25.0] -> Scale 33.0 px/m)
    # =========================================================================
    s2 = 33.0
    ox2, oy2 = 2425.0, 1085.0  # X=-13->1996, X=14.5->2904; Y=25->260, Y=-4.5->1233.5 (cleanly inside y in [128..1308]!)

    def p2(x, y):
        return (ox2 + x * s2, oy2 - y * s2)

    b.text(1826, 158, "B · 二层全通屋顶露台、主卧隐私隔墙及树屋图  2F & TREEHOUSE  (1:100)", size=20, fill="#8ad4ff", anchor="west", weight="bold")
    b.text(1826, 192, f"二层标高 +{FLOOR2_Z:.3f}m  |  东西厢屋顶拉平全通 254.6m² U型空中花园  |  树屋 +{TREEHOUSE_DECK_Z:.3f}m", size=14, fill="#a3c3e0", anchor="west", mono=True)

    # U-Shaped Continuous Teak Sky Terrace (~255m2 connecting 2F + West Wing + East Wing flat roofs!)
    def room2(x0, x1, y0, y1, fill="#15324e", stroke="#5e9ad4", sw=1.4, dash=None):
        sx0, sy1 = p2(x0, y1)
        sx1, sy0 = p2(x1, y0)
        b.rect(sx0, sy1, sx1 - sx0, sy0 - sy1, fill=fill, stroke=stroke, sw=sw, dash=dash)

    room2(-13.0, -7.4, -4.5, 5.05, fill="#122b46", stroke="#7dc8ff", sw=2.0)  # West Wing Flat Roof Terrace
    room2(7.4, 13.0, -4.5, 5.05, fill="#122b46", stroke="#7dc8ff", sw=2.0)    # East Wing Flat Roof Terrace
    room2(-13.0, 13.0, 5.05, 14.0, fill="#122b46", stroke="#7dc8ff", sw=2.0)  # North Wrap Sky Deck
    room2(-12.55, -7.85, -4.28, -3.72, fill="#193c34", stroke="#62c288", sw=1.4) # West Planter
    room2(7.85, 12.55, -4.28, -3.72, fill="#193c34", stroke="#62c288", sw=1.4)   # East Planter
    room2(-5.4, 5.4, 7.2, 14.5, fill="#163759", stroke="#dcecff", sw=3.2)     # 2F Core Volume
    room2(-5.4, -0.5, 12.2, 14.5, fill="#174166", stroke="#9ac4e8", sw=1.8)   # Bath 4
    room2(-5.4, -3.1, 10.2, 12.2, fill="#143250", stroke="#9ac4e8", sw=1.8)   # Walk-in Closet
    # New Solid Master Suite Privacy Wall (X=1.72, Y=7.2..14.5) + Partial South Balcony Cedar Louver Screen
    b.line(*p2(1.72, 7.2), *p2(1.72, 14.5), stroke="#ffffff", sw=4.2)
    b.line(*p2(1.72, 6.28), *p2(1.72, 7.16), stroke="#d9a66c", sw=3.2, dash="5,3")
    b.door_arc(*p2(1.72, 13.05), 0.96 * s2, -90, 0, sweep=1)
    b.text(*p2(0.55, 13.45), "主卧套房门", size=10, fill="#ffd27d")
    # Through-roof chimney shaft cleanly flush inside closet wall
    cx0, cy1 = p2(-5.29, 10.62)
    b.rect(cx0, cy1, 0.59 * s2, 1.0 * s2, fill="url(#hatch)", stroke="#ff8d4d", sw=1.8)
    b.text(*p2(-4.15, 9.65), "穿屋顶烟道", size=10, fill="#ff9f66")

    # 2F Stairwell void
    stx0, sty1 = p2(1.82, 13.05)
    b.rect(stx0, sty1, 1.36 * s2, 4.85 * s2, fill="#0b1829", stroke="#e8c888", sw=1.6)
    b.line(*p2(1.82, 13.05), *p2(3.18, 8.20), stroke="#e8c888", sw=1.0, dash="4,3")
    b.text(*p2(2.50, 10.6), "楼梯井", size=11, fill="#e8c888")

    # 2F Outdoor Basalt Onsen Tub + Pergola
    room2(-12.15, -9.35, 11.35, 13.75, fill="#0d4a5e", stroke="#48d8ff", sw=2.0)
    b.text(*p2(-10.75, 12.55), "露天私汤", size=12, fill="#7ee8ff", weight="bold")
    room2(6.45, 11.55, 7.85, 12.95, fill="none", stroke="#d9a66c", sw=1.5, dash="6,4")
    b.text(*p2(9.0, 10.4), "东露台凉棚", size=12, fill="#f0c38e")

    # Door_Onsen_2F + Door_Skybridge_2F (Lockable Security Gate!)
    b.door_arc(*p2(-5.4, 12.4), 0.90 * s2, -90, 0, sweep=1)
    b.door_arc(*p2(10.58, 14.0), 1.24 * s2, 0, 90, sweep=1)
    b.text(*p2(7.3, 15.8), "Door_Skybridge_2F (可锁安全门)", size=11, fill="#ffd27d", weight="bold")

    # Canopy Skybridge + Enclosed Landing + Octagonal Treehouse Forest Study (11.2, 21.8)
    room2(10.55, 11.85, 14.00, 17.42, fill="#1a4168", stroke="#ffda75", sw=2.0)
    b.text(*p2(11.2, 15.7), "空中安全吊桥", size=11, fill="#ffda75", rot=-90, weight="bold")
    room2(10.30, 12.10, 17.40, 19.05, fill="#1a4168", stroke="#ffda75", sw=1.8)
    tx, ty, _ = TREEHOUSE_POS
    deck_pts = [p2(tx + 3.15 * math.cos(math.radians(i * 45 + 22.5)), ty + 3.15 * math.sin(math.radians(i * 45 + 22.5))) for i in range(8)]
    cab_pts = [p2(tx + 2.10 * math.cos(math.radians(i * 45 + 22.5)), ty + 2.10 * math.sin(math.radians(i * 45 + 22.5))) for i in range(8)]
    b.polygon(deck_pts, fill="#143252", stroke="#7dc8ff", sw=1.8)
    b.polygon(cab_pts, fill="#19456b", stroke="#ffffff", sw=2.2)
    b.circle(*p2(tx + 0.50, ty + 0.45), 0.50 * s2, fill="#3b2c20", stroke="#e8b878", sw=1.6)
    b.text(*p2(tx, ty + 3.85), f"东北树屋书房 (+{TREEHOUSE_DECK_Z:.3f}m) · 2F独享入口", size=13, fill="#7ee8ff", weight="bold")

    # 2F & Wing-Roof Sky Terrace Labels
    for rx, ry, rname, rarea in (
        (-1.6, 9.6, "独立私密主卧 (卧4)", "37.4 m²"),
        (-3.0, 13.3, "森林泡浴主卫4", "11.3 m²"),
        (4.3, 10.8, "公共梯厅/茶座", "26.5 m²"),
        (-8.9, 8.8, "二层西露台", "60.4 m²"),
        (0.0, 6.1, "南向观湖连廊", "23.8 m²"),
        (8.9, 7.6, "二层东露台", "63.4 m²"),
        (-10.2, 0.3, "西厢平顶落日露台", "53.5 m²"),
        (10.2, 0.3, "东厢平顶星空甲板", "53.5 m²"),
    ):
        sx, sy = p2(rx, ry)
        b.text(sx, sy - 7, rname, size=12, fill="#ffffff", weight="bold")
        b.text(sx, sy + 9, rarea, size=11, fill="#7dc8ff", mono=True)

    b.dim_h(p2(-13.0, 0)[0], p2(13.0, 0)[0], 1266, "二层全通U型露台总宽 26000 mm", ext_y=1234)
    b.dim_v(2955, p2(0, 21.8)[1], p2(0, 14.0)[1], "吊桥+树屋 7800", ext_x=2905)
    b.dim_v(2955, p2(0, 14.0)[1], p2(0, -4.5)[1], "U型进深 18500", ext_x=2905)

    # =========================================================================
    # PANEL C: SITE & LANDSCAPE MASTER PLAN (X in [-32, 30], Y in [-29, 25] -> Scale 13.5 px/m)
    # =========================================================================
    s3 = 13.5
    ox3, oy3 = 635.0, 1730.0

    def p3(x, y):
        return (ox3 + x * s3, oy3 - y * s3)

    b.text(78, 1358, "C · 场地总平面及园林安全规划图  SITE & LANDSCAPE MASTER PLAN  (1:350)", size=20, fill="#8ad4ff", anchor="west", weight="bold")

    # Natural Lake south of Y=-16.4
    b.rect(75, p3(0, -16.4)[1], 1095, 2120 - p3(0, -16.4)[1], fill="#0b354d", stroke="#3898c8", sw=1.5)
    b.text(*p3(15.5, -21.2), f"南侧 262m 天然大湖 WATER_NATURAL ({NAT_LAKE_Z:.3f}m)", size=13, fill="#6ee0ff", weight="bold")

    # Rural road (67m north buffer) + long branch driveway + widened 6.6m turnaround & rear-cantilevered carport
    b.rect(p3(-19.2, 24.5)[0], p3(-19.2, 24.5)[1], 4.6 * s3, 23.5 * s3, fill="#1a2636", stroke="#7d8ea3", sw=1.2)
    b.text(*p3(-16.9, 23.2), "往67m深林北路口/景石碑 ↑", size=11, fill="#9bd0ff")
    b.rect(p3(-29.9, 17.4)[0], p3(-29.9, 17.4)[1], 10.7 * s3, 8.8 * s3, fill="#1d2f42", stroke="#9ab8d8", sw=1.4)
    b.rect(p3(-29.0, 17.1)[0], p3(-29.0, 17.1)[1], 8.0 * s3, 8.3 * s3, fill="none", stroke="#ffda75", sw=1.8, dash="4,3")
    b.text(*p3(-25.0, 19.3), "后柱悬挑车棚(东侧零立柱)", size=12, fill="#ffda75")
    b.rect(p3(-21.05, 13.95)[0], p3(-21.05, 13.95)[1], 6.8 * s3, 2.5 * s3, fill="#1d3d5c", stroke="#8ce0ff", sw=1.2)
    b.text(*p3(-17.6, 15.2), "跨车道雨棚 H=3.16m", size=11, fill="#8ce0ff")

    # Artificial Lake + Safety Fence + Red Pavilion
    art_pts = []
    fence_pts = []
    for si in range(48):
        ang = (si / 48.0) * 2.0 * math.pi
        art_pts.append(p3(*art_lake_point(ang, 5.7, 7.1)))
        fx_raw, fy_f = art_lake_point(ang, 6.22, 7.56)
        fx = max(-29.0, min(-16.12, fx_raw))
        fence_pts.append(p3(fx, fy_f))
    b.polygon(art_pts, fill="#0e4f66", stroke="#52d6ff", sw=2.0)
    b.polygon(fence_pts, fill="none", stroke="#ff8f5e", sw=2.0, dash="6,3")
    px_pav, py_pav, _ = PAVILION_POS
    b.circle(*p3(px_pav, py_pav), 2.8 * s3, fill="#70231e", stroke="#ff826e", sw=1.8)
    b.text(*p3(px_pav, py_pav), "飞檐红亭", size=12, fill="#ffd6ce", weight="bold")
    b.text(*p3(px_pav, -15.4), "滨水防坠安全围栏 H=1.05m", size=12, fill="#ff9f76", weight="bold")

    # House footprint outline in Site Plan
    house_poly = [
        p3(-13.0, -4.5), p3(-7.4, -4.5), p3(-7.4, 7.0), p3(7.4, 7.0),
        p3(7.4, -4.5), p3(13.0, -4.5), p3(13.0, 14.5), p3(-13.0, 14.5),
    ]
    b.polygon(house_poly, fill="#193b5c", stroke="#e8f3ff", sw=2.0)
    b.text(*p3(0.0, 10.6), "主合院别墅 (4室4卫)", size=13, fill="#ffffff", weight="bold")
    b.text(*p3(0.0, 0.0), "中心水景庭院", size=12, fill="#9bd0ff")

    # South Wooden Bridge, Pier, Boat, SW Bench & SE Fire Pit
    b.rect(p3(-1.5, -15.2)[0], p3(-1.5, -15.2)[1], 3.0 * s3, 8.2 * s3, fill="#4f3926", stroke="#e8be86", sw=1.4)
    b.rect(p3(-2.6, -23.4)[0], p3(-2.6, -23.4)[1], 5.2 * s3, 3.6 * s3, fill="#4f3926", stroke="#e8be86", sw=1.4)
    b.text(*p3(0.0, -25.2), "亲水栈台 + 小舟", size=11, fill="#ffdca8")
    b.text(*p3(-10.8, -12.6), "西南观景长椅", size=11, fill="#cce8ff")
    fpx, fpy, _ = SE_FIREPIT_POS
    b.circle(*p3(fpx, fpy), 2.3 * s3, fill="#24313f", stroke="#ff964f", sw=1.6)
    b.text(*p3(fpx, fpy), "星空篝火坑", size=11, fill="#ffb37a")

    # East Zen Dry-Landscape Garden & Forest Tea Deck (ZERO ditch!)
    b.rect(p3(16.0, 11.4)[0], p3(16.0, 11.4)[1], 4.8 * s3, 7.2 * s3, fill="#253b45", stroke="#cce6e2", sw=1.6)
    b.text(*p3(18.4, 7.8), "东林苔石\n枯山水", size=12, fill="#e6fffa", weight="bold")
    b.rect(p3(20.4, 3.4)[0], p3(20.4, 3.4)[1], 4.4 * s3, 4.2 * s3, fill="#3e3325", stroke="#f0c38e", sw=1.6)
    b.text(*p3(22.6, 1.3), "东林茶歇平台", size=11, fill="#f0c38e")
    bfx, bfy, _ = BAMBOO_FOUNTAIN_POS
    b.circle(*p3(bfx, bfy), 0.7 * s3, fill="#195c68", stroke="#7ce8ff", sw=1.5)
    b.text(*p3(bfx, 3.6), "惊鹿竹泉", size=10, fill="#7ce8ff")

    # North Arrow
    b.circle(1125, 1410, 32, fill="#112945", stroke="#7dc8ff", sw=1.8)
    b.polygon([(1125, 1384), (1113, 1416), (1125, 1408), (1137, 1416)], fill="#ffda75", stroke="none")
    b.text(1125, 1432, "N", size=14, fill="#ffffff", weight="bold")

    # =========================================================================
    # PANEL D: SOUTH ELEVATION & AMAN ROOF SECTION (X in [-14.5, 14.5], Z in [-0.5, 11.2] -> Scale 29 px/m)
    # =========================================================================
    s4 = 27.0
    ox4, oy4 = 1640.0, 2005.0

    def p4(x, z):
        return (ox4 + x * s4, oy4 - z * s4)

    b.text(1236, 1358, "D · 南向建筑立面及方案A「上坡下平」屋顶剖面标高图  SOUTH ELEVATION", size=19, fill="#8ad4ff", anchor="west", weight="bold")

    # Ground datum & water datum lines
    win_head_1f_world = FLOOR1_Z + WINDOW_HEAD_1F_Z
    b.line(*p4(-15.5, 0.0), *p4(15.5, 0.0), stroke="#62b578", sw=2.2)
    b.line(*p4(-15.5, FLOOR1_Z), *p4(15.5, FLOOR1_Z), stroke="#3c6b96", sw=1.0, dash="6,4")
    b.line(*p4(-15.5, win_head_1f_world), *p4(15.5, win_head_1f_world), stroke="#45d6ff", sw=1.0, dash="4,4")
    b.line(*p4(-15.5, FLOOR2_Z), *p4(15.5, FLOOR2_Z), stroke="#3c6b96", sw=1.0, dash="6,4")
    b.line(*p4(-15.5, TOP2_Z), *p4(15.5, TOP2_Z), stroke="#3c6b96", sw=1.0, dash="6,4")
    b.line(*p4(-15.5, MAIN_RIDGE_Z), *p4(15.5, MAIN_RIDGE_Z), stroke="#3c6b96", sw=1.0, dash="6,4")

    # 1F West/East Wings + 2F Master Box + Unified 2.85m/2.75m South Glazing Lines
    for wx0, wx1, hz0, hz1 in (
        (-13.0, -7.4, 0.36, 3.85), (7.4, 13.0, 0.36, 3.85),
        (-7.4, 7.4, 0.36, 3.85), (-5.4, 5.4, 4.05, 7.25),
    ):
        sx0, sy1 = p4(wx0, hz1)
        sx1, sy0 = p4(wx1, hz0)
        b.rect(sx0, sy1, sx1 - sx0, sy0 - sy1, fill="#163554", stroke="#dcecff", sw=2.0)

    # Full 26.0m Flush Wing-Roof + 2F Sky Deck Slab + Continuous 1.10m Glass Railings + East Pergola
    b.rect(*p4(-13.14, 4.10), 26.28 * s4, 0.25 * s4, fill="#244a70", stroke="#ffda75", sw=1.8)
    b.rect(*p4(-12.96, 5.15), 25.92 * s4, 1.06 * s4, fill="#235e78", stroke="#7ce8ff", sw=1.4, opacity=0.52)
    b.rect(*p4(6.45, 6.72), 5.10 * s4, 0.14 * s4, fill="none", stroke="#e8be86", sw=1.8)
    b.line(*p4(6.45, 4.09), *p4(6.45, 6.72), stroke="#e8be86", sw=2.0)
    b.line(*p4(11.55, 4.09), *p4(11.55, 6.72), stroke="#e8be86", sw=2.0)

    # Scheme A: Aman Knife-Edge Standing-Seam Metal Roof over 2F Master Volume ONLY (15.4°; Wings are Flat Sky Terraces!)
    b.polygon([p4(-6.75, 7.25), p4(6.75, 7.25), p4(6.75, 7.37), p4(-6.75, 7.37)], fill="#364252", stroke="#ffda75", sw=2.0)
    b.polygon([p4(-6.75, 7.37), p4(6.75, 7.37), p4(5.50, 8.74), p4(-5.50, 8.74)], fill="#1e2a38", stroke="#8ad4ff", sw=2.0)
    for rx in range(-5, 6):
        b.line(*p4(rx * 1.0, 7.37), *p4(rx * 0.9, 8.74), stroke="#4f7496", sw=1.1)

    # Through-roof Stone Chimney (X=-5.50..-4.72, Z=7.25..10.15)
    b.rect(*p4(-5.50, 10.15), 0.78 * s4, 2.90 * s4, fill="url(#hatch)", stroke="#ff8d4d", sw=2.2)
    b.text(*p4(-3.4, 9.95), "穿屋顶石材烟囱 +10.150 (高出屋脊 +1.0m)", size=13, fill="#ff9f66", anchor="west")

    # Rain chains from flat terrace scuppers & 2F master eaves
    for rx_c, rz_t, rz_b in ((-13.22, 3.89, 0.16), (13.22, 3.89, 0.16), (-6.48, 7.25, 4.20), (6.48, 7.25, 4.20)):
        b.line(*p4(rx_c, rz_t), *p4(rx_c, rz_b), stroke="#d99464", sw=2.2, dash="5,4")

    # Elevation labels on right (clean vertical spacing)
    for zv, dy_off, zlbl in (
        (0.0, 11, "±0.000 地坪"),
        (FLOOR1_Z, -11, f"+{FLOOR1_Z:.3f} 一层"),
        (win_head_1f_world, 0, f"+{win_head_1f_world:.3f} 1F窗顶"),
        (FLOOR2_Z, 0, f"+{FLOOR2_Z:.3f} 平顶露台"),
        (TOP2_Z, 0, f"+{TOP2_Z:.3f} 主檐口"),
        (MAIN_RIDGE_Z, 0, f"+{MAIN_RIDGE_Z:.3f} 主屋脊"),
        (CHIMNEY_TOP_Z, 0, f"+{CHIMNEY_TOP_Z:.3f} 烟囱顶"),
    ):
        b.text(2030, p4(0, zv)[1] + dy_off, zlbl, size=13, fill="#9bd0ff", anchor="west", mono=True)

    # =========================================================================
    # PANEL E: AREA SCHEDULE, SAFETY & ENGINEERING SPECS, TITLE BLOCK
    # =========================================================================
    b.text(2248, 1358, "E · 建筑面积表、v9改造技术说明及图签", size=20, fill="#8ad4ff", anchor="west", weight="bold")

    # Area table
    b.rect(2248, 1390, 874, 240, fill="#10253f", stroke="#4d82b0", sw=1.4)
    rows = [
        ("空间分区", "包含房间 / 设施", "面积 (m²)"),
        ("一层室内总面积", "玄关/洗衣/厨餐/平层客厅/长辈套/东2卧/书房健身", "317.8 m²"),
        ("二层室内总面积", "独立隐私主卧(卧4)+衣帽+主卫4 / 公共梯厅茶座", "75.2 m²"),
        ("二层U型屋顶大露台", "东西厢全通平顶大露台(107m²) + 私汤观湖连廊(147.6m²)", "254.6 m²"),
        ("东北古树树屋书房", "空中安全吊桥独占直连 · 极简书房 + 环绕观景台", "31.2 m²"),
        ("合院建筑总计规模", "4室4卫 · v9方案A上坡下平 + 独立主卧隐私隔区", "678.8 m²"),
    ]
    for idx, (c1, c2, c3) in enumerate(rows):
        ry = 1412 + idx * 38
        if idx == 0:
            b.rect(2248, 1390, 874, 40, fill="#193b5c", stroke="#4d82b0", sw=1.2)
        else:
            b.line(2248, ry - 18, 3122, ry - 18, stroke="#294e73", sw=1.0)
        b.text(2264, ry, c1, size=14, fill="#ffffff" if idx in (0, 5) else "#d8e9fa", anchor="west", weight="bold" if idx in (0, 5) else "normal")
        b.text(2515, ry, c2, size=13, fill="#a3c3e0", anchor="west")
        b.text(3105, ry, c3, size=14, fill="#ffda75" if idx == 5 else "#7dc8ff", anchor="east", mono=True, weight="bold")

    # Engineering & Safety Specs
    b.text(2248, 1662, "v9 深度建筑改造与工程技术总说明：", size=16, fill="#ffda75", anchor="west", weight="bold")
    notes = [
        "1. 方案A「上坡下平」屋顶与254.6m² U型露台：东西厢取消坡顶改平顶露台与2F全通（设",
        "   落日酒廊与星空茶台/瑜伽区）；二楼主卧保留15.4°安缦立边金属坡顶与光伏瓦。",
        "2. 2F主卧隐私重构：于X=1.72m增设通高隔音实墙及可交互实木套房门（保留楼梯0卡顿",
        "   通行），彻底分隔「公共梯厅/树屋动线」与「私密主卧/私汤」，南廊增设雪松隔栅。",
        "3. 全屋门窗平整模数：无共面零穿插窗框重构，一层窗顶统一+2.85m、二层统一+2.75m，",
        "   补齐二层三面推拉玻璃门，合并双拼门窗，消除门套/烟道外凸。",
        "4. 一层平层客厅：取消原-240mm下沉坑与踏步，客厅地面拉平至±0.000（+0.360m）。",
        "5. 东厢窗位重排：书房书柜北移释放竹泉东窗；健身房/次卧2东窗避让隔墙并加北廊景窗；",
        "   保留67m深林北路口石碑、红亭滨水1.05m安全围栏及东林苔石枯山水。",
    ]
    for ni, nline in enumerate(notes):
        b.text(2248, 1696 + ni * 27, nline, size=13, fill="#cde2f7", anchor="west")

    # Formal Title Block
    b.rect(2248, 1986, 874, 140, fill="#10253f", stroke="#6eb3e8", sw=1.8)
    b.line(2660, 1986, 2660, 2126, stroke="#4d82b0", sw=1.4)
    b.line(2248, 2056, 3122, 2056, stroke="#4d82b0", sw=1.4)
    b.text(2268, 2021, f"项目名称：{proj_name} · {proj_sub} {proj_ver}", size=18, fill="#ffffff", anchor="west", weight="bold")
    b.text(2268, 2091, "图纸内容：一/二层平面 · 场地总图 · 方案A立面剖面", size=14, fill="#9bd0ff", anchor="west")
    b.text(2680, 2021, "主创设计：Antigravity Architectural AI", size=14, fill="#d8e9fa", anchor="west")
    b.text(2680, 2091, "图号：A-01  |  日期：2026-11-29  |  状态：定稿", size=14, fill="#ffda75", anchor="west", mono=True)

    return b.to_svg()


def generate():
    svg_text = build_blueprint_svg()
    os.makedirs(os.path.dirname(OUT_SVG), exist_ok=True)
    os.makedirs(os.path.dirname(WEB_SVG), exist_ok=True)
    with open(OUT_SVG, "w", encoding="utf-8") as f:
        f.write(svg_text)
    shutil.copy2(OUT_SVG, WEB_SVG)
    print(f"Wrote vector blueprint SVG: {OUT_SVG} & {WEB_SVG}")

    # Convert SVG -> Crisp Full-Frame 3200x2200 PNG using headless Google Chrome (fallback qlmanage)
    chrome_bin = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    if os.path.exists(chrome_bin):
        html_wrap = os.path.join(os.path.dirname(OUT_PNG), "_bp_render.html")
        with open(html_wrap, "w", encoding="utf-8") as hf:
            hf.write(f'<!DOCTYPE html><html><body style="margin:0;padding:0;background:#0c1b2e;overflow:hidden;"><img src="file://{OUT_SVG}" style="width:3200px;height:2200px;display:block;"/></body></html>')
        subprocess.run(
            [chrome_bin, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1", "--window-size=3200,2200", f"--screenshot={OUT_PNG}", f"file://{html_wrap}"],
            capture_output=True,
            text=True,
        )
        if os.path.exists(html_wrap):
            os.remove(html_wrap)
        if os.path.exists(OUT_PNG):
            print(f"Rendered full-frame 3200x2200 blueprint PNG: {OUT_PNG}")
            return

    subprocess.run(
        ["qlmanage", "-t", "-s", "3200", "-o", os.path.dirname(OUT_PNG), OUT_SVG],
        capture_output=True,
        text=True,
    )
    ql_out = OUT_SVG + ".png"
    if os.path.exists(ql_out):
        os.replace(ql_out, OUT_PNG)
        print(f"Rendered high-res blueprint PNG: {OUT_PNG}")


if __name__ == "__main__":
    generate()
