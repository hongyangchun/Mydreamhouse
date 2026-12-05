import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createLivingWorld } from '../src/world/livingWorld.js';
import { KOI_SPECS, WATERFOWL_SPECS } from '../src/config/presets.js';

test('livingWorld spawns koi schools sharing materials by color and reusing geometries', () => {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1.5, 0.1, 200);
  const orbit = { target: new THREE.Vector3(), update() {} };

  createLivingWorld({ scene, camera, orbit });
  const koiGroups = scene.children.filter((c) => c.isGroup);
  assert.equal(koiGroups.length, KOI_SPECS.length);

  const materials = new Set();
  const geometries = new Set();
  for (const g of koiGroups) {
    for (const child of g.children) {
      if (child.isMesh) {
        materials.add(child.material);
        geometries.add(child.geometry);
      }
    }
  }
  const uniqueColors = new Set(KOI_SPECS.map((s) => s.col));
  assert.equal(materials.size, uniqueColors.size);
  assert.equal(geometries.size, 2); // shared body + tail geometries
});

test('livingWorld animates swimming duck flock and 3 geese along lake trajectories', () => {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1.5, 0.1, 200);
  const orbit = { target: new THREE.Vector3(), update() {} };

  const world = createLivingWorld({ scene, camera, orbit });
  const waterfowlNodes = new Map();
  for (const spec of WATERFOWL_SPECS) {
    const obj = new THREE.Group();
    obj.name = spec.name;
    scene.add(obj);
    waterfowlNodes.set(spec.name, obj);
  }

  world.setEntities({ waterfowlNodes });

  const duck0 = waterfowlNodes.get('Waterfowl_Duck_0');
  const goose0 = waterfowlNodes.get('Waterfowl_Goose_0');

  world.update(0.016, 1.0, { navMode: 'orbit', hasCameraAnim: false, prefersReducedMotion: false });
  const duckPos1 = duck0.position.clone();
  const goosePos1 = goose0.position.clone();

  world.update(0.016, 3.5, { navMode: 'orbit', hasCameraAnim: false, prefersReducedMotion: false });
  assert.ok(duck0.position.distanceTo(duckPos1) > 0.25);
  assert.ok(goose0.position.distanceTo(goosePos1) > 0.25);
  assert.ok(Math.abs(duck0.position.y - (-1.16)) < 0.05);
  assert.ok(Math.abs(goose0.position.y - (-1.165)) < 0.05);
});
