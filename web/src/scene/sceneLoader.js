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

const HIGH_POLY_NON_COLLIDER_TOKENS = [
  'Pavilion_Roof', 'Pavilion_Finial', 'Pavilion_Lantern', 'Treehouse_Roof', 'Treehouse_Eave', 'Treehouse_Books',
  'Boulder', 'Shore_Rock', 'ArtLake_Rock', 'Garden_Island_Rock', 'EastZen_Rock', 'EastZen_Moss', 'Cherry_Moss', 'MirrorRock',
  'Teapot', 'TeaCup', 'Book', 'Pillow', 'Cushion', 'Vase', 'Cup', 'Bottle', 'Bowl',
  'Faucet', 'Towel', 'Candle', 'Pendant', 'Chandelier', 'Sconce', 'Bulb',
  'RainBasin', 'Spout', 'Foam', 'RakeWave', 'Prop_Leaf',
];
const HIGH_POLY_COLLIDER_KEEP_TOKENS = ['Bookshelf'];

export function isHighPolyNonCollider(meshName) {
  return (
    !HIGH_POLY_COLLIDER_KEEP_TOKENS.some((t) => meshName.includes(t)) &&
    HIGH_POLY_NON_COLLIDER_TOKENS.some((t) => meshName.includes(t))
  );
}

const MIXED_FLOOR_COLLECTIONS = new Set([
  COLLECTIONS.interiorFurniture,
  COLLECTIONS.doorsInteractive,
  COLLECTIONS.water,
]);

export function resolveBucketCollection(baseColName, minY, thresholdY = SECOND_FLOOR_FURNITURE_MIN_Y) {
  if (MIXED_FLOOR_COLLECTIONS.has(baseColName)) {
    return minY > thresholdY ? COLLECTIONS.secondFloor : baseColName;
  }
  if (baseColName.startsWith('Style_')) {
    return minY > thresholdY ? `${baseColName}::2F` : baseColName;
  }
  return baseColName;
}

function findAncestor(obj, predicate) {
  for (let cur = obj; cur; cur = cur.parent) {
    if (predicate(cur)) return cur;
  }
  return null;
}

const isColliderFlagged = (obj) =>
  Boolean(obj.userData?.[USER_DATA_KEYS.colliderOnly] || obj.parent?.userData?.[USER_DATA_KEYS.colliderOnly]);

