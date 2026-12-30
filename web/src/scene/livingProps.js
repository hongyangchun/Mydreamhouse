import * as THREE from 'three';
import { blenderToThree, ELEVATIONS } from '../config/sceneContract.js';
import { buildPillowGeometry, SOFT_FURNISHING_PROFILES, mulberry32 } from './softFurnishing.js';

/**
 * Sunfall 2B · 客厅克制的生活物件（纯网页端程序化，不改 GLB、不重烘）
 *
 * 反假十条要求「有人住」的痕迹，但要克制：本轮放 6 组 / 8 件小物：
 * 东侧坐垫上一条叠放的盖毯、茶几上一本摊开的画册、炉边椅旁三本书、沙发东南一盆绿植、
 * 炉边一块蒲团、沙发座上一本杂志。
 *
 * 光照：每件物件在摆放点向下射线取承托面（地毯 / 座垫 / 桌面）的光图 UV1 与图集，
 * 把这对 UV 常量写进自身几何的 uv1，于是运行时物件走和家具完全相同的光图 GI 通路
 * （registerMesh → getAtlasMaterial → attachLightmapShader），亮度与周围一致、不靠 IBL 硬凑。
 * 名字带 Book / Cushion / Leaf 的物件自动不进碰撞（sceneLoader.isHighPolyNonCollider）。
 */

const Z1 = ELEVATIONS.floor1Z;
const deg = THREE.MathUtils.degToRad;

export const LIVING_PROP_MATERIALS = Object.freeze({
  throwLinen: { color: '#a8543a', roughness: 0.92, sheen: 0.5 },
  sageLinen: { color: '#5d7466', roughness: 0.92, sheen: 0.5 },
  paper: { color: '#efe6d2', roughness: 0.86, sheen: 0.0, texture: 'openPage' },
  magazineCover: { color: '#ffffff', roughness: 0.72, sheen: 0.0, texture: 'magazineCover' },
  coverGreen: { color: '#2f3a33', roughness: 0.7, sheen: 0.0 },
  bookRed: { color: '#8a2e2a', roughness: 0.75, sheen: 0.0 },
  bookBlue: { color: '#2b3f66', roughness: 0.75, sheen: 0.0 },
  bookOchre: { color: '#a8782e', roughness: 0.78, sheen: 0.0 },
  potCeramic: { color: '#3b3a3c', roughness: 0.55, sheen: 0.0 },
  soil: { color: '#2a1f17', roughness: 1.0, sheen: 0.0 },
  leaf: { color: '#3d6b36', roughness: 0.62, sheen: 0.0 },
});

function makePaperTexture(kind) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  if (!g) return null;
  if (kind === 'openPage') {
    g.fillStyle = '#efe6d2';
    g.fillRect(0, 0, 256, 256);
    const gutter = g.createLinearGradient(0, 0, 28, 0);
    gutter.addColorStop(0, 'rgba(55,44,32,0.22)');
    gutter.addColorStop(1, 'rgba(55,44,32,0)');
    g.fillStyle = gutter;
    g.fillRect(0, 0, 28, 256);
    g.fillStyle = 'rgba(72,62,50,0.34)';
    g.fillRect(36, 32, 184, 88);
    g.fillStyle = 'rgba(218,205,182,0.85)';
    g.fillRect(44, 40, 168, 72);
    g.fillStyle = 'rgba(65,58,50,0.45)';
    for (let y = 138; y < 226; y += 11) {
      g.fillRect(36, y, y > 214 ? 110 : 182, 3);
    }
  } else {
    g.fillStyle = '#eae2d2';
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#1f2326';
    g.fillRect(22, 18, 212, 22);
    g.fillStyle = '#eae2d2';
    g.fillRect(32, 26, 92, 6);
    g.fillStyle = '#48564e';
    g.fillRect(22, 54, 212, 146);
    g.fillStyle = '#8b998e';
    g.fillRect(22, 54, 212, 58);
    g.fillStyle = '#2d3531';
    g.fillRect(68, 92, 120, 74);
    g.fillStyle = 'rgba(38,34,30,0.55)';
    g.fillRect(22, 214, 148, 6);
    g.fillRect(22, 228, 96, 4);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createPropMaterial(key, name) {
  const cfg = LIVING_PROP_MATERIALS[key];
  const map = cfg.texture ? makePaperTexture(cfg.texture) : null;
  return new THREE.MeshPhysicalMaterial({
    name,
    color: cfg.color,
    map,
    roughness: cfg.roughness,
    metalness: 0,
    specularIntensity: 0.28,
    sheen: cfg.sheen,
    sheenRoughness: 0.7,
    sheenColor: new THREE.Color(cfg.color).lerp(new THREE.Color('#ffffff'), 0.5),
    side: key === 'leaf' ? THREE.DoubleSide : THREE.FrontSide,
  });
}

/** uv 盒式投影（与 Blender apply_box_uv 同约定：uv = 坐标 × 0.5），uv1 填承托面采样常量。 */
export function applyBoxUv(geometry, uv1Constant, uvScale = 0.5) {
  const pos = geometry.getAttribute('position');
  const nrm = geometry.getAttribute('normal');
  if (!geometry.getAttribute('uv')) {
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      const nx = Math.abs(nrm.getX(i));
      const ny = Math.abs(nrm.getY(i));
      const nz = Math.abs(nrm.getZ(i));
      const axis = nx >= ny && nx >= nz ? 0 : ny >= nz ? 1 : 2;
      const p = [pos.getX(i), pos.getY(i), pos.getZ(i)];
      uv[i * 2] = p[(axis + 1) % 3] * uvScale;
      uv[i * 2 + 1] = p[(axis + 2) % 3] * uvScale;
    }
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
  const uv1 = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv1[i * 2] = uv1Constant[0];
    uv1[i * 2 + 1] = uv1Constant[1];
  }
  geometry.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
  geometry.computeBoundingSphere();
  return geometry;
}

