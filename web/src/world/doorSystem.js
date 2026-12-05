import * as THREE from 'three';
import { INITIAL_OPEN_DOORS, USER_DATA_KEYS, blenderToThree } from '../config/sceneContract.js';

/**
 * Manage interactive hinged & sliding doors: registration, smooth animation,
 * crosshair raycasting, and capsule-vs-closed-door collision resolution.
 */
export function createDoorSystem() {
  const interactiveDoors = [];
  const doorStates = new WeakMap();
  const doorRaycaster = new THREE.Raycaster();
  doorRaycaster.far = 3.2;
  const screenCenter = new THREE.Vector2(0, 0);
  const tmpCenter = new THREE.Vector3();
  const tmpPush = new THREE.Vector3();

  function applyDoorTransform(entry, state) {
    if (entry.kind === 'slide') {
      entry.root.position.copy(entry.basePos).addScaledVector(entry.slideVec, state.progress);
    } else {
      entry.root.rotation.y = entry.baseRotY + entry.openAngleRad * state.progress;
    }
    entry.root.updateMatrixWorld(true);
    entry.box.setFromObject(entry.root);
    entry.box.expandByScalar(0.06);
  }

  function registerDoor(node) {
    const kind = node.userData?.[USER_DATA_KEYS.interactiveDoor];
    if (!kind) return null;

    const openDeg = Number(node.userData[USER_DATA_KEYS.doorOpenDeg] || 85);
    const slideArr = node.userData[USER_DATA_KEYS.doorSlide] || [0, 0, 0];
    const [sx, sy, sz] = blenderToThree(slideArr);
    const slideVec = new THREE.Vector3(sx, sy, sz);

    const meshes = [];
    node.traverse((c) => {
      if (c.isMesh) meshes.push(c);
    });

    const startOpen = INITIAL_OPEN_DOORS.has(node.name);
    const state = {
      isOpen: startOpen,
      progress: startOpen ? 1 : 0,
    };
    const doorEntry = Object.freeze({
      root: node,
      kind,
      baseRotY: node.rotation.y,
      openAngleRad: THREE.MathUtils.degToRad(openDeg),
      basePos: node.position.clone(),
      slideVec,
      get isOpen() {
        return state.isOpen;
      },
      get progress() {
        return state.progress;
      },
      label: node.userData[USER_DATA_KEYS.doorLabel] || node.name,
      meshes,
      box: new THREE.Box3(),
    });
    doorStates.set(doorEntry, state);

    if (state.isOpen) {
      applyDoorTransform(doorEntry, state);
    } else {
      node.updateMatrixWorld(true);
      doorEntry.box.setFromObject(node);
      doorEntry.box.expandByScalar(0.06);
    }

    interactiveDoors.push({ entry: doorEntry, state });
    return doorEntry;
  }

  function toggleDoor(door) {
    const state = door ? doorStates.get(door) : null;
    if (!state) return null;
    state.isOpen = !state.isOpen;
    return {
      isOpen: state.isOpen,
      label: door.label,
      message: `${state.isOpen ? '已打开' : '已关闭'}：${door.label}`,
    };
  }

  function update(dt, onSettled) {
    let anyMoved = false;
    for (let i = 0; i < interactiveDoors.length; i++) {
      const { entry: d, state } = interactiveDoors[i];
      const target = state.isOpen ? 1 : 0;
      if (Math.abs(state.progress - target) > 0.002) {
        state.progress += (target - state.progress) * Math.min(1, dt * 8.5);
        if (Math.abs(state.progress - target) < 0.004) {
          state.progress = target;
          if (onSettled) onSettled();
        }
        if (d.kind === 'slide') {
          d.root.position.copy(d.basePos).addScaledVector(d.slideVec, state.progress);
        } else {
          d.root.rotation.y = d.baseRotY + d.openAngleRad * state.progress;
        }
        d.root.updateMatrixWorld(true);
        anyMoved = true;
      }
      d.box.setFromObject(d.root);
      d.box.expandByScalar(0.06);
    }
    return anyMoved;
  }

  function isDoorVisible(door) {
    for (let cur = door.root; cur; cur = cur.parent) {
      if (cur.visible === false) return false;
    }
    return door.meshes.length === 0 || door.meshes.some((m) => m.visible);
  }

  function raycastHover(camera) {
    doorRaycaster.setFromCamera(screenCenter, camera);
    let best = null;
    let bestDist = Infinity;
    for (let i = 0; i < interactiveDoors.length; i++) {
      const d = interactiveDoors[i].entry;
      if (!isDoorVisible(d)) continue;
      const visibleMeshes = d.meshes.filter((m) => m.visible);
      if (visibleMeshes.length === 0) continue;
      const hits = doorRaycaster.intersectObjects(visibleMeshes, false);
      if (hits.length > 0 && hits[0].distance < bestDist) {
        bestDist = hits[0].distance;
        best = d;
      }
    }
    return best;
  }

  function resolvePlayerBoxCollisions(playerBox, playerCollider) {
    for (let i = 0; i < interactiveDoors.length; i++) {
      const { entry: d, state } = interactiveDoors[i];
      if (state.progress > 0.45 || !isDoorVisible(d)) continue;
      if (playerBox.intersectsBox(d.box)) {
        d.box.getCenter(tmpCenter);
        tmpPush.set(playerCollider.start.x - tmpCenter.x, 0, playerCollider.start.z - tmpCenter.z);
        if (tmpPush.lengthSq() < 1e-5) tmpPush.set(0, 0, 1);
        tmpPush.normalize().multiplyScalar(0.08);
        playerCollider.translate(tmpPush);
      }
    }
  }

  function setDoorState(doorName, isOpen, instant = false) {
    const rec = interactiveDoors.find((item) => item.entry.root.name === doorName);
    if (!rec) return false;
    rec.state.isOpen = Boolean(isOpen);
    if (instant) {
      rec.state.progress = rec.state.isOpen ? 1 : 0;
      applyDoorTransform(rec.entry, rec.state);
    }
    return true;
  }

  function resetDoors() {
    for (let i = 0; i < interactiveDoors.length; i++) {
      const { entry, state } = interactiveDoors[i];
      state.isOpen = INITIAL_OPEN_DOORS.has(entry.root.name);
      state.progress = state.isOpen ? 1 : 0;
      applyDoorTransform(entry, state);
    }
  }

  return {
    registerDoor,
    toggleDoor,
    setDoorState,
    resetDoors,
    update,
    raycastHover,
    resolvePlayerBoxCollisions,
    getDoors: () => interactiveDoors.map((d) => d.entry),
  };
}
