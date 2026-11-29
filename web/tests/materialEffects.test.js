import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createMaterialEffects } from '../src/scene/materialEffects.js';
import { MOOD_PRESETS } from '../src/config/presets.js';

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

test('materialEffects classifies materials, toggles clay/snow mode, and scrolls fast water normals', () => {
  const scene = new THREE.Scene();
  const sunLight = new THREE.DirectionalLight('#ffffff', 2.0);
  sunLight.position.set(10, 20, 10);

  const fx = createMaterialEffects({
    scene,
    sunLight,
    textureLoader: makeMockTextureLoader(),
  });

  const roofMesh = new THREE.Mesh(
    new THREE.BoxGeometry(2, 0.2, 2),
    new THREE.MeshStandardMaterial({ name: 'Mat_RoofMetal', color: 0x30363f })
  );
  const glassMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1, 2, 0.05),
    new THREE.MeshStandardMaterial({ name: 'Mat_Glass', transparent: true, opacity: 0.4 })
  );
  const lakeMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(4, 4),
    new THREE.MeshStandardMaterial({ name: 'Mat_ArtificialWater' })
  );
  lakeMesh.name = 'Water_Artificial';

  const rInfo = fx.registerMeshMaterial(roofMesh);
  const gInfo = fx.registerMeshMaterial(glassMesh);
  const wInfo = fx.registerMeshMaterial(lakeMesh);

  assert.deepEqual(rInfo, { isGlass: false, isWater: false });
  assert.deepEqual(gInfo, { isGlass: true, isWater: false });
  assert.deepEqual(wInfo, { isGlass: false, isWater: true });
  assert.equal(glassMesh.castShadow, false);

  const origRoofRoughness = roofMesh.material.roughness;
  const origRoofHex = roofMesh.material.color.getHex();
  fx.applyMoodMaterials('rain', MOOD_PRESETS.rain, false);
  assert.ok(roofMesh.material.roughness < origRoofRoughness);

  fx.applyMoodMaterials('snow', MOOD_PRESETS.snow, false);
  assert.equal(roofMesh.material.roughness, origRoofRoughness);
  assert.notEqual(roofMesh.material.color.getHex(), origRoofHex);

  fx.setClayMode(true, 'snow');
  assert.notEqual(roofMesh.material.name, 'Mat_RoofMetal');
  assert.equal(glassMesh.material.name, 'Mat_Glass');

  fx.setClayMode(false, 'afternoon');
  fx.applyMoodMaterials('afternoon', MOOD_PRESETS.afternoon, false);
  assert.equal(roofMesh.material.name, 'Mat_RoofMetal');
  assert.equal(roofMesh.material.color.getHex(), origRoofHex);

  const offsetBefore = lakeMesh.material.normalMap.offset.x;
  fx.updateWater(0.5, false);
  assert.ok(lakeMesh.material.normalMap.offset.x > offsetBefore);
});
