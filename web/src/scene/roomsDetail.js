import * as THREE from 'three';
import { COLLECTIONS, USER_DATA_KEYS } from '../config/sceneContract.js';
import { applyBoxUv } from './livingProps.js';
import { buildChamferedBox, buildTaperedLeg } from './furnitureGeometry.js';
import { buildPillowGeometry, SOFT_FURNISHING_PROFILES } from './softFurnishing.js';
import {
  boxOf,
  cloneBrassMat,
  cloneFabricMat,
  cloneWoodMat,
  findBaseMaterials,
  getAtlas,
  hideOld,
  readUv1,
} from './roomDetailHelpers.js';
import { makeMonitorScreenTex, upgradeStudy1F } from './studyDetail.js';

/**
 * Phase 4B · 非主考室内空间精细节升级（二层观樱家庭茶厅、一层入户玄关，并调度一层观林书房）
 */

function makeSharedMats(root) {
  const base = findBaseMaterials(root);
  return {
    wood: cloneWoodMat(base.wood, 'WoodWalnut_Rooms4B', 1.05),
    woodDark: cloneWoodMat(base.wood, 'WoodWalnut_RoomsDark4B', 0.82),
    woodBack: cloneWoodMat(base.wood, 'WoodWalnut_CaseBack4B', 0.74),
    brass: cloneBrassMat(base.brass, 'Brass_4B'),
    linen: cloneFabricMat('FabricLinen_Rooms4B', base.linen, '#dfd6c6'),
    piping: cloneFabricMat('FabricPiping_Rooms4B', base.linen, '#9c8f7e', 0.95),
    terracotta: cloneFabricMat('FabricTerracotta_Rooms4B', base.linen, '#a6553b'),
    sage: cloneFabricMat('FabricSage_Rooms4B', base.linen, '#677a66'),
    reveal: new THREE.MeshPhysicalMaterial({ name: 'RevealDark_4B', color: '#261b14', roughness: 0.90 }),
    leather: new THREE.MeshPhysicalMaterial({ name: 'LeatherPad_4B', color: '#3b2c23', roughness: 0.68, specularIntensity: 0.22 }),
    metalDark: new THREE.MeshPhysicalMaterial({ name: 'AnodizedDark_4B', color: '#2a2d32', roughness: 0.38, metalness: 0.72 }),
    aluminum: new THREE.MeshPhysicalMaterial({ name: 'BrushedAlu_4B', color: '#b4b8be', roughness: 0.32, metalness: 0.82 }),
    screen: new THREE.MeshStandardMaterial({ name: 'MonitorScreen_4B', map: makeMonitorScreenTex(), roughness: 0.22, emissive: '#222830', emissiveIntensity: 0.35 }),
    ceramic: new THREE.MeshPhysicalMaterial({ name: 'CeramicGlaze_4B', color: '#e5ddd0', roughness: 0.40, specularIntensity: 0.42 }),
    teapot: new THREE.MeshPhysicalMaterial({ name: 'CastIronPot_4B', color: '#45403b', roughness: 0.52, metalness: 0.20 }),
    vaseClay: new THREE.MeshPhysicalMaterial({ name: 'VaseClay_4B', color: '#b9afa0', roughness: 0.60, specularIntensity: 0.30 }),
    branch: new THREE.MeshPhysicalMaterial({ name: 'Branch_4B', color: '#4c382a', roughness: 0.86 }),
    books: [
      new THREE.MeshPhysicalMaterial({ name: 'BookSpine_Navy4B', color: '#415878', roughness: 0.78 }),
      new THREE.MeshPhysicalMaterial({ name: 'BookSpine_Ochre4B', color: '#b5854b', roughness: 0.78 }),
      new THREE.MeshPhysicalMaterial({ name: 'BookSpine_Sage4B', color: '#5d7863', roughness: 0.80 }),
      new THREE.MeshPhysicalMaterial({ name: 'BookSpine_Cream4B', color: '#dcd2be', roughness: 0.82 }),
      new THREE.MeshPhysicalMaterial({ name: 'BookSpine_Wine4B', color: '#86433e', roughness: 0.78 }),
    ],
  };
}

