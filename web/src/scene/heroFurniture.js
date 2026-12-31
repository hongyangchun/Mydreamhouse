import * as THREE from 'three';
import { COLLECTIONS, USER_DATA_KEYS } from '../config/sceneContract.js';
import { buildChamferedBox, buildCraftedDeskParts, buildCurvedChairParts, buildTaperedLeg } from './furnitureGeometry.js';
import { applyBoxUv } from './livingProps.js';

/**
 * Phase 4A · 核心家具建模升级（纯网页端运行时替换，不膨胀 GLB、继承原节点光图 UV1）
 *
 * 覆盖 5 个主考机位中的粗糙方块/细铁管家具：
 * 1. 树屋书房：实木双抽屉斜腿书桌 + 曲木弧背软垫书椅；
 * 2. 临湖餐厅：倒角三拼实木餐桌 + 8 把曲木弧背实木餐椅 + 餐桌木质横撑；
 * 3. 客厅壁炉：炉边椅同步升级为曲木弧背实木椅；
 * 4. 庭院暮色二楼露台：2 把露台椅 + 倒角圆茶几剪影补细。
 */

function readConstUv1(mesh) {
  const attr = mesh?.geometry?.attributes?.uv1;
  if (!attr || attr.count === 0) return [0.5, 0.5];
  let u = 0, v = 0;
  const n = Math.min(attr.count, 32);
  for (let i = 0; i < n; i++) { u += attr.getX(i); v += attr.getY(i); }
  return [u / n, v / n];
}
const getAtlas = (m) => m?.userData?.lightmap_atlas || m?.geometry?.userData?.lightmap_atlas || m?.parent?.userData?.lightmap_atlas || '';
const hideReplaced = (m) => { m.visible = false; m.userData = { ...m.userData, __phase4aReplaced: true }; };
function collectBox(meshes) {
  const box = new THREE.Box3();
  for (const m of meshes) { m.updateMatrixWorld(true); box.expandByObject(m); }
  return box;
}

function makeWalnutClone(baseWoodMat, name, tintHex = null) {
  const mat = baseWoodMat ? baseWoodMat.clone() : new THREE.MeshPhysicalMaterial({ color: '#6b4730', roughness: 0.62 });
  mat.name = name;
  if (tintHex) mat.color.set(tintHex);
  if (typeof mat.clearcoat === 'number') mat.clearcoat = 0.02;
  if (typeof mat.specularIntensity === 'number') mat.specularIntensity = 0.26;
  delete mat.userData?.__surfaceEnhanced;
  delete mat.userData?.__surfaceMicroDetail;
  delete mat.userData?.__lightmapAttached;
  return mat;
}

