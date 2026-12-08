import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  FILMIC_GRADE_SHADER,
  POST_PROCESSING_CONFIG,
  resolveMsaaSamples,
  supportsDepthTexture,
} from '../src/engine/postProcessing.js';
import { SHADOW_RIG_CONFIG } from '../src/world/environmentSystem.js';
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
  createOpticalWaterMaterial,
  resolveOpticalWaterPreset,
  resolveWetStoneRule,
} from '../src/scene/waterSystem.js';
import { ARCH_GLASS_CONFIG, createMaterialEffects } from '../src/scene/materialEffects.js';
import { composeAtmosphere } from '../src/config/atmosphereConfig.js';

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

test('postProcessing config enforces AgX tone mapping, sRGB output, high-threshold bloom, and MSAA/depth fallbacks', () => {
  assert.equal(POST_PROCESSING_CONFIG.toneMapping, THREE.AgXToneMapping);
  assert.equal(POST_PROCESSING_CONFIG.outputColorSpace, THREE.SRGBColorSpace);
  assert.ok(POST_PROCESSING_CONFIG.bloom.threshold >= 0.92, 'bloom threshold must avoid milky white wall glow');
  assert.ok(POST_PROCESSING_CONFIG.bloom.strength >= 0.15 && POST_PROCESSING_CONFIG.bloom.strength <= 0.35);
  assert.equal(POST_PROCESSING_CONFIG.n8ao.gammaCorrection, false, 'OutputPass owns tone mapping & sRGB transfer');
  assert.equal(POST_PROCESSING_CONFIG.n8ao.transparencyAware, true);

  assert.equal(resolveMsaaSamples({ isWebGL2: true, maxSamples: 8 }), 4);
  assert.equal(resolveMsaaSamples({ isWebGL2: true, maxSamples: 2 }), 2);
  assert.equal(resolveMsaaSamples({ isWebGL2: true, maxSamples: 0 }), 0);
  assert.equal(resolveMsaaSamples({ isWebGL2: false, maxSamples: 8 }), 0);
  assert.equal(resolveMsaaSamples(null), 0);

  assert.equal(supportsDepthTexture({ capabilities: { isWebGL2: true } }), true);
  assert.equal(supportsDepthTexture({ capabilities: { isWebGL2: false }, extensions: { get: () => ({}) } }), true);
  assert.equal(supportsDepthTexture({ capabilities: { isWebGL2: false }, extensions: { get: () => null } }), false);

  assert.ok(FILMIC_GRADE_SHADER.uniforms.uVignetteIntensity.value > 0);
  assert.ok(FILMIC_GRADE_SHADER.fragmentShader.includes('ignDither'));
});

test('shadow rig config upgrades sun map size to 4096 with tightened frustum and interior shadow casters', () => {
  assert.equal(SHADOW_RIG_CONFIG.targetSunMapSize, 4096);
  assert.ok(SHADOW_RIG_CONFIG.frustumHalfExtent <= 32, 'frustum tightened for <1.6 cm/texel density');
  assert.ok(SHADOW_RIG_CONFIG.normalBias > 0);
  assert.ok(SHADOW_RIG_CONFIG.accentShadowCount >= 1);
  assert.ok(SHADOW_RIG_CONFIG.accentShadowMapSize >= 512);
});

test('macroNoise resolves architectural profiles, builds stable cache keys, and injects world-space noise & height fog', () => {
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
  assert.ok(fakeShader.fragmentShader.includes('macroFbm'));
  assert.ok(fakeShader.fragmentShader.includes('uHeightFogFalloff'));
  assert.equal(fakeShader.uniforms.uHeightFogBaseY, HEIGHT_FOG_UNIFORMS.uHeightFogBaseY);

  const mistParams = applyHeightFogUniforms(composeAtmosphere({ season: 'spring', weather: 'mist', timeOfDay: 'morning' }));
  const clearParams = resolveHeightFogParams(composeAtmosphere({ season: 'spring', weather: 'clear', timeOfDay: 'afternoon' }));
  assert.ok(mistParams.lakeBoost > clearParams.lakeBoost);
  assert.equal(HEIGHT_FOG_UNIFORMS.uHeightFogLakeBoost.value, mistParams.lakeBoost);
});

