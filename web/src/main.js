import './style.css';
import * as THREE from 'three';
import { COLLECTIONS } from './config/sceneContract.js';
import { BOOKMARKS, CUTAWAY_STAGES } from './config/presets.js';
import { composeAtmosphere } from './config/atmosphereConfig.js';
import { DEFAULT_ESTATE_STYLE, ESTATE_STYLES } from './config/colorPalettes.js';
import { createViewerStore } from './state/viewerStore.js';
import { createRendererContext } from './engine/rendererContext.js';
import { createOrbitCameraEnhancer } from './engine/orbitCameraEnhancer.js';
import { createMaterialEffects } from './scene/materialEffects.js';
import { loadDreamHouseScene } from './scene/sceneLoader.js';
import { createEnvironmentSystem } from './world/environmentSystem.js';
import { createLivingWorld } from './world/livingWorld.js';
import { createDoorSystem } from './world/doorSystem.js';
import { createWalkController } from './physics/walkController.js';
import { SpatialAudioEngine } from './audio/spatialAudio.js';
import { createHudController } from './ui/hudController.js';

if (!('switch' in HTMLInputElement.prototype)) {
  import('input-switch-polyfill');
}
if (!Object.hasOwn(HTMLElement.prototype, 'popover')) {
  import('@oddbird/popover-polyfill');
}

const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const canvas = document.getElementById('scene-canvas');

const store = createViewerStore();
const engine = createRendererContext(canvas);
const doorSystem = createDoorSystem();
let activeAtmosphere = composeAtmosphere();
const environment = createEnvironmentSystem({
  scene: engine.scene,
  renderer: engine.renderer,
  bloomPass: engine.bloomPass,
});
environment.applyAtmosphere(activeAtmosphere); // eager: HDRI download + PMREM compile overlap the GLB download
const materialEffects = createMaterialEffects({
  scene: engine.scene,
  sunLight: environment.sunLight,
});
const livingWorld = createLivingWorld({
  scene: engine.scene,
  camera: engine.camera,
  orbit: engine.orbit,
});
const walkController = createWalkController({
  camera: engine.camera,
  doorSystem,
  onStatus: (msg) => store.setStatus(msg),
});
const audioEngine = new SpatialAudioEngine();

/**
 * Any manual camera intent (drag, fly key, double-click focus) hands control back from
 * auto-orbit and the boat cruise; the store subscription below re-syncs OrbitControls.autoRotate.
 */
function handleUserCameraInteraction() {
  if (store.getState().autoOrbit) store.setAutoOrbit(false);
  livingWorld.setBoatCruiseActive(false);
}
const orbitEnhancer = createOrbitCameraEnhancer({
  camera: engine.camera,
  orbit: engine.orbit,
  scene: engine.scene,
  animateCameraTo: engine.animateCameraTo,
  clampCameraGround: engine.clampCameraGround,
  onUserInteract: handleUserCameraInteraction,
  onFocusStatus: store.setStatus,
});
store.subscribe((s) => engine.setAutoRotate(Boolean(s.autoOrbit && s.navMode === 'orbit')));

let sceneHandle = null;
let lastPromptState = { hoveredDoor: null, promptText: null };

const ALL_ROOF_COLLECTIONS = [COLLECTIONS.roofAman, COLLECTIONS.roofModern, COLLECTIONS.roofHybrid, COLLECTIONS.roofJiangnan];
const STYLE_ROOF_MAP = Object.fromEntries(Object.entries(ESTATE_STYLES).map(([k, cfg]) => [k, COLLECTIONS[cfg.roofCollectionKey]]));
const STYLE_DETAIL_MAP = Object.fromEntries(Object.entries(ESTATE_STYLES).map(([k, cfg]) => [k, COLLECTIONS[cfg.styleCollectionKey]]));
const LAYER_COLLECTION_MAP = { secondFloor: COLLECTIONS.secondFloor, forest: COLLECTIONS.forest };

function applySceneVisibility() {
  if (!sceneHandle) return;
  const { visibility, estateStyle } = store.getState();
  const visibleRoofs = new Set();
  Object.entries(STYLE_ROOF_MAP).forEach(([styleKey, collectionName]) => {
    if (visibility.roof && styleKey === estateStyle) {
      visibleRoofs.add(collectionName);
    }
  });
  ALL_ROOF_COLLECTIONS.forEach((collectionName) => {
    sceneHandle.setCollectionVisible(collectionName, visibleRoofs.has(collectionName));
  });
  Object.entries(STYLE_DETAIL_MAP).forEach(([styleKey, collectionName]) => {
    const active = styleKey === estateStyle;
    sceneHandle.setCollectionVisible(collectionName, active);
    sceneHandle.setCollectionVisible(`${collectionName}::2F`, active && visibility.secondFloor);
  });
  Object.entries(LAYER_COLLECTION_MAP).forEach(([layer, collectionName]) => {
    sceneHandle.setCollectionVisible(collectionName, visibility[layer]);
  });
  engine.refreshShadows();
}

