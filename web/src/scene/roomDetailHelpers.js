import * as THREE from 'three';
import { applyBoxUv } from './livingProps.js';

/**
 * Phase 4B · 室内精细节共享工具（UV1/光图继承、旧节点安全隐藏、自然垂坠布艺几何与材质克隆）
 */

export function readUv1(mesh) {
  const a = mesh?.geometry?.attributes?.uv1;
  if (!a || a.count === 0) return [0.5, 0.5];
  let u = 0;
  let v = 0;
  const n = Math.min(a.count, 24);
  for (let i = 0; i < n; i++) {
    u += a.getX(i);
    v += a.getY(i);
  }
  return [u / n, v / n];
}

export function getAtlas(mesh, fallback = 'lm_arch_2f') {
  return mesh?.userData?.lightmap_atlas || mesh?.geometry?.userData?.lightmap_atlas || mesh?.parent?.userData?.lightmap_atlas || fallback;
}

export function hideOld(mesh) {
  if (!mesh) return;
  mesh.visible = false;
  mesh.userData = { ...mesh.userData, __phase4aReplaced: true };
}

export function boxOf(mesh) {
  mesh.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(mesh);
}

export function findBaseMaterials(root) {
  const out = { wood: null, brass: null, linen: null, charcoal: null };
  root.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const nm = o.material.name || '';
    if (!out.wood && nm === 'WoodWalnut') out.wood = o.material;
    if (!out.brass && nm === 'BrassHandle') out.brass = o.material;
    if (!out.linen && nm === 'FabricLinen') out.linen = o.material;
    if (!out.charcoal && nm === 'FabricCharcoal') out.charcoal = o.material;
  });
  return out;
}

export function cloneWoodMat(baseWoodMat, name, tint = 1.0) {
  const mat = baseWoodMat
    ? baseWoodMat.clone()
    : new THREE.MeshPhysicalMaterial({ color: '#6b4730', roughness: 0.60, specularIntensity: 0.24 });
  mat.name = name;
  if (tint !== 1.0) mat.color.multiplyScalar(tint);
  if (typeof mat.clearcoat === 'number') mat.clearcoat = 0.02;
  if (typeof mat.specularIntensity === 'number') mat.specularIntensity = 0.24;
  delete mat.userData?.__surfaceEnhanced;
  delete mat.userData?.__surfaceMicroDetail;
  delete mat.userData?.__lightmapAttached;
  return mat;
}

export function cloneFabricMat(name, baseMat, colorHex = null, roughness = 0.92) {
  const mat = baseMat
    ? baseMat.clone()
    : new THREE.MeshPhysicalMaterial({ color: colorHex || '#d8cfc0', roughness, specularIntensity: 0.16 });
  mat.name = name;
  if (colorHex) mat.color.set(colorHex);
  mat.roughness = roughness;
  if (typeof mat.specularIntensity === 'number') mat.specularIntensity = 0.16;
  mat.sheen = 0.56;
  mat.sheenRoughness = 0.76;
  mat.sheenColor = mat.color.clone().lerp(new THREE.Color('#ffffff'), 0.46);
  delete mat.userData?.__surfaceEnhanced;
  delete mat.userData?.__surfaceMicroDetail;
  delete mat.userData?.__lightmapAttached;
  delete mat.userData?.__fabricSheen;
  delete mat.__fabricTriplanar;
  return mat;
}

export function cloneBrassMat(brassSrc, name = 'Brass_4B') {
  const m = brassSrc
    ? brassSrc.clone()
    : new THREE.MeshPhysicalMaterial({ name, color: '#ba924a', roughness: 0.30, metalness: 0.86 });
  m.name = name;
  delete m.userData?.__lightmapAttached;
  return m;
}

/** Build a draped quilted duvet / folded throw blanket mesh in local coords (width X, length Z, thickness Y). */
export function buildDrapedBlanketGeom(w, l, thick, dropSide, dropFoot, seed, uv1, segX = 18, segZ = 12) {
  const g = new THREE.BoxGeometry(w, thick, l, segX, 1, segZ);
  const pos = g.attributes.position;
  const hw = w * 0.5;
  const hl = l * 0.5;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ux = x / Math.max(hw, 1e-4);
    const uz = z / Math.max(hl, 1e-4);
    const ax = Math.abs(ux);
    const sideCurve = ax > 0.74 ? Math.pow((ax - 0.74) / 0.26, 1.8) : 0;
    const footCurve = uz > 0.78 ? Math.pow((uz - 0.78) / 0.22, 1.8) : 0;
    const drop = Math.max(sideCurve * dropSide, footCurve * dropFoot) + 0.18 * sideCurve * footCurve * Math.min(dropSide, dropFoot);
    const puff = (1.0 - Math.pow(ax, 3.2) * 0.50) * (1.0 - Math.pow(Math.max(0, -uz), 3.0) * 0.42);
    const fold =
      Math.sin(ux * 5.0 + uz * 3.1 + seed) * 0.0075 +
      Math.cos(ux * 9.2 - uz * 6.0 + seed * 1.7) * 0.0038 +
      Math.sin(uz * 13.0 + seed * 0.6) * 0.0028;
    const topMask = y > 0 ? 1.0 : 0.35;
    pos.setXYZ(
      i,
      x - Math.sign(x) * sideCurve * 0.022,
      y * (0.68 + 0.48 * puff) - drop + fold * topMask * (1.0 - Math.max(sideCurve, footCurve) * 0.65),
      z - footCurve * 0.016
    );
  }
  g.computeVertexNormals();
  return applyBoxUv(g, uv1, 0.75);
}
