import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { BOOKMARKS, DEFAULT_BOOKMARK } from '../src/config/presets.js';
import { createViewerStore } from '../src/state/viewerStore.js';
import { createWalkController } from '../src/physics/walkController.js';
import { createDoorSystem } from '../src/world/doorSystem.js';
import { USER_DATA_KEYS } from '../src/config/sceneContract.js';

test('default landing bookmark is eye-level living hearth while preserving aerial reset', () => {
  const store = createViewerStore();
  assert.equal(store.getState().bookmark, DEFAULT_BOOKMARK);
  assert.equal(DEFAULT_BOOKMARK, 'hearth');
  assert.ok(BOOKMARKS.hearth.pos[1] > 1.5 && BOOKMARKS.hearth.pos[1] < 2.2, 'hearth is eye-level');
  assert.ok(BOOKMARKS.aerial.pos[1] > 15, 'aerial overview bookmark preserved');
});

test('walkController click-to-walk arrives on open floor, cancels on manual input, stops at walls, and auto-opens nearby doors', () => {
  const makeWalkRig = ({ addWall = false, addClosedDoor = false } = {}) => {
    const camera = new THREE.PerspectiveCamera(50, 1.5, 0.1, 100);
    const doorSystem = createDoorSystem();
    const statuses = [];
    const targetEvents = [];
    const wc = createWalkController({
      camera,
      doorSystem,
      onStatus: (m) => statuses.push(m),
      onWalkTargetChange: (pt, reason) => targetEvents.push({ pt, reason }),
    });
    const group = new THREE.Group();
    const slab = new THREE.Mesh(new THREE.BoxGeometry(30, 0.2, 30));
    slab.position.set(0, -0.1, 0);
    slab.updateMatrixWorld(true);
    group.add(slab);
    if (addWall) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(6, 3, 0.3));
      wall.position.set(0, 1.5, 2.0);
      wall.updateMatrixWorld(true);
      group.add(wall);
    }
    let doorEntry = null;
    if (addClosedDoor) {
      const doorNode = new THREE.Group();
      doorNode.name = 'Door_Test_Closed';
      doorNode.position.set(0, 0, 2.0);
      doorNode.userData = { [USER_DATA_KEYS.interactiveDoor]: 'swing', [USER_DATA_KEYS.doorLabel]: '书房门' };
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(2.0, 2.2, 0.12));
      leaf.position.set(0, 1.1, 0);
      doorNode.add(leaf);
      doorNode.updateMatrixWorld(true);
      doorEntry = doorSystem.registerDoor(doorNode);
    }
    wc.buildOctree(group);
    wc.placePlayerAt([0, 0, 4.0], [0, 1.66, 0]);
    const idleKeys = { w: false, a: false, s: false, d: false, shift: false, space: false, analog: null };
    return { camera, wc, doorSystem, doorEntry, statuses, targetEvents, idleKeys };
  };

  // 1. Open floor arrival
  const open = makeWalkRig();
  assert.equal(open.wc.setWalkTarget([0, 0, 1.5]), true);
  for (let i = 0; i < 80 && open.wc.getWalkTarget(); i++) open.wc.update(0.03, open.idleKeys, { prefersReducedMotion: true });
  assert.equal(open.wc.getWalkTarget(), null);
  assert.ok(Math.abs(open.camera.position.z - 1.5) < 0.45);
  assert.ok(open.targetEvents.some((e) => e.reason === 'arrived'));

  // 2. Manual input immediately cancels auto-walk
  const manual = makeWalkRig();
  assert.equal(manual.wc.setWalkTarget([0, 0, -2.0]), true);
  manual.wc.update(0.03, { ...manual.idleKeys, w: true }, { prefersReducedMotion: true });
  assert.equal(manual.wc.getWalkTarget(), null);
  assert.ok(manual.targetEvents.some((e) => e.reason === 'manual'));

  // 3. Solid wall triggers honest obstacle block report (never teleports past wall)
  const blocked = makeWalkRig({ addWall: true });
  assert.equal(blocked.wc.setWalkTarget([0, 0, 0.0]), true);
  for (let i = 0; i < 120 && blocked.wc.getWalkTarget(); i++) blocked.wc.update(0.03, blocked.idleKeys, { prefersReducedMotion: true });
  assert.equal(blocked.wc.getWalkTarget(), null);
  assert.ok(blocked.camera.position.z > 2.1, 'player stayed on near side of wall');
  assert.ok(blocked.targetEvents.some((e) => e.reason === 'blocked'));

  // 4. Walking toward a closed door gently auto-opens it without HUD prompt clutter
  const autoDoor = makeWalkRig({ addClosedDoor: true });
  assert.equal(autoDoor.doorEntry.isOpen, false);
  assert.equal(autoDoor.wc.setWalkTarget([0, 0, 0.8]), true);
  for (let i = 0; i < 120 && autoDoor.wc.getWalkTarget(); i++) {
    autoDoor.wc.update(0.03, autoDoor.idleKeys, { prefersReducedMotion: true });
    autoDoor.doorSystem.update(0.03);
  }
  assert.equal(autoDoor.doorEntry.isOpen, true, 'door auto-opened on proximity');
  assert.equal(autoDoor.wc.evaluatePrompt().promptText, null, 'no verbose E-key prompt in simple viewer');
});
