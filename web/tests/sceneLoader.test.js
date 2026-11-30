import test from 'node:test';
import assert from 'node:assert/strict';
import { isHighPolyNonCollider } from '../src/scene/sceneLoader.js';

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
