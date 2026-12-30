import { ELEVATIONS, FLOOR_PLAN, blenderToThree } from './sceneContract.js';

const SVG_SCALE = 18;
const BOUNDS_PAD = 0.8;

export const PLAN_LEVELS = Object.freeze(FLOOR_PLAN.levels);

const resolveScalar = (ref) => (typeof ref === 'number' ? ref : Number(ELEVATIONS[ref]));
export const roomsForLevel = (level) => FLOOR_PLAN.rooms.filter((r) => r.level === level);
export const wallsForLevel = (level) => FLOOR_PLAN.walls.filter((w) => w.level === level);
export const doorsForLevel = (level) => FLOOR_PLAN.doors.filter((d) => d.level === level);
export const roomById = (id) => FLOOR_PLAN.rooms.find((r) => r.id === id) || null;

export function polygonArea(poly) {
  let total = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i];
    const [x1, y1] = poly[(i + 1) % poly.length];
    total += x0 * y1 - x1 * y0;
  }
  return Math.abs(total) * 0.5;
}

function bboxOf(points, pad = 0) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of points) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  if (!Number.isFinite(minX)) return { minX: 0, minY: 0, maxX: 1, maxY: 1, width: 1, height: 1, cx: 0.5, cy: 0.5 };
  minX -= pad; minY -= pad; maxX += pad; maxY += pad;
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY, cx: 0.5 * (minX + maxX), cy: 0.5 * (minY + maxY) };
}

export const roomBBox = (room) => bboxOf(room.poly);

export function planBounds(level) {
  const pts = [];
  for (const r of roomsForLevel(level)) pts.push(...r.poly);
  for (const w of wallsForLevel(level)) pts.push(w.from, w.to);
  const { minX, minY, maxX, maxY, width, height } = bboxOf(pts, BOUNDS_PAD);
  return { minX, minY, maxX, maxY, width, height };
}

const wallLength = (w) => Math.hypot(w.to[0] - w.from[0], w.to[1] - w.from[1]);

function wallThickness(w) {
  const overrides = PLAN_LEVELS[w.level]?.kindThickness || {};
  return w.kind in overrides ? Number(overrides[w.kind]) : resolveScalar(FLOOR_PLAN.wallKinds[w.kind].thickness);
}

function wallPointAt(w, u) {
  const len = wallLength(w);
  const t = len > 1e-9 ? u / len : 0;
  return [w.from[0] + (w.to[0] - w.from[0]) * t, w.from[1] + (w.to[1] - w.from[1]) * t];
}

function wallSolidSegments(w) {
  const len = wallLength(w);
  const ops = [...(w.openings || [])].sort((a, b) => a.u0 - b.u0);
  const segs = [];
  let cursor = 0;
  for (const op of ops) {
    const u0 = Math.max(0, Math.min(len, op.u0));
    const u1 = Math.max(u0, Math.min(len, op.u1));
    if (u0 - cursor > 1e-4) segs.push([cursor, u0]);
    cursor = Math.max(cursor, u1);
  }
  if (len - cursor > 1e-4) segs.push([cursor, len]);
  return segs;
}

