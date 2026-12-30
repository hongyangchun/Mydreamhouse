import './style.css';
import * as THREE from 'three';
import { COLLECTIONS } from './config/sceneContract.js';
import { BOOKMARKS } from './config/presets.js';
import { composeAtmosphere } from './config/atmosphereConfig.js';
import { DEFAULT_ESTATE_STYLE, ESTATE_STYLES } from './config/colorPalettes.js';
import { roomById, roomCameraPose } from './config/floorPlan.js';
import { createViewerStore } from './state/viewerStore.js';
import { createRendererContext } from './engine/rendererContext.js';
import { createOrbitCameraEnhancer } from './engine/orbitCameraEnhancer.js';
import { installPromoBridge } from './engine/promoBridge.js';
import { createMaterialEffects } from './scene/materialEffects.js';
import { loadDreamHouseScene } from './scene/sceneLoader.js';
import { createEnvironmentSystem } from './world/environmentSystem.js';
import { createLivingWorld } from './world/livingWorld.js';
import { createDoorSystem } from './world/doorSystem.js';
import { createWalkController } from './physics/walkController.js';
import { createClickToWalkPicker } from './physics/clickToWalk.js';
import { SpatialAudioEngine } from './audio/spatialAudio.js';
import { createHudController } from './ui/hudController.js';

if (!('switch' in HTMLInputElement.prototype)) import('input-switch-polyfill');
if (!Object.hasOwn(HTMLElement.prototype, 'popover')) import('@oddbird/popover-polyfill');

const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const isPromoMode = new URLSearchParams(window.location.search).get('promo') === '1';
const canvas = document.getElementById('scene-canvas');

const store = createViewerStore();
const engine = createRendererContext(canvas);
const doorSystem = createDoorSystem();
let activeAtmosphere = composeAtmosphere();
const environment = createEnvironmentSystem({ scene: engine.scene, renderer: engine.renderer, bloomPass: engine.bloomPass });
environment.applyAtmosphere(activeAtmosphere);
const materialEffects = createMaterialEffects({ scene: engine.scene, sunLight: environment.sunLight });
const livingWorld = createLivingWorld({ scene: engine.scene, camera: engine.camera, orbit: engine.orbit });
const clickToWalk = createClickToWalkPicker({ scene: engine.scene, camera: engine.camera });
const walkController = createWalkController({
  camera: engine.camera,
  doorSystem,
  onStatus: store.setStatus,
  onWalkTargetChange: (pt) => (pt ? clickToWalk.showMarker(pt) : clickToWalk.hideMarker()),
});
const audioEngine = new SpatialAudioEngine();

let sceneHandle = null;
let lastPromptState = { hoveredDoor: null, promptText: null };

// Scratch state for first-movement gesture hint dismissal & floorplan pose projection
const camDirScratch = new THREE.Vector3();
const lastStablePos = new THREE.Vector3().copy(engine.camera.position);
const lastStableDir = new THREE.Vector3(0, 0, -1);
const planPosTuple = [0, 0, 0];
const planDirTuple = [0, 0, -1];
let moveTrackingArmed = false;

function handleUserCameraInteraction() {
  if (store.getState().autoOrbit) store.setAutoOrbit(false);
  livingWorld.setBoatCruiseActive(false);
}

const orbitEnhancer = createOrbitCameraEnhancer({
  camera: engine.camera, orbit: engine.orbit, scene: engine.scene,
  animateCameraTo: engine.animateCameraTo, clampCameraGround: engine.clampCameraGround,
  onUserInteract: handleUserCameraInteraction, onFocusStatus: store.setStatus,
});
store.subscribe((s) => engine.setAutoRotate(Boolean(s.autoOrbit && s.navMode === 'orbit')));
engine.orbit.addEventListener('start', handleUserCameraInteraction);

const ALL_ROOF_COLLECTIONS = [COLLECTIONS.roofAman, COLLECTIONS.roofModern, COLLECTIONS.roofJiangnan];
const STYLE_ENTRIES = Object.entries(ESTATE_STYLES);

