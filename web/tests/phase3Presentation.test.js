import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { BOOKMARKS, DEFAULT_BOOKMARK } from '../src/config/presets.js';
import { createViewerStore } from '../src/state/viewerStore.js';
import { pointInPolygon, projectCameraToPlan, threeToBlender } from '../src/config/floorPlan.js';
import { buildLoadingPlanSvgMarkup, buildPlanSvgMarkup } from '../src/ui/planView.js';
import { createGestureHint, GESTURE_HINT_STORAGE_KEY } from '../src/ui/gestureHint.js';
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

test('buildLoadingPlanSvgMarkup reuses planToSvg with stroke-dasharray line drawing', () => {
  const svg = buildLoadingPlanSvgMarkup('1F');
  assert.match(svg, /^<svg class="loading-plan-svg" viewBox="/);
  assert.match(svg, /class="load-draw load-wall load-wall--ext"/);
  assert.match(svg, /stroke-dasharray="\d+" stroke-dashoffset="\d+"/);
  assert.match(svg, /--delay:/);
  assert.match(svg, /<\/svg>$/);
});

test('projectCameraToPlan maps 1F living, 2F upper floor, and exterior positions accurately', () => {
  assert.deepEqual(threeToBlender([1.9, 1.85, -10.3]), [1.9, 10.3, 1.85]);
  assert.equal(pointInPolygon(0, 0, [[-1, -1], [1, -1], [1, 1], [-1, 1]]), true);
  assert.equal(pointInPolygon(5, 0, [[-1, -1], [1, -1], [1, 1], [-1, 1]]), false);

  const hearth = projectCameraToPlan(BOOKMARKS.hearth.pos, [-1, 0, 0], '1F');
  assert.equal(hearth.detectedLevel, '1F');
  assert.equal(hearth.inBounds, true);
  assert.equal(hearth.roomId, 'living');
  assert.ok(Math.abs(hearth.headingDeg - 180) < 1e-3);

  const onsen = projectCameraToPlan([-11.25, 5.5, -11.3], [0, 0, -1]);
  assert.equal(onsen.detectedLevel, '2F');
  assert.equal(onsen.inBounds, true);

  const boat = projectCameraToPlan(BOOKMARKS.boat.pos, [0, 0, -1], '1F');
  assert.equal(boat.roomId, null);

  const markup = buildPlanSvgMarkup('1F', null, 'living');
  assert.match(markup, /data-plan-marker/);
  assert.match(markup, /is-current" data-room="living"/);
});

test('createGestureHint persists dismissal in localStorage on first movement and stays dismissed', () => {
  const mem = new Map();
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)) };
  const el = { hidden: true };
  let dismissClick = null;
  const dismissBtn = {
    addEventListener: (_t, fn) => { dismissClick = fn; },
    removeEventListener: () => { dismissClick = null; },
  };

  const hint = createGestureHint({ el, dismissBtn, storage });
  assert.equal(el.hidden, true, 'hidden while loading');
  hint.setReady(true);
  assert.equal(el.hidden, false, 'visible once loaded on first visit');
  assert.equal(hint.notifyMoved(), true);
  assert.equal(el.hidden, true, 'hidden after first real movement');
  assert.equal(mem.get(GESTURE_HINT_STORAGE_KEY), '1');
  hint.dispose();

  // Subsequent visit stays dismissed immediately
  const el2 = { hidden: true };
  const hint2 = createGestureHint({ el: el2, dismissBtn: null, storage });
  hint2.setReady(true);
  assert.equal(el2.hidden, true);
  assert.equal(hint2.isDismissed(), true);

  // Manual close button also persists
  mem.clear();
  const el3 = { hidden: true };
  const hint3 = createGestureHint({ el: el3, dismissBtn, storage });
  hint3.setReady(true);
  assert.equal(el3.hidden, false);
  dismissClick();
  assert.equal(el3.hidden, true);
  assert.equal(mem.get(GESTURE_HINT_STORAGE_KEY), '1');
  hint3.dispose();
});

test('walkController click-to-walk arrives on open floor, cancels on manual input, and reports wall/closed-door blocks honestly', () => {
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
    if (addClosedDoor) {
      const doorNode = new THREE.Group();
      doorNode.name = 'Door_Test_Closed';
      doorNode.position.set(0, 0, 2.0);
      doorNode.userData = { [USER_DATA_KEYS.interactiveDoor]: 'swing', [USER_DATA_KEYS.doorLabel]: '书房门' };
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(2.0, 2.2, 0.12));
      leaf.position.set(0, 1.1, 0);
      doorNode.add(leaf);
      doorNode.updateMatrixWorld(true);
      doorSystem.registerDoor(doorNode);
    }
    wc.buildOctree(group);
    wc.placePlayerAt([0, 0, 4.0], [0, 1.66, 0]);
    const idleKeys = { w: false, a: false, s: false, d: false, shift: false, space: false, analog: null };
    return { camera, wc, statuses, targetEvents, idleKeys };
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
  assert.ok(blocked.statuses.some((m) => m.includes('阻挡')));

  // 4. Closed door triggers honest closed-door report with door label
  const doorBlock = makeWalkRig({ addClosedDoor: true });
  assert.equal(doorBlock.wc.setWalkTarget([0, 0, 0.0]), true);
  for (let i = 0; i < 120 && doorBlock.wc.getWalkTarget(); i++) doorBlock.wc.update(0.03, doorBlock.idleKeys, { prefersReducedMotion: true });
  assert.equal(doorBlock.wc.getWalkTarget(), null);
  assert.ok(doorBlock.targetEvents.some((e) => e.reason === 'blocked-door'));
  assert.ok(doorBlock.statuses.some((m) => m.includes('书房门') && m.includes('未打开')));
});
