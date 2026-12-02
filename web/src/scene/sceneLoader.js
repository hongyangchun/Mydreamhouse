import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import {
  COLLECTIONS,
  NODE_NAMES,
  SECOND_FLOOR_FURNITURE_MIN_Y,
  USER_DATA_KEYS,
  shouldSkipCollider,
} from '../config/sceneContract.js';
import { optimizeStaticBatches } from './staticBatcher.js';

/**
 * Ultra-high-poly, non-walkable micro-props and unreachable high roofs. They are left out of the walk
 * Octree collider group so `walkController.ensureOctree()` stays fast on the first Walk-mode entry.
 * NEVER list structural surfaces (walls, floors, slabs, plinths, stairs, bridges, railings, terrain,
 * walkways, Colliders_Walkable) or main furniture (tables, beds, sofas, kitchen islands) here.
 * Names are runtime THREE.Mesh.name values = glTF NODE names (instanced meshes such as the 97 shoreline
 * rocks share the "Src_Boulder" mesh but are named Shore_Rock_* / ArtLake_Rock_*).
 */
const HIGH_POLY_NON_COLLIDER_TOKENS = [
  'Pavilion_Roof', 'Pavilion_Finial', 'Pavilion_Lantern', 'Treehouse_Roof', 'Treehouse_Eave', 'Treehouse_Books',
  'Boulder', 'Shore_Rock', 'ArtLake_Rock', 'Garden_Island_Rock', 'EastZen_Rock', 'EastZen_Moss', 'Cherry_Moss', 'MirrorRock',
  'Teapot', 'TeaCup', 'Book', 'Pillow', 'Cushion', 'Vase', 'Cup', 'Bottle', 'Bowl',
  'Faucet', 'Towel', 'Candle', 'Pendant', 'Chandelier', 'Sconce', 'Bulb',
  'RainBasin', 'Spout', 'Foam', 'RakeWave',
];
// Solid furniture whose name merely contains a micro-prop token (e.g. "Book" in "Study_Bookshelf") keeps its collider.
const HIGH_POLY_COLLIDER_KEEP_TOKENS = ['Bookshelf'];

export function isHighPolyNonCollider(meshName) {
  if (HIGH_POLY_COLLIDER_KEEP_TOKENS.some((t) => meshName.includes(t))) return false;
  return HIGH_POLY_NON_COLLIDER_TOKENS.some((t) => meshName.includes(t));
}

const MIXED_FLOOR_SECOND_FLOOR_COLLECTIONS = new Set([
  COLLECTIONS.interiorFurniture,
  COLLECTIONS.doorsInteractive,
  COLLECTIONS.water,
]);

/**
 * Resolve the runtime visibility bucket for a mesh given its exported glTF collection
 * and world-space minimum Y elevation.
 */
export function resolveBucketCollection(baseColName, minY, thresholdY = SECOND_FLOOR_FURNITURE_MIN_Y) {
  if (MIXED_FLOOR_SECOND_FLOOR_COLLECTIONS.has(baseColName)) {
    return minY > thresholdY ? COLLECTIONS.secondFloor : baseColName;
  }
  if (baseColName.startsWith('Style_')) {
    return minY > thresholdY ? `${baseColName}::2F` : baseColName;
  }
  return baseColName;
}

function resolveCollection(obj) {
  let cur = obj;
  while (cur) {
    if (cur.userData?.[USER_DATA_KEYS.collection]) {
      return cur.userData[USER_DATA_KEYS.collection];
    }
    cur = cur.parent;
  }
  return 'Other';
}

function hasAncestorFlag(obj, predicate) {
  let cur = obj;
  while (cur) {
    if (predicate(cur)) return true;
    cur = cur.parent;
  }
  return false;
}

/**
 * Manage collection visibility buckets, splitting 2F-elevated items from mixed-floor
 * collections (`Interior_Furniture`, `Doors_Interactive`, `Water`, `Style_*`).
 */
export function createCollectionRegistry() {
  const collectionBuckets = new Map();
  const tmpBox = new THREE.Box3();

  function registerToBucket(mesh) {
    const baseColName = resolveCollection(mesh);
    let colName = baseColName;
    if (MIXED_FLOOR_SECOND_FLOOR_COLLECTIONS.has(baseColName) || baseColName.startsWith('Style_')) {
      mesh.updateMatrixWorld(true);
      tmpBox.setFromObject(mesh);
      colName = resolveBucketCollection(baseColName, tmpBox.min.y);
    }
    if (!collectionBuckets.has(colName)) {
      collectionBuckets.set(colName, []);
    }
    collectionBuckets.get(colName).push(mesh);
    return colName;
  }

  function setCollectionVisible(colName, visible) {
    const list = collectionBuckets.get(colName) || [];
    list.forEach((obj) => {
      if (!obj.userData?.[USER_DATA_KEYS.colliderOnly] && !obj.parent?.userData?.[USER_DATA_KEYS.colliderOnly]) {
        obj.visible = visible;
      }
    });
  }

  return {
    collectionBuckets,
    registerToBucket,
    setCollectionVisible,
  };
}