function toggleHoveredDoor() {
  if (!lastPromptState.hoveredDoor) return false;
  const res = doorSystem.toggleDoor(lastPromptState.hoveredDoor);
  if (res) store.setStatus(res.message);
  return true;
}

function applyCurrentAtmosphere() {
  const s = store.getState();
  activeAtmosphere = composeAtmosphere({ season: s.season, weather: s.weather, timeOfDay: s.timeOfDay });
  environment.applyAtmosphere(activeAtmosphere);
  materialEffects.applyAtmosphereMaterials(activeAtmosphere, s.clayMode);
  engine.refreshShadows();
}

const applyAtmoChange = (fn) => (val) => {
  fn(val);
  applyCurrentAtmosphere();
};

function applyEstateStyle(styleKey) {
  store.setEstateStyle(styleKey);
  applySceneVisibility();
  materialEffects.applyColorPalette(styleKey, activeAtmosphere, store.getState().clayMode);
  environment.setLampColor(ESTATE_STYLES[styleKey]?.lampColor || '#ffad54');
  engine.refreshShadows();
}

function setNavMode(mode) {
  store.setNavMode(mode);
  livingWorld.setBoatCruiseActive(false);

  if (mode === 'walk') {
    engine.orbit.enabled = false;
    applySceneVisibility();
    if (sceneHandle) walkController.ensureOctree(sceneHandle.colliderGroup); // collisions ready before spawn
    walkController.resetToSpawn();
  } else {
    engine.unlockPointer();
    engine.orbit.enabled = true;
    engine.setOrbitTool(store.getState().orbitTool);
    engine.alignOrbitToCamera(6.0);
  }
}

function jumpToBookmark(key) {
  const bm = BOOKMARKS[key];
  if (!bm) return;
  if (store.getState().navMode === 'walk') {
    setNavMode('orbit');
  }
  store.selectBookmark(key);
  livingWorld.setBoatCruiseActive(Boolean(bm.cruise));
  applySceneVisibility();
  engine.animateCameraTo(bm.pos, bm.target, {
    duration: 0.9,
    instant: prefersReducedMotion && !bm.cruise,
  });
}

engine.orbit.addEventListener('start', handleUserCameraInteraction);

const hud = createHudController({
  store,
  canvas,
  isPointerLocked: engine.isPointerLocked,
  unlockPointer: engine.unlockPointer,
  requestPointerLock: engine.requestPointerLock,
  onWalkLookDelta: (dx, dy) => engine.applyLookDelta(dx, dy, 0.0032),
  onWalkPrimaryClick: toggleHoveredDoor,
  onInteractKey: toggleHoveredDoor,
  onSeasonChange: applyAtmoChange(store.setSeason),
  onWeatherChange: applyAtmoChange(store.setWeather),
  onTimeOfDayChange: applyAtmoChange(store.setTimeOfDay),
  onBookmarkSelect: jumpToBookmark,
  onNavModeChange: setNavMode,
  onOrbitToolChange: (tool) => {
    store.setOrbitTool(tool);
    engine.setOrbitTool(tool);
  },
  onCutawayCycle: () => {
    store.cycleCutaway();
    applySceneVisibility();
  },
  onEstateStyleChange: applyEstateStyle,
  onLayerToggle: (layer, visible) => {
    store.setLayerVisibility(layer, visible);
    applySceneVisibility();
    if (layer === 'forest' && visible) {
      materialEffects.applyAtmosphereMaterials(activeAtmosphere, store.getState().clayMode);
    }
  },
  onClayToggle: (enabled) => {
    store.setClayMode(enabled);
    materialEffects.setClayMode(enabled, activeAtmosphere);
  },
  onAudioToggle: (enabled) => {
    store.setAudioEnabled(enabled);
    audioEngine.setEnabled(enabled);
  },
  onAutoOrbitToggle: () => store.toggleAutoOrbit(),
  onResetView: () => jumpToBookmark('aerial'),
  onCanvasDoubleClick: (x, y) => orbitEnhancer.focusAtClientPoint(x, y, canvas),
});

