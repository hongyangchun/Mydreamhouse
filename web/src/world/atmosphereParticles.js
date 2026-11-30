import * as THREE from 'three';
import { LANDMARKS } from '../config/sceneContract.js';
import { composeAtmosphere } from '../config/atmosphereConfig.js';
import { createSoftGlowSpriteTexture } from '../scene/proceduralTextures.js';
import { createSeasonalParticles } from './seasonalParticles.js';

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

  // Fine Drizzle Streaks & Expanding Raindrop Water Ripples
  const rainCount = 850;
  const rainPos = new Float32Array(rainCount * 6);
  const rainDrops = [];
  for (let i = 0; i < rainCount; i++) {
    const x = (Math.random() - 0.5) * 76;
    const y = Math.random() * 28;
    const z = (Math.random() - 0.5) * 76 - 2;
    const len = 0.55 + Math.random() * 0.35;
    rainPos[i * 6] = x;
    rainPos[i * 6 + 1] = y;
    rainPos[i * 6 + 2] = z;
    rainPos[i * 6 + 3] = x + 0.08;
    rainPos[i * 6 + 4] = y + len;
    rainPos[i * 6 + 5] = z + 0.03;
    rainDrops.push({ vy: 19.0 + Math.random() * 5.0, len });
  }
  const rainGeom = new THREE.BufferGeometry();
  rainGeom.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rainLines = new THREE.LineSegments(
    rainGeom,
    new THREE.LineBasicMaterial({ color: '#d4e4ef', transparent: true, opacity: 0.34, depthWrite: false })
  );
  rainLines.visible = false;
  scene.add(rainLines);

  const rippleGeo = new THREE.RingGeometry(0.65, 1.0, 20);
  rippleGeo.rotateX(-Math.PI / 2);
  const rainRipples = [];
  for (let i = 0; i < 28; i++) {
    let rx, ry, rz;
    if (i < 16) {
      rx = (Math.random() - 0.5) * 28;
      ry = -1.135;
      rz = 18.0 + Math.random() * 14.0;
    } else if (i < 24) {
      rx = -22.0 + (Math.random() - 0.5) * 8.0;
      ry = -0.335;
      rz = 6.8 + (Math.random() - 0.5) * 9.0;
    } else {
      rx = -4.45 + (Math.random() - 0.5) * 2.6;
      ry = 0.11;
      rz = 0.45 + (Math.random() - 0.5) * 1.0;
    }
    const rMesh = new THREE.Mesh(
      rippleGeo,
      new THREE.MeshBasicMaterial({ color: '#dceef6', transparent: true, opacity: 0.0, depthWrite: false })
    );
    rMesh.position.set(rx, ry, rz);
    rMesh.visible = false;
    scene.add(rMesh);
    rainRipples.push({ mesh: rMesh, phase: i / 28, speed: 0.8 + Math.random() * 0.6 });
  }

  const seasonalParticles = createSeasonalParticles({ scene });
  let activeAtmo = composeAtmosphere();
  const [chimneyX, chimneyY, chimneyZ] = LANDMARKS.chimneyFlue;
  const [onsenX, onsenY, onsenZ] = LANDMARKS.onsen2F;

  function setAtmosphere(atmoCfg) {
    activeAtmo = atmoCfg || activeAtmo;
    const isRain = Boolean(activeAtmo.isRain);
    starfieldPoints.visible = Boolean(activeAtmo.starfieldVisible);
    fireflyPoints.visible = Boolean(activeAtmo.firefliesVisible);
    snowPoints.visible = Boolean(activeAtmo.isSnow);
    rainLines.visible = isRain;
    rainRipples.forEach((r) => {
      r.mesh.visible = isRain;
    });
    seasonalParticles.setAtmosphere(activeAtmo);
  }

  function update(dt, elapsed, prefersReducedMotion) {
    if (prefersReducedMotion) return;
    const smokeVis = activeAtmo.smokeVisibility;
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

    const steamVis = activeAtmo.steamVisibility;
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

    if (rainLines.visible) {
      const attr = rainLines.geometry.attributes.position;
      for (let i = 0; i < rainDrops.length; i++) {
        const rd = rainDrops[i];
        let x = attr.getX(i * 2) - 1.6 * dt;
        let y = attr.getY(i * 2) - rd.vy * dt;
        let z = attr.getZ(i * 2) - 0.6 * dt;
        if (y < -1.2) {
          y = 26.0 + Math.random() * 2.0;
          x = (Math.random() - 0.5) * 76;
          z = (Math.random() - 0.5) * 76 - 2;
        }
        attr.setXYZ(i * 2, x, y, z);
        attr.setXYZ(i * 2 + 1, x + 0.08, y + rd.len, z + 0.03);
      }
      attr.needsUpdate = true;
      for (let i = 0; i < rainRipples.length; i++) {
        const r = rainRipples[i];
        r.phase = (r.phase + dt * r.speed) % 1.0;
        const sc = 0.06 + r.phase * 0.24;
        r.mesh.scale.set(sc, sc, 1);
        r.mesh.material.opacity = (1.0 - r.phase) * 0.38;
      }
    }

    seasonalParticles.update(dt, elapsed);
  }

  return {
    setAtmosphere,
    update,
  };
}
