import * as THREE from 'three';
import { LANDMARKS } from '../config/sceneContract.js';
import { composeAtmosphere } from '../config/atmosphereConfig.js';
import { createFeatheredMistTexture, createSakuraPetalTexture } from './particleTextures.js';
import { isInsideIndoorExclusion, sampleOutdoorPosition } from './indoorExclusion.js';

function createPointCloud(scene, positions, materialOpts, { colors = null, visible = false } = {}) {
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  if (colors) geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const points = new THREE.Points(
    geom,
    new THREE.PointsMaterial({ transparent: true, depthWrite: false, ...materialOpts })
  );
  points.visible = visible;
  scene.add(points);
  return points;
}

function createFallingField(scene, { count, initPos, respawnPos, makeMeta, materialOpts, visible = false }) {
  const safeInit = (i) => sampleOutdoorPosition(() => initPos(i));
  const safeRespawn = () => sampleOutdoorPosition(respawnPos);
  const pos = new Float32Array(count * 3);
  const meta = [];
  for (let i = 0; i < count; i++) {
    const [x, y, z] = safeInit(i);
    pos[i * 3] = x;
    pos[i * 3 + 1] = y;
    pos[i * 3 + 2] = z;
    meta.push(makeMeta(i));
  }
  const points = createPointCloud(scene, pos, materialOpts, { visible });
  return { points, meta, respawnPos: safeRespawn };
}

function stepFallingField(field, dt, elapsed, { minY, dxFn, dzFn }) {
  if (!field.points.visible) return;
  const attr = field.points.geometry.attributes.position;
  for (let i = 0; i < field.meta.length; i++) {
    const m = field.meta[i];
    let x = attr.getX(i) + dxFn(m, elapsed) * dt;
    let y = attr.getY(i) - m.vy * dt;
    let z = attr.getZ(i) + dzFn(m, elapsed) * dt;
    if (y < minY || isInsideIndoorExclusion(x, y, z)) [x, y, z] = field.respawnPos();
    attr.setXYZ(i, x, y, z);
  }
  attr.needsUpdate = true;
}

function createRisingSprites(scene, count, tex, makeData) {
  return Array.from({ length: count }, (_, i) => {
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0.0, depthWrite: false });
    const sp = new THREE.Sprite(mat);
    scene.add(sp);
    return { sp, t: i / count, ...makeData(i) };
  });
}

/**
 * Lightweight atmospheric particles for the 3 daylight/evening moods:
 * night starfield dome, outdoor spring cherry petals, chimney smoke, onsen steam,
 * and sunset lake mist.
 */
