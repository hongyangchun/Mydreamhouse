import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { N8AOPass } from 'n8ao';
import { DISPLAY_LOOK_CONFIG, DISPLAY_LOOK_SHADER } from './displayLook.js';

export const POST_PROCESSING_CONFIG = Object.freeze({
  toneMapping: THREE.AgXToneMapping,
  outputColorSpace: THREE.SRGBColorSpace,
  // Sunfall S2: matches TIMES_OF_DAY.afternoon.exposure (Blender AgX preset is -0.20 EV).
  defaultExposure: 0.87,
  maxMsaaSamples: 4,
  bloom: Object.freeze({
    threshold: 0.98,
    strength: 0.19,
    radius: 0.46,
  }),
  grading: Object.freeze({
    vignetteIntensity: 0.15,
    vignetteSoftness: 0.64,
    highlightTint: Object.freeze([1.018, 1.005, 0.984]),
    shadowTint: Object.freeze([0.99, 0.992, 1.005]),
    contrast: 1.0,
    saturation: 1.04,
    ditherStrength: 1.0 / 255.0,
  }),
  // Sunfall S2: display-space look approximating Blender's `AgX - Medium High Contrast`
  // (numbers probed via PyOpenColorIO, see displayLook.js). three.js ships only the AgX base sigmoid.
  look: DISPLAY_LOOK_CONFIG,
  n8ao: Object.freeze({
    // Tuned for baked Cycles GI interiors: tight contact creases without double-darkening wide corners.
    aoRadius: 0.95,
    distanceFalloff: 0.85,
    intensity: 1.30,
    color: 0x181614,
    qualityMode: 'Medium',
    halfRes: false,
    gammaCorrection: false,
    transparencyAware: true,
  }),
});

/**
 * Resolve WebGL2 MSAA sample count with graceful fallback for WebGL1 or SwiftShader.
 */
export function resolveMsaaSamples(capabilities, maxSamples = POST_PROCESSING_CONFIG.maxMsaaSamples) {
  if (!capabilities?.isWebGL2) return 0;
  const hwMax = Number(capabilities.maxSamples) || 0;
  return hwMax > 0 ? Math.min(maxSamples, hwMax) : 0;
}

/**
 * N8AOPass shaders unconditionally use GLSL3 (texelFetch), so WebGL2 is required.
 */
export function supportsN8AO(renderer) {
  return Boolean(renderer?.capabilities?.isWebGL2);
}

/**
 * Explicitly dispose all internal GPU resources owned by an N8AOPass instance,
 * since N8AOPass inherits Pass.prototype.dispose() (a no-op).
 */
export function disposeN8AOPass(pass) {
  if (!pass) return;
  const targets = [
    pass.beautyRenderTarget,
    pass.writeTargetInternal,
    pass.readTargetInternal,
    pass.outputTargetInternal,
    pass.accumulationRenderTarget,
    pass.transparencyRenderTargetDWFalse,
    pass.transparencyRenderTargetDWTrue,
    pass.depthDownsampleTarget,
  ];
  for (const rt of targets) {
    if (!rt) continue;
    rt.depthTexture?.dispose?.();
    rt.dispose?.();
  }

  if (pass.depthMipAtlas) {
    pass.depthMipAtlas.target?.dispose?.();
    pass.depthMipAtlas.quad?.material?.dispose?.();
    pass.depthMipAtlas.quad?._mesh?.geometry?.dispose?.();
    pass.depthMipAtlas.quad?.dispose?.();
    pass.depthMipAtlas.dispose?.();
  }

  pass.bluenoise?.dispose?.();

  const quads = [
    pass.accumulationQuad,
    pass.depthDownsampleQuad,
    pass.depthCopyPass,
    pass.effectShaderQuad,
    pass.poissonBlurQuad,
    pass.effectCompositerQuad,
    pass.copyQuad,
  ];
  for (const q of quads) {
    if (!q) continue;
    q.material?.dispose?.();
    q._mesh?.material?.dispose?.();
    q._mesh?.geometry?.dispose?.();
    q.dispose?.();
  }

  const mats = [
    pass.standardDenoiseMaterial,
    pass.neuralDenoiseMaterial,
    pass.standardCompositerMaterial,
    pass.neuralCompositerMaterial,
  ];
  for (const mat of mats) mat?.dispose?.();

  pass.dispose?.();
}

/**
 * Lightweight linear-HDR filmic split-tone, gentle lens vignette, and anti-banding
 * triangular dither shader run right before OutputPass (AgX + sRGB).
 */
