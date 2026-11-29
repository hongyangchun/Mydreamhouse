import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { LANDMARKS } from '../config/sceneContract.js';
import { MOOD_PRESETS, PRACTICAL_LIGHTS } from '../config/presets.js';
import { createSoftGlowSpriteTexture } from '../scene/proceduralTextures.js';

/**
 * Manage dynamic HDRI sky maps, key directional sun, 7 practical warm lights,
 * starfield dome, night fireflies, winter snowfall, chimney smoke, and 2F onsen steam.
 */
export function createEnvironmentSystem({ scene, renderer, bloomPass, refreshShadows }) {
  const hemiLight = new THREE.HemisphereLight('#d6eaff', '#5d6b52', 0.65);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight('#fff4de', 2.4);
  sunLight.position.set(-28, 38, 22);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 145;
  sunLight.shadow.camera.left = -42;
  sunLight.shadow.camera.right = 42;
  sunLight.shadow.camera.top = 42;
  sunLight.shadow.camera.bottom = -42;
  sunLight.shadow.bias = -0.0004;
  scene.add(sunLight);

  const practicalLights = PRACTICAL_LIGHTS.map(({ pos, baseIntensity, distance, color, fireFlicker }) => {
    const pl = new THREE.PointLight(color, baseIntensity * (fireFlicker ? 0.55 : 0.2), distance, 1.6);
    pl.position.set(...pos);
    pl.userData.baseIntensity = baseIntensity;
    pl.userData.alwaysWarm = fireFlicker;
    pl.userData.fireFlicker = fireFlicker;
    scene.add(pl);
    return pl;
  });

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const rgbeLoader = new RGBELoader();
  const hdriCache = new Map();

  let currentMoodKey = 'afternoon';

  function applyEnvOnly(envMap, showAsBg) {
    scene.environment = envMap;
    if (showAsBg) {
      scene.background = envMap;
    }
  }

  function loadAndApplyHDRI(moodKey) {
    const cfg = MOOD_PRESETS[moodKey];
    if (!cfg) return;
    const { hdriFile, showHdriBackground } = cfg;
    if (hdriCache.has(hdriFile)) {
      applyEnvOnly(hdriCache.get(hdriFile), showHdriBackground);
      return;
    }
    rgbeLoader.load(
      `/hdri/${hdriFile}.hdr`,
      (hdrTex) => {
        hdrTex.mapping = THREE.EquirectangularReflectionMapping;
        const envMap = pmrem.fromEquirectangular(hdrTex).texture;
        hdrTex.dispose();
        hdriCache.set(hdriFile, envMap);
        const activeCfg = MOOD_PRESETS[currentMoodKey];
        if (activeCfg && activeCfg.hdriFile === hdriFile) {
          applyEnvOnly(envMap, activeCfg.showHdriBackground);
        }
      },
      undefined,
      () => {}
    );
  }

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

  function applyMood(moodKey) {
    const cfg = MOOD_PRESETS[moodKey];
    if (!cfg) return;
    currentMoodKey = moodKey;

    scene.background = new THREE.Color(cfg.bg);
    scene.fog = new THREE.FogExp2(cfg.fogColor, cfg.fogDensity);
    sunLight.position.set(...cfg.sunPos);
    sunLight.color.set(cfg.sunColor);
    sunLight.intensity = cfg.sunIntensity;
    hemiLight.intensity = cfg.hemiIntensity;
    scene.environmentIntensity = cfg.envIntensity;
    renderer.toneMappingExposure = cfg.exposure;
    bloomPass.strength = cfg.bloomStrength;

    starfieldPoints.visible = moodKey === 'night';
    fireflyPoints.visible = moodKey === 'night';
    snowPoints.visible = moodKey === 'snow';

    loadAndApplyHDRI(moodKey);

    practicalLights.forEach((pl) => {
      const mult = pl.userData.alwaysWarm ? Math.max(0.75, cfg.practicalMult) : cfg.practicalMult;
      pl.intensity = pl.userData.baseIntensity * mult;
    });

    if (refreshShadows) {
      refreshShadows();
    }
  }

  const [chimneyX, chimneyY, chimneyZ] = LANDMARKS.chimneyFlue;
  const [onsenX, onsenY, onsenZ] = LANDMARKS.onsen2F;

  function update(dt, elapsed, prefersReducedMotion) {
    if (prefersReducedMotion) return;
    const cfg = MOOD_PRESETS[currentMoodKey] || MOOD_PRESETS.afternoon;

    // Practical fire light flicker
    for (let i = 0; i < practicalLights.length; i++) {
      const pl = practicalLights[i];
      if (!pl.userData.fireFlicker) continue;
      const mult = Math.max(0.75, cfg.practicalMult);
      const flicker = 0.88 + 0.16 * Math.sin(elapsed * 11.0 + i * 2.1) + 0.08 * Math.cos(elapsed * 17.5);
      pl.intensity = pl.userData.baseIntensity * mult * flicker;
    }

    // Chimney smoke puffs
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

    // Outdoor onsen rising steam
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

    // Starry night fireflies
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

    // Winter snowfall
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
    sunLight,
    hemiLight,
    applyMood,
    update,
  };
}
