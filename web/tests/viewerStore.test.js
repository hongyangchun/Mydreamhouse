import test from 'node:test';
import assert from 'node:assert/strict';
import { createViewerStore } from '../src/state/viewerStore.js';

test('viewerStore enforces invariants when switching to walk mode and bookmarks', () => {
  const store = createViewerStore();
  let notifications = 0;
  const unsub = store.subscribe(() => {
    notifications += 1;
  });
  assert.equal(notifications, 1);

  store.selectBookmark('cutaway1f');
  let s = store.getState();
  assert.equal(s.bookmark, 'cutaway1f');
  assert.equal(s.visibility.roof, false);
  assert.equal(s.visibility.secondFloor, false);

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

  store.setActiveTab('moods');
  assert.equal(store.getState().activeTab, 'moods');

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

  store.toggleDrawer();
  assert.equal(store.getState().drawerOpen, true);
  store.setClayMode(true);
  assert.equal(store.getState().clayMode, true);
  store.setAudioEnabled(true);
  assert.equal(store.getState().audioEnabled, true);

  unsub();
});
