import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import {
  FILMIC_GRADE_SHADER,
  POST_PROCESSING_CONFIG,
  disposeN8AOPass,
  resolveMsaaSamples,
  supportsN8AO,
} from '../src/engine/postProcessing.js';
import { SHADOW_RIG_CONFIG } from '../src/world/environmentSystem.js';
import { PRACTICAL_LIGHTS } from '../src/config/presets.js';
import {
  HEIGHT_FOG_UNIFORMS,
  MACRO_NOISE_PROFILES,
  applyHeightFogUniforms,
  applySurfaceEnhancements,
  buildSurfaceCacheKey,
  resolveHeightFogParams,
  resolveMacroNoiseProfile,
} from '../src/scene/macroNoise.js';
import {
  OPTICAL_WATER_PRESETS,
  WATER_CONFIG,
  applyWetStoneCoping,
  createNaturalLakeWater,
  createOpticalWaterMaterial,
  resolveOpticalWaterPreset,
  resolveWetStoneRule,
} from '../src/scene/waterSystem.js';
import { ARCH_GLASS_CONFIG, createMaterialEffects } from '../src/scene/materialEffects.js';
import { optimizeStaticBatches } from '../src/scene/staticBatcher.js';
import { composeAtmosphere } from '../src/config/atmosphereConfig.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function makeMockTextureLoader() {
  return {
    load(_url, onLoad) {
      const tex = new THREE.Texture();
      tex.image = { width: 4, height: 4 };
      if (onLoad) onLoad(tex);
      return tex;
    },
  };
}

test('postProcessing enforces AgX, WebGL2-only N8AO, SMAAPass after OutputPass, and warm calibrated defaults', () => {
  assert.equal(POST_PROCESSING_CONFIG.toneMapping, THREE.AgXToneMapping);
  assert.equal(POST_PROCESSING_CONFIG.outputColorSpace, THREE.SRGBColorSpace);
  // Sunfall S2: exposure mirrors the Blender AgX preset (-0.20 EV => 0.87) and equals the runtime
  // afternoon atmosphere so the first frame before `applyAtmosphere` matches the calibrated look.
  assert.ok(Math.abs(POST_PROCESSING_CONFIG.defaultExposure - 2 ** -0.2) < 0.01, 'AgX exposure must mirror the Blender preset (-0.20 EV)');
  assert.equal(POST_PROCESSING_CONFIG.defaultExposure, composeAtmosphere({ timeOfDay: 'afternoon' }).exposure);
  assert.ok(POST_PROCESSING_CONFIG.look.contrast > 1 && POST_PROCESSING_CONFIG.look.contrast < 1.3, 'display look approximates AgX Medium High Contrast');
  assert.ok(POST_PROCESSING_CONFIG.bloom.threshold >= 0.92, 'bloom threshold must avoid milky white wall glow');
  assert.ok(POST_PROCESSING_CONFIG.bloom.strength >= 0.15 && POST_PROCESSING_CONFIG.bloom.strength <= 0.35);
  assert.equal(POST_PROCESSING_CONFIG.n8ao.gammaCorrection, false, 'OutputPass owns tone mapping & sRGB transfer');
  assert.equal(POST_PROCESSING_CONFIG.n8ao.transparencyAware, true);
  assert.ok(POST_PROCESSING_CONFIG.n8ao.intensity <= 2.0 && POST_PROCESSING_CONFIG.n8ao.aoRadius <= 1.25);

  assert.equal(resolveMsaaSamples({ isWebGL2: true, maxSamples: 8 }), 4);
  assert.equal(resolveMsaaSamples({ isWebGL2: true, maxSamples: 2 }), 2);
  assert.equal(resolveMsaaSamples({ isWebGL2: true, maxSamples: 0 }), 0);
  assert.equal(resolveMsaaSamples({ isWebGL2: false, maxSamples: 8 }), 0);
  assert.equal(resolveMsaaSamples(null), 0);

  // N8AOPass uses GLSL3 texelFetch and MUST require WebGL2 even if WebGL1 has WEBGL_depth_texture
  assert.equal(supportsN8AO({ capabilities: { isWebGL2: true } }), true);
  assert.equal(supportsN8AO({ capabilities: { isWebGL2: false }, extensions: { get: () => ({}) } }), false);
  assert.equal(supportsN8AO(null), false);

  // Verify pass order: OutputPass -> DisplayLookShader (sRGB-domain AgX look) -> SMAAPass
  const src = fs.readFileSync(path.resolve(__dirname, '../src/engine/postProcessing.js'), 'utf8');
  const outputIdx = src.indexOf('composer.addPass(outputPass)');
  const lookIdx = src.indexOf('composer.addPass(displayLookPass)');
  const smaaIdx = src.indexOf('composer.addPass(smaaPass)');
  assert.ok(outputIdx > 0 && lookIdx > outputIdx, 'DisplayLookShader must run strictly after OutputPass (sRGB domain)');
  assert.ok(smaaIdx > lookIdx, 'SMAAPass must be added strictly after OutputPass and the display look');

  assert.ok(FILMIC_GRADE_SHADER.uniforms.uVignetteIntensity.value > 0);
  assert.ok(FILMIC_GRADE_SHADER.fragmentShader.includes('ignDither'));
});

