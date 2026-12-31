import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { upgradeBedrooms } from '../src/scene/bedroomDetail.js';
import { upgradeRoomsDetail } from '../src/scene/roomsDetail.js';
import { upgradeHeroFurniture } from '../src/scene/heroFurniture.js';
import { resolveSoftFurnishingRule } from '../src/scene/softFurnishing.js';
import { resolveWetStoneRule } from '../src/scene/wetStoneCoping.js';
import { CONTACT_SHADOW_RULES } from '../src/scene/contactShadows.js';
import { PRACTICAL_LIGHTS } from '../src/config/presets.js';

function addBoxStub(root, name, pos, size, mat, atlas = 'lm_arch_2f') {
  const g = new THREE.BoxGeometry(...size);
  const uv1 = new Float32Array(g.attributes.position.count * 2).fill(0.42);
  g.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
  const m = new THREE.Mesh(g, mat);
  m.name = name;
  m.position.set(...pos);
  m.userData.lightmap_atlas = atlas;
  root.add(m);
  return m;
}

test('upgradeBedrooms upgrades 2F master/east suites and 1F bedrooms with draped duvets, pillows, nightstands & lamp bases', () => {
  const root = new THREE.Group();
  const wood = new THREE.MeshPhysicalMaterial({ name: 'WoodWalnut', color: '#6b4730' });
  const fab = new THREE.MeshPhysicalMaterial({ name: 'FabricLinen', color: '#ddd4c4' });
  const sage = new THREE.MeshPhysicalMaterial({ name: 'FabricSage', color: '#687966' });
  const glow = new THREE.MeshPhysicalMaterial({ name: 'WarmLanternGlow', color: '#ffdfaa' });

  // Bed4_Master2F + Master2F_Bench
  addBoxStub(root, 'Bed4_Master2F_Mattress', [-2.46, 4.44, -13.05], [1.95, 0.22, 2.1], fab);
  const oldDuvet = addBoxStub(root, 'Bed4_Master2F_Duvet', [-2.46, 4.56, -12.67], [2.01, 0.06, 1.26], fab);
  addBoxStub(root, 'Bed4_Master2F_Headboard', [-2.45, 4.74, -14.14], [2.14, 1.18, 0.09], wood);
  const oldHeadPad = addBoxStub(root, 'Bed4_Master2F_HeadPad', [-2.46, 4.8, -14.09], [1.87, 0.66, 0.06], fab);
  const oldPil = addBoxStub(root, 'Bed4_Master2F_Pillow_-0.5', [-2.92, 4.6, -13.78], [0.62, 0.13, 0.4], fab);
  const oldNs = addBoxStub(root, 'Bed4_Master2F_NS_L', [-3.81, 4.33, -13.85], [0.48, 0.48, 0.44], wood);
  const oldBench = addBoxStub(root, 'Master2F_Bench', [-2.46, 4.31, -11.45], [1.65, 0.42, 0.44], wood);

  // Bed3_2F (rotated facing -X, missing lamp bases -> should get LampBase + WovenRug)
  addBoxStub(root, 'Bed3_2F_Mattress', [10.35, 4.44, -9.5], [2.0, 0.22, 1.54], fab);
  addBoxStub(root, 'Bed3_2F_Duvet', [9.99, 4.56, -9.5], [1.2, 0.06, 1.62], sage);
  addBoxStub(root, 'Bed3_2F_Headboard', [11.39, 4.74, -9.5], [0.09, 1.18, 1.74], wood);
  addBoxStub(root, 'Bed3_2F_NS_L', [11.11, 4.33, -8.35], [0.44, 0.48, 0.48], wood);
  addBoxStub(root, 'Bed3_2F_LampShade_L', [11.11, 4.73, -8.35], [0.22, 0.22, 0.22], glow);

  const registered = [];
  const res = upgradeBedrooms({ root, registerMesh: (m) => registered.push(m) });

  assert.equal(res.upgradedBeds, 2);
  assert.ok(res.totalParts >= 40);
  for (const m of [oldDuvet, oldHeadPad, oldPil, oldNs, oldBench]) {
    assert.equal(m.visible, false);
    assert.equal(m.userData.__phase4aReplaced, true);
  }
  assert.ok(registered.some((m) => m.name === 'Cushion_Bed4_Master2F_DuvetCraft'));
  assert.ok(registered.some((m) => m.name === 'Cushion_Master2F_BenchPad'));
  assert.ok(registered.some((m) => m.name === 'Bed3_2F_NS_L_LampBase'));
  assert.ok(registered.some((m) => m.name === 'Bed3_2F_WovenRug'));
  assert.ok(registered.every((m) => m.geometry.getAttribute('uv1') && m.userData.lightmap_atlas));
});

