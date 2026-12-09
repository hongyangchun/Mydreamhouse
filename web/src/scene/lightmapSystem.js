import * as THREE from 'three';

export const DEFAULT_LIGHTMAP_BASE_URL = '/textures/lightmaps/';
export const DEFAULT_LIGHTMAP_MANIFEST_URL = `${DEFAULT_LIGHTMAP_BASE_URL}manifest.json`;

export const CUTAWAY_ATTENUATION = Object.freeze({ full: 1.0, open: 0.35 });

/**
 * Physical irradiance calibration matching Three.js `getIBLIrradiance()` (`PI * envMapColor`)
 * and `BRDF_Lambert` (`RECIPROCAL_PI`): Cycles `DIFFUSE INDIRECT` bakes cosine-weighted
 * radiance `E / PI`, so multiplying by `PI` restores exact physical irradiance parity.
 */
export const LIGHTMAP_PHYSICAL_CONFIG = Object.freeze({
  irradiancePiScale: Math.PI,
  interiorWeight: 0.72,
  exteriorWeight: 0.42,
  iblDampenFactor: 0.80,
  dayBoost: Object.freeze({ morning: 1.15, afternoon: 1.22, sunset: 1.10, night: 0.85 }),
  twilightBoost: Object.freeze({ morning: 1.15, afternoon: 1.15, sunset: 1.85, night: 2.05 }),
  nightExtScale: Object.freeze({ morning: 1.0, afternoon: 1.0, sunset: 0.82, night: 0.48 }),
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
 * Manage dual-preset (`day` + `twilight`) Cycles baked indirect GI lightmaps:
 * - Per-(baseMaterial, atlasId) cloning so shared materials across atlases stay isolated
 * - Chained `onBeforeCompile` + `customProgramCacheKey` preserving macroNoise/wetStone/heightFog
 * - `PI`-scaled physical irradiance parity with Three.js `getIBLIrradiance()` / `BRDF_Lambert`
 * - `flipY = false` + `SRGBColorSpace` + `uv1` (`channel = 1`) glTF TEXCOORD_1 compliance
 * - Smooth `uLmMix` time-of-day crossfade, Cutaway attenuation (`1.0 -> 0.35`), and safe fallback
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
          uniform sampler2D uLmDayMap; uniform sampler2D uLmTwilightMap;
          uniform float uLmDayScale; uniform float uLmTwilightScale;
          uniform float uLmAtlasLoaded; uniform float uLmIsInterior;
          uniform float uLmMix; uniform float uLmCutawayScale; uniform float uLmGlobalEnabled;
          uniform float uLmNightExtScale; uniform float uLmDayBoost; uniform float uLmTwilightBoost;
          uniform float uLmPiScale; uniform float uLmInteriorWeight; uniform float uLmExteriorWeight;
          uniform float uLmIblDampen;`
        )
        .replace(
          '#include <lights_fragment_maps>',
          `#include <lights_fragment_maps>
          #if defined( USE_LIGHTMAP ) && defined( RE_IndirectDiffuse )
            if ( uLmAtlasLoaded > 0.5 && uLmGlobalEnabled > 0.5 ) {
              vec3 _lmDay = texture2D( uLmDayMap, vLightMapUv ).rgb * ( uLmDayScale * uLmDayBoost );
              vec3 _lmTwi = texture2D( uLmTwilightMap, vLightMapUv ).rgb * ( uLmTwilightScale * uLmTwilightBoost );
              vec3 _lmGI = mix( _lmDay, _lmTwi, uLmMix );
              _lmGI *= mix( uLmNightExtScale, 1.0, uLmIsInterior );
              vec3 _lmIrradiance = _lmGI * uLmPiScale;
              float _lmCut = mix( 1.0, uLmCutawayScale, uLmIsInterior );
              float _lmW = mix( uLmExteriorWeight, uLmInteriorWeight, uLmIsInterior ) * _lmCut;
              irradiance = irradiance * ( 1.0 - _lmW ) + _lmIrradiance * _lmW;
              iblIrradiance *= ( 1.0 - _lmW * uLmIblDampen );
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
    const params = resolveLightmapIrradianceParams(atmoCfg.timeOfDay || 'afternoon');
    globalUniforms.uLmMix.value = params.mix;
    globalUniforms.uLmDayBoost.value = params.dayBoost;
    globalUniforms.uLmTwilightBoost.value = params.twilightBoost;
    globalUniforms.uLmNightExtScale.value = params.nightExtScale;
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
    setCutawayState: (visibility) => {
      globalUniforms.uLmCutawayScale.value = resolveCutawayAttenuation(visibility);
    },
    setEnabled: (enabled) => {
      globalUniforms.uLmGlobalEnabled.value = enabled ? 1.0 : 0.0;
    },
    dispose,
  };
}