export function createAtmosphereParticles({ scene }) {
  const [chX, , chZ] = LANDMARKS.courtyardCherry;
  const [chimneyX, chimneyY, chimneyZ] = LANDMARKS.chimneyFlue;
  const [onsenX, onsenY, onsenZ] = LANDMARKS.onsen2F;
  const randRange = (span, offset = 0) => (Math.random() - 0.5) * span + offset;

  // Starfield Dome (visible in night preset)
  const starCount = 1200;
  const starPos = new Float32Array(starCount * 3);
  const starCol = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(Math.random() * 0.92 + 0.08);
    const r = 360 + Math.random() * 60;
    starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = r * Math.cos(phi);
    starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    const warm = Math.random() > 0.7;
    starCol[i * 3] = warm ? 1.0 : 0.82;
    starCol[i * 3 + 1] = warm ? 0.92 : 0.90;
    starCol[i * 3 + 2] = warm ? 0.78 : 1.0;
  }
  const starfieldPoints = createPointCloud(
    scene, starPos, { size: 1.85, vertexColors: true, opacity: 0.92, fog: false }, { colors: starCol }
  );

  // Outdoor Spring Cherry Petals (strictly excluded from indoor volumes)
  const petalField = createFallingField(scene, {
    count: 105,
    initPos: () => {
      const r = 0.6 + Math.random() * 5.8, a = Math.random() * Math.PI * 2;
      return [chX + Math.cos(a) * r, 0.3 + Math.random() * 8.6, chZ + Math.sin(a) * r];
    },
    respawnPos: () => {
      const r = 0.5 + Math.random() * 4.8, a = Math.random() * Math.PI * 2;
      return [chX + Math.cos(a) * r, 7.8 + Math.random() * 2.2, chZ + Math.sin(a) * r];
    },
    makeMeta: () => ({ vy: 0.48 + Math.random() * 0.46, sway: 0.55 + Math.random() * 0.78, phase: Math.random() * Math.PI * 2 }),
    materialOpts: { size: 0.155, map: createSakuraPetalTexture(), opacity: 0.88, alphaTest: 0.08 },
    visible: true,
  });

  const smokeTex = createFeatheredMistTexture('238, 242, 247');
  const steamTex = createFeatheredMistTexture('252, 249, 244');
  const lakeMistTex = createFeatheredMistTexture('236, 243, 248');
  const smokeSprites = createRisingSprites(scene, 18, smokeTex, (i) => ({ drift: randRange(0.55), rot: (i * 0.7) % 6.28 }));
  const steamSprites = createRisingSprites(scene, 12, steamTex, (i) => ({
    ox: randRange(1.45), oz: randRange(1.25), rot: (i * 1.1) % 6.28,
  }));
  const lakeMistSprites = createRisingSprites(scene, 8, lakeMistTex, (i) => ({
    bx: -18 + i * 5.2 + randRange(1.6),
    by: -0.52 + (i % 3) * 0.24,
    bz: 20.5 + (i % 4) * 3.8 + randRange(1.5),
    sx: 6.2 + (i % 3) * 2.1,
    sy: 1.55 + (i % 2) * 0.45,
    phase: i * 0.9,
  }));

  let activeAtmo = composeAtmosphere();

  function setAtmosphere(atmoCfg) {
    activeAtmo = atmoCfg || activeAtmo;
    starfieldPoints.visible = Boolean(activeAtmo.starfieldVisible);
    petalField.points.visible = Boolean(activeAtmo.petalsVisible);
  }

  function update(dt, elapsed, prefersReducedMotion) {
    if (prefersReducedMotion) return;

    for (let i = 0; i < smokeSprites.length; i++) {
      const s = smokeSprites[i];
      s.t = (s.t + dt * 0.14) % 1.0;
      const p = s.t, sc = 0.48 + p * 2.25;
      s.sp.position.set(chimneyX + p * 1.55 + Math.sin(p * 4.5 + i) * 0.22 + s.drift * p, chimneyY + p * 5.2, chimneyZ - p * 1.2);
      s.sp.scale.set(sc * 1.18, sc * 0.92, 1);
      s.sp.material.rotation = s.rot + p * 0.45;
      s.sp.material.opacity = Math.sin(p * Math.PI) * activeAtmo.smokeVisibility * 0.72;
    }

    for (let i = 0; i < steamSprites.length; i++) {
      const s = steamSprites[i];
      s.t = (s.t + dt * 0.17) % 1.0;
      const p = s.t, sc = 0.42 + p * 0.82;
      s.sp.position.set(
        onsenX + s.ox * 0.64 + Math.sin(elapsed * 0.7 + i) * 0.14 + p * 0.18,
        onsenY + 0.03 + p * 0.56,
        onsenZ + s.oz * 0.64 + Math.cos(elapsed * 0.55 + i) * 0.12
      );
      s.sp.scale.set(sc * 1.45, sc * 0.52, 1);
      s.sp.material.rotation = s.rot + p * 0.30;
      s.sp.material.opacity = Math.sin(p * Math.PI) * activeAtmo.steamVisibility * 0.24;
    }

    const lakeMistAlpha = activeAtmo.timeOfDay === 'sunset' ? 0.14 : 0.0;
    for (let i = 0; i < lakeMistSprites.length; i++) {
      const m = lakeMistSprites[i];
      m.sp.visible = lakeMistAlpha > 0.005;
      if (!m.sp.visible) continue;
      m.sp.position.set(m.bx + Math.sin(elapsed * 0.16 + m.phase) * 1.8, m.by + Math.sin(elapsed * 0.22 + m.phase) * 0.12, m.bz);
      m.sp.scale.set(m.sx, m.sy, 1);
      m.sp.material.opacity = lakeMistAlpha * (0.72 + 0.28 * Math.sin(elapsed * 0.25 + m.phase));
    }

    stepFallingField(petalField, dt, elapsed, {
      minY: 0.05,
      dxFn: (m, t) => Math.sin(t * 1.1 + m.phase) * m.sway,
      dzFn: (m, t) => Math.cos(t * 0.9 + m.phase) * m.sway,
    });
  }

  return { setAtmosphere, update };
}
