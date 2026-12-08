import * as THREE from 'three';
import { Water } from 'three/examples/jsm/objects/Water.js';
import { HEIGHT_FOG_UNIFORMS } from './macroNoise.js';

export const WATER_CONFIG = Object.freeze({
  naturalReflectionSize: 1024,
  naturalDistortionScale: 1.85,
  naturalWaveSize: 2.1,
  naturalFresnelF0: 0.028,
});

export const OPTICAL_WATER_PRESETS = Object.freeze({
  artificial: Object.freeze({
    key: 'artificial',
    shallowColor: 0x2b7e76,
    deepColor: 0x0b3a42,
    absorption: Object.freeze([0.62, 0.24, 0.28]),
    depthScale: 1.35,
    causticStrength: 0.22,
    edgeFoamStrength: 0.22,
    edgeWidth: 0.36,
    rippleScale: 0.72,
    normalScale: 0.20,
    minOpacity: 0.78,
    flowX: 0.045,
    flowY: 0.032,
  }),
  mirrorPool: Object.freeze({
    key: 'mirrorPool',
    shallowColor: 0x102c34,
    deepColor: 0x041319,
    absorption: Object.freeze([0.88, 0.64, 0.58]),
    depthScale: 1.65,
    causticStrength: 0.08,
    edgeFoamStrength: 0.14,
    edgeWidth: 0.16,
    rippleScale: 0.95,
    normalScale: 0.085,
    minOpacity: 0.90,
    flowX: 0.022,
    flowY: 0.016,
  }),
  onsen: Object.freeze({
    key: 'onsen',
    shallowColor: 0x26625e,
    deepColor: 0x0c3136,
    absorption: Object.freeze([0.52, 0.22, 0.24]),
    depthScale: 1.25,
    causticStrength: 0.30,
    edgeFoamStrength: 0.16,
    edgeWidth: 0.11,
    rippleScale: 2.1,
    normalScale: 0.26,
    minOpacity: 0.72,
    flowX: 0.12,
    flowY: -0.09,
  }),
  bambooFountain: Object.freeze({
    key: 'bambooFountain',
    shallowColor: 0x2e7b78,
    deepColor: 0x0e444b,
    absorption: Object.freeze([0.52, 0.22, 0.25]),
    depthScale: 1.15,
    causticStrength: 0.28,
    edgeFoamStrength: 0.28,
    edgeWidth: 0.10,
    rippleScale: 2.2,
    normalScale: 0.15,
    minOpacity: 0.80,
    flowX: 0.16,
    flowY: -0.12,
  }),
});

export { WET_COPING_RULES, resolveWetStoneRule, applyWetStoneCoping } from './wetStoneCoping.js';

export function resolveOpticalWaterPreset(meshName = '') {
  if (meshName.includes('MirrorPool')) return OPTICAL_WATER_PRESETS.mirrorPool;
  if (meshName.includes('Onsen2F_Water')) return OPTICAL_WATER_PRESETS.onsen;
  if (meshName.includes('BambooFountain_Water')) return OPTICAL_WATER_PRESETS.bambooFountain;
  return OPTICAL_WATER_PRESETS.artificial;
}

const OPTICAL_WATER_HELPERS_GLSL = /* glsl */ `
float wHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float wVoronoiCaustic(vec2 p, float t) {
  vec2 n = floor(p);
  vec2 f = fract(p);
  float md = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      float h = wHash(n + g);
      vec2 o = 0.5 + 0.42 * sin(t * 1.15 + 6.2831 * vec2(h, fract(h * 17.3)));
      vec2 r = g + o - f;
      md = min(md, dot(r, r));
    }
  }
  return pow(clamp(1.0 - sqrt(md), 0.0, 1.0), 3.0);
}
`;

/**
 * Create upgraded 1024x1024 planar-reflection South Lake Water mesh with
 * physical Fresnel (F0 = 0.028) and crisp sun specular glint.
 */
