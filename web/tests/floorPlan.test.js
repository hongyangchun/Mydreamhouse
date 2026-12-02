import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PLAN_LEVELS,
  doorsForLevel,
  planBounds,
  planToSvg,
  polygonArea,
  roomBBox,
  roomById,
  roomCameraPose,
  roomsForLevel,
  wallsForLevel,
} from '../src/config/floorPlan.js';
import { buildPlanSvgMarkup } from '../src/ui/planView.js';

test('floorPlan pure config exposes 1F/2F levels, rooms, walls, doors, bounds, and areas', () => {
  assert.deepEqual(Object.keys(PLAN_LEVELS), ['1F', '2F']);
  assert.equal(roomsForLevel('1F').length, 16);
  assert.equal(roomsForLevel('2F').length, 11);
  assert.equal(wallsForLevel('1F').length, 20);
  assert.equal(wallsForLevel('2F').length, 12);
  assert.equal(doorsForLevel('1F').length, 11);
  assert.equal(doorsForLevel('2F').length, 8);

  const living = roomById('living');
  assert.ok(living);
  assert.equal(living.level, '1F');
  assert.equal(roomById('nonexistent'), null);

  assert.ok(Math.abs(polygonArea([[0, 0], [4, 0], [4, 3], [0, 3]]) - 12) < 1e-6);
  assert.ok(Math.abs(polygonArea(living.poly) - 50.32) < 1e-6);

  const bbox = roomBBox(living);
  assert.ok(Math.abs(bbox.width - 9.2) < 1e-6);
  assert.ok(Math.abs(bbox.height - 5.9) < 1e-6);

  const b1 = planBounds('1F');
  assert.ok(b1.width > 26 && b1.height > 19);

  const svg1 = planToSvg('1F');
  assert.equal(svg1.rooms.length, 16);
  assert.ok(svg1.walls.length >= 20);
  assert.ok(svg1.openings.length > 0);
  assert.equal(svg1.doors.length, 11);
  assert.match(svg1.viewBox, /^0 0 \d+\.\d+ \d+\.\d+$/);

  const pose = roomCameraPose(roomById('masterBed'));
  assert.equal(pose.pos.length, 3);
  assert.equal(pose.target.length, 3);
  assert.ok(pose.pos[1] > pose.target[1] + 6, 'camera should be above 2F floor target');
});

test('buildPlanSvgMarkup outputs valid interactive SVG with data-room buttons and active highlighting', () => {
  const markup1f = buildPlanSvgMarkup('1F', 'living');
  assert.match(markup1f, /^<svg class="plan-svg"/);
  assert.match(markup1f, /data-room="living"/);
  assert.match(markup1f, /class="plan-room plan-room--interior is-active" data-room="living"/);
  assert.match(markup1f, /无柱大客厅/);
  assert.match(markup1f, /<\/svg>$/);

  const markup2f = buildPlanSvgMarkup('2F', 'masterBed');
  assert.match(markup2f, /data-room="masterBed"/);
  assert.match(markup2f, /data-room="westTerrace"/);
  assert.match(markup2f, /is-active" data-room="masterBed"/);
});
