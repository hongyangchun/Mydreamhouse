import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createDoorSystem } from '../src/world/doorSystem.js';

test('doorSystem registers initial open slider, animates swing/slide doors, and resolves closed collisions', () => {
  const ds = createDoorSystem();

  const sliderNode = new THREE.Group();
  sliderNode.name = 'Door_Living_Slider';
  sliderNode.position.set(-2.8, 0.36, -7.0);
  sliderNode.userData = {
    interactive_door: 'slide',
    door_open_deg: 0,
    door_slide: [2.6, 0, 0],
    door_label: '客厅中庭推拉门',
  };
  sliderNode.add(new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.8, 0.06)));

  const swingNode = new THREE.Group();
  swingNode.name = 'Door_Master2F_Suite';
  swingNode.position.set(1.72, 4.08, -13.05);
  swingNode.userData = {
    interactive_door: 'swing',
    door_open_deg: 90,
    door_slide: [0, 0, 0],
    door_label: '二楼主卧套房门',
  };
  swingNode.add(new THREE.Mesh(new THREE.BoxGeometry(0.96, 2.34, 0.05)));

  const sliderEntry = ds.registerDoor(sliderNode);
  const swingEntry = ds.registerDoor(swingNode);

  assert.equal(sliderEntry.isOpen, true);
  assert.equal(sliderEntry.progress, 1);
  assert.ok(Math.abs(sliderNode.position.x - (-0.2)) < 1e-6);

  assert.equal(swingEntry.isOpen, false);
  assert.equal(swingEntry.progress, 0);

  let settled = false;
  ds.toggleDoor(swingEntry);
  for (let i = 0; i < 60; i++) {
    ds.update(0.05, () => {
      settled = true;
    });
  }
  assert.equal(settled, true);
  assert.equal(swingEntry.progress, 1);
  assert.ok(Math.abs(swingNode.rotation.y - Math.PI / 2) < 1e-3);

  // Close swing door and verify capsule collider pushback
  ds.toggleDoor(swingEntry);
  for (let i = 0; i < 60; i++) ds.update(0.05);
  assert.equal(swingEntry.progress, 0);

  const playerCollider = {
    start: new THREE.Vector3(1.72, 4.4, -13.05),
    end: new THREE.Vector3(1.72, 5.4, -13.05),
    translate(v) {
      this.start.add(v);
      this.end.add(v);
    },
  };
  const playerBox = new THREE.Box3(
    new THREE.Vector3(1.3, 4.1, -13.4),
    new THREE.Vector3(2.1, 5.7, -12.7)
  );
  const beforeX = playerCollider.start.x;
  const beforeZ = playerCollider.start.z;
  ds.resolvePlayerBoxCollisions(playerBox, playerCollider);
  assert.ok(
    Math.hypot(playerCollider.start.x - beforeX, playerCollider.start.z - beforeZ) > 0.01
  );
});
