import * as THREE from 'three';
import { COLLECTIONS, USER_DATA_KEYS } from '../config/sceneContract.js';
import { applyBoxUv } from './livingProps.js';
import { buildChamferedBox } from './furnitureGeometry.js';

/**
 * Phase 4A · 客厅沙发精细节（缝线压边滚绳 + 坐垫/底座分层收口，去光滑气球感）
 *
 * 在 Phase 2B 软包枕头几何的基础上，为每一块沙发坐垫、靠背垫、抱枕补齐立体滚边压线（welt piping），
 * 并在实木底座与坐垫之间增加暗影收口槽与倒角胡桃木托沿，使沙发呈现清晰的软包+木作分层结构。
 */

function roundedRectLoop(wx, wy, cornerR, segsPerCorner = 4) {
  const hw = wx * 0.5;
  const hh = wy * 0.5;
  const r = Math.min(cornerR, hw * 0.45, hh * 0.45);
  const corners = [
    [hw - r, hh - r, 0, Math.PI * 0.5],
    [-hw + r, hh - r, Math.PI * 0.5, Math.PI],
    [-hw + r, -hh + r, Math.PI, Math.PI * 1.5],
    [hw - r, -hh + r, Math.PI * 1.5, Math.PI * 2.0],
  ];
  const pts = [];
  for (const [cx, cy, a0, a1] of corners) {
    for (let i = 0; i <= segsPerCorner; i++) {
      const a = a0 + ((a1 - a0) * i) / segsPerCorner;
      pts.push(new THREE.Vector3(cx + Math.cos(a) * r, 0, cy + Math.sin(a) * r));
    }
  }
  return new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.25);
}

function makePipingMaterial(baseMat, name) {
  const col = baseMat?.color ? baseMat.color.clone().multiplyScalar(0.68) : new THREE.Color('#7f7262');
  return new THREE.MeshPhysicalMaterial({
    name,
    color: col,
    roughness: 0.94,
    metalness: 0.0,
    specularIntensity: 0.14,
    sheen: 0.45,
    sheenRoughness: 0.80,
    sheenColor: col.clone().lerp(new THREE.Color('#ffffff'), 0.35),
  });
}

function readUv1(mesh) {
  const a = mesh?.geometry?.attributes?.uv1;
  const n = mesh?.geometry?.attributes?.normal;
  if (!a || a.count === 0) return [0.5, 0.5];
  if (n) {
    for (let i = 0; i < a.count; i++) {
      if (n.getY(i) > 0.5 || Math.abs(n.getZ(i)) > 0.6) return [a.getX(i), a.getY(i)];
    }
  }
  return [a.getX(0), a.getY(0)];
}

/**
 * Add welt piping cords to living room sofa seat/back/throw cushions and layered
 * shadow-reveal plinth joinery between sofa bases and seat cushions.
 */
