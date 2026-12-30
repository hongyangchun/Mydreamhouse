import * as THREE from 'three';

/**
 * Sunfall 2B · 织物法线三平面投影（去掉枕头几何上的「等高线」伪影）
 *
 * 枕头网格的 UV0 是沿最薄轴的平面投影：顶面贴图密度正常，圆角侧面被压成一条线，布料法线
 * 贴图在顶面→侧面的过渡处发生 mip 级跳变，渲染成一条带锯齿的亮线。平面投影本身没法既无缝
 * 又不压缩，所以对织物材质改用世界空间三平面法线（白化混合），任何曲率下法线密度一致。
 * 粗糙度 / AO 贴图仍走 UV0（低频，压缩不可见）。
 *
 * 必须在光图系统的材质 clone 之后调用（Material.copy 不复制 onBeforeCompile）。
 */

export const FABRIC_TRIPLEANAR = Object.freeze({
  scale: 1.5, // 贴图 repeats / 米，= Blender uv_scale 0.5 × KHR_texture_transform 3
  sharpness: 4.0,
});

const PARS = /* glsl */ `
  uniform float uFabricScale;
  uniform float uFabricSharp;
  varying vec3 vFabricPos;
`;

const VERT = /* glsl */ `
  #include <project_vertex>
  #ifdef USE_INSTANCING
    vFabricPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
  #else
    vFabricPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
  #endif
`;

const NORMAL_MAPS = /* glsl */ `
  #if defined( USE_NORMALMAP_TANGENTSPACE ) && defined( USE_NORMALMAP )
    mat3 _v2w = mat3( viewMatrix );
    vec3 _wn = normalize( vec3( dot( _v2w[0], normal ), dot( _v2w[1], normal ), dot( _v2w[2], normal ) ) );
    vec3 _w = pow( abs( _wn ), vec3( uFabricSharp ) );
    _w /= ( _w.x + _w.y + _w.z );
    vec3 _p = vFabricPos * uFabricScale;
    vec3 _d = vec3( normalScale, 1.0 );
    vec3 _nx = ( texture2D( normalMap, _p.zy ).xyz * 2.0 - 1.0 ) * _d;
    vec3 _ny = ( texture2D( normalMap, _p.xz ).xyz * 2.0 - 1.0 ) * _d;
    vec3 _nz = ( texture2D( normalMap, _p.xy ).xyz * 2.0 - 1.0 ) * _d;
    vec3 _pert = _nx.zxy * _w.x + _ny.xzy * _w.y + _nz.xyz * _w.z;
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
  material.customProgramCacheKey = () => `${prevCacheKey ? prevCacheKey.call(material) : ''}|fabric-triplanar-v1`;
  material.onBeforeCompile = (shader, renderer) => {
    if (typeof prevCompile === 'function') prevCompile.call(material, shader, renderer);
    shader.uniforms.uFabricScale = { value: FABRIC_TRIPLEANAR.scale };
    shader.uniforms.uFabricSharp = { value: FABRIC_TRIPLEANAR.sharpness };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFabricPos;')
      .replace('#include <project_vertex>', VERT);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <normal_pars_fragment>', `#include <normal_pars_fragment>\n${PARS}`)
      .replace('#include <normal_fragment_maps>', NORMAL_MAPS);
  };
  material.needsUpdate = true;
  return true;
}
