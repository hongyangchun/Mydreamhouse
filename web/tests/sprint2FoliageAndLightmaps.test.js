import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { applySurfaceEnhancements } from '../src/scene/macroNoise.js';
import { applyWetStoneCoping } from '../src/scene/wetStoneCoping.js';
import {
  buildFoliageCacheKey,
  createCourtyardScatter,
  createFoliageSystem,
  createFoliageUniforms,
  enhanceFoliageMaterial,
  resolveFoliageProfile,
} from '../src/scene/foliageSystem.js';
import {
  CUTAWAY_ATTENUATION,
  configureLightmapTexture,
  createLightmapSystem,
  resolveCutawayAttenuation,
  resolveLightmapMix,
  resolveMeshLightmapAtlas,
} from '../src/scene/lightmapSystem.js';
import { optimizeStaticBatches } from '../src/scene/staticBatcher.js';
import { createPostProcessingPipeline } from '../src/engine/postProcessing.js';

function createMockShader() {
  return {
    uniforms: {},
    vertexShader: '#include <common>\n#include <begin_vertex>\n#include <project_vertex>',
    fragmentShader:
      '#include <common>\n#include <lightmap_pars_fragment>\n#include <color_fragment>\n#include <normal_fragment_begin>\n#include <roughnessmap_fragment>\n#include <lights_fragment_maps>\n#include <lights_fragment_end>\n#include <fog_fragment>',
  };
}

test('foliageSystem resolves species profiles and chains shader hooks cleanly after surface enhancements', () => {
  assert.equal(resolveFoliageProfile('FoliageCherryBlossom').key, 'cherry');
  assert.equal(resolveFoliageProfile('FoliageMaple').key, 'maple');
  assert.equal(resolveFoliageProfile('FoliageBamboo').key, 'bamboo');
  assert.equal(resolveFoliageProfile('FoliagePine').key, 'pine');
  assert.equal(resolveFoliageProfile('FoliageWisteriaBlossom').key, 'wisteria');
  assert.equal(resolveFoliageProfile('FoliageCamphor').key, 'broadleaf');

  const mat = new THREE.MeshStandardMaterial({ name: 'FoliageCherryBlossom' });
  applySurfaceEnhancements(mat, { enableHeightFog: true });
  const uniforms = createFoliageUniforms();
  const res = enhanceFoliageMaterial(mat, uniforms);
  assert.equal(res.profile.key, 'cherry');
  assert.equal(res.cacheKey, buildFoliageCacheKey(res.profile));
  assert.equal(mat.alphaTest, 0.42);
  assert.equal(mat.side, THREE.DoubleSide);

  const key = mat.customProgramCacheKey();
  assert.ok(key.includes('surface-v1:none:hf1'));
  assert.ok(key.includes('foliage-sss-v1:cherry'));

  const shader = createMockShader();
  mat.onBeforeCompile(shader, null);
  assert.ok(shader.vertexShader.includes('uFoliageTime'));
  assert.ok(shader.vertexShader.includes('vFoliageWorldNormal'));
  assert.ok(shader.fragmentShader.includes('uTranslucencyColor'));
  assert.ok(shader.fragmentShader.includes('vSurfaceWorldPos'));
  // Backfaces preserve spherical outward canopy normals & keep tbn valid for tangent-space normal maps
  assert.ok(shader.fragmentShader.includes('tbn[2] = normal'));
});

test('foliageSystem courtyard scatter creates 2 instanced draw calls and tracks spring visibility', () => {
  const scene = new THREE.Scene();
  const scatter = createCourtyardScatter(scene);
  assert.equal(scatter.petalMesh.isInstancedMesh, true);
  assert.equal(scatter.reedMesh.isInstancedMesh, true);
  assert.equal(scene.children.length, 2);

  scatter.applyAtmosphere({ season: 'spring' });
  assert.equal(scatter.petalMesh.visible, true);
  scatter.applyAtmosphere({ season: 'summer' });
  assert.equal(scatter.petalMesh.visible, false);

  const sunLight = new THREE.DirectionalLight();
  sunLight.position.set(-20, 30, 15);
  const sys = createFoliageSystem({ scene: null, sunLight });
  sys.applyAtmosphere({ season: 'spring', sunColor: '#ffe7c4', sunIntensity: 2.2, isRain: false });
  sys.update(0.05, false);
  assert.ok(sys.uniforms.uFoliageTime.value > 0);
  const tBefore = sys.uniforms.uFoliageTime.value;
  sys.update(0.05, true);
  assert.equal(sys.uniforms.uFoliageTime.value, tBefore);

  scatter.dispose();
  assert.equal(scene.children.length, 0);
});

