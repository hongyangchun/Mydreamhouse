import * as THREE from 'three';
import { Water } from 'three/examples/jsm/objects/Water.js';
import { NODE_NAMES } from '../config/sceneContract.js';
import { createPaletteApplier } from './paletteApplier.js';
import { createSeasonalBotany } from './seasonalBotany.js';

const SNOW_TINT_TOKENS = ['Roof', 'Grass', 'Moss', 'Leaf', 'Foliage', 'PavilionRed'];
const SNOW_HEAVY_TOKENS = ['Roof', 'Grass', 'Moss'];
const RAIN_WET_TOKENS = ['Stone', 'Granite', 'Roof', 'Wood', 'Road', 'Plaster', 'Pavilion'];
const NON_WATER_TOKENS = ['Foam', 'Stream', 'Weir'];
const hasAny = (name, tokens) => tokens.some((t) => name.includes(t));

/**
 * Manage PBR material classification, water shaders/normal scrolling,
 * seasonal botany & snow tinting, rain wetness, emissive tuning, and clay override mode.
 */
export function createMaterialEffects({ scene, sunLight, textureLoader = null }) {
  const originalMaterials = new Map();
  const emissiveMaterials = [];
  const threeWaterObjects = [];
  const fastWaterMaterials = [];
  const snowTintMaterials = new Map();
  const rainWetMaterials = new Map();
  const paletteApplier = createPaletteApplier({ snowTintMaterials, rainWetMaterials, fastWaterMaterials });
  const seasonalBotany = createSeasonalBotany({ originalMaterials, snowTintMaterials });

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

  function setupWaterMesh(mesh) {
    mesh.updateMatrixWorld(true);
    tmpBox.setFromObject(mesh);
    tmpBox.getSize(tmpSize);
    tmpBox.getCenter(tmpCenter);

    if (mesh.name === NODE_NAMES.naturalWater) {
      const water = new Water(new THREE.PlaneGeometry(tmpSize.x, tmpSize.z), {
        textureWidth: 512, textureHeight: 512, waterNormals: waterNormalTex,
        sunDirection: sunLight.position.clone().normalize(),
        sunColor: 0xfff5e2, waterColor: 0x0a3c48, distortionScale: 2.6, fog: true,
      });
      if (water.material?.uniforms?.size) water.material.uniforms.size.value = 1.65;
      water.rotation.x = -Math.PI / 2;
      water.position.copy(tmpCenter);
      scene.add(water);
      threeWaterObjects.push(water);
      mesh.visible = false;
      return;
    }

    const isArtLake = mesh.name.includes('Artificial');
    const isMirrorPool = mesh.name.includes('MirrorPool');
    const isFastFlow = mesh.name.includes('Onsen2F_Water') || mesh.name.includes('BambooFountain_Water');
    const fixedColor = isMirrorPool ? 0x06232a
      : mesh.name.includes('Onsen2F_Water') ? 0x0f4c52
        : mesh.name.includes('BambooFountain_Water') ? 0x105560 : null;
    const defaultColor = isArtLake ? 0x136874 : 0x0e4d57;

    const normCopy = waterNormalTex.clone();
    normCopy.wrapS = normCopy.wrapT = THREE.RepeatWrapping;
    normCopy.repeat.set(Math.max(2, tmpSize.x * 0.65), Math.max(2, tmpSize.z * 0.65));
    normCopy.needsUpdate = true;

    const normScale = isMirrorPool ? 0.18 : 0.34;
    const fastMat = new THREE.MeshStandardMaterial({
      color: fixedColor ?? defaultColor,
      roughness: isMirrorPool ? 0.04 : 0.05,
      metalness: 0.14,
      envMapIntensity: 2.0,
      normalMap: normCopy,
      normalScale: new THREE.Vector2(normScale, normScale),
      transparent: true,
      opacity: isMirrorPool ? 0.90 : 0.84,
      side: THREE.DoubleSide,
    });
    mesh.material = fastMat;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    fastWaterMaterials.push({
      mat: fastMat,
      speedX: isFastFlow ? 0.18 : 0.045,
      speedY: isFastFlow ? -0.14 : 0.032,
      fixedColor,
      defaultColor,
      isArtLake,
    });
    originalMaterials.set(mesh, { mat: fastMat, isGlass: false, isWater: true });
  }

  function registerMeshMaterial(mesh) {
    const mat = mesh.material;
    const matName = mat?.name || '';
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
      Object.assign(mat, { transparent: true, opacity: 0.25, roughness: 0.04, metalness: 0.1, envMapIntensity: 1.6, depthWrite: false });
    } else if (isFoliageCard && mat) {
      Object.assign(mat, { alphaTest: 0.42, transparent: false, depthWrite: true, side: THREE.DoubleSide, roughness: 0.80, metalness: 0.0 });
      if (!snowTintMaterials.has(mat)) snowTintMaterials.set(mat, mat.color.clone());
    } else if (mat) {
      if (mat.emissive && mat.emissive.getHex() !== 0) emissiveMaterials.push(mat);
      if (mat.color && hasAny(matName, SNOW_TINT_TOKENS) && !snowTintMaterials.has(mat)) {
        snowTintMaterials.set(mat, mat.color.clone());
      }
      if (typeof mat.roughness === 'number' && hasAny(matName, RAIN_WET_TOKENS) && !rainWetMaterials.has(mat)) {
        rainWetMaterials.set(mat, mat.roughness);
      }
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

    const sunDir = sunLight.position.clone().normalize();
    threeWaterObjects.forEach((w) => {
      const u = w.material?.uniforms;
      if (!u) return;
      u.sunDirection.value.copy(sunDir);
      u.sunColor.value.set(atmoCfg.sunColor);
      u.waterColor.value.setHex(w.userData?.fixedColor ?? atmoCfg.waterColor);
    });
    fastWaterMaterials.forEach((fw) => {
      if (!fw.fixedColor) fw.mat.color.setHex(atmoCfg.fastWaterColor ?? fw.defaultColor);
    });
  }

  function updateWater(dt, prefersReducedMotion) {
    if (prefersReducedMotion) return;
    for (let i = 0; i < threeWaterObjects.length; i++) {
      const time = threeWaterObjects[i].material?.uniforms?.time;
      if (time) time.value += dt * 0.55;
    }
    for (let i = 0; i < fastWaterMaterials.length; i++) {
      const fw = fastWaterMaterials[i];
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

  return { originalMaterials, registerMeshMaterial, setClayMode, applyAtmosphereMaterials, applyColorPalette, updateWater };
}
