import { BOOKMARKS, CUTAWAY_STAGES } from '../config/presets.js';
import { SEASONS, TIMES_OF_DAY, WEATHERS } from '../config/atmosphereConfig.js';
import { ESTATE_STYLES } from '../config/colorPalettes.js';
import { createWalkInput } from './walkInput.js';
import { createPlanView } from './planView.js';

/**
 * Unified Bottom Dock + Tethered Popover HUD Controller.
 * Strictly isolated from Three.js: communicates with the 3D engine solely
 * through `viewerStore` state subscriptions and injected action callbacks.
 */
export function createHudController({
  store,
  canvas,
  isPointerLocked,
  unlockPointer,
  requestPointerLock,
  onWalkLookDelta,
  onWalkPrimaryClick,
  onInteractKey,
  onSeasonChange,
  onWeatherChange,
  onTimeOfDayChange,
  onBookmarkSelect,
  onPlanLevelChange,
  onRoomSelect,
  onNavModeChange,
  onOrbitToolChange,
  onCutawayCycle,
  onEstateStyleChange,
  onLayerToggle,
  onClayToggle,
  onAudioToggle,
  onAutoOrbitToggle,
  onResetView,
  onCanvasDoubleClick,
}) {
  const byId = (id) => document.getElementById(id);
  const loadingOverlay = byId('loading-overlay'), loadProgress = byId('load-progress'), loadPercent = byId('load-percent');
  const brandResetBtn = byId('brand-reset-btn'), hudDock = byId('hud-dock'), walkHint = byId('walk-hint');
  const btnExitWalk = byId('btn-exit-walk'), fpsCrosshair = byId('fps-crosshair'), statusAnnounce = byId('status-announce');
  const doorPrompt = byId('door-prompt'), doorPromptText = byId('door-prompt-text');
  const btnCutawayCycle = byId('btn-cutaway-cycle'), btnAutoOrbit = byId('btn-auto-orbit');
  const lblCutaway = byId('lbl-cutaway'), lblBookmark = byId('lbl-bookmark'), lblMood = byId('lbl-mood'), lblStyle = byId('lbl-style');
  const swRoof = byId('sw-roof'), swSecond = byId('sw-second'), swForest = byId('sw-forest'), swClay = byId('sw-clay');

  const openBlueprintBtns = Array.from(document.querySelectorAll('.js-open-blueprint'));
  const closeBlueprintBtn = byId('close-blueprint-btn'), blueprintDialog = byId('blueprint-dialog');
  const audioBtns = Array.from(document.querySelectorAll('.js-toggle-audio'));

  const navModeBtns = Array.from(document.querySelectorAll('[data-nav-mode]'));
  const orbitToolBtns = Array.from(document.querySelectorAll('[data-orbit-tool]'));
  const seasonBtns = Array.from(document.querySelectorAll('[data-season]'));
  const weatherBtns = Array.from(document.querySelectorAll('[data-weather]'));
  const timeOfDayBtns = Array.from(document.querySelectorAll('[data-time-of-day]'));
  const estateStyleBtns = Array.from(document.querySelectorAll('[data-estate-style]'));
  const bookmarkBtns = Array.from(document.querySelectorAll('[data-cam]'));
  const planLevelBtns = Array.from(document.querySelectorAll('[data-plan-level]'));
  const popovers = Array.from(document.querySelectorAll('.dock-popover'));
  const popViews = byId('pop-views');
  const planViewMount = byId('plan-view');
  const walkJoystick = byId('walk-joystick');
  const joystickKnob = walkJoystick?.querySelector('.joystick-knob');

  const moveKeys = {
    w: false, a: false, s: false, d: false, q: false, e: false, shift: false, space: false, analog: null,
  };
  // Compact key map: event key (lower-cased) -> moveKeys flag (arrows alias WASD); Space uses e.code.
  const KEY_FLAGS = {
    w: 'w', arrowup: 'w', s: 's', arrowdown: 's', a: 'a', arrowleft: 'a', d: 'd', arrowright: 'd', q: 'q', e: 'e', shift: 'shift',
  };

  function setMoveKey(e, pressed) {
    const flag = e.code === 'Space' ? 'space' : KEY_FLAGS[(e.key || '').toLowerCase()];
    if (flag) moveKeys[flag] = pressed;
  }

  // Releasing every held key on window blur keeps the orbit camera from flying off unattended.
  const resetMoveKeys = () => {
    for (const k in moveKeys) {
      moveKeys[k] = k === 'analog' ? null : false;
    }
  };

  const walkInput = createWalkInput({
    canvas,
    store,
    moveKeys,
    joystickEl: walkJoystick,
    knobEl: joystickKnob,
    isPointerLocked,
    requestPointerLock,
    onWalkLookDelta,
    onWalkPrimaryClick,
  });

  const planView = createPlanView({
    store,
    mount: planViewMount,
    onSelectRoom: (roomId) => {
      onRoomSelect?.(roomId);
      popViews?.hidePopover?.();
    },
  });

  let toastTimer = null;
  let lastToastMsg = store.getState().statusMessage;

  function showToast(msg) {
    if (!statusAnnounce || !msg) return;
    statusAnnounce.textContent = msg;
    statusAnnounce.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      statusAnnounce.hidden = true;
    }, 2800);
  }

  function hideAllPopovers() {
    popovers.forEach((pop) => {
      try {
        pop.hidePopover?.();
      } catch {
        // Ignore if not currently open
      }
    });
  }

  function syncButtonGroup(btns, attr, activeVal) {
    btns.forEach((btn) => {
      const active = btn.dataset[attr] === activeVal;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  function syncToggle(btn, active) {
    if (!btn) return;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  }

  const unsubscribe = store.subscribe((state) => {
    const isWalk = state.navMode === 'walk';

    syncButtonGroup(navModeBtns, 'navMode', state.navMode);
    syncButtonGroup(orbitToolBtns, 'orbitTool', state.orbitTool);
    syncButtonGroup(seasonBtns, 'season', state.season);
    syncButtonGroup(weatherBtns, 'weather', state.weather);
    syncButtonGroup(timeOfDayBtns, 'timeOfDay', state.timeOfDay);
    syncButtonGroup(estateStyleBtns, 'estateStyle', state.estateStyle);
    syncButtonGroup(bookmarkBtns, 'cam', state.bookmark);
    syncButtonGroup(planLevelBtns, 'planLevel', state.planLevel);

    const isCutaway = state.cutawayStage !== 'full';
    syncToggle(btnCutawayCycle, isCutaway);
    syncToggle(btnAutoOrbit, state.autoOrbit);
    if (lblCutaway) lblCutaway.textContent = CUTAWAY_STAGES[state.cutawayStage]?.label || '完整';
    if (lblBookmark) lblBookmark.textContent = BOOKMARKS[state.bookmark]?.label || '鸟瞰全景';
    if (lblMood) {
      const s = SEASONS[state.season]?.label || '春';
      const t = TIMES_OF_DAY[state.timeOfDay]?.label || '午后';
      const w = WEATHERS[state.weather]?.shortLabel || '晴';
      lblMood.textContent = `${s}·${t}·${w}`;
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

    if (!state.loading.visible && state.statusMessage !== lastToastMsg) {
      lastToastMsg = state.statusMessage;
      showToast(state.statusMessage);
    } else {
      lastToastMsg = state.statusMessage;
    }
  });

  function setWalkPrompt(promptText) {
    if (!doorPrompt || !doorPromptText) return;
    if (!promptText) {
      doorPrompt.hidden = true;
    } else {
      doorPromptText.textContent = promptText;
      doorPrompt.hidden = false;
    }
  }

  const isDialogOpen = () => Boolean(blueprintDialog?.open);

  function handleKeyDown(e) {
    setMoveKey(e, true);
    const { navMode } = store.getState();
    if (e.code === 'Space' && navMode === 'walk') e.preventDefault();
    // Walk mode: E toggles the hovered door. Orbit mode: E/Q fly up/down, R resets the view.
    if (e.key.toLowerCase() === 'e' && navMode === 'walk') onInteractKey();
    if (e.key.toLowerCase() === 'r' && !e.repeat && navMode === 'orbit' && !isDialogOpen()) {
      onResetView();
    }
  }

  function handleKeyUp(e) {
    setMoveKey(e, false);
  }

  function handleCanvasDblClick(e) {
    if (store.getState().navMode !== 'orbit' || isDialogOpen()) return;
    onCanvasDoubleClick(e.clientX, e.clientY);
  }

  popovers.forEach((pop) => {
    const trigger = document.querySelector(`[popovertarget="${pop.id}"]`);
    if (!trigger) return;
    pop.addEventListener('toggle', (e) => trigger.classList.toggle('is-popover-open', e.newState === 'open'));
  });

  canvas.addEventListener('dblclick', handleCanvasDblClick);
  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('keyup', handleKeyUp);
  window.addEventListener('blur', resetMoveKeys);

  brandResetBtn?.addEventListener('click', () => onBookmarkSelect('aerial'));
  btnCutawayCycle?.addEventListener('click', () => onCutawayCycle());
  btnExitWalk?.addEventListener('click', () => onNavModeChange('orbit'));
  btnAutoOrbit?.addEventListener('click', () => onAutoOrbitToggle());
  audioBtns.forEach((btn) => btn.addEventListener('click', () => onAudioToggle(!store.getState().audioEnabled)));

  navModeBtns.forEach((btn) => btn.addEventListener('click', () => onNavModeChange(btn.dataset.navMode)));
  orbitToolBtns.forEach((btn) => btn.addEventListener('click', () => onOrbitToolChange(btn.dataset.orbitTool)));
  seasonBtns.forEach((btn) => btn.addEventListener('click', () => onSeasonChange(btn.dataset.season)));
  weatherBtns.forEach((btn) => btn.addEventListener('click', () => onWeatherChange(btn.dataset.weather)));
  timeOfDayBtns.forEach((btn) => btn.addEventListener('click', () => onTimeOfDayChange(btn.dataset.timeOfDay)));
  estateStyleBtns.forEach((btn) => btn.addEventListener('click', () => onEstateStyleChange(btn.dataset.estateStyle)));
  planLevelBtns.forEach((btn) => btn.addEventListener('click', () => onPlanLevelChange?.(btn.dataset.planLevel)));
  bookmarkBtns.forEach((btn) =>
    btn.addEventListener('click', () => {
      onBookmarkSelect(btn.dataset.cam);
      popViews?.hidePopover?.();
    })
  );

  swRoof?.addEventListener('change', () => onLayerToggle('roof', swRoof.checked));
  swSecond?.addEventListener('change', () => onLayerToggle('secondFloor', swSecond.checked));
  swForest?.addEventListener('change', () => onLayerToggle('forest', swForest.checked));
  swClay?.addEventListener('change', () => onClayToggle(swClay.checked));

  if (blueprintDialog) {
    openBlueprintBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        hideAllPopovers();
        if (isPointerLocked()) unlockPointer();
        blueprintDialog.showModal();
      });
    });
    closeBlueprintBtn?.addEventListener('click', () => blueprintDialog.close());
    blueprintDialog.addEventListener('click', (e) => {
      if (e.target === blueprintDialog) blueprintDialog.close();
    });
  }

  function dispose() {
    unsubscribe();
    walkInput.dispose();
    planView.dispose();
    if (toastTimer) clearTimeout(toastTimer);
    canvas.removeEventListener('dblclick', handleCanvasDblClick);
    window.removeEventListener('keydown', handleKeyDown);
    window.removeEventListener('keyup', handleKeyUp);
    window.removeEventListener('blur', resetMoveKeys);
  }

  return {
    getMoveKeys: () => moveKeys,
    setWalkPrompt,
    dispose,
  };
}
