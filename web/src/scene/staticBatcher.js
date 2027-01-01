import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

function getMeshLightmapAtlas(mesh) {
  return mesh?.userData?.lightmap_atlas || mesh?.geometry?.userData?.lightmap_atlas || '';
}

/**
 * Merge static single-material meshes grouped by `(collection, material, isGlass, lightmapAtlas)`
 * into GPU draw-call batches while updating collection visibility buckets and material map.
 */
export function optimizeStaticBatches({
  mergeCandidates,
  scene,
  collectionBuckets,
  originalMaterials,
  protectedGeometries = null,
}) {
  const mergedRoot = new THREE.Group();
  mergedRoot.name = 'MergedStaticBatches';
  scene.add(mergedRoot);

  let mergedOldCount = 0;
  let mergedBatchCount = 0;
  const mergedSourceGeometries = new Set();

  const splitBatches = [];
  mergeCandidates.forEach((candidate) => {
    const byAtlas = new Map();
    for (let i = 0; i < candidate.meshes.length; i++) {
      const m = candidate.meshes[i];
      const atlas = candidate.lightmapAtlas !== undefined ? (getMeshLightmapAtlas(m) || candidate.lightmapAtlas) : getMeshLightmapAtlas(m);
      if (!byAtlas.has(atlas)) byAtlas.set(atlas, []);
      byAtlas.get(atlas).push(m);
    }
    byAtlas.forEach((meshes, lightmapAtlas) => {
      splitBatches.push({ colName: candidate.colName, mat: candidate.mat, isGlass: candidate.isGlass, lightmapAtlas, meshes });
    });
  });

  splitBatches.forEach(({ colName, mat, isGlass, lightmapAtlas, meshes }) => {
    if (meshes.length < 2) return;
    const batchHasUv1 = meshes.some((m) => Boolean(m.geometry?.attributes?.uv1));
    const normGeoms = [];
    for (let i = 0; i < meshes.length; i++) {
      const m = meshes[i];
      m.updateMatrixWorld(true);
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      g.applyMatrix4(m.matrixWorld);
      if (!g.attributes.normal) {
        g.computeVertexNormals();
      }
      if (!g.attributes.uv) {
        const count = g.attributes.position.count;
        g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
      }
      if (batchHasUv1 && !g.attributes.uv1) {
        const count = g.attributes.position.count;
        g.setAttribute('uv1', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
      }
      Object.keys(g.attributes).forEach((attrName) => {
        if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv' && attrName !== 'uv1') {
          g.deleteAttribute(attrName);
        }
      });
      normGeoms.push(g);
    }

    const mergedGeom = mergeGeometries(normGeoms, false);
    normGeoms.forEach((g) => g.dispose());
    if (!mergedGeom) return;

    const mergedMesh = new THREE.Mesh(mergedGeom, mat);
    mergedMesh.name = `Merged_${colName}_${mergedBatchCount}`;
    mergedMesh.castShadow = !isGlass;
    mergedMesh.receiveShadow = !isGlass;
    if (lightmapAtlas) mergedMesh.userData.lightmap_atlas = lightmapAtlas;
    mergedRoot.add(mergedMesh);

    const bucket = collectionBuckets.get(colName) || [];
    const dropSet = new Set(meshes);
    const nextBucket = bucket.filter((item) => !dropSet.has(item));
    nextBucket.push(mergedMesh);
    collectionBuckets.set(colName, nextBucket);

    const isFoliageCard = Boolean(originalMaterials.get(meshes[0])?.isFoliageCard || mat?.name?.includes('Foliage'));
    originalMaterials.set(mergedMesh, { mat, isGlass, isWater: false, isFoliageCard });
    meshes.forEach((m) => {
      originalMaterials.delete(m);
      if (m.parent) m.parent.remove(m);
      mergedSourceGeometries.add(m.geometry);
    });

    mergedOldCount += meshes.length;
    mergedBatchCount += 1;
  });

  // Instanced glTF nodes share one BufferGeometry across buckets, dynamic meshes (doors, boat,
  // waterfowl) and lazy colliders, so only release geometries that no surviving mesh still draws from.
  const geometriesInUse = new Set(protectedGeometries || []);
  originalMaterials.forEach((_info, mesh) => geometriesInUse.add(mesh.geometry));
  scene.traverse((obj) => {
    if (obj.isMesh) geometriesInUse.add(obj.geometry);
  });
  mergedSourceGeometries.forEach((geometry) => {
    if (geometry && !geometriesInUse.has(geometry)) geometry.dispose();
  });

  console.info(`[Scene Perf] Merged ${mergedOldCount} static meshes into ${mergedBatchCount} GPU batches`);
  return { mergedOldCount, mergedBatchCount, mergedRoot };
}