test('disposeN8AOPass explicitly disposes all internal render targets, depth textures, atlas, quads, and materials', () => {
  const disposed = [];
  const track = (label) => ({ dispose: () => disposed.push(label) });
  const trackRt = (label, withDepth = false) => ({
    dispose: () => disposed.push(label),
    ...(withDepth ? { depthTexture: track(`${label}.depthTexture`) } : {}),
  });
  const trackQuad = (label) => ({
    dispose: () => disposed.push(label),
    material: track(`${label}.material`),
    _mesh: { material: track(`${label}.meshMat`), geometry: track(`${label}.meshGeo`) },
  });

  const fakePass = {
    beautyRenderTarget: trackRt('beauty', true),
    writeTargetInternal: trackRt('write'),
    readTargetInternal: trackRt('read'),
    outputTargetInternal: trackRt('output'),
    accumulationRenderTarget: trackRt('accum'),
    transparencyRenderTargetDWFalse: trackRt('transFalse'),
    transparencyRenderTargetDWTrue: trackRt('transTrue', true),
    depthDownsampleTarget: trackRt('depthDownsample'),
    depthMipAtlas: {
      dispose: () => disposed.push('atlas'),
      target: trackRt('atlas.target'),
      quad: trackQuad('atlas.quad'),
    },
    bluenoise: track('bluenoise'),
    accumulationQuad: trackQuad('accumQuad'),
    depthDownsampleQuad: trackQuad('depthDownsampleQuad'),
    depthCopyPass: trackQuad('depthCopyPass'),
    effectShaderQuad: trackQuad('effectShaderQuad'),
    poissonBlurQuad: trackQuad('poissonBlurQuad'),
    effectCompositerQuad: trackQuad('effectCompositerQuad'),
    copyQuad: trackQuad('copyQuad'),
    standardDenoiseMaterial: track('stdDenoiseMat'),
    neuralDenoiseMaterial: track('neuralDenoiseMat'),
    standardCompositerMaterial: track('stdCompMat'),
    neuralCompositerMaterial: track('neuralCompMat'),
    dispose: () => disposed.push('pass'),
  };

  disposeN8AOPass(fakePass);
  for (const required of [
    'beauty', 'beauty.depthTexture', 'write', 'read', 'accum',
    'transFalse', 'transTrue', 'transTrue.depthTexture', 'depthDownsample',
    'atlas', 'atlas.target', 'bluenoise', 'effectShaderQuad.material',
    'effectCompositerQuad.meshGeo', 'stdDenoiseMat', 'pass',
  ]) {
    assert.ok(disposed.includes(required), `missing disposal for ${required}`);
  }
});

test('shadow rig uses 4096 sun map, neutral warm-stone hemi ground, and single hearth shadow caster', () => {
  assert.equal(SHADOW_RIG_CONFIG.targetSunMapSize, 4096);
  assert.ok(SHADOW_RIG_CONFIG.frustumHalfExtent <= 32, 'frustum tightened for <1.6 cm/texel density');
  assert.ok(SHADOW_RIG_CONFIG.normalBias > 0);
  assert.equal(SHADOW_RIG_CONFIG.accentShadowCount, 1, 'only living hearth casts point shadows to avoid soffit dark bands');
  assert.equal(SHADOW_RIG_CONFIG.hemiGroundColor, '#767268', 'neutral warm stone avoids greenish-olive soffit tint');
  assert.ok(PRACTICAL_LIGHTS[1].pos[1] <= 2.7, 'living pendant fill light sits below ceiling soffit');
});

