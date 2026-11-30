import * as THREE from 'three';
import { LANDMARKS } from '../config/sceneContract.js';
import { BOAT_CRUISE_CONFIG, KOI_SPECS, WATERFOWL_SPECS } from '../config/presets.js';

/**
 * Manage dynamic world entities: moored wooden boat & scenic lake cruise,
 * flickering 3D fireplace/firepit flames, swimming koi schools, and lake waterfowl.
 */
export function createLivingWorld({ scene, camera, orbit }) {
  let boatRoot = null;
  let boatCruiseActive = false;
  let boatCruiseAngle = 0;
  let animatedFlameMeshes = [];
  const animatedWaterfowl = [];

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

  const wakeGeo = new THREE.RingGeometry(0.75, 1.0, 20);
  wakeGeo.rotateX(-Math.PI / 2);

  function setEntities({ boatRoot: br = null, flameMeshes = [], waterfowlNodes = null }) {
    boatRoot = br;
    animatedFlameMeshes = flameMeshes;

    // Clear previous wake rings if re-initialized
    while (animatedWaterfowl.length > 0) {
      const prev = animatedWaterfowl.pop();
      if (prev.wakeRing?.parent) prev.wakeRing.parent.remove(prev.wakeRing);
    }

    if (!waterfowlNodes) return;
    WATERFOWL_SPECS.forEach((spec, idx) => {
      const node = waterfowlNodes instanceof Map ? waterfowlNodes.get(spec.name) : waterfowlNodes[spec.name];
      if (!node) return;
      const wakeMat = new THREE.MeshBasicMaterial({
        color: 0xe8f6fa,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      });
      const wakeRing = new THREE.Mesh(wakeGeo, wakeMat);
      wakeRing.position.set(node.position.x, spec.waterY + 0.015, node.position.z);
      scene.add(wakeRing);
      animatedWaterfowl.push({ spec, node, wakeRing, seed: idx * 1.15 });
    });
  }

  function setBoatCruiseActive(active) {
    const next = Boolean(active);
    if (next && !boatCruiseActive) {
      boatCruiseAngle = 0;
    }
    boatCruiseActive = next;
  }

  function isBoatCruiseActive() {
    return boatCruiseActive;
  }

  function update(dt, elapsed, { navMode, hasCameraAnim, prefersReducedMotion }) {
    if (prefersReducedMotion) return;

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

    for (let i = 0; i < animatedWaterfowl.length; i++) {
      const { spec, node, wakeRing, seed } = animatedWaterfowl[i];
      const ang = elapsed * spec.speed + spec.phase;
      const wobble = 1.0 + 0.14 * Math.sin(ang * 2.0 + seed);
      const nx = spec.cx + spec.offsetX + spec.rx * wobble * Math.cos(ang);
      const nz = spec.cz + spec.offsetZ + spec.rz * wobble * Math.sin(ang);
      const vx = -spec.rx * wobble * spec.speed * Math.sin(ang);
      const vz = spec.rz * wobble * spec.speed * Math.cos(ang);

      const bobFreq = spec.kind === 'goose' ? 2.1 : 3.2;
      const ny = spec.waterY + Math.sin(elapsed * bobFreq + seed) * 0.012;
      node.position.set(nx, ny, nz);
      node.rotation.y = Math.atan2(vx, vz);
      node.rotation.z = Math.sin(elapsed * (bobFreq * 1.25) + seed) * 0.04;
      node.rotation.x = Math.cos(elapsed * bobFreq + seed) * 0.025;

      const ringPhase = (elapsed * 0.65 + seed) % 1.0;
      const ringScale = spec.wakeRadius * (0.7 + ringPhase * 1.6);
      wakeRing.position.set(nx, spec.waterY + 0.015, nz);
      wakeRing.scale.set(ringScale, ringScale, 1);
      wakeRing.material.opacity = (1.0 - ringPhase) * 0.36;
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
    update,
  };
}
