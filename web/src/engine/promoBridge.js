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
  applyCurrentAtmosphere,
  applyEstateStyle,
  applySceneVisibility,
}) {
  engine.orbit.enableDamping = false;
  engine.orbit.enabled = false;
  for (const id of ['hud-dock', 'brand-reset-btn', 'status-announce', 'door-prompt', 'fps-crosshair', 'gesture-hint']) {
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
  }

  window.__PROMO__ = {
    isReady: () => Boolean(getSceneHandle()) && !store.getState().loading.visible,
    setAtmosphere: (atmo = {}) => {
      store.setAtmosphere(atmo);
      applyCurrentAtmosphere();
    },
    setStyle: (styleKey) => applyEstateStyle(styleKey),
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
    // Diagnostic overrides for same-pose A/B captures (N8AO intensity, display-look contrast, vignette, lightmaps).
    setPostDiag: (diag = {}) => {
      const post = engine.post || {};
      if (typeof diag.aoIntensity === 'number' && post.n8aoPass) post.n8aoPass.configuration.intensity = diag.aoIntensity;
      if (typeof diag.lookContrast === 'number' && post.displayLookPass) post.displayLookPass.uniforms.uContrast.value = diag.lookContrast;
      if (typeof diag.vignette === 'number' && post.filmicGradePass) post.filmicGradePass.uniforms.uVignetteIntensity.value = diag.vignette;
      if (typeof diag.lightmaps === 'boolean') materialEffects.lightmapSystem.setEnabled(diag.lightmaps);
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
    renderOnly: () => engine.render(),
    getDecorationReport: () => getSceneHandle()?.decorationReport || null,
    getPerfStats: () => {
      let visibleMeshes = 0;
      let mergedBatches = 0;
      let triangles = 0;
      engine.scene.traverse((o) => {
        if (!o.isMesh || !o.visible || !o.geometry) return;
        visibleMeshes += 1;
        if (o.name.startsWith('Merged_')) mergedBatches += 1;
        const g = o.geometry;
        const count = o.isInstancedMesh ? o.count : 1;
        const tris = g.index ? g.index.count / 3 : (g.attributes.position?.count || 0) / 3;
        triangles += Math.round(tris * count);
      });
      return {
        visibleMeshes,
        mergedBatches,
        triangles,
        geometries: engine.renderer.info.memory.geometries,
        textures: engine.renderer.info.memory.textures,
      };
    },
  };
}
