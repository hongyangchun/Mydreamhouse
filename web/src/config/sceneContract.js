import sceneSpec from '../../../shared/scene_spec.json' with { type: 'json' };

const { collections, elevations, gltfContract, floorPlan, landmarks, lighting } = sceneSpec;
const COLLIDER_SKIP_COLLECTIONS = new Set(gltfContract.colliderSkipCollections);
const COLLIDER_SKIP_NAME_SUBSTRINGS = gltfContract.colliderSkipNameSubstrings;

export const COLLECTIONS = collections.keys;
export const COLLECTION_ORDER = collections.order;
export const ELEVATIONS = elevations;
export const NODE_NAMES = gltfContract.nodeNames;
export const INITIAL_OPEN_DOORS = new Set(gltfContract.initialOpenDoors);
export const USER_DATA_KEYS = gltfContract.userDataKeys;
export const SECOND_FLOOR_FURNITURE_MIN_Y = gltfContract.secondFloorFurnitureMinY;
export const FLOOR_PLAN = floorPlan;
export const LIGHTING_SPEC = lighting;

/** Convert a Blender right-handed Z-up `[x, y, z]` into Three.js Y-up `[x, z, -y]`. */
export const blenderToThree = ([x, y, z]) => [x, z, -y];

export const LANDMARKS = Object.freeze(
  Object.fromEntries(Object.entries(landmarks).map(([key, coords]) => [key, blenderToThree(coords)]))
);

export const SUN_POSITIONS = Object.freeze(
  Object.fromEntries(Object.entries(lighting.sunDirections).map(([key, vec]) => [key, Object.freeze(blenderToThree(vec))]))
);

export const PRACTICAL_LIGHT_SPECS = Object.freeze(
  lighting.webPracticalLights.map((spec) => Object.freeze({ ...spec, pos: Object.freeze(blenderToThree(spec.pos)) }))
);

/** Determine whether a static mesh should be excluded from the Octree walk collider. */
export function shouldSkipCollider(meshName, colName, isInsideDoor) {
  return (
    isInsideDoor ||
    COLLIDER_SKIP_COLLECTIONS.has(colName) ||
    COLLIDER_SKIP_NAME_SUBSTRINGS.some((substr) => meshName.includes(substr))
  );
}
