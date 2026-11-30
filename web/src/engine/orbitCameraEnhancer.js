import * as THREE from 'three';
import { USER_DATA_KEYS } from '../config/sceneContract.js';

const FLY_SPEED = 12.0;
const FLY_FAST_SPEED = 24.0;
const MIN_CAMERA_Y = 0.45;
const MIN_TARGET_Y = -1.5;
const FOCUS_MAX_HIT_DISTANCE = 220.0;
const FOCUS_DISTANCE_SCALE = 0.55;
const FOCUS_MIN_DISTANCE = 4.0;
const FOCUS_MAX_DISTANCE = 18.0;
const FOCUS_MIN_CAMERA_Y = 1.2;
const FOCUS_CAMERA_CLEARANCE = 0.6;
const FOCUS_DURATION = 0.72;

/**
 * Orbit-mode camera superpowers: WASDQE free-fly (camera + orbit target move together so
 * the pivot offset is preserved) and double-click raycast focus onto visible scene geometry.
 * The caller owns the `navMode === 'orbit'` gate and calls `orbit.update()` after flying.
 */
export function createOrbitCameraEnhancer({
  camera,
  orbit,
  scene,
  animateCameraTo,
  clampCameraGround,
  onUserInteract,
  onFocusStatus,
}) {
  const flyForward = new THREE.Vector3();
  const flyRight = new THREE.Vector3();
  const flyDelta = new THREE.Vector3();
  const focusRaycaster = new THREE.Raycaster();
  const focusNdc = new THREE.Vector2();
  const focusDir = new THREE.Vector3();
  const focusPos = new THREE.Vector3();
  const focusTargets = [];

  /**
   * Fly camera & target together: W/S follow the full look direction, A/D strafe along
   * camera right, E/Q rise/sink, Shift doubles speed. Returns true when the camera moved.
   */
  function updateOrbitFly(dt, keys) {
    if (!keys) return false;
    if (!(keys.w || keys.s || keys.a || keys.d || keys.q || keys.e)) return false;
    onUserInteract?.();

    camera.getWorldDirection(flyForward);
    flyRight.crossVectors(flyForward, camera.up).normalize();
    flyDelta.set(0, 0, 0);
    if (keys.w) flyDelta.add(flyForward);
    if (keys.s) flyDelta.sub(flyForward);
    if (keys.d) flyDelta.add(flyRight);
    if (keys.a) flyDelta.sub(flyRight);
    if (keys.e) flyDelta.y += 1;
    if (keys.q) flyDelta.y -= 1;
    if (flyDelta.lengthSq() < 1e-8) return false;

    flyDelta.normalize().multiplyScalar((keys.shift ? FLY_FAST_SPEED : FLY_SPEED) * dt);
    const prevTargetY = orbit.target.y;
    camera.position.add(flyDelta);
    orbit.target.add(flyDelta);
    if (clampCameraGround(MIN_CAMERA_Y)) {
      // Camera hit the ground floor: stop the pivot from sinking any deeper than MIN_TARGET_Y.
      orbit.target.y = Math.max(orbit.target.y, Math.min(prevTargetY, MIN_TARGET_Y));
    }
    return true;
  }

  function isVisibleChain(obj) {
    for (let cur = obj; cur; cur = cur.parent) {
      if (cur.visible === false) return false;
    }
    return true;
  }

  /**
   * Gather raycastable meshes only: skips Points/Line/Sprite, hidden layers (and their
   * ancestors) and invisible collision proxies flagged `userData.collider_only`.
   */
  function collectFocusTargets() {
    focusTargets.length = 0;
    scene.traverse((obj) => {
      if (obj.isMesh && !obj.userData?.[USER_DATA_KEYS.colliderOnly] && isVisibleChain(obj)) {
        focusTargets.push(obj);
      }
    });
    return focusTargets;
  }

  /**
   * Glide the camera to a close-up of the visible surface under a client point, approaching
   * along the current viewing direction. Returns false when nothing focusable was hit.
   */
  function focusAtClientPoint(clientX, clientY, domElement) {
    const rect = domElement.getBoundingClientRect();
    focusNdc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    focusRaycaster.far = FOCUS_MAX_HIT_DISTANCE;
    focusRaycaster.setFromCamera(focusNdc, camera);
    const hit = focusRaycaster.intersectObjects(collectFocusTargets(), false)[0];
    if (!hit) return false;

    const currentDist = camera.position.distanceTo(hit.point);
    const dist = THREE.MathUtils.clamp(
      currentDist * FOCUS_DISTANCE_SCALE,
      FOCUS_MIN_DISTANCE,
      FOCUS_MAX_DISTANCE
    );
    focusDir.copy(camera.position).sub(hit.point).normalize();
    focusPos.copy(hit.point).addScaledVector(focusDir, dist);
    focusPos.y = Math.max(focusPos.y, Math.max(FOCUS_MIN_CAMERA_Y, hit.point.y + FOCUS_CAMERA_CLEARANCE));

    onUserInteract?.();
    animateCameraTo(
      [focusPos.x, focusPos.y, focusPos.z],
      [hit.point.x, hit.point.y, hit.point.z],
      { duration: FOCUS_DURATION }
    );
    onFocusStatus?.('已聚焦该处，可自由旋转缩放（按 R 复位全景）');
    return true;
  }

  return { updateOrbitFly, focusAtClientPoint };
}
