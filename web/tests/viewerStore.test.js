import test from 'node:test';
import assert from 'node:assert/strict';
import { createViewerStore } from '../src/state/viewerStore.js';

test('viewerStore enforces invariants across bookmarks, cutaway cards, walk mode, and 3 time-of-day presets', () => {
  const store = createViewerStore();
  let notifications = 0;
  const unsub = store.subscribe(() => { notifications += 1; });
  assert.equal(notifications, 1);
  assert.equal(store.getState().navMode, 'orbit');
  assert.equal(store.getState().bookmark, 'hearth');
  assert.equal(store.getState().timeOfDay, 'afternoon');
  assert.equal(store.getState().cutawayStage, 'full');

  // Selecting cutaway bookmark automatically switches floor visibility
  store.selectBookmark('cutaway2f');
  let s = store.getState();
  assert.equal(s.bookmark, 'cutaway2f');
  assert.equal(s.cutawayStage, '2f');
  assert.equal(s.visibility.roof, false);
  assert.equal(s.visibility.secondFloor, true);

  store.selectBookmark('cutaway1f');
  s = store.getState();
  assert.equal(s.bookmark, 'cutaway1f');
  assert.equal(s.cutawayStage, '1f');
  assert.equal(s.visibility.roof, false);
  assert.equal(s.visibility.secondFloor, false);

  // Selecting any standard room/exterior bookmark restores full building
  store.selectBookmark('dining');
  s = store.getState();
  assert.equal(s.bookmark, 'dining');
  assert.equal(s.cutawayStage, 'full');
  assert.equal(s.visibility.roof, true);
  assert.equal(s.visibility.secondFloor, true);

  // Entering walk mode from cutaway restores full building
  store.selectBookmark('cutaway1f');
  store.setNavMode('walk');
  s = store.getState();
  assert.equal(s.navMode, 'walk');
  assert.equal(s.visibility.roof, true);
  assert.equal(s.visibility.secondFloor, true);

  // Selecting bookmark from walk mode exits walk to orbit
  store.selectBookmark('onsen');
  s = store.getState();
  assert.equal(s.navMode, 'orbit');
  assert.equal(s.bookmark, 'onsen');

  // 3-preset time-of-day switching rejects unknown keys
  store.setTimeOfDay('sunset');
  assert.equal(store.getState().timeOfDay, 'sunset');
  store.setTimeOfDay('night');
  assert.equal(store.getState().timeOfDay, 'night');
  store.setTimeOfDay('morning');
  assert.equal(store.getState().timeOfDay, 'night');

  // Cutaway helper for promo bridge
  store.setCutawayStage('1f');
  assert.equal(store.getState().cutawayStage, '1f');
  store.setCutawayStage('full');
  assert.equal(store.getState().cutawayStage, 'full');

  unsub();
});
