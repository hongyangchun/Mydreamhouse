import './style.css';
import * as THREE from 'three';
import { COLLECTIONS } from './config/sceneContract.js';
import { BOOKMARKS } from './config/presets.js';
import { composeAtmosphere } from './config/atmosphereConfig.js';
import { createViewerStore } from './state/viewerStore.js';
import { createRendererContext } from './engine/rendererContext.js';
import { createOrbitCameraEnhancer } from './engine/orbitCameraEnhancer.js';
import { installPromoBridge } from './engine/promoBridge.js';
import { createMaterialEffects } from './scene/materialEffects.js';
import { DEFAULT_MODEL_URL, loadDreamHouseScene } from './scene/sceneLoader.js';
import { createEnvironmentSystem } from './world/environmentSystem.js';
import { createLivingWorld } from './world/livingWorld.js';
import { createDoorSystem } from './world/doorSystem.js';
import { createWalkController } from './physics/walkController.js';
import { createClickToWalkPicker } from './physics/clickToWalk.js';
import { createHudController } from './ui/hudController.js';

const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const params = new URLSearchParams(window.location.search);
const isPromoMode = params.get('promo') === '1';
const disableAO = params.get('noao') === '1';
const canvas = document.getElementById('scene-canvas');

const store = createViewerStore();
const engine = createRendererContext(canvas);
const doorSystem = createDoorSystem();
let activeAtmosphere = composeAtmosphere();
const environment = createEnvironmentSystem({ scene: engine.scene, renderer: engine.renderer, bloomPass: engine.bloomPass });
environment.applyAtmosphere(activeAtmosphere);
const materialEffects = createMaterialEffects({ scene: engine.scene, sunLight: environment.sunLight });
const livingWorld = createLivingWorld({ scene: engine.scene });
const clickToWalk = createClickToWalkPicker({ scene: engine.scene, camera: engine.camera });
const walkController = createWalkController({
  camera: engine.camera,
  doorSystem,
  onStatus: store.setStatus,
  onWalkTargetChange: (pt) => (pt ? clickToWalk.showMarker(pt) : clickToWalk.hideMarker()),
});

let sceneHandle = null;
let lastHoveredDoor = null;

const orbitEnhancer = createOrbitCameraEnhancer({
  camera: engine.camera,
  orbit: engine.orbit,
  scene: engine.scene,
  animateCameraTo: engine.animateCameraTo,
  clampCameraGround: engine.clampCameraGround,
});

function applySceneVisibility() {
  if (!sceneHandle) return;
  const { visibility } = store.getState();
  sceneHandle.setCollectionVisible(COLLECTIONS.roofJiangnan, visibility.roof);
  sceneHandle.setCollectionVisible(COLLECTIONS.styleJiangnan, true);
  sceneHandle.setCollectionVisible(`${COLLECTIONS.styleJiangnan}::2F`, visibility.secondFloor);
  sceneHandle.setCollectionVisible(COLLECTIONS.secondFloor, visibility.secondFloor);
  materialEffects.setCutawayState(visibility);
  engine.refreshShadows();
}

function handleWalkPrimaryClick(clientX, clientY) {
  if (lastHoveredDoor) {
    doorSystem.toggleDoor(lastHoveredDoor);
    return true;
  }
  if (!Number.isFinite(clientX) || !Number.isFinite(clientY) || !sceneHandle) return false;
  const pick = clickToWalk.pickGround(clientX, clientY, canvas, engine.scene, walkController.getFeetY());
  if (!pick) return false;
  if (pick.rejected === 'water') {
    store.setStatus('该位置为水域，请点击地面或木桥前往');
    return true;
  }
  if (pick.rejected === 'elevation') {
    store.setStatus('目标落差过大，请沿楼梯分段前往');
    return true;
  }
  return Boolean(pick.point && walkController.setWalkTarget(pick.point));
}

function applyCurrentAtmosphere() {
  const { timeOfDay } = store.getState();
  activeAtmosphere = composeAtmosphere({ timeOfDay });
  environment.applyAtmosphere(activeAtmosphere);
  materialEffects.applyAtmosphereMaterials(activeAtmosphere);
  engine.refreshShadows();
}

