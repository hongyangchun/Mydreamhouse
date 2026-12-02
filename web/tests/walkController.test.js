import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Octree } from 'three/examples/jsm/math/Octree.js';
import { createWalkController } from '../src/physics/walkController.js';
import { createDoorSystem } from '../src/world/doorSystem.js';
import { PLAYER_CONFIG } from '../src/config/presets.js';

test('walkController handles spawn reset, floor collision, door prompt, and deep-water respawn', () => {
  const camera = new THREE.PerspectiveCamera(50, 1.5, 0.1, 100);
  const doorSystem = createDoorSystem();
  const statuses = [];
  const wc = createWalkController({
    camera,
    doorSystem,
    onStatus: (msg) => statuses.push(msg),
  });

  // Flat ground slab at y = 0 covering [-10..10, -10..10]
  const colliderGroup = new THREE.Group();
  const slab = new THREE.Mesh(new THREE.BoxGeometry(20, 0.2, 20));
  slab.position.set(0, -0.1, 0);
  slab.updateMatrixWorld(true);
  colliderGroup.add(slab);
  wc.buildOctree(colliderGroup);

  wc.resetToSpawn();
  assert.ok(Math.abs(camera.position.x - PLAYER_CONFIG.spawnPos[0]) < 1e-5);

  // Step forward slightly with 'w' key held
  const moveKeys = { w: true, a: false, s: false, d: false, shift: false, space: false };
  wc.update(0.04, moveKeys, { prefersReducedMotion: true });
  assert.ok(Math.abs(camera.position.z - PLAYER_CONFIG.spawnPos[2]) > 1e-4);

  // Deep water threshold triggers respawn to wooden bridge bank
  wc.placePlayerAt([0, PLAYER_CONFIG.deepWaterThresholdY - 0.8, 0]);
  wc.update(0.016, { w: false, a: false, s: false, d: false, shift: false, space: false }, {
    prefersReducedMotion: true,
  });
  assert.ok(Math.abs(camera.position.z - PLAYER_CONFIG.respawnPos[2]) < 1e-4);
  assert.ok(statuses.some((m) => m.includes('深水区')));

  // Neutral prompt when no door is hovered
  assert.deepEqual(wc.evaluatePrompt(), { hoveredDoor: null, promptText: null });
});

test('walkController builds the octree lazily, idempotently, and exposes readiness', () => {
  const camera = new THREE.PerspectiveCamera(50, 1.5, 0.1, 100);
  const wc = createWalkController({ camera, doorSystem: createDoorSystem() });
  assert.equal(wc.isOctreeReady(), false);

  const calls = [];
  const original = Octree.prototype.fromGraphNode;
  Octree.prototype.fromGraphNode = function patched(group) {
    calls.push(group);
    return original.call(this, group);
  };
  const colliderGroup = new THREE.Group();
  const slab = new THREE.Mesh(new THREE.BoxGeometry(20, 0.2, 20));
  slab.position.set(0, -0.1, 0);
  slab.updateMatrixWorld(true);
  colliderGroup.add(slab);
  try {
    assert.equal(wc.ensureOctree(colliderGroup), true);
    assert.equal(wc.isOctreeReady(), true);
    // Walk clicked during GLB load and the later setNavMode() guard race for the same group: built exactly once.
    assert.equal(wc.ensureOctree(colliderGroup), true);
    assert.equal(wc.buildOctree(new THREE.Group()), true);
  } finally {
    Octree.prototype.fromGraphNode = original;
  }
  assert.equal(calls.length, 1);
  assert.equal(calls[0], colliderGroup);

  // Until a collider group exists the controller stays honestly "not ready" instead of building an empty octree
  const fresh = createWalkController({ camera, doorSystem: createDoorSystem() });
  assert.equal(fresh.ensureOctree(null), false);
  assert.equal(fresh.isOctreeReady(), false);
});

