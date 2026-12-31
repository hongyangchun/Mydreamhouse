import * as THREE from 'three';
import { extractFaceMaps, applyFaceMaps, applyFaceMapSqueezed, nearestSourceUv } from './pillowUv.js';

/**
 * Sunfall 2B · 客厅软装去方块感（纯网页端运行时：不改 GLB、不重烘光图）
 *
 * - 靠垫 / 坐垫 / 靠背：把 GLB 里的倒角长方体换成超椭球「枕头」网格（中央鼓、边缘收缝、
 *   四角圆化、底部平滑压平、轻微不规则起伏）。
 * - 赤道环顶点拆分为上下两套（位置与法线完全一致以保持平滑着色，UV/UV1 各自独立），彻底避免
 *   赤道三角形跨正反光图图块插值产生彩色条纹；UV1 在局部切平面空间压缩进源主平面的单一图块内。
 * - 布料材质加 sheen（织物绒感掠射高光）并压低镜面，去掉「塑料板」感。
 * - 每个靠垫按名字哈希做轻微倾斜 / 偏转（Sunfall 反假十条：布料不规则褶皱/倾斜）。
 *
 * 坐标约定：GLB 节点局部为 three.js Y-up；沙发沿 X 展开、朝 +Z。
 */

export const SOFT_FURNISHING_PROFILES = Object.freeze({
  throwPillow: Object.freeze({ m: 4.2, n: 2.6, flatten: 0.26, wrinkle: 0.045, lean: 0.2, jitter: 0.07 }),
  seatCushion: Object.freeze({ m: 8.0, n: 5.0, flatten: 0.1, wrinkle: 0.01, lean: 0.0, jitter: 0.0 }),
  backCushion: Object.freeze({ m: 6.0, n: 3.4, flatten: 0.0, wrinkle: 0.025, lean: 0.0, jitter: 0.0 }),
});

/** lm_interior_1f is a 1024² atlas with a 4 px margin; keep migrated uv1 ≥ 1.5 texels inside the source chart. */
export const LIGHTMAP_CHART_INSET = 1.5 / 1024;

/** token → profile + 向哪一侧沙发靠背倾斜（rotation.x 负 = 顶端倒向 -Z，rotation.z 负 = 倒向 +X）。 */
export const SOFT_FURNISHING_RULES = Object.freeze([
  { token: 'Living_Cushion_Fire', profile: 'throwPillow', leanAxis: 'z', leanSign: -1 },
  { token: 'Living_Cushion_', profile: 'throwPillow', leanAxis: 'x', leanSign: -1 },
  { token: 'Living_Sofa_EastSeat', profile: 'seatCushion' },
  { token: 'Living_Sofa_Seat_', profile: 'seatCushion' },
  { token: 'Living_Sofa_EastBack', profile: 'backCushion' },
  { token: 'Living_Sofa_Back_', profile: 'backCushion' },
  { token: 'WingDeckW_SofaSeat', profile: 'seatCushion' },
  { token: 'WingDeckW_SofaBack', profile: 'backCushion' },
  { token: 'WingDeckE_Cushion_', profile: 'seatCushion' },
  { token: 'Terrace2_Lounger_', profile: 'seatCushion' },
]);

export function resolveSoftFurnishingRule(meshName) {
  if (!meshName) return null;
  return SOFT_FURNISHING_RULES.find((rule) => meshName.includes(rule.token)) || null;
}

export function isFabricMaterial(material) {
  return Boolean(material?.isMeshPhysicalMaterial && /^Fabric/i.test(material.name || ''));
}

/** 织物绒感：sheen 掠射高光 + 低镜面。幂等；光图系统随后 clone 时会继承这些属性。 */
export function upgradeFabricMaterial(material) {
  if (!isFabricMaterial(material) || material.userData?.__fabricSheen) return material;
  material.sheen = 0.55;
  material.sheenRoughness = 0.72;
  material.sheenColor = material.color.clone().lerp(new THREE.Color('#ffffff'), 0.55);
  if (typeof material.specularIntensity === 'number') material.specularIntensity = Math.min(material.specularIntensity, 0.22);
  if (material.roughnessMap) {
    material.roughnessMap = null;
    material.roughness = 0.9;
  }
  material.aoMap = null;
  material.userData = { ...material.userData, __fabricSheen: true };
  return material;
}

