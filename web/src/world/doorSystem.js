import * as THREE from 'three';
import { INITIAL_OPEN_DOORS, USER_DATA_KEYS, blenderToThree } from '../config/sceneContract.js';

/**
 * Manage interactive hinged & sliding doors: registration, smooth animation,
 * automatic proximity opening in Walk mode, silent click toggling, and collision.
 */
export function createDoorSystem() {
  const interactiveDoors = [];
  const doorStates = new WeakMap();
  const doorRaycaster = new THREE.Raycaster();
  doorRaycaster.far = 3.2;
  const screenCenter = new THREE.Vector2(0, 0);
  const tmpCenter = new THREE.Vector3();
  const tmpPush = new THREE.Vector3();

  function syncDoorBox(entry) {
    entry.root.updateMatrixWorld(true);
    entry.box.setFromObject(entry.root);
    entry.box.expandByScalar(0.06);
  }

  function applyDoorPose(entry, progress) {
    if (entry.kind === 'slide') {
      entry.root.position.copy(entry.basePos).addScaledVector(entry.slideVec, progress);
    } else {
      entry.root.rotation.y = entry.baseRotY + entry.openAngleRad * progress;
    }
    syncDoorBox(entry);
  }

  function registerDoor(node) {
    const kind = node.userData?.[USER_DATA_KEYS.interactiveDoor];
    if (!kind) return null;

    const openDeg = Number(node.userData[USER_DATA_KEYS.doorOpenDeg] || 85);
    const [sx, sy, sz] = blenderToThree(node.userData[USER_DATA_KEYS.doorSlide] || [0, 0, 0]);
    const meshes = [];
    node.traverse((c) => { if (c.isMesh) meshes.push(c); });

    const startOpen = INITIAL_OPEN_DOORS.has(node.name);
    const state = { isOpen: startOpen, progress: startOpen ? 1 : 0 };
    const doorEntry = Object.freeze({
      root: node,
      kind,
      baseRotY: node.rotation.y,
      openAngleRad: THREE.MathUtils.degToRad(openDeg),
      basePos: node.position.clone(),
      slideVec: new THREE.Vector3(sx, sy, sz),
      get isOpen() { return state.isOpen; },
      get progress() { return state.progress; },
      label: node.userData[USER_DATA_KEYS.doorLabel] || node.name,
      meshes,
      box: new THREE.Box3(),
    });
    doorStates.set(doorEntry, state);
    if (state.isOpen) applyDoorPose(doorEntry, 1);
    else syncDoorBox(doorEntry);

    interactiveDoors.push({ entry: doorEntry, state });
    return doorEntry;
  }

  function toggleDoor(door) {
    const state = door ? doorStates.get(door) : null;
    if (!state) return null;
    state.isOpen = !state.isOpen;
    return { isOpen: state.isOpen, label: door.label, message: `${state.isOpen ? '已打开' : '已关闭'}：${door.label}` };
  }

  function isDoorVisible(door) {
    for (let cur = door.root; cur; cur = cur.parent) {
      if (cur.visible === false) return false;
    }
    return door.meshes.length === 0 || door.meshes.some((m) => m.visible);
  }

  /**
   * Gently auto-open any closed visible door within horizontal reach of the walking visitor
   * so interior walkthroughs flow naturally without HUD keybind prompts.
   */
  function autoOpenNear(playerPos, triggerRadius = 2.25) {
    if (!playerPos) return 0;
    let opened = 0;
    const rSq = triggerRadius * triggerRadius;
    for (let i = 0; i < interactiveDoors.length; i++) {
      const { entry: d, state } = interactiveDoors[i];
      if (state.isOpen || !isDoorVisible(d)) continue;
      d.box.getCenter(tmpCenter);
      if (Math.abs(playerPos.y - tmpCenter.y) > 2.0) continue;
      const dx = playerPos.x - tmpCenter.x;
      const dz = playerPos.z - tmpCenter.z;
      if (dx * dx + dz * dz <= rSq) {
        state.isOpen = true;
        opened += 1;
      }
    }
    return opened;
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
          onSettled?.();
        }
        applyDoorPose(d, state.progress);
        anyMoved = true;
      } else {
        d.box.setFromObject(d.root);
        d.box.expandByScalar(0.06);
      }
    }
    return anyMoved;
  }

  function raycastHover(camera) {
    doorRaycaster.setFromCamera(screenCenter, camera);
    let best = null, bestDist = Infinity;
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
    let hitDoor = null;
    for (let i = 0; i < interactiveDoors.length; i++) {
      const { entry: d, state } = interactiveDoors[i];
      if (state.progress > 0.45 || !isDoorVisible(d) || !playerBox.intersectsBox(d.box)) continue;
      d.box.getCenter(tmpCenter);
      tmpPush.set(playerCollider.start.x - tmpCenter.x, 0, playerCollider.start.z - tmpCenter.z);
      if (tmpPush.lengthSq() < 1e-5) tmpPush.set(0, 0, 1);
      playerCollider.translate(tmpPush.normalize().multiplyScalar(0.08));
      hitDoor = d;
    }
    return hitDoor;
  }

  function setDoorState(doorName, isOpen, instant = false) {
    const rec = interactiveDoors.find((item) => item.entry.root.name === doorName);
    if (!rec) return false;
    rec.state.isOpen = Boolean(isOpen);
    if (instant) {
      rec.state.progress = rec.state.isOpen ? 1 : 0;
      applyDoorPose(rec.entry, rec.state.progress);
    }
    return true;
  }

  function resetDoors() {
    for (const { entry, state } of interactiveDoors) {
      state.isOpen = INITIAL_OPEN_DOORS.has(entry.root.name);
      state.progress = state.isOpen ? 1 : 0;
      applyDoorPose(entry, state.progress);
    }
  }

  return {
    registerDoor, toggleDoor, autoOpenNear, setDoorState, resetDoors, update, raycastHover, resolvePlayerBoxCollisions,
    getDoors: () => interactiveDoors.map((d) => d.entry),
  };
}