test('macroNoise normalizes FBM around 0.5, builds stable cache keys, and injects world-space noise & height fog', () => {
  assert.equal(resolveMacroNoiseProfile('PlasterWhite')?.key, 'plaster');
  assert.equal(resolveMacroNoiseProfile('BluestonePaver')?.key, 'stone');
  assert.equal(resolveMacroNoiseProfile('RoofSlateTile')?.key, 'roof');
  assert.equal(resolveMacroNoiseProfile('WoodTeakDeck')?.key, 'wood');
  assert.equal(resolveMacroNoiseProfile('GrassLawn')?.key, 'ground');
  assert.equal(resolveMacroNoiseProfile('WarmLanternGlow'), null);

  assert.equal(buildSurfaceCacheKey(MACRO_NOISE_PROFILES.plaster, true), 'surface-v1:plaster:hf1');
  assert.equal(buildSurfaceCacheKey(null, true), 'surface-v1:none:hf1');

  const mat = new THREE.MeshStandardMaterial({ name: 'PlasterWhite', color: 0xf4f0e8, roughness: 0.85 });
  const first = applySurfaceEnhancements(mat, { enableHeightFog: true });
  assert.equal(first.profile.key, 'plaster');
  assert.equal(mat.customProgramCacheKey(), 'surface-v1:plaster:hf1');
  assert.equal(applySurfaceEnhancements(mat, { enableHeightFog: true }), null, 'must be idempotent');

  const fakeShader = {
    uniforms: {},
    vertexShader: '#include <common>\nvoid main() {\n#include <project_vertex>\n}',
    fragmentShader: '#include <common>\nvoid main() {\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <fog_fragment>\n}',
  };
  mat.onBeforeCompile(fakeShader, null);
  assert.ok(fakeShader.vertexShader.includes('vSurfaceWorldPos'));
  assert.ok(fakeShader.fragmentShader.includes('return v / 0.9407;'), 'macroFbm must normalize octave sum to ~0.5 mean');
  assert.ok(fakeShader.fragmentShader.includes('uHeightFogFalloff'));
  assert.equal(fakeShader.uniforms.uHeightFogBaseY, HEIGHT_FOG_UNIFORMS.uHeightFogBaseY);

  // Verify the normalized 3-octave FBM weight sum centers a 0.5 mean signal at ~0.500
  const weightSum = 0.55 + 0.55 * 0.48 + 0.55 * 0.48 * 0.48;
  assert.ok(Math.abs((0.5 * weightSum) / 0.9407 - 0.5) < 1e-4);

  const mistParams = applyHeightFogUniforms(composeAtmosphere({ season: 'spring', weather: 'mist', timeOfDay: 'morning' }));
  const clearParams = resolveHeightFogParams(composeAtmosphere({ season: 'spring', weather: 'clear', timeOfDay: 'afternoon' }));
  assert.ok(mistParams.lakeBoost > clearParams.lakeBoost);
  assert.equal(HEIGHT_FOG_UNIFORMS.uHeightFogLakeBoost.value, mistParams.lakeBoost);
});