export function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 生成枕头几何（位置 / 法线 / uv / uv1）。
 * - 先在未拆分赤道的连续网格上算出平滑顶点法线，再把赤道环拆为上下两份（正反半球各自独立索引，
 *   位置和法线完全相同），保证阴影/法线无缝的同时，UV/UV1 绝不跨光图图块插值。
 * - 超椭球：( |u_p|^m + |u_q|^m )^(n/m) + |u_t|^n = 1，t 为最薄轴；m 控制圆角，n 控制收缝。
 */
export function buildPillowGeometry({
  size = null, profile, seed = 1, source = null, uvScale = 0.5, uv1Constant = null, slices = 56, stacks = 36, ringBias = 1.6,
}) {
  const half = size ? [size[0] / 2, size[1] / 2, size[2] / 2] : [1, 1, 1];
  const thin = half.indexOf(Math.min(...half));
  const a = (thin + 1) % 3;
  const b = (thin + 2) % 3;
  const { m, n, flatten, wrinkle } = profile;
  const halfStacks = Math.max(2, Math.round(stacks / 2));
  const totalStacks = halfStacks * 2;
  const rng = mulberry32(seed);
  const waves = Array.from({ length: 3 }, (_, k) => ({
    f: Array.from({ length: 3 }, () => (rng() * 2 - 1) * (3.5 + k * 2.5)),
    p: rng() * Math.PI * 2,
    amp: 1 / (k + 1),
  }));
  const halfMin = Math.min(...half);
  const c = [0, 0, 0];

  function surface(theta, phi, out) {
    const st = Math.sin(theta);
    c[thin] = Math.cos(theta);
    c[a] = st * Math.cos(phi);
    c[b] = st * Math.sin(phi);
    const foot = Math.pow(Math.pow(Math.abs(c[a]), m) + Math.pow(Math.abs(c[b]), m), n / m) + Math.pow(Math.abs(c[thin]), n);
    const r = Math.pow(foot, -1 / n);
    for (let k = 0; k < 3; k++) out[k] = r * c[k] * half[k];
    // C1-smooth bottom flatten (zero slope kink at y = 0).
    if (flatten > 0 && out[1] < 0) {
      const t = -out[1] / Math.max(half[1], 1e-6);
      out[1] += flatten * half[1] * (t * t) / (t + 0.18);
    }
    let w = 0;
    for (const { f, p, amp } of waves) w += amp * Math.sin(f[0] * c[0] + f[1] * c[1] + f[2] * c[2] + p);
    const len = Math.hypot(out[0], out[1], out[2]) || 1;
    const dw = (wrinkle * halfMin * w) / len;
    out[0] += out[0] * dw;
    out[1] += out[1] * dw;
    out[2] += out[2] * dw;
    return out;
  }

  // 1. Unsplit mesh to compute continuous smooth vertex normals across the equator.
  const basePos = [];
  const tmp = [0, 0, 0];
  surface(0, 0, tmp);
  basePos.push(tmp[0], tmp[1], tmp[2]); // 0: +thin pole
  surface(Math.PI, 0, tmp);
  basePos.push(tmp[0], tmp[1], tmp[2]); // 1: -thin pole
  for (let j = 1; j < totalStacks; j++) {
    const u = (2 * j) / totalStacks - 1;
    const theta = j === halfStacks ? Math.PI / 2 : (Math.PI / 2) * (1 + Math.sign(u) * Math.pow(Math.abs(u), ringBias));
    for (let i = 0; i < slices; i++) {
      surface(theta, (2 * Math.PI * i) / slices, tmp);
      basePos.push(tmp[0], tmp[1], tmp[2]);
    }
  }
  const baseRing = (j) => 2 + (j - 1) * slices;
  const baseIdx = [];
  for (let i = 0; i < slices; i++) {
    const i1 = (i + 1) % slices;
    baseIdx.push(0, baseRing(1) + i1, baseRing(1) + i);
    baseIdx.push(1, baseRing(totalStacks - 1) + i, baseRing(totalStacks - 1) + i1);
  }
  for (let j = 1; j < totalStacks - 1; j++) {
    const r0 = baseRing(j);
    const r1 = baseRing(j + 1);
    for (let i = 0; i < slices; i++) {
      const i1 = (i + 1) % slices;
      baseIdx.push(r0 + i, r0 + i1, r1 + i1, r0 + i, r1 + i1, r1 + i);
    }
  }

  const tempGeo = new THREE.BufferGeometry();
  tempGeo.setAttribute('position', new THREE.Float32BufferAttribute(basePos, 3));
  tempGeo.setIndex(baseIdx);
  tempGeo.computeVertexNormals();
  const baseNrm = tempGeo.getAttribute('normal');
  const flipWinding = baseNrm.getX(0) * basePos[0] + baseNrm.getY(0) * basePos[1] + baseNrm.getZ(0) * basePos[2] < 0;
  if (flipWinding) {
    for (let i = 0; i < baseIdx.length; i += 3) {
      const t = baseIdx[i + 1];
      baseIdx[i + 1] = baseIdx[i + 2];
      baseIdx[i + 2] = t;
    }
    tempGeo.setIndex(baseIdx);
    tempGeo.computeVertexNormals();
  }
  const smoothNrm = tempGeo.getAttribute('normal');

  // 2. Duplicate the equator ring (j = halfStacks) so +thin and -thin halves never share UV1 triangles.
  const baseCount = basePos.length / 3;
  const eqBaseStart = baseRing(halfStacks);
  const eqBotStart = baseCount;
  const totalVerts = baseCount + slices;
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const hemi = new Uint8Array(totalVerts); // 0 = +thin, 1 = -thin

  positions.set(basePos, 0);
  normals.set(smoothNrm.array, 0);
  hemi[0] = 0;
  hemi[1] = 1;
  for (let j = 1; j < totalStacks; j++) {
    const start = baseRing(j);
    const h = j <= halfStacks ? 0 : 1;
    for (let i = 0; i < slices; i++) hemi[start + i] = h;
  }
  for (let i = 0; i < slices; i++) {
    const src = eqBaseStart + i;
    const dst = eqBotStart + i;
    positions[dst * 3] = positions[src * 3];
    positions[dst * 3 + 1] = positions[src * 3 + 1];
    positions[dst * 3 + 2] = positions[src * 3 + 2];
    normals[dst * 3] = normals[src * 3];
    normals[dst * 3 + 1] = normals[src * 3 + 1];
    normals[dst * 3 + 2] = normals[src * 3 + 2];
    hemi[dst] = 1;
  }

  const indices = [];
  const pushTri = (v0, v1, v2) => (flipWinding ? indices.push(v0, v2, v1) : indices.push(v0, v1, v2));
  for (let i = 0; i < slices; i++) {
    const i1 = (i + 1) % slices;
    pushTri(0, baseRing(1) + i1, baseRing(1) + i);
    pushTri(1, baseRing(totalStacks - 1) + i, baseRing(totalStacks - 1) + i1);
  }
  for (let j = 1; j < totalStacks - 1; j++) {
    const r0 = j === halfStacks ? eqBotStart : baseRing(j);
    const r1 = baseRing(j + 1);
    for (let i = 0; i < slices; i++) {
      const i1 = (i + 1) % slices;
      pushTri(r0 + i, r0 + i1, r1 + i1);
      pushTri(r0 + i, r1 + i1, r1 + i);
    }
  }
  tempGeo.dispose();

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setIndex(indices);

  // 3. Project UV0 and UV1 cleanly per hemisphere (zero cross-chart triangles).
  const uvMaps = source ? extractFaceMaps(source, 'uv') : null;
  const uv1Maps = source && source.getAttribute('uv1') ? extractFaceMaps(source, 'uv1') : null;
  const uv = new Float32Array(totalVerts * 2);
  const uv1 = new Float32Array(totalVerts * 2);
  const stExt = [
    [Infinity, Infinity, -Infinity, -Infinity],
    [Infinity, Infinity, -Infinity, -Infinity],
  ];
  for (let i = 0; i < totalVerts; i++) {
    const p = [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]];
    const ext = stExt[hemi[i]];
    ext[0] = Math.min(ext[0], p[a]);
    ext[1] = Math.min(ext[1], p[b]);
    ext[2] = Math.max(ext[2], p[a]);
    ext[3] = Math.max(ext[3], p[b]);
  }
  for (let i = 0; i < totalVerts; i++) {
    const px = positions[i * 3];
    const py = positions[i * 3 + 1];
    const pz = positions[i * 3 + 2];
    const sign = hemi[i] === 0 ? 1 : -1;
    let u;
    let v;
    if (uvMaps) {
      [u, v] = applyFaceMaps(uvMaps, px, py, pz, thin, sign) || nearestSourceUv(source, 'uv', px, py, pz);
    } else {
      const p = [px, py, pz];
      u = p[a] * uvScale;
      v = p[b] * uvScale;
    }
    uv[i * 2] = u;
    uv[i * 2 + 1] = v;
    if (uv1Maps) {
      [u, v] =
        applyFaceMapSqueezed(uv1Maps, px, py, pz, thin, sign, stExt[hemi[i]], LIGHTMAP_CHART_INSET) ||
        nearestSourceUv(source, 'uv1', px, py, pz);
      uv1[i * 2] = u;
      uv1[i * 2 + 1] = v;
    } else if (uv1Constant) {
      uv1[i * 2] = uv1Constant[0];
      uv1[i * 2 + 1] = uv1Constant[1];
    }
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (uv1Maps || uv1Constant) geometry.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();
  if (source?.userData && Object.keys(source.userData).length) geometry.userData = { ...source.userData };
  return geometry;
}

