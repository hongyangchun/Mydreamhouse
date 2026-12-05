import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { optimizeStaticBatches } from '../src/scene/staticBatcher.js';

test('optimizeStaticBatches merges grouped meshes, normalizes attributes, and leaves singles untouched', () => {
  const scene = new THREE.Scene();
  const matA = new THREE.MeshStandardMaterial({ color: 0xffffff });
  const matB = new THREE.MeshStandardMaterial({ color: 0x000000 });

  const geom1 = new THREE.BoxGeometry(1, 1, 1);
  geom1.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(24 * 3), 3));
  const geom2 = new THREE.BoxGeometry(2, 1, 1).toNonIndexed();
  geom2.deleteAttribute('uv');
  geom2.deleteAttribute('normal');

  const m1 = new THREE.Mesh(geom1, matA);
  m1.position.set(1, 0, 0);
  const m2 = new THREE.Mesh(geom2, matA);
  m2.position.set(-1, 0, 0);
  const single = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), matB);

  scene.add(m1, m2, single);

  let disposed = false;
  geom1.addEventListener('dispose', () => {
    disposed = true;
  });

  const collectionBuckets = new Map([
    ['Ground_Floor', [m1, m2, single]],
  ]);
  const originalMaterials = new Map([
    [m1, { mat: matA, isGlass: false, isWater: false }],
    [m2, { mat: matA, isGlass: false, isWater: false }],
    [single, { mat: matB, isGlass: false, isWater: false }],
  ]);

  const mergeCandidates = new Map([
    [`Ground_Floor::${matA.uuid}::0`, { colName: 'Ground_Floor', mat: matA, isGlass: false, meshes: [m1, m2] }],
    [`Ground_Floor::${matB.uuid}::0`, { colName: 'Ground_Floor', mat: matB, isGlass: false, meshes: [single] }],
  ]);

  const res = optimizeStaticBatches({ mergeCandidates, scene, collectionBuckets, originalMaterials });
  assert.equal(res.mergedOldCount, 2);
  assert.equal(res.mergedBatchCount, 1);

  const bucket = collectionBuckets.get('Ground_Floor');
  assert.equal(bucket.length, 2);
  const merged = bucket.find((obj) => obj.name.startsWith('Merged_Ground_Floor_'));
  assert.ok(merged);
  assert.ok(merged.geometry.attributes.position);
  assert.ok(merged.geometry.attributes.normal);
  assert.ok(merged.geometry.attributes.uv);
  assert.equal(merged.geometry.attributes.color, undefined);
  assert.equal(originalMaterials.has(m1), false);
  assert.equal(originalMaterials.has(merged), true);
  assert.equal(originalMaterials.has(single), true);
  // Geometries consumed entirely by the merge are released
  assert.equal(disposed, true);
});

test('optimizeStaticBatches only disposes geometries no surviving mesh still shares', () => {
  const scene = new THREE.Scene();
  const mat = new THREE.MeshStandardMaterial({ color: 0x8899aa });

  // Instanced glTF nodes: one BufferGeometry behind a merged mesh AND a dynamic door leaf
  const shared = new THREE.BoxGeometry(1, 1, 1);
  // Referenced only by a mesh that left the scene but is still tracked in originalMaterials
  const tracked = new THREE.BoxGeometry(1, 1, 1);
  // Referenced only by merged meshes -> safe to release
  const orphan = new THREE.BoxGeometry(1, 1, 1);

  const a = new THREE.Mesh(shared, mat);
  const b = new THREE.Mesh(tracked, mat);
  const c = new THREE.Mesh(orphan, mat);
  const doorLeaf = new THREE.Mesh(shared, mat);
  const detached = new THREE.Mesh(tracked, mat);
  scene.add(a, b, c, doorLeaf);

  const collectionBuckets = new Map([['Ground_Floor', [a, b, c, doorLeaf]]]);
  const info = { mat, isGlass: false, isWater: false };
  const originalMaterials = new Map([
    [a, info],
    [b, info],
    [c, info],
    [doorLeaf, info],
    [detached, info],
  ]);
  const mergeCandidates = new Map([
    [`Ground_Floor::${mat.uuid}::0`, { colName: 'Ground_Floor', mat, isGlass: false, meshes: [a, b, c] }],
  ]);

  const disposed = [];
  const track = (geometry, label) => geometry.addEventListener('dispose', () => disposed.push(label));
  track(shared, 'shared');
  track(tracked, 'tracked');
  track(orphan, 'orphan');

  const res = optimizeStaticBatches({ mergeCandidates, scene, collectionBuckets, originalMaterials });
  assert.equal(res.mergedOldCount, 3);
  assert.equal(res.mergedBatchCount, 1);

  // The door leaf and the detached-but-tracked mesh keep drawing from their geometries untouched
  assert.deepEqual(disposed, ['orphan']);
  assert.ok(doorLeaf.parent === scene);
  assert.equal(originalMaterials.has(doorLeaf), true);
  assert.equal(originalMaterials.has(detached), true);
  assert.equal(collectionBuckets.get('Ground_Floor').includes(doorLeaf), true);
});

test('optimizeStaticBatches preserves isFoliageCard flag on merged foliage batches', () => {
  const scene = new THREE.Scene();
  const foliageMat = new THREE.MeshStandardMaterial({ name: 'FoliageCamphor', map: new THREE.Texture() });
  const m1 = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), foliageMat);
  const m2 = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), foliageMat);
  scene.add(m1, m2);

  const collectionBuckets = new Map([['Forest', [m1, m2]]]);
  const originalMaterials = new Map([
    [m1, { mat: foliageMat, isGlass: false, isWater: false, isFoliageCard: true }],
    [m2, { mat: foliageMat, isGlass: false, isWater: false, isFoliageCard: true }],
  ]);
  const mergeCandidates = new Map([
    [`Forest::${foliageMat.uuid}::0`, { colName: 'Forest', mat: foliageMat, isGlass: false, meshes: [m1, m2] }],
  ]);

  const res = optimizeStaticBatches({ mergeCandidates, scene, collectionBuckets, originalMaterials });
  assert.equal(res.mergedBatchCount, 1);
  const merged = collectionBuckets.get('Forest')[0];
  assert.equal(originalMaterials.get(merged)?.isFoliageCard, true);
});
