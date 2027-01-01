import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createMaterialEffects } from '../src/scene/materialEffects.js';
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

test('materialEffects classifies materials, applies Jiangnan spring defaults, optical water, and day/night emissives', () => {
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
  const carportGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(4, 3),
    new THREE.MeshStandardMaterial({ name: 'ArchGlass', transparent: true, opacity: 0.25 })
  );
  carportGlass.name = 'Carport_GlassTop';
  const lakeMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(4, 4),
    new THREE.MeshStandardMaterial({ name: 'Mat_ArtificialWater' })
  );
  lakeMesh.name = 'Water_Artificial';
  const lampMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.1),
    new THREE.MeshStandardMaterial({ name: 'WarmLanternGlow', color: 0xffffff, emissive: 0xffaa44, emissiveIntensity: 1.0 })
  );
  const lotusMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshStandardMaterial({ name: 'LotusPink' })
  );

  assert.deepEqual(fx.registerMeshMaterial(roofMesh), { isGlass: false, isWater: false });
  assert.deepEqual(fx.registerMeshMaterial(glassMesh), { isGlass: true, isWater: false });
  assert.deepEqual(fx.registerMeshMaterial(carportGlass), { isGlass: true, isWater: false });
  assert.deepEqual(fx.registerMeshMaterial(lakeMesh), { isGlass: false, isWater: true });
  fx.registerMeshMaterial(lampMesh);
  fx.registerMeshMaterial(lotusMesh);

  assert.equal(glassMesh.castShadow, false);
  assert.equal(carportGlass.material.name, 'CarportSmokedGlass');
  assert.equal(lakeMesh.material.color.getHex(), 0x11606e);
  assert.equal(lotusMesh.visible, false, 'spring default hides summer lotus flowers');

  const aft = composeAtmosphere({ timeOfDay: 'afternoon' });
  const night = composeAtmosphere({ timeOfDay: 'night' });
  fx.applyAtmosphereMaterials(aft);
  assert.equal(lampMesh.material.emissiveIntensity, aft.lampEmissive);
  fx.applyAtmosphereMaterials(night);
  assert.equal(lampMesh.material.emissiveIntensity, night.lampEmissive);
  assert.ok(night.lampEmissive > aft.lampEmissive);

  const offsetBefore = lakeMesh.material.normalMap.offset.x;
  fx.updateWater(0.5, false);
  assert.ok(lakeMesh.material.normalMap.offset.x > offsetBefore);
});
