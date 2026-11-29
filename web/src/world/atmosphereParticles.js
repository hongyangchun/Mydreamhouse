import * as THREE from 'three';
import { LANDMARKS } from '../config/sceneContract.js';
import { MOOD_PRESETS } from '../config/presets.js';
import { createSoftGlowSpriteTexture } from '../scene/proceduralTextures.js';

/**
 * Manage atmospheric particle effects: starry night sky dome, forest fireflies,
 * winter snowfall, chimney smoke puffs, and 2F outdoor onsen steam.
 */
export function createAtmosphereParticles({ scene }) {
  // Procedural Starfield Dome
  const starCount = 1800;
  const starPos = new Float32Array(starCount * 3);
  const starCol = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(Math.random() * 0.92 + 0.08);
    const r = 360 + Math.random() * 60;
    starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = r * Math.cos(phi);
    starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    const warm = Math.random();
    starCol[i * 3] = warm > 0.7 ? 1.0 : 0.82;
    starCol[i * 3 + 1] = warm > 0.7 ? 0.92 : 0.90;
    starCol[i * 3 + 2] = warm > 0.7 ? 0.78 : 1.0;
  }
  const starGeom = new THREE.BufferGeometry();
  starGeom.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starGeom.setAttribute('color', new THREE.BufferAttribute(starCol, 3));
  const starfieldPoints = new THREE.Points(
    starGeom,
    new THREE.PointsMaterial({
      size: 1.85,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      fog: false,
      depthWrite: false,
    })
  );
  starfieldPoints.visible = false;
  scene.add(starfieldPoints);

  // Night Fireflies
  const ffCount = 90;
  const ffPos = new Float32Array(ffCount * 3);
  const fireflyBasePos = [];
  for (let i = 0; i < ffCount; i++) {
    const inTree = i < 24;
    const bx = inTree ? 8 + Math.random() * 8 : 14.5 + Math.random() * 12;
    const by = inTree ? 1.5 + Math.random() * 5.0 : 0.4 + Math.random() * 3.0;
    const bz = inTree ? -(16 + Math.random() * 9) : -(-12 + Math.random() * 28);
    ffPos[i * 3] = bx;
    ffPos[i * 3 + 1] = by;
    ffPos[i * 3 + 2] = bz;
    fireflyBasePos.push({ bx, by, bz, phase: Math.random() * Math.PI * 2, speed: 0.8 + Math.random() * 1.1 });
  }
  const ffGeom = new THREE.BufferGeometry();
  ffGeom.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
  const fireflyPoints = new THREE.Points(
    ffGeom,
    new THREE.PointsMaterial({
      size: 0.34,
      map: createSoftGlowSpriteTexture('rgba(255, 224, 96, 1.0)', 'rgba(255, 190, 40, 0.0)'),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      opacity: 0.95,
    })
  );
  fireflyPoints.visible = false;
  scene.add(fireflyPoints);

  // Winter Snowfall
  const snowCount = 1200;
  const snPos = new Float32Array(snowCount * 3);
  const snowVelocities = [];
  for (let i = 0; i < snowCount; i++) {
    snPos[i * 3] = (Math.random() - 0.5) * 76;
    snPos[i * 3 + 1] = Math.random() * 26;
    snPos[i * 3 + 2] = (Math.random() - 0.5) * 76 - 2;
    snowVelocities.push({
      vy: 1.4 + Math.random() * 1.5,
      driftX: (Math.random() - 0.5) * 0.65,
      phase: Math.random() * Math.PI * 2,
    });
  }
  const snGeom = new THREE.BufferGeometry();
  snGeom.setAttribute('position', new THREE.BufferAttribute(snPos, 3));
  const snowPoints = new THREE.Points(
    snGeom,
    new THREE.PointsMaterial({
      size: 0.26,
      map: createSoftGlowSpriteTexture('rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.0)'),
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    })
  );
  snowPoints.visible = false;
  scene.add(snowPoints);

  // Chimney Smoke & Onsen Steam
  const smokeSprites = [];
  const smokeTex = createSoftGlowSpriteTexture('rgba(242, 246, 250, 0.52)', 'rgba(242, 246, 250, 0.0)');
  for (let i = 0; i < 24; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, opacity: 0.0, depthWrite: false }));
    scene.add(sp);
    smokeSprites.push({ sp, t: i / 24, drift: (Math.random() - 0.5) * 0.45 });
  }
  const steamSprites = [];
  const steamTex = createSoftGlowSpriteTexture('rgba(255, 255, 255, 0.42)', 'rgba(255, 255, 255, 0.0)');
  for (let i = 0; i < 14; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: steamTex, transparent: true, opacity: 0.0, depthWrite: false }));
    scene.add(sp);
    steamSprites.push({ sp, t: i / 14, ox: (Math.random() - 0.5) * 1.6, oz: (Math.random() - 0.5) * 1.4 });
  }

  let activeMood = 'afternoon';
  const [chimneyX, chimneyY, chimneyZ] = LANDMARKS.chimneyFlue;
  const [onsenX, onsenY, onsenZ] = LANDMARKS.onsen2F;

  function setMood(moodKey) {
    activeMood = moodKey;
    starfieldPoints.visible = moodKey === 'night';
    fireflyPoints.visible = moodKey === 'night';
    snowPoints.visible = moodKey === 'snow';
  }

  function update(dt, elapsed, prefersReducedMotion) {
    if (prefersReducedMotion) return;
    const cfg = MOOD_PRESETS[activeMood] || MOOD_PRESETS.afternoon;

    const smokeVis = cfg.smokeVisibility;
    for (let i = 0; i < smokeSprites.length; i++) {
      const item = smokeSprites[i];
      item.t = (item.t + dt * 0.16) % 1.0;
      const p = item.t;
      item.sp.position.set(
        chimneyX + p * 1.45 + Math.sin(p * 5 + i) * 0.18 + item.drift * p,
        chimneyY + p * 5.2,
        chimneyZ - p * 1.15
      );
      const sc = 0.32 + p * 1.85;
      item.sp.scale.set(sc, sc, 1);
      item.sp.material.opacity = Math.sin(p * Math.PI) * smokeVis;
    }

    const steamVis = cfg.steamVisibility;
    for (let i = 0; i < steamSprites.length; i++) {
      const item = steamSprites[i];
      item.t = (item.t + dt * 0.24) % 1.0;
      const p = item.t;
      item.sp.position.set(
        onsenX + item.ox + Math.sin(elapsed + i) * 0.14,
        onsenY + p * 1.55,
        onsenZ + item.oz + Math.cos(elapsed * 0.8 + i) * 0.12
      );
      const sc = 0.45 + p * 1.15;
      item.sp.scale.set(sc, sc, 1);
      item.sp.material.opacity = Math.sin(p * Math.PI) * steamVis;
    }

    if (fireflyPoints.visible) {
      const attr = fireflyPoints.geometry.attributes.position;
      for (let i = 0; i < fireflyBasePos.length; i++) {
        const f = fireflyBasePos[i];
        attr.setXYZ(
          i,
          f.bx + Math.sin(elapsed * f.speed + f.phase) * 0.9,
          f.by + Math.sin(elapsed * (f.speed * 1.4) + f.phase) * 0.45,
          f.bz + Math.cos(elapsed * (f.speed * 0.9) + f.phase) * 0.9
        );
      }
      attr.needsUpdate = true;
      fireflyPoints.material.opacity = 0.65 + 0.35 * Math.sin(elapsed * 2.4);
    }

    if (snowPoints.visible) {
      const attr = snowPoints.geometry.attributes.position;
      for (let i = 0; i < snowVelocities.length; i++) {
        const v = snowVelocities[i];
        let x = attr.getX(i) + (v.driftX + Math.sin(elapsed + v.phase) * 0.3) * dt;
        let y = attr.getY(i) - v.vy * dt;
        const z = attr.getZ(i) + Math.cos(elapsed * 0.7 + v.phase) * 0.2 * dt;
        let nextZ = z;
        if (y < -1.0) {
          y = 25.0;
          x = (Math.random() - 0.5) * 76;
          nextZ = (Math.random() - 0.5) * 76 - 2;
        }
        attr.setXYZ(i, x, y, nextZ);
      }
      attr.needsUpdate = true;
    }
  }

  return {
    setMood,
    update,
  };
}
