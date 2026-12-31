import * as THREE from 'three';

/**
 * Phase 4A · 材质微细节与林地非光图 IBL 校准（去塑料漆高光、去平涂感、收紧窗外林地过亮）
 *
 * - 木作（WoodWalnut / WoodOakFloor / WoodCedar / WoodTeakDeck）：压低/去除 GLB clearcoat 塑料漆反光，
 *   提升粗糙度底限与法线凹凸，并叠加世界空间沿木纹方向的微粗糙度与细微凹凸变化。
 * - 灰泥与石材（Plaster* / PlinthGranite / TravertineStone / BluestonePaver / BoulderRock）：
 *   注入克制的双频世界空间微法线肌理与粗糙度起伏，削弱石砖平直重复感。
 * - 森林非光图地被与树干（GrassWild / TreeBark* / BambooStalk）：对林荫区施加树冠遮蔽与 IBL 收敛，
 *   并在树干近地处补微湿润暗化，避免窗外林地发灰过亮。
 */

export const SURFACE_DETAIL_PROFILES = Object.freeze({
  walnut: Object.freeze({
    key: 'walnut',
    tokens: Object.freeze(['WoodWalnut']),
    clearcoat: 0.02, clearcoatRoughness: 0.52, specularIntensity: 0.26,
    minRough: 0.56, normalBoost: 1.45, microScale: 16.0, microRoughAmp: 0.075, microBump: 0.055,
    anisoRatio: 4.5, iblDiffScale: 1.0, iblSpecScale: 0.65,
  }),
  oakWood: Object.freeze({
    key: 'oakWood',
    tokens: Object.freeze(['WoodOakFloor', 'WoodTeakDeck', 'WoodCedar']),
    clearcoat: 0.03, clearcoatRoughness: 0.48, specularIntensity: 0.30,
    minRough: 0.50, normalBoost: 1.28, microScale: 14.0, microRoughAmp: 0.065, microBump: 0.045,
    anisoRatio: 3.8, iblDiffScale: 1.0, iblSpecScale: 0.72,
  }),
  plaster: Object.freeze({
    key: 'plaster',
    tokens: Object.freeze(['PlasterWhite', 'PlasterInterior']),
    clearcoat: 0.0, clearcoatRoughness: 0.8, specularIntensity: 0.26,
    minRough: 0.84, normalBoost: 1.25, microScale: 24.0, microRoughAmp: 0.055, microBump: 0.042,
    anisoRatio: 1.0, iblDiffScale: 1.0, iblSpecScale: 0.80,
  }),
  stone: Object.freeze({
    key: 'stone',
    tokens: Object.freeze(['PlinthGranite', 'TravertineStone', 'BluestonePaver', 'BoulderRock', 'TileBathGrey']),
    clearcoat: 0.0, clearcoatRoughness: 0.6, specularIntensity: 0.34,
    minRough: 0.64, normalBoost: 1.32, microScale: 18.0, microRoughAmp: 0.085, microBump: 0.065,
    anisoRatio: 1.2, iblDiffScale: 1.0, iblSpecScale: 0.78,
  }),
  forestGround: Object.freeze({
    key: 'forestGround',
    tokens: Object.freeze(['GrassWild']),
    clearcoat: 0.0, clearcoatRoughness: 0.9, specularIntensity: 0.14,
    minRough: 0.90, normalBoost: 1.20, microScale: 9.0, microRoughAmp: 0.08, microBump: 0.05,
    anisoRatio: 1.0, iblDiffScale: 0.42, iblSpecScale: 0.16, canopyShade: true,
  }),
  forestBark: Object.freeze({
    key: 'forestBark',
    tokens: Object.freeze(['TreeBark', 'TreeBarkPale', 'TreeBarkCherry', 'WisteriaVineBark', 'BambooStalk']),
    clearcoat: 0.0, clearcoatRoughness: 0.9, specularIntensity: 0.16,
    minRough: 0.86, normalBoost: 1.25, microScale: 15.0, microRoughAmp: 0.08, microBump: 0.05,
    anisoRatio: 3.0, iblDiffScale: 0.46, iblSpecScale: 0.20, rootCollar: true,
  }),
});

