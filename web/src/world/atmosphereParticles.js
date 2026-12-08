import * as THREE from 'three';
import { LANDMARKS } from '../config/sceneContract.js';
import { composeAtmosphere } from '../config/atmosphereConfig.js';

function createSoftGlowSpriteTexture(innerRgba, outerRgba) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  grad.addColorStop(0, innerRgba);
  grad.addColorStop(0.55, innerRgba.replace(/[\d.]+\)$/, '0.35)'));
  grad.addColorStop(1, outerRgba);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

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

function createFallingField(scene, { count, initPos, respawnPos, makeMeta, materialOpts, colors = null, visible = false }) {
  const pos = new Float32Array(count * 3);
  const meta = [];
  for (let i = 0; i < count; i++) {
    const [x, y, z] = initPos(i);
    pos[i * 3] = x;
    pos[i * 3 + 1] = y;
    pos[i * 3 + 2] = z;
    meta.push(makeMeta(i));
  }
  const points = createPointCloud(scene, pos, materialOpts, { colors, visible });
  return { points, meta, respawnPos };
}

function stepFallingField(field, dt, elapsed, { minY, dxFn, dzFn }) {
  if (!field.points.visible) return;
  const attr = field.points.geometry.attributes.position;
  for (let i = 0; i < field.meta.length; i++) {
    const m = field.meta[i];
    let x = attr.getX(i) + dxFn(m, elapsed) * dt;
    let y = attr.getY(i) - m.vy * dt;
    let z = attr.getZ(i) + dzFn(m, elapsed) * dt;
    if (y < minY) [x, y, z] = field.respawnPos();
    attr.setXYZ(i, x, y, z);
  }
  attr.needsUpdate = true;
}

function createRisingSprites(scene, count, innerRgba, outerRgba, makeData) {
  const tex = createSoftGlowSpriteTexture(innerRgba, outerRgba);
  return Array.from({ length: count }, (_, i) => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0.0, depthWrite: false }));
    scene.add(sp);
    return { sp, t: i / count, ...makeData(i) };
  });
}

/**
 * Manage atmospheric & seasonal particle effects: starfield dome, fireflies,
 * snowfall, spring cherry petals, autumn leaves, chimney smoke, onsen steam,
 * drizzle streaks, and expanding water ripples.
 */