test('walkController bounds Octree.split() to a minimum node size and restores the prototype afterwards', () => {
  const camera = new THREE.PerspectiveCamera(50, 1.5, 0.1, 100);
  const wc = createWalkController({ camera, doorSystem: createDoorSystem() });

  // A 0.3 m knot of four overlapping dense cubes: every octant holds hundreds of inseparable triangles, so
  // stock three.js recurses to level 16 re-copying them into 8 children each time (exponential blow-up). The
  // guard must stop after the single root split (children are 0.17 m < MIN_OCTREE_NODE_SIZE).
  const group = new THREE.Group();
  for (const [dx, dy, dz] of [[0, 0, 0], [0.03, 0, 0], [0, 0.03, 0], [0, 0, 0.03]]) {
    const cube = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3, 6, 6, 6));
    cube.position.set(dx, dy, dz);
    cube.updateMatrixWorld(true);
    group.add(cube);
  }
  const baseSplit = Octree.prototype.split;
  let splitCalls = 0;
  const countedSplit = function (level) {
    splitCalls++;
    return baseSplit.call(this, level);
  };
  Octree.prototype.split = countedSplit;
  const t0 = performance.now();
  try {
    assert.equal(wc.buildOctree(group), true);
  } finally {
    Octree.prototype.split = baseSplit;
  }
  assert.equal(splitCalls, 1);
  assert.equal(wc.isOctreeReady(), true);
  assert.ok(performance.now() - t0 < 500, 'bounded build must be fast');

  // Sanity: without the guard the same knot explodes (proves the test is meaningful).
  let unguarded = 0;
  const probe = new Octree();
  const origSplit = Octree.prototype.split;
  Octree.prototype.split = function (level) {
    if (level >= 6) return; // cap the probe so the test itself cannot hang
    unguarded++;
    return origSplit.call(this, level);
  };
  try {
    probe.fromGraphNode(group);
  } finally {
    Octree.prototype.split = origSplit;
  }
  assert.ok(unguarded > 8, `expected deep recursion without the guard, got ${unguarded} splits`);
});

test('walkController supports analog joystick proportional forward motion and preserves keyboard parity', () => {
  const makeFixture = () => {
    const camera = new THREE.PerspectiveCamera(50, 1.5, 0.1, 100);
    const wc = createWalkController({ camera, doorSystem: createDoorSystem() });
    const colliderGroup = new THREE.Group();
    const slab = new THREE.Mesh(new THREE.BoxGeometry(40, 0.2, 40));
    slab.position.set(0, -0.1, 0);
    slab.updateMatrixWorld(true);
    colliderGroup.add(slab);
    wc.buildOctree(colliderGroup);
    wc.placePlayerAt([0, 0, 4], [0, 1.66, -10]);
    wc.update(0.016, { w: false, a: false, s: false, d: false, shift: false, space: false, analog: null }, {
      prefersReducedMotion: true,
    });
    const startZ = camera.position.z;
    return { camera, wc, startZ };
  };

  // Full analog forward push moves along camera forward (-Z here)
  const full = makeFixture();
  full.wc.update(0.05, { w: false, a: false, s: false, d: false, shift: false, space: false, analog: { x: 0, y: 1 } }, {
    prefersReducedMotion: true,
  });
  const fullDist = full.startZ - full.camera.position.z;
  assert.ok(fullDist > 1e-3, 'analog forward push should move forward');

  // Half analog push produces ~50% of full-push displacement
  const half = makeFixture();
  half.wc.update(0.05, { w: false, a: false, s: false, d: false, shift: false, space: false, analog: { x: 0, y: 0.5 } }, {
    prefersReducedMotion: true,
  });
  const halfDist = half.startZ - half.camera.position.z;
  assert.ok(Math.abs(halfDist / fullDist - 0.5) < 0.02, `expected half displacement ratio ~0.5, got ${halfDist / fullDist}`);

  // analog: null matches keyboard-only behavior exactly
  const kbOnly = makeFixture();
  kbOnly.wc.update(0.05, { w: true, a: false, s: false, d: false, shift: false, space: false }, {
    prefersReducedMotion: true,
  });
  const kbNull = makeFixture();
  kbNull.wc.update(0.05, { w: true, a: false, s: false, d: false, shift: false, space: false, analog: null }, {
    prefersReducedMotion: true,
  });
  assert.equal(kbOnly.camera.position.z, kbNull.camera.position.z);
  assert.equal(kbOnly.camera.position.x, kbNull.camera.position.x);
});