function box(size) {
  return new THREE.BoxGeometry(size[0], size[1], size[2]);
}

/** 硬叶（兰草型）：带中脊、渐窄、向外弯的条带。 */
export function leafBlade(length = 0.34, width = 0.055, bend = 0.35, segs = 6) {
  const positions = [];
  const indices = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const w = width * Math.sin(Math.PI * Math.min(1, 0.15 + t * 0.85)) * (1 - t * 0.25);
    const y = length * t;
    const z = -bend * t * t * length * 0.45;
    positions.push(-w / 2, y, z, 0, y, z + 0.012 * (1 - t), w / 2, y, z);
    if (i < segs) {
      const r = i * 3;
      indices.push(r, r + 3, r + 4, r, r + 4, r + 1, r + 1, r + 4, r + 5, r + 1, r + 5, r + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * 生成全部客厅小物。`sampleSupport([bx, by])` → { uv1, atlasId, groundY } 或 null（见 createGroundSampler）。
 * 坐标：`bx / by` 为 Blender Z-up 平面坐标，网页端 Y-up 由 blenderToThree 推导。
 */
export function buildLivingProps(sampleSupport) {
  const specs = [];
  const { seatCushion, throwPillow } = SOFT_FURNISHING_PROFILES;
  const rng = mulberry32(20261230);

  function make(name, geometry, materialKey, support) {
    const mesh = new THREE.Mesh(applyBoxUv(geometry, support.uv1), createPropMaterial(materialKey, `Prop_${name}`));
    mesh.name = `Prop_${name}`;
    mesh.userData.lightmap_atlas = support.atlasId;
    mesh.userData.propSupport = { on: support.on, atlasId: support.atlasId };
    specs.push(mesh);
    return mesh;
  }

  /** 平放在 Blender (bx, by) 承托面上，yaw 为绕竖直轴角度，lift 为相对承托面高度。 */
  function place(name, geometry, materialKey, { bx, by, yaw = 0, lift = 0 }) {
    const support = sampleSupport([bx, by]);
    if (!support) return null;
    const [x, , z] = blenderToThree([bx, by, support.groundY]);
    const mesh = make(name, geometry, materialKey, support);
    mesh.position.set(x, support.groundY + lift, z);
    mesh.rotation.y = yaw;
    return mesh;
  }

  // 1. 东侧坐垫南端：叠放盖毯（两层）
  [[0.52, 0.045, 0.42], [0.46, 0.04, 0.36]].forEach((size, i) => {
    const geometry = buildPillowGeometry({ size, profile: seatCushion, seed: 31 + i, uv1Constant: [0, 0], slices: 28, stacks: 12 });
    place(`Cushion_ThrowFold_${i}`, geometry, 'throwLinen', { bx: -0.5 + i * 0.02, by: 9.72 + i * 0.03, yaw: deg(8 - i * 12), lift: 0.0225 + i * 0.045 });
  });

  // 2. 茶几上摊开的画册：封面 + 两页沿书脊微微起脊
  const book = { bx: -1.56, by: 9.86, yaw: deg(24) };
  place('Book_OpenCover', box([0.3, 0.004, 0.21]), 'coverGreen', { ...book, lift: 0.003 });
  [-1, 1].forEach((side) => {
    const page = box([0.14, 0.012, 0.2]);
    page.translate(side * 0.072, 0, 0);
    page.rotateZ(side * deg(-4));
    page.translate(0, 0.004 + 0.006, 0);
    place(`Book_OpenPage_${side > 0 ? 'R' : 'L'}`, page, 'paper', book);
  });

  // 3. 炉边椅旁一摞三本书
  [['bookRed', 0.22, 0.03, 0.16, 0], ['bookBlue', 0.2, 0.028, 0.15, 12], ['bookOchre', 0.18, 0.026, 0.14, -9]].forEach(([key, sx, sy, sz, rot], i) => {
    place(`Book_Stack_${i}`, box([sx, sy, sz]), key, { bx: -3.27 + i * 0.012, by: 9.05 - i * 0.01, yaw: deg(rot), lift: 0.014 + i * 0.028 });
  });

  // 4. 东侧沙发东南一盆绿植：陶盆 + 土面 + 7 片硬叶
  const plant = sampleSupport([0.42, 9.32]);
  if (plant) {
    const [px, , pz] = blenderToThree([0.42, 9.32, plant.groundY]);
    const pot = make('Plant_Pot', new THREE.CylinderGeometry(0.12, 0.095, 0.22, 20), 'potCeramic', plant);
    pot.position.set(px, plant.groundY + 0.11, pz);
    const soil = make('Plant_Soil', new THREE.CylinderGeometry(0.105, 0.105, 0.012, 18), 'soil', plant);
    soil.position.set(px, plant.groundY + 0.205, pz);
    for (let i = 0; i < 7; i++) {
      const blade = leafBlade(0.3 + rng() * 0.16, 0.05 + rng() * 0.02, 0.3 + rng() * 0.4);
      const leaf = make(`Leaf_${i}`, blade, 'leaf', plant);
      leaf.position.set(px + (rng() - 0.5) * 0.06, plant.groundY + 0.2, pz + (rng() - 0.5) * 0.06);
      leaf.rotation.set(0.25 + rng() * 0.35, (i / 7) * Math.PI * 2 + rng() * 0.4, 0, 'YXZ');
    }
  }

  // 5. 炉边一块蒲团（炉台与炉边椅之间）
  place('Cushion_Floor', buildPillowGeometry({ size: [0.46, 0.09, 0.46], profile: throwPillow, seed: 77, uv1Constant: [0, 0], slices: 28, stacks: 12 }), 'sageLinen', {
    bx: -3.95, by: 10.0, yaw: deg(20), lift: 0.045,
  });

  // 6. 沙发右座上一本杂志（印刷封面）
  place('Book_Magazine', box([0.22, 0.008, 0.28]), 'magazineCover', { bx: -0.62, by: 11.25, yaw: deg(-14), lift: 0.006 });

  return specs;
}

/**
 * 由 Raycaster 实现：从 Blender (bx, by) 上方向下找承托面，取其 uv1 与图集。
 * 必须在静态合批之前调用（网格仍各自带 uv1）。
 */
export function createGroundSampler(root, raycaster = new THREE.Raycaster()) {
  return ([bx, by]) => {
    const [x, , z] = blenderToThree([bx, by, 0]);
    raycaster.set(new THREE.Vector3(x, Z1 + 1.2, z), new THREE.Vector3(0, -1, 0));
    raycaster.far = 1.6;
    const hits = raycaster.intersectObject(root, true);
    raycaster.far = Infinity;
    const hit = hits.find((h) => h.uv1 && h.face && h.face.normal.clone().transformDirection(h.object.matrixWorld).y > 0.3);
    if (!hit) return null;
    const o = hit.object;
    const atlasId = o.userData?.lightmap_atlas || o.geometry?.userData?.lightmap_atlas || o.parent?.userData?.lightmap_atlas || '';
    return { uv1: [hit.uv1.x, hit.uv1.y], atlasId, groundY: hit.point.y, on: o.name };
  };
}