export function createCollectionRegistry() {
  const collectionBuckets = new Map();
  const tmpBox = new THREE.Box3();

  function registerToBucket(mesh) {
    const colOwner = findAncestor(mesh, (o) => Boolean(o.userData?.[USER_DATA_KEYS.collection]));
    const baseColName = colOwner ? colOwner.userData[USER_DATA_KEYS.collection] : 'Other';
    let colName = baseColName;
    if (MIXED_FLOOR_COLLECTIONS.has(baseColName) || baseColName.startsWith('Style_')) {
      mesh.updateMatrixWorld(true);
      tmpBox.setFromObject(mesh);
      colName = resolveBucketCollection(baseColName, tmpBox.min.y);
    }
    if (!collectionBuckets.has(colName)) collectionBuckets.set(colName, []);
    collectionBuckets.get(colName).push(mesh);
    return colName;
  }

  function setCollectionVisible(colName, visible) {
    (collectionBuckets.get(colName) || []).forEach((obj) => {
      if (!isColliderFlagged(obj)) obj.visible = visible;
    });
  }

  return { collectionBuckets, registerToBucket, setCollectionVisible };
}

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
  let decorationReport = null;

  const addColliderMesh = (mesh) => {
    mesh.updateMatrixWorld(true);
    const cMesh = new THREE.Mesh(mesh.geometry);
    cMesh.applyMatrix4(mesh.matrixWorld);
    colliderGroup.add(cMesh);
  };

  function registerMesh(mesh) {
    const colName = registerToBucket(mesh);
    if (isColliderFlagged(mesh) || colName === COLLECTIONS.collidersWalkable) {
      mesh.visible = false;
      addColliderMesh(mesh);
      return;
    }

    // Sunfall 2B: swap cushion geometry / hearth materials before material + lightmap registration.
    materialEffects.decorateMesh?.(mesh);
    const { isGlass, isWater } = materialEffects.registerMeshMaterial(mesh);
    if (isWater) return;

    const isFlame = mesh.name.includes('Fireplace_Flame');
    if (isFlame) {
      flameMeshes.push({ mesh, baseY: mesh.position.y, baseScaleY: mesh.scale.y, seed: Math.random() * 10 });
    }

    const isInsideDoor = Boolean(findAncestor(mesh, (o) => Boolean(o.userData?.[USER_DATA_KEYS.interactiveDoor])));
    if (!shouldSkipCollider(mesh.name, colName, isInsideDoor) && !isHighPolyNonCollider(mesh.name)) {
      addColliderMesh(mesh);
    }

    const isDynamic =
      isInsideDoor ||
      Boolean(findAncestor(mesh, (o) => o.name === NODE_NAMES.lakeBoatRoot || o.name.startsWith(NODE_NAMES.waterfowlPrefix)));
    const mat = mesh.material;
    if (mat && !Array.isArray(mat) && !isFlame && !isDynamic && mesh.geometry?.attributes?.position) {
      const lightmapAtlas = mesh.userData?.lightmap_atlas || mesh.geometry?.userData?.lightmap_atlas || '';
      const key = `${colName}::${mat.uuid}::${isGlass ? 1 : 0}::${lightmapAtlas}`;
      if (!mergeCandidates.has(key)) mergeCandidates.set(key, { colName, mat, isGlass, lightmapAtlas, meshes: [] });
      mergeCandidates.get(key).meshes.push(mesh);
    }
  }

  return new Promise((resolve, reject) => {
    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath(dracoPath);
    dracoLoader.setDecoderConfig({ type: 'wasm' });
    dracoLoader.preload();
    const loader = new GLTFLoader();
    loader.setDRACOLoader(dracoLoader);

    loader.load(
      url,
      (gltf) => {
        const root = gltf.scene;
        scene.add(root);
        root.updateMatrixWorld(true);
        root.traverse((child) => {
          if (child.name.startsWith(NODE_NAMES.waterfowlPrefix)) waterfowlNodes.set(child.name, child);
          if (child.name === NODE_NAMES.lakeBoatRoot) boatRoot = child;
          if (child.userData?.[USER_DATA_KEYS.interactiveDoor]) doorSystem.registerDoor(child);
          if (child.isMesh) registerMesh(child);
        });
        if (materialEffects.decorateScene) {
          decorationReport = materialEffects.decorateScene({ root, registerMesh, registerToBucket });
          // Prune replaced GLB meshes so staticBatcher & clay mode never revive hidden originals.
          mergeCandidates.forEach((cand) => {
            cand.meshes = cand.meshes.filter((m) => !m.userData?.__phase4aReplaced);
          });
          collectionBuckets.forEach((list, k) => {
            collectionBuckets.set(k, list.filter((m) => !m.userData?.__phase4aReplaced));
          });
          materialEffects.originalMaterials.forEach((_info, m) => {
            if (m.userData?.__phase4aReplaced) materialEffects.originalMaterials.delete(m);
          });
        }
        optimizeStaticBatches({ mergeCandidates, scene, collectionBuckets, originalMaterials: materialEffects.originalMaterials });
        resolve({ root, colliderGroup, collectionBuckets, waterfowlNodes, boatRoot, flameMeshes, setCollectionVisible, decorationReport });
      },
      (xhr) => {
        if (xhr.total > 0 && onProgress) onProgress(Math.min(99, Math.round((xhr.loaded / xhr.total) * 100)));
      },
      reject
    );
  });
}