export const FILMIC_GRADE_SHADER = {
  name: 'FilmicGradeShader',
  uniforms: {
    tDiffuse: { value: null },
    uVignetteIntensity: { value: POST_PROCESSING_CONFIG.grading.vignetteIntensity },
    uVignetteSoftness: { value: POST_PROCESSING_CONFIG.grading.vignetteSoftness },
    uHighlightTint: { value: new THREE.Vector3(...POST_PROCESSING_CONFIG.grading.highlightTint) },
    uShadowTint: { value: new THREE.Vector3(...POST_PROCESSING_CONFIG.grading.shadowTint) },
    uContrast: { value: POST_PROCESSING_CONFIG.grading.contrast },
    uSaturation: { value: POST_PROCESSING_CONFIG.grading.saturation },
    uDitherStrength: { value: POST_PROCESSING_CONFIG.grading.ditherStrength },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uVignetteIntensity;
    uniform float uVignetteSoftness;
    uniform vec3 uHighlightTint;
    uniform vec3 uShadowTint;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uDitherStrength;
    varying vec2 vUv;

    float ignDither(vec2 fragCoord) {
      return fract(52.9829189 * fract(dot(fragCoord, vec2(0.06711056, 0.00583715))));
    }

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = max(texel.rgb, vec3(0.0));

      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float splitWeight = smoothstep(0.04, 0.75, luma);
      col *= mix(uShadowTint, uHighlightTint, splitWeight);

      float pivot = 0.18;
      vec3 midBoost = max(vec3(0.0), (col - pivot) * uContrast + pivot);
      col = mix(midBoost, col, smoothstep(0.95, 2.2, luma));
      float postLuma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = max(vec3(0.0), mix(vec3(postLuma), col, uSaturation));

      vec2 centered = (vUv - 0.5) * vec2(1.18, 1.0);
      float dist = length(centered);
      float vig = smoothstep(uVignetteSoftness, uVignetteSoftness + 0.55, dist);
      col *= 1.0 - vig * uVignetteIntensity;

      float n1 = ignDither(gl_FragCoord.xy);
      float n2 = ignDither(gl_FragCoord.xy + vec2(17.0, 31.0));
      col = max(vec3(0.0), col + (n1 - n2) * uDitherStrength);

      gl_FragColor = vec4(col, texel.a);
    }
  `,
};

/**
 * Create the HDR EffectComposer pipeline:
 * - WebGL2 multisampled HalfFloat render target (graceful fallback if maxSamples === 0)
 * - N8AOPass contact ambient occlusion on WebGL2 (with automatic RenderPass fallback)
 * - High-threshold UnrealBloomPass (emissives & sun glints only)
 * - Filmic split-tone / vignette / anti-banding ShaderPass
 * - OutputPass (AgX tone mapping + sRGB encoding)
 * - DisplayLookShader (AgX Medium-High-Contrast-like S-curve, sRGB domain)
 * - SMAAPass strictly after OutputPass when depth-buffered N8AO is active (operates in sRGB [0,1])
 */
export function createPostProcessingPipeline({
  renderer,
  scene,
  camera,
  width,
  height,
  enableAO = true,
}) {
  const pixelRatio = renderer.getPixelRatio ? renderer.getPixelRatio() : 1;
  const rtWidth = Math.max(1, Math.floor(width * pixelRatio));
  const rtHeight = Math.max(1, Math.floor(height * pixelRatio));
  const samples = resolveMsaaSamples(renderer.capabilities);

  const renderTarget = new THREE.WebGLRenderTarget(rtWidth, rtHeight, {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    samples,
  });

  const composer = new EffectComposer(renderer, renderTarget);
  composer.setPixelRatio(pixelRatio);
  composer.setSize(width, height);

  let n8aoPass = null;
  let smaaPass = null;
  const renderPass = new RenderPass(scene, camera);

  if (enableAO && supportsN8AO(renderer)) {
    try {
      n8aoPass = new N8AOPass(scene, camera, rtWidth, rtHeight);
      const aoCfg = POST_PROCESSING_CONFIG.n8ao;
      n8aoPass.setQualityMode(aoCfg.qualityMode);
      n8aoPass.configuration.aoRadius = aoCfg.aoRadius;
      n8aoPass.configuration.distanceFalloff = aoCfg.distanceFalloff;
      n8aoPass.configuration.intensity = aoCfg.intensity;
      n8aoPass.configuration.color.setHex(aoCfg.color);
      n8aoPass.configuration.halfRes = aoCfg.halfRes;
      n8aoPass.configuration.gammaCorrection = aoCfg.gammaCorrection;
      n8aoPass.configuration.transparencyAware = aoCfg.transparencyAware;
      composer.addPass(n8aoPass);
    } catch (err) {
      console.warn('[PostProcessing] N8AO unavailable, falling back to MSAA RenderPass:', err);
      n8aoPass = null;
      composer.addPass(renderPass);
    }
  } else {
    composer.addPass(renderPass);
  }

  const { strength, radius, threshold } = POST_PROCESSING_CONFIG.bloom;
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), strength, radius, threshold);
  composer.addPass(bloomPass);

  const filmicGradePass = new ShaderPass(FILMIC_GRADE_SHADER);
  composer.addPass(filmicGradePass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  const displayLookPass = new ShaderPass(DISPLAY_LOOK_SHADER);
  composer.addPass(displayLookPass);

  if (n8aoPass) {
    smaaPass = new SMAAPass(rtWidth, rtHeight);
    composer.addPass(smaaPass);
  }

  function setSize(nextWidth, nextHeight) {
    const dpr = renderer.getPixelRatio ? renderer.getPixelRatio() : 1;
    composer.setPixelRatio(dpr);
    composer.setSize(nextWidth, nextHeight);
  }

  function setAOEnabled(enabled) {
    if (!n8aoPass) return false;
    const active = Boolean(enabled);
    n8aoPass.configuration.intensity = active ? POST_PROCESSING_CONFIG.n8ao.intensity : 0;
    return active;
  }

  function dispose() {
    disposeN8AOPass(n8aoPass);
    smaaPass?.dispose?.();
    bloomPass.dispose();
    filmicGradePass.dispose?.();
    outputPass.dispose();
    displayLookPass.dispose?.();
    composer.dispose();
    renderTarget.dispose();
  }

  return {
    composer,
    renderTarget,
    n8aoPass,
    smaaPass,
    bloomPass,
    filmicGradePass,
    outputPass,
    displayLookPass,
    msaaSamples: samples,
    hasAO: Boolean(n8aoPass),
    setSize,
    setAOEnabled,
    dispose,
  };
}
