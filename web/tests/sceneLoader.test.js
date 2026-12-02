import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  createCollectionRegistry,
  isHighPolyNonCollider,
  resolveBucketCollection,
} from '../src/scene/sceneLoader.js';
import { COLLECTIONS, SECOND_FLOOR_FURNITURE_MIN_Y, USER_DATA_KEYS } from '../src/config/sceneContract.js';

// Names below are runtime THREE.Mesh.name values (= glTF node names, with '.' stripped by sanitizeNodeName).
test('isHighPolyNonCollider trims micro-props, rocks and unreachable roofs from the walk octree', () => {
  const trimmed = [
    'Src_Boulder', 'Shore_Rock_12', 'ArtLake_Rock_3',
    'Pavilion_Roof_Upper', 'Pavilion_Roof_Lower_HipRidges', 'Pavilion_Finial_Spire', 'Pavilion_Lantern_0',
    'Treehouse_Roof', 'Treehouse_EaveBulb_3', 'Treehouse_Books_443_0',
    'Garden_Island_Rock_E', 'EastZen_Rock_0', 'EastZen_MossMound_1', 'Courtyard_Cherry_Moss', 'Courtyard_MirrorRock_0',
    'EastZen_RakeWave_0', 'RainBasin_0', 'Waterfall_Foam_1', 'Onsen2F_Foam',
    'EastForest_Teapot', 'EastForest_TeaCup1', 'Study_Books_0_10', 'Bed1_Elder_Pillow_04', 'Living_Cushion_-065',
    'Foyer_Vase', 'Living_Cup_1005', 'Bath4_Master2F_TubFaucet', 'Onsen2F_Spout', 'Living_PendantShade',
  ];
  for (const name of trimmed) assert.equal(isHighPolyNonCollider(name), true, name);
});

test('isHighPolyNonCollider keeps structure, walkable colliders, railings, terrain and main furniture', () => {
  const kept = [
    'Wall_NorthExt_Frame', 'Floor1_Slab', 'Floor2_Slab', 'Plinth', 'Stair_Carriage', 'Skybridge_Plank_1',
    'ArtLake_SafetyFence_Pickets', 'Pavilion_Bridges_SafetyPickets', 'Treehouse_DeckBalusters', 'Skybridge_SafetyBalusters',
    'Terrain_Ground', 'Terrain_FarShore', 'Collider_Walkable_Ramp',
    'Dining_Table_Top', 'Kitchen_Island_Top', 'Living_CoffeeTable_Top', 'Bed1_Elder_Frame', 'Living_Sofa_Base',
    'EntryGate_PierBase_W', // solid gate pier: a real obstacle, not a micro-prop
    'Study_Bookshelf', // "Book" must not punch a hole through solid furniture
    'Shore_Pier', 'ArtLake_Water_Edge',
  ];
  for (const name of kept) assert.equal(isHighPolyNonCollider(name), false, name);
});

test('resolveBucketCollection routes 2F Doors_Interactive, Water, Interior_Furniture, and Style_* while preserving 1F and Ground_Floor', () => {
  const thresh = SECOND_FLOOR_FURNITURE_MIN_Y;
  assert.equal(thresh, 3.7);

  // Mixed-floor collections route strictly when minY > thresholdY
  for (const col of [COLLECTIONS.doorsInteractive, COLLECTIONS.water, COLLECTIONS.interiorFurniture]) {
    assert.equal(resolveBucketCollection(col, 0.36), col);
    assert.equal(resolveBucketCollection(col, thresh), col);
    assert.equal(resolveBucketCollection(col, 4.05), COLLECTIONS.secondFloor);
  }

  // All 4 Style_* collections get a ::2F suffix above threshold
  for (const styleCol of [
    COLLECTIONS.styleJiangnan,
    COLLECTIONS.styleNordic,
    COLLECTIONS.styleTuscan,
    COLLECTIONS.styleConcrete,
  ]) {
    assert.equal(resolveBucketCollection(styleCol, 0.36), styleCol);
    assert.equal(resolveBucketCollection(styleCol, thresh), styleCol);
    assert.equal(resolveBucketCollection(styleCol, 4.005), `${styleCol}::2F`);
  }

  // Ground_Floor items above 3.7m (e.g. Stair_Tread_18 at 4.02m) are never reclassified
  assert.equal(resolveBucketCollection(COLLECTIONS.groundFloor, 4.02), COLLECTIONS.groundFloor);
  assert.equal(resolveBucketCollection(COLLECTIONS.treehouse, 4.2), COLLECTIONS.treehouse);
});

