import test from 'node:test';
import assert from 'node:assert/strict';
import { computeDeflection } from '../src/ui/walkInput.js';

test('computeDeflection enforces deadzone, unit-circle clamping, Y negation, and radius guards', () => {
  // Zero / invalid radius / deadzone
  assert.deepEqual(computeDeflection(0, 0, 50), { x: 0, y: 0 });
  assert.deepEqual(computeDeflection(3, -4, 50), { x: 0, y: 0 }); // norm = 5/50 = 0.1 < 0.12
  assert.deepEqual(computeDeflection(10, 10, 0), { x: 0, y: 0 });
  assert.deepEqual(computeDeflection(10, 10, -5), { x: 0, y: 0 });

  // Pushing up (dy < 0) produces positive forward deflection (y > 0)
  const up = computeDeflection(0, -50, 50);
  assert.equal(up.x, 0);
  assert.equal(up.y, 1);

  const down = computeDeflection(0, 50, 50);
  assert.equal(down.x, 0);
  assert.equal(down.y, -1);

  // Half push scales linearly
  const half = computeDeflection(0, -25, 50);
  assert.equal(half.x, 0);
  assert.ok(Math.abs(half.y - 0.5) < 1e-6);

  // Diagonal beyond radius clamps cleanly to unit circle
  const diag = computeDeflection(200, -200, 50);
  assert.ok(Math.abs(Math.hypot(diag.x, diag.y) - 1) < 1e-6);
  assert.ok(diag.x > 0 && diag.y > 0);
});
