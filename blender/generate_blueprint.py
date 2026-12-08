"""
Architectural CAD Construction Blueprint Generator (`施工图总图`).
Produces crisp multi-panel technical vector drawings directly from `scene_spec` & `floor_plan` SSOT:
1F Plan (1:100), 2F & Treehouse Plan (1:100), Site Master Plan (1:350), South Elevation, and Schedule/Title Block.
Exports SVG (`renders/construction_blueprint.svg` & `web/public/blueprint.svg`) and PNG (`renders/construction_blueprint.png`).
"""
import math
import os
import shutil
import subprocess

from floor_plan import (
    INDOOR_CATEGORIES, LEVELS, door_leaf_segment, door_swing_arc, doors,
    polygon_area, room_by_id, rooms, wall_length, wall_point_at,
    wall_solid_segments, wall_thickness, walls,
)
from scene_spec import (
    BAMBOO_FOUNTAIN_POS, BLUEPRINT_PNG, BLUEPRINT_SVG, CHERRY_TREE_POS,
    CHIMNEY_TOP_Z, FLOOR1_Z, FLOOR2_Z, MAIN_RIDGE_Z, NAT_LAKE_Z, PAVILION_POS,
    PROJECT_META, TOP2_Z, TREEHOUSE_DECK_Z, TREEHOUSE_POS, WEB_BLUEPRINT_SVG,
    WINDOW_HEAD_1F_Z, art_lake_point, ensure_script_dir,
)

ensure_script_dir()
OUT_SVG, OUT_PNG, WEB_SVG = BLUEPRINT_SVG, BLUEPRINT_PNG, WEB_BLUEPRINT_SVG

FONT_SANS = "'PingFang SC', 'Hiragino Sans GB', 'STHeiti', 'Microsoft YaHei', sans-serif"
FONT_MONO = "'Menlo', 'SF Mono', 'Monaco', monospace"
TREEHOUSE_AREA_M2 = 31.2

_ROOM_STYLE = {
    "interior": ("#14314f", "#38648c"),
    "bath": ("#163a5c", "#4b82ad"),
    "circulation": ("#132c48", "#38648c"),
    "terrace": ("#122742", "#7dc8ff"),
}


def _esc(s: str) -> str:
    return str(s).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")


def _attrs(dash=None, opacity=1.0, rx=0) -> str:
    return (
        (f' rx="{rx}"' if rx else "")
        + (f' stroke-dasharray="{dash}"' if dash else "")
        + (f' opacity="{opacity}"' if opacity < 1.0 else "")
    )


