import * as THREE from 'three';

/**
 * Sunfall 2B · 枕头几何的 UV 迁移工具
 *
 * 从源盒体几何的六个轴对面（±x ±y ±z）提取平面 UV 仿射映射 `uv = M · [s, t, 1]` 与该平面的
 * 局部空间范围 `stBounds` / 图集范围 `bounds`。
 *
 * 关键点：用三角形几何面法线（而非平滑顶点法线）识别主平面——Blender 的倒角盒体启用了平滑着色，
 * 主平面四角顶点的平滑法线会被邻接倒角拉低到 < 0.9，若按顶点法线筛选会返回空映射并退化到最近邻，
 * 导致枕头表面跨光图图块插值出等高线。同时按最大面积三角形的 UV 邻域收敛到单一 UV 岛，确保
 * UV1 迁移严格落在该面图块内。
 */

function solve3(A, b) {
  const d = (m) => m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]);
  const det = d(A);
  if (Math.abs(det) < 1e-12) return null;
  const rep = (col) => A.map((v, i) => (i % 3 === col ? b[Math.floor(i / 3)] : v));
  return [d(rep(0)) / det, d(rep(1)) / det, d(rep(2)) / det];
}

/** 最小二乘拟合 `out = M · [s, t, 1]`（s/t 为切平面坐标，out 为 uv 两分量）。 */
function fitAffine(points) {
  if (points.length < 3) return null;
  const ATA = new Array(9).fill(0);
  const ATu = [0, 0, 0];
  const ATv = [0, 0, 0];
  for (const [s, t, u, v] of points) {
    const row = [s, t, 1];
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) ATA[i * 3 + j] += row[i] * row[j];
      ATu[i] += row[i] * u;
      ATv[i] += row[i] * v;
    }
  }
  const mu = solve3(ATA, ATu);
  const mv = solve3(ATA, ATv);
  return mu && mv ? { mu, mv } : null;
}

function collectFaceTriangles(pos, attr, idx, count, axis, sign, threshold) {
  const tris = [];
  const triCount = Math.floor(count / 3);
  for (let t = 0; t < triCount; t++) {
    const i0 = idx ? idx.getX(t * 3) : t * 3;
    const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
    const ax = pos.getX(i1) - pos.getX(i0);
    const ay = pos.getY(i1) - pos.getY(i0);
    const az = pos.getZ(i1) - pos.getZ(i0);
    const bx = pos.getX(i2) - pos.getX(i0);
    const by = pos.getY(i2) - pos.getY(i0);
    const bz = pos.getZ(i2) - pos.getZ(i0);
    const nx = ay * bz - az * by;
    const ny = az * bx - ax * bz;
    const nz = ax * by - ay * bx;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-10) continue;
    const comp = axis === 0 ? nx : axis === 1 ? ny : nz;
    if ((comp / len) * sign < threshold) continue;
    const uc = (attr.getX(i0) + attr.getX(i1) + attr.getX(i2)) / 3;
    const vc = (attr.getY(i0) + attr.getY(i1) + attr.getY(i2)) / 3;
    tris.push({ area: len * 0.5, verts: [i0, i1, i2], uc, vc });
  }
  return tris;
}

/**
 * 从源盒体几何提取六个轴对面（±x ±y ±z）的平面 uv 映射。
 * 返回 6 项：index = axis*2 + (sign>0?0:1)，每项 { mu, mv, bounds, stBounds } 或 null；
 * `bounds` = [minU, minV, maxU, maxV]，`stBounds` = [minS, minT, maxS, maxT]。
 */
