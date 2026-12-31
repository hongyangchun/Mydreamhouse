import * as THREE from 'three';
import { applyBoxUv } from './livingProps.js';
import { buildPillowGeometry, SOFT_FURNISHING_PROFILES } from './softFurnishing.js';

/**
 * Phase 4A · 高精家具程序化几何库（实木倒角、曲木弧背椅、抽屉书桌、拼板餐桌）
 *
 * 所有几何体统一补齐 box UV0 与继承自原 GLB 节点的常量 UV1，无缝接入 S3 光图管线。
 */

/** Build a chamfered / soft-beveled rectangular timber slab using ExtrudeGeometry. */
export function buildChamferedBox(sx, sy, sz, bevel = 0.008, uv1 = [0.5, 0.5], uvScale = 0.65) {
  const b = Math.min(bevel, sx * 0.22, sy * 0.35, sz * 0.22);
  const w = Math.max(0.004, sx - b * 2);
  const d = Math.max(0.004, sz - b * 2);
  const r = Math.min(b * 1.4, w * 0.35, d * 0.35);
  const hw = w * 0.5;
  const hd = d * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
  shape.lineTo(hw, hd - r);
  shape.quadraticCurveTo(hw, hd, hw - r, hd);
  shape.lineTo(-hw + r, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
  shape.lineTo(-hw, -hd + r);
  shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);

  const depth = Math.max(0.002, sy - b * 2);
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: 2,
    curveSegments: 6,
  });
  geom.rotateX(-Math.PI / 2);
  geom.translate(0, -depth * 0.5, 0);
  geom.computeVertexNormals();
  return applyBoxUv(geom, uv1, uvScale);
}

/** Tapered cylindrical timber leg oriented along local Y, with optional slight splay transform. */
export function buildTaperedLeg(rTop, rBot, height, uv1 = [0.5, 0.5], radialSegs = 12) {
  const geom = new THREE.CylinderGeometry(rTop, rBot, height, radialSegs);
  geom.computeVertexNormals();
  return applyBoxUv(geom, uv1, 0.9);
}

/** Steam-bent curved ergonomic wooden backrest crest rail (local chair frame: seat faces +Z). */
export function buildCurvedBackRail(width = 0.48, radius = 0.028, depthCurve = 0.12, uv1 = [0.5, 0.5]) {
  const hw = width * 0.5;
  const pts = [];
  const segs = 14;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const u = (t - 0.5) * 2.0; // -1..+1
    const x = Math.sin(u * 1.18) * hw * 1.06;
    const z = -depthCurve * (1.0 - u * u * 0.88);
    const y = 0.018 * (1.0 - u * u) - Math.abs(u) * 0.014;
    pts.push(new THREE.Vector3(x, y, z));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const geom = new THREE.TubeGeometry(curve, 22, radius, 10, false);
  // Flatten tube slightly vertically so it reads like a sculpted ribbon backrest
  geom.scale(1.0, 1.55, 0.62);
  geom.computeVertexNormals();
  return applyBoxUv(geom, uv1, 1.1);
}

