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
  refreshShadows: engine.refreshShadows,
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
let camAnim = null;
let lastPromptState = { hoveredDoor: null, swingInRange: false, promptText: null };

const LAYER_COLLECTION_MAP = {
  roof: COLLECTIONS.roofMain,
  secondFloor: COLLECTIONS.secondFloor,
  forest: COLLECTIONS.forest,
};

function syncCollectionVisibility(layer, visible) {
  store.setLayerVisibility(layer, visible);
  if (sceneHandle) {
    sceneHandle.setCollectionVisible(LAYER_COLLECTION_MAP[layer], visible);
    engine.refreshShadows();
  }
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
    if (sceneHandle) {
      sceneHandle.setCollectionVisible(COLLECTIONS.roofMain, true);
      sceneHandle.setCollectionVisible(COLLECTIONS.secondFloor, true);
      engine.refreshShadows();
    }
    walkController.resetToSpawn();
  } else {
    walkController.setSwinging(false);
    if (engine.pointerLock.isLocked) engine.pointerLock.unlock();
    engine.orbit.enabled = true;
    const lookDir = new THREE.Vector3(0, 0, -1).applyQuaternion(engine.camera.quaternion);
    engine.orbit.target.copy(engine.camera.position).addScaledVector(lookDir, 6.0);
    engine.orbit.update();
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

  if (sceneHandle) {
    sceneHandle.setCollectionVisible(COLLECTIONS.roofMain, bm.roof);
    sceneHandle.setCollectionVisible(COLLECTIONS.secondFloor, bm.sec);
    engine.refreshShadows();
  }

  const endPos = new THREE.Vector3(...bm.pos);
  const endTarget = new THREE.Vector3(...bm.target);
  if (prefersReducedMotion && !bm.cruise) {
    engine.camera.position.copy(endPos);
    engine.orbit.target.copy(endTarget);
    engine.orbit.update();
  } else {
    camAnim = {
      startPos: engine.camera.position.clone(),
      endPos,
      startTarget: engine.orbit.target.clone(),
      endTarget,
      t: 0,
      duration: 0.9,
    };
  }
}

engine.orbit.addEventListener('start', () => {
  if (livingWorld.isBoatCruiseActive()) {
    livingWorld.setBoatCruiseActive(false);
  }
});

const lookEuler = new THREE.Euler(0, 0, 0, 'YXZ');

const hud = createHudController({
  store,
  canvas,
  isPointerLocked: () => engine.pointerLock.isLocked,
  unlockPointer: () => engine.pointerLock.unlock(),
  requestPointerLock: (onRejected) => {
    if (!engine.renderer.domElement.requestPointerLock) return;
    try {
      const res = engine.renderer.domElement.requestPointerLock();
      if (res && typeof res.catch === 'function') {
        res.catch(onRejected);
      }
    } catch {
      onRejected();
    }
  },
  onWalkLookDelta: (dx, dy) => {
    lookEuler.setFromQuaternion(engine.camera.quaternion);
    lookEuler.y -= dx * 0.0032;
    lookEuler.x = Math.max(-Math.PI * 0.44, Math.min(Math.PI * 0.44, lookEuler.x - dy * 0.0032));
    engine.camera.quaternion.setFromEuler(lookEuler);
  },
  onWalkPrimaryClick: () => {
    if (lastPromptState.hoveredDoor) {
      const res = doorSystem.toggleDoor(lastPromptState.hoveredDoor);
      if (res) store.setStatus(res.message);
    }
  },
  onInteractKey: () => {
    if (lastPromptState.hoveredDoor) {
      const res = doorSystem.toggleDoor(lastPromptState.hoveredDoor);
      if (res) store.setStatus(res.message);
    } else if (walkController.getIsSwinging() || lastPromptState.swingInRange) {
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
  onLayerToggle: syncCollectionVisibility,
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
      engine.refreshShadows();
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

  if (camAnim) {
    camAnim.t += dt / camAnim.duration;
    const u = Math.min(1, camAnim.t);
    const ease = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
    engine.camera.position.lerpVectors(camAnim.startPos, camAnim.endPos, ease);
    engine.orbit.target.lerpVectors(camAnim.startTarget, camAnim.endTarget, ease);
    if (u >= 1) camAnim = null;
  }

  doorSystem.update(dt, engine.refreshShadows);
  livingWorld.update(dt, elapsed, {
    navMode,
    isSwinging: walkController.getIsSwinging(),
    hasCameraAnim: Boolean(camAnim),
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