export function extractFaceMaps(sourceGeometry, attrName = 'uv', normalThreshold = 0.95) {
  const pos = sourceGeometry.getAttribute('position');
  const attr = sourceGeometry.getAttribute(attrName);
  if (!pos || !attr) return null;
  const idx = sourceGeometry.getIndex();
  const count = idx ? idx.count : pos.count;
  const uvClusterLimit = attrName === 'uv1' ? 0.12 : 4.0;
  const maps = new Array(6).fill(null);

  for (let axis = 0; axis < 3; axis++) {
    const s0 = (axis + 1) % 3;
    const s1 = (axis + 2) % 3;
    for (const sign of [1, -1]) {
      let tris = collectFaceTriangles(pos, attr, idx, count, axis, sign, normalThreshold);
      if (!tris.length) tris = collectFaceTriangles(pos, attr, idx, count, axis, sign, 0.78);
      if (!tris.length) continue;

      let anchor = tris[0];
      for (let k = 1; k < tris.length; k++) {
        if (tris[k].area > anchor.area) anchor = tris[k];
      }

      const seen = new Set();
      const pts = [];
      const bounds = [Infinity, Infinity, -Infinity, -Infinity];
      const stBounds = [Infinity, Infinity, -Infinity, -Infinity];
      for (const tri of tris) {
        if (Math.hypot(tri.uc - anchor.uc, tri.vc - anchor.vc) > uvClusterLimit) continue;
        for (const vi of tri.verts) {
          if (seen.has(vi)) continue;
          seen.add(vi);
          const s = pos.getComponent(vi, s0);
          const t = pos.getComponent(vi, s1);
          const u = attr.getComponent(vi, 0);
          const v = attr.getComponent(vi, 1);
          pts.push([s, t, u, v]);
          bounds[0] = Math.min(bounds[0], u);
          bounds[1] = Math.min(bounds[1], v);
          bounds[2] = Math.max(bounds[2], u);
          bounds[3] = Math.max(bounds[3], v);
          stBounds[0] = Math.min(stBounds[0], s);
          stBounds[1] = Math.min(stBounds[1], t);
          stBounds[2] = Math.max(stBounds[2], s);
          stBounds[3] = Math.max(stBounds[3], t);
        }
      }
      const fit = fitAffine(pts);
      maps[axis * 2 + (sign > 0 ? 0 : 1)] = fit ? { ...fit, bounds, stBounds } : null;
    }
  }
  return maps;
}

export function applyFaceMaps(maps, px, py, pz, axis, sign, clampTexel = 0) {
  const map = maps[axis * 2 + (sign > 0 ? 0 : 1)];
  if (!map) return null;
  const s0 = (axis + 1) % 3;
  const s1 = (axis + 2) % 3;
  const p = [px, py, pz];
  const s = p[s0];
  const t = p[s1];
  let u = map.mu[0] * s + map.mu[1] * t + map.mu[2];
  let v = map.mv[0] * s + map.mv[1] * t + map.mv[2];
  if (clampTexel > 0) {
    u = Math.min(Math.max(u, map.bounds[0] + clampTexel), map.bounds[2] - clampTexel);
    v = Math.min(Math.max(v, map.bounds[1] + clampTexel), map.bounds[3] - clampTexel);
  }
  return [u, v];
}

/**
 * 把枕头半球上的局部切平面坐标 (s, t) 线性压缩到源平面的 `stBounds`（向内留出 `insetUv` 纹素
 * 边距），再过仿射矩阵算出 UV1。即使该面在光图图集里旋转了 90° 或任意角度，所有顶点也严格落在
 * 源平面的单一 UV1 平行四边形内部，绝不越界读到邻近图块。
 */
export function applyFaceMapSqueezed(maps, px, py, pz, axis, sign, rawStExt, insetUv = 0) {
  const map = maps[axis * 2 + (sign > 0 ? 0 : 1)];
  if (!map) return null;
  const s0 = (axis + 1) % 3;
  const s1 = (axis + 2) % 3;
  const p = [px, py, pz];
  const spanS = Math.max(map.stBounds[2] - map.stBounds[0], 1e-6);
  const spanT = Math.max(map.stBounds[3] - map.stBounds[1], 1e-6);
  const dUvDs = Math.hypot(map.mu[0], map.mv[0]);
  const dUvDt = Math.hypot(map.mu[1], map.mv[1]);
  const padS = insetUv > 0 ? Math.min(spanS * 0.2, insetUv / Math.max(dUvDs, 1e-6)) : 0;
  const padT = insetUv > 0 ? Math.min(spanT * 0.2, insetUv / Math.max(dUvDt, 1e-6)) : 0;
  const ns = (p[s0] - rawStExt[0]) / Math.max(rawStExt[2] - rawStExt[0], 1e-6);
  const nt = (p[s1] - rawStExt[1]) / Math.max(rawStExt[3] - rawStExt[1], 1e-6);
  const s = map.stBounds[0] + padS + Math.min(Math.max(ns, 0), 1) * (spanS - 2 * padS);
  const t = map.stBounds[1] + padT + Math.min(Math.max(nt, 0), 1) * (spanT - 2 * padT);
  return [
    map.mu[0] * s + map.mu[1] * t + map.mu[2],
    map.mv[0] * s + map.mv[1] * t + map.mv[2],
  ];
}

export function nearestSourceUv(sourceGeometry, attrName, px, py, pz) {
  const pos = sourceGeometry.getAttribute('position');
  const attr = sourceGeometry.getAttribute(attrName);
  if (!pos || !attr) return [0, 0];
  let best = Infinity;
  let bu = 0;
  let bv = 0;
  for (let i = 0; i < pos.count; i++) {
    const dx = pos.getX(i) - px;
    const dy = pos.getY(i) - py;
    const dz = pos.getZ(i) - pz;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < best) {
      best = d2;
      bu = attr.getX(i);
      bv = attr.getY(i);
    }
  }
  return [bu, bv];
}