/** Build a complete sculpted solid-walnut curved-back chair (group in local coords facing +Z). */
export function buildCurvedChairParts({
  prefix,
  seatCenter,
  floorY,
  facingAngle,
  woodMat,
  seatMat,
  uv1,
  atlasId,
  seatWidth = 0.45,
  seatDepth = 0.43,
  scale = 1.0,
}) {
  const parts = [];
  const seatY = seatCenter.y;
  const legH = Math.max(0.32, seatY - 0.03 - floorY);
  const rotM = new THREE.Matrix4().makeRotationY(facingAngle);
  const posV = new THREE.Vector3();

  function addPart(suffix, geom, mat, lx, ly, lz, rx = 0, ry = 0, rz = 0) {
    const mesh = new THREE.Mesh(geom, mat);
    mesh.name = `${prefix}_${suffix}`;
    posV.set(lx * scale, ly * scale, lz * scale).applyMatrix4(rotM);
    mesh.position.set(seatCenter.x + posV.x, floorY + posV.y, seatCenter.z + posV.z);
    mesh.rotation.set(rx, ry, rz);
    mesh.rotation.order = 'YXZ';
    // Apply chair yaw cleanly via quaternion composition
    const qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), facingAngle);
    const qLoc = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'XYZ'));
    mesh.quaternion.copy(qYaw).multiply(qLoc);
    if (atlasId) mesh.userData.lightmap_atlas = atlasId;
    parts.push(mesh);
    return mesh;
  }

  const sW = seatWidth;
  const sD = seatDepth;
  const frameY = legH;

  // 1. Chamfered solid-wood seat apron frame
  addPart('SeatFrame', buildChamferedBox(sW * 0.96, 0.038, sD * 0.94, 0.008, uv1), woodMat, 0, frameY, 0);

  // 2. Soft contoured upholstered seat cushion (pillow geometry with subtle piping bevel)
  const cushGeom = buildPillowGeometry({
    size: [sW * 0.92, 0.056, sD * 0.90],
    profile: SOFT_FURNISHING_PROFILES.seatCushion,
    seed: prefix.length * 17 + 5,
    uv1Constant: uv1,
    slices: 24,
    stacks: 10,
  });
  addPart('Cushion', cushGeom, seatMat, 0, frameY + 0.034, 0.005);

  // 3. Four tapered splayed solid-walnut legs
  const lxOff = sW * 0.42;
  const lzF = sD * 0.40;
  const lzB = -sD * 0.41;
  const legGeom = buildTaperedLeg(0.019, 0.012, legH + 0.01, uv1, 10);
  addPart('LegFL', legGeom.clone(), woodMat, -lxOff, legH * 0.5, lzF, 0.055, 0, -0.05);
  addPart('LegFR', legGeom.clone(), woodMat, lxOff, legH * 0.5, lzF, 0.055, 0, 0.05);
  addPart('LegBL', legGeom.clone(), woodMat, -lxOff, legH * 0.5, lzB, -0.06, 0, -0.04);
  addPart('LegBR', legGeom.clone(), woodMat, lxOff, legH * 0.5, lzB, -0.06, 0, 0.04);
  legGeom.dispose();

  // 4. Side & cross stretcher rails for structural authenticity
  const sideStr = buildTaperedLeg(0.009, 0.009, sD * 0.78, uv1, 8);
  addPart('StretcherL', sideStr.clone(), woodMat, -lxOff, legH * 0.34, 0, Math.PI * 0.5, 0, 0);
  addPart('StretcherR', sideStr.clone(), woodMat, lxOff, legH * 0.34, 0, Math.PI * 0.5, 0, 0);
  sideStr.dispose();
  const crossStr = buildTaperedLeg(0.009, 0.009, sW * 0.82, uv1, 8);
  addPart('StretcherMid', crossStr, woodMat, 0, legH * 0.34, -0.02, 0, 0, Math.PI * 0.5);

  // 5. Rear curved stiles rising into the steam-bent curved crest rail
  const backH = 0.36;
  const stileGeom = buildTaperedLeg(0.013, 0.017, backH, uv1, 10);
  addPart('StileL', stileGeom.clone(), woodMat, -sW * 0.41, frameY + backH * 0.48, lzB - 0.025, -0.14, 0, 0.03);
  addPart('StileR', stileGeom.clone(), woodMat, sW * 0.41, frameY + backH * 0.48, lzB - 0.025, -0.14, 0, -0.03);
  stileGeom.dispose();

  // 3 graceful vertical back spindles
  const spindleGeom = buildTaperedLeg(0.0075, 0.0095, backH * 0.88, uv1, 8);
  for (const [k, sx] of [[-1, -0.10], [0, 0.0], [1, 0.10]]) {
    const zArc = lzB - 0.038 - (k === 0 ? 0.014 : 0.004);
    addPart(`Spindle_${k + 1}`, spindleGeom.clone(), woodMat, sx, frameY + backH * 0.46, zArc, -0.15, 0, 0);
  }
  spindleGeom.dispose();

  // Steam-bent curved walnut backrest crest rail wrapping slightly around sides
  addPart(
    'CurvedBack',
    buildCurvedBackRail(sW * 1.04, 0.022, 0.11, uv1),
    woodMat,
    0,
    frameY + backH - 0.01,
    lzB + 0.045,
    -0.12,
    0,
    0
  );

  return parts;
}

