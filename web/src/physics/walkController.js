import * as THREE from 'three';
import { Octree } from 'three/examples/jsm/math/Octree.js';
import { Capsule } from 'three/examples/jsm/math/Capsule.js';
import { PLAYER_CONFIG } from '../config/presets.js';

const AUTO_WALK_ARRIVE_RADIUS = 0.35;
const AUTO_WALK_STUCK_SECONDS = 0.85;
const AUTO_WALK_MIN_PROGRESS = 0.12;
const AUTO_WALK_SPEED_SCALE = 0.78;

/**
 * First-person walk physics controller backed by Three.js Octree + Capsule collider,
 * click-to-walk auto-steering with collision sliding & stuck detection, and door prompts.
 */
export function createWalkController({ camera, doorSystem, onStatus, onWalkTargetChange }) {
  const { radius, height, gravity, stepsPerFrame } = PLAYER_CONFIG;
  const worldOctree = new Octree();
  let octreeReady = false;

  const playerCollider = new Capsule(
    new THREE.Vector3(0, radius + 0.05, 4.0),
    new THREE.Vector3(0, height - radius + 0.05, 4.0),
    radius
  );
  const playerVelocity = new THREE.Vector3();
  let playerOnFloor = false;
  let walkBobTime = 0;

  // Click-to-walk state (no per-frame allocations)
  const autoTarget = new THREE.Vector3();
  let hasAutoTarget = false;
  let bestTargetDist = Infinity;
  let stuckTimer = 0;
  let lastBlockedDoor = null;

  // Pre-allocated scratch vectors/boxes to avoid GC churn inside sub-stepped physics loop
  const forward = new THREE.Vector3();
  const side = new THREE.Vector3();
  const inputDir = new THREE.Vector3();
  const deltaPos = new THREE.Vector3();
  const pBoxMin = new THREE.Vector3();
  const pBoxMax = new THREE.Vector3();
  const pBox = new THREE.Box3();
  const tmpLook = new THREE.Vector3();
  const nodeSize = new THREE.Vector3();

  /**
   * Bounded Octree.split() prevents exponential blow-up on beveled-box corner fans.
   */
  const MIN_OCTREE_NODE_SIZE = 0.2;

  function buildOctree(colliderGroup) {
    if (octreeReady || !colliderGroup) return octreeReady;
    const baseSplit = Octree.prototype.split;
    Octree.prototype.split = function (level) {
      this.box.getSize(nodeSize);
      if (Math.min(nodeSize.x, nodeSize.y, nodeSize.z) < MIN_OCTREE_NODE_SIZE) return;
      return baseSplit.call(this, level);
    };
    try {
      worldOctree.fromGraphNode(colliderGroup);
    } finally {
      Octree.prototype.split = baseSplit;
    }
    octreeReady = true;
    return octreeReady;
  }

  function ensureOctree(colliderGroup) {
    return octreeReady || buildOctree(colliderGroup);
  }

  function clearAutoTarget(reason = null, message = null) {
    if (!hasAutoTarget) return false;
    hasAutoTarget = false;
    bestTargetDist = Infinity;
    stuckTimer = 0;
    lastBlockedDoor = null;
    onWalkTargetChange?.(null, reason);
    if (message && onStatus) onStatus(message);
    return true;
  }

  function setWalkTarget(point) {
    if (!Array.isArray(point) || point.length < 3) return false;
    autoTarget.set(point[0], point[1], point[2]);
    const dist = Math.hypot(autoTarget.x - playerCollider.start.x, autoTarget.z - playerCollider.start.z);
    if (dist <= AUTO_WALK_ARRIVE_RADIUS) {
      clearAutoTarget('arrived');
      return false;
    }
    hasAutoTarget = true;
    bestTargetDist = dist;
    stuckTimer = 0;
    lastBlockedDoor = null;
    onWalkTargetChange?.([autoTarget.x, autoTarget.y, autoTarget.z], 'active');
    return true;
  }

  function placePlayerAt(pos, lookTarget) {
    clearAutoTarget('teleport');
    const [x, feetY, z] = pos;
    playerCollider.start.set(x, feetY + radius, z);
    playerCollider.end.set(x, feetY + height - radius, z);
    playerVelocity.set(0, 0, 0);
    camera.position.copy(playerCollider.end);
    if (lookTarget) {
      tmpLook.set(...lookTarget);
      camera.lookAt(tmpLook);
    }
  }

  function resetToSpawn() {
    placePlayerAt(PLAYER_CONFIG.spawnPos, PLAYER_CONFIG.spawnLookTarget);
  }

  function resolveCollisions() {
    if (!octreeReady) return;
    playerOnFloor = false;
    for (let iter = 0; iter < 3; iter++) {
      const result = worldOctree.capsuleIntersect(playerCollider);
      if (!result) break;
      if (result.normal.y > 0.35) {
        playerOnFloor = true;
      } else {
        playerVelocity.addScaledVector(result.normal, -result.normal.dot(playerVelocity));
      }
      if (result.depth >= 1e-6) {
        playerCollider.translate(result.normal.multiplyScalar(result.depth));
      }
    }

    pBoxMin.set(playerCollider.start.x - radius, playerCollider.start.y - radius, playerCollider.start.z - radius);
    pBoxMax.set(playerCollider.end.x + radius, playerCollider.end.y + radius, playerCollider.end.z + radius);
    pBox.set(pBoxMin, pBoxMax);
    const doorHit = doorSystem.resolvePlayerBoxCollisions(pBox, playerCollider);
    if (doorHit) lastBlockedDoor = doorHit;

    if (playerCollider.start.y < PLAYER_CONFIG.deepWaterThresholdY) {
      placePlayerAt(PLAYER_CONFIG.respawnPos, PLAYER_CONFIG.respawnLookTarget);
      if (onStatus) onStatus('已触及深水区，自动返回亲水木桥岸边');
    }
  }

  function update(dt, moveKeys, { prefersReducedMotion }) {
    const stepDt = dt / stepsPerFrame;
    camera.getWorldDirection(forward);
    forward.y = 0;
    if (forward.lengthSq() > 1e-6) forward.normalize();
    side.crossVectors(forward, camera.up).normalize();

    const hasManualInput = Boolean(
      moveKeys.w || moveKeys.s || moveKeys.a || moveKeys.d || moveKeys.space ||
      (moveKeys.analog && (Math.abs(moveKeys.analog.x) > 0 || Math.abs(moveKeys.analog.y) > 0))
    );
    if (hasManualInput && hasAutoTarget) {
      clearAutoTarget('manual');
    }

    inputDir.set(0, 0, 0);
    let inputMag = 0;
    let speedScale = 1.0;

    if (hasManualInput) {
      if (moveKeys.w) inputDir.add(forward);
      if (moveKeys.s) inputDir.sub(forward);
      if (moveKeys.d) inputDir.add(side);
      if (moveKeys.a) inputDir.sub(side);
      if (moveKeys.analog) {
        inputDir.addScaledVector(forward, moveKeys.analog.y);
        inputDir.addScaledVector(side, moveKeys.analog.x);
      }
      inputMag = Math.min(1, inputDir.length());
      if (inputDir.lengthSq() > 0) inputDir.normalize();
    } else if (hasAutoTarget) {
      const dx = autoTarget.x - playerCollider.start.x;
      const dz = autoTarget.z - playerCollider.start.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= AUTO_WALK_ARRIVE_RADIUS) {
        clearAutoTarget('arrived', '已到达目标位置');
      } else {
        inputDir.set(dx / dist, 0, dz / dist);
        inputMag = Math.min(1, dist / 0.85);
        speedScale = AUTO_WALK_SPEED_SCALE;
      }
    }

    const moveSpeed = (moveKeys.shift ? 26.0 : 15.5) * speedScale * (playerOnFloor ? 1.0 : 0.38);
    lastBlockedDoor = null;

    for (let s = 0; s < stepsPerFrame; s++) {
      playerVelocity.addScaledVector(inputDir, moveSpeed * inputMag * stepDt);

      if (playerOnFloor && moveKeys.space) {
        playerVelocity.y = 7.4;
        playerOnFloor = false;
      }

      const damping = Math.exp(-6.5 * stepDt) - 1;
      if (!playerOnFloor) {
        playerVelocity.y -= gravity * stepDt;
        playerVelocity.x += playerVelocity.x * damping * 0.15;
        playerVelocity.z += playerVelocity.z * damping * 0.15;
      } else if (inputDir.lengthSq() === 0 && !moveKeys.space) {
        playerVelocity.multiplyScalar(Math.exp(-18.0 * stepDt));
        if (playerVelocity.lengthSq() < 0.01) playerVelocity.set(0, 0, 0);
      } else {
        playerVelocity.y -= gravity * 0.25 * stepDt;
        playerVelocity.addScaledVector(playerVelocity, damping);
      }

      deltaPos.copy(playerVelocity).multiplyScalar(stepDt);
      playerCollider.translate(deltaPos);
      resolveCollisions();
    }

    if (hasAutoTarget) {
      const postDist = Math.hypot(autoTarget.x - playerCollider.start.x, autoTarget.z - playerCollider.start.z);
      if (postDist <= AUTO_WALK_ARRIVE_RADIUS) {
        clearAutoTarget('arrived', '已到达目标位置');
      } else if (postDist < bestTargetDist - AUTO_WALK_MIN_PROGRESS) {
        bestTargetDist = postDist;
        stuckTimer = 0;
      } else {
        stuckTimer += dt;
        if (stuckTimer >= AUTO_WALK_STUCK_SECONDS) {
          const msg = lastBlockedDoor
            ? `前方「${lastBlockedDoor.label || '门'}」未打开，已停止自动行走（按 E 或点击开门）`
            : '前方被障碍物或墙角阻挡，已停止自动行走';
          clearAutoTarget(lastBlockedDoor ? 'blocked-door' : 'blocked', msg);
        }
      }
    }

    const horizSpeed = Math.hypot(playerVelocity.x, playerVelocity.z);
    let bobOffset = 0;
    if (playerOnFloor && horizSpeed > 0.6 && !prefersReducedMotion) {
      walkBobTime += dt * (moveKeys.shift ? 13.0 : 9.0);
      bobOffset = Math.sin(walkBobTime) * 0.032;
    }
    camera.position.set(playerCollider.end.x, playerCollider.end.y + bobOffset, playerCollider.end.z);
  }

  function evaluatePrompt() {
    const hoveredDoor = doorSystem.raycastHover(camera);
    if (hoveredDoor) {
      const dName = hoveredDoor.label || '门';
      return {
        hoveredDoor,
        promptText: `按 E 或点击 ${hoveredDoor.isOpen ? '关闭' : '打开'} ${dName}`,
      };
    }
    return { hoveredDoor: null, promptText: null };
  }

  return {
    buildOctree,
    ensureOctree,
    isOctreeReady: () => octreeReady,
    getFeetY: () => playerCollider.start.y - radius,
    setWalkTarget,
    cancelWalkTarget: (reason = 'cancelled') => clearAutoTarget(reason),
    getWalkTarget: () => (hasAutoTarget ? [autoTarget.x, autoTarget.y, autoTarget.z] : null),
    placePlayerAt,
    resetToSpawn,
    update,
    evaluatePrompt,
  };
}
