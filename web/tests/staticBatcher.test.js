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
});