export function createAtmosphereParticles({ scene }) {
  const [chX, , chZ] = LANDMARKS.courtyardCherry;
  const [chimneyX, chimneyY, chimneyZ] = LANDMARKS.chimneyFlue;
  const [onsenX, onsenY, onsenZ] = LANDMARKS.onsen2F;
  const randRange = (span, offset = 0) => (Math.random() - 0.5) * span + offset;

  // Starfield Dome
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
    const warm = Math.random() > 0.7;
    starCol[i * 3] = warm ? 1.0 : 0.82;
    starCol[i * 3 + 1] = warm ? 0.92 : 0.90;
    starCol[i * 3 + 2] = warm ? 0.78 : 1.0;
  }
  const starfieldPoints = createPointCloud(
    scene, starPos, { size: 1.85, vertexColors: true, opacity: 0.92, fog: false }, { colors: starCol }
  );

  // Night Fireflies
  const ffCount = 90;
  const ffPos = new Float32Array(ffCount * 3);
  const fireflyBasePos = [];
  for (let i = 0; i < ffCount; i++) {
    const inTree = i < 24;
    const bx = inTree ? 8 + Math.random() * 8 : 14.5 + Math.random() * 12;
    const by = inTree ? 1.5 + Math.random() * 5.0 : 0.4 + Math.random() * 3.0;
    const bz = inTree ? -(16 + Math.random() * 9) : -(-12 + Math.random() * 28);
    ffPos[i * 3] = bx; ffPos[i * 3 + 1] = by; ffPos[i * 3 + 2] = bz;
    fireflyBasePos.push({ bx, by, bz, phase: Math.random() * Math.PI * 2, speed: 0.8 + Math.random() * 1.1 });
  }
  const fireflyPoints = createPointCloud(scene, ffPos, {
    size: 0.34,
    map: createSoftGlowSpriteTexture('rgba(255, 224, 96, 1.0)', 'rgba(255, 190, 40, 0.0)'),
    blending: THREE.AdditiveBlending,
    opacity: 0.95,
  });

  // Falling Particle Fields: Snow, Spring Petals, Autumn Leaves
  const snowField = createFallingField(scene, {
    count: 1200,
    initPos: () => [randRange(76), Math.random() * 26, randRange(76, -2)],
    respawnPos: () => [randRange(76), 25.0, randRange(76, -2)],
    makeMeta: () => ({ vy: 1.4 + Math.random() * 1.5, driftX: randRange(0.65), phase: Math.random() * Math.PI * 2 }),
    materialOpts: { size: 0.26, map: createSoftGlowSpriteTexture('rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.0)'), opacity: 0.88 },
  });

  const petalField = createFallingField(scene, {
    count: 150,
    initPos: () => {
      const r = Math.random() * 6.5, a = Math.random() * Math.PI * 2;
      return [chX + Math.cos(a) * r, 0.2 + Math.random() * 9.0, chZ + Math.sin(a) * r];
    },
    respawnPos: () => {
      const r = Math.random() * 5.2, a = Math.random() * Math.PI * 2;
      return [chX + Math.cos(a) * r, 8.0 + Math.random() * 2.2, chZ + Math.sin(a) * r];
    },
    makeMeta: () => ({ vy: 0.55 + Math.random() * 0.55, sway: 0.6 + Math.random() * 0.9, phase: Math.random() * Math.PI * 2 }),
    materialOpts: { size: 0.19, map: createSoftGlowSpriteTexture('rgba(255, 198, 222, 0.96)', 'rgba(255, 180, 210, 0.0)'), opacity: 0.88 },
    visible: true,
  });

  const leafCount = 160;
  const leafColors = [new THREE.Color('#e84a28'), new THREE.Color('#ef9632'), new THREE.Color('#f0c844')];
  const leafCol = new Float32Array(leafCount * 3);
  for (let i = 0; i < leafCount; i++) {
    const c = leafColors[i % leafColors.length];
    leafCol[i * 3] = c.r; leafCol[i * 3 + 1] = c.g; leafCol[i * 3 + 2] = c.b;
  }
  const leafField = createFallingField(scene, {
    count: leafCount,
    initPos: () => [randRange(54), 0.2 + Math.random() * 14.0, randRange(54)],
    respawnPos: () => [randRange(54), 12.5 + Math.random() * 2.5, randRange(54)],
    makeMeta: () => ({ vy: 0.75 + Math.random() * 0.65, sway: 0.75 + Math.random() * 0.85, phase: Math.random() * Math.PI * 2 }),
    materialOpts: { size: 0.24, vertexColors: true, map: createSoftGlowSpriteTexture('rgba(255, 255, 255, 0.96)', 'rgba(255, 255, 255, 0.0)'), opacity: 0.88 },
    colors: leafCol,
  });

  // Chimney Smoke & Onsen Steam
  const smokeSprites = createRisingSprites(scene, 24, 'rgba(242, 246, 250, 0.52)', 'rgba(242, 246, 250, 0.0)', () => ({ drift: randRange(0.45) }));
  const steamSprites = createRisingSprites(scene, 14, 'rgba(255, 255, 255, 0.42)', 'rgba(255, 255, 255, 0.0)', () => ({ ox: randRange(1.6), oz: randRange(1.4) }));

  // Drizzle Streaks & Water Ripples
  const rainCount = 850;
  const rainPos = new Float32Array(rainCount * 6);
  const rainDrops = [];
  for (let i = 0; i < rainCount; i++) {
    const x = randRange(76), y = Math.random() * 28, z = randRange(76, -2), len = 0.55 + Math.random() * 0.35;
    rainPos.set([x, y, z, x + 0.08, y + len, z + 0.03], i * 6);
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

  const rippleGeo = new THREE.RingGeometry(0.65, 1.0, 20).rotateX(-Math.PI / 2);
  const rainRipples = Array.from({ length: 28 }, (_, i) => {
    const [rx, ry, rz] = i < 16
      ? [randRange(28), -1.135, 18.0 + Math.random() * 14.0]
      : i < 24
        ? [randRange(8.0, -22.0), -0.335, randRange(9.0, 6.8)]
        : [randRange(2.6, -4.45), 0.11, randRange(1.0, 0.45)];
    const mesh = new THREE.Mesh(
      rippleGeo,
      new THREE.MeshBasicMaterial({ color: '#dceef6', transparent: true, opacity: 0.0, depthWrite: false })
    );
    mesh.position.set(rx, ry, rz);
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, phase: i / 28, speed: 0.8 + Math.random() * 0.6 };
  });

  let activeAtmo = composeAtmosphere();

  function setAtmosphere(atmoCfg) {
    activeAtmo = atmoCfg || activeAtmo;
    const isRain = Boolean(activeAtmo.isRain);
    starfieldPoints.visible = Boolean(activeAtmo.starfieldVisible);
    fireflyPoints.visible = Boolean(activeAtmo.firefliesVisible);
    snowField.points.visible = Boolean(activeAtmo.isSnow);
    petalField.points.visible = Boolean(activeAtmo.petalsVisible);
    leafField.points.visible = Boolean(activeAtmo.autumnLeavesVisible);
    rainLines.visible = isRain;
    rainRipples.forEach((r) => { r.mesh.visible = isRain; });
  }

  function update(dt, elapsed, prefersReducedMotion) {
    if (prefersReducedMotion) return;

    for (let i = 0; i < smokeSprites.length; i++) {
      const s = smokeSprites[i];
      s.t = (s.t + dt * 0.16) % 1.0;
      const p = s.t, sc = 0.32 + p * 1.85;
      s.sp.position.set(chimneyX + p * 1.45 + Math.sin(p * 5 + i) * 0.18 + s.drift * p, chimneyY + p * 5.2, chimneyZ - p * 1.15);
      s.sp.scale.set(sc, sc, 1);
      s.sp.material.opacity = Math.sin(p * Math.PI) * activeAtmo.smokeVisibility;
    }

    for (let i = 0; i < steamSprites.length; i++) {
      const s = steamSprites[i];
      s.t = (s.t + dt * 0.24) % 1.0;
      const p = s.t, sc = 0.45 + p * 1.15;
      s.sp.position.set(onsenX + s.ox + Math.sin(elapsed + i) * 0.14, onsenY + p * 1.55, onsenZ + s.oz + Math.cos(elapsed * 0.8 + i) * 0.12);
      s.sp.scale.set(sc, sc, 1);
      s.sp.material.opacity = Math.sin(p * Math.PI) * activeAtmo.steamVisibility;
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

    stepFallingField(snowField, dt, elapsed, {
      minY: -1.0,
      dxFn: (m, t) => m.driftX + Math.sin(t + m.phase) * 0.3,
      dzFn: (m, t) => Math.cos(t * 0.7 + m.phase) * 0.2,
    });
    stepFallingField(petalField, dt, elapsed, {
      minY: 0.05,
      dxFn: (m, t) => Math.sin(t * 1.1 + m.phase) * m.sway,
      dzFn: (m, t) => Math.cos(t * 0.9 + m.phase) * m.sway,
    });
    stepFallingField(leafField, dt, elapsed, {
      minY: 0.05,
      dxFn: (m, t) => Math.sin(t * 0.85 + m.phase) * m.sway,
      dzFn: (m, t) => Math.cos(t * 0.75 + m.phase) * m.sway,
    });

    if (rainLines.visible) {
      const attr = rainLines.geometry.attributes.position;
      for (let i = 0; i < rainDrops.length; i++) {
        const rd = rainDrops[i];
        let x = attr.getX(i * 2) - 1.6 * dt, y = attr.getY(i * 2) - rd.vy * dt, z = attr.getZ(i * 2) - 0.6 * dt;
        if (y < -1.2) { y = 26.0 + Math.random() * 2.0; x = randRange(76); z = randRange(76, -2); }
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
  }

  return { setAtmosphere, update };
}
