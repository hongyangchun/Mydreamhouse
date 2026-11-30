import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createOrbitCameraEnhancer } from '../src/engine/orbitCameraEnhancer.js';
import { USER_DATA_KEYS } from '../src/config/sceneContract.js';

const IDLE = { w: false, a: false, s: false, d: false, q: false, e: false, shift: false };

function setup() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 800 / 600, 0.1, 1200);
  camera.position.set(0, 5, 20);
  const orbit = { target: new THREE.Vector3(0, 2.4, 0), update() {} };
  const calls = { interact: 0, focus: [], anims: [] };
  const clampCameraGround = (minY) => {
    if (camera.position.y >= minY) return false;
    camera.position.y = minY;
    return true;
  };
  const enhancer = createOrbitCameraEnhancer({
    camera,
    orbit,
    scene,
    animateCameraTo: (pos, target, opts) => calls.anims.push({ pos, target, opts }),
    clampCameraGround,
    onUserInteract: () => {
      calls.interact += 1;
    },
    onFocusStatus: (msg) => calls.focus.push(msg),
  });
  camera.lookAt(orbit.target);
  camera.updateMatrixWorld(true);
  return { scene, camera, orbit, calls, enhancer };
}

test('orbitCameraEnhancer flies camera & target together with WASDQE, Shift boost, and ground clamp', () => {
  const { camera, orbit, calls, enhancer } = setup();
  assert.equal(enhancer.updateOrbitFly(0.1, IDLE), false);
  assert.equal(enhancer.updateOrbitFly(0.1, null), false);
  assert.equal(calls.interact, 0, 'idle frames must not count as user interaction');

  // W: 12 m/s -> 1.2m along the look direction per 0.1s; camera and target shift by the same delta.
  const cam0 = camera.position.clone();
  const tgt0 = orbit.target.clone();
  assert.equal(enhancer.updateOrbitFly(0.1, { ...IDLE, w: true }), true);
  const camDelta = camera.position.clone().sub(cam0);
  const tgtDelta = orbit.target.clone().sub(tgt0);
  assert.ok(Math.abs(camDelta.length() - 1.2) < 1e-6);
  assert.ok(camDelta.distanceTo(tgtDelta) < 1e-9, 'orbit pivot offset must be preserved');
  assert.ok(camDelta.z < 0, 'W flies toward the look target');
  assert.equal(calls.interact, 1, 'movement keys cancel autoOrbit/boat cruise');

  // Shift: 24 m/s -> 2.4m per 0.1s. D strafes along camera right (pure +X here).
  const cam1 = camera.position.clone();
  enhancer.updateOrbitFly(0.1, { ...IDLE, d: true, shift: true });
  assert.ok(Math.abs(camera.position.distanceTo(cam1) - 2.4) < 1e-6);
  assert.ok(Math.abs(camera.position.x - cam1.x - 2.4) < 1e-6);

  // E rises; Q sinks and stops at the ground clamp without dragging the pivot below -1.5.
  const cam2 = camera.position.clone();
  const tgt2 = orbit.target.clone();
  enhancer.updateOrbitFly(0.1, { ...IDLE, e: true });
  assert.ok(Math.abs(camera.position.y - cam2.y - 1.2) < 1e-6);
  assert.ok(Math.abs(orbit.target.y - tgt2.y - 1.2) < 1e-6);
  for (let i = 0; i < 400; i++) enhancer.updateOrbitFly(0.1, { ...IDLE, q: true, shift: true });
  assert.ok(camera.position.y >= 0.45);
  assert.ok(orbit.target.y >= -1.5);
});

test('orbitCameraEnhancer double-click focus raycasts visible meshes only and glides to a close-up', () => {
  const { scene, calls, enhancer } = setup();
  const wall = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 0.5), new THREE.MeshStandardMaterial());
  wall.position.set(0, 2.4, 0);
  scene.add(wall);
  // A hidden roof sits between the camera and the wall: it must never steal the focus hit.
  const hiddenRoof = new THREE.Mesh(new THREE.BoxGeometry(30, 0.4, 30), new THREE.MeshStandardMaterial());
  hiddenRoof.position.set(0, 4, 8);
  hiddenRoof.visible = false;
  scene.add(hiddenRoof);
  // Collision proxies and point clouds are never focus targets.
  const collider = new THREE.Mesh(new THREE.BoxGeometry(30, 0.2, 30), new THREE.MeshBasicMaterial());
  collider.position.set(0, 2.4, 10);
  collider.userData[USER_DATA_KEYS.colliderOnly] = true;
  scene.add(collider);
  scene.add(new THREE.Points(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 2.4, 10)])));
  scene.updateMatrixWorld(true);

  const dom = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) };
  // Screen center follows the camera's look ray; it lands on the front face (z = +0.25) just before the target.
  const expectedHit = new THREE.Vector3(0, 5, 20).addScaledVector(
    new THREE.Vector3(0, 2.4, 0).sub(new THREE.Vector3(0, 5, 20)).normalize(),
    19.75 / Math.cos(Math.atan2(2.6, 20))
  );
  const expectedDist = THREE.MathUtils.clamp(expectedHit.distanceTo(new THREE.Vector3(0, 5, 20)) * 0.55, 4.0, 18.0);

  assert.equal(enhancer.focusAtClientPoint(400, 300, dom), true);
  assert.equal(calls.interact, 1, 'focus cancels autoOrbit/boat cruise');
  assert.deepEqual(calls.focus, ['已聚焦该处，可自由旋转缩放（按 R 复位全景）']);
  assert.equal(calls.anims.length, 1);
  const { pos, target, opts } = calls.anims[0];
  assert.equal(opts.duration, 0.72);
  assert.ok(new THREE.Vector3(...target).distanceTo(expectedHit) < 1e-9, `hit ${target} != ${expectedHit.toArray()}`);
  const endPos = new THREE.Vector3(...pos);
  assert.ok(Math.abs(endPos.distanceTo(new THREE.Vector3(...target)) - expectedDist) < 1e-6);
  assert.ok(endPos.z > 0.25, 'camera approaches from its current side');
  assert.ok(pos[1] >= Math.max(1.2, target[1] + 0.6) - 1e-9);

  // A miss (ray above everything) reports false and triggers no animation or callbacks.
  const animsBefore = calls.anims.length;
  const interactBefore = calls.interact;
  assert.equal(enhancer.focusAtClientPoint(400, 0, dom), false);
  assert.equal(calls.anims.length, animsBefore);
  assert.equal(calls.interact, interactBefore);
});
