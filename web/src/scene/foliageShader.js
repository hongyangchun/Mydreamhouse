/**
 * GLSL shader chunks for `foliageSystem.enhanceFoliageMaterial`.
 *
 * Phase 4A: adds 3D world-space canopy cluster breakup, height & normal-based
 * canopy self-occlusion, restrained sky IBL/specular reflectance, and directional
 * backlit subsurface translucency without washing out shaded forest interiors.
 */

export const FOLIAGE_VERT_COMMON = /* glsl */ `
  uniform float uFoliageTime; uniform float uFoliageWindStrength;
  uniform float uWindAmp; uniform float uWindFreq;
  varying vec3 vFoliageWorldPos; varying vec3 vFoliageWorldNormal;
`;

export const FOLIAGE_VERT_BEGIN = /* glsl */ `
  #include <begin_vertex>
  vec4 _folWp = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
    _folWp = instanceMatrix * _folWp;
  #endif
  _folWp = modelMatrix * _folWp;
  float _folAnchor = smoothstep( 0.45, 3.6, _folWp.y );
  float _folPhase = _folWp.x * 0.42 + _folWp.z * 0.37 + _folWp.y * 0.25;
  float _folSway = sin( uFoliageTime * uWindFreq + _folPhase );
  float _folFlutter = sin( uFoliageTime * uWindFreq * 2.35 + _folPhase * 2.1 ) * 0.32;
  float _folDisp = ( _folSway + _folFlutter ) * uWindAmp * uFoliageWindStrength * _folAnchor;
  transformed.x += _folDisp;
  transformed.z += _folDisp * 0.65;
  transformed.y += abs( _folFlutter ) * uWindAmp * 0.28 * uFoliageWindStrength * _folAnchor;
`;

export const FOLIAGE_VERT_PROJECT = /* glsl */ `
  #include <project_vertex>
  vec4 _folWpOut = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
    _folWpOut = instanceMatrix * _folWpOut;
  #endif
  _folWpOut = modelMatrix * _folWpOut;
  vFoliageWorldPos = _folWpOut.xyz;
  mat3 _folNMat = mat3( modelMatrix );
  #ifdef USE_INSTANCING
    _folNMat = _folNMat * mat3( instanceMatrix );
  #endif
  vFoliageWorldNormal = normalize( _folNMat * objectNormal );
`;

export const FOLIAGE_FRAG_COMMON = /* glsl */ `
  uniform vec3 uFoliageSunDir; uniform vec3 uFoliageSunColor; uniform float uFoliageSunIntensity;
  uniform float uWrapAmount; uniform vec3 uTranslucencyColor; uniform float uTranslucencyStrength;
  uniform float uFolIblMin; uniform float uFolIblMax; uniform float uFolIsBlossom;
  varying vec3 vFoliageWorldPos; varying vec3 vFoliageWorldNormal;
  float _folHash3( vec3 p ) {
    p = fract( p * 0.1031 ); p += dot( p, p.yzx + 33.33 ); return fract( ( p.x + p.y ) * p.z );
  }
  float _folNoise3( vec3 p ) {
    vec3 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
    return mix(
      mix( mix( _folHash3( i ), _folHash3( i + vec3(1,0,0) ), f.x ),
           mix( _folHash3( i + vec3(0,1,0) ), _folHash3( i + vec3(1,1,0) ), f.x ), f.y ),
      mix( mix( _folHash3( i + vec3(0,0,1) ), _folHash3( i + vec3(1,0,1) ), f.x ),
           mix( _folHash3( i + vec3(0,1,1) ), _folHash3( i + vec3(1,1,1) ), f.x ), f.y ), f.z );
  }
`;