test('waterSystem builds physical optical water shaders for all water features and darkened wet-stone coping', () => {
  assert.equal(WATER_CONFIG.naturalReflectionSize, 1024);
  assert.ok(WATER_CONFIG.naturalFresnelF0 > 0.01 && WATER_CONFIG.naturalFresnelF0 < 0.05);

  assert.equal(resolveOpticalWaterPreset('Water_Artificial'), OPTICAL_WATER_PRESETS.artificial);
  assert.equal(resolveOpticalWaterPreset('Courtyard_MirrorPool_Water'), OPTICAL_WATER_PRESETS.mirrorPool);
  assert.equal(resolveOpticalWaterPreset('Onsen2F_Water'), OPTICAL_WATER_PRESETS.onsen);
  assert.equal(resolveOpticalWaterPreset('Study_BambooFountain_Water'), OPTICAL_WATER_PRESETS.bambooFountain);

  const tex = new THREE.Texture();
  const entry = createOpticalWaterMaterial({
    meshName: 'Onsen2F_Water',
    size: new THREE.Vector3(1.7, 0.02, 1.4),
    center: new THREE.Vector3(-11.5, 4.45, -13.2),
    waterNormalTex: tex,
  });
  assert.ok(entry.mat.isMeshPhysicalMaterial);
  assert.equal(entry.mat.metalness, 0);
  assert.equal(entry.mat.ior, 1.333);
  assert.equal(entry.mat.customProgramCacheKey(), 'optical-water-v1:onsen');
  assert.ok(entry.uniforms.uAbsorption.value.length() > 0);
  assert.ok(entry.uniforms.uCausticStrength.value > 0);

  const fakeShader = {
    uniforms: {},
    vertexShader: '#include <common>\nvoid main() {\n#include <project_vertex>\n}',
    fragmentShader: '#include <common>\nvoid main() {\n#include <normal_fragment_maps>\n#include <color_fragment>\n}',
  };
  entry.mat.onBeforeCompile(fakeShader);
  assert.ok(fakeShader.fragmentShader.includes('wVoronoiCaustic'));
  assert.ok(fakeShader.fragmentShader.includes('exp(-uAbsorption'));
  assert.ok(fakeShader.fragmentShader.includes('vWaterTanX'));

  assert.ok(resolveWetStoneRule('Onsen2F_RimS'));
  assert.ok(resolveWetStoneRule('Courtyard_MirrorPool_CurbN'));
  assert.equal(resolveWetStoneRule('PlasterWall_Main'), null);

  const rimMat = new THREE.MeshStandardMaterial({ name: 'PlinthGranite', color: 0x808080, roughness: 0.72 });
  const rimA = new THREE.Mesh(new THREE.BoxGeometry(1, 0.5, 0.2), rimMat);
  rimA.name = 'Onsen2F_RimS';
  const rimB = new THREE.Mesh(new THREE.BoxGeometry(1, 0.5, 0.2), rimMat);
  rimB.name = 'Onsen2F_RimN';
  const cache = new Map();
  assert.equal(applyWetStoneCoping(rimA, cache), true);
  assert.equal(applyWetStoneCoping(rimB, cache), true);
  assert.equal(rimA.material, rimB.material, 'wet-stone coping clones are shared for batching');
  assert.ok(rimA.material.roughness < rimMat.roughness);
});

test('materialEffects upgrades ArchGlass to shared MeshPhysicalMaterial with IOR 1.5 and high specular reflectance', () => {
  const scene = new THREE.Scene();
  const sunLight = new THREE.DirectionalLight('#ffffff', 2.0);
  const fx = createMaterialEffects({ scene, sunLight, textureLoader: makeMockTextureLoader() });

  const baseGlass = new THREE.MeshStandardMaterial({ name: 'ArchGlass', transparent: true, opacity: 0.25 });
  const paneA = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), baseGlass);
  const paneB = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), baseGlass);
  fx.registerMeshMaterial(paneA);
  fx.registerMeshMaterial(paneB);

  assert.ok(paneA.material.isMeshPhysicalMaterial);
  assert.equal(paneA.material, paneB.material, 'shared physical glass preserves static batching');
  assert.equal(paneA.material.name, 'ArchGlass');
  assert.equal(paneA.material.ior, ARCH_GLASS_CONFIG.ior);
  assert.equal(paneA.material.specularIntensity, ARCH_GLASS_CONFIG.specularIntensity);
  assert.ok(paneA.material.roughness >= 0.04 && paneA.material.roughness <= 0.08);
});
