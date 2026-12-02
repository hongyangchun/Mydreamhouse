import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COLLECTIONS,
  COLLECTION_ORDER,
  FLOOR_PLAN,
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
  assert.equal(COLLECTION_ORDER.length, 21);
  assert.equal(COLLECTIONS.roofAman, 'Roof_Aman');
  assert.equal(COLLECTIONS.roofModern, 'Roof_Modern');
  assert.equal(COLLECTIONS.roofHybrid, 'Roof_Hybrid');
  assert.equal(COLLECTIONS.roofJiangnan, 'Roof_Jiangnan');
  assert.equal(COLLECTIONS.styleJiangnan, 'Style_Jiangnan');
  assert.equal(COLLECTIONS.styleNordic, 'Style_Nordic');
  assert.equal(COLLECTIONS.styleTuscan, 'Style_Tuscan');
  assert.equal(COLLECTIONS.styleConcrete, 'Style_Concrete');
  assert.equal(NODE_NAMES.courtyardCherry, 'Courtyard_CherryTree');
  assert.equal(NODE_NAMES.waterfowlPrefix, 'Waterfowl_');
  assert.ok(INITIAL_OPEN_DOORS.has('Door_Living_Slider'));
  assert.deepEqual(LANDMARKS.pavilion, [-22.0, 0.05, 6.8]);
  assert.deepEqual(LANDMARKS.courtyardCherry, [4.35, 0.0, -1.15]);
  assert.equal(FLOOR_PLAN.walls.length, 32);
  assert.equal(FLOOR_PLAN.doors.length, 19);
  assert.equal(FLOOR_PLAN.rooms.length, 27);
});

test('shouldSkipCollider excludes legacy-free structural non-colliders and doors', () => {
  assert.equal(shouldSkipCollider('RoofAman_Center_Slope', 'Roof_Aman', false), true);
  assert.equal(shouldSkipCollider('RoofMod_Center_Deck', 'Roof_Modern', false), true);
  assert.equal(shouldSkipCollider('RoofHyb_Center_Slope', 'Roof_Hybrid', false), true);
  assert.equal(shouldSkipCollider('RoofJN_Center_Slope', 'Roof_Jiangnan', false), true);
  assert.equal(shouldSkipCollider('StyleJN_Lattice_1F', 'Style_Jiangnan', false), true);
  assert.equal(shouldSkipCollider('StyleND_OakFrames_1F', 'Style_Nordic', false), true);
  assert.equal(shouldSkipCollider('StyleTS_Shutters_1F', 'Style_Tuscan', false), true);
  assert.equal(shouldSkipCollider('StyleCC_MetalFins_1F', 'Style_Concrete', false), true);
  assert.equal(shouldSkipCollider('Tree_Oak', 'Forest', false), true);
  assert.equal(shouldSkipCollider('Door_Panel', 'Doors_Interactive', true), true);
  assert.equal(shouldSkipCollider('Stair_Tread_1', 'Ground_Floor', false), true);
  assert.equal(shouldSkipCollider('Wall_NorthExt_Wall', 'Ground_Floor', false), false);
});
