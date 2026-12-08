import * as THREE from 'three';

/**
 * Shared height-attenuated exponential fog uniforms updated by environmentSystem
 * whenever atmosphere/weather/time-of-day changes (zero per-frame allocations).
 */
export const HEIGHT_FOG_UNIFORMS = {
  uHeightFogBaseY: { value: -1.15 },
  uHeightFogFalloff: { value: 0.14 },
  uHeightFogMinFactor: { value: 0.30 },
  uHeightFogLakeBoost: { value: 0.32 },
  uHeightFogClearNear: { value: 8.0 },
  uHeightFogClearFar: { value: 28.0 },
};

/**
 * Pure helper computing height-fog shader parameters from an atmosphere config.
 * Keeps courtyard/house crystal clear up close while letting gentle mist settle
 * over the south lake and valley at sunrise, twilight, and mist weather.
 */
export function resolveHeightFogParams(atmoCfg = {}) {
  const isMist = atmoCfg.weather === 'mist';
  const isMorning = atmoCfg.timeOfDay === 'morning';
  const isSunset = atmoCfg.timeOfDay === 'sunset';
  const isRainOrSnow = Boolean(atmoCfg.isRain || atmoCfg.isSnow);

  if (isMist) {
    return { baseY: -1.15, falloff: 0.095, minFactor: 0.52, lakeBoost: 0.55, clearNear: 5.5, clearFar: 20.0 };
  }
  if (isRainOrSnow) {
    return { baseY: -1.15, falloff: 0.08, minFactor: 0.62, lakeBoost: 0.35, clearNear: 6.0, clearFar: 22.0 };
  }
  if (isMorning || isSunset) {
    return { baseY: -1.15, falloff: 0.135, minFactor: 0.34, lakeBoost: 0.48, clearNear: 8.5, clearFar: 28.0 };
  }
  return { baseY: -1.15, falloff: 0.16, minFactor: 0.28, lakeBoost: 0.26, clearNear: 10.0, clearFar: 32.0 };
}

export function applyHeightFogUniforms(atmoCfg) {
  const p = resolveHeightFogParams(atmoCfg);
  HEIGHT_FOG_UNIFORMS.uHeightFogBaseY.value = p.baseY;
  HEIGHT_FOG_UNIFORMS.uHeightFogFalloff.value = p.falloff;
  HEIGHT_FOG_UNIFORMS.uHeightFogMinFactor.value = p.minFactor;
  HEIGHT_FOG_UNIFORMS.uHeightFogLakeBoost.value = p.lakeBoost;
  HEIGHT_FOG_UNIFORMS.uHeightFogClearNear.value = p.clearNear;
  HEIGHT_FOG_UNIFORMS.uHeightFogClearFar.value = p.clearFar;
  return p;
}

/**
 * Repeating architectural & landscape material profiles for world-space macro
 * anti-tiling (4m–15m multi-octave brightness, warmth, and roughness breakup).
 */
export const MACRO_NOISE_PROFILES = Object.freeze({
  plaster: Object.freeze({
    key: 'plaster',
    tokens: Object.freeze(['PlasterWhite', 'PlasterInterior', 'Jiangnan_Plaster']),
    scale: 0.135,
    colorAmp: 0.065,
    roughAmp: 0.065,
    warmShift: 0.016,
  }),
  stone: Object.freeze({
    key: 'stone',
    tokens: Object.freeze([
      'BluestonePaver', 'PlinthGranite', 'TravertineStone', 'BoulderRock',
      'ZenRakedGravel', 'AsphaltRoad', 'TileBathGrey', 'MarbleWhite',
    ]),
    scale: 0.16,
    colorAmp: 0.095,
    roughAmp: 0.09,
    warmShift: 0.014,
  }),
  roof: Object.freeze({
    key: 'roof',
    tokens: Object.freeze(['RoofSlateTile', 'RoofRidgeDark', 'PavilionRedTile', 'RoofMetalStandingSeam']),
    scale: 0.18,
    colorAmp: 0.09,
    roughAmp: 0.085,
    warmShift: 0.012,
  }),
  wood: Object.freeze({
    key: 'wood',
    tokens: Object.freeze(['WoodTeakDeck', 'WoodOakFloor', 'WoodWalnut', 'WoodCedar', 'TreeBark']),
    scale: 0.21,
    colorAmp: 0.08,
    roughAmp: 0.075,
    warmShift: 0.018,
  }),
  ground: Object.freeze({
    key: 'ground',
    tokens: Object.freeze(['GrassLawn', 'GrassWild', 'LakeBed', 'MossVelvet']),
    scale: 0.105,
    colorAmp: 0.145,
    roughAmp: 0.105,
    warmShift: 0.032,
  }),
});

export function resolveMacroNoiseProfile(materialName) {
  if (!materialName) return null;
  for (const profile of Object.values(MACRO_NOISE_PROFILES)) {
    if (profile.tokens.some((tok) => materialName.includes(tok))) {
      return profile;
    }
  }
  return null;
}

export function buildSurfaceCacheKey(profile, enableHeightFog = true) {
  return `surface-v1:${profile ? profile.key : 'none'}:hf${enableHeightFog ? 1 : 0}`;
}

const MACRO_NOISE_GLSL = /* glsl */ `
float macroHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float macroValueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(macroHash(i), macroHash(i + vec2(1.0, 0.0)), u.x),
    mix(macroHash(i + vec2(0.0, 1.0)), macroHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float macroFbm(vec2 p) {
  float v = 0.0;
  float amp = 0.55;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 3; i++) {
    v += amp * macroValueNoise(p);
    p = rot * p * 2.07 + vec2(13.7, 7.3);
    amp *= 0.48;
  }
  return v / 0.9407;
}
`;