function applySceneVisibility() {
  if (!sceneHandle) return;
  const { visibility, estateStyle } = store.getState();
  const activeRoof = visibility.roof ? COLLECTIONS[ESTATE_STYLES[estateStyle]?.roofCollectionKey] : null;
  ALL_ROOF_COLLECTIONS.forEach((col) => sceneHandle.setCollectionVisible(col, col === activeRoof));
  STYLE_ENTRIES.forEach(([styleKey, cfg]) => {
    const col = COLLECTIONS[cfg.styleCollectionKey];
    const active = styleKey === estateStyle;
    sceneHandle.setCollectionVisible(col, active);
    sceneHandle.setCollectionVisible(`${col}::2F`, active && visibility.secondFloor);
  });
  sceneHandle.setCollectionVisible(COLLECTIONS.secondFloor, visibility.secondFloor);
  sceneHandle.setCollectionVisible(COLLECTIONS.forest, visibility.forest);
  materialEffects.setCutawayState(visibility);
  engine.refreshShadows();
}

function toggleHoveredDoor() {
  if (!lastPromptState.hoveredDoor) return false;
  const res = doorSystem.toggleDoor(lastPromptState.hoveredDoor);
  if (res) store.setStatus(res.message);
  return true;
}

function handleWalkPrimaryClick(clientX, clientY) {
  if (toggleHoveredDoor()) return true;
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
  if (pick.point && walkController.setWalkTarget(pick.point)) {
    hud.notifyUserMoved();
    return true;
  }
  return false;
}

function applyCurrentAtmosphere() {
  const { season, weather, timeOfDay, clayMode } = store.getState();
  activeAtmosphere = composeAtmosphere({ season, weather, timeOfDay });
  environment.applyAtmosphere(activeAtmosphere);
  materialEffects.applyAtmosphereMaterials(activeAtmosphere, clayMode);
  engine.refreshShadows();
}

const applyAtmoChange = (fn) => (val) => { fn(val); applyCurrentAtmosphere(); };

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
  walkController.cancelWalkTarget('mode-change');
  if (mode === 'walk') {
    engine.orbit.enabled = false;
    applySceneVisibility();
    if (sceneHandle) walkController.ensureOctree(sceneHandle.colliderGroup);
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
  if (store.getState().navMode === 'walk') setNavMode('orbit');
  store.selectBookmark(key);
  livingWorld.setBoatCruiseActive(Boolean(bm.cruise));
  applySceneVisibility();
  engine.animateCameraTo(bm.pos, bm.target, { duration: 0.9, instant: prefersReducedMotion && !bm.cruise });
}

function selectRoom(roomId) {
  const room = roomById(roomId);
  if (!room) return;
  if (store.getState().navMode === 'walk') setNavMode('orbit');
  livingWorld.setBoatCruiseActive(false);
  store.selectRoom(room);
  applySceneVisibility();
  const { pos, target } = roomCameraPose(room);
  engine.animateCameraTo(pos, target, { duration: 0.9, instant: prefersReducedMotion });
}

const hud = createHudController({
  store, canvas, isPromoMode,
  isPointerLocked: engine.isPointerLocked, unlockPointer: engine.unlockPointer, requestPointerLock: engine.requestPointerLock,
  onWalkLookDelta: (dx, dy) => { engine.applyLookDelta(dx, dy, 0.0032); hud.notifyUserMoved(); },
  onWalkPrimaryClick: handleWalkPrimaryClick, onInteractKey: toggleHoveredDoor,
  onSeasonChange: applyAtmoChange(store.setSeason),
  onWeatherChange: applyAtmoChange(store.setWeather),
  onTimeOfDayChange: applyAtmoChange(store.setTimeOfDay),
  onBookmarkSelect: jumpToBookmark, onPlanLevelChange: store.setPlanLevel, onRoomSelect: selectRoom,
  onNavModeChange: setNavMode,
  onOrbitToolChange: (tool) => { store.setOrbitTool(tool); engine.setOrbitTool(tool); },
  onCutawayCycle: () => { store.cycleCutaway(); applySceneVisibility(); },
  onEstateStyleChange: applyEstateStyle,
  onLayerToggle: (layer, visible) => {
    store.setLayerVisibility(layer, visible);
    applySceneVisibility();
    if (layer === 'forest' && visible) materialEffects.applyAtmosphereMaterials(activeAtmosphere, store.getState().clayMode);
  },
  onClayToggle: (enabled) => { store.setClayMode(enabled); materialEffects.setClayMode(enabled, activeAtmosphere); },
  onAudioToggle: (enabled) => { store.setAudioEnabled(enabled); audioEngine.setEnabled(enabled); },
  onAutoOrbitToggle: store.toggleAutoOrbit,
  onResetView: () => jumpToBookmark('aerial'),
  onCanvasDoubleClick: (x, y) => orbitEnhancer.focusAtClientPoint(x, y, canvas),
});

