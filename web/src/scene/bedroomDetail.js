import * as THREE from 'three';
import { COLLECTIONS, USER_DATA_KEYS } from '../config/sceneContract.js';
import { applyBoxUv } from './livingProps.js';
import { buildChamferedBox, buildTaperedLeg } from './furnitureGeometry.js';
import { buildPillowGeometry, SOFT_FURNISHING_PROFILES } from './softFurnishing.js';
import {
  boxOf,
  buildDrapedBlanketGeom,
  cloneBrassMat,
  cloneFabricMat,
  cloneWoodMat,
  findBaseMaterials,
  getAtlas,
  hideOld,
  readUv1,
} from './roomDetailHelpers.js';

/**
 * Phase 4B · 全屋卧室套房精细节升级（二层主卧、二层东次卧、一层长辈房、一层花园客房）
 *
 * 蓬松垂边绗缝被 + 床尾盖毯 + 斜靠睡枕/腰枕 + 竖向绗缝软包床头 + 倒角双抽屉床头柜 +
 * 补全漂浮灯罩底座 + 床头生活小物 + 主卧软包床尾凳 + 东次卧编织地毯。
 */

const BED_PREFIXES = Object.freeze([
  { prefix: 'Bed4_Master2F', collection: COLLECTIONS.secondFloor, throwHex: '#a6553b', accentHex: '#a8573d', addRug: false },
  { prefix: 'Bed3_2F', collection: COLLECTIONS.secondFloor, throwHex: '#d5cbb8', accentHex: '#6c7c69', addRug: true },
  { prefix: 'Bed1_Elder', collection: COLLECTIONS.interiorFurniture, throwHex: '#cfc4b0', accentHex: '#8d644a', addRug: false },
  { prefix: 'Bed2_Guest', collection: COLLECTIONS.interiorFurniture, throwHex: '#667564', accentHex: '#b36b4c', addRug: false },
]);

