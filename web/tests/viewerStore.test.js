import test from 'node:test';
import assert from 'node:assert/strict';
import { createViewerStore } from '../src/state/viewerStore.js';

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

  store.setMood('rain');
  assert.equal(store.getState().mood, 'rain');

  store.selectBookmark('cutaway1f');
  assert.equal(store.getState().visibility.roof, false);
  store.setRoofStyle('modern');
  assert.equal(store.getState().roofStyle, 'modern');
  assert.equal(store.getState().visibility.roof, true);
  assert.equal(store.getState().visibility.secondFloor, true);
  store.setRoofStyle('hybrid');
  assert.equal(store.getState().roofStyle, 'hybrid');

  store.setClayMode(true);
  assert.equal(store.getState().clayMode, true);
  store.setAudioEnabled(true);
  assert.equal(store.getState().audioEnabled, true);

  unsub();
});