export function planToSvg(level) {
  const bounds = planBounds(level);
  const width = bounds.width * SVG_SCALE;
  const height = bounds.height * SVG_SCALE;
  const proj = (wx, wy) => [(wx - bounds.minX) * SVG_SCALE, (bounds.maxY - wy) * SVG_SCALE];

  const rooms = roomsForLevel(level).map((r) => {
    const bbox = roomBBox(r);
    const [labelX, labelY] = proj(r.labelAt[0], r.labelAt[1]);
    return {
      id: r.id, name: r.name, category: r.category, area: polygonArea(r.poly),
      points: r.poly.map(([px, py]) => proj(px, py).map((v) => v.toFixed(1)).join(',')).join(' '),
      labelX, labelY, compact: bbox.width < 2.2 || bbox.height < 2.1,
    };
  });

  const walls = [];
  const openings = [];
  for (const w of wallsForLevel(level)) {
    const strokeWidth = Math.max(2, wallThickness(w) * SVG_SCALE);
    for (const [ua, ub] of wallSolidSegments(w)) {
      const [x1, y1] = proj(...wallPointAt(w, ua));
      const [x2, y2] = proj(...wallPointAt(w, ub));
      walls.push({ id: w.id, kind: w.kind, x1, y1, x2, y2, strokeWidth });
    }
    for (const op of w.openings || []) {
      if (op.type !== 'window') continue;
      const [x1, y1] = proj(...wallPointAt(w, op.u0));
      const [x2, y2] = proj(...wallPointAt(w, op.u1));
      openings.push({ type: op.type, x1, y1, x2, y2 });
    }
  }

  const doors = doorsForLevel(level).map((d) => {
    const [hx, hy] = proj(d.hinge[0], d.hinge[1]);
    if (d.kind === 'swing') {
      const r = d.width * SVG_SCALE;
      const a0 = (-d.rotZ * Math.PI) / 180;
      const a1 = (-(d.rotZ + (d.openDeg || 0)) * Math.PI) / 180;
      const sx = hx + r * Math.cos(a0), sy = hy + r * Math.sin(a0);
      const lx = hx + r * Math.cos(a1), ly = hy + r * Math.sin(a1);
      const sweep = (d.openDeg || 0) > 0 ? 0 : 1;
      const arcPath = `M ${sx.toFixed(1)} ${sy.toFixed(1)} A ${r.toFixed(1)} ${r.toFixed(1)} 0 0 ${sweep} ${lx.toFixed(1)} ${ly.toFixed(1)}`;
      return { id: d.id, kind: 'swing', x1: hx, y1: hy, x2: lx, y2: ly, arcPath };
    }
    const rad = (d.rotZ * Math.PI) / 180;
    const [ex, ey] = proj(d.hinge[0] + d.width * Math.cos(rad), d.hinge[1] + d.width * Math.sin(rad));
    return { id: d.id, kind: 'slide', x1: hx, y1: hy, x2: ex, y2: ey, arcPath: null };
  });

  return { level, viewBox: `0 0 ${width.toFixed(1)} ${height.toFixed(1)}`, width, height, rooms, walls, openings, doors };
}

export function roomCameraPose(room) {
  const floorZ = resolveScalar(PLAN_LEVELS[room.level].floorZ);
  const bbox = roomBBox(room);
  const target = blenderToThree([bbox.cx, bbox.cy, floorZ]);
  const h = Math.min(40, Math.max(7, Math.max(bbox.width, bbox.height) * 1.9));
  return { pos: [target[0] + 0.3, target[1] + h, target[2] + 0.3], target };
}

/** Inverse of `blenderToThree`: Three.js Y-up `[tx, ty, tz]` -> Blender Z-up `[bx, by, bz]`. */
export const threeToBlender = ([tx, ty, tz]) => [tx, -tz, ty];

/** Ray-casting point-in-polygon check in 2D Blender XY coordinates. */
export function pointInPolygon(x, y, poly) {
  if (!Array.isArray(poly) || poly.length < 3) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const intersects = (yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-12) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

const FLOOR2_DETECT_Z = resolveScalar(PLAN_LEVELS['2F'].floorZ) - 0.5;

/**
 * Project a Three.js camera world position + forward direction onto a 1F/2F floorplan SVG.
 * Returns `{ level, detectedLevel, svgX, svgY, headingDeg, inBounds, roomId, roomName }`.
 */
export function projectCameraToPlan(posThree, dirThree = [0, 0, -1], level = null) {
  const [bx, by, bz] = threeToBlender(posThree);
  const detectedLevel = bz >= FLOOR2_DETECT_Z ? '2F' : '1F';
  const targetLevel = level && level in PLAN_LEVELS ? level : detectedLevel;
  const bounds = planBounds(targetLevel);
  const svgX = (bx - bounds.minX) * SVG_SCALE;
  const svgY = (bounds.maxY - by) * SVG_SCALE;
  const inBounds = bx >= bounds.minX && bx <= bounds.maxX && by >= bounds.minY && by <= bounds.maxY;
  // Three.js (dx, dz) maps directly to SVG (+dx, +dz) since by = -tz and svgY = (maxY - by) * S.
  const headingDeg = (Math.atan2(dirThree[2] || 0, dirThree[0] || 0) * 180) / Math.PI;
  const hitRoom = roomsForLevel(targetLevel).find((r) => pointInPolygon(bx, by, r.poly)) || null;
  return {
    level: targetLevel,
    detectedLevel,
    svgX,
    svgY,
    headingDeg,
    inBounds,
    roomId: hitRoom?.id || null,
    roomName: hitRoom?.name || null,
  };
}