function upgradeChairs({ root, registerMesh, baseWoodMat, fabricsByName }) {
  const chairGroups = new Map();
  const groupRules = [
    { match: /^(Dining_Chair_[EW]_-?[\d.]+)_/, collection: COLLECTIONS.interiorFurniture, seatMatKey: 'FabricCharcoal' },
    { match: /^(Living_FiresideChair|Study_ReadingChair)_/, collection: COLLECTIONS.interiorFurniture, seatMatKey: 'FabricTerracotta' },
    { match: /^(Study_Chair)_/, collection: COLLECTIONS.interiorFurniture, seatMatKey: 'FabricCharcoal' },
    { match: /^(Master2F_ReadingChair|Family2F_TeaChairE|WingDeckW_ChairS)_/, collection: COLLECTIONS.secondFloor, seatMatKey: 'FabricTerracotta' },
    { match: /^(WingDeckW_ChairN)_/, collection: COLLECTIONS.secondFloor, seatMatKey: 'FabricSage' },
    { match: /^(Balcony2_Chair_[EW])_/, collection: COLLECTIONS.secondFloor, seatMatKey: 'FabricLinen' },
    { match: /^(Treehouse_Chair)/, collection: COLLECTIONS.treehouse, seatMatKey: 'FabricLinen' },
  ];

  root.traverse((obj) => {
    if (!obj.isMesh || obj.userData?.__phase4aReplaced) return;
    for (const rule of groupRules) {
      const m = obj.name.match(rule.match);
      if (!m) continue;
      const key = m[1];
      if (!chairGroups.has(key)) chairGroups.set(key, { key, rule, meshes: [], seat: null, back: null });
      const g = chairGroups.get(key);
      g.meshes.push(obj);
      if (obj.name.includes('Seat')) g.seat = obj;
      if (obj.name.includes('Back')) g.back = obj;
      break;
    }
  });

  const upgraded = [];
  const woodMatCache = new Map();
  const seatMatCache = new Map();

  for (const g of chairGroups.values()) {
    if (!g.seat || !g.back) continue;
    const fullBox = collectBox(g.meshes);
    const seatBox = collectBox([g.seat]);
    const backBox = collectBox([g.back]);
    const seatCenter = seatBox.getCenter(new THREE.Vector3());
    const backCenter = backBox.getCenter(new THREE.Vector3());
    // Chair faces AWAY from backrest: vector from backrest to seat center
    const fx = seatCenter.x - backCenter.x;
    const fz = seatCenter.z - backCenter.z;
    const facingAngle = Math.atan2(fx, fz);

    const uv1 = readConstUv1(g.seat);
    const atlasId = getAtlas(g.seat) || getAtlas(g.back);
    const colKey = g.rule.collection;

    if (!woodMatCache.has(colKey)) {
      const wm = makeWalnutClone(baseWoodMat, `WoodWalnut_CraftChair_${colKey}`);
      if (colKey === COLLECTIONS.interiorFurniture) wm.color.multiplyScalar(1.12);
      woodMatCache.set(colKey, wm);
    }
    const seatKey = `${colKey}::${g.rule.seatMatKey}`;
    if (!seatMatCache.has(seatKey)) {
      const srcFab = fabricsByName.get(g.rule.seatMatKey);
      const sm = srcFab
        ? srcFab.clone()
        : new THREE.MeshPhysicalMaterial({ name: g.rule.seatMatKey, color: '#5c554c', roughness: 0.90 });
      sm.name = g.rule.seatMatKey;
      if (g.rule.seatMatKey === 'FabricCharcoal') sm.color.lerp(new THREE.Color('#6b6256'), 0.28);
      delete sm.userData?.__surfaceEnhanced;
      delete sm.userData?.__surfaceMicroDetail;
      delete sm.userData?.__lightmapAttached;
      delete sm.userData?.__fabricSheen;
      delete sm.__fabricTriplanar;
      seatMatCache.set(seatKey, sm);
    }

    const group = new THREE.Group();
    group.name = `${g.key}_Crafted`;
    group.userData[USER_DATA_KEYS.collection] = g.rule.collection;
    root.add(group);

    const seatSize = seatBox.getSize(new THREE.Vector3());
    const parts = buildCurvedChairParts({
      prefix: `${g.key}_Craft`,
      seatCenter,
      floorY: fullBox.min.y,
      facingAngle,
      woodMat: woodMatCache.get(colKey),
      seatMat: seatMatCache.get(seatKey),
      uv1,
      atlasId,
      seatWidth: Math.min(0.47, Math.max(0.42, Math.max(seatSize.x, seatSize.z) * 0.96)),
      seatDepth: Math.min(0.45, Math.max(0.40, Math.min(seatSize.x, seatSize.z) * 0.94)),
    });
    for (const part of parts) {
      group.add(part);
      registerMesh(part);
    }
    g.meshes.forEach(hideReplaced);
    upgraded.push(g.key);
  }
  return upgraded;
}

