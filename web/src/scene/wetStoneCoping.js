import * as THREE from 'three';

/**
 * Darkened wet-stone coping & waterline border treatment for onsen rims,
 * mirror pool curbs, bamboo fountain basin, and pond/lake shore boulders.
 */
export const WET_COPING_RULES = Object.freeze([
  Object.freeze({ tokens: ['Onsen2F_Rim', 'Onsen2F_Spout'], waterY: 4.50, bandHeight: 0.26, darken: 0.56, rough: 0.22 }),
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
  wetMat.color?.multiplyScalar(0.84);
  if (typeof wetMat.roughness === 'number') {
    wetMat.roughness = Math.min(wetMat.roughness, 0.42);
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
  wetMat.onBeforeCompile = (shader, renderer) => {
    if (typeof prevCompile === 'function') prevCompile.call(wetMat, shader, renderer);
    shader.uniforms.uWetWaterY = { value: rule.waterY };
    shader.uniforms.uWetBandH = { value: rule.bandHeight };
    shader.uniforms.uWetDarken = { value: rule.darken };
    shader.uniforms.uWetRough = { value: rule.rough };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vWetWorldY;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 _wetWp = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          _wetWp = instanceMatrix * _wetWp;
        #endif
        vWetWorldY = ( modelMatrix * _wetWp ).y;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying float vWetWorldY;\nuniform float uWetWaterY;\nuniform float uWetBandH;\nuniform float uWetDarken;\nuniform float uWetRough;'
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float _wetMask = 1.0 - smoothstep(uWetWaterY - 0.04, uWetWaterY + uWetBandH, vWetWorldY);
        diffuseColor.rgb *= mix(1.0, uWetDarken, _wetMask);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float _wetRMask = 1.0 - smoothstep(uWetWaterY - 0.04, uWetWaterY + uWetBandH, vWetWorldY);
        roughnessFactor = mix(roughnessFactor, min(roughnessFactor, uWetRough), _wetRMask);`
      );
  };
  wetMat.needsUpdate = true;
  wetMaterialCache.set(cacheKey, wetMat);
  mesh.material = wetMat;
  return true;
}