test('upgradeRoomsDetail upgrades Family2F tea room, Study1F open bookcase/desk/monitor, and Foyer1F', () => {
  const root = new THREE.Group();
  const wood = new THREE.MeshPhysicalMaterial({ name: 'WoodWalnut', color: '#6b4730' });
  const fab = new THREE.MeshPhysicalMaterial({ name: 'FabricLinen', color: '#ddd4c4' });

  const oldSeat = addBoxStub(root, 'Family2F_SofaSeat', [1.3, 4.49, -12.11], [2.0, 0.14, 0.78], fab);
  addBoxStub(root, 'Family2F_SofaBack', [1.3, 4.73, -12.51], [2.02, 0.44, 0.16], fab);
  addBoxStub(root, 'Family2F_SofaBase', [1.3, 4.27, -12.15], [2.1, 0.32, 0.86], wood);
  const oldTable = addBoxStub(root, 'Family2F_CoffeeTable', [1.3, 4.29, -10.55], [1.12, 0.34, 0.68], wood);
  addBoxStub(root, 'Family2F_Teapot', [1.3, 4.52, -10.55], [0.16, 0.11, 0.16], fab);

  const oldShelf = addBoxStub(root, 'Study_Bookshelf', [10.85, 1.65, -6.68], [3.6, 2.58, 0.45], wood, 'lm_interior_1f');
  addBoxStub(root, 'Study_Desk_Top', [10.75, 1.11, -4.16], [0.92, 0.06, 1.95], wood, 'lm_interior_1f');
  addBoxStub(root, 'Study_Desk_Ped', [10.75, 0.73, -3.42], [0.76, 0.74, 0.46], wood, 'lm_interior_1f');
  addBoxStub(root, 'Study_Desk_Leg', [10.75, 0.73, -4.95], [0.76, 0.74, 0.06], wood, 'lm_interior_1f');
  const oldMon = addBoxStub(root, 'Study_Monitor', [10.95, 1.41, -4.15], [0.04, 0.44, 0.8], fab, 'lm_interior_1f');

  const oldFoyer = addBoxStub(root, 'Foyer_ShoeBench', [-10.55, 0.6, -10.75], [1.35, 0.44, 0.46], wood, 'lm_interior_1f');
  addBoxStub(root, 'Foyer_BenchCushion', [-10.55, 0.85, -10.75], [1.28, 0.07, 0.42], fab, 'lm_interior_1f');
  addBoxStub(root, 'Foyer_Console', [-7.75, 0.78, -11.7], [0.38, 0.82, 1.2], wood, 'lm_interior_1f');

  const registered = [];
  const res = upgradeRoomsDetail({ root, registerMesh: (m) => registered.push(m) });

  assert.ok(res.familyParts >= 18);
  assert.ok(res.studyParts >= 70);
  assert.ok(res.foyerParts >= 15);
  for (const m of [oldSeat, oldTable, oldShelf, oldMon, oldFoyer]) {
    assert.equal(m.visible, false);
    assert.equal(m.userData.__phase4aReplaced, true);
  }
  assert.ok(registered.some((m) => m.name === 'Study_Bookcase_Back'));
  assert.ok(registered.some((m) => m.name === 'Study_Monitor_Screen'));
  assert.ok(registered.some((m) => m.name === 'Teapot_Family2F_Body'));
  assert.ok(registered.some((m) => m.name === 'Vase_Foyer_Sculpted'));
});

test('Phase 4B expands chair/softening/contact-shadow rules and calibrates onsen eave warm fill cleanly', () => {
  const root = new THREE.Group();
  const wood = new THREE.MeshPhysicalMaterial({ name: 'WoodWalnut' });
  const fab = new THREE.MeshPhysicalMaterial({ name: 'FabricTerracotta' });
  addBoxStub(root, 'Master2F_ReadingChair_Seat', [-0.9, 4.52, -11.2], [0.48, 0.06, 0.46], fab);
  addBoxStub(root, 'Master2F_ReadingChair_BackTop', [-0.76, 4.88, -11.34], [0.48, 0.18, 0.06], wood);
  addBoxStub(root, 'Study_Chair_Seat', [9.85, 0.8, -4.15], [0.48, 0.06, 0.46], fab, 'lm_interior_1f');
  addBoxStub(root, 'Study_Chair_BackTop', [9.65, 1.16, -4.15], [0.48, 0.18, 0.06], wood, 'lm_interior_1f');
  const furn = upgradeHeroFurniture({ root, registerMesh: () => {} });
  assert.equal(furn.upgradedChairs, 2);

  assert.equal(resolveSoftFurnishingRule('WingDeckW_SofaSeat')?.profile, 'seatCushion');
  assert.equal(resolveSoftFurnishingRule('Terrace2_Lounger_W1_Pad')?.profile, 'seatCushion');

  // Wet stone coping applies to Onsen2F_Rim but no longer double-darkens stacked spout rocks
  assert.ok(resolveWetStoneRule('Onsen2F_RimS'));
  assert.equal(resolveWetStoneRule('Onsen2F_Spout_Rock_BaseA'), null);

  // Subtle warm under-eave fill light registered in scene_spec.json
  const eaveLight = PRACTICAL_LIGHTS.find((l) => l.id === 'onsenEaveFill');
  assert.ok(eaveLight, 'onsenEaveFill practical light must exist');
  assert.ok(eaveLight.baseIntensity > 0 && eaveLight.baseIntensity <= 3.5);
  assert.ok(eaveLight.distance <= 6.0, 'eave fill must remain localized to onsen alcove');

  const shadowTokens = new Set(CONTACT_SHADOW_RULES.map((r) => r.token));
  for (const tok of ['Bed4_Master2F_Frame', 'Master2F_BenchCraft', 'Bed3_2F_Frame', 'Family2F_TeaTable', 'Study_DeskCraft']) {
    assert.ok(shadowTokens.has(tok), `Missing Phase 4B contact shadow rule: ${tok}`);
  }
});
