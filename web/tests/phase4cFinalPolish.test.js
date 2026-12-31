import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  INDOOR_EXCLUSION_BOXES,
  isInsideIndoorExclusion,
  sampleOutdoorPosition,
} from '../src/world/indoorExclusion.js';
import { readUv1 } from '../src/scene/roomDetailHelpers.js';
import { perturbFarShoreTrees } from '../src/scene/interiorDetail.js';
import { createWalkInput } from '../src/ui/walkInput.js';

test('indoor exclusion boxes block 1F/2F/treehouse interiors while keeping courtyard, lake, and 2F open terraces outdoor', () => {
  assert.equal(INDOOR_EXCLUSION_BOXES.length, 5);
  // Strictly indoor points (Three.js Y-up: x=bx, y=bz, z=-by)
  assert.equal(isInsideIndoorExclusion(10.2, 1.5, -4.1), true, '1F study center must be indoor');
  assert.equal(isInsideIndoorExclusion(-1.5, 1.8, -10.2), true, '1F living room must be indoor');
  assert.equal(isInsideIndoorExclusion(-10.5, 1.5, -12.0), true, '1F foyer must be indoor');
  assert.equal(isInsideIndoorExclusion(11.0, 1.5, -11.0), true, '1F elder suite must be indoor');
  assert.equal(isInsideIndoorExclusion(-10.2, 1.5, 1.2), true, '1F lakeside dining must be indoor');
  assert.equal(isInsideIndoorExclusion(-2.3, 5.2, -11.3), true, '2F master bedroom must be indoor');
  assert.equal(isInsideIndoorExclusion(11.2, 5.2, -21.8), true, 'Treehouse study cabin must be indoor');

  // Strictly outdoor points
  assert.equal(isInsideIndoorExclusion(4.35, 1.5, -1.15), false, 'Courtyard cherry must be outdoor');
  assert.equal(isInsideIndoorExclusion(0.0, 1.5, 2.0), false, 'Courtyard center must be outdoor');
  assert.equal(isInsideIndoorExclusion(0.0, 1.0, 22.0), false, 'South lake must be outdoor');
  assert.equal(isInsideIndoorExclusion(-10.2, 5.0, -0.5), false, '2F west open sunset terrace must be outdoor');
  assert.equal(isInsideIndoorExclusion(10.2, 5.0, -0.5), false, '2F east open starlight terrace must be outdoor');

  // sampleOutdoorPosition skips indoor draws and returns outdoor coordinates
  let calls = 0;
  const pt = sampleOutdoorPosition(() => {
    calls += 1;
    return calls <= 3 ? [10.2, 1.5, -4.1] : [2.0, 3.0, 1.0];
  });
  assert.equal(calls, 4);
  assert.deepEqual(pt, [2.0, 3.0, 1.0]);
  assert.equal(isInsideIndoorExclusion(...pt), false);
});

test('readUv1 samples single upward-facing triangle centroid instead of averaging across separate UV2 islands', () => {
  const geom = new THREE.BufferGeometry();
  // Triangle 0: side-facing (normal +Z) at UV2 island (0.90, 0.90)
  // Triangle 1: upward-facing (normal +Y) at UV2 island (0.12, 0.24)
  geom.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0, 0,   1, 0, 0,   0, 1, 0,
    0, 1, 0,   0, 1, 1,   1, 1, 0,
  ], 3));
  geom.setAttribute('uv1', new THREE.Float32BufferAttribute([
    0.88, 0.88,  0.92, 0.88,  0.90, 0.94,
    0.10, 0.22,  0.14, 0.22,  0.12, 0.28,
  ], 2));
  const mesh = new THREE.Mesh(geom);
  const [u, v] = readUv1(mesh);
  assert.ok(Math.abs(u - 0.12) < 1e-5, `Expected top-island u=0.12, got ${u}`);
  assert.ok(Math.abs(v - 0.24) < 1e-5, `Expected top-island v=0.24, got ${v}`);
  geom.dispose();
});

test('perturbFarShoreTrees deterministically clusters FarShore_Tree_* roots without touching other nodes', () => {
  const root = new THREE.Group();
  const trees = [];
  for (let i = 0; i < 6; i++) {
    const g = new THREE.Group();
    g.name = `FarShore_Tree_${i}`;
    g.position.set(-100 + i * 9, 5, 300);
    g.scale.set(2, 2, 2);
    const child = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
    child.name = `FarShore_Tree_${i}_1`;
    g.add(child);
    root.add(g);
    trees.push(g);
  }
  const house = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
  house.name = 'Wall_NorthExt_Wall';
  house.position.set(0, 1, -14);
  root.add(house);

  const res = perturbFarShoreTrees(root);
  assert.equal(res.perturbed, 6);
  assert.deepEqual(house.position.toArray(), [0, 1, -14]);
  assert.ok(trees.some((t) => Math.abs(t.position.z - 300) > 1.0), 'Expected Z depth stagger');
  assert.ok(trees.some((t) => Math.abs(t.scale.y - 2) > 0.15), 'Expected vertical scale variation');
});

test('createWalkInput skips PointerLock on touch-like clicks and degrades silently on rejection', () => {
  const listeners = new Map();
  const fakeTarget = () => ({
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener() {},
  });
  const origWin = globalThis.window;
  const origDoc = globalThis.document;
  const origMatch = globalThis.matchMedia;
  const win = fakeTarget();
  const canvas = fakeTarget();
  globalThis.window = win;
  globalThis.document = { documentElement: { classList: { toggle() {} } } };
  globalThis.matchMedia = () => ({ matches: false });

  try {
    let lockCalls = 0;
    let statusMsg = '';
    const store = {
      getState: () => ({ navMode: 'walk' }),
      setStatus: (m) => { statusMsg = m; },
    };
    const input = createWalkInput({
      canvas,
      store,
      moveKeys: { analog: null },
      joystickEl: null,
      knobEl: null,
      isPointerLocked: () => false,
      requestPointerLock: (onRejected) => {
        lockCalls += 1;
        onRejected?.();
      },
      onWalkLookDelta: () => {},
      onWalkPrimaryClick: () => false,
    });

    // Touch-simulated click on non-ground must NOT invoke requestPointerLock
    listeners.get('pointerdown').forEach((fn) => fn({ button: 0, pointerId: 1, pointerType: 'touch', clientX: 100, clientY: 100 }));
    listeners.get('click').forEach((fn) => fn({ pointerType: 'touch', clientX: 100, clientY: 100 }));
    assert.equal(lockCalls, 0);

    // Mouse click invokes requestPointerLock and degrades via status hint on rejection
    listeners.get('pointerdown').forEach((fn) => fn({ button: 0, pointerId: 2, pointerType: 'mouse', clientX: 120, clientY: 120 }));
    listeners.get('click').forEach((fn) => fn({ pointerType: 'mouse', clientX: 120, clientY: 120 }));
    assert.equal(lockCalls, 1);
    assert.ok(statusMsg.includes('拖拽环顾'));

    input.dispose();
  } finally {
    globalThis.window = origWin;
    globalThis.document = origDoc;
    globalThis.matchMedia = origMatch;
  }
});
