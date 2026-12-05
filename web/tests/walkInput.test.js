import test from 'node:test';
import assert from 'node:assert/strict';
import { computeDeflection, createWalkInput } from '../src/ui/walkInput.js';

function createEventTargetStub() {
  const listeners = new Map();
  return {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    emit(type, evt = {}) {
      for (const fn of listeners.get(type) || []) fn({ type, ...evt });
    },
  };
}

function createDomEnv(isCoarse) {
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  const prevMatchMedia = globalThis.matchMedia;

  const classes = new Set();
  const win = createEventTargetStub();
  globalThis.window = win;
  globalThis.document = {
    documentElement: {
      classList: {
        toggle(name, force) {
          if (force) classes.add(name);
          else classes.delete(name);
        },
        has: (name) => classes.has(name),
      },
    },
  };
  globalThis.matchMedia = () => ({ matches: isCoarse });

  const canvas = createEventTargetStub();
  const joyClasses = new Set();
  const joystickEl = {
    ...createEventTargetStub(),
    hidden: true,
    classList: {
      add: (c) => joyClasses.add(c),
      remove: (c) => joyClasses.delete(c),
      has: (c) => joyClasses.has(c),
    },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
    setPointerCapture() {},
  };
  const knobEl = { style: { transform: '' } };

  return {
    win,
    canvas,
    joystickEl,
    knobEl,
    hasTouchClass: () => classes.has('is-touch'),
    restore() {
      globalThis.window = prevWindow;
      globalThis.document = prevDocument;
      globalThis.matchMedia = prevMatchMedia;
    },
  };
}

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

test('createWalkInput isolates joystick and look pointers on coarse touch devices and skips pointer lock', () => {
  const env = createDomEnv(true);
  try {
    let navMode = 'walk';
    let lockCalls = 0;
    let primaryClicks = 0;
    const lookDeltas = [];
    const moveKeys = { analog: null };

    const walkInput = createWalkInput({
      canvas: env.canvas,
      store: { getState: () => ({ navMode }), setStatus() {} },
      moveKeys,
      joystickEl: env.joystickEl,
      knobEl: env.knobEl,
      isPointerLocked: () => false,
      requestPointerLock: () => {
        lockCalls++;
      },
      onWalkLookDelta: (dx, dy) => lookDeltas.push([dx, dy]),
      onWalkPrimaryClick: () => {
        primaryClicks++;
      },
    });

    assert.equal(env.hasTouchClass(), true);
    walkInput.setActive(true);
    assert.equal(env.joystickEl.hidden, false);

    // Finger 1 holds joystick up while finger 2 drags canvas to look around simultaneously
    env.joystickEl.emit('pointerdown', { pointerId: 1, button: 0, clientX: 50, clientY: 10, stopPropagation() {}, preventDefault() {} });
    assert.ok(moveKeys.analog && moveKeys.analog.y > 0.8);

    env.canvas.emit('pointerdown', { pointerId: 2, button: 0, clientX: 200, clientY: 200 });
    env.win.emit('pointermove', { pointerId: 1, clientX: 50, clientY: 5 }); // joystick finger must not rotate camera
    assert.equal(lookDeltas.length, 0);

    env.win.emit('pointermove', { pointerId: 2, clientX: 220, clientY: 195 });
    assert.deepEqual(lookDeltas, [[20, -5]]);
    assert.ok(moveKeys.analog && moveKeys.analog.y > 0.8);

    // Releasing look finger leaves joystick active; tapping canvas clicks door without requesting pointer lock
    env.win.emit('pointerup', { pointerId: 2 });
    env.canvas.emit('click'); // suppressed because look drag moved > 6px
    assert.equal(primaryClicks, 0);
    env.canvas.emit('click'); // clean tap
    assert.equal(primaryClicks, 1);
    assert.equal(lockCalls, 0);

    // Exiting walk mode hides joystick and clears analog vector
    walkInput.setActive(false);
    assert.equal(env.joystickEl.hidden, true);
    assert.equal(moveKeys.analog, null);
    walkInput.dispose();
  } finally {
    env.restore();
  }
});

test('createWalkInput keeps joystick hidden and preserves pointer lock on fine desktop pointers', () => {
  const env = createDomEnv(false);
  try {
    let lockCalls = 0;
    let primaryClicks = 0;
    const moveKeys = { analog: null };

    const walkInput = createWalkInput({
      canvas: env.canvas,
      store: { getState: () => ({ navMode: 'walk' }), setStatus() {} },
      moveKeys,
      joystickEl: env.joystickEl,
      knobEl: env.knobEl,
      isPointerLocked: () => false,
      requestPointerLock: () => {
        lockCalls++;
      },
      onWalkLookDelta() {},
      onWalkPrimaryClick: () => {
        primaryClicks++;
      },
    });

    assert.equal(env.hasTouchClass(), false);
    walkInput.setActive(true);
    assert.equal(env.joystickEl.hidden, true);

    env.canvas.emit('click');
    assert.equal(primaryClicks, 1);
    assert.equal(lockCalls, 1);
    walkInput.dispose();
  } finally {
    env.restore();
  }
});
