import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { PointerLockControls } from 'three/examples/jsm/controls/PointerLockControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

/**
 * Encapsulate Three.js renderer, scene, camera, post-processing bloom composer,
 * OrbitControls, PointerLockControls, and shadow refresh lifecycle.
 */
export function createRendererContext(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#b9d4ea');
  scene.fog = new THREE.FogExp2('#c4d8e6', 0.0022);

  const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 1200);
  camera.position.set(-19.5, 18.5, 25.5);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.14,
    0.45,
    1.05
  );
  composer.addPass(bloomPass);

  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.enableDamping = true;
  orbit.dampingFactor = 0.07;
  orbit.enablePan = true;
  // screenSpacePanning keeps vertical/horizontal panning glued to the drag direction on screen.
  orbit.screenSpacePanning = true;
  orbit.panSpeed = 1.15;
  orbit.zoomToCursor = true;
  // Allow a low-angle upward tilt (eaves, 2F terraces, treehouse) & close-up inspection (0.6m).
  orbit.maxPolarAngle = Math.PI * 0.62;
  orbit.minDistance = 0.6;
  orbit.maxDistance = 260.0;
  orbit.autoRotate = false;
  orbit.autoRotateSpeed = 0.85;
  orbit.target.set(0, 2.4, -4.5);

  function setOrbitTool(tool) {
    if (tool === 'pan') {
      orbit.mouseButtons.LEFT = THREE.MOUSE.PAN;
      orbit.mouseButtons.RIGHT = THREE.MOUSE.ROTATE;
      orbit.touches.ONE = THREE.TOUCH.PAN;
    } else {
      orbit.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
      orbit.mouseButtons.RIGHT = THREE.MOUSE.PAN;
      orbit.touches.ONE = THREE.TOUCH.ROTATE;
    }
  }

  const pointerLock = new PointerLockControls(camera, renderer.domElement);
  const lookEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  const alignForward = new THREE.Vector3();
  let cameraAnim = null;

  const toVec3 = (v) => (Array.isArray(v) ? new THREE.Vector3(...v) : new THREE.Vector3().copy(v));

  function animateCameraTo(pos, target, { duration = 0.9, instant = false } = {}) {
    const endPos = toVec3(pos);
    const endTarget = toVec3(target);
    if (instant) {
      camera.position.copy(endPos);
      orbit.target.copy(endTarget);
      orbit.update();
      cameraAnim = null;
      return;
    }
    cameraAnim = {
      startPos: camera.position.clone(),
      endPos,
      startTarget: orbit.target.clone(),
      endTarget,
      progress: 0,
      duration,
    };
  }

  /**
   * Keep the orbit camera above the terrain; returns true when a correction was applied.
   */
  function clampCameraGround(minY = 0.45) {
    if (camera.position.y >= minY) return false;
    camera.position.y = minY;
    return true;
  }

  function setAutoRotate(enabled) {
    orbit.autoRotate = Boolean(enabled);
  }

  function updateCameraAnimation(dt) {
    if (!cameraAnim) return false;
    cameraAnim.progress += dt / cameraAnim.duration;
    if (cameraAnim.progress >= 1) {
      camera.position.copy(cameraAnim.endPos);
      orbit.target.copy(cameraAnim.endTarget);
      cameraAnim = null;
    } else {
      const u = cameraAnim.progress;
      const ease = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
      camera.position.lerpVectors(cameraAnim.startPos, cameraAnim.endPos, ease);
      orbit.target.lerpVectors(cameraAnim.startTarget, cameraAnim.endTarget, ease);
    }
    clampCameraGround();
    orbit.update();
    return true;
  }

  function hasCameraAnimation() {
    return cameraAnim !== null;
  }

  function applyLookDelta(dx, dy, sensitivity = 0.0028) {
    lookEuler.setFromQuaternion(camera.quaternion);
    lookEuler.y -= dx * sensitivity;
    lookEuler.x -= dy * sensitivity;
    lookEuler.x = Math.max(-Math.PI * 0.45, Math.min(Math.PI * 0.45, lookEuler.x));
    camera.quaternion.setFromEuler(lookEuler);
  }

  function requestPointerLock(onRejected) {
    try {
      const maybePromise = renderer.domElement.requestPointerLock();
      if (maybePromise && typeof maybePromise.catch === 'function') {
        maybePromise.catch(() => {
          if (onRejected) onRejected();
        });
      }
    } catch {
      if (onRejected) onRejected();
    }
  }

  function unlockPointer() {
    if (pointerLock.isLocked) {
      pointerLock.unlock();
    }
  }

  function isPointerLocked() {
    return pointerLock.isLocked;
  }

  function alignOrbitToCamera(distance = 6.0) {
    camera.getWorldDirection(alignForward);
    orbit.target.copy(camera.position).addScaledVector(alignForward, distance);
    orbit.update();
  }

  function refreshShadows() {
    renderer.shadowMap.needsUpdate = true;
  }

  function handleResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);
  }

  window.addEventListener('resize', handleResize);

  function dispose() {
    window.removeEventListener('resize', handleResize);
    orbit.dispose();
    pointerLock.dispose();
    composer.dispose();
    renderer.dispose();
  }

  return {
    renderer,
    scene,
    camera,
    composer,
    bloomPass,
    orbit,
    pointerLock,
    setOrbitTool,
    animateCameraTo,
    updateCameraAnimation,
    hasCameraAnimation,
    clampCameraGround,
    setAutoRotate,
    applyLookDelta,
    requestPointerLock,
    unlockPointer,
    isPointerLocked,
    alignOrbitToCamera,
    refreshShadows,
    render: () => composer.render(),
    dispose,
  };
}
