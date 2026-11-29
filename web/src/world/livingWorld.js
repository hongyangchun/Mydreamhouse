import * as THREE from 'three';
import { LANDMARKS } from '../config/sceneContract.js';
import { BOAT_CRUISE_CONFIG, KOI_SPECS } from '../config/presets.js';

/**
 * Manage dynamic world entities: courtyard swing, moored wooden boat & scenic lake cruise,
 * flickering 3D fireplace/firepit flames, and swimming koi schools.
 */
export function createLivingWorld({ scene, camera, orbit }) {
  let swingPivot = null;
  let boatRoot = null;
  let boatCruiseActive = false;
  let boatCruiseAngle = 0;
  let animatedFlameMeshes = [];

  // Spawn koi schools sharing materials by color to minimize draw-call/shader overhead
  const koiSwimmers = [];
  const bodyGeo = new THREE.ConeGeometry(0.055, 0.32, 7);
  bodyGeo.rotateX(Math.PI / 2);
  const tailGeo = new THREE.ConeGeometry(0.045, 0.14, 4);
  tailGeo.rotateX(-Math.PI / 2);
  tailGeo.translate(0, 0, -0.20);
  const koiMatByColor = new Map();

  KOI_SPECS.forEach((s) => {
    if (!koiMatByColor.has(s.col)) {
      koiMatByColor.set(s.col, new THREE.MeshStandardMaterial({ color: s.col, roughness: 0.25, metalness: 0.05 }));
    }
    const mat = koiMatByColor.get(s.col);
    const group = new THREE.Group();
    const body = new THREE.Mesh(bodyGeo, mat);
    const tail = new THREE.Mesh(tailGeo, mat);
    group.add(body, tail);
    scene.add(group);
    koiSwimmers.push({ ...s, group, tail });
  });

  function setEntities({ swingPivot: sp = null, boatRoot: br = null, flameMeshes = [] }) {
    swingPivot = sp;
    boatRoot = br;
    animatedFlameMeshes = flameMeshes;
  }

  function setBoatCruiseActive(active) {
    boatCruiseActive = Boolean(active);
  }

  function isBoatCruiseActive() {
    return boatCruiseActive;
  }

  function getSwingPivot() {
    return swingPivot;
  }

  function update(dt, elapsed, { navMode, isSwinging, hasCameraAnim, prefersReducedMotion }) {
    if (prefersReducedMotion) return;

    if (swingPivot) {
      const amp = isSwinging ? 0.34 : 0.065;
      const freq = isSwinging ? 1.85 : 1.35;
      swingPivot.rotation.x = Math.sin(elapsed * freq) * amp;
      swingPivot.updateMatrixWorld(true);
    }

    if (boatRoot) {
      boatRoot.position.y = LANDMARKS.lakeBoat[1] + Math.sin(elapsed * 1.4) * 0.025;
      boatRoot.rotation.z = Math.sin(elapsed * 1.1) * 0.025;
      boatRoot.rotation.x = Math.cos(elapsed * 0.9) * 0.018;
    }

    if (boatCruiseActive && navMode === 'orbit' && !hasCameraAnim) {
      boatCruiseAngle += dt * BOAT_CRUISE_CONFIG.angularSpeed;
      const bx = BOAT_CRUISE_CONFIG.radiusX * Math.sin(boatCruiseAngle);
      const bz = BOAT_CRUISE_CONFIG.centerZ + BOAT_CRUISE_CONFIG.radiusZ * Math.cos(boatCruiseAngle);
      const by = BOAT_CRUISE_CONFIG.baseY + Math.sin(elapsed * BOAT_CRUISE_CONFIG.bobFreq) * BOAT_CRUISE_CONFIG.bobAmp;
      camera.position.set(bx, by, bz);
      orbit.target.set(...BOAT_CRUISE_CONFIG.target);
      orbit.update();
    }

    for (let i = 0; i < animatedFlameMeshes.length; i++) {
      const f = animatedFlameMeshes[i];
      const pulse = 1.0 + 0.14 * Math.sin(elapsed * 9.5 + f.seed) + 0.08 * Math.cos(elapsed * 15.0 + f.seed * 2);
      f.mesh.scale.y = f.baseScaleY * pulse;
      f.mesh.scale.x = 1.0 + (1.0 - pulse) * 0.35;
    }

    for (let i = 0; i < koiSwimmers.length; i++) {
      const k = koiSwimmers[i];
      const ang = elapsed * k.speed + k.phase;
      const nx = k.cx + k.rx * Math.cos(ang);
      const nz = k.cz + k.rz * Math.sin(ang);
      const vx = -k.rx * k.speed * Math.sin(ang);
      const vz = k.rz * k.speed * Math.cos(ang);
      k.group.position.set(nx, k.cy + Math.sin(elapsed * 2.0 + k.phase) * 0.01, nz);
      k.group.rotation.y = Math.atan2(vx, vz);
      k.tail.rotation.y = Math.sin(elapsed * 9.0 + k.phase) * 0.35;
    }
  }

  return {
    setEntities,
    setBoatCruiseActive,
    isBoatCruiseActive,
    getSwingPivot,
    update,
  };
}
