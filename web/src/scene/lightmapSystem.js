import * as THREE from 'three';
import { injectLightmapShader } from './lightmapShader.js';

export const DEFAULT_LIGHTMAP_BASE_URL = '/textures/lightmaps/';
export const DEFAULT_LIGHTMAP_MANIFEST_URL = `${DEFAULT_LIGHTMAP_BASE_URL}manifest.json`;

export const CUTAWAY_ATTENUATION = Object.freeze({ full: 1.0, open: 0.35 });

/**
 * Physical irradiance calibration matching Three.js `getIBLIrradiance()` (`PI * envMapColor`)
 * and `BRDF_Lambert` (`RECIPROCAL_PI`): Cycles `DIFFUSE INDIRECT` bakes cosine-weighted
 * radiance `E / PI`, so multiplying by `PI` restores exact physical irradiance parity.
 *
 * Sunfall S2 calibration (Blender same-pose baseline, renders/sunfall_phase2a/README.md):
 * - `interiorWeight` 0.72 -> 0.90: the residual `(1 - W)` share of the unoccluded HemisphereLight /
 *   IBL was 64-86% of interior energy in linear light (AgX hid it in display space).
 * - `dayBoost` / `twilightBoost`: the bakes use neutral-white albedo with the forest hidden, so
 *   baked GI runs ~2.5x hotter than Cycles' own result; boost < 1 is the calibration gain.
 */
export const LIGHTMAP_PHYSICAL_CONFIG = Object.freeze({
  irradiancePiScale: Math.PI,
  interiorWeight: 1.0,
  exteriorWeight: 1.0,
  iblDampenFactor: 1.0,
  // three.js `RE_IndirectSpecular` adds `radiance * singleScattering` sampled from the unoccluded
  // sky PMREM (getIBLRadiance). Indoors that reflection should show the (dim) room, not the sky;
  // `material.envMapIntensity` is ignored for scene.environment materials, so scale it in-shader.
  specularIblScale: Object.freeze({ interior: 0.25, exterior: 0.60 }),
  // Sunfall S3: real-albedo Cycles rebake naturally captures oak/walnut/hearth warm bounce color,
  // retiring the Phase-2A neutral-bake orange tint patch ([1.0, 0.90, 0.78] -> neutral [1, 1, 1]).
  interiorBounceTint: Object.freeze([1.0, 1.0, 1.0]),
  // Sunfall S3 + R6: Cycles DIFFUSE INDIRECT outputs E/pi (verified 1.005:1 against DiffInd pass),
  // so irradiancePiScale=PI + real-albedo rebake brings physical dayBoost back to ~0.82-1.0.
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
