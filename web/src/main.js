import './style.css';
import * as THREE from 'three';
import { COLLECTIONS } from './config/sceneContract.js';
import { BOOKMARKS, MOOD_PRESETS } from './config/presets.js';
import { createViewerStore } from './state/viewerStore.js';
import { createRendererContext } from './engine/rendererContext.js';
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

const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const canvas = document.getElementById('scene-canvas');

const store = createViewerStore();
const engine = createRendererContext(canvas);
const doorSystem = createDoorSystem();
const environment = createEnvironmentSystem({
  scene: engine.scene,
  renderer: engine.renderer,
  bloomPass: engine.bloomPass,
});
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

let sceneHandle = null;
let lastPromptState = { hoveredDoor: null, swingInRange: false, promptText: null };

const LAYER_COLLECTION_MAP = {
  roof: COLLECTIONS.roofMain,
  secondFloor: COLLECTIONS.secondFloor,
  forest: COLLECTIONS.forest,
};

function applySceneVisibility() {
  if (!sceneHandle) return;
  const { visibility } = store.getState();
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

function applyMood(moodKey) {
  const cfg = MOOD_PRESETS[moodKey];
  if (!cfg) return;
  store.setMood(moodKey);
  environment.applyMood(moodKey);
  materialEffects.applyMoodMaterials(moodKey, cfg, store.getState().clayMode);
  engine.refreshShadows();
}

function setNavMode(mode) {
  store.setNavMode(mode);
  livingWorld.setBoatCruiseActive(false);

  if (mode === 'walk') {
    engine.orbit.enabled = false;
    applySceneVisibility();
    walkController.resetToSpawn();
  } else {
    walkController.setSwinging(false);
    engine.unlockPointer();
    engine.orbit.enabled = true;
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

engine.orbit.addEventListener('start', () => {
  if (livingWorld.isBoatCruiseActive()) {
    livingWorld.setBoatCruiseActive(false);
  }
});

const hud = createHudController({
  store,
  canvas,
  isPointerLocked: engine.isPointerLocked,
  unlockPointer: engine.unlockPointer,
  requestPointerLock: engine.requestPointerLock,
  onWalkLookDelta: (dx, dy) => engine.applyLookDelta(dx, dy, 0.0032),
  onWalkPrimaryClick: toggleHoveredDoor,
  onInteractKey: () => {
    if (!toggleHoveredDoor() && (walkController.getIsSwinging() || lastPromptState.swingInRange)) {
      walkController.toggleSwingRide(livingWorld.getSwingPivot());
    }
  },
  onSpacePressedInWalk: () => {
    if (walkController.getIsSwinging()) {
      walkController.toggleSwingRide(livingWorld.getSwingPivot());
    }
  },
  onMoodChange: applyMood,
  onBookmarkSelect: jumpToBookmark,
  onNavModeChange: setNavMode,
  onLayerToggle: (layer, visible) => {
    store.setLayerVisibility(layer, visible);
    applySceneVisibility();
  },
  onClayToggle: (enabled) => {
    store.setClayMode(enabled);
    materialEffects.setClayMode(enabled, store.getState().mood);
  },
  onAudioToggle: (enabled) => {
    store.setAudioEnabled(enabled);
    audioEngine.setEnabled(enabled);
  },
});

loadDreamHouseScene({
  scene: engine.scene,
  materialEffects,
  doorSystem,
  onProgress: (pct) => store.setLoading({ progress: pct, label: `${pct}%` }),
})
  .then((loaded) => {
    sceneHandle = loaded;
    livingWorld.setEntities({
      swingPivot: loaded.swingPivot,
      boatRoot: loaded.boatRoot,
      flameMeshes: loaded.flameMeshes,
    });
    store.setLoading({ label: '正在构建游戏级物理碰撞网格…' });
    setTimeout(() => {
      walkController.buildOctree(loaded.colliderGroup);
      applyMood('afternoon');
      store.setLoading({ visible: false, progress: 100, label: '100%' });
      store.setStatus('加载完成 · v9 东西厢平顶大露台(254.6m²) + 2F主卧隔音套房 + 全平客厅与平整门窗');
    }, 60);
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
  const { navMode, mood } = store.getState();

  engine.updateCameraAnimation(dt);
  doorSystem.update(dt, engine.refreshShadows);
  livingWorld.update(dt, elapsed, {
    navMode,
    isSwinging: walkController.getIsSwinging(),
    hasCameraAnim: engine.hasCameraAnimation(),
    prefersReducedMotion,
  });
  environment.update(dt, elapsed, prefersReducedMotion);
  audioEngine.update(engine.camera.position, elapsed, mood);

  if (navMode === 'orbit') {
    engine.orbit.update();
  } else {
    walkController.update(dt, hud.getMoveKeys(), {
      swingPivot: livingWorld.getSwingPivot(),
      prefersReducedMotion,
    });
    lastPromptState = walkController.evaluatePrompt(livingWorld.getSwingPivot());
    hud.setWalkPrompt(lastPromptState.promptText);
  }

  materialEffects.updateWater(dt, prefersReducedMotion);
  engine.render();
}

animate();
