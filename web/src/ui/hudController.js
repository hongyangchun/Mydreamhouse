/**
 * HUD & DOM Event Controller.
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
  onRoofStyleChange,
  onLayerToggle,
  onClayToggle,
  onAudioToggle,
}) {
  const loadingOverlay = document.getElementById('loading-overlay');
  const loadProgress = document.getElementById('load-progress');
  const loadPercent = document.getElementById('load-percent');
  const toggleHudBtn = document.getElementById('toggle-hud-btn');
  const controlDrawer = document.getElementById('control-drawer');
  const orbitToolSection = document.getElementById('orbit-tool-section');
  const walkHint = document.getElementById('walk-hint');
  const fpsCrosshair = document.getElementById('fps-crosshair');
  const doorPrompt = document.getElementById('door-prompt');
  const doorPromptText = document.getElementById('door-prompt-text');
  const statusAnnounce = document.getElementById('status-announce');

  const swRoof = document.getElementById('sw-roof');
  const swSecond = document.getElementById('sw-second');
  const swForest = document.getElementById('sw-forest');
  const swClay = document.getElementById('sw-clay');
  const swAudio = document.getElementById('sw-audio');
  const openBlueprintBtns = Array.from(document.querySelectorAll('.js-open-blueprint'));
  const closeBlueprintBtn = document.getElementById('close-blueprint-btn');
  const blueprintDialog = document.getElementById('blueprint-dialog');
  const hudDock = document.getElementById('hud-dock');

  const drawerTabs = Array.from(document.querySelectorAll('[role="tab"]'));
  const tabPanels = Array.from(document.querySelectorAll('[role="tabpanel"]'));
  const navModeBtns = Array.from(document.querySelectorAll('[data-nav-mode]'));
  const orbitToolBtns = Array.from(document.querySelectorAll('[data-orbit-tool]'));
  const moodBtns = Array.from(document.querySelectorAll('[data-mood]'));
  const roofStyleBtns = Array.from(document.querySelectorAll('[data-roof-style]'));
  const bookmarkBtns = Array.from(document.querySelectorAll('[data-cam]'));

  const moveKeys = { w: false, a: false, s: false, d: false, shift: false, space: false };

  let walkDragLooking = false;
  let walkLastX = 0;
  let walkLastY = 0;
  let walkDragMoved = false;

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

    drawerTabs.forEach((tab) => {
      const active = tab.dataset.tab === state.activeTab;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
    });

    tabPanels.forEach((panel) => {
      const active = panel.dataset.tabpanel === state.activeTab;
      panel.hidden = !active;
      if (active) panel.tabIndex = 0;
      else panel.removeAttribute('tabindex');
    });

    canvas.classList.toggle('is-pan-tool', !isWalk && state.orbitTool === 'pan');
    if (orbitToolSection) orbitToolSection.hidden = isWalk;
    if (hudDock) hudDock.hidden = isWalk;
    if (walkHint) walkHint.hidden = !isWalk;
    if (fpsCrosshair) fpsCrosshair.hidden = !isWalk;
    if (!isWalk && doorPrompt) doorPrompt.hidden = true;

    if (toggleHudBtn && controlDrawer) {
      toggleHudBtn.setAttribute('aria-expanded', String(state.drawerOpen));
      toggleHudBtn.textContent = state.drawerOpen ? '收起面板' : '控制面板';
      controlDrawer.hidden = !state.drawerOpen;
    }

    if (swRoof) swRoof.checked = state.visibility.roof;
    if (swSecond) swSecond.checked = state.visibility.secondFloor;
    if (swForest) swForest.checked = state.visibility.forest;
    if (swClay) swClay.checked = state.clayMode;
    if (swAudio) swAudio.checked = state.audioEnabled;

    if (loadingOverlay) loadingOverlay.hidden = !state.loading.visible;
    if (loadProgress) loadProgress.value = state.loading.progress;
    if (loadPercent) loadPercent.textContent = state.loading.label;

    if (statusAnnounce) statusAnnounce.textContent = state.statusMessage;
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
      if (store.getState().navMode === 'walk') {
        e.preventDefault();
      }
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

  function handleTabKeyDown(e, idx) {
    let nextIdx = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % drawerTabs.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + drawerTabs.length) % drawerTabs.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = drawerTabs.length - 1;
    if (nextIdx === null) return;
    e.preventDefault();
    const nextTab = drawerTabs[nextIdx];
    store.setActiveTab(nextTab.dataset.tab);
    nextTab.focus();
  }

  canvas.addEventListener('pointerdown', handlePointerDown);
  window.addEventListener('pointermove', handlePointerMove);
  window.addEventListener('pointerup', handlePointerUp);
  canvas.addEventListener('click', handleCanvasClick);
  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('keyup', handleKeyUp);

  toggleHudBtn?.addEventListener('click', () => store.toggleDrawer());
  drawerTabs.forEach((tab, idx) => {
    tab.addEventListener('click', () => store.setActiveTab(tab.dataset.tab));
    tab.addEventListener('keydown', (e) => handleTabKeyDown(e, idx));
  });
  navModeBtns.forEach((btn) => btn.addEventListener('click', () => onNavModeChange(btn.dataset.navMode)));
  orbitToolBtns.forEach((btn) => btn.addEventListener('click', () => onOrbitToolChange(btn.dataset.orbitTool)));
  moodBtns.forEach((btn) => btn.addEventListener('click', () => onMoodChange(btn.dataset.mood)));
  roofStyleBtns.forEach((btn) => btn.addEventListener('click', () => onRoofStyleChange(btn.dataset.roofStyle)));
  bookmarkBtns.forEach((btn) => btn.addEventListener('click', () => onBookmarkSelect(btn.dataset.cam)));

  swRoof?.addEventListener('change', () => onLayerToggle('roof', swRoof.checked));
  swSecond?.addEventListener('change', () => onLayerToggle('secondFloor', swSecond.checked));
  swForest?.addEventListener('change', () => onLayerToggle('forest', swForest.checked));
  swClay?.addEventListener('change', () => onClayToggle(swClay.checked));
  swAudio?.addEventListener('change', () => onAudioToggle(swAudio.checked));

  if (blueprintDialog) {
    openBlueprintBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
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