function buildNightstandAndProps({ nsMesh, lampShade, hasLampBase, side, facingAngle, uv1, mats, add }) {
  const nsUv1 = readUv1(nsMesh) || uv1;
  const b = boxOf(nsMesh);
  const c = b.getCenter(new THREE.Vector3());
  const sz = b.getSize(new THREE.Vector3());
  const floorY = b.min.y;
  const topY = b.max.y;
  const w = Math.max(sz.x, sz.z);
  const d = Math.min(sz.x, sz.z);
  const legH = 0.11;
  const bodyH = Math.max(0.24, sz.y - legH - 0.025);
  const qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), facingAngle);
  const v = new THREE.Vector3();

  const place = (name, geom, mat, lx, ly, lz, ry = 0) => {
    v.set(lx, ly, lz).applyQuaternion(qYaw);
    const m = add(name, geom, mat, [c.x + v.x, floorY + v.y, c.z + v.z]);
    const qLoc = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry);
    m.quaternion.copy(qYaw).multiply(qLoc);
    return m;
  };

  place(`${nsMesh.name}_Top`, buildChamferedBox(w + 0.024, 0.026, d + 0.024, 0.006, nsUv1), mats.wood, 0, topY - floorY - 0.013, 0);
  place(`${nsMesh.name}_Case`, buildChamferedBox(w - 0.01, bodyH, d - 0.02, 0.005, nsUv1), mats.woodDark, 0, legH + bodyH * 0.5, 0);
  const dH = bodyH * 0.43;
  for (const [di, dy] of [[0, legH + bodyH * 0.27], [1, legH + bodyH * 0.73]]) {
    place(`${nsMesh.name}_Drawer_${di}`, buildChamferedBox(w - 0.04, dH, 0.018, 0.004, nsUv1), mats.wood, 0, dy, d * 0.5 - 0.006);
    place(`${nsMesh.name}_Pull_${di}`, applyBoxUv(new THREE.BoxGeometry(0.085, 0.008, 0.014), nsUv1), mats.brass, 0, dy, d * 0.5 + 0.010);
  }
  const legG = buildTaperedLeg(0.018, 0.011, legH + 0.01, nsUv1, 8);
  for (const [lx, lz, tag] of [[-w * 0.4, -d * 0.38, 'BL'], [w * 0.4, -d * 0.38, 'BR'], [-w * 0.4, d * 0.38, 'FL'], [w * 0.4, d * 0.38, 'FR']]) {
    place(`${nsMesh.name}_Leg_${tag}`, legG.clone(), mats.woodDark, lx, legH * 0.5, lz);
  }
  legG.dispose();

  if (lampShade && !hasLampBase) {
    const sb = boxOf(lampShade);
    const sc = sb.getCenter(new THREE.Vector3());
    const stemH = Math.max(0.06, sb.min.y - topY + 0.04);
    const pts = [
      new THREE.Vector2(0, 0), new THREE.Vector2(0.056, 0), new THREE.Vector2(0.060, 0.014),
      new THREE.Vector2(0.048, stemH * 0.48), new THREE.Vector2(0.024, stemH * 0.85), new THREE.Vector2(0.016, stemH),
    ];
    add(`${nsMesh.name}_LampBase`, applyBoxUv(new THREE.LatheGeometry(pts, 14), nsUv1, 1.0), mats.ceramicDark, [sc.x, topY, sc.z]);
    add(`${nsMesh.name}_LampCollar`, applyBoxUv(new THREE.CylinderGeometry(0.018, 0.020, 0.016, 12), nsUv1), mats.brass, [sc.x, topY + stemH * 0.9, sc.z]);
  }

  if (side === 'L') {
    place(`Book_${nsMesh.name}_0`, applyBoxUv(new THREE.BoxGeometry(0.15, 0.024, 0.21), nsUv1), mats.bookBlue, 0.10, topY - floorY + 0.012, 0.08, 0.14);
    place(`Book_${nsMesh.name}_1`, applyBoxUv(new THREE.BoxGeometry(0.135, 0.020, 0.19), nsUv1), mats.bookCream, 0.10, topY - floorY + 0.034, 0.08, -0.09);
  } else {
    place(`Cup_${nsMesh.name}_Tray`, applyBoxUv(new THREE.BoxGeometry(0.14, 0.008, 0.11), nsUv1), mats.woodDark, -0.10, topY - floorY + 0.004, 0.09, -0.12);
    place(`Cup_${nsMesh.name}_Mug`, applyBoxUv(new THREE.CylinderGeometry(0.034, 0.030, 0.072, 14), nsUv1, 1.0), mats.ceramicWarm, -0.12, topY - floorY + 0.044, 0.09);
    place(`Vase_${nsMesh.name}_Bud`, applyBoxUv(new THREE.CylinderGeometry(0.018, 0.028, 0.095, 14), nsUv1, 1.0), mats.ceramicDark, -0.055, topY - floorY + 0.052, 0.075);
  }
  hideOld(nsMesh);
}

