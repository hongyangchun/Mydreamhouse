export const GESTURE_HINT_STORAGE_KEY = 'mydreamhouse:gestureHintDismissed:v1';

function readDismissed(storage) {
  try {
    return storage?.getItem?.(GESTURE_HINT_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeDismissed(storage) {
  try {
    storage?.setItem?.(GESTURE_HINT_STORAGE_KEY, '1');
  } catch {
    // Ignore private-mode / sandboxed storage errors.
  }
}

/**
 * One-time gesture onboarding pill (drag / WASD / click-to-walk).
 * Auto-dismisses and persists to localStorage upon the first real camera or player move.
 */
export function createGestureHint({ el, dismissBtn, storage = globalThis.localStorage, suppressed = false }) {
  let dismissed = suppressed || readDismissed(storage);
  let ready = false;

  function sync() {
    if (!el) return;
    el.hidden = dismissed || !ready;
  }

  function dismiss() {
    if (dismissed) return false;
    dismissed = true;
    writeDismissed(storage);
    sync();
    return true;
  }

  function setReady(isReady) {
    ready = Boolean(isReady);
    sync();
  }

  function notifyMoved() {
    if (!ready || dismissed) return false;
    return dismiss();
  }

  const onDismissClick = () => dismiss();
  dismissBtn?.addEventListener('click', onDismissClick);
  sync();

  return {
    isDismissed: () => dismissed,
    setReady,
    notifyMoved,
    dismiss,
    dispose() {
      dismissBtn?.removeEventListener('click', onDismissClick);
    },
  };
}