/**
 * Build a crafted solid-walnut study desk with beveled top, solid apron frame,
 * two recessed drawers with antique brass pulls, and splayed tapered wood legs + stretcher.
 * Local frame: long axis along Z (`length`), depth along X (`depth`), user sits on +X side.
 */
export function buildCraftedDeskParts({
  prefix,
  center,
  topY,
  floorY,
  depth = 0.64,
  length = 1.42,
  woodMat,
  drawerMat,
  brassMat,
  uv1,
  atlasId,
}) {
  const parts = [];
  const topThick = 0.038;
  const apronH = 0.095;
  const apronY = topY - topThick - apronH * 0.5 + 0.004;
  const legH = topY - topThick - floorY;

  function add(suffix, geom, mat, lx, ly, lz, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Mesh(geom, mat);
    m.name = `${prefix}_${suffix}`;
    m.position.set(center.x + lx, ly, center.z + lz);
    m.rotation.set(rx, ry, rz);
    if (atlasId) m.userData.lightmap_atlas = atlasId;
    parts.push(m);
    return m;
  }

  // 1. Single beveled solid-walnut desktop slab (clean rounded edges, zero wide split gap)
  add('TopPlank_Main', buildChamferedBox(depth, topThick, length, 0.008, uv1, 0.8), woodMat, 0, topY - topThick * 0.5, 0);

  // 2. Solid wood apron box under desktop
  add('Apron', buildChamferedBox(depth - 0.08, apronH, length - 0.12, 0.005, uv1, 0.9), woodMat, -0.01, apronY, 0);

  // 3. Two recessed drawer fronts facing the user (+X) with shadow reveals & slim brass bar pulls
  const dLen = (length - 0.24) * 0.5 - 0.025;
  for (const [idx, zOff] of [[0, -dLen * 0.5 - 0.02], [1, dLen * 0.5 + 0.02]]) {
    const faceX = (depth - 0.08) * 0.5 - 0.004;
    add(`Drawer_${idx}`, buildChamferedBox(0.018, apronH - 0.016, dLen, 0.004, uv1, 1.0), drawerMat, faceX, apronY, zOff);
    // Slim brass pull bar + 2 tiny standoffs
    add(`PullBar_${idx}`, buildChamferedBox(0.008, 0.008, 0.11, 0.002, uv1), brassMat, faceX + 0.018, apronY, zOff);
    add(`PullPostA_${idx}`, buildChamferedBox(0.014, 0.007, 0.007, 0.001, uv1), brassMat, faceX + 0.011, apronY, zOff - 0.042);
    add(`PullPostB_${idx}`, buildChamferedBox(0.014, 0.007, 0.007, 0.001, uv1), brassMat, faceX + 0.011, apronY, zOff + 0.042);
  }

  // 4. Four sculpted tapered solid-walnut splayed legs (replaces thin shiny metal pipes!)
  const legGeom = buildTaperedLeg(0.026, 0.016, legH + 0.015, uv1, 12);
  const lx = depth * 0.5 - 0.075;
  const lz = length * 0.5 - 0.11;
  const legMidY = floorY + legH * 0.5;
  add('Leg_NW', legGeom.clone(), woodMat, -lx, legMidY, -lz, -0.05, 0, 0.055);
  add('Leg_NE', legGeom.clone(), woodMat, lx, legMidY, -lz, -0.05, 0, -0.055);
  add('Leg_SW', legGeom.clone(), woodMat, -lx, legMidY, lz, 0.05, 0, 0.055);
  add('Leg_SE', legGeom.clone(), woodMat, lx, legMidY, lz, 0.05, 0, -0.055);
  legGeom.dispose();

  // 5. Side A-frame rails + recessed horizontal timber stretcher bar
  const sideRail = buildChamferedBox(depth - 0.16, 0.028, 0.026, 0.004, uv1);
  add('SideRail_N', sideRail.clone(), woodMat, 0, floorY + 0.22, -lz);
  add('SideRail_S', sideRail.clone(), woodMat, 0, floorY + 0.22, lz);
  sideRail.dispose();
  add('Stretcher', buildChamferedBox(0.030, 0.030, length - 0.22, 0.005, uv1), woodMat, -lx * 0.58, floorY + 0.22, 0);

  return parts;
}
