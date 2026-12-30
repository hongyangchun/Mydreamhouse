import * as THREE from 'three';
import { PLAYER_CONFIG } from '../config/presets.js';

export const WALK_PICK_CONFIG = Object.freeze({
  minDistance: 0.65,
  maxDistance: 26.0,
  minUpNormalY: 0.72,
  maxFloorDeltaY: 2.2,
  waterClearanceY: 0.25,
  ringLiftY: 0.025,
});

/**
 * Raycast a pointer click onto walkable ground meshes and render a subtle pulsing target beacon.
 * Purely additive helper for walkController's click-to-walk navigation.
 */
export function createClickToWalkPicker({ scene, camera }) {
  const raycaster = new THREE.Raycaster();
  raycaster.far = WALK_PICK_CONFIG.maxDistance;
  const ndc = new THREE.Vector2();
  const worldNormal = new THREE.Vector3();

  const outerGeo = new THREE.RingGeometry(0.18, 0.24, 32).rotateX(-Math.PI / 2);
  const innerGeo = new THREE.CircleGeometry(0.06, 20).rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    color: '#ffb454',
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const outerRing = new THREE.Mesh(outerGeo, mat);
  const innerDot = new THREE.Mesh(innerGeo, mat);
  const marker = new THREE.Group();
  marker.name = 'WalkTargetBeacon';
  marker.visible = false;
  marker.add(outerRing, innerDot);
  scene?.add(marker);

  function pickGround(clientX, clientY, canvas, targetRoot, feetY) {
    if (!canvas || !targetRoot) return null;
    const rect = canvas.getBoundingClientRect();
    if (!(rect.width > 0 && rect.height > 0)) return null;
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObject(targetRoot, true);
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i];
      const obj = h.object;
      if (
        !h.face || !obj.visible || obj.userData?.contactShadow || obj.userData?.hearthFlame ||
        obj.material?.transparent || obj === outerRing || obj === innerDot
      ) continue;
      if (h.distance < WALK_PICK_CONFIG.minDistance) continue;
      worldNormal.copy(h.face.normal).transformDirection(h.object.matrixWorld);
      if (worldNormal.y < WALK_PICK_CONFIG.minUpNormalY) return { rejected: 'not-ground' };
      if (h.point.y < PLAYER_CONFIG.deepWaterThresholdY + WALK_PICK_CONFIG.waterClearanceY) return { rejected: 'water' };
      if (Number.isFinite(feetY) && Math.abs(h.point.y - feetY) > WALK_PICK_CONFIG.maxFloorDeltaY) return { rejected: 'elevation' };
      return { point: [h.point.x, h.point.y, h.point.z], distance: h.distance };
    }
    return null;
  }

  function showMarker(point) {
    if (!point) return;
    marker.position.set(point[0], point[1] + WALK_PICK_CONFIG.ringLiftY, point[2]);
    marker.visible = true;
  }

  function hideMarker() {
    marker.visible = false;
  }

  function updateMarker(elapsed, prefersReducedMotion) {
    if (!marker.visible) return;
    const pulse = prefersReducedMotion ? 1.0 : 0.92 + 0.14 * Math.sin(elapsed * 5.2);
    outerRing.scale.set(pulse, 1, pulse);
    mat.opacity = prefersReducedMotion ? 0.78 : 0.62 + 0.24 * (0.5 + 0.5 * Math.sin(elapsed * 5.2));
  }

  function dispose() {
    scene?.remove(marker);
    outerGeo.dispose();
    innerGeo.dispose();
    mat.dispose();
  }

  return { pickGround, showMarker, hideMarker, updateMarker, marker, dispose };
}