test('staticBatcher isolates meshes by lightmap_atlas while preserving uv1 and userData', () => {
  const scene = new THREE.Scene();
  const mat = new THREE.MeshStandardMaterial({ name: 'PlasterWhite' });

  const makeTaggedMesh = (atlas) => {
    const geom = new THREE.BoxGeometry(1, 1, 1);
    const uv1 = new Float32Array(geom.attributes.position.count * 2).fill(0.25);
    geom.setAttribute('uv1', new THREE.Float32BufferAttribute(uv1, 2));
    const mesh = new THREE.Mesh(geom, mat);
    if (atlas) mesh.userData.lightmap_atlas = atlas;
    scene.add(mesh);
    return mesh;
  };

  const a1 = makeTaggedMesh('lm_arch_1f');
  const a2 = makeTaggedMesh('lm_arch_1f');
  const b1 = makeTaggedMesh('lm_arch_2f');
  const b2 = makeTaggedMesh('lm_arch_2f');
  const c1 = makeTaggedMesh('');

  const collectionBuckets = new Map([['Ground_Floor', [a1, a2, b1, b2, c1]]]);
  const info = { mat, isGlass: false, isWater: false };
  const originalMaterials = new Map([
    [a1, info], [a2, info], [b1, info], [b2, info], [c1, info],
  ]);
  const mergeCandidates = new Map([
    [`Ground_Floor::${mat.uuid}::0`, { colName: 'Ground_Floor', mat, isGlass: false, meshes: [a1, a2, b1, b2, c1] }],
  ]);

  const res = optimizeStaticBatches({ mergeCandidates, scene, collectionBuckets, originalMaterials });
  assert.equal(res.mergedBatchCount, 2);
  assert.equal(res.mergedOldCount, 4);

  const bucket = collectionBuckets.get('Ground_Floor');
  const mergedMeshes = bucket.filter((m) => m.name.startsWith('Merged_'));
  assert.equal(mergedMeshes.length, 2);
  const atlases = mergedMeshes.map((m) => m.userData.lightmap_atlas).sort();
  assert.deepEqual(atlases, ['lm_arch_1f', 'lm_arch_2f']);
  for (const mm of mergedMeshes) {
    assert.ok(mm.geometry.attributes.uv1);
  }
  assert.equal(bucket.includes(c1), true);
});

