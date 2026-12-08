import * as THREE from 'three';

export const DEFAULT_LIGHTMAP_BASE_URL = '/textures/lightmaps/';
export const DEFAULT_LIGHTMAP_MANIFEST_URL = `${DEFAULT_LIGHTMAP_BASE_URL}manifest.json`;

export const CUTAWAY_ATTENUATION = Object.freeze({
  full: 1.0,
  open: 0.35,
});

const TIME_OF_DAY_LIGHTMAP_MIX = Object.freeze({
  afternoon: 0.0,
  morning: 0.18,
  sunset: 0.78,
  night: 1.0,
});

const INTERIOR_ATLAS_DEFAULTS = new Set(['lm_arch_1f', 'lm_arch_2f', 'lm_interior_1f']);

/**
 * Pure helper mapping time-of-day preset -> [0..1] blend between `day` (0) and `twilight` (1).
 */
export function resolveLightmapMix(timeOfDay = 'afternoon') {
  return TIME_OF_DAY_LIGHTMAP_MIX[timeOfDay] ?? 0.0;
}

/**
 * Pure helper computing interior lightmap attenuation when Cutaway hides Roof or 2F.
 */
export function resolveCutawayAttenuation({ roof = true, secondFloor = true } = {}) {
  return roof && secondFloor ? CUTAWAY_ATTENUATION.full : CUTAWAY_ATTENUATION.open;
}

/**
 * Resolve a mesh's lightmap atlas ID (only valid if the geometry carries `uv1` / `TEXCOORD_1`).
 */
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
  return `lm-dual-v1:${atlasId}:${isInterior ? 1 : 0}`;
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
  const data = new Uint8Array([255, 255, 255, 255]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  configureLightmapTexture(tex);
  return tex;
}

