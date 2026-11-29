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
  orbit.maxPolarAngle = Math.PI * 0.495;
  orbit.minDistance = 1.8;
  orbit.maxDistance = 260.0;
  orbit.target.set(0, 2.4, -4.5);

  const pointerLock = new PointerLockControls(camera, renderer.domElement);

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
    refreshShadows,
    render: () => composer.render(),
    dispose,
  };
}
