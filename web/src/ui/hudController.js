import { createWalkInput } from './walkInput.js';

const KEY_FLAGS = {
  w: 'w', arrowup: 'w', s: 's', arrowdown: 's', a: 'a', arrowleft: 'a', d: 'd', arrowright: 'd', q: 'q', e: 'e', shift: 'shift',
};

const syncToggle = (btn, active) => {
  if (!btn) return;
  btn.classList.toggle('is-active', active);
  btn.setAttribute('aria-pressed', String(active));
};

/**
 * Simple Viewer HUD Controller (zero Three.js imports, zero polyfills).
 * Drives the 4-entry bottom dock (Views, Orbit/Walk, 3 Time-of-Day presets, Fullscreen),
 * the single-layer views card grid, and the compact Walk mode bar.
 */
export function createHudController({
  store, canvas, isPointerLocked, requestPointerLock,
  onWalkLookDelta, onWalkPrimaryClick, onTimeOfDayChange,
  onBookmarkSelect, onNavModeChange, onResetView, onCanvasDoubleClick,
}) {
  const byId = (id) => document.getElementById(id);
  const qsa = (sel) => Array.from(document.querySelectorAll(sel));

  const loadingOverlay = byId('loading-overlay');
  const loadProgress = byId('load-progress');
  const loadPercent = byId('load-percent');
  const hudDock = byId('hud-dock');
  const walkBar = byId('walk-bar');
  const statusAnnounce = byId('status-announce');
  const viewsPanel = byId('views-panel');
  const btnViews = byId('btn-views');
  const walkJoystick = byId('walk-joystick');
  const fullscreenBtns = qsa('.js-toggle-fullscreen');

  let viewsOpen = false;
  function setViewsOpen(open) {
    viewsOpen = Boolean(open);
    if (viewsPanel) viewsPanel.hidden = !viewsOpen;
    if (btnViews) {
      btnViews.classList.toggle('is-open', viewsOpen);
      btnViews.setAttribute('aria-expanded', String(viewsOpen));
    }
  }

  const dataGroups = [
    ['nav-mode', 'navMode', (s) => s.navMode, onNavModeChange],
    ['time-of-day', 'timeOfDay', (s) => s.timeOfDay, onTimeOfDayChange],
    ['cam', 'cam', (s) => s.bookmark, (v) => { onBookmarkSelect(v); setViewsOpen(false); }],
  ].map(([attr, dataKey, readState, onPick]) => {
    const btns = qsa(`[data-${attr}]`);
    btns.forEach((btn) => btn.addEventListener('click', () => onPick(btn.dataset[dataKey])));
    return { btns, dataKey, readState };
  });

  const moveKeys = { w: false, a: false, s: false, d: false, q: false, e: false, shift: false, space: false, analog: null };
  const setMoveKey = (e, pressed) => {
    const flag = e.code === 'Space' ? 'space' : KEY_FLAGS[(e.key || '').toLowerCase()];
    if (flag) moveKeys[flag] = pressed;
  };
  const resetMoveKeys = () => {
    for (const k in moveKeys) moveKeys[k] = k === 'analog' ? null : false;
  };

  const walkInput = createWalkInput({
    canvas, store, moveKeys, joystickEl: walkJoystick, knobEl: walkJoystick?.querySelector('.joystick-knob'),
    isPointerLocked, requestPointerLock, onWalkLookDelta, onWalkPrimaryClick,
  });

  let toastTimer = null;
  let lastToastMsg = '';
  function showToast(msg) {
    if (!statusAnnounce) return;
    if (!msg) {
      statusAnnounce.hidden = true;
      return;
    }
    statusAnnounce.textContent = msg;
    statusAnnounce.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { statusAnnounce.hidden = true; }, 2400);
  }

  function syncFullscreenButtons() {
    const active = Boolean(document.fullscreenElement);
    fullscreenBtns.forEach((btn) => {
      btn.textContent = active ? '⤡' : '⛶';
      btn.title = active ? '退出全屏' : '全屏浏览';
      syncToggle(btn, active);
    });
  }

  function toggleFullscreen() {
    const rootEl = document.documentElement;
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch?.(() => {});
    } else if (rootEl.requestFullscreen) {
      rootEl.requestFullscreen().catch(() => {});
    }
  }

  const unsubscribe = store.subscribe((state) => {
    const isWalk = state.navMode === 'walk';
    for (const { btns, dataKey, readState } of dataGroups) {
      const activeVal = readState(state);
      btns.forEach((btn) => syncToggle(btn, btn.dataset[dataKey] === activeVal));
    }

    if (hudDock) hudDock.hidden = isWalk;
    if (walkBar) walkBar.hidden = !isWalk;
    walkInput.setActive(isWalk);
    if (isWalk && viewsOpen) setViewsOpen(false);

    if (loadingOverlay) loadingOverlay.hidden = !state.loading.visible;
    if (loadProgress) loadProgress.value = state.loading.progress;
    if (loadPercent) loadPercent.textContent = state.loading.label;

    if (!state.loading.visible && state.statusMessage !== lastToastMsg) showToast(state.statusMessage);
    lastToastMsg = state.statusMessage;
  });

  const handleKeyDown = (e) => {
    setMoveKey(e, true);
    const { navMode } = store.getState();
    const key = e.key.toLowerCase();
    if (key === 'escape') {
      if (viewsOpen) setViewsOpen(false);
      else if (navMode === 'walk') onNavModeChange('orbit');
    }
    if (e.code === 'Space' && navMode === 'walk') e.preventDefault();
    if (key === 'r' && !e.repeat && navMode === 'orbit') onResetView();
  };
  const handleKeyUp = (e) => setMoveKey(e, false);
  const handleCanvasDblClick = (e) => {
    if (store.getState().navMode === 'orbit') onCanvasDoubleClick(e.clientX, e.clientY);
  };
  const handleDocPointerDown = (e) => {
    if (!viewsOpen) return;
    if (viewsPanel?.contains(e.target) || btnViews?.contains(e.target)) return;
    setViewsOpen(false);
  };

  btnViews?.addEventListener('click', () => setViewsOpen(!viewsOpen));
  byId('brand-reset-btn')?.addEventListener('click', () => { setViewsOpen(false); onResetView(); });
  byId('btn-exit-walk')?.addEventListener('click', () => onNavModeChange('orbit'));
  fullscreenBtns.forEach((btn) => btn.addEventListener('click', toggleFullscreen));

  canvas.addEventListener('dblclick', handleCanvasDblClick);
  document.addEventListener('pointerdown', handleDocPointerDown);
  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('keyup', handleKeyUp);
  window.addEventListener('blur', resetMoveKeys);
  document.addEventListener('fullscreenchange', syncFullscreenButtons);

  function dispose() {
    unsubscribe();
    walkInput.dispose();
    if (toastTimer) clearTimeout(toastTimer);
    canvas.removeEventListener('dblclick', handleCanvasDblClick);
    document.removeEventListener('pointerdown', handleDocPointerDown);
    window.removeEventListener('keydown', handleKeyDown);
    window.removeEventListener('keyup', handleKeyUp);
    window.removeEventListener('blur', resetMoveKeys);
    document.removeEventListener('fullscreenchange', syncFullscreenButtons);
  }

  return { getMoveKeys: () => moveKeys, dispose };
}
