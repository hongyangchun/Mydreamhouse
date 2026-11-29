import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COLLECTIONS,
  COLLECTION_ORDER,
  INITIAL_OPEN_DOORS,
  LANDMARKS,
  NODE_NAMES,
  blenderToThree,
  shouldSkipCollider,
} from '../src/config/sceneContract.js';

test('blenderToThree maps Z-up to Three.js Y-up', () => {
  assert.deepEqual(blenderToThree([10, 20, 30]), [10, 30, -20]);
});

test('landmarks and collections match shared scene_spec contract', () => {
  assert.equal(COLLECTION_ORDER.length, 14);
  assert.equal(COLLECTIONS.roofMain, 'Roof_Main');
  assert.equal(NODE_NAMES.swingPivot, 'Swing_Pivot');
  assert.ok(INITIAL_OPEN_DOORS.has('Door_Living_Slider'));
  assert.deepEqual(LANDMARKS.pavilion, [-22.0, 0.05, 6.8]);
});

test('shouldSkipCollider excludes legacy-free structural non-colliders and doors', () => {
  assert.equal(shouldSkipCollider('Roof_Slope', 'Roof_Main', false), true);
  assert.equal(shouldSkipCollider('Tree_Oak', 'Forest', false), true);
  assert.equal(shouldSkipCollider('Door_Panel', 'Doors_Interactive', true), true);
  assert.equal(shouldSkipCollider('Stair_Tread_1', 'Ground_Floor', false), true);
  assert.equal(shouldSkipCollider('Wall_NorthExt_Wall', 'Ground_Floor', false), false);
});
