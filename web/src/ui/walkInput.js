const JOYSTICK_DEADZONE = 0.12;

function bindEvents(target, handlers) {
  const entries = Object.entries(handlers);
  entries.forEach(([type, fn]) => target.addEventListener(type, fn));
  return () => entries.forEach(([type, fn]) => target.removeEventListener(type, fn));
}

/**
 * Normalize a joystick pointer delta into a unit-circle deflection vector with deadzone.
 * Y is negated so dragging up on screen (`dy < 0`) yields forward movement (`y > 0`).
 */
export function computeDeflection(dx, dy, radius) {
  if (!(radius > 0) || !Number.isFinite(dx) || !Number.isFinite(dy)) return { x: 0, y: 0 };
  let nx = dx / radius, ny = dy / radius;
  const len = Math.hypot(nx, ny);
  if (len < JOYSTICK_DEADZONE) return { x: 0, y: 0 };
  if (len > 1) { nx /= len; ny /= len; }
  return { x: nx === 0 ? 0 : nx, y: ny === 0 ? 0 : -ny };
}

/**
 * Manage first-person walk pointer inputs: look dragging, primary-click door/pointer-lock,
 * and a multi-touch-isolated virtual joystick for coarse-pointer devices.
 */
export function createWalkInput({
  canvas, store, moveKeys, joystickEl, knobEl,
  isPointerLocked, requestPointerLock, onWalkLookDelta, onWalkPrimaryClick,
}) {
  const isCoarse = Boolean(globalThis.matchMedia?.('(pointer: coarse)').matches);
  document.documentElement.classList.toggle('is-touch', isCoarse);
  const dragThreshold = isCoarse ? 6 : 2;

  let lookPointerId = null, lookStartX = 0, lookStartY = 0, lookLastX = 0, lookLastY = 0, walkDragMoved = false;
  let lastPointerType = isCoarse ? 'touch' : 'mouse';
  let joyPointerId = null, joyOriginX = 0, joyOriginY = 0, joyRadius = 44;

  function resetJoystick() {
    joyPointerId = null;
    moveKeys.analog = null;
    if (knobEl) knobEl.style.transform = '';
    joystickEl?.classList.remove('is-dragging');
  }

  function applyJoystickOffset(dx, dy) {
    const dist = Math.hypot(dx, dy);
    const scale = dist > joyRadius && dist > 0 ? joyRadius / dist : 1;
    if (knobEl) knobEl.style.transform = `translate(${(dx * scale).toFixed(1)}px, ${(dy * scale).toFixed(1)}px)`;
    const vec = computeDeflection(dx, dy, joyRadius);
    moveKeys.analog = vec.x === 0 && vec.y === 0 ? null : vec;
  }

  const handleWindowPointerEnd = (e) => { if (e.pointerId === lookPointerId) lookPointerId = null; };
  const handleJoyEnd = (e) => {
    if (joyPointerId !== null && (e.type === 'lostpointercapture' || e.pointerId === joyPointerId)) resetJoystick();
  };

  const cleanups = [
    bindEvents(canvas, {
      pointerdown(e) {
        if (e?.pointerType) lastPointerType = e.pointerType;
        if (store.getState().navMode !== 'walk' || isPointerLocked() || e.button !== 0) return;
        if (lookPointerId !== null || e.pointerId === joyPointerId) return;
        lookPointerId = e.pointerId;
        lookStartX = lookLastX = e.clientX;
        lookStartY = lookLastY = e.clientY;
        walkDragMoved = false;
      },
      click(e) {
        if (store.getState().navMode !== 'walk') return;
        if (walkDragMoved) { walkDragMoved = false; return; }
        const handled = onWalkPrimaryClick(e?.clientX, e?.clientY);
        const isTouchLike = isCoarse || lastPointerType === 'touch' || lastPointerType === 'pen' || e?.pointerType === 'touch' || e?.pointerType === 'pen';
        if (!handled && !isTouchLike && !isPointerLocked()) {
          requestPointerLock(() => store.setStatus('可按住鼠标左键拖拽环顾四周 · WASD 移动 · 点击地面前往 · E 开关门'));
        }
      },
    }),
    bindEvents(window, {
      pointermove(e) {
        if (e.pointerId !== lookPointerId || store.getState().navMode !== 'walk' || isPointerLocked()) return;
        const dx = e.clientX - lookLastX, dy = e.clientY - lookLastY;
        lookLastX = e.clientX;
        lookLastY = e.clientY;
        if (Math.hypot(e.clientX - lookStartX, e.clientY - lookStartY) > dragThreshold) walkDragMoved = true;
        onWalkLookDelta(dx, dy);
      },
      pointerup: handleWindowPointerEnd,
      pointercancel: handleWindowPointerEnd,
    }),
  ];

  if (isCoarse && joystickEl) {
    cleanups.push(
      bindEvents(joystickEl, {
        pointerdown(e) {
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
        },
        pointermove(e) {
          if (e.pointerId === joyPointerId) applyJoystickOffset(e.clientX - joyOriginX, e.clientY - joyOriginY);
        },
        pointerup: handleJoyEnd,
        pointercancel: handleJoyEnd,
        lostpointercapture: handleJoyEnd,
      })
    );
  }

  return {
    setActive(isWalk) {
      if (joystickEl) joystickEl.hidden = !(isWalk && isCoarse);
      if (!isWalk) { lookPointerId = null; walkDragMoved = false; resetJoystick(); }
    },
    dispose() {
      resetJoystick();
      lookPointerId = null;
      cleanups.forEach((fn) => fn());
    },
  };
}