const HEIGHT_FOG_REPLACEMENT = /* glsl */ `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float hfAbove = max( 0.0, vSurfaceWorldPos.y - uHeightFogBaseY );
    float hfBand = exp( -hfAbove * uHeightFogFalloff );
    float hfDensity = fogDensity * mix( uHeightFogMinFactor, 1.0 + uHeightFogLakeBoost, hfBand );
    float hfDistMask = smoothstep( uHeightFogClearNear, uHeightFogClearFar, vFogDepth );
    float fogFactor = ( 1.0 - exp( - hfDensity * hfDensity * vFogDepth * vFogDepth ) ) * hfDistMask;
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif
`;

/**
 * Attach world-space macro anti-tiling and height-attenuated exponential fog
 * to a Three.js MeshStandardMaterial / MeshPhysicalMaterial via one composed
 * onBeforeCompile hook and a deterministic customProgramCacheKey.
 */
export function applySurfaceEnhancements(material, { enableHeightFog = true } = {}) {
  if (!material || material.userData?.__surfaceEnhanced) return null;
  const profile = resolveMacroNoiseProfile(material.name || '');
  if (!profile && !enableHeightFog) return null;

  const cacheKey = buildSurfaceCacheKey(profile, enableHeightFog);
  const prevCompile = material.onBeforeCompile;
  const hasCustomKey =
    typeof material.customProgramCacheKey === 'function' &&
    material.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey;
  const prevCacheKey = hasCustomKey ? material.customProgramCacheKey : null;

  material.userData = { ...material.userData, __surfaceEnhanced: true, macroNoiseProfile: profile?.key || null };
  material.customProgramCacheKey = () => {
    const base = prevCacheKey ? prevCacheKey.call(material) : '';
    return base ? `${base}|${cacheKey}` : cacheKey;
  };

  material.onBeforeCompile = (shader, renderer) => {
    if (typeof prevCompile === 'function') prevCompile.call(material, shader, renderer);

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSurfaceWorldPos;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 _surfWp = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          _surfWp = instanceMatrix * _surfWp;
        #endif
        _surfWp = modelMatrix * _surfWp;
        vSurfaceWorldPos = _surfWp.xyz;`
      );

    let fragHeader = '#include <common>\nvarying vec3 vSurfaceWorldPos;\n';
    if (enableHeightFog) {
      shader.uniforms.uHeightFogBaseY = HEIGHT_FOG_UNIFORMS.uHeightFogBaseY;
      shader.uniforms.uHeightFogFalloff = HEIGHT_FOG_UNIFORMS.uHeightFogFalloff;
      shader.uniforms.uHeightFogMinFactor = HEIGHT_FOG_UNIFORMS.uHeightFogMinFactor;
      shader.uniforms.uHeightFogLakeBoost = HEIGHT_FOG_UNIFORMS.uHeightFogLakeBoost;
      shader.uniforms.uHeightFogClearNear = HEIGHT_FOG_UNIFORMS.uHeightFogClearNear;
      shader.uniforms.uHeightFogClearFar = HEIGHT_FOG_UNIFORMS.uHeightFogClearFar;
      fragHeader += `
        uniform float uHeightFogBaseY;
        uniform float uHeightFogFalloff;
        uniform float uHeightFogMinFactor;
        uniform float uHeightFogLakeBoost;
        uniform float uHeightFogClearNear;
        uniform float uHeightFogClearFar;
      `;
    }

    if (profile) {
      shader.uniforms.uMacroScale = { value: profile.scale };
      shader.uniforms.uMacroColorAmp = { value: profile.colorAmp };
      shader.uniforms.uMacroRoughAmp = { value: profile.roughAmp };
      shader.uniforms.uMacroWarmShift = { value: profile.warmShift };
      fragHeader += `
        uniform float uMacroScale;
        uniform float uMacroColorAmp;
        uniform float uMacroRoughAmp;
        uniform float uMacroWarmShift;
        ${MACRO_NOISE_GLSL}
      `;
    }

    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', fragHeader);

    if (profile) {
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          vec2 _macroCoord = vSurfaceWorldPos.xz * uMacroScale + vec2(vSurfaceWorldPos.y * uMacroScale * 0.72, -vSurfaceWorldPos.y * uMacroScale * 0.45);
          float _mLow = macroFbm(_macroCoord * 0.42);
          float _mMid = macroFbm(_macroCoord + vec2(4.2, 9.1));
          float _mVal = (_mLow * 0.62 + _mMid * 0.38) - 0.5;
          float _mWarm = (_mMid - 0.5) * 2.0 * uMacroWarmShift;
          diffuseColor.rgb *= (1.0 + _mVal * 2.0 * uMacroColorAmp) * vec3(1.0 + _mWarm, 1.0, 1.0 - _mWarm * 0.85);`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          float _mRoughN = macroFbm(vSurfaceWorldPos.xz * uMacroScale * 1.15 + vec2(19.3, -5.7)) - 0.5;
          roughnessFactor = clamp(roughnessFactor + _mRoughN * 2.0 * uMacroRoughAmp, 0.05, 0.98);`
        );
    }

    if (enableHeightFog) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <fog_fragment>', HEIGHT_FOG_REPLACEMENT);
    }
  };

  material.needsUpdate = true;
  return { profile, cacheKey };
}