export function createNaturalLakeWater({ size, center, waterNormalTex, sunLight }) {
  const water = new Water(new THREE.PlaneGeometry(size.x, size.z), {
    textureWidth: WATER_CONFIG.naturalReflectionSize,
    textureHeight: WATER_CONFIG.naturalReflectionSize,
    waterNormals: waterNormalTex,
    sunDirection: sunLight.position.clone().normalize(),
    sunColor: 0xfff5e2,
    waterColor: 0x0a3c48,
    distortionScale: WATER_CONFIG.naturalDistortionScale,
    fog: true,
  });

  if (water.material?.uniforms?.size) {
    water.material.uniforms.size.value = WATER_CONFIG.naturalWaveSize;
  }
  if (water.material?.fragmentShader) {
    water.material.fragmentShader = water.material.fragmentShader
      .replace(
        'sunLight( surfaceNormal, eyeDirection, 100.0, 2.0, 0.5, diffuseLight, specularLight );',
        'sunLight( surfaceNormal, eyeDirection, 220.0, 2.6, 0.35, diffuseLight, specularLight );'
      )
      .replace('float rf0 = 0.3;', `float rf0 = ${WATER_CONFIG.naturalFresnelF0};`)
      .replace(
        '( vec3( 0.1 ) + reflectionSample * 0.9 + reflectionSample * specularLight )',
        '( reflectionSample * 0.96 + specularLight * 0.65 )'
      );
    water.material.needsUpdate = true;
  }

  water.rotation.x = -Math.PI / 2;
  water.position.copy(center);
  water.userData.cannotReceiveAO = true;
  return water;
}

/**
 * Create a custom optical MeshPhysicalMaterial for architectural water features
 * (pond, mirror pool, onsen, bamboo fountain) featuring Beer-Lambert depth
 * absorption, Schlick Fresnel (F0=0.02), dual-layer world-space normal ripples,
 * Voronoi caustics, and soft shoreline meniscus transition.
 */
