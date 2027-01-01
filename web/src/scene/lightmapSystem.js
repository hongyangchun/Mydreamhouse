import * as THREE from 'three';
import { injectLightmapShader } from './lightmapShader.js';

export const DEFAULT_LIGHTMAP_BASE_URL = '/textures/lightmaps/';
export const DEFAULT_LIGHTMAP_MANIFEST_URL = `${DEFAULT_LIGHTMAP_BASE_URL}manifest.json`;

export const CUTAWAY_ATTENUATION = Object.freeze({ full: 1.0, open: 0.35 });

export const LIGHTMAP_PHYSICAL_CONFIG = Object.freeze({
  irradiancePiScale: Math.PI,
  interiorWeight: 1.0,
  exteriorWeight: 1.0,
  iblDampenFactor: 1.0,
  specularIblScale: Object.freeze({ interior: 0.25, exterior: 0.60 }),
  interiorBounceTint: Object.freeze([1.0, 1.0, 1.0]),
  dayBoost: Object.freeze({ morning: 0.82, afternoon: 0.82, sunset: 0.75, night: 0.70 }),
  twilightBoost: Object.freeze({ morning: 0.70, afternoon: 0.70, sunset: 0.72, night: 0.62 }),
  nightExtScale: Object.freeze({ morning: 1.0, afternoon: 1.0, sunset: 0.80, night: 0.48 }),
});

const TIME_OF_DAY_LIGHTMAP_MIX = Object.freeze({
  afternoon: 0.0,
  morning: 0.18,
  sunset: 0.78,
  night: 1.0,
});

const INTERIOR_ATLAS_DEFAULTS = new Set(['lm_arch_1f', 'lm_arch_2f', 'lm_interior_1f']);

export function resolveLightmapMix(timeOfDay = 'afternoon') {
  return TIME_OF_DAY_LIGHTMAP_MIX[timeOfDay] ?? 0.0;
}

export function resolveCutawayAttenuation({ roof = true, secondFloor = true } = {}) {
  return roof && secondFloor ? CUTAWAY_ATTENUATION.full : CUTAWAY_ATTENUATION.open;
}

export function resolveLightmapIrradianceParams(timeOfDay = 'afternoon') {
  const tod = TIME_OF_DAY_LIGHTMAP_MIX[timeOfDay] !== undefined ? timeOfDay : 'afternoon';
  return {
    mix: TIME_OF_DAY_LIGHTMAP_MIX[tod],
    dayBoost: LIGHTMAP_PHYSICAL_CONFIG.dayBoost[tod],
    twilightBoost: LIGHTMAP_PHYSICAL_CONFIG.twilightBoost[tod],
    nightExtScale: LIGHTMAP_PHYSICAL_CONFIG.nightExtScale[tod],
    irradiancePiScale: LIGHTMAP_PHYSICAL_CONFIG.irradiancePiScale,
  };
}

export function resolveMeshLightmapAtlas(mesh) {
  if (!mesh?.geometry?.attributes?.uv1) return '';
  const atlas =
    mesh.userData?.lightmap_atlas ||
    mesh.geometry?.userData?.lightmap_atlas ||
    mesh.parent?.userData?.lightmap_atlas ||
    '';
  return typeof atlas === 'string' ? atlas : '';
}

export function buildLightmapCacheKey(atlasId, isInterior = true) {
  return `lm-dual-v2:${atlasId}:${isInterior ? 1 : 0}`;
}

export function configureLightmapTexture(tex) {
  if (!tex) return tex;
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.channel = 1;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

function createPlaceholderTexture() {
  const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat);
  return configureLightmapTexture(tex);
}

/**
 * Manage dual-preset (`day` + lazy `twilight`) Cycles baked indirect GI lightmaps.
 * Only `day` atlases are fetched for the default afternoon view; `twilight` atlases
 * load on demand when switching to sunset or night so first-paint transfer stays minimal.
 */
