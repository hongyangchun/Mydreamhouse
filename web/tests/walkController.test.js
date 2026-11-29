import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createWalkController } from '../src/physics/walkController.js';
import { createDoorSystem } from '../src/world/doorSystem.js';
import { PLAYER_CONFIG } from '../src/config/presets.js';
import { LANDMARKS } from '../src/config/sceneContract.js';

test('walkController handles spawn reset, floor collision, deep-water respawn, and swing ride', () => {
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
  assert.equal(wc.getIsSwinging(), false);
  assert.ok(Math.abs(camera.position.x - PLAYER_CONFIG.spawnPos[0]) < 1e-5);

  // Step forward slightly with 'w' key held
  const moveKeys = { w: true, a: false, s: false, d: false, shift: false, space: false };
  wc.update(0.04, moveKeys, { swingPivot: null, prefersReducedMotion: true });
  assert.ok(Math.abs(camera.position.z - PLAYER_CONFIG.spawnPos[2]) > 1e-4);

  // Deep water threshold triggers respawn to wooden bridge bank
  wc.placePlayerAt([0, PLAYER_CONFIG.deepWaterThresholdY - 0.8, 0]);
  wc.update(0.016, { w: false, a: false, s: false, d: false, shift: false, space: false }, {
    swingPivot: null,
    prefersReducedMotion: true,
  });
  assert.ok(Math.abs(camera.position.z - PLAYER_CONFIG.respawnPos[2]) < 1e-4);
  assert.ok(statuses.some((m) => m.includes('深水区')));

  // Swing prompt + mounting/unmounting
  const swingPivot = new THREE.Group();
  swingPivot.position.set(LANDMARKS.courtyardSwing[0], 2.3, LANDMARKS.courtyardSwing[2]);
  swingPivot.updateMatrixWorld(true);

  wc.placePlayerAt([LANDMARKS.courtyardSwing[0], 0.2, LANDMARKS.courtyardSwing[2]]);
  const nearPrompt = wc.evaluatePrompt(swingPivot);
  assert.equal(nearPrompt.swingInRange, true);
  assert.ok(nearPrompt.promptText.includes('秋千'));

  assert.equal(wc.toggleSwingRide(swingPivot), true);
  assert.equal(wc.getIsSwinging(), true);
  const ridingPrompt = wc.evaluatePrompt(swingPivot);
  assert.ok(ridingPrompt.promptText.includes('下秋千'));

  assert.equal(wc.toggleSwingRide(swingPivot), false);
  assert.equal(wc.getIsSwinging(), false);
});