export function createOpticalWaterMaterial({ meshName, size, center, waterNormalTex }) {
  const preset = resolveOpticalWaterPreset(meshName);
  const isArtLake = meshName.includes('Artificial');
  const isMirrorPool = preset.key === 'mirrorPool';
  const fixedColor = isArtLake ? null : preset.deepColor;
  const defaultColor = preset.deepColor;

  const normCopy = waterNormalTex.clone();
  normCopy.wrapS = normCopy.wrapT = THREE.RepeatWrapping;
  normCopy.repeat.set(Math.max(1.5, size.x * preset.rippleScale * 0.45), Math.max(1.5, size.z * preset.rippleScale * 0.45));
  normCopy.needsUpdate = true;

  const uniforms = {
    uWaterTime: { value: 0 },
    uWaterCenter: { value: center.clone() },
    uWaterHalfSize: { value: new THREE.Vector2(Math.max(0.25, size.x * 0.5), Math.max(0.25, size.z * 0.5)) },
    uShallowColor: { value: new THREE.Color(preset.shallowColor) },
    uAbsorption: { value: new THREE.Vector3(...preset.absorption) },
    uDepthScale: { value: preset.depthScale },
    uCausticStrength: { value: preset.causticStrength },
    uEdgeFoamStrength: { value: preset.edgeFoamStrength },
    uEdgeWidth: { value: preset.edgeWidth },
    uRippleScale: { value: preset.rippleScale },
    uFlowVel: { value: new THREE.Vector2(preset.flowX, preset.flowY) },
    uMinOpacity: { value: preset.minOpacity },
    uSunColor: { value: new THREE.Color(0xfff5e2) },
  };

  const mat = new THREE.MeshPhysicalMaterial({
    name: `OpticalWater_${preset.key}`,
    color: fixedColor ?? defaultColor,
    roughness: isMirrorPool ? 0.03 : 0.06,
    metalness: 0.0,
    ior: 1.333,
    specularIntensity: 1.0,
    clearcoat: isMirrorPool ? 0.9 : 0.45,
    clearcoatRoughness: isMirrorPool ? 0.03 : 0.08,
    envMapIntensity: isMirrorPool ? 2.1 : 1.35,
    normalMap: normCopy,
    normalScale: new THREE.Vector2(preset.normalScale, preset.normalScale),
    transparent: true,
    opacity: preset.minOpacity,
    side: THREE.DoubleSide,
  });

  const cacheKey = `optical-water-v1:${preset.key}`;
  mat.customProgramCacheKey = () => cacheKey;
  mat.userData = { ...mat.userData, opticalWaterPreset: preset.key, uniforms };

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, HEIGHT_FOG_UNIFORMS);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vWaterWorldPos;\nvarying vec3 vWaterTanX;\nvarying vec3 vWaterTanZ;'
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vWaterWorldPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
        vWaterTanX = normalize( ( viewMatrix * vec4( 1.0, 0.0, 0.0, 0.0 ) ).xyz );
        vWaterTanZ = normalize( ( viewMatrix * vec4( 0.0, 0.0, 1.0, 0.0 ) ).xyz );`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWaterWorldPos;
        varying vec3 vWaterTanX;
        varying vec3 vWaterTanZ;
        uniform float uWaterTime;
        uniform vec3 uWaterCenter;
        uniform vec2 uWaterHalfSize;
        uniform vec3 uShallowColor;
        uniform vec3 uAbsorption;
        uniform float uDepthScale;
        uniform float uCausticStrength;
        uniform float uEdgeFoamStrength;
        uniform float uEdgeWidth;
        uniform float uRippleScale;
        uniform vec2 uFlowVel;
        uniform float uMinOpacity;
        uniform vec3 uSunColor;
        ${OPTICAL_WATER_HELPERS_GLSL}`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#ifdef USE_NORMALMAP
          vec2 _wUv1 = vWaterWorldPos.xz * uRippleScale + uFlowVel * uWaterTime;
          vec2 _wUv2 = (vWaterWorldPos.xz * uRippleScale * 1.43) * mat2(0.82, -0.57, 0.57, 0.82) - uFlowVel.yx * (uWaterTime * 0.78);
          vec3 _n1 = texture2D( normalMap, _wUv1 ).xyz * 2.0 - 1.0;
          vec3 _n2 = texture2D( normalMap, _wUv2 ).xyz * 2.0 - 1.0;
          vec2 _nSlope = (_n1.xy + _n2.xy) * 0.5 * normalScale;
          normal = normalize( normal + vWaterTanX * _nSlope.x + vWaterTanZ * _nSlope.y );
        #endif`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 _wRel = abs(vWaterWorldPos.xz - uWaterCenter.xz) / max(uWaterHalfSize, vec2(0.25));
        float _wEdgeDist = clamp(1.0 - max(_wRel.x, _wRel.y), 0.0, 1.0);
        float _wEdgeMeters = _wEdgeDist * min(uWaterHalfSize.x, uWaterHalfSize.y);
        float _wDepth = smoothstep(0.0, max(uEdgeWidth * 2.6, 0.35), _wEdgeMeters) * uDepthScale;
        vec3 _wViewDir = normalize(cameraPosition - vWaterWorldPos);
        float _wNdotV = max(dot(vec3(0.0, 1.0, 0.0), _wViewDir), 0.08);
        float _wFresnel = 0.02 + 0.98 * pow(1.0 - _wNdotV, 5.0);
        float _wOpticalPath = (_wDepth + 0.25) / max(_wNdotV, 0.22);
        vec3 _wTransmit = exp(-uAbsorption * _wOpticalPath);
        vec3 _wBodyColor = mix(diffuseColor.rgb, uShallowColor, clamp(dot(_wTransmit, vec3(0.333)), 0.0, 1.0));
        float _wCausticA = wVoronoiCaustic(vWaterWorldPos.xz * (uRippleScale * 2.4) + uFlowVel * uWaterTime * 0.9, uWaterTime);
        float _wCausticB = wVoronoiCaustic(vWaterWorldPos.xz * (uRippleScale * 3.6) - uFlowVel.yx * uWaterTime * 0.7, uWaterTime * 1.15);
        float _wCaustic = (_wCausticA * 0.6 + _wCausticB * 0.4) * uCausticStrength * (1.0 - _wFresnel) * exp(-_wDepth * 0.45);
        float _wMeniscus = (1.0 - smoothstep(0.0, max(uEdgeWidth, 0.06), _wEdgeMeters)) * uEdgeFoamStrength;
        diffuseColor.rgb = _wBodyColor + uSunColor * _wCaustic + vec3(0.76, 0.84, 0.85) * _wMeniscus * 0.45;
        diffuseColor.a = clamp(mix(uMinOpacity, 0.96, _wFresnel) + _wMeniscus * 0.14, 0.65, 0.98);`
      );
  };

  return {
    mat,
    uniforms,
    preset,
    speedX: preset.flowX,
    speedY: preset.flowY,
    fixedColor,
    defaultColor,
    isArtLake,
  };
}
