import * as THREE from 'three';

/**
 * Darkened wet-stone coping & waterline border treatment for onsen rims,
 * mirror pool curbs, bamboo fountain basin, and pond/lake shore boulders.
 *
 * Phase 4A: calibrated Onsen2F waterline (`waterY: 4.54`, `bandHeight: 0.085`) so a crisp,
 * organically undulating dark glossy wetness band forms right above the hot-spring surface
 * (plus a damp splash halo along the inner coping lip & bamboo spout), contrasting against
 * drier matte granite on the outer rim.
 */
export const WET_COPING_RULES = Object.freeze([
  Object.freeze({
    tokens: ['Onsen2F_Rim', 'Onsen2F_Spout'],
    waterY: 4.54,
    bandHeight: 0.088,
    darken: 0.40,
    rough: 0.14,
    dryRough: 0.72,
    splashBox: Object.freeze([-12.37, -10.68, -13.92, -12.53, 0.11]),
  }),
  Object.freeze({ tokens: ['Courtyard_MirrorPool_Curb'], waterY: 0.095, bandHeight: 0.14, darken: 0.58, rough: 0.24 }),
  Object.freeze({ tokens: ['Study_BambooFountain_Basin', 'Study_BambooFountain_Pad'], waterY: 0.39, bandHeight: 0.22, darken: 0.58, rough: 0.24 }),
  Object.freeze({ tokens: ['ArtLake_Rock'], waterY: -0.35, bandHeight: 0.42, darken: 0.56, rough: 0.24 }),
  Object.freeze({ tokens: ['Shore_Rock'], waterY: -1.15, bandHeight: 0.48, darken: 0.58, rough: 0.26 }),
]);

export function resolveWetStoneRule(meshName = '') {
  if (!meshName) return null;
  for (const rule of WET_COPING_RULES) {
    if (rule.tokens.some((t) => meshName.includes(t))) return rule;
  }
  return null;
}

/**
 * Clone & cache a stone coping material with a vertical waterline darkening and
 * specular wetness gradient via onBeforeCompile.
 */
export function applyWetStoneCoping(mesh, wetMaterialCache) {
  const rule = resolveWetStoneRule(mesh.name);
  if (!rule || !mesh.material) return false;
  const baseMat = mesh.material;
  const cacheKey = `${baseMat.uuid}::wet::${rule.waterY}`;
  if (wetMaterialCache.has(cacheKey)) {
    mesh.material = wetMaterialCache.get(cacheKey);
    return true;
  }

  const wetMat = baseMat.clone();
  wetMat.name = `${baseMat.name || 'Stone'}_WetRim`;
  if (rule.splashBox) {
    wetMat.color?.multiplyScalar(0.92);
    if (typeof wetMat.roughness === 'number') wetMat.roughness = Math.max(wetMat.roughness, rule.dryRough || 0.72);
  } else {
    wetMat.color?.multiplyScalar(0.84);
    if (typeof wetMat.roughness === 'number') wetMat.roughness = Math.min(wetMat.roughness, 0.42);
  }
  const prevCompile = wetMat.onBeforeCompile;
  const hasCustomKey =
    typeof wetMat.customProgramCacheKey === 'function' &&
    wetMat.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey;
  const prevKey = hasCustomKey ? wetMat.customProgramCacheKey : null;
  wetMat.customProgramCacheKey = () => {
    const k = prevKey ? prevKey.call(wetMat) : '';
    return k ? `${k}|wet-stone-v1` : 'wet-stone-v1';
  };

  const hasSplash = Boolean(rule.splashBox);
  const sb = rule.splashBox || [0, 0, 0, 0, 0];

  wetMat.onBeforeCompile = (shader, renderer) => {
    if (typeof prevCompile === 'function') prevCompile.call(wetMat, shader, renderer);
    shader.uniforms.uWetWaterY = { value: rule.waterY };
    shader.uniforms.uWetBandH = { value: rule.bandHeight };
    shader.uniforms.uWetDarken = { value: rule.darken };
    shader.uniforms.uWetRough = { value: rule.rough };
    shader.uniforms.uWetHasSplash = { value: hasSplash ? 1.0 : 0.0 };
    shader.uniforms.uWetSplashRect = { value: new THREE.Vector4(sb[0], sb[1], sb[2], sb[3]) };
    shader.uniforms.uWetSplashWidth = { value: sb[4] || 0.1 };

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWetWorldPos;\nvarying float vWetWorldY;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 _wetWp = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          _wetWp = instanceMatrix * _wetWp;
        #endif
        vec3 _wetW3 = ( modelMatrix * _wetWp ).xyz;
        vWetWorldPos = _wetW3;
        vWetWorldY = _wetW3.y;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWetWorldPos; varying float vWetWorldY;
        uniform float uWetWaterY; uniform float uWetBandH; uniform float uWetDarken; uniform float uWetRough;
        uniform float uWetHasSplash; uniform vec4 uWetSplashRect; uniform float uWetSplashWidth;
        float _wetMaskFn( vec3 wp ) {
          float wave = 0.012 * sin( wp.x * 8.5 + wp.z * 6.3 ) + 0.007 * cos( wp.x * 19.0 - wp.z * 15.0 );
          float band = 1.0 - smoothstep( uWetWaterY - 0.025, uWetWaterY + uWetBandH + wave, wp.y );
          if ( uWetHasSplash > 0.5 ) {
            // Restrict vertical waterline wetness to inner tub faces + outer splash lip
            vec2 c = vec2( ( uWetSplashRect.x + uWetSplashRect.y ) * 0.5, ( uWetSplashRect.z + uWetSplashRect.w ) * 0.5 );
            vec2 h = vec2( ( uWetSplashRect.y - uWetSplashRect.x ) * 0.5, ( uWetSplashRect.w - uWetSplashRect.z ) * 0.5 );
            vec2 q = abs( wp.xz - c ) - h;
            float outDist = length( max( q, 0.0 ) );
            float innerFace = 1.0 - smoothstep( 0.02, 0.075, outDist );
            float lipSplash = ( 1.0 - smoothstep( 0.0, uWetSplashWidth + wave * 2.5, outDist ) ) * smoothstep( uWetWaterY + 0.05, uWetWaterY + 0.085, wp.y );
            float spoutProx = exp( -dot( wp.xz - vec2( -12.18, -13.22 ), wp.xz - vec2( -12.18, -13.22 ) ) * 4.5 );
            return clamp( max( band * innerFace, max( lipSplash * 0.72, spoutProx * 0.55 ) ), 0.0, 1.0 );
          }
          return band;
        }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float _wetMask = _wetMaskFn( vWetWorldPos );
        diffuseColor.rgb *= mix( 1.0, uWetDarken, _wetMask );`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float _wetRMask = _wetMaskFn( vWetWorldPos );
        roughnessFactor = mix( roughnessFactor, min( roughnessFactor, uWetRough ), _wetRMask );`
      );
  };
  wetMat.needsUpdate = true;
  wetMaterialCache.set(cacheKey, wetMat);
  mesh.material = wetMat;
  return true;
}