export function resolveSurfaceDetailProfile(materialName = '') {
  if (!materialName) return null;
  for (const profile of Object.values(SURFACE_DETAIL_PROFILES)) {
    if (profile.tokens.some((tok) => materialName.includes(tok))) return profile;
  }
  return null;
}

const MICRO_DETAIL_GLSL = /* glsl */ `
float sdHash( vec2 p ) {
  vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
  p3 += dot( p3, p3.yzx + 33.33 );
  return fract( ( p3.x + p3.y ) * p3.z );
}
float sdNoise( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  vec2 u = f * f * ( 3.0 - 2.0 * f );
  return mix(
    mix( sdHash( i ), sdHash( i + vec2( 1.0, 0.0 ) ), u.x ),
    mix( sdHash( i + vec2( 0.0, 1.0 ) ), sdHash( i + vec2( 1.0, 1.0 ) ), u.x ),
    u.y
  );
}
`;

/**
 * Attach procedural micro-roughness, subtle micro-normal grain, plastic-clearcoat suppression,
 * and non-atlas forest canopy IBL dampening onto an existing PBR material.
 * Must be called AFTER `applySurfaceEnhancements` / `getAtlasMaterial` so it chains cleanly.
 */
export function applySurfaceMicroDetail(material, { hasLightmap = false } = {}) {
  if (!material || material.userData?.__surfaceMicroDetail) return null;
  const profile = resolveSurfaceDetailProfile(material.name || '');
  if (!profile) return null;

  if (typeof material.clearcoat === 'number' && material.clearcoat > profile.clearcoat) {
    material.clearcoat = profile.clearcoat;
    material.clearcoatRoughness = Math.max(material.clearcoatRoughness || 0, profile.clearcoatRoughness);
  }
  if (typeof material.specularIntensity === 'number') {
    material.specularIntensity = Math.min(material.specularIntensity, profile.specularIntensity);
  }
  if (material.normalScale && profile.normalBoost > 1.0) {
    material.normalScale.multiplyScalar(profile.normalBoost);
  }
  if (profile.key === 'forestGround' || profile.key === 'forestBark') {
    material.envMapIntensity = Math.min(material.envMapIntensity ?? 1.0, profile.iblDiffScale + 0.12);
  }

  const cacheKey = `micro-detail-v1:${profile.key}:${hasLightmap ? 1 : 0}`;
  const prevCompile = material.onBeforeCompile;
  const hasCustomKey = typeof material.customProgramCacheKey === 'function'
    && material.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey;
  const prevKey = hasCustomKey ? material.customProgramCacheKey : null;

  material.userData = { ...material.userData, __surfaceMicroDetail: true, surfaceDetailKey: profile.key };
  material.customProgramCacheKey = () => {
    const base = prevKey ? prevKey.call(material) : '';
    return base ? `${base}|${cacheKey}` : cacheKey;
  };

  const applyForestIbl = !hasLightmap && (profile.iblDiffScale < 0.99 || profile.iblSpecScale < 0.99);
  const isWood = profile.key === 'walnut' || profile.key === 'oakWood';
  const isStone = profile.key === 'stone';

  material.onBeforeCompile = (shader, renderer) => {
    if (typeof prevCompile === 'function') prevCompile.call(material, shader, renderer);
    Object.assign(shader.uniforms, {
      uSdMinRough: { value: profile.minRough },
      uSdMicroScale: { value: profile.microScale },
      uSdMicroRoughAmp: { value: profile.microRoughAmp },
      uSdMicroBump: { value: profile.microBump },
      uSdAniso: { value: profile.anisoRatio },
      uSdIblDiff: { value: profile.iblDiffScale },
      uSdIblSpec: { value: profile.iblSpecScale },
    });

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSdWorldPos;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 _sdWp = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          _sdWp = instanceMatrix * _sdWp;
        #endif
        vSdWorldPos = ( modelMatrix * _sdWp ).xyz;`);

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vSdWorldPos;
        uniform float uSdMinRough; uniform float uSdMicroScale;
        uniform float uSdMicroRoughAmp; uniform float uSdMicroBump;
        uniform float uSdAniso; uniform float uSdIblDiff; uniform float uSdIblSpec;
        ${MICRO_DETAIL_GLSL}`);

    if (profile.canopyShade) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float _sdDist = length( vSdWorldPos.xz - vec2( 0.0, -4.0 ) );
        float _sdWoodMask = smoothstep( 11.5, 22.0, _sdDist );
        float _sdDapple = sdNoise( vSdWorldPos.xz * 0.24 ) * 0.65 + sdNoise( vSdWorldPos.xz * 0.72 + vec2( 4.1, 8.7 ) ) * 0.35;
        float _sdShade = mix( 1.0, mix( 0.50, 0.88, _sdDapple ), _sdWoodMask );
        vec3 _sdHumus = mix( vec3( 0.78, 0.82, 0.66 ), vec3( 0.96, 1.0, 0.90 ), _sdDapple );
        diffuseColor.rgb *= _sdShade * mix( vec3( 1.0 ), _sdHumus, _sdWoodMask * 0.75 );`
      );
    } else if (profile.rootCollar) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float _sdRoot = smoothstep( -0.15, 0.85, vSdWorldPos.y );
        float _sdMoss = sdNoise( vSdWorldPos.xz * 1.4 + vec2( vSdWorldPos.y * 0.8, 0.0 ) );
        diffuseColor.rgb *= mix( 0.56, 1.0, _sdRoot ) * mix( 0.86, 1.04, _sdMoss );`
      );
    } else if (isWood) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 _sdGrainP = vec2( vSdWorldPos.x * uSdMicroScale * 0.28, ( vSdWorldPos.z + vSdWorldPos.y ) * uSdMicroScale * 1.15 );
        float _sdGrain = sdNoise( _sdGrainP ) * 0.65 + sdNoise( _sdGrainP * 2.7 + vec2( 3.1, 1.7 ) ) * 0.35;
        diffuseColor.rgb *= ( 0.93 + 0.14 * _sdGrain );`
      );
    } else if (isStone) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 _sdStP = vSdWorldPos.xz * 1.45 + vec2( vSdWorldPos.y * 1.25, -vSdWorldPos.y * 0.9 );
        float _sdStA = sdNoise( _sdStP );
        float _sdStB = sdNoise( _sdStP * 4.3 + vec2( 11.4, 5.2 ) );
        float _sdStVar = ( _sdStA * 0.58 + _sdStB * 0.42 ) - 0.5;
        float _sdLuma = dot( diffuseColor.rgb, vec3( 0.299, 0.587, 0.114 ) );
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( _sdLuma ), 0.18 ) * ( 1.0 + _sdStVar * 0.16 );`
      );
    }

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        vec2 _sdRp = vec2( vSdWorldPos.x * uSdMicroScale / uSdAniso, ( vSdWorldPos.z + vSdWorldPos.y * 0.85 ) * uSdMicroScale );
        float _sdRn = ( sdNoise( _sdRp ) * 0.6 + sdNoise( _sdRp * 2.4 + vec2( 5.3, 9.1 ) ) * 0.4 ) - 0.5;
        roughnessFactor = clamp( max( roughnessFactor, uSdMinRough ) + _sdRn * 2.0 * uSdMicroRoughAmp, 0.08, 0.98 );`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        vec2 _sdNp = vec2( vSdWorldPos.x * uSdMicroScale / uSdAniso, ( vSdWorldPos.z + vSdWorldPos.y ) * uSdMicroScale );
        float _sdN0 = sdNoise( _sdNp );
        float _sdNx = sdNoise( _sdNp + vec2( 0.15, 0.0 ) ) - _sdN0;
        float _sdNy = sdNoise( _sdNp + vec2( 0.0, 0.15 ) ) - _sdN0;
        normal = normalize( normal + vec3( _sdNx, _sdNy, 0.0 ) * uSdMicroBump );`
      );

    if (applyForestIbl) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_fragment_maps>',
        `#include <lights_fragment_maps>
        #if defined( RE_IndirectDiffuse )
          iblIrradiance *= uSdIblDiff;
        #endif
        #if defined( RE_IndirectSpecular )
          radiance *= uSdIblSpec;
        #endif`
      );
    } else if (isWood || isStone) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_fragment_maps>',
        `#include <lights_fragment_maps>
        #if defined( RE_IndirectSpecular )
          radiance *= uSdIblSpec;
        #endif`
      );
    }
  };

  material.needsUpdate = true;
  return { profile, cacheKey };
}
