import * as THREE from 'three';
import { NODE_NAMES } from '../config/sceneContract.js';
import { createPaletteApplier } from './paletteApplier.js';
import { createSeasonalBotany } from './seasonalBotany.js';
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

const SNOW_TINT_TOKENS = ['Roof', 'Grass', 'Moss', 'Leaf', 'Foliage', 'PavilionRed'];
const SNOW_HEAVY_TOKENS = ['Roof', 'Grass', 'Moss'];
const RAIN_WET_TOKENS = ['Stone', 'Granite', 'Roof', 'Wood', 'Road', 'Plaster', 'Pavilion'];
const NON_WATER_TOKENS = ['Foam', 'Stream', 'Weir'];
const hasAny = (name, tokens) => tokens.some((t) => name.includes(t));

export const ARCH_GLASS_CONFIG = Object.freeze({
  color: '#9eb6be',
  ior: 1.5,
  specularIntensity: 0.22,
  roughness: 0.035,
  metalness: 0.0,
  // Phase 4A: clear low-iron glazing — keeps crisp subtle reflections without adding
  // a bright outdoor-sky milk veil across interior windows (treehouse_study, lakeside_dining).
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
 * world-space macro anti-tiling, wet-stone coping, seasonal botany & snow tinting,
 * rain wetness, emissive tuning, and clay override mode.
 */
export function createMaterialEffects({ scene, sunLight, textureLoader = null }) {
  const originalMaterials = new Map();
  const emissiveMaterials = [];
  const threeWaterObjects = [];
  const fastWaterMaterials = [];
  const snowTintMaterials = new Map();
  const rainWetMaterials = new Map();
  const glassMaterialCache = new Map();
  const wetStoneMaterialCache = new Map();
  const paletteApplier = createPaletteApplier({ snowTintMaterials, rainWetMaterials, fastWaterMaterials });
  const foliageSystem = createFoliageSystem({ scene, sunLight });
  const seasonalBotany = createSeasonalBotany({
    originalMaterials,
    snowTintMaterials,
    onSeasonChange: foliageSystem.applySeasonTranslucency,
  });
  const lightmapSystem = createLightmapSystem({ textureLoader });
  const hearth = createHearthSystem();
  let onsenUpdater = null;

  const clayMaterial = new THREE.MeshStandardMaterial({ color: '#88857f', roughness: 0.92, metalness: 0.0, envMapIntensity: 0.25 });
  const foliageClayCache = new Map();
  function getFoliageClayMaterial(map) {
    if (!map) return clayMaterial;
    if (foliageClayCache.has(map)) return foliageClayCache.get(map);
    const m = new THREE.MeshStandardMaterial({
      color: '#9c9890', map, alphaTest: 0.42, roughness: 0.92, metalness: 0.0, envMapIntensity: 0.25, side: THREE.DoubleSide,
    });
    m.customProgramCacheKey = () => 'clay-alpha-cutout';
    m.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        '#ifdef USE_MAP\nvec4 sampledDiffuseColor = texture2D( map, vMapUv );\ndiffuseColor.a *= sampledDiffuseColor.a;\n#endif'
      );
    };
    foliageClayCache.set(map, m);
    return m;
  }

  const loader = textureLoader || new THREE.TextureLoader();
  const waterNormalTex = loader.load('/textures/waternormals.png', (tex) => {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    fastWaterMaterials.forEach(({ mat }) => {
      if (!mat.normalMap) return;
      mat.normalMap.image = tex.image;
      mat.normalMap.needsUpdate = mat.needsUpdate = true;
    });
  });

  const snowWhite = new THREE.Color('#ebf2f8');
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
      // Sunfall S7 flames: additive shader, no shadows either way (they used to cast hard cone shadows).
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
      mesh.material = upgradePhysicalGlass(mat, glassMaterialCache);
    } else if (isFoliageCard && mat) {
      Object.assign(mat, { alphaTest: 0.42, transparent: false, depthWrite: true, side: THREE.DoubleSide, roughness: 0.76, metalness: 0.0 });
      if (!snowTintMaterials.has(mat)) snowTintMaterials.set(mat, mat.color.clone());
      applySurfaceEnhancements(mat, { enableHeightFog: true });
      foliageSystem.registerFoliageMaterial(mat);
    } else if (mat) {
      const isEmissive = Boolean(mat.emissive && mat.emissive.getHex() !== 0);
      const atlasId = !isEmissive ? lightmapSystem.resolveMeshLightmapAtlas(mesh) : '';
      if (atlasId) {
        mesh.material = lightmapSystem.getAtlasMaterial(mat, atlasId);
      }
      const isWetCoping = applyWetStoneCoping(mesh, wetStoneMaterialCache);
      const activeMat = mesh.material;
      if (activeMat.emissive && activeMat.emissive.getHex() !== 0) emissiveMaterials.push(activeMat);
      if (activeMat.color && hasAny(matName, SNOW_TINT_TOKENS) && !snowTintMaterials.has(activeMat)) {
        snowTintMaterials.set(activeMat, activeMat.color.clone());
      }
      if (!isWetCoping && typeof activeMat.roughness === 'number' && hasAny(matName, RAIN_WET_TOKENS) && !rainWetMaterials.has(activeMat)) {
        rainWetMaterials.set(activeMat, activeMat.roughness);
      }
      applySurfaceEnhancements(activeMat, { enableHeightFog: true });
      applySurfaceMicroDetail(activeMat, { hasLightmap: Boolean(atlasId) });
      if (atlasId) lightmapSystem.attachLightmapShader(activeMat, atlasId);
      // After the atlas clone (Material.copy drops onBeforeCompile): seamless weave on curved cushions.
      if (isFabricMaterial(activeMat)) applyFabricTriplanarNormal(activeMat);
    }

    paletteApplier.registerPaletteMaterial(mesh, mesh.material, isGlass);
    seasonalBotany.registerBotanyMaterial(mesh.material);
    originalMaterials.set(mesh, { mat: mesh.material, isGlass, isWater: false, isFoliageCard });
    return { isGlass, isWater: false };
  }

  function applySnowTint(enableSnow, clayMode) {
    snowTintMaterials.forEach((baseColor, mat) => {
      if (!baseColor || clayMode) return;
      if (enableSnow) {
        mat.color.copy(baseColor).lerp(snowWhite, hasAny(mat.name, SNOW_HEAVY_TOKENS) ? 0.62 : 0.34);
      } else {
        mat.color.copy(baseColor);
      }
    });
  }

  function setClayMode(enabled, activeAtmo) {
    lightmapSystem.setEnabled(!enabled);
    originalMaterials.forEach((info, mesh) => {
      if (info.isGlass || info.isWater) return;
      const isFoliageCard = Boolean(info.isFoliageCard || info.mat?.name?.includes('Foliage'));
      mesh.material = enabled ? (isFoliageCard ? getFoliageClayMaterial(info.mat?.map) : clayMaterial) : info.mat;
    });
    if (!enabled && activeAtmo) applyAtmosphereMaterials(activeAtmo, false);
  }

  function applyAtmosphereMaterials(atmoCfg, clayMode) {
    if (!atmoCfg) return;
    if (atmoCfg.season) seasonalBotany.applySeason(atmoCfg.season);
    foliageSystem.applyAtmosphere(atmoCfg);
    lightmapSystem.applyAtmosphere(atmoCfg);
    lightmapSystem.setEnabled(!clayMode);
    applySnowTint(Boolean(atmoCfg.isSnow), clayMode);

    const isRain = Boolean(atmoCfg.isRain) && !clayMode;
    rainWetMaterials.forEach((baseRough, mat) => {
      mat.roughness = isRain ? Math.max(0.12, baseRough * 0.62) : baseRough;
    });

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

  function applyColorPalette(paletteKey, atmoCfg, clayMode) {
    if (paletteApplier.applyPalette(paletteKey) && atmoCfg) {
      applyAtmosphereMaterials(atmoCfg, clayMode);
    }
  }

  /** Sunfall 2B + Phase 4A: furniture upgrades, understory, props, contact shadows before static batching. */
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
    setClayMode,
    setCutawayState: lightmapSystem.setCutawayState,
    loadLightmaps: lightmapSystem.loadAll,
    applyAtmosphereMaterials,
    applyColorPalette,
    updateWater,
  };
}
