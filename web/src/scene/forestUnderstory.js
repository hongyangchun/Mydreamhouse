import * as THREE from 'three';
import { COLLECTIONS, LANDMARKS, USER_DATA_KEYS } from '../config/sceneContract.js';
import { applyBoxUv } from './livingProps.js';

/**
 * Phase 4A · 林下自然地被与庭院樱花树根部自然化（纯网页端 GPU Instancing + 程序化地被）
 *
 * 1. 窗外森林树干接草地处（InstancedMesh 仅 3 次 draw call）：低矮林下蕨/灌丛、
 *    根际苔藓/落叶腐殖垫、林间苔石，消除「光秃树干直插纯平绿草地」。
 * 2. 庭院樱花树基座：替换纯绿光滑塑料圆盘 `Courtyard_Cherry_Moss`，改以暗色碎石腐殖土丘、
 *    不规则深绿绒苔块、河卵石、沿石及矮麦冬叶丛 + 密集落樱，并继承 `lm_courtyard` 光图。
 */

function seededRand(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/** 4-frond curved woodland fern / low shrub cluster geometry (single draw call instanced). */
function createFernClusterGeometry() {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  let vertOffset = 0;
  const fronds = 5;
  for (let f = 0; f < fronds; f++) {
    const yaw = (f / fronds) * Math.PI * 2 + (f % 2) * 0.28;
    const len = 0.42 + (f % 3) * 0.09;
    const wMax = 0.13 + (f % 2) * 0.03;
    const droop = 0.18 + (f % 3) * 0.05;
    const segs = 4;
    const ca = Math.cos(yaw);
    const sa = Math.sin(yaw);
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const r = t * len;
      const y = 0.04 + Math.sin(t * Math.PI * 0.72) * (0.28 - droop * 0.45) - t * t * droop * 0.35;
      const w = wMax * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.88)) * (1 - t * 0.25);
      const lx = r * ca;
      const lz = r * sa;
      const px = -sa * w;
      const pz = ca * w;
      positions.push(lx - px, y, lz - pz, lx, y + 0.022 * (1 - t), lz, lx + px, y, lz + pz);
      normals.push(-sa * 0.25, 0.94, ca * 0.25, 0, 1, 0, sa * 0.25, 0.94, -ca * 0.25);
      uvs.push(0, t, 0.5, t, 1, t);
      if (s < segs) {
        const b = vertOffset + s * 3;
        indices.push(b, b + 3, b + 4, b, b + 4, b + 1, b + 1, b + 4, b + 5, b + 1, b + 5, b + 2);
      }
    }
    vertOffset += (segs + 1) * 3;
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/** Irregular low dome for mossy root-collar / fallen leaf litter mat. */
function createLitterMoundGeometry() {
  const geom = new THREE.SphereGeometry(0.65, 10, 5, 0, Math.PI * 2, 0, Math.PI * 0.5);
  const pos = geom.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ang = Math.atan2(z, x);
    const warp = 1.0 + 0.18 * Math.sin(ang * 3.0 + 0.7) + 0.10 * Math.cos(ang * 5.0);
    pos.setXYZ(i, x * warp, y * 0.19, z * warp);
  }
  geom.computeVertexNormals();
  return geom;
}

/** Sculpted mossy woodland pebble / boulder. */
function createOrganicRockGeometry(seed = 1, radius = 0.22) {
  const geom = new THREE.IcosahedronGeometry(radius, 1);
  const pos = geom.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n = 1.0 + 0.16 * Math.sin(x * 11 + seed) * Math.cos(z * 13 + seed * 1.7) + 0.08 * Math.sin(y * 17);
    pos.setXYZ(i, x * n * 1.18, y * n * 0.62, z * n);
  }
  geom.computeVertexNormals();
  return geom;
}