loadDreamHouseScene({
  scene: engine.scene, materialEffects, doorSystem,
  onProgress: (pct) => store.setLoading({ progress: pct, label: `${pct}%` }),
})
  .then((loaded) => {
    sceneHandle = loaded;
    livingWorld.setEntities({ boatRoot: loaded.boatRoot, flameMeshes: loaded.flameMeshes, waterfowlNodes: loaded.waterfowlNodes });
    materialEffects.loadLightmaps();
    applyEstateStyle(DEFAULT_ESTATE_STYLE);
    applyCurrentAtmosphere();
    store.setLoading({ visible: false, progress: 100, label: '100%' });
    store.setStatus('客厅壁炉眼平视角 · 点击左上角可复位鸟瞰全景');
    lastStablePos.copy(engine.camera.position);
    engine.camera.getWorldDirection(lastStableDir);
    moveTrackingArmed = true;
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

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;
  const { navMode } = store.getState();

  const animating = engine.updateCameraAnimation(dt);
  doorSystem.update(dt, engine.refreshShadows);
  livingWorld.update(dt, elapsed, { navMode, hasCameraAnim: animating, prefersReducedMotion });
  environment.update(dt, elapsed, prefersReducedMotion);
  audioEngine.update(engine.camera.position, elapsed, activeAtmosphere);

  if (navMode === 'orbit') {
    orbitEnhancer.updateOrbitFly(dt, hud.getMoveKeys());
    engine.orbit.update();
    if (engine.clampCameraGround(0.45)) engine.camera.lookAt(engine.orbit.target);
  } else {
    walkController.update(dt, hud.getMoveKeys(), { prefersReducedMotion });
    clickToWalk.updateMarker(elapsed, prefersReducedMotion);
    lastPromptState = walkController.evaluatePrompt();
    hud.setWalkPrompt(lastPromptState.promptText);
  }

  engine.camera.getWorldDirection(camDirScratch);
  if (moveTrackingArmed && !animating) {
    const moved = engine.camera.position.distanceTo(lastStablePos) > 0.25 || camDirScratch.dot(lastStableDir) < 0.996;
    if (moved) {
      hud.notifyUserMoved();
      moveTrackingArmed = false;
    }
  } else if (moveTrackingArmed) {
    lastStablePos.copy(engine.camera.position);
    lastStableDir.copy(camDirScratch);
  }

  planPosTuple[0] = engine.camera.position.x;
  planPosTuple[1] = engine.camera.position.y;
  planPosTuple[2] = engine.camera.position.z;
  planDirTuple[0] = camDirScratch.x;
  planDirTuple[1] = camDirScratch.y;
  planDirTuple[2] = camDirScratch.z;
  hud.updatePlanCameraPose(planPosTuple, planDirTuple);

  materialEffects.updateWater(dt, prefersReducedMotion);
  engine.render();
}

if (isPromoMode) {
  installPromoBridge({
    engine, store, livingWorld, environment, doorSystem, materialEffects,
    getSceneHandle: () => sceneHandle, getActiveAtmosphere: () => activeAtmosphere,
    applyCurrentAtmosphere, applyEstateStyle, applySceneVisibility,
  });
} else {
  animate();
}