function upgradeFamilyTeaRoom({ root, registerMesh, mats }) {
  let seat = null;
  let back = null;
  let base = null;
  let table = null;
  let pot = null;
  root.traverse((o) => {
    if (!o.isMesh) return;
    if (o.name === 'Family2F_SofaSeat') seat = o;
    else if (o.name === 'Family2F_SofaBack') back = o;
    else if (o.name === 'Family2F_SofaBase') base = o;
    else if (o.name === 'Family2F_CoffeeTable') table = o;
    else if (o.name === 'Family2F_Teapot') pot = o;
  });
  if (!seat || !table) return 0;

  const group = new THREE.Group();
  group.name = 'Family2F_Detail_Phase4B';
  group.userData[USER_DATA_KEYS.collection] = COLLECTIONS.secondFloor;
  root.add(group);

  const uv1 = readUv1(seat);
  const atlasId = getAtlas(seat, 'lm_arch_2f');
  const add = (name, geom, mat, pos, rot = [0, 0, 0]) => {
    const m = new THREE.Mesh(geom, mat);
    m.name = name;
    m.position.set(...pos);
    m.rotation.set(...rot);
    m.userData.lightmap_atlas = atlasId;
    group.add(m);
    registerMesh(m);
    return m;
  };

  const sb = boxOf(seat);
  const sC = sb.getCenter(new THREE.Vector3());
  const sSz = sb.getSize(new THREE.Vector3());
  const halfW = sSz.x * 0.49;
  const seatPipeCurve = new THREE.CatmullRomCurve3(
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => new THREE.Vector3(sx * halfW * 0.46, 0, sz * sSz.z * 0.46)),
    true, 'catmullrom', 0.25
  );
  for (const [i, ox] of [[0, -halfW * 0.51], [1, halfW * 0.51]]) {
    add(`Cushion_Family2F_Seat_${i}`, buildPillowGeometry({ size: [halfW, sSz.y * 1.15, sSz.z], profile: SOFT_FURNISHING_PROFILES.seatCushion, seed: 610 + i, uv1Constant: uv1, slices: 22, stacks: 8 }), mats.linen, [sC.x + ox, sC.y + 0.01, sC.z]);
    add(`Cushion_Family2F_PipeS_${i}`, applyBoxUv(new THREE.TubeGeometry(seatPipeCurve, 28, 0.008, 6, true), uv1), mats.piping, [sC.x + ox, sC.y + sSz.y * 0.42, sC.z]);
  }
  if (back) {
    const bb = boxOf(back);
    const bC = bb.getCenter(new THREE.Vector3());
    const bSz = bb.getSize(new THREE.Vector3());
    for (const [i, ox] of [[0, -halfW * 0.51], [1, halfW * 0.51]]) {
      add(`Cushion_Family2F_Back_${i}`, buildPillowGeometry({ size: [halfW, bSz.y * 1.04, bSz.z * 1.2], profile: SOFT_FURNISHING_PROFILES.backCushion, seed: 620 + i, uv1Constant: uv1, slices: 20, stacks: 8 }), mats.linen, [bC.x + ox, bC.y + 0.01, bC.z + 0.01], [-0.08, 0, 0]);
    }
    hideOld(back);
  }
  [[-0.66, mats.terracotta, 0.24, 0.14], [0.06, mats.sage, 0.20, -0.08], [0.70, mats.terracotta, 0.26, -0.16]].forEach(([ox, mat, leanX, yaw], i) => {
    add(`Pillow_Family2F_Throw_${i}`, buildPillowGeometry({ size: [0.38, 0.32, 0.14], profile: SOFT_FURNISHING_PROFILES.throwPillow, seed: 640 + i * 9, uv1Constant: uv1, slices: 18, stacks: 8 }), mat, [sC.x + ox, sb.max.y + 0.135, sb.min.z + 0.19], [-leanX, yaw, 0]);
  });
  if (base) {
    const bb = boxOf(base);
    const bc = bb.getCenter(new THREE.Vector3());
    const bsz = bb.getSize(new THREE.Vector3());
    add('Cushion_Family2F_Reveal', buildChamferedBox(bsz.x - 0.04, 0.022, bsz.z - 0.04, 0.003, uv1), mats.reveal, [bc.x, bb.max.y + 0.004, bc.z]);
    add('Family2F_SofaPlinthLip', buildChamferedBox(bsz.x + 0.03, 0.04, bsz.z + 0.03, 0.007, uv1), mats.woodDark, [bc.x, bb.min.y + 0.026, bc.z]);
  }
  hideOld(seat);

  const tb = boxOf(table);
  const tC = tb.getCenter(new THREE.Vector3());
  const tSz = tb.getSize(new THREE.Vector3());
  const tUv1 = readUv1(table);
  const topY = tb.max.y;
  const floorY = tb.min.y;
  const legH = tSz.y - 0.036;
  add('Family2F_TeaTable_Top', buildChamferedBox(tSz.x + 0.04, 0.038, tSz.z + 0.04, 0.009, tUv1), mats.wood, [tC.x, topY - 0.019, tC.z]);
  add('Family2F_TeaTable_Shelf', buildChamferedBox(tSz.x - 0.14, 0.020, tSz.z - 0.16, 0.005, tUv1), mats.woodDark, [tC.x, floorY + 0.11, tC.z]);
  const legG = buildTaperedLeg(0.022, 0.014, legH, tUv1, 10);
  for (const [lx, lz, tag] of [[-tSz.x * 0.42, -tSz.z * 0.38, 'NW'], [tSz.x * 0.42, -tSz.z * 0.38, 'NE'], [-tSz.x * 0.42, tSz.z * 0.38, 'SW'], [tSz.x * 0.42, tSz.z * 0.38, 'SE']]) {
    add(`Family2F_TeaTable_Leg_${tag}`, legG.clone(), mats.woodDark, [tC.x + lx, floorY + legH * 0.5, tC.z + lz]);
  }
  legG.dispose();
  hideOld(table);

  add('Teapot_Family2F_Tray', buildChamferedBox(0.38, 0.016, 0.28, 0.004, tUv1), mats.woodDark, [tC.x - 0.10, topY + 0.009, tC.z - 0.02], [0, 0.07, 0]);
  const bodyG = applyBoxUv(new THREE.SphereGeometry(0.064, 14, 10), tUv1);
  bodyG.scale(1.0, 0.72, 1.0);
  add('Teapot_Family2F_Body', bodyG, mats.teapot, [tC.x - 0.15, topY + 0.060, tC.z - 0.03]);
  add('Teapot_Family2F_Spout', applyBoxUv(new THREE.CylinderGeometry(0.006, 0.012, 0.068, 8), tUv1), mats.teapot, [tC.x - 0.085, topY + 0.072, tC.z - 0.03], [0, 0, -0.82]);
  add('Teapot_Family2F_Handle', applyBoxUv(new THREE.CylinderGeometry(0.007, 0.006, 0.075, 8), tUv1), mats.wood, [tC.x - 0.21, topY + 0.068, tC.z - 0.07], [0.2, 0.4, 1.25]);
  for (const [ci, ox, oz] of [[0, -0.01, 0.04], [1, -0.09, 0.07]]) {
    add(`TeaCup_Family2F_${ci}`, applyBoxUv(new THREE.CylinderGeometry(0.030, 0.022, 0.048, 14), tUv1), mats.ceramic, [tC.x + ox, topY + 0.040, tC.z + oz]);
  }
  add('Book_Family2F_Art0', applyBoxUv(new THREE.BoxGeometry(0.26, 0.022, 0.20), tUv1), mats.books[0], [tC.x + 0.28, topY + 0.011, tC.z + 0.05], [0, -0.10, 0]);
  add('Book_Family2F_Art1', applyBoxUv(new THREE.BoxGeometry(0.23, 0.018, 0.17), tUv1), mats.books[3], [tC.x + 0.28, topY + 0.031, tC.z + 0.05], [0, -0.22, 0]);
  add('Book_Family2F_Shelf0', applyBoxUv(new THREE.BoxGeometry(0.26, 0.028, 0.20), tUv1), mats.books[2], [tC.x + 0.12, floorY + 0.134, tC.z], [0, 0.08, 0]);
  hideOld(pot);
  return group.children.length;
}