function collectVisibleForestTrunks(root) {
  const trunks = [];
  const seen = new Set();
  const pos = new THREE.Vector3();
  root.traverse((obj) => {
    const nm = obj.name || '';
    if (!nm.startsWith('Forest_') && !nm.startsWith('BorderAccent_') && nm !== 'Treehouse_AncientTree') return;
    if (nm.includes('FarShore')) return;
    obj.getWorldPosition(pos);
    // Keep only near/mid woods visible from hero cameras (avoid house footprint & south lake)
    if (Math.abs(pos.x) > 44 || pos.z < -44 || pos.z > 15) return;
    if (Math.abs(pos.x) < 12.8 && pos.z > -14.8 && pos.z < 5.5) return;
    const key = `${Math.round(pos.x * 2)},${Math.round(pos.z * 2)}`;
    if (seen.has(key)) return;
    seen.add(key);
    trunks.push([pos.x, pos.y, pos.z]);
  });
  return trunks;
}

/**
 * Add GPU-instanced forest understory (ferns, mossy leaf-litter collars, small stones)
 * around visible forest tree trunks (3 draw calls total).
 */
export function buildForestUnderstory({ root, scene }) {
  const trunks = collectVisibleForestTrunks(root);
  if (!trunks.length) return { trunkCount: 0, drawCalls: 0 };
  const rand = seededRand(404101);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  const fernGeom = createFernClusterGeometry();
  const fernMat = new THREE.MeshStandardMaterial({
    name: 'ForestUnderstoryFern', color: '#ffffff', roughness: 0.88, metalness: 0.0,
    envMapIntensity: 0.34, side: THREE.DoubleSide,
  });
  const litterGeom = createLitterMoundGeometry();
  const litterMat = new THREE.MeshStandardMaterial({
    name: 'ForestLeafLitter', color: '#ffffff', roughness: 0.94, metalness: 0.0, envMapIntensity: 0.32,
  });
  const rockGeom = createOrganicRockGeometry(7, 0.24);
  const rockMat = new THREE.MeshStandardMaterial({
    name: 'ForestMossStone', color: '#ffffff', roughness: 0.86, metalness: 0.0, envMapIntensity: 0.36,
  });

  const fernTransforms = [];
  const litterTransforms = [];
  const rockTransforms = [];
  const fernPalette = ['#23441b', '#2d5220', '#1e3a18', '#385824', '#2b4922'];
  const litterPalette = ['#313820', '#3d3322', '#28361b', '#463826'];
  const rockPalette = ['#4b4d48', '#3e423a', '#55544d'];

  for (const [tx, ty, tz] of trunks) {
    const baseY = Math.max(-0.22, Math.min(ty, 0.45));
    // 1–2 organic moss/leaf-litter mats hugging the root flare
    litterTransforms.push({
      x: tx + (rand() - 0.5) * 0.25, y: baseY - 0.02, z: tz + (rand() - 0.5) * 0.25,
      ry: rand() * Math.PI * 2, sx: 1.3 + rand() * 1.1, sy: 0.8 + rand() * 0.5, sz: 1.2 + rand() * 1.0,
      col: litterPalette[Math.floor(rand() * litterPalette.length)],
    });
    // 2–4 fern/shrub clusters around each trunk base
    const nFerns = 2 + Math.floor(rand() * 3);
    for (let k = 0; k < nFerns; k++) {
      const ang = (k / nFerns) * Math.PI * 2 + rand() * 1.1;
      const dist = 0.45 + rand() * 1.35;
      const sc = 0.72 + rand() * 0.95;
      fernTransforms.push({
        x: tx + Math.cos(ang) * dist, y: baseY - 0.02, z: tz + Math.sin(ang) * dist,
        ry: rand() * Math.PI * 2, sx: sc, sy: sc * (0.85 + rand() * 0.45), sz: sc,
        col: fernPalette[Math.floor(rand() * fernPalette.length)],
      });
    }
    if (rand() < 0.42) {
      const ang = rand() * Math.PI * 2;
      const dist = 0.55 + rand() * 1.1;
      const sc = 0.65 + rand() * 0.9;
      rockTransforms.push({
        x: tx + Math.cos(ang) * dist, y: baseY + 0.02, z: tz + Math.sin(ang) * dist,
        ry: rand() * Math.PI * 2, sx: sc * 1.2, sy: sc * 0.75, sz: sc,
        col: rockPalette[Math.floor(rand() * rockPalette.length)],
      });
    }
  }

  const makeInstanced = (name, geom, mat, items) => {
    const mesh = new THREE.InstancedMesh(geom, mat, items.length);
    mesh.name = name; mesh.receiveShadow = true; mesh.castShadow = false;
    items.forEach((it, idx) => {
      dummy.position.set(it.x, it.y, it.z); dummy.rotation.set(0, it.ry, 0); dummy.scale.set(it.sx, it.sy, it.sz);
      dummy.updateMatrix(); mesh.setMatrixAt(idx, dummy.matrix); mesh.setColorAt(idx, color.set(it.col));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    scene.add(mesh);
    return mesh;
  };
  makeInstanced('Forest_Understory_Ferns', fernGeom, fernMat, fernTransforms);
  makeInstanced('Forest_Understory_Litter', litterGeom, litterMat, litterTransforms);
  makeInstanced('Forest_Understory_Rocks', rockGeom, rockMat, rockTransforms);
  return { trunkCount: trunks.length, ferns: fernTransforms.length, litter: litterTransforms.length, rocks: rockTransforms.length, drawCalls: 3 };
}

/**
 * Replace the flat green plastic saucer `Courtyard_Cherry_Moss` with natural dark gravel/loam,
 * organic velvet-moss hummocks, river pebbles, dwarf mondo-grass blades, and dense fallen petals.
 */
export function buildCourtyardCherryBase({ root, registerMesh }) {
  const [cx, , cz] = LANDMARKS.courtyardCherry;
  const rand = seededRand(202641);
  let uv1Const = [0.5, 0.5];
  let atlasId = 'lm_courtyard';

  root.traverse((obj) => {
    if (!obj.isMesh) return;
    if (obj.name === 'Courtyard_Cherry_Curb' && obj.geometry?.attributes?.uv1) {
      const a = obj.geometry.attributes.uv1;
      uv1Const = [a.getX(0), a.getY(0)];
      atlasId = obj.userData?.lightmap_atlas || 'lm_courtyard';
    }
  });

  const group = new THREE.Group();
  group.name = 'Courtyard_CherryBase_Natural';
  group.userData[USER_DATA_KEYS.collection] = COLLECTIONS.courtyardBridge;
  root.add(group);

  const soilMat = new THREE.MeshPhysicalMaterial({
    name: 'CourtyardCherrySoil', color: '#38322a', roughness: 0.94, metalness: 0.0, specularIntensity: 0.18,
  });
  const mossMat = new THREE.MeshPhysicalMaterial({
    name: 'CourtyardCherryMossNatural', color: '#3f5c2d', roughness: 0.92, metalness: 0.0, sheen: 0.35, sheenRoughness: 0.85,
  });
  const pebbleMat = new THREE.MeshPhysicalMaterial({
    name: 'CourtyardCherryPebble', color: '#585650', roughness: 0.72, metalness: 0.0, specularIntensity: 0.30,
  });
  const grassMat = new THREE.MeshPhysicalMaterial({
    name: 'CourtyardCherryGrass', color: '#284a22', roughness: 0.78, metalness: 0.0, side: THREE.DoubleSide,
  });

  const addPart = (name, geom, mat, pos, rot = [0, 0, 0], scale = [1, 1, 1]) => {
    applyBoxUv(geom, uv1Const, 0.8);
    const m = new THREE.Mesh(geom, mat);
    m.name = name; m.position.set(...pos); m.rotation.set(...rot); m.scale.set(...scale);
    m.userData.lightmap_atlas = atlasId; group.add(m); registerMesh(m);
    return m;
  };

  // 1. Sculpted dark gravel-loam earth bed slightly mounded around root flare
  const bedGeom = new THREE.CylinderGeometry(1.18, 1.24, 0.11, 28, 3);
  const bPos = bedGeom.attributes.position;
  for (let i = 0; i < bPos.count; i++) {
    const x = bPos.getX(i);
    const y = bPos.getY(i);
    const z = bPos.getZ(i);
    if (y > 0) {
      const r = Math.hypot(x, z);
      const mound = Math.exp(-r * r * 1.4) * 0.075 + 0.014 * Math.sin(x * 5.2) * Math.cos(z * 5.8);
      bPos.setY(i, y + mound);
    }
  }
  bedGeom.computeVertexNormals();
  addPart('Cherry_Moss_SoilBed', bedGeom, soilMat, [cx, 0.075, cz]);

  // 2. 5 organic low velvet-moss hummocks nestled around the trunk collar
  for (let i = 0; i < 5; i++) {
    const ang = (i / 5) * Math.PI * 2 + 0.35;
    const dist = 0.42 + rand() * 0.36;
    const geom = createLitterMoundGeometry();
    addPart(
      `Cherry_Moss_Hummock_${i}`, geom, mossMat,
      [cx + Math.cos(ang) * dist, 0.115, cz + Math.sin(ang) * dist],
      [0, rand() * Math.PI * 2, 0],
      [0.48 + rand() * 0.35, 0.45 + rand() * 0.35, 0.42 + rand() * 0.30]
    );
  }

  // 3. 14 scattered river pebbles + 2 low accent garden stones
  for (let i = 0; i < 16; i++) {
    const isAccent = i < 2;
    const ang = isAccent ? (i === 0 ? 2.35 : -0.75) : rand() * Math.PI * 2;
    const dist = isAccent ? 0.78 : 0.48 + rand() * 0.58;
    const r = isAccent ? 0.14 : 0.038 + rand() * 0.032;
    const geom = createOrganicRockGeometry(i + 13, r);
    addPart(
      `Cherry_Moss_Pebble_${i}`, geom, pebbleMat,
      [cx + Math.cos(ang) * dist, isAccent ? 0.13 : 0.125, cz + Math.sin(ang) * dist],
      [rand() * 0.25, rand() * Math.PI * 2, rand() * 0.25]
    );
  }

  // 4. 4 subtle dwarf mondo-grass / fern tufts + 12 fallen cherry petals on the dark bed
  for (let i = 0; i < 4; i++) {
    const ang = 0.6 + i * 1.55 + rand() * 0.25;
    const dist = 0.88 + rand() * 0.12;
    const sc = 0.42 + rand() * 0.16;
    addPart(
      `Cherry_Moss_Tuft_${i}`, createFernClusterGeometry(), grassMat,
      [cx + Math.cos(ang) * dist, 0.11, cz + Math.sin(ang) * dist],
      [0, rand() * Math.PI * 2, 0],
      [sc, sc * 0.85, sc]
    );
  }
  const petalMat = new THREE.MeshPhysicalMaterial({
    name: 'CourtyardBedPetal', color: '#f8cadc', roughness: 0.72, side: THREE.DoubleSide,
  });
  for (let i = 0; i < 12; i++) {
    const ang = rand() * Math.PI * 2;
    const dist = 0.38 + rand() * 0.72;
    const pg = new THREE.PlaneGeometry(0.065, 0.048);
    pg.rotateX(-Math.PI * 0.5);
    addPart(
      `Cherry_Moss_Petal_${i}`, pg, petalMat,
      [cx + Math.cos(ang) * dist, 0.165 + (1.1 - dist) * 0.03, cz + Math.sin(ang) * dist],
      [rand() * 0.2, rand() * Math.PI * 2, rand() * 0.2]
    );
  }

  return { parts: group.children.length };
}
