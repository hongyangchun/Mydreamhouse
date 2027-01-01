import * as THREE from 'three';
import { NODE_NAMES } from '../config/sceneContract.js';
import { applySurfaceEnhancements } from './macroNoise.js';
import { applySurfaceMicroDetail } from './surfaceDetail.js';
import { createFoliageSystem } from './foliageSystem.js';
import { createLightmapSystem } from './lightmapSystem.js';
import { createHearthSystem } from './hearthFlames.js';
import { decorateLivingMesh, decorateLivingScene } from './interiorDetail.js';
import { isFabricMaterial } from './softFurnishing.js';
import { applyFabricTriplanarNormal } from './fabricTriplanar.js';
import {
  applyWetStoneCoping,
  createNaturalLakeWater,
  createOpticalWaterMaterial,
} from './waterSystem.js';

const NON_WATER_TOKENS = ['Foam', 'Stream', 'Weir'];
const hasAny = (name, tokens) => tokens.some((t) => name.includes(t));

const JIANGNAN_DEFAULTS = Object.freeze({
  lampColor: '#ffad54',
  coveColor: '#ffbc6e',
  artLakeColor: 0x11606e,
  carportGlass: Object.freeze({ color: '#5c6b78', opacity: 0.44, roughness: 0.12 }),
});

// Spring default botany tint/visibility matching Sunfall S4/4C Jiangnan baseline.
const SPRING_BOTANY_RULES = [
  { tokens: ['FoliageCherryBlossom', 'FoliageCherryDeep'], color: '#ffffff' },
  { tokens: ['CherryPetalPink'], color: '#f5adc8' },
  { tokens: ['FoliageWisteriaBlossom', 'FoliageWisteriaDeep'], color: '#ffffff' },
  { tokens: ['FoliageWisteriaLeaf'], color: '#b4e08c' },
  { tokens: ['LotusPink'], color: '#e67a94', visible: false },
  { tokens: ['LotusPad'], color: '#78c05a' },
  { tokens: ['ReedStalk'], color: '#70a84c' },
  { tokens: ['FoliageMaple', 'LeafMapleRed'], color: '#e07a60' },
  { tokens: ['FoliageBirch'], color: '#d4e898' },
  { tokens: ['FoliageZelkova'], color: '#c4dc88' },
  { tokens: ['GrassLawn'], color: '#c8ecaa' },
  { tokens: ['GrassWild'], color: '#a8ca8c' },
  { tokens: ['MossVelvet'], color: '#325a24' },
  { tokens: ['FoliageCamphor', 'FoliagePine', 'FoliageBamboo'], color: '#d4e8c8' },
  { tokens: ['BambooStalk', 'LeafDeepGreen', 'LeafMidGreen', 'LeafBrightGreen', 'LeafPine'], color: '#3a7a28' },
];

function applySpringBotany(mesh, mat) {
  const name = mat?.name || '';
  if (!name) return;
  for (let i = 0; i < SPRING_BOTANY_RULES.length; i++) {
    const rule = SPRING_BOTANY_RULES[i];
    if (!hasAny(name, rule.tokens)) continue;
    if (mat.color && rule.color) mat.color.set(rule.color);
    if (rule.visible === false) mesh.visible = false;
    return;
  }
}

export const ARCH_GLASS_CONFIG = Object.freeze({
  color: '#9eb6be',
  ior: 1.5,
  specularIntensity: 0.22,
  roughness: 0.035,
  metalness: 0.0,
  opacity: 0.022,
  envMapIntensity: 0.055,
  clearcoat: 0.0,
  clearcoatRoughness: 0.04,
});

function upgradePhysicalGlass(sourceMat, glassCache) {
  if (glassCache.has(sourceMat)) return glassCache.get(sourceMat);
  const phys = new THREE.MeshPhysicalMaterial({
    name: sourceMat.name || 'ArchGlass',
    color: new THREE.Color(ARCH_GLASS_CONFIG.color),
    ior: ARCH_GLASS_CONFIG.ior,
    specularIntensity: ARCH_GLASS_CONFIG.specularIntensity,
    roughness: ARCH_GLASS_CONFIG.roughness,
    metalness: ARCH_GLASS_CONFIG.metalness,
    transparent: true,
    opacity: ARCH_GLASS_CONFIG.opacity,
    envMapIntensity: ARCH_GLASS_CONFIG.envMapIntensity,
    clearcoat: ARCH_GLASS_CONFIG.clearcoat,
    clearcoatRoughness: ARCH_GLASS_CONFIG.clearcoatRoughness,
    fog: false,
    depthWrite: false,
    side: sourceMat.side ?? THREE.FrontSide,
  });
  glassCache.set(sourceMat, phys);
  return phys;
}

