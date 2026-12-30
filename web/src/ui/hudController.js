import { BOOKMARKS, CUTAWAY_STAGES, DEFAULT_BOOKMARK } from '../config/presets.js';
import { SEASONS, TIMES_OF_DAY, WEATHERS } from '../config/atmosphereConfig.js';
import { ESTATE_STYLES } from '../config/colorPalettes.js';
import { createWalkInput } from './walkInput.js';
import { buildLoadingPlanSvgMarkup, createPlanView } from './planView.js';
import { createGestureHint } from './gestureHint.js';

const KEY_FLAGS = {
  w: 'w', arrowup: 'w', s: 's', arrowdown: 's', a: 'a', arrowleft: 'a', d: 'd', arrowright: 'd', q: 'q', e: 'e', shift: 'shift',
};

const syncToggle = (btn, active) => {
  if (!btn) return;
  btn.classList.toggle('is-active', active);
  btn.setAttribute('aria-pressed', String(active));
};

/**
 * Unified Bottom Dock + Tethered Popover HUD Controller.
 * Strictly isolated from Three.js: communicates with the 3D engine solely
 * through `viewerStore` state subscriptions and injected action callbacks.
 */
export function createHudController({
  store, canvas, isPromoMode = false, isPointerLocked, unlockPointer, requestPointerLock,
  onWalkLookDelta, onWalkPrimaryClick, onInteractKey,
  onSeasonChange, onWeatherChange, onTimeOfDayChange,
  onBookmarkSelect, onPlanLevelChange, onRoomSelect,
  onNavModeChange, onOrbitToolChange, onCutawayCycle,
  onEstateStyleChange, onLayerToggle, onClayToggle,
  onAudioToggle, onAutoOrbitToggle, onResetView, onCanvasDoubleClick,
}) {
  const byId = (id) => document.getElementById(id);
  const qsa = (sel) => Array.from(document.querySelectorAll(sel));

  const loadingOverlay = byId('loading-overlay'), loadProgress = byId('load-progress'), loadPercent = byId('load-percent');
  const loadingPlanMount = byId('loading-plan-mount');
  if (loadingPlanMount) loadingPlanMount.innerHTML = buildLoadingPlanSvgMarkup('1F');

  const hudDock = byId('hud-dock'), walkHint = byId('walk-hint'), fpsCrosshair = byId('fps-crosshair');
  const statusAnnounce = byId('status-announce'), doorPrompt = byId('door-prompt'), doorPromptText = byId('door-prompt-text');
  const btnCutawayCycle = byId('btn-cutaway-cycle'), btnAutoOrbit = byId('btn-auto-orbit');
  const lblCutaway = byId('lbl-cutaway'), lblBookmark = byId('lbl-bookmark'), lblMood = byId('lbl-mood'), lblStyle = byId('lbl-style');
  const swRoof = byId('sw-roof'), swSecond = byId('sw-second'), swForest = byId('sw-forest'), swClay = byId('sw-clay');
  const blueprintDialog = byId('blueprint-dialog'), popViews = byId('pop-views'), walkJoystick = byId('walk-joystick');
  const audioBtns = qsa('.js-toggle-audio');
  const fullscreenBtns = qsa('.js-toggle-fullscreen');
  const popovers = qsa('.dock-popover');

  const dataGroups = [
    ['nav-mode', 'navMode', (s) => s.navMode, onNavModeChange],
    ['orbit-tool', 'orbitTool', (s) => s.orbitTool, onOrbitToolChange],
    ['season', 'season', (s) => s.season, onSeasonChange],
    ['weather', 'weather', (s) => s.weather, onWeatherChange],
    ['time-of-day', 'timeOfDay', (s) => s.timeOfDay, onTimeOfDayChange],
    ['estate-style', 'estateStyle', (s) => s.estateStyle, onEstateStyleChange],
    ['plan-level', 'planLevel', (s) => s.planLevel, (v) => onPlanLevelChange?.(v)],
    ['cam', 'cam', (s) => s.bookmark, (v) => { onBookmarkSelect(v); popViews?.hidePopover?.(); }],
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

  const planView = createPlanView({
    store,
    mount: byId('plan-view'),
    statusEl: byId('plan-location-badge'),
    onSelectRoom: (roomId) => { onRoomSelect?.(roomId); popViews?.hidePopover?.(); },
  });

  const gestureHint = createGestureHint({
    el: byId('gesture-hint'),
    dismissBtn: byId('btn-dismiss-hint'),
    suppressed: isPromoMode,
  });

  let toastTimer = null;
  let lastToastMsg = store.getState().statusMessage;

  function showToast(msg) {
    if (!statusAnnounce || !msg) return;
    statusAnnounce.textContent = msg;
    statusAnnounce.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { statusAnnounce.hidden = true; }, 2800);
  }

  function hideAllPopovers() {
    popovers.forEach((pop) => { try { pop.hidePopover?.(); } catch {} });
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
      rootEl.requestFullscreen().catch(() => store.setStatus('当前浏览器不允许全屏'));
    } else {
      store.setStatus('当前浏览器不支持全屏模式');
    }
  }

  const unsubscribe = store.subscribe((state) => {
    const isWalk = state.navMode === 'walk';
    for (const { btns, dataKey, readState } of dataGroups) {
      const activeVal = readState(state);
      btns.forEach((btn) => syncToggle(btn, btn.dataset[dataKey] === activeVal));
    }

    syncToggle(btnCutawayCycle, state.cutawayStage !== 'full');
    syncToggle(btnAutoOrbit, state.autoOrbit);
    if (lblCutaway) lblCutaway.textContent = CUTAWAY_STAGES[state.cutawayStage]?.label || '完整';
    if (lblBookmark) lblBookmark.textContent = BOOKMARKS[state.bookmark]?.label || BOOKMARKS[DEFAULT_BOOKMARK].label;
    if (lblMood) {
      lblMood.textContent = `${SEASONS[state.season]?.label || '春'}·${TIMES_OF_DAY[state.timeOfDay]?.label || '午后'}·${WEATHERS[state.weather]?.shortLabel || '晴'}`;
    }
    if (lblStyle) lblStyle.textContent = ESTATE_STYLES[state.estateStyle]?.shortLabel || '江南苏韵';

    audioBtns.forEach((btn) => {
      btn.textContent = state.audioEnabled ? '🔊' : '🔇';
      syncToggle(btn, state.audioEnabled);
    });

    canvas.classList.toggle('is-pan-tool', !isWalk && state.orbitTool === 'pan');
    if (hudDock) hudDock.hidden = isWalk;
    if (walkHint) walkHint.hidden = !isWalk;
    if (fpsCrosshair) fpsCrosshair.hidden = !isWalk;
    if (!isWalk && doorPrompt) doorPrompt.hidden = true;
    walkInput.setActive(isWalk);
    if (isWalk) hideAllPopovers();

    if (swRoof) swRoof.checked = state.visibility.roof;
    if (swSecond) swSecond.checked = state.visibility.secondFloor;
    if (swForest) swForest.checked = state.visibility.forest;
    if (swClay) swClay.checked = state.clayMode;

    if (loadingOverlay) loadingOverlay.hidden = !state.loading.visible;
    if (loadProgress) loadProgress.value = state.loading.progress;
    if (loadPercent) loadPercent.textContent = state.loading.label;
    gestureHint.setReady(!state.loading.visible);

    if (!state.loading.visible && state.statusMessage !== lastToastMsg) showToast(state.statusMessage);
    lastToastMsg = state.statusMessage;
  });

  function setWalkPrompt(promptText) {
    if (!doorPrompt || !doorPromptText) return;
    doorPrompt.hidden = !promptText;
    if (promptText) doorPromptText.textContent = promptText;
  }

  const isDialogOpen = () => Boolean(blueprintDialog?.open);
  const handleKeyDown = (e) => {
    setMoveKey(e, true);
    const { navMode } = store.getState();
    const key = e.key.toLowerCase();
    if (e.code === 'Space' && navMode === 'walk') e.preventDefault();
    if (key === 'e' && navMode === 'walk') onInteractKey();
    if (key === 'r' && !e.repeat && navMode === 'orbit' && !isDialogOpen()) onResetView();
  };
  const handleKeyUp = (e) => setMoveKey(e, false);
  const handleCanvasDblClick = (e) => {
    if (store.getState().navMode === 'orbit' && !isDialogOpen()) onCanvasDoubleClick(e.clientX, e.clientY);
  };

  popovers.forEach((pop) => {
    const trigger = document.querySelector(`[popovertarget="${pop.id}"]`);
    if (trigger) {
      pop.addEventListener('toggle', (e) => {
        const open = e.newState === 'open';
        trigger.classList.toggle('is-popover-open', open);
        if (open && pop === popViews) planView.refreshPose();
      });
    }
  });

  canvas.addEventListener('dblclick', handleCanvasDblClick);
  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('keyup', handleKeyUp);
  window.addEventListener('blur', resetMoveKeys);
  document.addEventListener('fullscreenchange', syncFullscreenButtons);

  byId('brand-reset-btn')?.addEventListener('click', () => onBookmarkSelect('aerial'));
  btnCutawayCycle?.addEventListener('click', () => onCutawayCycle());
  byId('btn-exit-walk')?.addEventListener('click', () => onNavModeChange('orbit'));
  btnAutoOrbit?.addEventListener('click', () => onAutoOrbitToggle());
  audioBtns.forEach((btn) => btn.addEventListener('click', () => onAudioToggle(!store.getState().audioEnabled)));
  fullscreenBtns.forEach((btn) => btn.addEventListener('click', toggleFullscreen));

  [
    [swRoof, () => onLayerToggle('roof', swRoof.checked)],
    [swSecond, () => onLayerToggle('secondFloor', swSecond.checked)],
    [swForest, () => onLayerToggle('forest', swForest.checked)],
    [swClay, () => onClayToggle(swClay.checked)],
  ].forEach(([el, fn]) => el?.addEventListener('change', fn));

  if (blueprintDialog) {
    qsa('.js-open-blueprint').forEach((btn) =>
      btn.addEventListener('click', () => {
        hideAllPopovers();
        if (isPointerLocked()) unlockPointer();
        blueprintDialog.showModal();
      })
    );
    byId('close-blueprint-btn')?.addEventListener('click', () => blueprintDialog.close());
    blueprintDialog.addEventListener('click', (e) => { if (e.target === blueprintDialog) blueprintDialog.close(); });
  }

  function dispose() {
    unsubscribe();
    walkInput.dispose();
    planView.dispose();
    gestureHint.dispose();
    if (toastTimer) clearTimeout(toastTimer);
    canvas.removeEventListener('dblclick', handleCanvasDblClick);
    window.removeEventListener('keydown', handleKeyDown);
    window.removeEventListener('keyup', handleKeyUp);
    window.removeEventListener('blur', resetMoveKeys);
    document.removeEventListener('fullscreenchange', syncFullscreenButtons);
  }

  return {
    getMoveKeys: () => moveKeys,
    setWalkPrompt,
    updatePlanCameraPose: planView.updateCameraPose,
    notifyUserMoved: gestureHint.notifyMoved,
    dispose,
  };
}