function upgradeTreehouseDesk({ root, registerMesh, baseWoodMat, brassMat }) {
  const deskMeshes = [];
  let topMesh = null;
  root.traverse((obj) => {
    if (!obj.isMesh) return;
    if (obj.name === 'Treehouse_DeskTop' || obj.name.startsWith('Treehouse_DeskLeg_')) {
      deskMeshes.push(obj);
      if (obj.name === 'Treehouse_DeskTop') topMesh = obj;
    }
    if (obj.name === 'Treehouse_BookOpen') hideReplaced(obj);
  });
  if (!topMesh) return false;

  const fullBox = collectBox(deskMeshes);
  const topBox = collectBox([topMesh]);
  const center = topBox.getCenter(new THREE.Vector3());
  const topSize = topBox.getSize(new THREE.Vector3());
  const uv1 = readConstUv1(topMesh);
  const atlasId = getAtlas(topMesh) || 'lm_courtyard';

  const group = new THREE.Group();
  group.name = 'Treehouse_Desk_Crafted';
  group.userData[USER_DATA_KEYS.collection] = COLLECTIONS.treehouse;
  root.add(group);

  const woodMat = makeWalnutClone(baseWoodMat, 'WoodWalnut_TreehouseDesk');
  woodMat.color.multiplyScalar(0.76);
  const drawerMat = makeWalnutClone(baseWoodMat, 'WoodWalnut_TreehouseDrawer');
  drawerMat.color.multiplyScalar(0.68);
  const bMat = brassMat
    ? brassMat.clone()
    : new THREE.MeshPhysicalMaterial({ name: 'BrassHandle', color: '#b58d46', roughness: 0.34, metalness: 0.86 });
  delete bMat.userData?.__lightmapAttached;

  const parts = buildCraftedDeskParts({
    prefix: 'Treehouse_DeskCraft',
    center,
    topY: topBox.max.y,
    floorY: fullBox.min.y,
    depth: topSize.x + 0.03,
    length: topSize.z + 0.02,
    woodMat,
    drawerMat,
    brassMat: bMat,
    uv1,
    atlasId,
  });
  parts.forEach((p) => {
    group.add(p);
    registerMesh(p);
  });
  deskMeshes.forEach(hideReplaced);
  return true;
}