/**
 * 对单个 GLB 网格应用软装规则：换枕头几何 + 轻微倾斜。返回是否改动。
 * 必须在静态合批与材质注册之前调用（见 sceneLoader.decorateMesh）。
 */
export function applySoftFurnishing(mesh) {
  const rule = resolveSoftFurnishingRule(mesh.name);
  if (!rule || !mesh.isMesh || !mesh.geometry?.getAttribute('position')) return false;
  const profile = SOFT_FURNISHING_PROFILES[rule.profile];
  const src = mesh.geometry;
  if (!src.boundingBox) src.computeBoundingBox();
  const size = new THREE.Vector3();
  src.boundingBox.getSize(size);
  const seed = hashString(mesh.name);
  const rng = mulberry32(seed ^ 0x9e3779b9);
  const geometry = buildPillowGeometry({ size: [size.x, size.y, size.z], profile, seed, source: src });
  mesh.geometry = geometry;

  const j = profile.jitter;
  if (rule.leanAxis && profile.lean > 0) {
    const lean = profile.lean + (rng() * 2 - 1) * j;
    if (rule.leanAxis === 'x') mesh.rotation.x = rule.leanSign * lean;
    else mesh.rotation.z = rule.leanSign * lean;
    mesh.rotation.y += (rng() * 2 - 1) * j * 1.6;
    mesh.position.x += (rng() * 2 - 1) * 0.012;
    mesh.position.z += (rng() * 2 - 1) * 0.01;
  } else if (j > 0) {
    mesh.rotation.y += (rng() * 2 - 1) * j;
  }
  mesh.userData = { ...mesh.userData, softFurnishing: rule.profile };
  return true;
}