/**
 * Manage PBR material classification, optical water shaders, physical glazing,
 * world-space macro anti-tiling, wet-stone coping, Jiangnan spring defaults,
 * lazy dual-preset lightmaps, and emissive tuning.
 */
export function createMaterialEffects({ scene, sunLight, textureLoader = null }) {
  const originalMaterials = new Map();
  const emissiveMaterials = [];
  const threeWaterObjects = [];
  const fastWaterMaterials = [];
  const glassMaterialCache = new Map();
  const wetStoneMaterialCache = new Map();
  const foliageSystem = createFoliageSystem({ scene, sunLight });
  const lightmapSystem = createLightmapSystem({ textureLoader });
  const hearth = createHearthSystem();
  let onsenUpdater = null;

  const loader = textureLoader || new THREE.TextureLoader();
  const waterNormalTex = loader.load('/textures/waternormals.webp', (tex) => {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    fastWaterMaterials.forEach(({ mat }) => {
      if (!mat.normalMap) return;
      mat.normalMap.image = tex.image;
      mat.normalMap.needsUpdate = mat.needsUpdate = true;
    });
  });

  const tmpBox = new THREE.Box3();
  const tmpSize = new THREE.Vector3();
  const tmpCenter = new THREE.Vector3();
  const tmpSunDir = new THREE.Vector3();

  function setupWaterMesh(mesh) {
    mesh.updateMatrixWorld(true);
    tmpBox.setFromObject(mesh);
    tmpBox.getSize(tmpSize);
    tmpBox.getCenter(tmpCenter);

    if (mesh.name === NODE_NAMES.naturalWater) {
      const water = createNaturalLakeWater({ size: tmpSize, center: tmpCenter, waterNormalTex, sunLight });
      scene.add(water);
      threeWaterObjects.push(water);
      mesh.visible = false;
      return;
    }

    const entry = createOpticalWaterMaterial({
      meshName: mesh.name,
      size: tmpSize,
      center: tmpCenter,
      waterNormalTex,
    });
    if (entry.isArtLake) {
      entry.fixedColor = JIANGNAN_DEFAULTS.artLakeColor;
      entry.mat.color.setHex(JIANGNAN_DEFAULTS.artLakeColor);
    }
    mesh.material = entry.mat;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.userData.cannotReceiveAO = true;
    fastWaterMaterials.push(entry);
    originalMaterials.set(mesh, { mat: entry.mat, isGlass: false, isWater: true });
  }

  function registerMeshMaterial(mesh) {
    const mat = mesh.material;
    const matName = mat?.name || '';
    if (mat?.isShaderMaterial && mat.userData?.isFlame) {
      mesh.castShadow = mesh.receiveShadow = false;
      originalMaterials.set(mesh, { mat, isGlass: false, isWater: false, isFoliageCard: false });
      return { isGlass: false, isWater: false };
    }
    const isGlass = matName.includes('Glass') || Boolean(mat?.transparent && mat.opacity < 0.55);
    const isFoliageCard = matName.includes('Foliage');
    const isWater =
      (mesh.name.startsWith('Water_') || matName.includes('Water')) &&
      !matName.includes('Foam') &&
      !hasAny(mesh.name, NON_WATER_TOKENS);

    if (isWater) {
      setupWaterMesh(mesh);
      return { isGlass: false, isWater: true };
    }

    mesh.castShadow = mesh.receiveShadow = !isGlass;
    if (isGlass && mat) {
      const phys = upgradePhysicalGlass(mat, glassMaterialCache);
      if (mesh.name === 'Carport_GlassTop') {
        const smoked = phys.clone();
        smoked.name = 'CarportSmokedGlass';
        smoked.color.set(JIANGNAN_DEFAULTS.carportGlass.color);
        smoked.opacity = JIANGNAN_DEFAULTS.carportGlass.opacity;
        smoked.roughness = JIANGNAN_DEFAULTS.carportGlass.roughness;
        mesh.material = smoked;
      } else {
        mesh.material = phys;
      }
    } else if (isFoliageCard && mat) {
      Object.assign(mat, { alphaTest: 0.42, transparent: false, depthWrite: true, side: THREE.DoubleSide, roughness: 0.76, metalness: 0.0 });
      applySurfaceEnhancements(mat, { enableHeightFog: true });
      foliageSystem.registerFoliageMaterial(mat);
    } else if (mat) {
      const isEmissive = Boolean(mat.emissive && mat.emissive.getHex() !== 0);
      const atlasId = !isEmissive ? lightmapSystem.resolveMeshLightmapAtlas(mesh) : '';
      if (atlasId) {
        mesh.material = lightmapSystem.getAtlasMaterial(mat, atlasId);
      }
      applyWetStoneCoping(mesh, wetStoneMaterialCache);
      const activeMat = mesh.material;
      if (activeMat.name?.includes('WarmLanternGlow')) {
        activeMat.color?.set(JIANGNAN_DEFAULTS.lampColor);
        activeMat.emissive?.set(JIANGNAN_DEFAULTS.lampColor);
      } else if (activeMat.name?.includes('WarmCoveGlow')) {
        activeMat.color?.set(JIANGNAN_DEFAULTS.coveColor);
        activeMat.emissive?.set(JIANGNAN_DEFAULTS.coveColor);
      }
      if (activeMat.emissive && activeMat.emissive.getHex() !== 0) emissiveMaterials.push(activeMat);
      applySurfaceEnhancements(activeMat, { enableHeightFog: true });
      applySurfaceMicroDetail(activeMat, { hasLightmap: Boolean(atlasId) });
      if (atlasId) lightmapSystem.attachLightmapShader(activeMat, atlasId);
      if (isFabricMaterial(activeMat)) applyFabricTriplanarNormal(activeMat);
    }

    applySpringBotany(mesh, mesh.material);
    originalMaterials.set(mesh, { mat: mesh.material, isGlass, isWater: false, isFoliageCard });
    return { isGlass, isWater: false };
  }

  function applyAtmosphereMaterials(atmoCfg) {
    if (!atmoCfg) return;
    foliageSystem.applyAtmosphere(atmoCfg);
    lightmapSystem.applyAtmosphere(atmoCfg);

    emissiveMaterials.forEach((mat) => {
      const name = mat.name || '';
      mat.emissiveIntensity = name.includes('Fireplace') ? atmoCfg.fireEmissive
        : name.includes('EVCharger') ? 2.4 : atmoCfg.lampEmissive;
    });
    hearth.applyFireIntensity(atmoCfg.fireEmissive);

    tmpSunDir.copy(sunLight.position).normalize();
    threeWaterObjects.forEach((w) => {
      const u = w.material?.uniforms;
      if (!u) return;
      u.sunDirection.value.copy(tmpSunDir);
      u.sunColor.value.set(atmoCfg.sunColor);
      u.waterColor.value.setHex(w.userData?.fixedColor ?? atmoCfg.waterColor);
    });
    fastWaterMaterials.forEach((fw) => {
      if (!fw.fixedColor) fw.mat.color.setHex(atmoCfg.fastWaterColor ?? fw.defaultColor);
      if (fw.uniforms?.uSunColor && atmoCfg.sunColor) {
        fw.uniforms.uSunColor.value.set(atmoCfg.sunColor);
      }
    });
  }

  function updateWater(dt, prefersReducedMotion) {
    foliageSystem.update(dt, prefersReducedMotion);
    hearth.update(dt, prefersReducedMotion);
    onsenUpdater?.(dt, prefersReducedMotion);
    if (prefersReducedMotion) return;
    for (let i = 0; i < threeWaterObjects.length; i++) {
      const time = threeWaterObjects[i].material?.uniforms?.time;
      if (time) time.value += dt * 0.55;
    }
    for (let i = 0; i < fastWaterMaterials.length; i++) {
      const fw = fastWaterMaterials[i];
      if (fw.uniforms?.uWaterTime) fw.uniforms.uWaterTime.value += dt;
      if (!fw.mat.normalMap) continue;
      fw.mat.normalMap.offset.x = (fw.mat.normalMap.offset.x + dt * fw.speedX) % 1.0;
      fw.mat.normalMap.offset.y = (fw.mat.normalMap.offset.y + dt * fw.speedY) % 1.0;
    }
  }

  function decorateScene(ctx) {
    const res = decorateLivingScene({ ...ctx, scene });
    onsenUpdater = res.onsenUpdater || null;
    return res.report;
  }

  return {
    originalMaterials,
    foliageSystem,
    lightmapSystem,
    hearth,
    registerMeshMaterial,
    decorateMesh: (mesh) => decorateLivingMesh(mesh, hearth),
    decorateScene,
    setCutawayState: lightmapSystem.setCutawayState,
    loadLightmaps: (preset = 'day') => lightmapSystem.loadPreset(preset),
    applyAtmosphereMaterials,
    updateWater,
  };
}