function upgradeDiningTableAndBalconyTable({ root, registerMesh, baseWoodMat }) {
  let diningTop = null;
  let diningLegN = null;
  let diningLegS = null;
  let balconyTable = null;
  root.traverse((obj) => {
    if (!obj.isMesh) return;
    if (obj.name === 'Dining_Table_Top') diningTop = obj;
    if (obj.name === 'Dining_Leg_N') diningLegN = obj;
    if (obj.name === 'Dining_Leg_S') diningLegS = obj;
    if (obj.name === 'Balcony2_TeaTable') balconyTable = obj;
  });

  if (diningTop) {
    const box = collectBox([diningTop]);
    const center = box.getCenter(new THREE.Vector3());
    const sz = box.getSize(new THREE.Vector3());
    const uv1 = readConstUv1(diningTop);
    const atlasId = getAtlas(diningTop) || 'lm_interior_1f';

    const group = new THREE.Group();
    group.name = 'Dining_Table_Crafted';
    group.userData[USER_DATA_KEYS.collection] = COLLECTIONS.interiorFurniture;
    root.add(group);

    const plankMat = makeWalnutClone(baseWoodMat, 'WoodWalnut_DiningPlank');
    const trimMat = makeWalnutClone(baseWoodMat, 'WoodWalnut_DiningApron');
    trimMat.color.multiplyScalar(0.84);

    // 3 joined chamfered solid-walnut planks with subtle 2.5mm joinery grooves
    const nPlanks = 3;
    const gap = 0.0025;
    const pw = (sz.x - gap * (nPlanks - 1)) / nPlanks;
    for (let i = 0; i < nPlanks; i++) {
      const px = center.x - sz.x * 0.5 + pw * 0.5 + i * (pw + gap);
      const plank = new THREE.Mesh(buildChamferedBox(pw, sz.y * 0.88, sz.z, 0.011, uv1, 0.65), plankMat);
      plank.name = `Dining_Table_Plank_${i}`;
      plank.position.set(px, center.y + 0.002, center.z);
      plank.userData.lightmap_atlas = atlasId;
      group.add(plank);
      registerMesh(plank);
    }
    // Recessed chamfered under-apron + lower timber stretcher connecting N/S trestle legs
    const apron = new THREE.Mesh(buildChamferedBox(sz.x - 0.14, 0.055, sz.z - 0.22, 0.006, uv1), trimMat);
    apron.name = 'Dining_Table_Apron';
    apron.position.set(center.x, box.min.y - 0.022, center.z);
    apron.userData.lightmap_atlas = atlasId;
    group.add(apron);
    registerMesh(apron);

    if (diningLegN && diningLegS) {
      const legBox = collectBox([diningLegN, diningLegS]);
      const stretcher = new THREE.Mesh(buildChamferedBox(0.08, 0.065, sz.z - 0.72, 0.008, uv1), trimMat);
      stretcher.name = 'Dining_Table_Stretcher';
      stretcher.position.set(center.x, legBox.min.y + 0.22, center.z);
      stretcher.userData.lightmap_atlas = atlasId;
      group.add(stretcher);
      registerMesh(stretcher);
    }
    hideReplaced(diningTop);
  }

  if (balconyTable) {
    const box = collectBox([balconyTable]);
    const center = box.getCenter(new THREE.Vector3());
    const uv1 = readConstUv1(balconyTable);
    const atlasId = getAtlas(balconyTable) || 'lm_arch_2f';
    const group = new THREE.Group();
    group.name = 'Balcony2_TeaTable_Crafted';
    group.userData[USER_DATA_KEYS.collection] = COLLECTIONS.secondFloor;
    root.add(group);
    const wMat = makeWalnutClone(baseWoodMat, 'WoodWalnut_BalconyTable');
    const r = Math.min(0.32, Math.max(0.24, box.getSize(new THREE.Vector3()).x * 0.5));
    const topGeom = applyBoxUv(new THREE.CylinderGeometry(r, r * 0.96, 0.032, 24), uv1, 0.8);
    const top = new THREE.Mesh(topGeom, wMat);
    top.name = 'Balcony2_TeaTable_Top';
    top.position.set(center.x, box.max.y - 0.016, center.z);
    top.userData.lightmap_atlas = atlasId;
    group.add(top);
    registerMesh(top);

    const legH = box.max.y - 0.03 - box.min.y;
    const legGeom = buildTaperedLeg(0.018, 0.012, legH, uv1, 10);
    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * Math.PI * 2 + 0.4;
      const leg = new THREE.Mesh(legGeom.clone(), wMat);
      leg.name = `Balcony2_TeaTable_Leg_${i}`;
      leg.position.set(center.x + Math.cos(ang) * r * 0.58, box.min.y + legH * 0.5, center.z + Math.sin(ang) * r * 0.58);
      leg.rotation.set(Math.sin(ang) * 0.08, 0, -Math.cos(ang) * 0.08);
      leg.userData.lightmap_atlas = atlasId;
      group.add(leg);
      registerMesh(leg);
    }
    legGeom.dispose();
    hideReplaced(balconyTable);
  }
}

export function upgradeHeroFurniture({ root, registerMesh }) {
  let baseWoodMat = null;
  let brassMat = null;
  const fabricsByName = new Map();
  root.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const nm = obj.material.name || '';
    if (!baseWoodMat && nm === 'WoodWalnut') baseWoodMat = obj.material;
    if (!brassMat && nm === 'BrassHandle') brassMat = obj.material;
    if (nm.startsWith('Fabric') && !fabricsByName.has(nm)) fabricsByName.set(nm, obj.material);
  });

  const chairs = upgradeChairs({ root, registerMesh, baseWoodMat, fabricsByName });
  const desk = upgradeTreehouseDesk({ root, registerMesh, baseWoodMat, brassMat });
  upgradeDiningTableAndBalconyTable({ root, registerMesh, baseWoodMat });
  return { upgradedChairs: chairs.length, treehouseDesk: desk };
}