test('createCollectionRegistry hides 2F doors and Onsen2F water on Second_Floor=false without hiding 1F or stair meshes', () => {
  const registry = createCollectionRegistry();
  const root = new THREE.Group();

  const makeBoxMesh = (name, yMin, yMax, colName, extraUserData = {}) => {
    const geom = new THREE.BoxGeometry(1, yMax - yMin, 1);
    const mesh = new THREE.Mesh(geom, new THREE.MeshBasicMaterial());
    mesh.name = name;
    mesh.position.set(0, 0.5 * (yMin + yMax), 0);
    if (colName) mesh.userData[USER_DATA_KEYS.collection] = colName;
    Object.assign(mesh.userData, extraUserData);
    return mesh;
  };

  // Multi-primitive door groups (collection & interactive_door live on the parent Group in GLTF)
  const door1F = new THREE.Group();
  door1F.name = 'Door_Living_Slider';
  door1F.position.set(0, 0.36, -7);
  door1F.userData = {
    [USER_DATA_KEYS.collection]: COLLECTIONS.doorsInteractive,
    [USER_DATA_KEYS.interactiveDoor]: 'slide',
  };
  const door1FFrame = makeBoxMesh('Door_Living_Slider_0', 0, 2.8, null);
  const door1FGlass = makeBoxMesh('Door_Living_Slider_1', 0.05, 2.75, null);
  door1F.add(door1FFrame, door1FGlass);

  const door2F = new THREE.Group();
  door2F.name = 'Door_Master2F_South';
  door2F.position.set(-3.6, 4.05, -7.2);
  door2F.userData = {
    [USER_DATA_KEYS.collection]: COLLECTIONS.doorsInteractive,
    [USER_DATA_KEYS.interactiveDoor]: 'slide',
  };
  const door2FFrame = makeBoxMesh('Door_Master2F_South_0', 0, 2.7, null);
  const door2FGlass = makeBoxMesh('Door_Master2F_South_1', 0.055, 2.645, null);
  door2F.add(door2FFrame, door2FGlass);

  const water1F = makeBoxMesh('Water_MirrorPool', -0.05, 0.05, COLLECTIONS.water);
  const onsenWater = makeBoxMesh('Onsen2F_Water', 4.53, 4.55, COLLECTIONS.water);
  const onsenFoam = makeBoxMesh('Onsen2F_Foam', 4.50, 4.76, COLLECTIONS.water);
  const furn1F = makeBoxMesh('Living_Sofa', 0.36, 1.15, COLLECTIONS.interiorFurniture);
  const furn2F = makeBoxMesh('Bed4_Master2F', 4.13, 4.95, COLLECTIONS.interiorFurniture);
  const style1F = makeBoxMesh('StyleJN_Lattice_1F', 0.41, 3.26, COLLECTIONS.styleJiangnan);
  const style2F = makeBoxMesh('StyleJN_Lattice_2F', 4.10, 6.85, COLLECTIONS.styleJiangnan);
  const stair2F = makeBoxMesh('Stair_Tread_18', 4.02, 4.08, COLLECTIONS.groundFloor);
  const hiddenCollider = makeBoxMesh('Collider_2F_Proxy', 4.0, 4.2, COLLECTIONS.interiorFurniture, {
    [USER_DATA_KEYS.colliderOnly]: true,
  });
  hiddenCollider.visible = false;

  root.add(door1F, door2F, water1F, onsenWater, onsenFoam, furn1F, furn2F, style1F, style2F, stair2F, hiddenCollider);
  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    if (obj.isMesh) registry.registerToBucket(obj);
  });

  // Hide 2F (1F cutaway)
  registry.setCollectionVisible(COLLECTIONS.secondFloor, false);
  registry.setCollectionVisible(`${COLLECTIONS.styleJiangnan}::2F`, false);

  assert.equal(door2FFrame.visible, false);
  assert.equal(door2FGlass.visible, false);
  assert.equal(onsenWater.visible, false);
  assert.equal(onsenFoam.visible, false);
  assert.equal(furn2F.visible, false);
  assert.equal(style2F.visible, false);

  assert.equal(door1FFrame.visible, true);
  assert.equal(door1FGlass.visible, true);
  assert.equal(water1F.visible, true);
  assert.equal(furn1F.visible, true);
  assert.equal(style1F.visible, true);
  assert.equal(stair2F.visible, true);
  assert.equal(hiddenCollider.visible, false);

  // Restore 2F (2F / Full view)
  registry.setCollectionVisible(COLLECTIONS.secondFloor, true);
  registry.setCollectionVisible(`${COLLECTIONS.styleJiangnan}::2F`, true);

  assert.equal(door2FFrame.visible, true);
  assert.equal(door2FGlass.visible, true);
  assert.equal(onsenWater.visible, true);
  assert.equal(onsenFoam.visible, true);
  assert.equal(furn2F.visible, true);
  assert.equal(style2F.visible, true);
  assert.equal(hiddenCollider.visible, false, 'collider_only meshes must never be unhidden');
});
