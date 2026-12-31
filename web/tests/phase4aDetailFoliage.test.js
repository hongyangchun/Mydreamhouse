import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { applySurfaceMicroDetail, resolveSurfaceDetailProfile } from '../src/scene/surfaceDetail.js';
import { buildChamferedBox, buildCraftedDeskParts, buildCurvedChairParts } from '../src/scene/furnitureGeometry.js';
import { applyWetStoneCoping, resolveWetStoneRule } from '../src/scene/wetStoneCoping.js';
import { buildOnsenDetail } from '../src/scene/onsenDetail.js';
import { buildSofaStructureDetail } from '../src/scene/sofaDetail.js';
import { buildCourtyardCherryBase, buildForestUnderstory } from '../src/scene/forestUnderstory.js';
import { upgradeHeroFurniture } from '../src/scene/heroFurniture.js';

test('surfaceDetail suppresses plastic clearcoat on WoodWalnut and dampens non-atlas forest IBL', () => {
  assert.equal(resolveSurfaceDetailProfile('WoodWalnut')?.key, 'walnut');
  assert.equal(resolveSurfaceDetailProfile('PlasterWhite')?.key, 'plaster');
  assert.equal(resolveSurfaceDetailProfile('GrassWild')?.key, 'forestGround');
  assert.equal(resolveSurfaceDetailProfile('TreeBark')?.key, 'forestBark');

  const walnut = new THREE.MeshPhysicalMaterial({
    name: 'WoodWalnut',
    clearcoat: 0.18,
    clearcoatRoughness: 0.16,
    specularIntensity: 0.5,
    normalScale: new THREE.Vector2(0.55, 0.55),
  });
  const res = applySurfaceMicroDetail(walnut, { hasLightmap: true });
  assert.equal(res.profile.key, 'walnut');
  assert.ok(walnut.clearcoat <= 0.05, 'walnut plastic clearcoat must be suppressed');
  assert.ok(walnut.specularIntensity <= 0.30);
  assert.ok(walnut.normalScale.x > 0.7);
  assert.equal(applySurfaceMicroDetail(walnut, { hasLightmap: true }), null, 'must be idempotent');

  const grass = new THREE.MeshPhysicalMaterial({ name: 'GrassWild', roughness: 0.9 });
  applySurfaceMicroDetail(grass, { hasLightmap: false });
  const shader = {
    uniforms: {},
    vertexShader: '#include <common>\n#include <project_vertex>',
    fragmentShader: '#include <common>\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <normal_fragment_maps>\n#include <lights_fragment_maps>',
  };
  grass.onBeforeCompile(shader, null);
  assert.ok(shader.fragmentShader.includes('_sdWoodMask'), 'forest ground must apply canopy shade');
  assert.ok(shader.fragmentShader.includes('iblIrradiance *= uSdIblDiff'), 'non-atlas forest ground must dampen sky IBL');
});

test('wetStoneCoping calibrates Onsen2F waterline at 4.54m with inner splash zone', () => {
  const rule = resolveWetStoneRule('Onsen2F_RimS');
  assert.ok(rule);
  assert.equal(rule.waterY, 4.54);
  assert.ok(rule.bandHeight < 0.12, 'onsen wet band must stay tight to the waterline');
  assert.ok(rule.splashBox && rule.splashBox.length === 5);

  const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 0.5, 0.2), new THREE.MeshStandardMaterial({ name: 'PlinthGranite' }));
  mesh.name = 'Onsen2F_RimS';
  assert.equal(applyWetStoneCoping(mesh, new Map()), true);
  assert.ok(mesh.material.customProgramCacheKey().includes('wet-stone-v1'));
});

