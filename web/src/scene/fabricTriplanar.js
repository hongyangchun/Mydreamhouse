import * as THREE from 'three';

/**
 * Sunfall 2B + Phase 4A · 织物法线三平面投影 + 高频亚麻微颗粒（去气球光滑感、无格纹摩尔纹）
 *
 * 在世界空间三平面法线（消除曲率等高线伪影）之上，叠加真实毫米级（~5mm）经纬亚麻微法线与
 * 纱线微明暗变化，并用 fwidth 距离衰减防止中远景摩尔纹，使近景沙发具备自然织物触感。
 * 必须在光图系统的材质 clone 之后调用（Material.copy 不复制 onBeforeCompile）。
 */

export const FABRIC_TRIPLEANAR = Object.freeze({
  scale: 1.5,
  sharpness: 4.0,
  weaveFreq: 1150.0,
  weaveBump: 0.085,
  slubAmp: 0.022,
});

const PARS = /* glsl */ `
  uniform float uFabricScale;
  uniform float uFabricSharp;
  uniform float uFabricWeaveFreq;
  uniform float uFabricWeaveBump;
  uniform float uFabricSlubAmp;
  varying vec3 vFabricPos;
  float _fabHash( vec2 p ) {
    vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.x + p3.y ) * p3.z );
  }
  float _fabNoise( vec2 p ) {
    vec2 i = floor( p ), f = fract( p );
    vec2 u = f * f * ( 3.0 - 2.0 * f );
    return mix(
      mix( _fabHash( i ), _fabHash( i + vec2( 1.0, 0.0 ) ), u.x ),
      mix( _fabHash( i + vec2( 0.0, 1.0 ) ), _fabHash( i + vec2( 1.0, 1.0 ) ), u.x ),
      u.y
    );
  }
`;

const VERT = /* glsl */ `
  #include <project_vertex>
  #ifdef USE_INSTANCING
    vFabricPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
  #else
    vFabricPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
  #endif
`;

const COLOR_SLUB = /* glsl */ `
  #include <color_fragment>
  vec2 _fabSlubP = vFabricPos.xz * 26.0 + vec2( vFabricPos.y * 22.0, -vFabricPos.y * 19.0 );
  float _fabSlub = ( _fabNoise( _fabSlubP ) * 0.6 + _fabNoise( _fabSlubP * 3.1 + vec2( 4.7, 2.3 ) ) * 0.4 ) - 0.5;
  vec2 _fabMicroP = ( vFabricPos.xz + vec2( vFabricPos.y * 0.85, -vFabricPos.y * 0.65 ) ) * uFabricWeaveFreq;
  float _fabFw = clamp( 1.0 - smoothstep( 0.4, 2.2, max( fwidth( _fabMicroP.x ), fwidth( _fabMicroP.y ) ) ), 0.0, 1.0 );
  float _fabMicro = sin( _fabMicroP.x ) * sin( _fabMicroP.y ) * 0.014 * _fabFw;
  diffuseColor.rgb *= ( 1.0 + _fabSlub * 2.0 * uFabricSlubAmp + _fabMicro );
`;

const NORMAL_MAPS = /* glsl */ `
  #if defined( USE_NORMALMAP_TANGENTSPACE ) && defined( USE_NORMALMAP )
    mat3 _v2w = mat3( viewMatrix );
    vec3 _wn = normalize( vec3( dot( _v2w[0], normal ), dot( _v2w[1], normal ), dot( _v2w[2], normal ) ) );
    vec3 _w = pow( abs( _wn ), vec3( uFabricSharp ) );
    _w /= ( _w.x + _w.y + _w.z );
    vec3 _p = vFabricPos * uFabricScale;
    vec3 _d = vec3( normalScale * 1.35, 1.0 );
    vec3 _nx = ( texture2D( normalMap, _p.zy ).xyz * 2.0 - 1.0 ) * _d;
    vec3 _ny = ( texture2D( normalMap, _p.xz ).xyz * 2.0 - 1.0 ) * _d;
    vec3 _nz = ( texture2D( normalMap, _p.xy ).xyz * 2.0 - 1.0 ) * _d;
    vec3 _pert = _nx.zxy * _w.x + _ny.xzy * _w.y + _nz.xyz * _w.z;
    vec2 _wp2 = ( vFabricPos.xz * _w.y + vFabricPos.xy * _w.z + vFabricPos.zy * _w.x ) * uFabricWeaveFreq;
    float _wFade = clamp( 1.0 - smoothstep( 0.4, 2.2, max( fwidth( _wp2.x ), fwidth( _wp2.y ) ) ), 0.0, 1.0 );
    vec3 _weave = vec3( cos( _wp2.x ) * sin( _wp2.y ), sin( _wp2.x ) * cos( _wp2.y ), 0.0 ) * ( uFabricWeaveBump * _wFade );
    _pert += _weave;
    _pert -= _wn * dot( _pert, _wn );
    normal = normalize( mat3( viewMatrix ) * normalize( _wn + _pert ) );
  #endif
`;

export function applyFabricTriplanarNormal(material) {
  if (!material?.normalMap || !material.isMeshPhysicalMaterial || material.__fabricTriplanar) return false;
  material.__fabricTriplanar = true;
  const prevCompile = material.onBeforeCompile;
  const hasCustomKey = typeof material.customProgramCacheKey === 'function' && material.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey;
  const prevCacheKey = hasCustomKey ? material.customProgramCacheKey : null;
  material.customProgramCacheKey = () => `${prevCacheKey ? prevCacheKey.call(material) : ''}|fabric-triplanar-v2`;
  material.onBeforeCompile = (shader, renderer) => {
    if (typeof prevCompile === 'function') prevCompile.call(material, shader, renderer);
    shader.uniforms.uFabricScale = { value: FABRIC_TRIPLEANAR.scale };
    shader.uniforms.uFabricSharp = { value: FABRIC_TRIPLEANAR.sharpness };
    shader.uniforms.uFabricWeaveFreq = { value: FABRIC_TRIPLEANAR.weaveFreq };
    shader.uniforms.uFabricWeaveBump = { value: FABRIC_TRIPLEANAR.weaveBump };
    shader.uniforms.uFabricSlubAmp = { value: FABRIC_TRIPLEANAR.slubAmp };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFabricPos;')
      .replace('#include <project_vertex>', VERT);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <normal_pars_fragment>', `#include <normal_pars_fragment>\n${PARS}`)
      .replace('#include <color_fragment>', COLOR_SLUB)
      .replace('#include <normal_fragment_maps>', NORMAL_MAPS);
  };
  material.needsUpdate = true;
  return true;
}
