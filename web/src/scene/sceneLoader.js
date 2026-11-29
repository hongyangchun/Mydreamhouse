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
  const collectionBuckets = new Map();
  const colliderGroup = new THREE.Group();
  const mergeCandidates = new Map();
  const flameMeshes = [];
  const waterfowlNodes = new Map();
  let boatRoot = null;

  const tmpBox = new THREE.Box3();

  function setCollectionVisible(colName, visible) {
    const list = collectionBuckets.get(colName) || [];
    list.forEach((obj) => {
      if (!obj.userData?.[USER_DATA_KEYS.colliderOnly]) {
        obj.visible = visible;
      }
    });
  }

  function registerMesh(mesh) {
    let colName = resolveCollection(mesh);
    if (colName === COLLECTIONS.interiorFurniture) {
      mesh.updateMatrixWorld(true);
      tmpBox.setFromObject(mesh);
      if (tmpBox.min.y > SECOND_FLOOR_FURNITURE_MIN_Y) {
        colName = COLLECTIONS.secondFloor;
      }
    }
    if (!collectionBuckets.has(colName)) {
      collectionBuckets.set(colName, []);
    }
    collectionBuckets.get(colName).push(mesh);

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
    if (!shouldSkipCollider(mesh.name, colName, isInsideDoor)) {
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
