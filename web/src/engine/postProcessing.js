import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { DISPLAY_LOOK_CONFIG, DISPLAY_LOOK_SHADER } from './displayLook.js';

export const POST_PROCESSING_CONFIG = Object.freeze({
  toneMapping: THREE.AgXToneMapping,
  outputColorSpace: THREE.SRGBColorSpace,
  defaultExposure: 0.87,
  maxMsaaSamples: 4,
  bloom: Object.freeze({ threshold: 0.98, strength: 0.19, radius: 0.46 }),
  grading: Object.freeze({
    vignetteIntensity: 0.15,
    vignetteSoftness: 0.64,
    highlightTint: Object.freeze([1.018, 1.005, 0.984]),
    shadowTint: Object.freeze([0.99, 0.992, 1.005]),
    contrast: 1.0,
    saturation: 1.04,
    ditherStrength: 1.0 / 255.0,
  }),
  look: DISPLAY_LOOK_CONFIG,
  n8ao: Object.freeze({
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

export function resolveMsaaSamples(capabilities, maxSamples = POST_PROCESSING_CONFIG.maxMsaaSamples) {
  if (!capabilities?.isWebGL2) return 0;
  const hwMax = Number(capabilities.maxSamples) || 0;
  return hwMax > 0 ? Math.min(maxSamples, hwMax) : 0;
}

export function supportsN8AO(renderer) {
  return Boolean(renderer?.capabilities?.isWebGL2);
}

export function disposeN8AOPass(pass) {
  if (!pass) return;
  const targets = [
    pass.beautyRenderTarget, pass.writeTargetInternal, pass.readTargetInternal,
    pass.outputTargetInternal, pass.accumulationRenderTarget,
    pass.transparencyRenderTargetDWFalse, pass.transparencyRenderTargetDWTrue,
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
    pass.accumulationQuad, pass.depthDownsampleQuad, pass.depthCopyPass,
    pass.effectShaderQuad, pass.poissonBlurQuad, pass.effectCompositerQuad, pass.copyQuad,
  ];
  for (const q of quads) {
    if (!q) continue;
    q.material?.dispose?.();
    q._mesh?.material?.dispose?.();
    q._mesh?.geometry?.dispose?.();
    q.dispose?.();
  }
  for (const mat of [
    pass.standardDenoiseMaterial, pass.neuralDenoiseMaterial,
    pass.standardCompositerMaterial, pass.neuralCompositerMaterial,
  ]) mat?.dispose?.();
  pass.dispose?.();
}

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
 * HDR EffectComposer pipeline with fast first-paint RenderPass startup and
 * deferred dynamic `n8ao` + `SMAAPass` attachment so the 106 KB AO chunk never
 * blocks initial page download or first frame presentation.
 */
export function createPostProcessingPipeline({ renderer, scene, camera, width, height }) {
  let curWidth = width;
  let curHeight = height;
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

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const { strength, radius, threshold } = POST_PROCESSING_CONFIG.bloom;
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), strength, radius, threshold);
  composer.addPass(bloomPass);

  const filmicGradePass = new ShaderPass(FILMIC_GRADE_SHADER);
  composer.addPass(filmicGradePass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  const displayLookPass = new ShaderPass(DISPLAY_LOOK_SHADER);
  composer.addPass(displayLookPass);

  let n8aoPass = null;
  let smaaPass = null;
  let aoPromise = null;
  let disposed = false;

  async function enableAOLazy() {
    if (aoPromise) return aoPromise;
    if (!supportsN8AO(renderer) || disposed) return false;
    aoPromise = (async () => {
      try {
        const [{ N8AOPass }, { SMAAPass }] = await Promise.all([
          import('n8ao'),
          import('three/examples/jsm/postprocessing/SMAAPass.js'),
        ]);
        if (disposed) return false;
        const dpr = renderer.getPixelRatio ? renderer.getPixelRatio() : 1;
        const pw = Math.max(1, Math.floor(curWidth * dpr));
        const ph = Math.max(1, Math.floor(curHeight * dpr));
        const ao = new N8AOPass(scene, camera, pw, ph);
        const cfg = POST_PROCESSING_CONFIG.n8ao;
        ao.setQualityMode(cfg.qualityMode);
        ao.configuration.aoRadius = cfg.aoRadius;
        ao.configuration.distanceFalloff = cfg.distanceFalloff;
        ao.configuration.intensity = cfg.intensity;
        ao.configuration.color.setHex(cfg.color);
        ao.configuration.halfRes = cfg.halfRes;
        ao.configuration.gammaCorrection = cfg.gammaCorrection;
        ao.configuration.transparencyAware = cfg.transparencyAware;

        const smaa = new SMAAPass(pw, ph);
        composer.passes[0] = ao;
        composer.addPass(smaa);
        n8aoPass = ao;
        smaaPass = smaa;
        pipeline.n8aoPass = ao;
        pipeline.smaaPass = smaa;
        pipeline.hasAO = true;
        composer.setSize(curWidth, curHeight);
        return true;
      } catch (err) {
        console.warn('[PostProcessing] Deferred N8AO mount skipped:', err?.message || err);
        return false;
      }
    })();
    return aoPromise;
  }

  function setSize(nextWidth, nextHeight) {
    curWidth = nextWidth;
    curHeight = nextHeight;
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
    disposed = true;
    disposeN8AOPass(n8aoPass);
    smaaPass?.dispose?.();
    bloomPass.dispose();
    filmicGradePass.dispose?.();
    outputPass.dispose();
    displayLookPass.dispose?.();
    composer.dispose();
    renderTarget.dispose();
  }

  const pipeline = {
    composer, renderTarget, n8aoPass, smaaPass, bloomPass, filmicGradePass,
    outputPass, displayLookPass, msaaSamples: samples, hasAO: false,
    enableAOLazy, setSize, setAOEnabled, dispose,
  };
  return pipeline;
}
