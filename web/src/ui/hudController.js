import { BOOKMARKS, CUTAWAY_STAGES, MOOD_PRESETS, ROOF_STYLES } from '../config/presets.js';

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
  onMoodChange,
  onBookmarkSelect,
  onNavModeChange,
  onOrbitToolChange,
  onCutawayCycle,
  onRoofStyleChange,
  onLayerToggle,
  onClayToggle,
  onAudioToggle,
}) {
  const loadingOverlay = document.getElementById('loading-overlay');
  const loadProgress = document.getElementById('load-progress');
  const loadPercent = document.getElementById('load-percent');
  const brandResetBtn = document.getElementById('brand-reset-btn');
  const hudDock = document.getElementById('hud-dock');
  const walkHint = document.getElementById('walk-hint');
  const btnExitWalk = document.getElementById('btn-exit-walk');
  const fpsCrosshair = document.getElementById('fps-crosshair');
  const doorPrompt = document.getElementById('door-prompt');
  const doorPromptText = document.getElementById('door-prompt-text');
  const statusAnnounce = document.getElementById('status-announce');

  const btnCutawayCycle = document.getElementById('btn-cutaway-cycle');
  const lblCutaway = document.getElementById('lbl-cutaway');
  const lblBookmark = document.getElementById('lbl-bookmark');
  const lblMood = document.getElementById('lbl-mood');
  const lblRoof = document.getElementById('lbl-roof');

  const swRoof = document.getElementById('sw-roof');
  const swSecond = document.getElementById('sw-second');
  const swForest = document.getElementById('sw-forest');
  const swClay = document.getElementById('sw-clay');

  const openBlueprintBtns = Array.from(document.querySelectorAll('.js-open-blueprint'));
  const closeBlueprintBtn = document.getElementById('close-blueprint-btn');
  const blueprintDialog = document.getElementById('blueprint-dialog');
  const audioBtns = Array.from(document.querySelectorAll('.js-toggle-audio'));

  const navModeBtns = Array.from(document.querySelectorAll('[data-nav-mode]'));
  const orbitToolBtns = Array.from(document.querySelectorAll('[data-orbit-tool]'));
  const moodBtns = Array.from(document.querySelectorAll('[data-mood]'));
  const roofStyleBtns = Array.from(document.querySelectorAll('[data-roof-style]'));
  const bookmarkBtns = Array.from(document.querySelectorAll('[data-cam]'));
  const popovers = Array.from(document.querySelectorAll('.dock-popover'));
  const popViews = document.getElementById('pop-views');

  const moveKeys = { w: false, a: false, s: false, d: false, shift: false, space: false };

  let walkDragLooking = false;
  let walkLastX = 0;
  let walkLastY = 0;
  let walkDragMoved = false;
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

  const unsubscribe = store.subscribe((state) => {
    const isWalk = state.navMode === 'walk';

    navModeBtns.forEach((btn) => {
      const active = btn.dataset.navMode === state.navMode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    orbitToolBtns.forEach((btn) => {
      const active = btn.dataset.orbitTool === state.orbitTool;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    moodBtns.forEach((btn) => {
      const active = btn.dataset.mood === state.mood;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    roofStyleBtns.forEach((btn) => {
      const active = btn.dataset.roofStyle === state.roofStyle;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    bookmarkBtns.forEach((btn) => {
      const active = btn.dataset.cam === state.bookmark;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    const isCutaway = state.cutawayStage !== 'full';
    if (btnCutawayCycle) {
      btnCutawayCycle.classList.toggle('is-active', isCutaway);
      btnCutawayCycle.setAttribute('aria-pressed', String(isCutaway));
    }
    if (lblCutaway) lblCutaway.textContent = CUTAWAY_STAGES[state.cutawayStage]?.label || '完整';
    if (lblBookmark) lblBookmark.textContent = BOOKMARKS[state.bookmark]?.label || '鸟瞰全景';
    if (lblMood) lblMood.textContent = MOOD_PRESETS[state.mood]?.shortLabel || '午后';
    if (lblRoof) lblRoof.textContent = ROOF_STYLES[state.roofStyle]?.shortLabel || '安缦重檐';

    audioBtns.forEach((btn) => {
      btn.textContent = state.audioEnabled ? '🔊' : '🔇';
      btn.classList.toggle('is-active', state.audioEnabled);
      btn.setAttribute('aria-pressed', String(state.audioEnabled));
    });

    canvas.classList.toggle('is-pan-tool', !isWalk && state.orbitTool === 'pan');
    if (hudDock) hudDock.hidden = isWalk;
    if (walkHint) walkHint.hidden = !isWalk;
    if (fpsCrosshair) fpsCrosshair.hidden = !isWalk;
    if (!isWalk && doorPrompt) doorPrompt.hidden = true;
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

  function handlePointerDown(e) {
    if (store.getState().navMode === 'walk' && !isPointerLocked() && e.button === 0) {
      walkDragLooking = true;
      walkDragMoved = false;
      walkLastX = e.clientX;
      walkLastY = e.clientY;
    }
  }

  function handlePointerMove(e) {
    if (store.getState().navMode === 'walk' && walkDragLooking && !isPointerLocked()) {
      const dx = e.clientX - walkLastX;
      const dy = e.clientY - walkLastY;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) walkDragMoved = true;
      walkLastX = e.clientX;
      walkLastY = e.clientY;
      onWalkLookDelta(dx, dy);
    }
  }

  function handlePointerUp() {
    walkDragLooking = false;
  }

  function handleCanvasClick() {
    if (store.getState().navMode !== 'walk') return;
    if (walkDragMoved) {
      walkDragMoved = false;
      return;
    }
    onWalkPrimaryClick();
    if (!isPointerLocked()) {
      requestPointerLock(() => {
        store.setStatus('可按住鼠标左键拖拽环顾四周 · WASD 移动 · E 开关门');
      });
    }
  }

  function handleKeyDown(e) {
    const k = e.key.toLowerCase();
    if (k === 'w' || e.key === 'ArrowUp') moveKeys.w = true;
    if (k === 's' || e.key === 'ArrowDown') moveKeys.s = true;
    if (k === 'a' || e.key === 'ArrowLeft') moveKeys.a = true;
    if (k === 'd' || e.key === 'ArrowRight') moveKeys.d = true;
    if (e.key === 'Shift') moveKeys.shift = true;
    if (e.code === 'Space') {
      moveKeys.space = true;
      if (store.getState().navMode === 'walk') e.preventDefault();
    }
    if (k === 'e' && store.getState().navMode === 'walk') {
      onInteractKey();
    }
  }

  function handleKeyUp(e) {
    const k = e.key.toLowerCase();
    if (k === 'w' || e.key === 'ArrowUp') moveKeys.w = false;
    if (k === 's' || e.key === 'ArrowDown') moveKeys.s = false;
    if (k === 'a' || e.key === 'ArrowLeft') moveKeys.a = false;
    if (k === 'd' || e.key === 'ArrowRight') moveKeys.d = false;
    if (e.key === 'Shift') moveKeys.shift = false;
    if (e.code === 'Space') moveKeys.space = false;
  }

  popovers.forEach((pop) => {
    const trigger = document.querySelector(`[popovertarget="${pop.id}"]`);
    if (!trigger) return;
    pop.addEventListener('toggle', (e) => {
      trigger.classList.toggle('is-popover-open', e.newState === 'open');
    });
  });

  canvas.addEventListener('pointerdown', handlePointerDown);
  window.addEventListener('pointermove', handlePointerMove);
  window.addEventListener('pointerup', handlePointerUp);
  canvas.addEventListener('click', handleCanvasClick);
  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('keyup', handleKeyUp);

  brandResetBtn?.addEventListener('click', () => onBookmarkSelect('aerial'));
  btnCutawayCycle?.addEventListener('click', () => onCutawayCycle());
  btnExitWalk?.addEventListener('click', () => onNavModeChange('orbit'));
  audioBtns.forEach((btn) => btn.addEventListener('click', () => onAudioToggle(!store.getState().audioEnabled)));

  navModeBtns.forEach((btn) => btn.addEventListener('click', () => onNavModeChange(btn.dataset.navMode)));
  orbitToolBtns.forEach((btn) => btn.addEventListener('click', () => onOrbitToolChange(btn.dataset.orbitTool)));
  moodBtns.forEach((btn) => btn.addEventListener('click', () => onMoodChange(btn.dataset.mood)));
  roofStyleBtns.forEach((btn) => btn.addEventListener('click', () => onRoofStyleChange(btn.dataset.roofStyle)));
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
    if (toastTimer) clearTimeout(toastTimer);
    canvas.removeEventListener('pointerdown', handlePointerDown);
    window.removeEventListener('pointermove', handlePointerMove);
    window.removeEventListener('pointerup', handlePointerUp);
    canvas.removeEventListener('click', handleCanvasClick);
    window.removeEventListener('keydown', handleKeyDown);
    window.removeEventListener('keyup', handleKeyUp);
  }

  return {
    getMoveKeys: () => moveKeys,
    setWalkPrompt,
    dispose,
  };
}
