import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { PointerLockControls } from 'three/examples/jsm/controls/PointerLockControls.js';
import { POST_PROCESSING_CONFIG, createPostProcessingPipeline } from './postProcessing.js';
import { BOOKMARKS, DEFAULT_BOOKMARK } from '../config/presets.js';

/**
 * Encapsulate Three.js renderer, scene, camera, post-processing bloom composer,
 * OrbitControls, PointerLockControls, and shadow refresh lifecycle.
 */
export function createRendererContext(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = POST_PROCESSING_CONFIG.toneMapping;
  renderer.toneMappingExposure = POST_PROCESSING_CONFIG.defaultExposure;
  renderer.outputColorSpace = POST_PROCESSING_CONFIG.outputColorSpace;
  Object.assign(renderer.shadowMap, { enabled: true, type: THREE.PCFSoftShadowMap, autoUpdate: false, needsUpdate: true });

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#b9d4ea');
  scene.fog = new THREE.FogExp2('#c4d8e6', 0.0022);

  const initialBm = BOOKMARKS[DEFAULT_BOOKMARK] || BOOKMARKS.aerial;
  const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 1200);
  camera.position.set(...initialBm.pos);

  const post = createPostProcessingPipeline({
    renderer,
    scene,
    camera,
    width: window.innerWidth,
    height: window.innerHeight,
  });
  const { composer, bloomPass } = post;

  const orbit = new OrbitControls(camera, renderer.domElement);
  Object.assign(orbit, {
    enableDamping: true, dampingFactor: 0.07, enablePan: true, screenSpacePanning: true,
    panSpeed: 1.15, zoomToCursor: true, maxPolarAngle: Math.PI * 0.62,
    minDistance: 0.6, maxDistance: 260.0, autoRotate: false, autoRotateSpeed: 0.85,
  });
  orbit.target.set(...initialBm.target);
  orbit.update();

  function setOrbitTool(tool) {
    const isPan = tool === 'pan';
    orbit.mouseButtons.LEFT = isPan ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
    orbit.mouseButtons.RIGHT = isPan ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN;
    orbit.touches.ONE = isPan ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
  }

  const pointerLock = new PointerLockControls(camera, renderer.domElement);
  // Replace Three.js's unconditional console.error on pointerlockerror with silent callback degradation
  let pointerLockRejectCb = null;
  if (pointerLock._onPointerlockError) {
    document.removeEventListener('pointerlockerror', pointerLock._onPointerlockError);
  }
  const handlePointerLockError = () => {
    const cb = pointerLockRejectCb;
    pointerLockRejectCb = null;
    cb?.();
  };
  document.addEventListener('pointerlockerror', handlePointerLockError);
  const lookEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  const alignForward = new THREE.Vector3();
  let cameraAnim = null;

  const toVec3 = (v) => (Array.isArray(v) ? new THREE.Vector3(...v) : new THREE.Vector3().copy(v));

  function animateCameraTo(pos, target, { duration = 0.9, instant = false } = {}) {
    const endPos = toVec3(pos), endTarget = toVec3(target);
    if (instant) {
      camera.position.copy(endPos);
      orbit.target.copy(endTarget);
      orbit.update();
      cameraAnim = null;
      return;
    }
    cameraAnim = { startPos: camera.position.clone(), endPos, startTarget: orbit.target.clone(), endTarget, progress: 0, duration };
  }

  function clampCameraGround(minY = 0.45) {
    if (camera.position.y >= minY) return false;
    camera.position.y = minY;
    return true;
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

  function applyLookDelta(dx, dy, sensitivity = 0.0028) {
    lookEuler.setFromQuaternion(camera.quaternion);
    lookEuler.y -= dx * sensitivity;
    lookEuler.x = Math.max(-Math.PI * 0.45, Math.min(Math.PI * 0.45, lookEuler.x - dy * sensitivity));
    camera.quaternion.setFromEuler(lookEuler);
  }

  function requestPointerLock(onRejected) {
    if (typeof renderer.domElement.requestPointerLock !== 'function') {
      onRejected?.();
      return;
    }
    pointerLockRejectCb = onRejected || null;
    try {
      const maybePromise = renderer.domElement.requestPointerLock();
      if (maybePromise?.then) {
        maybePromise.then(
          () => { pointerLockRejectCb = null; },
          () => { handlePointerLockError(); }
        );
      }
    } catch {
      handlePointerLockError();
    }
  }

  function alignOrbitToCamera(distance = 6.0) {
    camera.getWorldDirection(alignForward);
    orbit.target.copy(camera.position).addScaledVector(alignForward, distance);
    orbit.update();
  }

  function handleResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    post.setSize(window.innerWidth, window.innerHeight);
  }
  window.addEventListener('resize', handleResize);

  return {
    renderer, scene, camera, composer, bloomPass, post, orbit, pointerLock,
    setOrbitTool, animateCameraTo, updateCameraAnimation, clampCameraGround, applyLookDelta,
    requestPointerLock, alignOrbitToCamera,
    hasCameraAnimation: () => cameraAnim !== null,
    setAutoRotate: (enabled) => { orbit.autoRotate = Boolean(enabled); },
    unlockPointer: () => { if (pointerLock.isLocked) pointerLock.unlock(); },
    isPointerLocked: () => pointerLock.isLocked,
    refreshShadows: () => { renderer.shadowMap.needsUpdate = true; },
    render: () => composer.render(),
    dispose() {
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('pointerlockerror', handlePointerLockError);
      orbit.dispose();
      pointerLock.dispose();
      post.dispose();
      renderer.dispose();
    },
  };
}
