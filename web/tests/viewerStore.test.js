import test from 'node:test';
import assert from 'node:assert/strict';
import { createViewerStore } from '../src/state/viewerStore.js';
import { roomById } from '../src/config/floorPlan.js';

test('viewerStore enforces invariants across cutaway cycle, walk mode, roof styles, and bookmarks', () => {
  const store = createViewerStore();
  let notifications = 0;
  const unsub = store.subscribe(() => {
    notifications += 1;
  });
  assert.equal(notifications, 1);
  assert.equal(store.getState().cutawayStage, 'full');

  // 1-click cutaway cycle: full -> 2f -> 1f -> full
  store.cycleCutaway();
  let s = store.getState();
  assert.equal(s.cutawayStage, '2f');
  assert.equal(s.visibility.roof, false);
  assert.equal(s.visibility.secondFloor, true);

  store.cycleCutaway();
  s = store.getState();
  assert.equal(s.cutawayStage, '1f');
  assert.equal(s.visibility.roof, false);
  assert.equal(s.visibility.secondFloor, false);

  store.cycleCutaway();
  s = store.getState();
  assert.equal(s.cutawayStage, 'full');
  assert.equal(s.visibility.roof, true);
  assert.equal(s.visibility.secondFloor, true);

  store.selectBookmark('cutaway1f');
  s = store.getState();
  assert.equal(s.bookmark, 'cutaway1f');
  assert.equal(s.cutawayStage, '1f');

  store.setNavMode('walk');
  s = store.getState();
  assert.equal(s.navMode, 'walk');
  assert.equal(s.visibility.roof, true);
  assert.equal(s.visibility.secondFloor, true);

  store.selectBookmark('wisteria');
  s = store.getState();
  assert.equal(s.navMode, 'orbit');
  assert.equal(s.bookmark, 'wisteria');

  store.setOrbitTool('pan');
  assert.equal(store.getState().orbitTool, 'pan');

  // Composable Season x Weather x TimeOfDay consistency (snow forces winter, leaving winter clears snow)
  store.setWeather('snow');
  assert.equal(store.getState().weather, 'snow');
  assert.equal(store.getState().season, 'winter');

  store.setSeason('summer');
  assert.equal(store.getState().season, 'summer');
  assert.equal(store.getState().weather, 'clear');

  store.setTimeOfDay('night');
  assert.equal(store.getState().timeOfDay, 'night');

  store.selectBookmark('cutaway1f');
  assert.equal(store.getState().visibility.roof, false);
  assert.equal(store.getState().estateStyle, 'jiangnan');
  store.setEstateStyle('nordic');
  assert.equal(store.getState().estateStyle, 'nordic');
  assert.equal(store.getState().visibility.roof, true);
  assert.equal(store.getState().visibility.secondFloor, true);
  store.setEstateStyle('tuscan');
  assert.equal(store.getState().estateStyle, 'tuscan');
  store.setEstateStyle('modern');
  assert.equal(store.getState().estateStyle, 'modern');
  store.setEstateStyle('invalid');
  assert.equal(store.getState().estateStyle, 'modern');

  store.setClayMode(true);
  assert.equal(store.getState().clayMode, true);
  store.setAudioEnabled(true);
  assert.equal(store.getState().audioEnabled, true);

  unsub();
});

test('viewerStore autoOrbit toggles only in orbit mode and resets on navMode changes & bookmark selects', () => {
  const store = createViewerStore();
  let notifications = 0;
  const unsub = store.subscribe(() => {
    notifications += 1;
  });
  const s = () => store.getState();
  assert.equal(s().autoOrbit, false, 'autoOrbit must start disabled');
  assert.match(s().statusMessage, /双击聚焦 · WASD\/QE 飞巡 · R 复位/, 'initial hint advertises fly/focus/reset');

  // Toggle on, idempotent set does not notify, explicit off notifies.
  const before = notifications;
  store.toggleAutoOrbit();
  assert.equal(s().autoOrbit, true);
  assert.equal(notifications, before + 1);
  store.setAutoOrbit(true);
  assert.equal(s().autoOrbit, true);
  assert.equal(notifications, before + 1, 're-setting the same value must not notify');
  store.setAutoOrbit(false);
  assert.equal(s().autoOrbit, false);
  assert.equal(notifications, before + 2);

  // Selecting a bookmark is an explicit camera intent and always clears autoOrbit.
  store.toggleAutoOrbit();
  assert.equal(s().autoOrbit, true);
  store.selectBookmark('aerial');
  assert.equal(s().autoOrbit, false);

  // Entering walk mode clears autoOrbit, and it cannot be enabled while walking.
  store.toggleAutoOrbit();
  store.setNavMode('walk');
  assert.equal(s().autoOrbit, false);
  store.setAutoOrbit(true);
  store.toggleAutoOrbit();
  assert.equal(s().autoOrbit, false, 'autoOrbit must never be active in walk mode');

  // Re-setting navMode (even the same orbit mode) resets, but orbit-tool changes do not interrupt.
  store.setNavMode('orbit');
  store.toggleAutoOrbit();
  assert.equal(s().autoOrbit, true);
  store.setNavMode('orbit');
  assert.equal(s().autoOrbit, false);
  store.toggleAutoOrbit();
  store.setOrbitTool('pan');
  assert.equal(s().autoOrbit, true);

  // Bookmark selection from walk mode flips to orbit but still never resumes autoOrbit.
  store.setNavMode('walk');
  store.selectBookmark('wisteria');
  assert.equal(s().navMode, 'orbit');
  assert.equal(s().autoOrbit, false);

  unsub();
});

test('viewerStore manages planLevel and selectRoom atomically', () => {
  const store = createViewerStore();
  assert.equal(store.getState().planLevel, '1F');
  assert.equal(store.getState().selectedRoomId, null);

  store.setPlanLevel('2F');
  assert.equal(store.getState().planLevel, '2F');
  store.setPlanLevel('invalid');
  assert.equal(store.getState().planLevel, '2F');

  store.setNavMode('walk');
  const living = roomById('living');
  store.selectRoom(living);
  let s = store.getState();
  assert.equal(s.navMode, 'orbit');
  assert.equal(s.autoOrbit, false);
  assert.equal(s.planLevel, '1F');
  assert.equal(s.selectedRoomId, 'living');
  assert.equal(s.visibility.roof, false);
  assert.equal(s.visibility.secondFloor, false);
  assert.match(s.statusMessage, /无柱大客厅/);

  const master = roomById('masterBed');
  store.selectRoom(master);
  s = store.getState();
  assert.equal(s.planLevel, '2F');
  assert.equal(s.selectedRoomId, 'masterBed');
  assert.equal(s.visibility.roof, false);
  assert.equal(s.visibility.secondFloor, true);
});