export function createLightmapSystem({
  manifestUrl = DEFAULT_LIGHTMAP_MANIFEST_URL,
  baseUrl = DEFAULT_LIGHTMAP_BASE_URL,
  textureLoader = null,
  fetchImpl = null,
} = {}) {
  const loader = textureLoader || new THREE.TextureLoader();
  const placeholderTex = createPlaceholderTexture();
  const atlasStates = new Map();
  const atlasMaterialCache = new Map();
  const boundMaterials = new Set();

  const initial = resolveLightmapIrradianceParams('afternoon');
  const globalUniforms = {
    uLmMix: { value: initial.mix },
    uLmCutawayScale: { value: CUTAWAY_ATTENUATION.full },
    uLmGlobalEnabled: { value: 1.0 },
    uLmNightExtScale: { value: initial.nightExtScale },
    uLmDayBoost: { value: initial.dayBoost },
    uLmTwilightBoost: { value: initial.twilightBoost },
    uLmPiScale: { value: LIGHTMAP_PHYSICAL_CONFIG.irradiancePiScale },
    uLmInteriorWeight: { value: LIGHTMAP_PHYSICAL_CONFIG.interiorWeight },
    uLmExteriorWeight: { value: LIGHTMAP_PHYSICAL_CONFIG.exteriorWeight },
    uLmIblDampen: { value: LIGHTMAP_PHYSICAL_CONFIG.iblDampenFactor },
    uLmSpecularIblScale: { value: LIGHTMAP_PHYSICAL_CONFIG.specularIblScale.interior },
    uLmSpecularIblScaleExt: { value: LIGHTMAP_PHYSICAL_CONFIG.specularIblScale.exterior },
    uLmInteriorBounceTint: { value: new THREE.Vector3(...LIGHTMAP_PHYSICAL_CONFIG.interiorBounceTint) },
  };

  function getOrCreateAtlasState(atlasId) {
    if (atlasStates.has(atlasId)) return atlasStates.get(atlasId);
    const isInterior = INTERIOR_ATLAS_DEFAULTS.has(atlasId);
    const state = {
      atlasId,
      isInterior,
      dayLoaded: false,
      twilightLoaded: false,
      loaded: false,
      dayTex: placeholderTex,
      twilightTex: placeholderTex,
      materials: new Set(),
      uniforms: {
        uLmDayMap: { value: placeholderTex },
        uLmTwilightMap: { value: placeholderTex },
        uLmDayScale: { value: 1.0 },
        uLmTwilightScale: { value: 1.0 },
        uLmAtlasLoaded: { value: 0.0 },
        uLmIsInterior: { value: isInterior ? 1.0 : 0.0 },
      },
    };
    atlasStates.set(atlasId, state);
    return state;
  }

  function getAtlasMaterial(baseMat, atlasId) {
    if (!baseMat || !atlasId) return baseMat;
    const key = `${baseMat.uuid}::${atlasId}`;
    if (atlasMaterialCache.has(key)) return atlasMaterialCache.get(key);
    const cloned = baseMat.clone();
    cloned.name = baseMat.name;
    cloned.userData = { ...baseMat.userData, lightmapAtlas: atlasId };
    delete cloned.userData.__surfaceEnhanced;
    delete cloned.userData.__lightmapAttached;
    atlasMaterialCache.set(key, cloned);
    return cloned;
  }

  function attachLightmapShader(material, atlasId) {
    if (!material || !atlasId || material.userData?.__lightmapAttached) return null;
    const state = getOrCreateAtlasState(atlasId);
    const cacheKey = buildLightmapCacheKey(atlasId, state.isInterior);

    material.lightMap = state.dayTex;
    material.lightMapIntensity = 0.0;
    state.materials.add(material);
    boundMaterials.add(material);

    const prevCompile = material.onBeforeCompile;
    const hasCustomKey =
      typeof material.customProgramCacheKey === 'function' &&
      material.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey;
    const prevCacheKey = hasCustomKey ? material.customProgramCacheKey : null;

    material.userData = { ...material.userData, __lightmapAttached: true, lightmapAtlas: atlasId };
    material.customProgramCacheKey = () => {
      const base = prevCacheKey ? prevCacheKey.call(material) : '';
      return base ? `${base}|${cacheKey}` : cacheKey;
    };

    material.onBeforeCompile = (shader, renderer) => {
      if (typeof prevCompile === 'function') prevCompile.call(material, shader, renderer);
      injectLightmapShader(shader, { ...globalUniforms, ...state.uniforms });
    };

    material.needsUpdate = true;
    return { atlasId, cacheKey };
  }

  function loadTextureAsync(url) {
    return new Promise((resolve, reject) => {
      loader.load(
        url,
        (tex) => resolve(configureLightmapTexture(tex)),
        undefined,
        (err) => reject(err || new Error(`Failed to load lightmap: ${url}`))
      );
    });
  }

  let manifestPromise = null;
  function fetchManifest() {
    if (manifestPromise) return manifestPromise;
    manifestPromise = (async () => {
      const doFetch = fetchImpl || (typeof fetch === 'function' ? fetch : null);
      if (!doFetch) return null;
      try {
        const res = await doFetch(manifestUrl);
        if (!res?.ok) throw new Error(`HTTP ${res?.status}`);
        const data = await res.json();
        return data?.atlases && typeof data.atlases === 'object' ? data : null;
      } catch (err) {
        console.warn('[Lightmap] Manifest unavailable; using real-time IBL fallback:', err?.message || err);
        return null;
      }
    })();
    return manifestPromise;
  }

  const presetPromises = new Map();
  function loadPreset(preset = 'day') {
    if (presetPromises.has(preset)) return presetPromises.get(preset);
    const promise = (async () => {
      const manifest = await fetchManifest();
      if (!manifest) return { loaded: 0, failed: 1 };
      let loaded = 0;
      let failed = 0;
      await Promise.all(
        Object.entries(manifest.atlases).map(async ([atlasId, cfg]) => {
          const entry = cfg?.[preset];
          if (!entry?.file) return;
          const state = getOrCreateAtlasState(atlasId);
          if (typeof cfg.interior === 'boolean') {
            state.isInterior = cfg.interior;
            state.uniforms.uLmIsInterior.value = cfg.interior ? 1.0 : 0.0;
          }
          try {
            const tex = await loadTextureAsync(`${baseUrl}${entry.file}`);
            const maxLum = Number(entry.maxLuminance) || 1.0;
            if (preset === 'day') {
              state.dayTex = tex;
              state.dayLoaded = true;
              state.uniforms.uLmDayMap.value = tex;
              state.uniforms.uLmDayScale.value = maxLum;
              if (!state.twilightLoaded) {
                state.uniforms.uLmTwilightMap.value = tex;
                state.uniforms.uLmTwilightScale.value = maxLum;
              }
              state.materials.forEach((mat) => { mat.lightMap = tex; });
            } else {
              state.twilightTex = tex;
              state.twilightLoaded = true;
              state.uniforms.uLmTwilightMap.value = tex;
              state.uniforms.uLmTwilightScale.value = maxLum;
            }
            state.loaded = state.dayLoaded || state.twilightLoaded;
            state.uniforms.uLmAtlasLoaded.value = 1.0;
            loaded += 1;
          } catch (err) {
            failed += 1;
            console.warn(`[Lightmap] Failed to load ${preset} atlas "${atlasId}":`, err?.message || err);
          }
        })
      );
      return { loaded, failed };
    })();
    presetPromises.set(preset, promise);
    return promise;
  }

  async function loadAll() {
    const [dayRes, twRes] = await Promise.all([loadPreset('day'), loadPreset('twilight')]);
    if (dayRes.loaded === 0 && twRes.loaded === 0) return { loaded: 0, failed: Math.max(dayRes.failed, twRes.failed) };
    return { loaded: Math.min(dayRes.loaded, twRes.loaded), failed: dayRes.failed + twRes.failed };
  }

  function applyAtmosphere(atmoCfg = {}) {
    const params = resolveLightmapIrradianceParams(atmoCfg.timeOfDay || 'afternoon');
    globalUniforms.uLmMix.value = params.mix;
    globalUniforms.uLmDayBoost.value = params.dayBoost;
    globalUniforms.uLmTwilightBoost.value = params.twilightBoost;
    globalUniforms.uLmNightExtScale.value = params.nightExtScale;
    if (params.mix > 0.01 && manifestPromise) loadPreset('twilight');
  }

  function dispose() {
    atlasStates.forEach((st) => {
      if (st.dayTex && st.dayTex !== placeholderTex) st.dayTex.dispose?.();
      if (st.twilightTex && st.twilightTex !== placeholderTex) st.twilightTex.dispose?.();
    });
    placeholderTex.dispose();
  }

  return {
    globalUniforms,
    atlasStates,
    boundMaterials,
    resolveMeshLightmapAtlas,
    getAtlasMaterial,
    attachLightmapShader,
    loadPreset,
    loadAll,
    applyAtmosphere,
    setCutawayState: (visibility) => {
      globalUniforms.uLmCutawayScale.value = resolveCutawayAttenuation(visibility);
    },
    setEnabled: (enabled) => {
      globalUniforms.uLmGlobalEnabled.value = enabled ? 1.0 : 0.0;
    },
    dispose,
  };
}