test('lightmapSystem enforces flipY=false, maps timeOfDay mix, cutaway attenuation, and chains shader hooks', async () => {
  assert.equal(resolveLightmapMix('afternoon'), 0.0);
  assert.equal(resolveLightmapMix('morning'), 0.18);
  assert.equal(resolveLightmapMix('sunset'), 0.78);
  assert.equal(resolveLightmapMix('night'), 1.0);
  assert.equal(resolveCutawayAttenuation({ roof: true, secondFloor: true }), CUTAWAY_ATTENUATION.full);
  assert.equal(resolveCutawayAttenuation({ roof: false, secondFloor: true }), CUTAWAY_ATTENUATION.open);
  assert.equal(resolveCutawayAttenuation({ roof: false, secondFloor: false }), CUTAWAY_ATTENUATION.open);

  const tex = configureLightmapTexture(new THREE.Texture());
  assert.equal(tex.flipY, false);
  assert.equal(tex.channel, 1);
  assert.equal(tex.colorSpace, THREE.SRGBColorSpace);

  const mockLoader = {
    load(url, onLoad) {
      const t = new THREE.Texture();
      t.userData = { url };
      onLoad(t);
    },
  };
  const mockFetch = async () => ({
    ok: true,
    json: async () => ({
      uvChannel: 1,
      flipY: false,
      encoding: 'srgb-max-luminance',
      atlases: {
        lm_arch_1f: {
          interior: true,
          day: { file: 'lm_arch_1f_day.webp', maxLuminance: 2.1 },
          twilight: { file: 'lm_arch_1f_twilight.webp', maxLuminance: 3.4 },
        },
      },
    }),
  });

  const lm = createLightmapSystem({ textureLoader: mockLoader, fetchImpl: mockFetch });
  const geom = new THREE.BoxGeometry(1, 1, 1);
  geom.setAttribute('uv1', new THREE.Float32BufferAttribute(new Float32Array(24 * 2), 2));
  const mesh = new THREE.Mesh(geom, new THREE.MeshStandardMaterial({ name: 'PlinthGranite' }));
  mesh.name = 'Onsen2F_Rim_N';
  mesh.userData.lightmap_atlas = 'lm_arch_1f';

  assert.equal(resolveMeshLightmapAtlas(mesh), 'lm_arch_1f');
  mesh.material = lm.getAtlasMaterial(mesh.material, 'lm_arch_1f');
  applyWetStoneCoping(mesh, new Map());
  applySurfaceEnhancements(mesh.material, { enableHeightFog: true });
  lm.attachLightmapShader(mesh.material, 'lm_arch_1f');

  const cacheKey = mesh.material.customProgramCacheKey();
  assert.ok(cacheKey.includes('wet-stone-v1'));
  assert.ok(cacheKey.includes('surface-v1:stone:hf1'));
  assert.ok(cacheKey.includes('lm-dual-v1:lm_arch_1f:1'));

  const shader = createMockShader();
  mesh.material.onBeforeCompile(shader, null);
  assert.ok(shader.fragmentShader.includes('uLmDayMap'));
  assert.ok(shader.fragmentShader.includes('uLmTwilightMap'));
  assert.ok(shader.fragmentShader.includes('uWetDarken'));
  assert.ok(shader.fragmentShader.includes('vSurfaceWorldPos'));

  const stats = await lm.loadAll();
  assert.equal(stats.loaded, 1);
  assert.equal(stats.failed, 0);
  const st = lm.atlasStates.get('lm_arch_1f');
  assert.equal(st.dayTex.flipY, false);
  assert.equal(st.twilightTex.flipY, false);
  assert.equal(st.uniforms.uLmDayScale.value, 2.1);
  assert.equal(st.uniforms.uLmTwilightScale.value, 3.4);
  assert.equal(st.uniforms.uLmAtlasLoaded.value, 1.0);

  lm.applyAtmosphere({ timeOfDay: 'sunset' });
  assert.equal(lm.globalUniforms.uLmMix.value, 0.78);
  lm.setCutawayState({ roof: false, secondFloor: true });
  assert.equal(lm.globalUniforms.uLmCutawayScale.value, 0.35);
  lm.dispose();
});

test('lightmapSystem degrades gracefully when manifest or texture fails to load', async () => {
  const lm = createLightmapSystem({
    fetchImpl: async () => {
      throw new Error('offline');
    },
  });
  const res = await lm.loadAll();
  assert.equal(res.loaded, 0);
  assert.equal(res.failed, 1);
  lm.dispose();
});

test('postProcessing initializes pipeline using physical render target dimensions', () => {
  const mockRenderer = {
    getPixelRatio: () => 2,
    getDrawingBufferSize: (target) => target.set(1600, 1200),
    capabilities: { isWebGL2: false, maxSamples: 0 },
  };
  const pipeline = createPostProcessingPipeline({
    renderer: mockRenderer,
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(),
    width: 800,
    height: 600,
    enableAO: false,
  });
  assert.equal(pipeline.renderTarget.width, 1600);
  assert.equal(pipeline.renderTarget.height, 1200);
  pipeline.dispose();
});