class BlueprintBuilder:
    def __init__(self, w=3200, h=2200):
        self.w, self.h, self.els = w, h, []

    def add(self, raw: str):
        self.els.append(raw)

    def rect(self, x, y, w, h, fill="none", stroke="#d8e6f5", sw=2, rx=0, dash=None, opacity=1.0):
        self.add(f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"{_attrs(dash, opacity, rx)}/>')

    def line(self, x1, y1, x2, y2, stroke="#d8e6f5", sw=2, dash=None, opacity=1.0):
        self.add(f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}" stroke="{stroke}" stroke-width="{sw}"{_attrs(dash, opacity)}/>')

    def circle(self, cx, cy, r, fill="none", stroke="#d8e6f5", sw=2, dash=None):
        self.add(f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r:.1f}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"{_attrs(dash)}/>')

    def polygon(self, pts, fill="none", stroke="#d8e6f5", sw=2, dash=None, opacity=1.0):
        pstr = " ".join(f"{px:.1f},{py:.1f}" for px, py in pts)
        self.add(f'<polygon points="{pstr}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"{_attrs(dash, opacity)}/>')

    def path(self, d_str, fill="none", stroke="#d8e6f5", sw=2, dash=None, opacity=1.0):
        self.add(f'<path d="{d_str}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"{_attrs(dash, opacity)}/>')

    def text(self, x, y, txt, size=20, fill="#eef6ff", anchor="middle", weight="normal", mono=False, rot=None):
        ff = FONT_MONO if mono else FONT_SANS
        svg_anchor = {"west": "start", "east": "end"}.get(anchor, anchor)
        tf = f' transform="rotate({rot} {x:.1f} {y:.1f})"' if rot is not None else ""
        self.add(f'<text x="{x:.1f}" y="{y:.1f}" font-family="{ff}" font-size="{size}" font-weight="{weight}" fill="{fill}" text-anchor="{svg_anchor}" dominant-baseline="central"{tf}>{_esc(txt)}</text>')

    def dim_h(self, x0, x1, y, label, ext_y=None, color="#7dc8ff"):
        if x1 < x0:
            x0, x1 = x1, x0
        if ext_y is not None:
            ey = y - 6 if y > ext_y else y + 6
            for tx in (x0, x1):
                self.line(tx, ext_y, tx, ey, stroke=color, sw=1.1, opacity=0.65)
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
            ex = x - 6 if x > ext_x else x + 6
            for ty in (y0, y1):
                self.line(ext_x, ty, ex, ty, stroke=color, sw=1.1, opacity=0.65)
        self.line(x, y0, x, y1, stroke=color, sw=1.6)
        for ty in (y0, y1):
            self.line(x - 6, ty + 6, x + 6, ty - 6, stroke=color, sw=2.2)
            self.line(x - 8, ty, x + 8, ty, stroke=color, sw=1.3)
        self.rect(x - 11, 0.5 * (y0 + y1) - len(label) * 5.2 - 4, 22, len(label) * 10.4 + 8, fill="#0c1b2e", stroke="none")
        self.text(x, 0.5 * (y0 + y1), label, size=15, fill=color, mono=True, weight="bold", rot=-90)

    def door_arc(self, hx, hy, r, a_start_deg, a_end_deg, sweep=1):
        a0, a1 = math.radians(a_start_deg), math.radians(a_end_deg)
        lx, ly, sx, sy = hx + r * math.cos(a1), hy + r * math.sin(a1), hx + r * math.cos(a0), hy + r * math.sin(a0)
        self.line(hx, hy, lx, ly, stroke="#ffd27d", sw=2.2)
        self.path(f"M {sx:.1f} {sy:.1f} A {r:.1f} {r:.1f} 0 0 {sweep} {lx:.1f} {ly:.1f}", stroke="#ffd27d", sw=1.4, dash="5,4")

    def to_svg(self) -> str:
        header = (
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {self.w} {self.h}" width="{self.w}" height="{self.h}" style="background:#0c1b2e">\n'
            '<defs>\n'
            '  <pattern id="grid50" width="50" height="50" patternUnits="userSpaceOnUse"><path d="M 50 0 L 0 0 0 50" fill="none" stroke="#162d49" stroke-width="1"/></pattern>\n'
            '  <pattern id="hatch" width="12" height="12" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse"><line x1="0" y1="0" x2="0" y2="12" stroke="#537fa8" stroke-width="1.4"/></pattern>\n'
            '</defs>\n'
            f'<rect width="{self.w}" height="{self.h}" fill="#0c1b2e"/>\n'
            f'<rect width="{self.w}" height="{self.h}" fill="url(#grid50)" opacity="0.65"/>\n'
        )
        return header + "\n".join(self.els) + "\n</svg>\n"


def _make_projector(ox: float, oy: float, scale: float):
    return lambda x, y: (ox + x * scale, oy - y * scale)


def _draw_world_rect(b: BlueprintBuilder, proj, x0, x1, y0, y1, fill="#122b47", stroke="#38648c", sw=1.0, dash=None):
    sx0, sy1 = proj(x0, y1)
    sx1, sy0 = proj(x1, y0)
    b.rect(sx0, sy1, sx1 - sx0, sy0 - sy1, fill=fill, stroke=stroke, sw=sw, dash=dash)


def _draw_plan_rooms(b: BlueprintBuilder, proj, level: str, terrace_dash=None) -> None:
    for r in rooms(level):
        fill, stroke = _ROOM_STYLE[r["category"]]
        is_terrace = r["category"] == "terrace"
        b.polygon([proj(px, py) for px, py in r["poly"]], fill=fill, stroke=stroke, sw=1.6 if is_terrace else 1.0, dash=terrace_dash if is_terrace else None)


def _draw_plan_walls(b: BlueprintBuilder, proj, level: str, scale: float) -> None:
    for w in walls(level):
        stroke, thick = ("#dcecff" if w["kind"] == "ext" else "#9ac4e8"), wall_thickness(w)
        sw = max(3.0, thick * scale)
        for ua, ub in wall_solid_segments(w):
            b.line(*proj(*wall_point_at(w, ua)), *proj(*wall_point_at(w, ub)), stroke=stroke, sw=sw)
        x0, y0 = w["from"]
        x1, y1 = w["to"]
        length = wall_length(w)
        nx, ny, half_t = -(y1 - y0) / length, (x1 - x0) / length, 0.5 * thick
        for op in w.get("openings", ()):
            p0, p1 = wall_point_at(w, op["u0"]), wall_point_at(w, op["u1"])
            if op["type"] == "window":
                b.line(*proj(*p0), *proj(*p1), stroke="#45d6ff", sw=max(4.0, scale * 0.115))
            else:
                for px, py in (p0, p1):
                    b.line(*proj(px - nx * half_t, py - ny * half_t), *proj(px + nx * half_t, py + ny * half_t), stroke="#9ac4e8", sw=1.5)


def _draw_plan_doors(b: BlueprintBuilder, proj, level: str, scale: float) -> None:
    for d in doors(level):
        if d["kind"] == "swing":
            hx, hy, rad_m, a_closed, a_open = door_swing_arc(d)
            b.door_arc(*proj(hx, hy), rad_m * scale, -a_closed, -a_open, sweep=(0 if d["openDeg"] > 0 else 1))
        else:
            (ax, ay), (bx, by) = door_leaf_segment(d)
            dx, dy = bx - ax, by - ay
            w_len = math.hypot(dx, dy)
            nx, ny, mx, my, off = -dy / w_len, dx / w_len, 0.5 * (ax + bx), 0.5 * (ay + by), 0.05
            b.line(*proj(ax + nx * off, ay + ny * off), *proj(mx + dx * 0.06 + nx * off, my + dy * 0.06 + ny * off), stroke="#45d6ff", sw=2.4)
            b.line(*proj(mx - dx * 0.06 - nx * off, my - dy * 0.06 - ny * off), *proj(bx - nx * off, by - ny * off), stroke="#ffd27d", sw=2.4)


def _draw_plan_room_labels(b: BlueprintBuilder, proj, level: str, name_size=13, area_size=11, name_suffixes=None) -> None:
    dy = max(7.0, name_size * 0.72)
    for r in rooms(level):
        sx, sy = proj(*r["labelAt"])
        b.text(sx, sy - dy, r["name"] + (name_suffixes.get(r["id"], "") if name_suffixes else ""), size=name_size, fill="#ffffff", weight="bold")
        b.text(sx, sy + dy, f"{polygon_area(r['poly']):.1f} m²", size=area_size, fill="#7dc8ff", mono=True)


def _draw_panel_1f_plan(b: BlueprintBuilder) -> None:
    """Panel A: v10 1F construction floor plan (1:100)."""
    s1, p1 = 48.0, _make_projector(910.0, 920.0, 48.0)
    b.text(80, 162, "A · 一层建筑施工平面图  1F CONSTRUCTION FLOOR PLAN  (1:100)", size=21, fill="#8ad4ff", anchor="west", weight="bold")
    b.text(1748, 162, f"室内地坪 ±0.000 = +{FLOOR1_Z:.3f}m", size=15, fill="#a3c3e0", anchor="east", mono=True)

    for lbl, ax in (("1", -13.0), ("2", -9.8), ("3", -7.4), ("4", -5.4), ("5", 3.8), ("6", 7.4), ("7", 8.8), ("8", 13.0)):
        sx, _ = p1(ax, 0)
        b.line(sx, 200, sx, 1175, stroke="#254c73", sw=1.0, dash="10,6")
        b.circle(sx, 1196, 16, fill="#112945", stroke="#7dc8ff", sw=1.5)
        b.text(sx, 1196, lbl, size=14, fill="#7dc8ff", mono=True, weight="bold")
    for lbl, ay in (("A", -4.5), ("B", 1.2), ("C", 5.0), ("D", 7.0), ("E", 8.9), ("F", 10.4), ("G", 12.9), ("H", 14.5)):
        _, sy = p1(0, ay)
        b.line(235, sy, 1595, sy, stroke="#254c73", sw=1.0, dash="10,6")
        b.circle(215, sy, 16, fill="#112945", stroke="#7dc8ff", sw=1.5)
        b.text(215, sy, lbl, size=14, fill="#7dc8ff", mono=True, weight="bold")

    for x0, x1, y, lbl, ey in (
        (-13.0, -7.4, 1242, "5600", 1140), (-7.4, 7.4, 1242, "14800", 1140),
        (7.4, 13.0, 1242, "5600", 1140), (-13.0, 13.0, 1280, "总宽 26000 mm (8间轴线)", 1242),
    ):
        b.dim_h(p1(x0, 0)[0], p1(x1, 0)[0], y, lbl, ext_y=ey)
    for x, y0, y1, lbl, ex in ((1635, 14.5, 7.0, "7500", 1538), (1635, 7.0, -4.5, "11500", 1538), (1685, 14.5, -4.5, "总进深 19000 mm", 1635)):
        b.dim_v(x, p1(0, y0)[1], p1(0, y1)[1], lbl, ext_x=ex)

    _draw_plan_rooms(b, p1, "1F")
    for x0, x1, y0, y1, fill, stroke, sw, dash in (
        (-14.1, -13.0, 11.5, 13.9, "#122742", "#38648c", 1.0, None),
        (-7.3, 7.3, -4.5, 5.0, "#0e2239", "#294e73", 1.0, None),
        (-6.5, -2.5, 0.55, 3.8, "#15324e", "#5e9ad4", 1.2, None),
        (-6.16, -2.74, -1.14, 0.24, "#0b3c54", "#3fb8e8", 1.4, None),
        (-3.65, 0.25, 8.55, 12.10, "#112b49", "#4d82b0", 1.2, "5,4"),
    ):
        _draw_world_rect(b, p1, x0, x1, y0, y1, fill=fill, stroke=stroke, sw=sw, dash=dash)

    b.circle(*p1(CHERRY_TREE_POS[0], CHERRY_TREE_POS[1]), 3.55 * s1, fill="#22172c", stroke="#f69ac2", sw=1.6, dash="6,4")
    b.circle(*p1(CHERRY_TREE_POS[0], CHERRY_TREE_POS[1]), 1.42 * s1, fill="#193c34", stroke="#9ab8d8", sw=1.4)
    b.rect(*p1(9.05, 6.90), 3.60 * s1, 0.45 * s1, fill="#3b2f24", stroke="#e8be86", sw=1.4)
    b.rect(*p1(-5.4, 10.75), 0.75 * s1, 1.25 * s1, fill="url(#hatch)", stroke="#ff8d4d", sw=2.2)
    for pt, txt, sz, col_t, wt in (
        ((-4.5, 2.2), "中庭露餐甲板", 13, "#7eb4e6", "normal"), ((-4.45, -0.45), "镜面锦鲤池", 12, "#6ee0ff", "normal"),
        ((CHERRY_TREE_POS[0], CHERRY_TREE_POS[1]), "高大晚樱树", 13, "#ffb3d1", "bold"),
        ((-1.7, 10.35), "无柱围炉大客厅 (±0.000)", 13, "#8fe0ff", "normal"),
        ((10.85, 6.65), "满墙书柜", 10, "#ffdca8", "normal"), ((-4.7, 9.0), "真火壁炉", 12, "#ff9f66", "normal"),
    ):
        b.text(*p1(*pt), txt, size=sz, fill=col_t, weight=wt)

    sx_st0, sy_st1 = p1(2.60, 14.40)
    sx_st2, sy_st2 = p1(3.80, 14.40)
    b.rect(sx_st0, sy_st1, 1.20 * s1, 4.80 * s1, fill="#112a46", stroke="#e8c888", sw=1.6)
    b.rect(sx_st2, sy_st2, 1.60 * s1, 1.50 * s1, fill="#112a46", stroke="#e8c888", sw=1.6)
    for ti in range(1, 12):
        _, sy_t = p1(0, 9.60 + 3.30 * (ti / 12.0))
        b.line(sx_st0, sy_t, sx_st0 + 1.20 * s1, sy_t, stroke="#88b8e6", sw=1.0)
    for ti in range(1, 6):
        sx_t, _ = p1(3.80 + 1.60 * (ti / 6.0), 0)
        b.line(sx_t, sy_st2, sx_t, sy_st2 + 1.50 * s1, stroke="#88b8e6", sw=1.0)
    b.line(*p1(3.20, 9.80), *p1(3.20, 13.65), stroke="#ffda75", sw=2.2)
    b.line(*p1(3.20, 13.65), *p1(5.25, 13.65), stroke="#ffda75", sw=2.2)
    b.polygon([p1(5.40, 13.65), p1(4.95, 13.45), p1(4.95, 13.85)], fill="#ffda75", stroke="none")
    b.text(*p1(3.20, 9.10), "L型折跑上2F", size=11, fill="#ffda75", weight="bold")

    _draw_plan_walls(b, p1, "1F", s1)
    _draw_plan_doors(b, p1, "1F", s1)
    _draw_plan_room_labels(b, p1, "1F", name_size=13, area_size=11, name_suffixes={"northGallery": f" (+{FLOOR1_Z:.3f})", "southVeranda": " (+0.340)"})


def _draw_panel_2f_and_treehouse(b: BlueprintBuilder) -> None:
    """Panel B: v10 2F L-shaped dual-suite plan, covered onsen, sky terraces & treehouse."""
    s2, p2 = 33.0, _make_projector(2425.0, 1085.0, 33.0)
    area_2f_in = sum(polygon_area(r["poly"]) for r in rooms("2F") if r["category"] in INDOOR_CATEGORIES)
    b.text(1826, 158, "B · 二层L型双套房、私汤及全通屋顶露台平面图  2F L-PLAN & TERRACE  (1:100)", size=20, fill="#8ad4ff", anchor="west", weight="bold")
    b.text(1826, 192, f"二层标高 +{FLOOR2_Z:.3f}m  |  L型二层室内 {area_2f_in:.1f} m² + 东西翼全通平顶大露台  |  树屋 +{TREEHOUSE_DECK_Z:.3f}m", size=14, fill="#a3c3e0", anchor="west", mono=True)

    _draw_plan_rooms(b, p2, "2F", terrace_dash="6,4")
    for x0, x1, y0, y1, fill, stroke, sw, dash in (
        (-12.55, -7.85, -4.28, -3.72, "#193c34", "#62c288", 1.4, None),
        (7.85, 12.55, -4.28, -3.72, "#193c34", "#62c288", 1.4, None),
        (-13.0, -10.0, 10.6, 14.5, "#133a4f", "#9bd0ff", 1.8, "5,4"),
        (-12.37, -10.68, 12.53, 13.92, "#0d4a5e", "#48d8ff", 2.0, None),
        (10.55, 11.85, 14.00, 17.42, "#1a4168", "#ffda75", 2.0, None),
        (10.30, 12.10, 17.40, 19.05, "#1a4168", "#ffda75", 1.8, None),
    ):
        _draw_world_rect(b, p2, x0, x1, y0, y1, fill=fill, stroke=stroke, sw=sw, dash=dash)

    _draw_plan_walls(b, p2, "2F", s2)
    b.line(*p2(0.0, 5.08), *p2(0.0, 7.20), stroke="#d9a66c", sw=3.6, dash="5,3")
    _draw_plan_doors(b, p2, "2F", s2)
    b.rect(*p2(-5.29, 10.62), 0.59 * s2, 1.0 * s2, fill="url(#hatch)", stroke="#ff8d4d", sw=1.8)
    b.rect(*p2(2.60, 14.40), 1.20 * s2, 3.60 * s2, fill="#0b1829", stroke="#e8c888", sw=1.6)
    b.rect(*p2(3.80, 14.40), 1.60 * s2, 1.55 * s2, fill="#0b1829", stroke="#e8c888", sw=1.6)

    tx, ty, _ = TREEHOUSE_POS
    for r_oct, fill, stroke, sw in ((3.15, "#143252", "#7dc8ff", 1.8), (2.10, "#19456b", "#ffffff", 2.2)):
        b.polygon([p2(tx + r_oct * math.cos(math.radians(i * 45 + 22.5)), ty + r_oct * math.sin(math.radians(i * 45 + 22.5))) for i in range(8)], fill=fill, stroke=stroke, sw=sw)
    b.circle(*p2(tx + 0.50, ty + 0.45), 0.50 * s2, fill="#3b2c20", stroke="#e8b878", sw=1.6)

    for pt, txt, sz, col_t, wt, rot in (
        ((-1.55, 8.95), "主卧隐私套房门", 10, "#ffd27d", "normal", None),
        ((-4.1, 10.0), "穿屋顶烟道", 10, "#ff9f66", "normal", None),
        ((3.55, 13.55), "L型楼梯井", 10, "#e8c888", "normal", None),
        ((-11.52, 13.22), "零距离带顶私汤", 11, "#7ee8ff", "bold", None),
        ((7.3, 15.8), "Door_Skybridge_2F (风雨连廊直通安全门)", 11, "#ffd27d", "bold", None),
        ((11.2, 15.7), "空中安全吊桥", 11, "#ffda75", "bold", -90),
        ((tx, ty + 3.85), f"东北树屋书房 (+{TREEHOUSE_DECK_Z:.3f}m)", 13, "#7ee8ff", "bold", None),
    ):
        b.text(*p2(*pt), txt, size=sz, fill=col_t, weight=wt, rot=rot)

    _draw_plan_room_labels(b, p2, "2F", name_size=11, area_size=10)
    b.dim_h(p2(-13.0, 0)[0], p2(13.0, 0)[0], 1266, "二层L型屋顶及U型大露台总宽 26000 mm", ext_y=1234)
    b.dim_v(2955, p2(0, 21.8)[1], p2(0, 14.0)[1], "吊桥+树屋 7800", ext_x=2905)
    b.dim_v(2955, p2(0, 14.0)[1], p2(0, -4.5)[1], "L型进深 18500", ext_x=2905)


def _draw_panel_site_plan(b: BlueprintBuilder) -> None:
    """Panel C: Site & landscape master plan (1:350)."""
    s3, p3 = 13.5, _make_projector(635.0, 1730.0, 13.5)
    b.text(78, 1358, "C · 场地总平面及园林安全规划图  SITE & LANDSCAPE MASTER PLAN  (1:350)", size=20, fill="#8ad4ff", anchor="west", weight="bold")
    b.rect(75, p3(0, -16.4)[1], 1095, 2120 - p3(0, -16.4)[1], fill="#0b354d", stroke="#3898c8", sw=1.5)

    for x, y, w, h, fill, stroke, sw, dash in (
        (-19.2, 24.5, 4.6, 23.5, "#1a2636", "#7d8ea3", 1.2, None), (-29.9, 17.4, 10.7, 8.8, "#1d2f42", "#9ab8d8", 1.4, None),
        (-29.0, 17.1, 8.0, 8.3, "none", "#ffda75", 1.8, "4,3"), (-21.05, 13.95, 6.8, 2.5, "#1d3d5c", "#8ce0ff", 1.2, None),
        (-1.5, -15.2, 3.0, 8.2, "#4f3926", "#e8be86", 1.4, None), (-2.6, -23.4, 5.2, 3.6, "#4f3926", "#e8be86", 1.4, None),
        (16.0, 11.4, 4.8, 7.2, "#253b45", "#cce6e2", 1.6, None), (20.4, 3.4, 4.4, 4.2, "#3e3325", "#c99cf5", 1.6, None),
    ):
        b.rect(*p3(x, y), w * s3, h * s3, fill=fill, stroke=stroke, sw=sw, dash=dash)

    art_pts, fence_pts = [], []
    for si in range(48):
        ang = (si / 48.0) * 2.0 * math.pi
        art_pts.append(p3(*art_lake_point(ang, 5.7, 7.1)))
        fx_raw, fy_f = art_lake_point(ang, 6.22, 7.56)
        fence_pts.append(p3(max(-29.0, min(-16.12, fx_raw)), fy_f))
    b.polygon(art_pts, fill="#0e4f66", stroke="#52d6ff", sw=2.0)
    b.polygon(fence_pts, fill="none", stroke="#ff8f5e", sw=2.0, dash="6,3")

    px_pav, py_pav, _ = PAVILION_POS
    b.circle(*p3(px_pav, py_pav), 2.8 * s3, fill="#70231e", stroke="#ff826e", sw=1.8)
    b.polygon([p3(px, py) for px, py in LEVELS["1F"]["envelope"]], fill="#193b5c", stroke="#e8f3ff", sw=2.0)
    bfx, bfy, _ = BAMBOO_FOUNTAIN_POS
    b.circle(*p3(bfx, bfy), 0.7 * s3, fill="#195c68", stroke="#7ce8ff", sw=1.5)

    for pt, txt, sz, col_t, wt in (
        ((15.5, -21.2), f"南侧 262m 天然大湖 WATER_NATURAL ({NAT_LAKE_Z:.3f}m)", 13, "#6ee0ff", "bold"),
        ((-16.9, 23.2), "往67m深林北路口/景石碑 ↑", 11, "#9bd0ff", "normal"),
        ((-25.0, 19.3), "后柱悬挑车棚(东侧零立柱)", 12, "#ffda75", "normal"),
        ((-17.6, 15.2), "跨车道雨棚 H=3.16m", 11, "#8ce0ff", "normal"),
        ((px_pav, py_pav), "飞檐红亭", 12, "#ffd6ce", "bold"),
        ((px_pav, -15.4), "滨水防坠安全围栏 H=1.05m", 12, "#ff9f76", "bold"),
        ((0.0, 10.6), "主合院别墅 (4室4卫)", 13, "#ffffff", "bold"),
        ((0.0, 0.0), "中心水景庭院", 12, "#9bd0ff", "normal"),
        ((0.0, -25.2), "亲水栈台 + 小舟", 11, "#ffdca8", "normal"),
        ((-10.8, -12.6), "西南观景长椅", 11, "#cce8ff", "normal"),
        ((18.4, 7.8), "东林苔石\n枯山水", 12, "#e6fffa", "bold"),
        ((22.6, 1.3), "东林紫藤茶亭", 11, "#d9b5ff", "bold"),
        ((bfx, 3.6), "惊鹿竹泉", 10, "#7ce8ff", "normal"),
    ):
        b.text(*p3(*pt), txt, size=sz, fill=col_t, weight=wt)

    b.circle(1125, 1410, 32, fill="#112945", stroke="#7dc8ff", sw=1.8)
    b.polygon([(1125, 1384), (1113, 1416), (1125, 1408), (1137, 1416)], fill="#ffda75", stroke="none")
    b.text(1125, 1432, "N", size=14, fill="#ffffff", weight="bold")


def _draw_panel_south_elevation(b: BlueprintBuilder) -> None:
    """Panel D: v10 South elevation showing staggered 3-tier Aman pitched roofs."""
    s4, p4 = 27.0, _make_projector(1640.0, 2005.0, 27.0)
    b.text(1236, 1358, "D · 南向建筑立面及v10「错落重檐 / 三方案屋顶」标高图  SOUTH ELEVATION", size=19, fill="#8ad4ff", anchor="west", weight="bold")

    win_head_1f_world = FLOOR1_Z + WINDOW_HEAD_1F_Z
    b.line(*p4(-15.5, 0.0), *p4(15.5, 0.0), stroke="#62b578", sw=2.2)
    for datum_z, stroke_col, dash in (
        (FLOOR1_Z, "#3c6b96", "6,4"), (win_head_1f_world, "#45d6ff", "4,4"),
        (FLOOR2_Z, "#3c6b96", "6,4"), (TOP2_Z, "#3c6b96", "6,4"), (MAIN_RIDGE_Z, "#3c6b96", "6,4"),
    ):
        b.line(*p4(-15.5, datum_z), *p4(15.5, datum_z), stroke=stroke_col, sw=1.0, dash=dash)

    for wx0, wx1, hz0, hz1 in ((-13.0, -7.4, 0.36, 3.85), (7.4, 13.0, 0.36, 3.85), (-7.4, 7.4, 0.36, 3.85), (-10.0, 11.6, 4.05, 7.25)):
        _draw_world_rect(b, p4, wx0, wx1, hz0, hz1, fill="#163554", stroke="#dcecff", sw=2.0)

    b.rect(*p4(-13.14, 4.10), 26.28 * s4, 0.25 * s4, fill="#244a70", stroke="#ffda75", sw=1.8)
    b.rect(*p4(-12.96, 5.15), 25.92 * s4, 1.06 * s4, fill="#235e78", stroke="#7ce8ff", sw=1.4, opacity=0.45)
    for pts, fill, stroke, sw in (
        ([(-14.0, 7.25), (-4.6, 7.25), (-5.5, 8.37), (-13.1, 8.37)], "#1c2734", "#7dc8ff", 1.6),
        ([(5.8, 7.25), (13.7, 7.25), (12.8, 8.37), (6.7, 8.37)], "#1c2734", "#7dc8ff", 1.6),
        ([(-6.75, 7.60), (7.95, 7.60), (6.80, 9.08), (-5.60, 9.08)], "#243344", "#ffda75", 2.0),
    ):
        b.polygon([p4(*pt) for pt in pts], fill=fill, stroke=stroke, sw=sw)
    for rx in range(-5, 7):
        b.line(*p4(rx * 1.1, 7.60), *p4(rx * 1.0, 9.08), stroke="#4f7496", sw=1.1)

    b.rect(*p4(-5.50, 10.15), 0.78 * s4, 2.90 * s4, fill="url(#hatch)", stroke="#ff8d4d", sw=2.2)
    b.text(*p4(-3.4, 9.95), "穿屋顶石材烟囱 +10.150 (高出屋脊 +1.0m)", size=13, fill="#ff9f66", anchor="west")
    for rx_c, rz_t, rz_b in ((-13.22, 3.89, 0.16), (13.22, 3.89, 0.16), (-6.48, 7.60, 4.20), (7.65, 7.60, 4.20)):
        b.line(*p4(rx_c, rz_t), *p4(rx_c, rz_b), stroke="#d99464", sw=2.2, dash="5,4")

    for zv, dy_off, zlbl in (
        (0.0, 11, "±0.000 地坪"), (FLOOR1_Z, -11, f"+{FLOOR1_Z:.3f} 一层"),
        (win_head_1f_world, 0, f"+{win_head_1f_world:.3f} 1F窗顶"), (FLOOR2_Z, 0, f"+{FLOOR2_Z:.3f} 平顶露台"),
        (TOP2_Z, 0, f"+{TOP2_Z:.3f} 东西翼檐"), (MAIN_RIDGE_Z, 0, f"+{MAIN_RIDGE_Z:.3f} 主屋脊"),
        (CHIMNEY_TOP_Z, 0, f"+{CHIMNEY_TOP_Z:.3f} 烟囱顶"),
    ):
        b.text(2030, p4(0, zv)[1] + dy_off, zlbl, size=13, fill="#9bd0ff", anchor="west", mono=True)


def _draw_panel_schedule_and_title(b: BlueprintBuilder) -> None:
    """Panel E: v10 Area schedule, engineering specs, and drawing title block."""
    proj_name, proj_sub, proj_ver = PROJECT_META["name"], PROJECT_META["subtitle"], PROJECT_META["version"]
    area_1f_in = sum(polygon_area(r["poly"]) for r in rooms("1F") if r["category"] in INDOOR_CATEGORIES)
    area_1f_veranda = polygon_area(room_by_id("southVeranda")["poly"])
    area_2f_in = sum(polygon_area(r["poly"]) for r in rooms("2F") if r["category"] in INDOOR_CATEGORIES)
    area_2f_terrace = sum(polygon_area(r["poly"]) for r in rooms("2F") if r["category"] == "terrace")
    area_wings_deck = polygon_area(room_by_id("westTerrace")["poly"]) + polygon_area(room_by_id("eastTerrace")["poly"])
    area_study = polygon_area(room_by_id("study")["poly"])
    area_master_zone = sum(polygon_area(room_by_id(rid)["poly"]) for rid in ("masterBed", "masterCloset", "bath4"))
    area_terrace_all = area_2f_terrace + area_1f_veranda
    area_total = area_1f_in + area_2f_in + area_terrace_all + TREEHOUSE_AREA_M2

    b.text(2248, 1358, "E · 建筑面积表、v10架构重构说明及图签", size=20, fill="#8ad4ff", anchor="west", weight="bold")
    b.rect(2248, 1390, 874, 240, fill="#10253f", stroke="#4d82b0", sw=1.4)
    rows = (
        ("空间分区", "包含房间 / 设施", "面积 (m²)"),
        ("一层室内总面积", "玄关/洗衣/厨餐/客厅/客房/长辈套/书房健身 + 走廊", f"{area_1f_in:.1f} m²"),
        ("二层L型室内面积", "独立主卧+8m衣帽+5件套主卫 / 观樱茶厅 / 东次卧套房", f"{area_2f_in:.1f} m²"),
        ("露台与风雨连廊", f"东西翼全通平顶大露台({area_wings_deck:.0f}m²) + 1F/2F连廊与南阳台", f"{area_terrace_all:.1f} m²"),
        ("东北古树树屋书房", "空中安全吊桥独占直连 · 极简书房 + 环绕观景台", f"{TREEHOUSE_AREA_M2:.1f} m²"),
        ("合院建筑总计规模", "4室4.5卫 · v10 L型二层双套房 + 四套整宅风格一键切换", f"{area_total:.1f} m²"),
    )
    for idx, (c1, c2, c3) in enumerate(rows):
        ry = 1412 + idx * 38
        if idx == 0:
            b.rect(2248, 1390, 874, 40, fill="#193b5c", stroke="#4d82b0", sw=1.2)
        else:
            b.line(2248, ry - 18, 3122, ry - 18, stroke="#294e73", sw=1.0)
        b.text(2264, ry, c1, size=14, fill="#ffffff" if idx in (0, 5) else "#d8e9fa", anchor="west", weight="bold" if idx in (0, 5) else "normal")
        b.text(2515, ry, c2, size=13, fill="#a3c3e0", anchor="west")
        b.text(3105, ry, c3, size=14, fill="#ffda75" if idx == 5 else "#7dc8ff", anchor="east", mono=True, weight="bold")

    b.text(2248, 1662, "v10 L型二层户型与三屋顶系统说明：", size=16, fill="#ffda75", anchor="west", weight="bold")
    notes = (
        "1. 2F L型核心重构：楼梯改至东北角 L 型折跑，彻底释放客厅 8.6m 无柱大跨度；1F 东厢走廊",
        f"   缩短至 5.9m，合成长辈大套房与{area_study:.1f}m²大书房，消除原1F过道过长与采光窄廊问题。",
        f"2. 100% 私密西翼主卧区({area_master_zone:.0f}m²)：X=0.0m 设通高隔墙+阳台格栅，集主卧、8m双排衣帽间+中岛、",
        "   五件套森林主卫与零距离带顶半露天私汤于一体，动线互不交叉。",
        "3. 中央观樱茶厅与东次卧套房：2F 正南落地推拉门直面 10.8m 晚樱与湖景；东次卧含独立",
        "   套卫与树屋风雨玄关，干爽直通空中吊桥安全门。",
        "4. 全通东西翼U型露台：保留东西两翼南端完整柚木露台（设落日酒廊与星空茶台/瑜伽区）；",
        "   同时支持Layer1三套屋顶造型一键切换（江南黛瓦 / 安缦错落重檐 / 极简现代平顶）。",
    )
    for ni, nline in enumerate(notes):
        b.text(2248, 1696 + ni * 27, nline, size=13, fill="#cde2f7", anchor="west")

    b.rect(2248, 1986, 874, 140, fill="#10253f", stroke="#6eb3e8", sw=1.8)
    b.line(2660, 1986, 2660, 2126, stroke="#4d82b0", sw=1.4)
    b.line(2248, 2056, 3122, 2056, stroke="#4d82b0", sw=1.4)
    b.text(2268, 2021, f"项目名称：{proj_name} · {proj_sub} {proj_ver}", size=18, fill="#ffffff", anchor="west", weight="bold")
    b.text(2268, 2091, "图纸内容：v10 一/二层L型平面 · 全通露台 · 立面", size=14, fill="#9bd0ff", anchor="west")
    b.text(2680, 2021, "主创设计：Antigravity Architectural AI", size=14, fill="#d8e9fa", anchor="west")
    b.text(2680, 2091, "图号：A-01  |  日期：2026-11-29  |  状态：v10定稿", size=14, fill="#ffda75", anchor="west", mono=True)


def build_blueprint_svg() -> str:
    """Build the complete CAD construction blueprint SVG string from `scene_spec` SSOT."""
    b = BlueprintBuilder(3200, 2200)
    proj_name, proj_ver, proj_scheme = PROJECT_META["name"], PROJECT_META["version"], PROJECT_META["scheme"]
    b.rect(24, 24, 3152, 2152, stroke="#6eb3e8", sw=3)
    b.rect(34, 34, 3132, 2132, stroke="#3c6b96", sw=1.5)
    b.rect(34, 34, 3132, 74, fill="#10253f", stroke="#4d82b0", sw=1.5)
    b.text(72, 71, f"{proj_name} {proj_ver} · 4室4.5卫L型二层山居合院 建筑与园林全套施工总图（{proj_scheme}）", size=28, fill="#ffffff", anchor="west", weight="bold")
    b.text(3120, 71, f"比例 SCALE: 1:100 / 1:350 | 单位 UNIT: mm / m | 阶段: {proj_ver} 施工详图", size=18, fill="#9bd0ff", anchor="east", mono=True)

    for rx, ry, rw, rh in ((52, 128, 1730, 1180), (1802, 128, 1346, 1180), (52, 1328, 1140, 818), (1212, 1328, 990, 818), (2222, 1328, 926, 818)):
        b.rect(rx, ry, rw, rh, fill="#0d2038", stroke="#38648c", sw=1.6)
    for fn in (_draw_panel_1f_plan, _draw_panel_2f_and_treehouse, _draw_panel_site_plan, _draw_panel_south_elevation, _draw_panel_schedule_and_title):
        fn(b)
    return b.to_svg()


def generate():
    svg_text = build_blueprint_svg()
    for p in (OUT_SVG, WEB_SVG):
        os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(OUT_SVG, "w", encoding="utf-8") as f:
        f.write(svg_text)
    shutil.copy2(OUT_SVG, WEB_SVG)
    print(f"Wrote vector blueprint SVG: {OUT_SVG} & {WEB_SVG}")

    chrome_bin = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    if os.path.exists(chrome_bin):
        html_wrap = os.path.join(os.path.dirname(OUT_PNG), "_bp_render.html")
        with open(html_wrap, "w", encoding="utf-8") as hf:
            hf.write(f'<!DOCTYPE html><html><body style="margin:0;padding:0;background:#0c1b2e;overflow:hidden;"><img src="file://{OUT_SVG}" style="width:3200px;height:2200px;display:block;"/></body></html>')
        subprocess.run([chrome_bin, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1", "--window-size=3200,2200", f"--screenshot={OUT_PNG}", f"file://{html_wrap}"], capture_output=True, text=True)
        if os.path.exists(html_wrap):
            os.remove(html_wrap)
        if os.path.exists(OUT_PNG):
            print(f"Rendered full-frame 3200x2200 blueprint PNG: {OUT_PNG}")
            return

    subprocess.run(["qlmanage", "-t", "-s", "3200", "-o", os.path.dirname(OUT_PNG), OUT_SVG], capture_output=True, text=True)
    if os.path.exists(OUT_SVG + ".png"):
        os.replace(OUT_SVG + ".png", OUT_PNG)
        print(f"Rendered high-res blueprint PNG: {OUT_PNG}")


if __name__ == "__main__":
    generate()
