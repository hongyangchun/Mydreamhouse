import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { composeAtmosphere } from '../config/atmosphereConfig.js';
import { PRACTICAL_LIGHTS } from '../config/presets.js';
import { applyHeightFogUniforms } from '../scene/macroNoise.js';
import { createAtmosphereParticles } from './atmosphereParticles.js';

export const SHADOW_RIG_CONFIG = Object.freeze({
  targetSunMapSize: 4096,
  frustumHalfExtent: 30,
  targetCenter: Object.freeze([0, 1.5, -2.5]),
  near: 2,
  far: 135,
  bias: -0.00025,
  normalBias: 0.025,
  radius: 2.0,
  accentShadowMapSize: 512,
  accentShadowCount: 1,
  hemiGroundColor: '#767268',
});

/**
 * Manage on-demand compact HDRI sky maps (afternoon preloaded; sunset/night lazy-loaded),
 * 4096px directional sun shadow rig, warm practical lights, and atmospheric particles.
 */
export function createEnvironmentSystem({ scene, renderer, bloomPass }) {
  const hemiLight = new THREE.HemisphereLight('#d6eaff', SHADOW_RIG_CONFIG.hemiGroundColor, 0.65);
  scene.add(hemiLight);

  const maxTexSize = renderer?.capabilities?.maxTextureSize || SHADOW_RIG_CONFIG.targetSunMapSize;
  const sunMapSize = Math.min(SHADOW_RIG_CONFIG.targetSunMapSize, maxTexSize);
  const extent = SHADOW_RIG_CONFIG.frustumHalfExtent;

  const sunLight = new THREE.DirectionalLight('#fff4de', 2.4);
  sunLight.position.set(-28, 38, 22);
  sunLight.target.position.set(...SHADOW_RIG_CONFIG.targetCenter);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(sunMapSize, sunMapSize);
  sunLight.shadow.camera.near = SHADOW_RIG_CONFIG.near;
  sunLight.shadow.camera.far = SHADOW_RIG_CONFIG.far;
  sunLight.shadow.camera.left = -extent;
  sunLight.shadow.camera.right = extent;
  sunLight.shadow.camera.top = extent;
  sunLight.shadow.camera.bottom = -extent;
  sunLight.shadow.bias = SHADOW_RIG_CONFIG.bias;
  sunLight.shadow.normalBias = SHADOW_RIG_CONFIG.normalBias;
  sunLight.shadow.radius = SHADOW_RIG_CONFIG.radius;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const JIANGNAN_LAMP_COLOR = '#ffad54';
  const practicalLights = PRACTICAL_LIGHTS.map(({ pos, baseIntensity, distance, color, fireFlicker }, idx) => {
    const pl = new THREE.PointLight(fireFlicker ? color : JIANGNAN_LAMP_COLOR, baseIntensity * (fireFlicker ? 0.55 : 0.2), distance, 1.6);
    pl.position.set(...pos);
    pl.userData.baseIntensity = baseIntensity;
    pl.userData.alwaysWarm = fireFlicker;
    pl.userData.fireFlicker = fireFlicker;
    if (idx < SHADOW_RIG_CONFIG.accentShadowCount) {
      const accentSize = Math.min(SHADOW_RIG_CONFIG.accentShadowMapSize, maxTexSize);
      pl.castShadow = true;
      pl.shadow.mapSize.set(accentSize, accentSize);
      pl.shadow.camera.near = 0.25;
      pl.shadow.camera.far = distance;
      pl.shadow.bias = -0.0012;
      pl.shadow.normalBias = 0.025;
    }
    scene.add(pl);
    return pl;
  });

  const particles = createAtmosphereParticles({ scene });
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const rgbeLoader = new RGBELoader();
  const hdriCache = new Map();
  const hdriPending = new Map();

  let activeAtmo = composeAtmosphere();

  function applyEnvOnly(envMap, showAsBg) {
    scene.environment = envMap;
    if (showAsBg) scene.background = envMap;
  }

  function loadAndApplyHDRI(hdriFile, showHdriBackground) {
    if (!hdriFile) return Promise.resolve(null);
    if (hdriCache.has(hdriFile)) {
      applyEnvOnly(hdriCache.get(hdriFile), showHdriBackground);
      return Promise.resolve(hdriCache.get(hdriFile));
    }
    if (hdriPending.has(hdriFile)) return hdriPending.get(hdriFile);
    const p = new Promise((resolve) => {
      rgbeLoader.load(
        `/hdri/${hdriFile}.hdr`,
        (hdrTex) => {
          hdrTex.mapping = THREE.EquirectangularReflectionMapping;
          const envMap = pmrem.fromEquirectangular(hdrTex).texture;
          hdrTex.dispose();
          hdriCache.set(hdriFile, envMap);
          hdriPending.delete(hdriFile);
          if (activeAtmo.hdriFile === hdriFile) applyEnvOnly(envMap, activeAtmo.showHdriBackground);
          resolve(envMap);
        },
        undefined,
        () => {
          hdriPending.delete(hdriFile);
          resolve(null);
        }
      );
    });
    hdriPending.set(hdriFile, p);
    return p;
  }

  function applyAtmosphere(atmoCfg) {
    if (!atmoCfg) return Promise.resolve(null);
    activeAtmo = atmoCfg;

    scene.background = new THREE.Color(atmoCfg.bg);
    scene.fog = new THREE.FogExp2(atmoCfg.fogColor, atmoCfg.fogDensity);
    applyHeightFogUniforms(atmoCfg);
    sunLight.position.set(...atmoCfg.sunPos);
    sunLight.color.set(atmoCfg.sunColor);
    sunLight.intensity = atmoCfg.sunIntensity;
    hemiLight.intensity = atmoCfg.hemiIntensity;
    scene.environmentIntensity = atmoCfg.envIntensity;
    renderer.toneMappingExposure = atmoCfg.exposure;
    bloomPass.strength = atmoCfg.bloomStrength;

    particles.setAtmosphere(atmoCfg);
    practicalLights.forEach((pl) => {
      const mult = pl.userData.alwaysWarm ? Math.max(0.75, atmoCfg.practicalMult) : atmoCfg.practicalMult;
      pl.intensity = pl.userData.baseIntensity * mult;
    });
    return loadAndApplyHDRI(atmoCfg.hdriFile, atmoCfg.showHdriBackground);
  }

  function update(dt, elapsed, prefersReducedMotion) {
    if (prefersReducedMotion) return;

    for (let i = 0; i < practicalLights.length; i++) {
      const pl = practicalLights[i];
      if (!pl.userData.fireFlicker) continue;
      const mult = Math.max(0.75, activeAtmo.practicalMult);
      const flicker = 0.88 + 0.16 * Math.sin(elapsed * 11.0 + i * 2.1) + 0.08 * Math.cos(elapsed * 17.5);
      pl.intensity = pl.userData.baseIntensity * mult * flicker;
    }

    particles.update(dt, elapsed, prefersReducedMotion);
  }

  return { sunLight, hemiLight, applyAtmosphere, update };
}