function setNavMode(mode) {
  store.setNavMode(mode);
  walkController.cancelWalkTarget('mode-change');
  if (mode === 'walk') {
    engine.orbit.enabled = false;
    applySceneVisibility();
    if (sceneHandle) walkController.ensureOctree(sceneHandle.getColliderGroup());
    walkController.resetToSpawn();
  } else {
    engine.unlockPointer();
    engine.orbit.enabled = true;
    engine.alignOrbitToCamera(6.0);
  }
}

function jumpToBookmark(key) {
  const bm = BOOKMARKS[key];
  if (!bm) return;
  if (store.getState().navMode === 'walk') setNavMode('orbit');
  store.selectBookmark(key);
  applySceneVisibility();
  engine.animateCameraTo(bm.pos, bm.target, { duration: 0.85, instant: prefersReducedMotion });
}

const hud = createHudController({
  store,
  canvas,
  isPointerLocked: engine.isPointerLocked,
  requestPointerLock: engine.requestPointerLock,
  onWalkLookDelta: (dx, dy) => engine.applyLookDelta(dx, dy, 0.0032),
  onWalkPrimaryClick: handleWalkPrimaryClick,
  onTimeOfDayChange: (tod) => { store.setTimeOfDay(tod); applyCurrentAtmosphere(); },
  onBookmarkSelect: jumpToBookmark,
  onNavModeChange: setNavMode,
  onResetView: () => jumpToBookmark('aerial'),
  onCanvasDoubleClick: (x, y) => orbitEnhancer.focusAtClientPoint(x, y, canvas),
});

function scheduleDeferredAO() {
  if (disableAO) return;
  const mount = () => { engine.enableAOLazy(); };
  setTimeout(() => {
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(mount, { timeout: 1200 });
    } else {
      mount();
    }
  }, 900);
}

loadDreamHouseScene({
  url: DEFAULT_MODEL_URL,
  scene: engine.scene,
  materialEffects,
  doorSystem,
  onProgress: (pct) => store.setLoading({ progress: pct, label: `${pct}%` }),
})
  .then(async (loaded) => {
    sceneHandle = loaded;
    livingWorld.setEntities({ boatRoot: loaded.boatRoot, flameMeshes: loaded.flameMeshes, waterfowlNodes: loaded.waterfowlNodes });
    applySceneVisibility();
    applyCurrentAtmosphere();
    const dayLmPromise = materialEffects.loadLightmaps('day');
    if (isPromoMode) {
      await dayLmPromise;
      if (!disableAO) await engine.enableAOLazy();
    }
    store.setLoading({ visible: false, progress: 100, label: '100%' });
    if (!isPromoMode) {
      requestAnimationFrame(() => requestAnimationFrame(scheduleDeferredAO));
    }
    if (store.getState().navMode === 'walk') {
      walkController.ensureOctree(loaded.getColliderGroup());
      walkController.resetToSpawn();
    }
  })
  .catch((err) => {
    console.error('Failed to load GLB:', err);
    store.setLoading({ label: '模型加载失败，请刷新重试' });
  });

const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;
  const { navMode } = store.getState();

  engine.updateCameraAnimation(dt);
  doorSystem.update(dt, engine.refreshShadows);
  livingWorld.update(dt, elapsed, { prefersReducedMotion });
  environment.update(dt, elapsed, prefersReducedMotion);

  if (navMode === 'orbit') {
    orbitEnhancer.updateOrbitFly(dt, hud.getMoveKeys());
    engine.orbit.update();
    if (engine.clampCameraGround(0.45)) engine.camera.lookAt(engine.orbit.target);
  } else {
    walkController.update(dt, hud.getMoveKeys(), { prefersReducedMotion });
    clickToWalk.updateMarker(elapsed, prefersReducedMotion);
    lastHoveredDoor = walkController.evaluatePrompt().hoveredDoor;
  }

  materialEffects.updateWater(dt, prefersReducedMotion);
  engine.render();
}

if (isPromoMode) {
  installPromoBridge({
    engine, store, livingWorld, environment, doorSystem, materialEffects,
    getSceneHandle: () => sceneHandle,
    applyCurrentAtmosphere,
    applySceneVisibility,
  });
} else {
  animate();
}
