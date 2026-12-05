import { CUTAWAY_STAGES } from '../config/presets.js';

/**
 * Install the headless promo automation bridge (`window.__PROMO__`) when `?promo=1` is set.
 * Hides interactive HUD overlays and OrbitControls limits so cinema cameras render freely.
 */
export function installPromoBridge({
  engine,
  store,
  livingWorld,
  environment,
  doorSystem,
  materialEffects,
  getSceneHandle,
  getActiveAtmosphere,
  applyAtmoChange,
  applyCurrentAtmosphere,
  applyEstateStyle,
  applySceneVisibility,
}) {
  engine.orbit.enableDamping = false;
  engine.orbit.enabled = false;
  for (const id of ['hud-dock', 'brand-reset-btn', 'status-announce', 'door-prompt', 'fps-crosshair']) {
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
  }

  window.__PROMO__ = {
    isReady: () => Boolean(getSceneHandle()) && !store.getState().loading.visible,
    setMood: applyAtmoChange(store.setMood),
    setSeason: applyAtmoChange(store.setSeason),
    setWeather: applyAtmoChange(store.setWeather),
    setTimeOfDay: applyAtmoChange(store.setTimeOfDay),
    setAtmosphere: ({ season, weather, timeOfDay } = {}) => {
      if (season) store.setSeason(season);
      if (weather) store.setWeather(weather);
      if (timeOfDay) store.setTimeOfDay(timeOfDay);
      applyCurrentAtmosphere();
    },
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
      materialEffects.setClayMode(enabled, getActiveAtmosphere());
    },
    setDoor: (doorName, isOpen, instant = false) => {
      if (doorSystem.setDoorState(doorName, isOpen, instant) && instant) {
        engine.refreshShadows();
      }
    },
    resetDoors: () => {
      doorSystem.resetDoors();
      engine.refreshShadows();
    },
    setCamera: (pos, target, fov) => {
      engine.camera.position.set(...pos);
      engine.orbit.target.set(...target);
      if (fov && Math.abs(engine.camera.fov - fov) > 1e-4) {
        engine.camera.fov = fov;
        engine.camera.updateProjectionMatrix();
      }
      engine.camera.lookAt(...target);
    },
    stepAndRender: (dt, elapsed) => {
      const { navMode } = store.getState();
      doorSystem.update(dt, engine.refreshShadows);
      livingWorld.update(dt, elapsed, { navMode, hasCameraAnim: false, prefersReducedMotion: false });
      environment.update(dt, elapsed, false);
      materialEffects.updateWater(dt, false);
      engine.render();
    },
    renderOnly: () => {
      engine.render();
    },
  };
}
