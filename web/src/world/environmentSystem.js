import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { composeAtmosphere } from '../config/atmosphereConfig.js';
import { PRACTICAL_LIGHTS } from '../config/presets.js';
import { createAtmosphereParticles } from './atmosphereParticles.js';

/**
 * Manage dynamic HDRI sky maps, key directional sun, 7 practical warm lights,
 * and delegate atmospheric particles to `atmosphereParticles`.
 */
export function createEnvironmentSystem({ scene, renderer, bloomPass }) {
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

  const particles = createAtmosphereParticles({ scene });
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const rgbeLoader = new RGBELoader();
  const hdriCache = new Map();

  let activeAtmo = composeAtmosphere();

  function applyEnvOnly(envMap, showAsBg) {
    scene.environment = envMap;
    if (showAsBg) {
      scene.background = envMap;
    }
  }

  function loadAndApplyHDRI(hdriFile, showHdriBackground) {
    if (!hdriFile) return;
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
        if (activeAtmo.hdriFile === hdriFile) {
          applyEnvOnly(envMap, activeAtmo.showHdriBackground);
        }
      },
      undefined,
      () => {}
    );
  }

  function applyAtmosphere(atmoCfg) {
    if (!atmoCfg) return;
    activeAtmo = atmoCfg;

    scene.background = new THREE.Color(atmoCfg.bg);
    scene.fog = new THREE.FogExp2(atmoCfg.fogColor, atmoCfg.fogDensity);
    sunLight.position.set(...atmoCfg.sunPos);
    sunLight.color.set(atmoCfg.sunColor);
    sunLight.intensity = atmoCfg.sunIntensity;
    hemiLight.intensity = atmoCfg.hemiIntensity;
    scene.environmentIntensity = atmoCfg.envIntensity;
    renderer.toneMappingExposure = atmoCfg.exposure;
    bloomPass.strength = atmoCfg.bloomStrength;

    particles.setAtmosphere(atmoCfg);
    loadAndApplyHDRI(atmoCfg.hdriFile, atmoCfg.showHdriBackground);

    practicalLights.forEach((pl) => {
      const mult = pl.userData.alwaysWarm ? Math.max(0.75, atmoCfg.practicalMult) : atmoCfg.practicalMult;
      pl.intensity = pl.userData.baseIntensity * mult;
    });
  }

  function setLampColor(hexColor) {
    practicalLights.forEach((pl) => {
      if (!pl.userData.fireFlicker) {
        pl.color.set(hexColor);
      }
    });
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

  return {
    sunLight,
    hemiLight,
    applyAtmosphere,
    setLampColor,
    update,
  };
}