export const FOLIAGE_FRAG_COLOR = /* glsl */ `
  #include <color_fragment>
  float _fClow = _folNoise3( vFoliageWorldPos * 0.34 );
  float _fCmid = _folNoise3( vFoliageWorldPos * 1.18 + vec3( 7.3, 2.1, 5.7 ) );
  float _fCvar = _fClow * 0.62 + _fCmid * 0.38;
  float _fUp = smoothstep( -0.65, 0.72, vFoliageWorldNormal.y );
  float _fHGrad = smoothstep( 1.6, 8.8, vFoliageWorldPos.y );
  float _fCanopyAO = clamp( mix( 0.44, 1.0, _fHGrad * 0.52 + _fUp * 0.28 + _fCvar * 0.20 ), 0.38, 1.0 );
  vec3 _fShift = uFolIsBlossom > 0.5
    ? mix( vec3( 0.90, 0.76, 0.84 ), vec3( 1.05, 1.02, 1.03 ), _fCvar )
    : mix( vec3( 0.76, 0.84, 0.72 ), vec3( 1.08, 1.04, 0.88 ), _fCvar );
  diffuseColor.rgb *= _fShift * mix( 0.64, 1.04, _fCanopyAO );
`;

export const FOLIAGE_FRAG_NORMAL = /* glsl */ `
  #include <normal_fragment_begin>
  #if defined( DOUBLE_SIDED ) && ! defined( FLAT_SHADED )
    normal = normalize( vNormal );
    nonPerturbedNormal = normal;
    #if defined( USE_NORMALMAP_TANGENTSPACE )
      tbn[2] = normal;
    #endif
  #endif
`;

export const FOLIAGE_FRAG_IBL = /* glsl */ `
  #include <lights_fragment_maps>
  float _fIblH = smoothstep( 1.6, 8.8, vFoliageWorldPos.y );
  float _fIblN = smoothstep( -0.6, 0.7, vFoliageWorldNormal.y );
  float _fIblOcc = clamp( _fIblH * 0.55 + _fIblN * 0.45, 0.0, 1.0 );
  #if defined( RE_IndirectDiffuse )
    iblIrradiance *= mix( uFolIblMin, uFolIblMax, _fIblOcc );
  #endif
  #if defined( RE_IndirectSpecular )
    radiance *= mix( 0.14, 0.26, _fIblOcc );
  #endif
`;

export const FOLIAGE_FRAG_SSS = /* glsl */ `
  #include <lights_fragment_end>
  vec3 _fN = normalize( vFoliageWorldNormal );
  vec3 _fL = normalize( uFoliageSunDir );
  vec3 _fV = normalize( cameraPosition - vFoliageWorldPos );
  float _fNoL = dot( _fN, _fL );
  float _fWrap = clamp( ( _fNoL + uWrapAmount ) / ( 1.0 + uWrapAmount ), 0.0, 1.0 );
  float _fBack = pow( clamp( dot( _fV, -normalize( _fL + _fN * 0.38 ) ), 0.0, 1.0 ), 3.0 );
  float _fShoulder = 1.0 - 0.50 * max( _fNoL, 0.0 );
  float _fCanopyMask = mix( 0.45, 1.0, smoothstep( 1.8, 7.8, vFoliageWorldPos.y ) );
  float _fRim = ( 0.14 * _fWrap + 0.86 * _fBack ) * _fShoulder * _fCanopyMask;
  reflectedLight.directDiffuse += diffuseColor.rgb * uTranslucencyColor * uFoliageSunColor * uFoliageSunIntensity * uTranslucencyStrength * _fRim * 0.42;
  reflectedLight.indirectDiffuse += diffuseColor.rgb * uTranslucencyColor * ( 0.022 + 0.052 * _fWrap ) * _fShoulder * _fCanopyMask * uFoliageSunIntensity;
`;

export function injectFoliageShader(shader, uniforms) {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${FOLIAGE_VERT_COMMON}`)
    .replace('#include <begin_vertex>', FOLIAGE_VERT_BEGIN)
    .replace('#include <project_vertex>', FOLIAGE_VERT_PROJECT);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${FOLIAGE_FRAG_COMMON}`)
    .replace('#include <color_fragment>', FOLIAGE_FRAG_COLOR)
    .replace('#include <normal_fragment_begin>', FOLIAGE_FRAG_NORMAL)
    .replace('#include <lights_fragment_maps>', FOLIAGE_FRAG_IBL)
    .replace('#include <lights_fragment_end>', FOLIAGE_FRAG_SSS);
}