/**
 * Load the GLB architectural scene, classify meshes into collections,
 * register interactive doors, water & flame entities, batch static geometry,
 * and build the walkable collider group.
 */
export function loadDreamHouseScene({
  url = '/models/dream_house.glb',
  dracoPath = '/draco/',
  scene,
  materialEffects,
  doorSystem,
  onProgress,
}) {
  const { collectionBuckets, registerToBucket, setCollectionVisible } = createCollectionRegistry();
  const colliderGroup = new THREE.Group();
  const mergeCandidates = new Map();
  const flameMeshes = [];
  const waterfowlNodes = new Map();
  let boatRoot = null;

  function registerMesh(mesh) {
    const colName = registerToBucket(mesh);

    const isColliderOnly = Boolean(
      mesh.userData?.[USER_DATA_KEYS.colliderOnly] ||
        mesh.parent?.userData?.[USER_DATA_KEYS.colliderOnly] ||
        colName === COLLECTIONS.collidersWalkable
    );
    if (isColliderOnly) {
      mesh.visible = false;
      mesh.updateMatrixWorld(true);
      const cMesh = new THREE.Mesh(mesh.geometry);
      cMesh.applyMatrix4(mesh.matrixWorld);
      colliderGroup.add(cMesh);
      return;
    }

    const { isGlass, isWater } = materialEffects.registerMeshMaterial(mesh);
    if (isWater) {
      return;
    }

    const isFlame = mesh.name.includes('Fireplace_Flame');
    if (isFlame) {
      flameMeshes.push({ mesh, baseY: mesh.position.y, baseScaleY: mesh.scale.y, seed: Math.random() * 10 });
    }

    const isInsideDoor = hasAncestorFlag(mesh, (o) => Boolean(o.userData?.[USER_DATA_KEYS.interactiveDoor]));
    if (!shouldSkipCollider(mesh.name, colName, isInsideDoor) && !isHighPolyNonCollider(mesh.name)) {
      mesh.updateMatrixWorld(true);
      const cMesh = new THREE.Mesh(mesh.geometry);
      cMesh.applyMatrix4(mesh.matrixWorld);
      colliderGroup.add(cMesh);
    }

    const isDynamic = hasAncestorFlag(
      mesh,
      (o) =>
        Boolean(o.userData?.[USER_DATA_KEYS.interactiveDoor]) ||
        o.name === NODE_NAMES.lakeBoatRoot ||
        o.name.startsWith(NODE_NAMES.waterfowlPrefix)
    );
    const mat = mesh.material;
    if (mat && !Array.isArray(mat) && !isFlame && !isDynamic && mesh.geometry?.attributes?.position) {
      const key = `${colName}::${mat.uuid}::${isGlass ? 1 : 0}`;
      if (!mergeCandidates.has(key)) {
        mergeCandidates.set(key, { colName, mat, isGlass, meshes: [] });
      }
      mergeCandidates.get(key).meshes.push(mesh);
    }
  }

  return new Promise((resolve, reject) => {
    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath(dracoPath);
    dracoLoader.setDecoderConfig({ type: 'wasm' });
    dracoLoader.preload(); // fetch draco_wasm_wrapper.js + draco_decoder.wasm in parallel with the GLB
    const loader = new GLTFLoader();
    loader.setDRACOLoader(dracoLoader);

    loader.load(
      url,
      (gltf) => {
        const root = gltf.scene;
        scene.add(root);
        root.updateMatrixWorld(true);

        root.traverse((child) => {
          if (child.name.startsWith(NODE_NAMES.waterfowlPrefix)) {
            waterfowlNodes.set(child.name, child);
          }
          if (child.name === NODE_NAMES.lakeBoatRoot) boatRoot = child;
          if (child.userData?.[USER_DATA_KEYS.interactiveDoor]) {
            doorSystem.registerDoor(child);
          }
          if (child.isMesh) {
            registerMesh(child);
          }
        });

        optimizeStaticBatches({
          mergeCandidates,
          scene,
          collectionBuckets,
          originalMaterials: materialEffects.originalMaterials,
        });

        resolve({
          root,
          colliderGroup,
          collectionBuckets,
          waterfowlNodes,
          boatRoot,
          flameMeshes,
          setCollectionVisible,
        });
      },
      (xhr) => {
        if (xhr.total > 0 && onProgress) {
          onProgress(Math.min(99, Math.round((xhr.loaded / xhr.total) * 100)));
        }
      },
      (err) => reject(err)
    );
  });
}