function upgradeFoyer1F({ root, registerMesh, mats }) {
  let bench = null;
  let cushion = null;
  let consoleM = null;
  let vase = null;
  root.traverse((o) => {
    if (!o.isMesh) return;
    if (o.name === 'Foyer_ShoeBench') bench = o;
    else if (o.name === 'Foyer_BenchCushion') cushion = o;
    else if (o.name === 'Foyer_Console') consoleM = o;
    else if (o.name === 'Foyer_Vase') vase = o;
  });
  if (!bench && !consoleM) return 0;

  const group = new THREE.Group();
  group.name = 'Foyer1F_Detail_Phase4B';
  group.userData[USER_DATA_KEYS.collection] = COLLECTIONS.interiorFurniture;
  root.add(group);

  const add = (name, geom, mat, pos, rot = [0, 0, 0], atlasId = 'lm_interior_1f') => {
    const m = new THREE.Mesh(geom, mat);
    m.name = name;
    m.position.set(...pos);
    m.rotation.set(...rot);
    m.userData.lightmap_atlas = atlasId;
    group.add(m);
    registerMesh(m);
    return m;
  };

  const foyerWood = mats.wood.clone();
  foyerWood.name = 'WoodWalnut_FoyerMatte4C';
  foyerWood.roughness = 0.80;
  foyerWood.specularIntensity = 0.08;
  foyerWood.clearcoat = 0.0;
  foyerWood.envMapIntensity = 0.22;
  const foyerWoodDark = mats.woodDark.clone();
  foyerWoodDark.name = 'WoodWalnut_FoyerDarkMatte4C';
  foyerWoodDark.roughness = 0.82;
  foyerWoodDark.specularIntensity = 0.08;
  foyerWoodDark.clearcoat = 0.0;
  foyerWoodDark.envMapIntensity = 0.22;

  if (bench) {
    const bb = boxOf(bench);
    const bC = bb.getCenter(new THREE.Vector3());
    const bSz = bb.getSize(new THREE.Vector3());
    const uv1 = readUv1(bench);
    const atlas = getAtlas(bench, 'lm_interior_1f');
    add('Foyer_BenchCraft_Top', buildChamferedBox(bSz.x, 0.036, bSz.z, 0.007, uv1), foyerWood, [bC.x, bb.max.y - 0.018, bC.z], [0, 0, 0], atlas);
    const legH = bSz.y - 0.036;
    const lg = buildTaperedLeg(0.020, 0.014, legH, uv1, 8);
    for (const [lx, lz, tag] of [[-bSz.x * 0.44, -bSz.z * 0.38, 'NW'], [bSz.x * 0.44, -bSz.z * 0.38, 'NE'], [-bSz.x * 0.44, bSz.z * 0.38, 'SW'], [bSz.x * 0.44, bSz.z * 0.38, 'SE']]) {
      add(`Foyer_BenchCraft_Leg_${tag}`, lg.clone(), foyerWoodDark, [bC.x + lx, bb.min.y + legH * 0.5, bC.z + lz], [0, 0, 0], atlas);
    }
    lg.dispose();
    for (let s = -1; s <= 1; s++) {
      add(`Foyer_BenchCraft_Slat_${s + 1}`, buildChamferedBox(bSz.x - 0.14, 0.016, 0.055, 0.003, uv1), foyerWoodDark, [bC.x, bb.min.y + 0.12, bC.z + s * 0.09], [0, 0, 0], atlas);
    }
    hideOld(bench);
    if (cushion) {
      const cb = boxOf(cushion);
      const cC = cb.getCenter(new THREE.Vector3());
      const cSz = cb.getSize(new THREE.Vector3());
      add('Cushion_Foyer_BenchPad', buildPillowGeometry({ size: [cSz.x, cSz.y * 1.15, cSz.z], profile: SOFT_FURNISHING_PROFILES.seatCushion, seed: 707, uv1Constant: readUv1(cushion), slices: 24, stacks: 10 }), mats.linen, [cC.x, cC.y, cC.z], [0, 0, 0], atlas);
      hideOld(cushion);
    }
  }

  if (consoleM) {
    const cb = boxOf(consoleM);
    const cC = cb.getCenter(new THREE.Vector3());
    const cSz = cb.getSize(new THREE.Vector3());
    const uv1 = readUv1(consoleM);
    const atlas = getAtlas(consoleM, 'lm_interior_1f');
    const legH = cSz.y - 0.036;
    add('Foyer_ConsoleCraft_Top', buildChamferedBox(cSz.x + 0.02, 0.036, cSz.z + 0.02, 0.007, uv1), foyerWood, [cC.x, cb.max.y - 0.018, cC.z], [0, 0, 0], atlas);
    add('Foyer_ConsoleCraft_Shelf', buildChamferedBox(cSz.x - 0.06, 0.020, cSz.z - 0.14, 0.004, uv1), foyerWoodDark, [cC.x, cb.min.y + 0.24, cC.z], [0, 0, 0], atlas);
    const lg = buildTaperedLeg(0.018, 0.012, legH, uv1, 8);
    for (const [lx, lz, tag] of [[-cSz.x * 0.36, -cSz.z * 0.44, 'NW'], [cSz.x * 0.36, -cSz.z * 0.44, 'NE'], [-cSz.x * 0.36, cSz.z * 0.44, 'SW'], [cSz.x * 0.36, cSz.z * 0.44, 'SE']]) {
      add(`Foyer_ConsoleCraft_Leg_${tag}`, lg.clone(), foyerWoodDark, [cC.x + lx, cb.min.y + legH * 0.5, cC.z + lz], [0, 0, 0], atlas);
    }
    lg.dispose();
    const pts = [new THREE.Vector2(0, 0), new THREE.Vector2(0.06, 0), new THREE.Vector2(0.095, 0.13), new THREE.Vector2(0.05, 0.28), new THREE.Vector2(0.045, 0.32)];
    add('Vase_Foyer_Sculpted', applyBoxUv(new THREE.LatheGeometry(pts, 18), uv1), mats.vaseClay, [cC.x, cb.max.y, cC.z - 0.22], [0, 0, 0], atlas);
    add('Prop_Leaf_FoyerBranch', applyBoxUv(new THREE.CylinderGeometry(0.005, 0.009, 0.46, 6), uv1), mats.branch, [cC.x, cb.max.y + 0.42, cC.z - 0.22], [0.18, 0.2, 0.14], atlas);
    add('Foyer_KeyTray', buildChamferedBox(0.14, 0.012, 0.22, 0.004, uv1), mats.brass, [cC.x, cb.max.y + 0.006, cC.z + 0.26], [0, -0.06, 0], atlas);
    hideOld(consoleM);
    hideOld(vase);
  }
  return group.children.length;
}

export function upgradeRoomsDetail({ root, registerMesh }) {
  const mats = makeSharedMats(root);
  const familyParts = upgradeFamilyTeaRoom({ root, registerMesh, mats });
  const studyParts = upgradeStudy1F({ root, registerMesh, mats });
  const foyerParts = upgradeFoyer1F({ root, registerMesh, mats });
  return { familyParts, studyParts, foyerParts };
}
