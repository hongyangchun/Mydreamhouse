/**
 * GLSL injected by `lightmapSystem.attachLightmapShader` via `onBeforeCompile`.
 *
 * Dual-preset (`day` + `twilight`) Cycles-baked GI replaces the unoccluded ambient / IBL
 * diffuse term on lightmapped surfaces, with cutaway attenuation and IBL specular scaling
 * (Sunfall S2 calibration, see `LIGHTMAP_PHYSICAL_CONFIG` for the numbers and why).
 */

export const LIGHTMAP_UNIFORM_DECLS = /* glsl */ `
  uniform sampler2D uLmDayMap; uniform sampler2D uLmTwilightMap;
  uniform float uLmDayScale; uniform float uLmTwilightScale;
  uniform float uLmAtlasLoaded; uniform float uLmIsInterior;
  uniform float uLmMix; uniform float uLmCutawayScale; uniform float uLmGlobalEnabled;
  uniform float uLmNightExtScale; uniform float uLmDayBoost; uniform float uLmTwilightBoost;
  uniform float uLmPiScale; uniform float uLmInteriorWeight; uniform float uLmExteriorWeight;
  uniform float uLmIblDampen; uniform float uLmSpecularIblScale; uniform float uLmSpecularIblScaleExt;
  uniform vec3 uLmInteriorBounceTint;
`;

export const LIGHTMAP_FRAGMENT_INJECTION = /* glsl */ `
  #if defined( USE_LIGHTMAP ) && defined( RE_IndirectDiffuse )
    if ( uLmAtlasLoaded > 0.5 && uLmGlobalEnabled > 0.5 ) {
      vec3 _lmDay = texture2D( uLmDayMap, vLightMapUv ).rgb * ( uLmDayScale * uLmDayBoost );
      vec3 _lmTwi = texture2D( uLmTwilightMap, vLightMapUv ).rgb * ( uLmTwilightScale * uLmTwilightBoost );
      vec3 _lmGI = mix( _lmDay, _lmTwi, uLmMix );
      _lmGI *= mix( uLmNightExtScale, 1.0, uLmIsInterior );
      // Cycles GI indoors is warmed by floors / walnut / hearth; the bake uses neutral albedo.
      vec3 _lmIrradiance = _lmGI * uLmPiScale * mix( vec3( 1.0 ), uLmInteriorBounceTint, uLmIsInterior );
      float _lmCut = mix( 1.0, uLmCutawayScale, uLmIsInterior );
      float _lmW = mix( uLmExteriorWeight, uLmInteriorWeight, uLmIsInterior ) * _lmCut;
      irradiance = irradiance * ( 1.0 - _lmW ) + _lmIrradiance * _lmW;
      iblIrradiance *= ( 1.0 - _lmW * uLmIblDampen );
      #if defined( RE_IndirectSpecular )
        // Baked GI already carries the occluded sky/room; the unoccluded sky PMREM would
        // otherwise show up as a cool sheen on rough surfaces. Relaxed in cutaway mode.
        float _lmSpecScale = mix( uLmSpecularIblScaleExt, uLmSpecularIblScale, uLmIsInterior );
        radiance *= mix( 1.0, _lmSpecScale, smoothstep( 0.35, 1.0, uLmCutawayScale ) );
      #endif
    }
  #endif
`;

/** `onBeforeCompile` body shared by every lightmapped material (uniforms are per-atlas state). */
export function injectLightmapShader(shader, uniforms) {
  Object.assign(shader.uniforms, uniforms);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <lightmap_pars_fragment>', `#include <lightmap_pars_fragment>\n${LIGHTMAP_UNIFORM_DECLS}`)
    .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>\n${LIGHTMAP_FRAGMENT_INJECTION}`);
}
