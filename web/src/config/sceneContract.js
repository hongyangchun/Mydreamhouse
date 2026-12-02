import sceneSpec from '../../../shared/scene_spec.json' with { type: 'json' };

export const SCENE_SPEC = sceneSpec;
export const COLLECTIONS = sceneSpec.collections.keys;
export const COLLECTION_ORDER = sceneSpec.collections.order;
export const ELEVATIONS = sceneSpec.elevations;
export const NODE_NAMES = sceneSpec.gltfContract.nodeNames;
export const INITIAL_OPEN_DOORS = new Set(sceneSpec.gltfContract.initialOpenDoors);
export const USER_DATA_KEYS = sceneSpec.gltfContract.userDataKeys;
export const SECOND_FLOOR_FURNITURE_MIN_Y = sceneSpec.gltfContract.secondFloorFurnitureMinY;
export const COLLIDER_SKIP_COLLECTIONS = new Set(sceneSpec.gltfContract.colliderSkipCollections);
export const COLLIDER_SKIP_NAME_SUBSTRINGS = sceneSpec.gltfContract.colliderSkipNameSubstrings;
export const FLOOR_PLAN = sceneSpec.floorPlan;

/**
 * Convert a Blender right-handed Z-up coordinate `[x, y, z]`
 * into a Three.js right-handed Y-up coordinate `[x, z, -y]`.
 */
export function blenderToThree([x, y, z]) {
  return [x, z, -y];
}

export const LANDMARKS = Object.freeze(
  Object.fromEntries(
    Object.entries(sceneSpec.landmarks).map(([key, coords]) => [key, blenderToThree(coords)])
  )
);

/**
 * Determine whether a static mesh should be excluded from the Octree walk collider.
 */
export function shouldSkipCollider(meshName, colName, isInsideDoor) {
  if (isInsideDoor || COLLIDER_SKIP_COLLECTIONS.has(colName)) {
    return true;
  }
  return COLLIDER_SKIP_NAME_SUBSTRINGS.some((substr) => meshName.includes(substr));
}