function upgradeMasterBench({ root, mats, add }) {
  let bench = null;
  root.traverse((o) => {
    if (o.isMesh && o.name === 'Master2F_Bench') bench = o;
  });
  if (!bench) return;
  const b = boxOf(bench);
  const c = b.getCenter(new THREE.Vector3());
  const sz = b.getSize(new THREE.Vector3());
  const uv1 = readUv1(bench);
  const atlasId = getAtlas(bench, 'lm_arch_2f');
  const floorY = b.min.y;
  const frameY = b.max.y - 0.09;

  add('Master2F_BenchCraft_Frame', buildChamferedBox(sz.x, 0.042, sz.z, 0.007, uv1), mats.wood, [c.x, frameY, c.z], [0, 0, 0], atlasId);
  const legH = frameY - floorY;
  const legG = buildTaperedLeg(0.022, 0.014, legH, uv1, 10);
  for (const [lx, lz, tag] of [[-sz.x * 0.44, -sz.z * 0.38, 'NW'], [sz.x * 0.44, -sz.z * 0.38, 'NE'], [-sz.x * 0.44, sz.z * 0.38, 'SW'], [sz.x * 0.44, sz.z * 0.38, 'SE']]) {
    add(`Master2F_BenchCraft_Leg_${tag}`, legG.clone(), mats.woodDark, [c.x + lx, floorY + legH * 0.5, c.z + lz], [0, 0, 0], atlasId);
  }
  legG.dispose();
  for (let i = -2; i <= 2; i++) {
    add(`Master2F_BenchCraft_Slat_${i + 2}`, buildChamferedBox(sz.x - 0.16, 0.016, 0.042, 0.003, uv1), mats.woodDark, [c.x, floorY + 0.12, c.z + i * 0.068], [0, 0, 0], atlasId);
  }
  const cush = buildPillowGeometry({ size: [sz.x - 0.05, 0.095, sz.z - 0.04], profile: SOFT_FURNISHING_PROFILES.seatCushion, seed: 411, uv1Constant: uv1, slices: 26, stacks: 10 });
  add('Cushion_Master2F_BenchPad', cush, mats.linenCream, [c.x, frameY + 0.064, c.z], [0, 0, 0], atlasId);
  add('Cushion_Master2F_BenchThrow', buildDrapedBlanketGeom(0.42, sz.z + 0.04, 0.028, 0.02, 0.09, 3.2, uv1, 10, 8), mats.terracotta, [c.x + sz.x * 0.28, frameY + 0.122, c.z], [0, 0.08, 0], atlasId);
  hideOld(bench);
}

