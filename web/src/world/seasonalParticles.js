import * as THREE from 'three';
import { LANDMARKS } from '../config/sceneContract.js';
import { createSoftGlowSpriteTexture } from '../scene/proceduralTextures.js';

/**
 * Seasonal drifting particles: spring cherry blossom petals & autumn golden-crimson leaves.
 */
export function createSeasonalParticles({ scene }) {
  const [chX, , chZ] = LANDMARKS.courtyardCherry;

  // Spring Cherry Petals drifting gracefully from courtyard cherry canopy
  const petalCount = 150;
  const petalPos = new Float32Array(petalCount * 3);
  const petalMeta = [];
  for (let i = 0; i < petalCount; i++) {
    const r = Math.random() * 6.5;
    const a = Math.random() * Math.PI * 2;
    petalPos[i * 3] = chX + Math.cos(a) * r;
    petalPos[i * 3 + 1] = 0.2 + Math.random() * 9.0;
    petalPos[i * 3 + 2] = chZ + Math.sin(a) * r;
    petalMeta.push({ vy: 0.55 + Math.random() * 0.55, sway: 0.6 + Math.random() * 0.9, phase: Math.random() * Math.PI * 2 });
  }
  const petalGeo = new THREE.BufferGeometry();
  petalGeo.setAttribute('position', new THREE.BufferAttribute(petalPos, 3));
  const petalPoints = new THREE.Points(
    petalGeo,
    new THREE.PointsMaterial({
      size: 0.19,
      map: createSoftGlowSpriteTexture('rgba(255, 198, 222, 0.96)', 'rgba(255, 180, 210, 0.0)'),
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    })
  );
  petalPoints.visible = true;
  scene.add(petalPoints);

  // Autumn Falling Leaves (crimson, amber, gold)
  const leafCount = 160;
  const leafPos = new Float32Array(leafCount * 3);
  const leafCol = new Float32Array(leafCount * 3);
  const leafMeta = [];
  const leafColors = [
    new THREE.Color('#e84a28'),
    new THREE.Color('#ef9632'),
    new THREE.Color('#f0c844'),
  ];
  for (let i = 0; i < leafCount; i++) {
    leafPos[i * 3] = (Math.random() - 0.5) * 54;
    leafPos[i * 3 + 1] = 0.2 + Math.random() * 14.0;
    leafPos[i * 3 + 2] = (Math.random() - 0.5) * 54;
    const c = leafColors[i % leafColors.length];
    leafCol[i * 3] = c.r;
    leafCol[i * 3 + 1] = c.g;
    leafCol[i * 3 + 2] = c.b;
    leafMeta.push({ vy: 0.75 + Math.random() * 0.65, sway: 0.75 + Math.random() * 0.85, phase: Math.random() * Math.PI * 2 });
  }
  const leafGeo = new THREE.BufferGeometry();
  leafGeo.setAttribute('position', new THREE.BufferAttribute(leafPos, 3));
  leafGeo.setAttribute('color', new THREE.BufferAttribute(leafCol, 3));
  const leafPoints = new THREE.Points(
    leafGeo,
    new THREE.PointsMaterial({
      size: 0.24,
      vertexColors: true,
      map: createSoftGlowSpriteTexture('rgba(255, 255, 255, 0.96)', 'rgba(255, 255, 255, 0.0)'),
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    })
  );
  leafPoints.visible = false;
  scene.add(leafPoints);

  function setAtmosphere(atmoCfg) {
    petalPoints.visible = Boolean(atmoCfg?.petalsVisible);
    leafPoints.visible = Boolean(atmoCfg?.autumnLeavesVisible);
  }

  function update(dt, elapsed) {
    if (petalPoints.visible) {
      const attr = petalPoints.geometry.attributes.position;
      for (let i = 0; i < petalMeta.length; i++) {
        const m = petalMeta[i];
        let x = attr.getX(i) + Math.sin(elapsed * 1.1 + m.phase) * m.sway * dt;
        let y = attr.getY(i) - m.vy * dt;
        let z = attr.getZ(i) + Math.cos(elapsed * 0.9 + m.phase) * m.sway * dt;
        if (y < 0.05) {
          const r = Math.random() * 5.2;
          const a = Math.random() * Math.PI * 2;
          x = chX + Math.cos(a) * r;
          z = chZ + Math.sin(a) * r;
          y = 8.0 + Math.random() * 2.2;
        }
        attr.setXYZ(i, x, y, z);
      }
      attr.needsUpdate = true;
    }

    if (leafPoints.visible) {
      const attr = leafPoints.geometry.attributes.position;
      for (let i = 0; i < leafMeta.length; i++) {
        const m = leafMeta[i];
        let x = attr.getX(i) + Math.sin(elapsed * 0.85 + m.phase) * m.sway * dt;
        let y = attr.getY(i) - m.vy * dt;
        let z = attr.getZ(i) + Math.cos(elapsed * 0.75 + m.phase) * m.sway * dt;
        if (y < 0.05) {
          x = (Math.random() - 0.5) * 54;
          z = (Math.random() - 0.5) * 54;
          y = 12.5 + Math.random() * 2.5;
        }
        attr.setXYZ(i, x, y, z);
      }
      attr.needsUpdate = true;
    }
  }

  return {
    setAtmosphere,
    update,
  };
}
