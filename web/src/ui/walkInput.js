const JOYSTICK_DEADZONE = 0.12;

/**
 * Normalize a joystick pointer delta into a unit-circle deflection vector with deadzone.
 * Y is negated so dragging up on screen (`dy < 0`) yields forward movement (`y > 0`).
 */
export function computeDeflection(dx, dy, radius) {
  if (!(radius > 0) || !Number.isFinite(dx) || !Number.isFinite(dy)) {
    return { x: 0, y: 0 };
  }
  let nx = dx / radius;
  let ny = dy / radius;
  const len = Math.hypot(nx, ny);
  if (len < JOYSTICK_DEADZONE) {
    return { x: 0, y: 0 };
  }
  if (len > 1) {
    nx /= len;
    ny /= len;
  }
  return { x: nx === 0 ? 0 : nx, y: ny === 0 ? 0 : -ny };
}

/**
 * Manage first-person walk pointer inputs: look dragging, primary-click door/pointer-lock,
 * and a multi-touch-isolated virtual joystick for coarse-pointer devices.
 */
export function createWalkInput({
  canvas,
  store,
  moveKeys,
  joystickEl,
  knobEl,
  isPointerLocked,
  requestPointerLock,
  onWalkLookDelta,
  onWalkPrimaryClick,
}) {
  const isCoarse = Boolean(globalThis.matchMedia?.('(pointer: coarse)').matches);
  document.documentElement.classList.toggle('is-touch', isCoarse);
  const dragThreshold = isCoarse ? 6 : 2;

  let lookPointerId = null;
  let lookStartX = 0;
  let lookStartY = 0;
  let lookLastX = 0;
  let lookLastY = 0;
  let walkDragMoved = false;

  let joyPointerId = null;
  let joyOriginX = 0;
  let joyOriginY = 0;
  let joyRadius = 44;

  function resetJoystick() {
    joyPointerId = null;
    moveKeys.analog = null;
    if (knobEl) knobEl.style.transform = '';
    joystickEl?.classList.remove('is-dragging');
  }

  function applyJoystickOffset(dx, dy) {
    const dist = Math.hypot(dx, dy);
    const scale = dist > joyRadius && dist > 0 ? joyRadius / dist : 1;
    const kx = dx * scale;
    const ky = dy * scale;
    if (knobEl) {
      knobEl.style.transform = `translate(${kx.toFixed(1)}px, ${ky.toFixed(1)}px)`;
    }
    const vec = computeDeflection(dx, dy, joyRadius);
    moveKeys.analog = vec.x === 0 && vec.y === 0 ? null : vec;
  }

  function handleCanvasPointerDown(e) {
    if (store.getState().navMode !== 'walk' || isPointerLocked() || e.button !== 0) return;
    if (lookPointerId !== null || e.pointerId === joyPointerId) return;
    lookPointerId = e.pointerId;
    lookStartX = e.clientX;
    lookStartY = e.clientY;
    lookLastX = e.clientX;
    lookLastY = e.clientY;
    walkDragMoved = false;
  }

  function handleWindowPointerMove(e) {
    if (e.pointerId !== lookPointerId || store.getState().navMode !== 'walk' || isPointerLocked()) return;
    const dx = e.clientX - lookLastX;
    const dy = e.clientY - lookLastY;
    lookLastX = e.clientX;
    lookLastY = e.clientY;
    if (Math.hypot(e.clientX - lookStartX, e.clientY - lookStartY) > dragThreshold) {
      walkDragMoved = true;
    }
    onWalkLookDelta(dx, dy);
  }

  function handleWindowPointerEnd(e) {
    if (e.pointerId === lookPointerId) {
      lookPointerId = null;
    }
  }

  function handleCanvasClick() {
    if (store.getState().navMode !== 'walk') return;
    if (walkDragMoved) {
      walkDragMoved = false;
      return;
    }
    onWalkPrimaryClick();
    if (!isCoarse && !isPointerLocked()) {
      requestPointerLock(() => {
        store.setStatus('可按住鼠标左键拖拽环顾四周 · WASD 移动 · E 开关门');
      });
    }
  }

  function handleJoyDown(e) {
    if (store.getState().navMode !== 'walk' || joyPointerId !== null || e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const rect = joystickEl.getBoundingClientRect();
    joyOriginX = rect.left + rect.width * 0.5;
    joyOriginY = rect.top + rect.height * 0.5;
    joyRadius = Math.max(16, rect.width * 0.42);
    joyPointerId = e.pointerId;
    joystickEl.setPointerCapture?.(e.pointerId);
    joystickEl.classList.add('is-dragging');
    applyJoystickOffset(e.clientX - joyOriginX, e.clientY - joyOriginY);
  }

  function handleJoyMove(e) {
    if (e.pointerId !== joyPointerId) return;
    applyJoystickOffset(e.clientX - joyOriginX, e.clientY - joyOriginY);
  }

  function handleJoyEnd(e) {
    if (joyPointerId !== null && (e.type === 'lostpointercapture' || e.pointerId === joyPointerId)) {
      resetJoystick();
    }
  }

  canvas.addEventListener('pointerdown', handleCanvasPointerDown);
  window.addEventListener('pointermove', handleWindowPointerMove);
  window.addEventListener('pointerup', handleWindowPointerEnd);
  window.addEventListener('pointercancel', handleWindowPointerEnd);
  canvas.addEventListener('click', handleCanvasClick);

  if (isCoarse && joystickEl) {
    joystickEl.addEventListener('pointerdown', handleJoyDown);
    joystickEl.addEventListener('pointermove', handleJoyMove);
    joystickEl.addEventListener('pointerup', handleJoyEnd);
    joystickEl.addEventListener('pointercancel', handleJoyEnd);
    joystickEl.addEventListener('lostpointercapture', handleJoyEnd);
  }

  function setActive(isWalk) {
    if (joystickEl) {
      joystickEl.hidden = !(isWalk && isCoarse);
    }
    if (!isWalk) {
      lookPointerId = null;
      walkDragMoved = false;
      resetJoystick();
    }
  }

  function dispose() {
    resetJoystick();
    lookPointerId = null;
    canvas.removeEventListener('pointerdown', handleCanvasPointerDown);
    window.removeEventListener('pointermove', handleWindowPointerMove);
    window.removeEventListener('pointerup', handleWindowPointerEnd);
    window.removeEventListener('pointercancel', handleWindowPointerEnd);
    canvas.removeEventListener('click', handleCanvasClick);
    if (isCoarse && joystickEl) {
      joystickEl.removeEventListener('pointerdown', handleJoyDown);
      joystickEl.removeEventListener('pointermove', handleJoyMove);
      joystickEl.removeEventListener('pointerup', handleJoyEnd);
      joystickEl.removeEventListener('pointercancel', handleJoyEnd);
      joystickEl.removeEventListener('lostpointercapture', handleJoyEnd);
    }
  }

  return { setActive, dispose };
}