test('waterSystem clamps Water_Natural reflection UVs, guards N8AO double render, and makes Onsen translucent', () => {
  assert.equal(WATER_CONFIG.naturalReflectionSize, 1024);
  assert.ok(WATER_CONFIG.naturalDistortionScale <= 0.85);
  assert.ok(WATER_CONFIG.naturalWaveSize >= 3.5);
  assert.ok(WATER_CONFIG.naturalFresnelF0 > 0.01 && WATER_CONFIG.naturalFresnelF0 < 0.05);

  const sunLight = new THREE.DirectionalLight('#fff5e2', 2.5);
  sunLight.position.set(-26, 38, 24);
  const natWater = createNaturalLakeWater({
    size: new THREE.Vector3(40, 0.1, 30),
    center: new THREE.Vector3(0, -1.15, 24),
    waterNormalTex: new THREE.Texture(),
    sunLight,
  });
  assert.equal(natWater.userData.cannotReceiveAO, true);
  assert.equal(natWater.material.customProgramCacheKey(), 'natural-lake-water-v2');
  assert.ok(natWater.material.fragmentShader.includes('min( 1.0 / max( distance, 1.0 ), 0.08 )'));
  assert.ok(natWater.material.fragmentShader.includes('clamp( mirrorCoord.xy / mirrorCoord.w + distortion, vec2( 0.004 ), vec2( 0.996 ) )'));

  // N8AO transparency pass sets renderer.autoClearDepth = false; guarded reflection must skip re-render
  let reflectionRenderCalls = 0;
  const fakeRenderer = {
    autoClearDepth: false,
    autoClear: true,
    xr: { enabled: false },
    shadowMap: { autoUpdate: false },
    state: { buffers: { depth: { setMask() {} } }, viewport() {} },
    getRenderTarget: () => null,
    setRenderTarget() {},
    clear() {},
    render: () => { reflectionRenderCalls += 1; },
  };
  const cam = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
  cam.position.set(0, 10, 30);
  cam.updateMatrixWorld(true);
  natWater.updateMatrixWorld(true);
  natWater.onBeforeRender(fakeRenderer, new THREE.Scene(), cam);
  assert.equal(reflectionRenderCalls, 0, 'must skip reflection render during N8AO transparency pass');
  fakeRenderer.autoClearDepth = true;
  natWater.onBeforeRender(fakeRenderer, new THREE.Scene(), cam);
  assert.equal(reflectionRenderCalls, 1, 'must render reflection once during beauty pass');

  // Optical water presets & Onsen S8 calibration (jade-teal body + covered-roof sky reflection damping)
  assert.equal(resolveOpticalWaterPreset('Water_Artificial'), OPTICAL_WATER_PRESETS.artificial);
  assert.equal(resolveOpticalWaterPreset('Courtyard_MirrorPool_Water'), OPTICAL_WATER_PRESETS.mirrorPool);
  assert.equal(resolveOpticalWaterPreset('Onsen2F_Water'), OPTICAL_WATER_PRESETS.onsen);
  assert.equal(resolveOpticalWaterPreset('Study_BambooFountain_Water'), OPTICAL_WATER_PRESETS.bambooFountain);
  assert.ok(OPTICAL_WATER_PRESETS.onsen.minOpacity >= 0.65 && OPTICAL_WATER_PRESETS.onsen.minOpacity <= 0.85);
  assert.ok(OPTICAL_WATER_PRESETS.onsen.normalScale >= 0.10 && OPTICAL_WATER_PRESETS.onsen.normalScale <= 0.25);
  assert.ok(OPTICAL_WATER_PRESETS.onsen.skyReflectScale > 0.1 && OPTICAL_WATER_PRESETS.onsen.skyReflectScale <= 0.5);

  const entry = createOpticalWaterMaterial({
    meshName: 'Onsen2F_Water',
    size: new THREE.Vector3(1.7, 0.02, 1.4),
    center: new THREE.Vector3(-11.5, 4.45, -13.2),
    waterNormalTex: new THREE.Texture(),
  });
  assert.ok(entry.mat.isMeshPhysicalMaterial);
  assert.equal(entry.mat.metalness, 0);
  assert.equal(entry.mat.ior, 1.333);
  assert.equal(entry.mat.clearcoat, 0);
  assert.equal(entry.mat.customProgramCacheKey(), 'optical-water-v2:onsen');

  const fakeShader = {
    uniforms: {},
    vertexShader: '#include <common>\nvoid main() {\n#include <project_vertex>\n}',
    fragmentShader: '#include <common>\nvoid main() {\n#include <normal_fragment_maps>\n#include <color_fragment>\n}',
  };
  entry.mat.onBeforeCompile(fakeShader);
  assert.ok(fakeShader.fragmentShader.includes('wVoronoiCaustic'));
  assert.ok(fakeShader.fragmentShader.includes('0.35, 0.98'), 'alpha clamp floor must allow translucent onsen water');
  assert.equal('uHeightFogBaseY' in fakeShader.uniforms, false, 'unused height fog uniforms must not be bound');

  // Wet stone coping & instancing guard
  assert.ok(resolveWetStoneRule('Onsen2F_RimS'));
  assert.equal(resolveWetStoneRule('PlasterWall_Main'), null);
  const rimMat = new THREE.MeshStandardMaterial({ name: 'PlinthGranite', color: 0x808080, roughness: 0.72 });
  const rimA = new THREE.Mesh(new THREE.BoxGeometry(1, 0.5, 0.2), rimMat);
  rimA.name = 'Onsen2F_RimS';
  const rimB = new THREE.Mesh(new THREE.BoxGeometry(1, 0.5, 0.2), rimMat);
  rimB.name = 'Onsen2F_RimN';
  const cache = new Map();
  assert.equal(applyWetStoneCoping(rimA, cache), true);
  assert.equal(applyWetStoneCoping(rimB, cache), true);
  assert.equal(rimA.material, rimB.material);
  const wetShader = {
    uniforms: {},
    vertexShader: '#include <common>\nvoid main() {\n#include <project_vertex>\n}',
    fragmentShader: '#include <common>\nvoid main() {\n#include <color_fragment>\n#include <roughnessmap_fragment>\n}',
  };
  rimA.material.onBeforeCompile(wetShader, null);
  assert.ok(wetShader.vertexShader.includes('#ifdef USE_INSTANCING'));
});