loadDreamHouseScene({
  scene: engine.scene,
  materialEffects,
  doorSystem,
  onProgress: (pct) => store.setLoading({ progress: pct, label: `${pct}%` }),
})
  .then((loaded) => {
    sceneHandle = loaded;
    livingWorld.setEntities({ boatRoot: loaded.boatRoot, flameMeshes: loaded.flameMeshes, waterfowlNodes: loaded.waterfowlNodes });
    // Reveal the styled, lit scene right away. The walk octree is NOT built here (a synchronous multi-second
    // job; an idle callback would fire right as the user starts dragging) — it is built lazily in setNavMode('walk').
    applyEstateStyle(DEFAULT_ESTATE_STYLE);
    applyCurrentAtmosphere();
    store.setLoading({ visible: false, progress: 100, label: '100%' });
    store.setStatus('加载完成 · 四套明快整宅风格 + 四季×天气×时段 全生态联动');
    // Walk was requested while the GLB was still loading: setNavMode() could not build the octree yet.
    if (store.getState().navMode === 'walk') {
      walkController.ensureOctree(loaded.colliderGroup);
      walkController.resetToSpawn();
    }
  })
  .catch((err) => {
    console.error('Failed to load GLB:', err);
    store.setLoading({ label: '模型加载失败，请检查 /models/dream_house.glb' });
  });

const clock = new THREE.Clock();
const isPromoMode = new URLSearchParams(window.location.search).get('promo') === '1';

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;
  const { navMode } = store.getState();

  engine.updateCameraAnimation(dt);
  doorSystem.update(dt, engine.refreshShadows);
  livingWorld.update(dt, elapsed, {
    navMode,
    hasCameraAnim: engine.hasCameraAnimation(),
    prefersReducedMotion,
  });
  environment.update(dt, elapsed, prefersReducedMotion);
  audioEngine.update(engine.camera.position, elapsed, activeAtmosphere);

  if (navMode === 'orbit') {
    orbitEnhancer.updateOrbitFly(dt, hud.getMoveKeys());
    engine.orbit.update();
    if (engine.clampCameraGround(0.45)) engine.camera.lookAt(engine.orbit.target);
  } else {
    walkController.update(dt, hud.getMoveKeys(), { prefersReducedMotion });
    lastPromptState = walkController.evaluatePrompt();
    hud.setWalkPrompt(lastPromptState.promptText);
  }

  materialEffects.updateWater(dt, prefersReducedMotion);
  engine.render();
}

if (isPromoMode) {
  engine.orbit.enableDamping = false;
  for (const id of ['hud-dock', 'brand-reset-btn', 'status-announce', 'door-prompt', 'fps-crosshair']) {
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
  }
  window.__PROMO__ = {
    isReady: () => Boolean(sceneHandle) && !store.getState().loading.visible,
    setMood: applyAtmoChange(store.setMood),
    setSeason: applyAtmoChange(store.setSeason),
    setWeather: applyAtmoChange(store.setWeather),
    setTimeOfDay: applyAtmoChange(store.setTimeOfDay),
    setStyle: (styleKey) => applyEstateStyle(styleKey),
    setRoof: (r) => applyEstateStyle(r === 'modern' ? 'modern' : r === 'hybrid' ? 'tuscan' : r === 'aman' ? 'nordic' : r),
    setPalette: (paletteKey) => applyEstateStyle(paletteKey),
    setCutaway: (stage) => {
      const cfg = CUTAWAY_STAGES[stage];
      if (!cfg) return;
      store.setLayerVisibility('roof', cfg.roof);
      store.setLayerVisibility('secondFloor', cfg.secondFloor);
      applySceneVisibility();
    },
    setClay: (flag) => {
      const enabled = Boolean(flag);
      store.setClayMode(enabled);
      materialEffects.setClayMode(enabled, activeAtmosphere);
    },
    setCamera: (pos, target, fov) => {
      engine.camera.position.set(...pos);
      engine.orbit.target.set(...target);
      if (fov && engine.camera.fov !== fov) {
        engine.camera.fov = fov;
        engine.camera.updateProjectionMatrix();
      }
      engine.orbit.update();
    },
    stepAndRender: (dt, elapsed) => {
      const { navMode } = store.getState();
      engine.updateCameraAnimation(dt);
      doorSystem.update(dt, engine.refreshShadows);
      livingWorld.update(dt, elapsed, { navMode, hasCameraAnim: false, prefersReducedMotion: false });
      environment.update(dt, elapsed, false);
      engine.orbit.update();
      materialEffects.updateWater(dt, false);
      engine.render();
    },
  };
} else {
  animate();
}
