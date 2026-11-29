import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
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