export function upgradeBedrooms({ root, registerMesh }) {
  const base = findBaseMaterials(root);
  let upgradedBeds = 0;
  let totalParts = 0;

  for (const cfg of BED_PREFIXES) {
    const nodes = { pillows: [], accents: [], legs: [] };
    root.traverse((o) => {
      if (!o.isMesh || o.userData?.__phase4aReplaced || !o.name.startsWith(`${cfg.prefix}_`)) return;
      const t = o.name.slice(cfg.prefix.length + 1);
      if (t === 'Mattress') nodes.mattress = o;
      else if (t === 'Duvet') nodes.duvet = o;
      else if (t === 'Headboard') nodes.headboard = o;
      else if (t === 'HeadPad') nodes.headPad = o;
      else if (t === 'NS_L') nodes.nsL = o;
      else if (t === 'NS_R') nodes.nsR = o;
      else if (t === 'LampShade_L') nodes.lampL = o;
      else if (t === 'LampShade_R') nodes.lampR = o;
      else if (t === 'LampBase_L') nodes.lampBaseL = o;
      else if (t === 'LampBase_R') nodes.lampBaseR = o;
      else if (t.startsWith('Pillow_')) nodes.pillows.push(o);
      else if (t.startsWith('AccentPil_')) nodes.accents.push(o);
      else if (t.startsWith('Leg_')) nodes.legs.push(o);
    });
    if (!nodes.mattress || !nodes.headboard) continue;

    const group = new THREE.Group();
    group.name = `${cfg.prefix}_Phase4B`;
    group.userData[USER_DATA_KEYS.collection] = cfg.collection;
    root.add(group);

    const mBox = boxOf(nodes.mattress);
    const hBox = boxOf(nodes.headboard);
    const mC = mBox.getCenter(new THREE.Vector3());
    const hC = hBox.getCenter(new THREE.Vector3());
    const mSz = mBox.getSize(new THREE.Vector3());
    const facingAngle = Math.atan2(mC.x - hC.x, mC.z - hC.z);
    const qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), facingAngle);
    const bedW = Math.abs(Math.sin(facingAngle)) > 0.5 ? mSz.z : mSz.x;
    const bedL = Math.abs(Math.sin(facingAngle)) > 0.5 ? mSz.x : mSz.z;
    const uv1 = readUv1(nodes.duvet || nodes.mattress);
    const atlasId = getAtlas(nodes.duvet || nodes.mattress, cfg.collection === COLLECTIONS.secondFloor ? 'lm_arch_2f' : 'lm_interior_1f');

    const mats = {
      wood: cloneWoodMat(base.wood, `WoodWalnut_Bed_${cfg.prefix}`, 1.04),
      woodDark: cloneWoodMat(base.wood, `WoodWalnut_BedTrim_${cfg.prefix}`, 0.86),
      brass: cloneBrassMat(base.brass, `Brass_${cfg.prefix}`),
      linenCream: cloneFabricMat(`FabricLinen_Bed_${cfg.prefix}`, base.linen, '#ebe3d5', 0.92),
      duvet: cloneFabricMat(`FabricDuvet_${cfg.prefix}`, nodes.duvet?.material || base.linen, null, 0.93),
      throwMat: cloneFabricMat(`FabricThrow_${cfg.prefix}`, base.linen, cfg.throwHex, 0.94),
      accent: cloneFabricMat(`FabricAccent_${cfg.prefix}`, base.linen, cfg.accentHex, 0.92),
      headPad: cloneFabricMat(`FabricHeadPad_${cfg.prefix}`, base.charcoal, '#766e64', 0.92),
      terracotta: cloneFabricMat(`FabricBenchThrow_${cfg.prefix}`, base.linen, '#a6553b', 0.94),
      rug: cloneFabricMat(`FabricRug_${cfg.prefix}`, base.linen, '#b9ae98', 0.96),
      ceramicWarm: new THREE.MeshPhysicalMaterial({ name: `CeramicWarm_${cfg.prefix}`, color: '#e6dfd1', roughness: 0.42, specularIntensity: 0.36 }),
      ceramicDark: new THREE.MeshPhysicalMaterial({ name: `CeramicDark_${cfg.prefix}`, color: '#4c4944', roughness: 0.50, specularIntensity: 0.34 }),
      bookBlue: new THREE.MeshPhysicalMaterial({ name: `BookBlue_${cfg.prefix}`, color: '#334863', roughness: 0.78 }),
      bookCream: new THREE.MeshPhysicalMaterial({ name: `BookCream_${cfg.prefix}`, color: '#d8cdb8', roughness: 0.82 }),
    };

    const add = (name, geom, mat, pos, rot = [0, 0, 0], customAtlas = atlasId) => {
      const m = new THREE.Mesh(geom, mat);
      m.name = name;
      m.position.set(...pos);
      m.rotation.set(...rot);
      m.userData.lightmap_atlas = customAtlas;
      group.add(m);
      registerMesh(m);
      totalParts += 1;
      return m;
    };

    const v = new THREE.Vector3();
    const placeLocal = (name, geom, mat, lx, ly, lz, rx = 0, ry = 0, rz = 0) => {
      v.set(lx, 0, lz).applyQuaternion(qYaw);
      const m = add(name, geom, mat, [mC.x + v.x, ly, mC.z + v.z]);
      const qLoc = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'XYZ'));
      m.quaternion.copy(qYaw).multiply(qLoc);
      return m;
    };

    // 1. Sculpted draped quilted duvet + folded cuff + foot throw blanket (tucked cleanly above bed frame lip)
    placeLocal(`Cushion_${cfg.prefix}_DuvetCraft`, buildDrapedBlanketGeom(bedW + 0.10, bedL * 0.64, 0.078, 0.105, 0.055, upgradedBeds * 2.3 + 1.1, uv1), mats.duvet, 0, mBox.max.y + 0.044, bedL * 0.13);
    placeLocal(`Cushion_${cfg.prefix}_DuvetCuff`, buildPillowGeometry({ size: [bedW + 0.06, 0.072, 0.24], profile: SOFT_FURNISHING_PROFILES.seatCushion, seed: 101 + upgradedBeds, uv1Constant: uv1, slices: 18, stacks: 6 }), mats.linenCream, 0, mBox.max.y + 0.068, -bedL * 0.17);
    placeLocal(`Cushion_${cfg.prefix}_Throw`, buildDrapedBlanketGeom(bedW + 0.16, 0.48, 0.036, 0.145, 0.028, upgradedBeds * 4.1 + 2.7, uv1, 16, 6), mats.throwMat, 0, mBox.max.y + 0.118, bedL * 0.26);
    hideOld(nodes.duvet);

    // 2. Plump propped sleeping pillows + leaning accent cushions
    [-bedW * 0.24, bedW * 0.24].forEach((px, pi) => {
      placeLocal(`Pillow_${cfg.prefix}_Sleep_${pi}`, buildPillowGeometry({ size: [0.64, 0.17, 0.42], profile: SOFT_FURNISHING_PROFILES.throwPillow, seed: 200 + upgradedBeds * 13 + pi * 7, uv1Constant: uv1, slices: 18, stacks: 8 }), mats.linenCream, px, mBox.max.y + 0.145, -bedL * 0.37, 0.44, pi === 0 ? 0.05 : -0.05, 0);
      placeLocal(`Cushion_${cfg.prefix}_Accent_${pi}`, buildPillowGeometry({ size: [0.46, 0.15, 0.30], profile: SOFT_FURNISHING_PROFILES.throwPillow, seed: 300 + upgradedBeds * 17 + pi * 11, uv1Constant: uv1, slices: 18, stacks: 8 }), mats.accent, px * 0.82, mBox.max.y + 0.135, -bedL * 0.25, 0.52, pi === 0 ? 0.11 : -0.10, 0);
    });
    nodes.pillows.forEach(hideOld);
    nodes.accents.forEach(hideOld);

    // 3. Vertical-channeled upholstered headboard + walnut cap trim (own headboard UV1 island)
    if (nodes.headPad) {
      const headUv1 = readUv1(nodes.headPad);
      const pb = boxOf(nodes.headPad);
      const pSz = pb.getSize(new THREE.Vector3());
      const pw = Math.max(pSz.x, pSz.z);
      const nCh = 6;
      const cw = pw / nCh;
      const pCenterY = pb.getCenter(new THREE.Vector3()).y;
      for (let i = 0; i < nCh; i++) {
        placeLocal(`Cushion_${cfg.prefix}_HeadCh_${i}`, buildPillowGeometry({ size: [cw * 0.98, pSz.y * 1.02, 0.085], profile: SOFT_FURNISHING_PROFILES.seatCushion, seed: 500 + upgradedBeds * 23 + i, uv1Constant: headUv1, slices: 14, stacks: 6 }), mats.headPad, -pw * 0.5 + cw * (i + 0.5), pCenterY, -bedL * 0.5 - 0.015);
      }
      placeLocal(`${cfg.prefix}_HeadCap`, buildChamferedBox(bedW + 0.24, 0.045, 0.12, 0.008, readUv1(nodes.headboard)), mats.wood, 0, hBox.max.y + 0.01, -bedL * 0.5 - 0.045);
      hideOld(nodes.headPad);
    }

    // 4. Nightstands, missing lamp bases & bedside props
    if (nodes.nsL) buildNightstandAndProps({ nsMesh: nodes.nsL, lampShade: nodes.lampL, hasLampBase: Boolean(nodes.lampBaseL), side: 'L', facingAngle, uv1, mats, add });
    if (nodes.nsR) buildNightstandAndProps({ nsMesh: nodes.nsR, lampShade: nodes.lampR, hasLampBase: Boolean(nodes.lampBaseR), side: 'R', facingAngle, uv1, mats, add });

    // 5. Woven bedside rug for East Suite + bed-end bench for Master2F
    if (cfg.addRug) {
      const floorY = nodes.legs[0] ? boxOf(nodes.legs[0]).min.y : mBox.min.y - 0.28;
      placeLocal(`${cfg.prefix}_WovenRug`, buildChamferedBox(bedW + 1.15, 0.014, bedL + 0.72, 0.004, uv1), mats.rug, 0, floorY + 0.008, 0.22);
    }
    if (cfg.prefix === 'Bed4_Master2F') upgradeMasterBench({ root, mats, add });
    upgradedBeds += 1;
  }

  return { upgradedBeds, totalParts };
}