test('furnitureGeometry builds chamfered boxes, curved-back chairs, and drawer desks with uv1 intact', () => {
  const slab = buildChamferedBox(1.2, 0.05, 0.6, 0.01, [0.3, 0.7]);
  assert.ok(slab.getAttribute('uv1'));
  assert.ok(slab.getAttribute('normal'));

  const woodMat = new THREE.MeshPhysicalMaterial({ name: 'WoodWalnut' });
  const seatMat = new THREE.MeshPhysicalMaterial({ name: 'FabricLinen' });
  const brassMat = new THREE.MeshPhysicalMaterial({ name: 'BrassHandle' });

  const chairParts = buildCurvedChairParts({
    prefix: 'TestChair',
    seatCenter: new THREE.Vector3(0, 0.45, 0),
    floorY: 0,
    facingAngle: 0,
    woodMat,
    seatMat,
    uv1: [0.4, 0.5],
    atlasId: 'lm_interior_1f',
  });
  assert.ok(chairParts.some((p) => p.name.includes('CurvedBack')));
  assert.ok(chairParts.some((p) => p.name.includes('Cushion')));
  assert.ok(chairParts.every((p) => p.userData.lightmap_atlas === 'lm_interior_1f' && p.geometry.getAttribute('uv1')));

  const deskParts = buildCraftedDeskParts({
    prefix: 'TestDesk',
    center: new THREE.Vector3(10, 4.5, -21.8),
    topY: 4.62,
    floorY: 3.85,
    woodMat,
    drawerMat: woodMat,
    brassMat,
    uv1: [0.2, 0.8],
    atlasId: 'lm_courtyard',
  });
  assert.ok(deskParts.some((p) => p.name.includes('Drawer_0')));
  assert.ok(deskParts.some((p) => p.name.includes('PullBar_0')));
  assert.ok(deskParts.some((p) => p.name.includes('Stretcher')));
});

test('onsenDetail, sofaDetail, heroFurniture, and forestUnderstory replace placeholders cleanly', () => {
  const root = new THREE.Group();
  const scene = new THREE.Scene();
  const woodMat = new THREE.MeshPhysicalMaterial({ name: 'WoodWalnut' });
  const fabMat = new THREE.MeshPhysicalMaterial({ name: 'FabricLinen', color: '#d8d0c2' });
  const addStub = (name, pos, size, mat, atlas = 'lm_arch_2f') => {
    const g = new THREE.BoxGeometry(...size);
    const uv1 = new Float32Array(g.attributes.position.count * 2).fill(0.45);
    g.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
    const m = new THREE.Mesh(g, mat);
    m.name = name;
    m.position.set(...pos);
    m.userData.lightmap_atlas = atlas;
    root.add(m);
    return m;
  };

  const oldSpout = addStub('Onsen2F_Spout', [-12.34, 4.77, -13.22], [0.32, 0.28, 0.44], woodMat);
  addStub('Onsen2F_RimW', [-12.48, 4.36, -13.22], [0.23, 0.54, 1.85], woodMat);
  addStub('Living_Sofa_Seat_0', [-2.35, 0.8, -11.4], [0.84, 0.16, 0.8], fabMat, 'lm_interior_1f');
  addStub('Living_Sofa_Back_0', [-2.35, 1.08, -11.8], [0.84, 0.52, 0.18], fabMat, 'lm_interior_1f');
  addStub('Living_Sofa_Base', [-1.5, 0.56, -11.45], [2.76, 0.34, 0.9], woodMat, 'lm_interior_1f');
  addStub('Courtyard_Cherry_Curb', [4.35, 0.08, -1.15], [2.8, 0.13, 2.8], woodMat, 'lm_courtyard');
  const tree = new THREE.Object3D();
  tree.name = 'Forest_birch_1';
  tree.position.set(-20, 0, -20);
  root.add(tree);

  const registered = [];
  const registerMesh = (m) => registered.push(m);

  const onsen = buildOnsenDetail({ root, registerMesh });
  assert.equal(oldSpout.visible, false);
  assert.equal(oldSpout.userData.__phase4aReplaced, true);
  assert.ok(onsen.partCount >= 20);
  onsen.update(0.1, false);

  const sofa = buildSofaStructureDetail({ root, registerMesh });
  assert.ok(sofa.pipingCount >= 4 && sofa.baseParts >= 2);

  const cherry = buildCourtyardCherryBase({ root, registerMesh });
  assert.ok(cherry.parts >= 20);

  const understory = buildForestUnderstory({ root, scene });
  assert.equal(understory.trunkCount, 1);
  assert.equal(understory.drawCalls, 3);
  assert.equal(scene.children.length, 3);

  const furn = upgradeHeroFurniture({ root, registerMesh });
  assert.equal(typeof furn.upgradedChairs, 'number');
  assert.ok(registered.length > 35);
});