export function buildSofaStructureDetail({ root, registerMesh }) {
  const seats = [];
  const backs = [];
  const pillows = [];
  const bases = [];
  let woodMatSrc = null;

  root.traverse((obj) => {
    if (!obj.isMesh) return;
    const nm = obj.name || '';
    if (nm.includes('Living_Sofa_Seat_') || nm.includes('Living_Sofa_EastSeat')) seats.push(obj);
    else if (nm.includes('Living_Sofa_Back_') || nm.includes('Living_Sofa_EastBack')) backs.push(obj);
    else if (nm.includes('Living_Cushion_')) pillows.push(obj);
    else if (nm === 'Living_Sofa_Base' || nm === 'Living_Sofa_EastBase') {
      bases.push(obj);
      if (!woodMatSrc && obj.material) woodMatSrc = obj.material;
    }
  });
  if (!seats.length && !backs.length) return { pipingCount: 0, baseParts: 0 };

  const group = new THREE.Group();
  group.name = 'Living_Sofa_Detail_Phase4A';
  group.userData[USER_DATA_KEYS.collection] = COLLECTIONS.interiorFurniture;
  root.add(group);

  const pipingCache = new Map();
  const getPipingMat = (srcMat) => {
    const key = srcMat?.name || 'default';
    if (!pipingCache.has(key)) pipingCache.set(key, makePipingMaterial(srcMat, `FabricPiping_${key}`));
    return pipingCache.get(key);
  };

  const revealMat = new THREE.MeshPhysicalMaterial({
    name: 'Sofa_ShadowReveal', color: '#261b14', roughness: 0.90, specularIntensity: 0.12,
  });
  const plinthTrimMat = woodMatSrc
    ? woodMatSrc.clone()
    : new THREE.MeshPhysicalMaterial({ name: 'WoodWalnut_SofaTrim', color: '#4c3222', roughness: 0.62 });
  plinthTrimMat.name = 'WoodWalnut_SofaTrim';
  plinthTrimMat.color.multiplyScalar(0.92);
  delete plinthTrimMat.userData?.__surfaceEnhanced;
  delete plinthTrimMat.userData?.__surfaceMicroDetail;
  delete plinthTrimMat.userData?.__lightmapAttached;

  const box = new THREE.Box3();
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  let pipingCount = 0;

  const addMesh = (name, geom, mat, pos, rot, atlasId, uv1) => {
    applyBoxUv(geom, uv1, 1.0);
    const m = new THREE.Mesh(geom, mat);
    m.name = name;
    m.position.copy(pos);
    if (rot) m.rotation.copy(rot);
    m.userData.lightmap_atlas = atlasId || 'lm_interior_1f';
    group.add(m);
    registerMesh(m);
    return m;
  };

  // 1. Seat cushions: top & bottom stitched piping cords + subtle center front crease welt
  for (const s of seats) {
    s.updateMatrixWorld(true);
    box.setFromObject(s);
    box.getCenter(center);
    box.getSize(size);
    const uv1 = readUv1(s);
    const atlas = s.userData?.lightmap_atlas || 'lm_interior_1f';
    const pMat = getPipingMat(s.material);
    const curve = roundedRectLoop(size.x * 0.93, size.z * 0.93, 0.09);
    for (const [tag, dy] of [['Top', size.y * 0.34], ['Bot', -size.y * 0.34]]) {
      const tube = new THREE.TubeGeometry(curve, 36, 0.0085, 6, true);
      addMesh(`Cushion_Pipe_${s.name}_${tag}`, tube, pMat, new THREE.Vector3(center.x, center.y + dy, center.z), null, atlas, uv1);
      pipingCount += 1;
    }
  }

  // 2. Back cushions: perimeter piping cords along the front & back faces
  for (const b of backs) {
    b.updateMatrixWorld(true);
    box.setFromObject(b);
    box.getCenter(center);
    box.getSize(size);
    const uv1 = readUv1(b);
    const atlas = b.userData?.lightmap_atlas || 'lm_interior_1f';
    const pMat = getPipingMat(b.material);
    const isEast = b.name.includes('East');
    const wide = isEast ? size.z : size.x;
    const thick = isEast ? size.x : size.z;
    const curve = roundedRectLoop(wide * 0.93, size.y * 0.88, 0.09);
    for (const sign of [-1, 1]) {
      const tube = new THREE.TubeGeometry(curve, 36, 0.0082, 6, true);
      tube.rotateX(Math.PI * 0.5);
      if (isEast) tube.rotateY(Math.PI * 0.5);
      const pos = center.clone();
      if (isEast) pos.x += sign * thick * 0.30;
      else pos.z += sign * thick * 0.30;
      addMesh(`Cushion_Pipe_${b.name}_${sign > 0 ? 'F' : 'B'}`, tube, pMat, pos, null, atlas, uv1);
      pipingCount += 1;
    }
  }

  // 3. Throw pillows: stitched equator piping seam following pillow lean & orientation
  for (const p of pillows) {
    p.updateMatrixWorld(true);
    if (!p.geometry.boundingBox) p.geometry.computeBoundingBox();
    p.geometry.boundingBox.getSize(size);
    const uv1 = readUv1(p);
    const atlas = p.userData?.lightmap_atlas || 'lm_interior_1f';
    const pMat = getPipingMat(p.material);
    const thinX = size.x < size.z;
    const w = thinX ? size.z : size.x;
    const curve = roundedRectLoop(w * 0.96, size.y * 0.94, 0.075);
    const tube = new THREE.TubeGeometry(curve, 28, 0.0072, 6, true);
    tube.rotateX(Math.PI * 0.5);
    if (thinX) tube.rotateY(Math.PI * 0.5);
    addMesh(`Cushion_Pipe_${p.name}`, tube, pMat, p.position.clone(), p.rotation.clone(), atlas, uv1);
    pipingCount += 1;
  }

  // 4. Layered sofa plinth structure: dark shadow-reveal groove + beveled lower walnut plinth rail
  let baseParts = 0;
  for (const base of bases) {
    base.updateMatrixWorld(true);
    box.setFromObject(base);
    box.getCenter(center);
    box.getSize(size);
    const uv1 = readUv1(base);
    const atlas = base.userData?.lightmap_atlas || 'lm_interior_1f';
    // Dark recessed reveal strip directly beneath the seat cushions
    const rev = buildChamferedBox(size.x - 0.04, 0.022, size.z - 0.04, 0.003, uv1);
    addMesh(`Cushion_Reveal_${base.name}`, rev, revealMat, new THREE.Vector3(center.x, box.max.y + 0.006, center.z), null, atlas, uv1);
    // Chamfered architectural walnut lower plinth lip wrapping the sofa base
    const lip = buildChamferedBox(size.x + 0.028, 0.042, size.z + 0.028, 0.008, uv1);
    addMesh(`Sofa_PlinthLip_${base.name}`, lip, plinthTrimMat, new THREE.Vector3(center.x, box.min.y + 0.032, center.z), null, atlas, uv1);
    baseParts += 2;
  }

  return { pipingCount, baseParts };
}