/**
 * Manage dual-preset (`day` + `twilight`) Cycles baked indirect GI lightmaps:
 * - Per-(baseMaterial, atlasId) material cloning so shared materials across atlases stay isolated
 * - Chained `onBeforeCompile` + `customProgramCacheKey` preserving macroNoise/wetStone/heightFog
 * - `flipY = false` + `SRGBColorSpace` + `uv1` (`channel = 1`) glTF TEXCOORD_1 compliance
 * - Smooth `uLmMix` time-of-day crossfade & Cutaway mode attenuation (`1.0 -> 0.35`)
 * - Graceful degradation if manifest or any WebP atlas fails to load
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

  const globalUniforms = {
    uLmMix: { value: 0.0 },
    uLmCutawayScale: { value: CUTAWAY_ATTENUATION.full },
    uLmGlobalEnabled: { value: 1.0 },
    uLmNightExtScale: { value: 1.0 },
    uLmExposureBoost: { value: 1.35 },
  };

  function getOrCreateAtlasState(atlasId) {
    if (atlasStates.has(atlasId)) return atlasStates.get(atlasId);
    const isInterior = INTERIOR_ATLAS_DEFAULTS.has(atlasId);
    const state = {
      atlasId,
      isInterior,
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

      Object.assign(shader.uniforms, globalUniforms, state.uniforms);

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <lightmap_pars_fragment>',
          `#include <lightmap_pars_fragment>
          uniform sampler2D uLmDayMap;
          uniform sampler2D uLmTwilightMap;
          uniform float uLmDayScale;
          uniform float uLmTwilightScale;
          uniform float uLmAtlasLoaded;
          uniform float uLmIsInterior;
          uniform float uLmMix;
          uniform float uLmCutawayScale;
          uniform float uLmGlobalEnabled;
          uniform float uLmNightExtScale;
          uniform float uLmExposureBoost;`
        )
        .replace(
          '#include <lights_fragment_maps>',
          `#include <lights_fragment_maps>
          #if defined( USE_LIGHTMAP ) && defined( RE_IndirectDiffuse )
            if ( uLmAtlasLoaded > 0.5 && uLmGlobalEnabled > 0.5 ) {
              vec3 _lmDay = texture2D( uLmDayMap, vLightMapUv ).rgb * uLmDayScale;
              vec3 _lmTwi = texture2D( uLmTwilightMap, vLightMapUv ).rgb * uLmTwilightScale;
              vec3 _lmGI = mix( _lmDay, _lmTwi, uLmMix );
              _lmGI *= mix( uLmNightExtScale, 1.0, uLmIsInterior );
              float _lmCut = mix( 1.0, uLmCutawayScale, uLmIsInterior );
              float _lmW = mix( 0.44, 0.78, uLmIsInterior ) * _lmCut;
              irradiance = irradiance * ( 1.0 - _lmW ) + _lmGI * ( _lmW * uLmExposureBoost );
              iblIrradiance *= ( 1.0 - _lmW * 0.82 );
            }
          #endif`
        );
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

  let loadPromise = null;
  async function loadAll() {
    if (loadPromise) return loadPromise;
    loadPromise = (async () => {
      const doFetch = fetchImpl || (typeof fetch === 'function' ? fetch : null);
      if (!doFetch) return { loaded: 0, failed: 0 };
      let manifest;
      try {
        const res = await doFetch(manifestUrl);
        if (!res?.ok) throw new Error(`HTTP ${res?.status}`);
        manifest = await res.json();
      } catch (err) {
        console.warn('[Lightmap] Manifest unavailable; using real-time IBL + N8AO fallback:', err?.message || err);
        return { loaded: 0, failed: 1 };
      }
      const atlases = manifest?.atlases;
      if (!atlases || typeof atlases !== 'object') return { loaded: 0, failed: 1 };

      let loaded = 0;
      let failed = 0;
      await Promise.all(
        Object.entries(atlases).map(async ([atlasId, cfg]) => {
          if (!cfg?.day?.file || !cfg?.twilight?.file) return;
          const state = getOrCreateAtlasState(atlasId);
          if (typeof cfg.interior === 'boolean') {
            state.isInterior = cfg.interior;
            state.uniforms.uLmIsInterior.value = cfg.interior ? 1.0 : 0.0;
          }
          try {
            const [dayTex, twilightTex] = await Promise.all([
              loadTextureAsync(`${baseUrl}${cfg.day.file}`),
              loadTextureAsync(`${baseUrl}${cfg.twilight.file}`),
            ]);
            state.dayTex = dayTex;
            state.twilightTex = twilightTex;
            state.loaded = true;
            state.uniforms.uLmDayMap.value = dayTex;
            state.uniforms.uLmTwilightMap.value = twilightTex;
            state.uniforms.uLmDayScale.value = Number(cfg.day.maxLuminance) || 1.0;
            state.uniforms.uLmTwilightScale.value = Number(cfg.twilight.maxLuminance) || 1.0;
            state.uniforms.uLmAtlasLoaded.value = 1.0;
            state.materials.forEach((mat) => {
              mat.lightMap = dayTex;
            });
            loaded += 1;
          } catch (err) {
            failed += 1;
            console.warn(`[Lightmap] Failed to load atlas "${atlasId}", degrading gracefully:`, err?.message || err);
          }
        })
      );
      return { loaded, failed };
    })();
    return loadPromise;
  }

  function applyAtmosphere(atmoCfg = {}) {
    const tod = atmoCfg.timeOfDay || 'afternoon';
    globalUniforms.uLmMix.value = resolveLightmapMix(tod);
    globalUniforms.uLmNightExtScale.value = tod === 'night' ? 0.35 : tod === 'sunset' ? 0.72 : 1.0;
    globalUniforms.uLmExposureBoost.value = tod === 'night' ? 1.25 : 1.35;
  }

  function setCutawayState(visibility) {
    globalUniforms.uLmCutawayScale.value = resolveCutawayAttenuation(visibility);
  }

  function setEnabled(enabled) {
    globalUniforms.uLmGlobalEnabled.value = enabled ? 1.0 : 0.0;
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
    loadAll,
    applyAtmosphere,
    setCutawayState,
    setEnabled,
    dispose,
  };
}