test('materialEffects sets cannotReceiveAO on optical water, swaps aoMap in paletteApplier, and upgrades ArchGlass', () => {
  const scene = new THREE.Scene();
  const sunLight = new THREE.DirectionalLight('#ffffff', 2.0);
  const fx = createMaterialEffects({ scene, sunLight, textureLoader: makeMockTextureLoader() });

  const onsenWater = new THREE.Mesh(
    new THREE.PlaneGeometry(1.7, 1.4),
    new THREE.MeshStandardMaterial({ name: 'WaterArtificial' })
  );
  onsenWater.name = 'Onsen2F_Water';
  fx.registerMeshMaterial(onsenWater);
  assert.equal(onsenWater.userData.cannotReceiveAO, true);

  const baseGlass = new THREE.MeshStandardMaterial({ name: 'ArchGlass', transparent: true, opacity: 0.25 });
  const paneA = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), baseGlass);
  const paneB = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), baseGlass);
  fx.registerMeshMaterial(paneA);
  fx.registerMeshMaterial(paneB);
  assert.ok(paneA.material.isMeshPhysicalMaterial);
  assert.equal(paneA.material, paneB.material);
  assert.equal(paneA.material.ior, ARCH_GLASS_CONFIG.ior);
  assert.equal(paneA.material.specularIntensity, ARCH_GLASS_CONFIG.specularIntensity);

  // Palette applier must swap aoMap along with map/normalMap/roughnessMap
  const plasterAo = new THREE.Texture();
  const teakAo = new THREE.Texture();
  const plasterMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ name: 'PlasterWhite', map: new THREE.Texture(), aoMap: plasterAo })
  );
  const teakMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ name: 'WoodTeakDeck', map: new THREE.Texture(), aoMap: teakAo })
  );
  fx.registerMeshMaterial(plasterMesh);
  fx.registerMeshMaterial(teakMesh);

  const clearSpring = composeAtmosphere({ season: 'spring', weather: 'clear', timeOfDay: 'afternoon' });
  fx.applyColorPalette('nordic', clearSpring, false);
  assert.equal(plasterMesh.material.aoMap, teakAo, 'nordic style must swap PlasterWhite aoMap to teak aoMap');
  fx.applyColorPalette('jiangnan', clearSpring, false);
  assert.equal(plasterMesh.material.aoMap, plasterAo, 'jiangnan style must restore PlasterWhite aoMap');
});

test('staticBatcher preserves uv1 lightmap coordinates when merging static batches', () => {
  const scene = new THREE.Scene();
  const mat = new THREE.MeshStandardMaterial({ name: 'PlasterWhite' });
  const g1 = new THREE.BoxGeometry(1, 1, 1);
  g1.setAttribute('uv1', new THREE.Float32BufferAttribute(new Float32Array(g1.attributes.position.count * 2).fill(0.5), 2));
  const g2 = new THREE.BoxGeometry(1, 1, 1);
  const m1 = new THREE.Mesh(g1, mat);
  const m2 = new THREE.Mesh(g2, mat);
  scene.add(m1, m2);

  const originalMaterials = new Map([[m1, { mat, isGlass: false }], [m2, { mat, isGlass: false }]]);
  const collectionBuckets = new Map([['Ground_Floor', [m1, m2]]]);
  const mergeCandidates = new Map([['Ground_Floor::test::0', { colName: 'Ground_Floor', mat, isGlass: false, meshes: [m1, m2] }]]);

  const { mergedBatchCount } = optimizeStaticBatches({ mergeCandidates, scene, collectionBuckets, originalMaterials });
  assert.equal(mergedBatchCount, 1);
  const merged = collectionBuckets.get('Ground_Floor')[0];
  assert.ok(merged.geometry.attributes.uv1, 'merged static batch must preserve uv1 attribute for Sprint 2 lightmaps');
});
