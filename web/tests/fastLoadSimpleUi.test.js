import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import modelAsset from '../src/config/modelAsset.json' with { type: 'json' };
import { createLazyColliderBuilder } from '../src/scene/sceneLoader.js';
import { createLightmapSystem } from '../src/scene/lightmapSystem.js';
import { createPostProcessingPipeline } from '../src/engine/postProcessing.js';
import { createDoorSystem } from '../src/world/doorSystem.js';
import { USER_DATA_KEYS } from '../src/config/sceneContract.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '../public');
const HTML_PATH = path.resolve(__dirname, '../index.html');

test('hashed GLB manifest and immutable cache headers stay in sync', () => {
  assert.match(modelAsset.glb, /^\/models\/dream_house\.[0-9a-f]{10}\.glb$/);
  const glbPath = path.join(PUBLIC_DIR, modelAsset.glb.replace(/^\/+/, ''));
  assert.ok(fs.existsSync(glbPath), `Missing hashed GLB at ${glbPath}`);
  assert.ok(fs.statSync(glbPath).size <= 6 * 1024 * 1024, 'Pruned GLB must stay <= 6 MB');

  const headers = fs.readFileSync(path.join(PUBLIC_DIR, '_headers'), 'utf8');
  assert.match(headers, /\/models\/\*\s+Cache-Control:\s*public,\s*max-age=31536000,\s*immutable/);
  assert.match(headers, /\/thumbs\/\*\s+Cache-Control:\s*public,\s*max-age=31536000,\s*immutable/);

  const html = fs.readFileSync(HTML_PATH, 'utf8');
  assert.ok(html.includes('%MODEL_GLB_URL%'), 'index.html must preload %MODEL_GLB_URL%');
  assert.ok(!html.includes('blueprint.svg'), 'Simple viewer must not reference blueprint.svg');
  assert.ok(!html.includes('fps-crosshair'), 'Simple viewer must not include FPS crosshair');
  assert.ok(!html.includes('door-prompt'), 'Simple viewer must not include verbose E-key door prompt');
});

test('lightmapSystem lazy-loads day atlases first and only fetches twilight when needed', async () => {
  const loadedUrls = [];
  const mockLoader = {
    load(url, onLoad) {
      loadedUrls.push(url);
      onLoad(new THREE.Texture());
    },
  };
  const mockFetch = async () => ({
    ok: true,
    json: async () => ({
      atlases: {
        lm_arch_1f: {
          interior: true,
          day: { file: 'lm_arch_1f_day.webp', maxLuminance: 0.6 },
          twilight: { file: 'lm_arch_1f_twilight.webp', maxLuminance: 1.1 },
        },
      },
    }),
  });

  const lm = createLightmapSystem({ textureLoader: mockLoader, fetchImpl: mockFetch });
  const dayRes = await lm.loadPreset('day');
  assert.equal(dayRes.loaded, 1);
  assert.deepEqual(loadedUrls, ['/textures/lightmaps/lm_arch_1f_day.webp']);
  const st = lm.atlasStates.get('lm_arch_1f');
  assert.equal(st.uniforms.uLmTwilightMap.value, st.dayTex, 'twilight slot falls back to dayTex before lazy fetch');

  lm.applyAtmosphere({ timeOfDay: 'sunset' });
  await lm.loadPreset('twilight');
  assert.equal(loadedUrls.length, 2);
  assert.ok(loadedUrls[1].endsWith('lm_arch_1f_twilight.webp'));
  assert.equal(st.uniforms.uLmTwilightMap.value, st.twilightTex);
  lm.dispose();
});

test('createLazyColliderBuilder defers collider mesh materialization until Walk mode requests it', () => {
  const builder = createLazyColliderBuilder();
  const g1 = new THREE.BoxGeometry(1, 1, 1);
  const g2 = new THREE.BoxGeometry(2, 2, 2);
  const m1 = new THREE.Mesh(g1);
  m1.position.set(1, 2, 3);
  const m2 = new THREE.Mesh(g2);
  m2.userData.__phase4aReplaced = true;

  builder.record(m1);
  builder.record(m2);
  builder.pruneReplaced();

  assert.equal(builder.isBuilt(), false);
  assert.equal(builder.pendingCount(), 1);
  assert.equal(builder.protectedGeometries.has(g1), true);
  assert.equal(builder.protectedGeometries.has(g2), false);

  const group = builder.getColliderGroup();
  assert.equal(builder.isBuilt(), true);
  assert.equal(builder.pendingCount(), 0);
  assert.equal(group.children.length, 1);
  assert.equal(builder.getColliderGroup(), group, 'subsequent calls reuse built collider group');
});

test('postProcessing starts immediately with RenderPass and defers N8AO until enableAOLazy()', () => {
  const mockRenderer = {
    getPixelRatio: () => 1,
    getDrawingBufferSize: (t) => t.set(1280, 720),
    capabilities: { isWebGL2: false, maxSamples: 0 },
  };
  const pipeline = createPostProcessingPipeline({
    renderer: mockRenderer,
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(),
    width: 1280,
    height: 720,
  });
  assert.equal(pipeline.hasAO, false);
  assert.equal(pipeline.n8aoPass, null);
  pipeline.dispose();
});

test('doorSystem autoOpenNear gently opens closed doors in reach and ignores distant or hidden doors', () => {
  const ds = createDoorSystem();
  const node = new THREE.Group();
  node.name = 'Door_Study';
  node.position.set(0, 0, 0);
  node.userData = { [USER_DATA_KEYS.interactiveDoor]: 'swing', [USER_DATA_KEYS.doorLabel]: '书房门' };
  const leaf = new THREE.Mesh(new THREE.BoxGeometry(1, 2.2, 0.08));
  leaf.position.set(0, 1.1, 0);
  node.add(leaf);
  node.updateMatrixWorld(true);
  const door = ds.registerDoor(node);

  assert.equal(ds.autoOpenNear(new THREE.Vector3(5, 1.6, 0)), 0);
  assert.equal(door.isOpen, false);
  assert.equal(ds.autoOpenNear(new THREE.Vector3(1.4, 1.6, 0)), 1);
  assert.equal(door.isOpen, true);
});
