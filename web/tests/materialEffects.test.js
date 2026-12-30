import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createMaterialEffects } from '../src/scene/materialEffects.js';
import { composeAtmosphere } from '../src/config/atmosphereConfig.js';
import { ESTATE_STYLES } from '../src/config/colorPalettes.js';

function makeMockTextureLoader() {
  return {
    load(_url, onLoad) {
      const tex = new THREE.Texture();
      tex.image = { width: 4, height: 4 };
      if (onLoad) onLoad(tex);
      return tex;
    },
  };
}

test('materialEffects classifies materials, toggles clay/snow/seasons, and applies bright style palettes', () => {
  const scene = new THREE.Scene();
  const sunLight = new THREE.DirectionalLight('#ffffff', 2.0);
  sunLight.position.set(10, 20, 10);

  const fx = createMaterialEffects({
    scene,
    sunLight,
    textureLoader: makeMockTextureLoader(),
  });

  const roofMesh = new THREE.Mesh(
    new THREE.BoxGeometry(2, 0.2, 2),
    new THREE.MeshStandardMaterial({ name: 'Mat_RoofMetal', color: 0x30363f })
  );
  const glassMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1, 2, 0.05),
    new THREE.MeshStandardMaterial({ name: 'Mat_Glass', transparent: true, opacity: 0.4 })
  );
  const lakeMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(4, 4),
    new THREE.MeshStandardMaterial({ name: 'Mat_ArtificialWater' })
  );
  lakeMesh.name = 'Water_Artificial';

  const rInfo = fx.registerMeshMaterial(roofMesh);
  const gInfo = fx.registerMeshMaterial(glassMesh);
  const wInfo = fx.registerMeshMaterial(lakeMesh);

  assert.deepEqual(rInfo, { isGlass: false, isWater: false });
  assert.deepEqual(gInfo, { isGlass: true, isWater: false });
  assert.deepEqual(wInfo, { isGlass: false, isWater: true });
  assert.equal(glassMesh.castShadow, false);

  const origRoofRoughness = roofMesh.material.roughness;
  const origRoofHex = roofMesh.material.color.getHex();
  const springRain = composeAtmosphere({ season: 'spring', weather: 'rain', timeOfDay: 'afternoon' });
  const winterSnow = composeAtmosphere({ season: 'winter', weather: 'snow', timeOfDay: 'afternoon' });
  const springClear = composeAtmosphere({ season: 'spring', weather: 'clear', timeOfDay: 'afternoon' });
  const summerClear = composeAtmosphere({ season: 'summer', weather: 'clear', timeOfDay: 'afternoon' });

  fx.applyAtmosphereMaterials(springRain, false);
  assert.ok(roofMesh.material.roughness < origRoofRoughness);

  fx.applyAtmosphereMaterials(winterSnow, false);
  assert.equal(roofMesh.material.roughness, origRoofRoughness);
  assert.notEqual(roofMesh.material.color.getHex(), origRoofHex);

  fx.setClayMode(true, winterSnow);
  assert.notEqual(roofMesh.material.name, 'Mat_RoofMetal');
  assert.equal(glassMesh.material.name, 'Mat_Glass');

  fx.setClayMode(false, springClear);
  fx.applyAtmosphereMaterials(springClear, false);
  assert.equal(roofMesh.material.name, 'Mat_RoofMetal');
  assert.equal(roofMesh.material.color.getHex(), origRoofHex);

  const offsetBefore = lakeMesh.material.normalMap.offset.x;
  fx.updateWater(0.5, false);
  assert.ok(lakeMesh.material.normalMap.offset.x > offsetBefore);

  // Seasonal botany transitions: cherry blossom -> summer broadleaf -> winter bare
  const blossomTex = new THREE.Texture();
  const broadleafTex = new THREE.Texture();
  const cherryCanopyMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshStandardMaterial({ name: 'FoliageCherryBlossom', map: blossomTex })
  );
  const camphorMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshStandardMaterial({ name: 'FoliageCamphor', map: broadleafTex })
  );
  const lotusMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshStandardMaterial({ name: 'LotusPink' })
  );
  [cherryCanopyMesh, camphorMesh, lotusMesh].forEach((m) => fx.registerMeshMaterial(m));

  fx.applyAtmosphereMaterials(springClear, false);
  assert.equal(cherryCanopyMesh.visible, true);
  assert.equal(cherryCanopyMesh.material.map, blossomTex);
  assert.equal(lotusMesh.visible, false);

  fx.applyAtmosphereMaterials(summerClear, false);
  assert.equal(cherryCanopyMesh.visible, true);
  assert.equal(cherryCanopyMesh.material.map, broadleafTex);
  assert.equal(lotusMesh.visible, true);

  fx.applyAtmosphereMaterials(winterSnow, false);
  assert.equal(cherryCanopyMesh.visible, false);
  assert.equal(camphorMesh.visible, true);
  assert.equal(lotusMesh.visible, false);

  // Clay mode preserves foliage alpha-cutout maps & alphaTest, then restores originals cleanly
  const origCamphorMat = camphorMesh.material;
  fx.setClayMode(true, springClear);
  assert.notEqual(camphorMesh.material, origCamphorMat);
  assert.equal(camphorMesh.material.map, broadleafTex);
  assert.ok(camphorMesh.material.alphaTest > 0);
  fx.setClayMode(false, springClear);
  assert.equal(camphorMesh.material, origCamphorMat);

  // Style switching: Nordic uses teak wall map, Modern uses granite deck map, Tuscan uses red_tile roof map
  const slateTex = new THREE.Texture();
  const pavTex = new THREE.Texture();
  const plasterTex = new THREE.Texture();
  const teakTex = new THREE.Texture();
  const graniteTex = new THREE.Texture();

  const plasterMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ name: 'PlasterWhite', map: plasterTex })
  );
  const deckMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ name: 'WoodTeakDeck', map: teakTex })
  );
  const graniteMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ name: 'PlinthGranite', map: graniteTex })
  );
  const standingRoofMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ name: 'RoofMetalStandingSeam' })
  );
  const slateMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ name: 'RoofSlateTile', map: slateTex })
  );
  const pavMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ name: 'PavilionRedTile', map: pavTex })
  );
  const lampMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.2, 0.2, 0.2),
    new THREE.MeshStandardMaterial({ name: 'WarmLanternGlow', color: 0xffb86c, emissive: 0xffb86c })
  );
  const carportGlass = new THREE.Mesh(
    new THREE.BoxGeometry(2, 0.05, 2),
    glassMesh.material
  );
  carportGlass.name = 'Carport_GlassTop';

  [plasterMesh, deckMesh, graniteMesh, standingRoofMesh, slateMesh, pavMesh, lampMesh, carportGlass]
    .forEach((m) => fx.registerMeshMaterial(m));
  assert.notEqual(carportGlass.material, glassMesh.material);

  fx.applyColorPalette('nordic', springClear, false);
  assert.equal(plasterMesh.material.map, teakTex);
  assert.equal(deckMesh.material.map, teakTex);
  assert.equal(standingRoofMesh.material.map, null);
  assert.equal(pavMesh.material.map, slateTex);

  fx.applyColorPalette('tuscan', springClear, false);
  assert.equal(plasterMesh.material.map, plasterTex);
  assert.equal(standingRoofMesh.material.map, pavTex);
  assert.equal(pavMesh.material.map, pavTex);
  assert.equal(carportGlass.material.color.getHexString(), ESTATE_STYLES.tuscan.carportGlass.color.slice(1));
  assert.equal(lakeMesh.material.color.getHex(), ESTATE_STYLES.tuscan.artLakeColor);

  fx.applyColorPalette('modern', winterSnow, false);
  assert.equal(plasterMesh.material.map, plasterTex);
  assert.equal(deckMesh.material.map, graniteTex);
  assert.equal(lampMesh.material.emissive.getHexString(), ESTATE_STYLES.modern.lampColor.slice(1));
  assert.notEqual(pavMesh.material.color.getHexString(), ESTATE_STYLES.modern.materials.PavilionRedTile.color.slice(1));
  fx.applyAtmosphereMaterials(springClear, false);
  assert.equal(pavMesh.material.color.getHexString(), ESTATE_STYLES.modern.materials.PavilionRedTile.color.slice(1));
});

test('stone & marble materials track palette color and roughness across style switches', () => {
  const scene = new THREE.Scene();
  const sunLight = new THREE.DirectionalLight('#ffffff', 2.0);
  const fx = createMaterialEffects({
    scene,
    sunLight,
    textureLoader: makeMockTextureLoader(),
  });
  const clearSpring = composeAtmosphere({ season: 'spring', weather: 'clear', timeOfDay: 'afternoon' });

  const graniteTex = new THREE.Texture();
  const marbleTex = new THREE.Texture();
  const makeStone = (name, map) => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ name, map })
    );
    fx.registerMeshMaterial(mesh);
    return mesh;
  };
  const stoneMeshes = {
    TravertineStone: makeStone('TravertineStone', graniteTex),
    MarbleWhite: makeStone('MarbleWhite', marbleTex),
    TileBathGrey: makeStone('TileBathGrey', graniteTex),
    PlinthGranite: makeStone('PlinthGranite', graniteTex),
    ZenRakedGravel: makeStone('ZenRakedGravel', graniteTex),
  };
  const stoneKeys = Object.keys(stoneMeshes);
  const styles = ['jiangnan', 'nordic', 'tuscan', 'modern'];
  // Sunfall S4: jiangnan is the GLB-base style (no overrides); the others must define every slot.
  const baseState = Object.fromEntries(stoneKeys.map((key) => [key, {
    color: stoneMeshes[key].material.color.getHexString(),
    roughness: stoneMeshes[key].material.roughness,
  }]));
  assert.deepEqual(ESTATE_STYLES.jiangnan.materials, {}, 'jiangnan must not override GLB materials');
  for (const style of styles.filter((s) => s !== 'jiangnan')) {
    for (const key of stoneKeys) {
      const spec = ESTATE_STYLES[style].materials[key];
      assert.ok(spec, `${style} palette is missing ${key}`);
      assert.match(spec.color, /^#[0-9a-f]{6}$/i, `${style}.${key} color must be a 6-digit hex`);
      assert.equal(typeof spec.roughness, 'number', `${style}.${key} must define roughness`);
    }
  }

  const seenColors = new Map();
  for (const style of styles) {
    fx.applyColorPalette(style, clearSpring, false);
    for (const key of stoneKeys) {
      const spec = ESTATE_STYLES[style].materials[key];
      const expColor = spec ? spec.color.slice(1) : baseState[key].color;
      const expRoughness = spec ? spec.roughness : baseState[key].roughness;
      const mat = stoneMeshes[key].material;
      assert.equal(mat.color.getHexString(), expColor, `${key} color after switching to ${style}`);
      assert.equal(mat.roughness, expRoughness, `${key} roughness after switching to ${style}`);
      // Stone maps are never swapped by style (only plaster/deck/paver/roof/pavilion swap maps).
      assert.equal(mat.map, key === 'MarbleWhite' ? marbleTex : graniteTex, `${key} map must persist`);
    }
    const palette = stoneKeys.map((key) => stoneMeshes[key].material.color.getHexString()).join(',');
    if (seenColors.has(palette)) {
      assert.fail(`${style} leaves stone colors identical to ${seenColors.get(palette)}`);
    }
    seenColors.set(palette, style);
  }

  // Rain re-wets tracked stone from the *current* style's roughness, not a stale one.
  const rain = composeAtmosphere({ season: 'spring', weather: 'rain', timeOfDay: 'afternoon' });
  fx.applyColorPalette('tuscan', rain, false);
  const wetTravertine = stoneMeshes.TravertineStone.material.roughness;
  assert.ok(wetTravertine < ESTATE_STYLES.tuscan.materials.TravertineStone.roughness);
  fx.applyAtmosphereMaterials(clearSpring, false);
  assert.equal(stoneMeshes.TravertineStone.material.roughness, ESTATE_STYLES.tuscan.materials.TravertineStone.roughness);
});

test('entry/courtyard pavers swap stone_path vs granite maps per style while asphalt & boulder recolor', () => {
  const scene = new THREE.Scene();
  const sunLight = new THREE.DirectionalLight('#ffffff', 2.0);
  const fx = createMaterialEffects({
    scene,
    sunLight,
    textureLoader: makeMockTextureLoader(),
  });
  const clearSpring = composeAtmosphere({ season: 'spring', weather: 'clear', timeOfDay: 'afternoon' });

  const stonePathTex = new THREE.Texture();
  const graniteTex = new THREE.Texture();
  const makeMesh = (name, map) => {
    const mat = new THREE.MeshStandardMaterial({ name });
    if (map) mat.map = map;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
    fx.registerMeshMaterial(mesh);
    return mesh;
  };
  const paverMesh = makeMesh('BluestonePaver', stonePathTex);
  const plinthMesh = makeMesh('PlinthGranite', graniteTex);
  const drivewayKeys = {
    BluestonePaver: paverMesh,
    AsphaltRoad: makeMesh('AsphaltRoad'),
    BoulderRock: makeMesh('BoulderRock'),
  };
  const asphaltMesh = drivewayKeys.AsphaltRoad;
  const styles = Object.keys(ESTATE_STYLES);
  const baseDriveway = Object.fromEntries(Object.entries(drivewayKeys).map(([key, mesh]) => [key, {
    color: mesh.material.color.getHexString(),
    roughness: mesh.material.roughness,
  }]));

  // Overriding styles must define the driveway material slots and a registered paverMapSource;
  // jiangnan (GLB base) deliberately defines neither.
  const sources = new Set();
  for (const style of styles.filter((s) => s !== 'jiangnan')) {
    const cfg = ESTATE_STYLES[style];
    assert.ok(['stone_path', 'granite'].includes(cfg.paverMapSource), `${style}.paverMapSource must be a bundle slot`);
    sources.add(cfg.paverMapSource);
    for (const key of Object.keys(drivewayKeys)) {
      const spec = cfg.materials[key];
      assert.ok(spec, `${style} palette is missing ${key}`);
      assert.match(spec.color, /^#[0-9a-f]{6}$/i, `${style}.${key} color must be a 6-digit hex`);
    }
    assert.equal(typeof cfg.materials.BluestonePaver.roughness, 'number', `${style}.BluestonePaver must define roughness`);
    assert.equal(typeof cfg.materials.AsphaltRoad.roughness, 'number', `${style}.AsphaltRoad must define roughness`);
  }
  assert.equal(sources.size, 2, 'paverMapSource must span both stone_path and granite');
  assert.equal(ESTATE_STYLES.jiangnan.paverMapSource, undefined, 'jiangnan must not swap GLB maps');

  // Paver texture: jiangnan restores the GLB map (stone_path here), nordic/modern swap granite, tuscan stone_path.
  fx.applyColorPalette('jiangnan', clearSpring, false);
  assert.equal(paverMesh.material.map, stonePathTex);
  fx.applyColorPalette('nordic', clearSpring, false);
  assert.equal(paverMesh.material.map, graniteTex);
  fx.applyColorPalette('tuscan', clearSpring, false);
  assert.equal(paverMesh.material.map, stonePathTex);
  fx.applyColorPalette('modern', clearSpring, false);
  assert.equal(paverMesh.material.map, graniteTex);
  fx.applyColorPalette('jiangnan', clearSpring, false);
  assert.equal(paverMesh.material.map, stonePathTex, 'switching back to jiangnan must restore the GLB paver map');
  // PlinthGranite keeps its own granite map; it is only the *source* of the granite bundle.
  assert.equal(plinthMesh.material.map, graniteTex);

  // Color & roughness land on every driveway material; paver/asphalt tints are distinct per style.
  const seenPaver = new Set();
  const seenAsphalt = new Set();
  for (const style of styles) {
    const mats = ESTATE_STYLES[style].materials;
    fx.applyColorPalette(style, clearSpring, false);
    for (const [key, mesh] of Object.entries(drivewayKeys)) {
      const expColor = mats[key] ? mats[key].color.slice(1) : baseDriveway[key].color;
      assert.equal(mesh.material.color.getHexString(), expColor, `${key} color after switching to ${style}`);
    }
    assert.equal(paverMesh.material.roughness, mats.BluestonePaver ? mats.BluestonePaver.roughness : baseDriveway.BluestonePaver.roughness);
    assert.equal(asphaltMesh.material.roughness, mats.AsphaltRoad ? mats.AsphaltRoad.roughness : baseDriveway.AsphaltRoad.roughness);
    seenPaver.add(paverMesh.material.color.getHexString());
    seenAsphalt.add(asphaltMesh.material.color.getHexString());
  }
  assert.equal(seenPaver.size, styles.length, 'BluestonePaver must be unmistakably distinct in every style');
  assert.equal(seenAsphalt.size, styles.length, 'AsphaltRoad must be distinct in every style');

  // Asphalt (name contains 'Road') re-wets in rain and dries back to the *current* style's roughness.
  const rain = composeAtmosphere({ season: 'spring', weather: 'rain', timeOfDay: 'afternoon' });
  fx.applyColorPalette('modern', rain, false);
  assert.ok(asphaltMesh.material.roughness < ESTATE_STYLES.modern.materials.AsphaltRoad.roughness);
  fx.applyAtmosphereMaterials(clearSpring, false);
  assert.equal(asphaltMesh.material.roughness, ESTATE_STYLES.modern.materials.AsphaltRoad.roughness);
});

test('style-specific trims track palette properties and nordic/modern stay distinct and anti-glare', () => {
  const scene = new THREE.Scene();
  const sunLight = new THREE.DirectionalLight('#ffffff', 2.0);
  const fx = createMaterialEffects({
    scene,
    sunLight,
    textureLoader: makeMockTextureLoader(),
  });
  const clearSpring = composeAtmosphere({ season: 'spring', weather: 'clear', timeOfDay: 'afternoon' });

  const makeMatMesh = (name, props = {}) => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ name, ...props })
    );
    fx.registerMeshMaterial(mesh);
    return mesh;
  };

  const nordicTrimMesh = makeMatMesh('NordicCreamTrim', { color: 0xf0e8d9, roughness: 0.46, metalness: 0.0 });
  const champagneMesh = makeMatMesh('ChampagneMetal', { color: 0xd1bd99, roughness: 0.25, metalness: 0.78 });
  const ridgeMesh = makeMatMesh('RoofRidgeDark', { color: 0x82909e, roughness: 0.72 });

  // 1. NordicCreamTrim updates color, roughness, and metalness on 'nordic'
  fx.applyColorPalette('nordic', clearSpring, false);
  const nordicTrimSpec = ESTATE_STYLES.nordic.materials.NordicCreamTrim;
  assert.equal(nordicTrimMesh.material.color.getHexString(), nordicTrimSpec.color.slice(1));
  assert.equal(nordicTrimMesh.material.roughness, nordicTrimSpec.roughness);
  assert.equal(nordicTrimMesh.material.metalness, nordicTrimSpec.metalness);
  assert.equal(ridgeMesh.material.roughness, ESTATE_STYLES.nordic.materials.RoofRidgeDark.roughness);

  // 2. ChampagneMetal updates color, roughness, and metalness on 'modern'
  fx.applyColorPalette('modern', clearSpring, false);
  const modernMetalSpec = ESTATE_STYLES.modern.materials.ChampagneMetal;
  assert.equal(champagneMesh.material.color.getHexString(), modernMetalSpec.color.slice(1));
  assert.equal(champagneMesh.material.roughness, modernMetalSpec.roughness);
  assert.equal(champagneMesh.material.metalness, modernMetalSpec.metalness);
  assert.equal(ridgeMesh.material.roughness, ESTATE_STYLES.modern.materials.RoofRidgeDark.roughness);

  // 3. RoofRidgeDark restores GLB roughness on jiangnan (base style) and style roughness on tuscan
  fx.applyColorPalette('jiangnan', clearSpring, false);
  assert.equal(ridgeMesh.material.roughness, 0.72, 'jiangnan must restore the GLB-origin roughness');
  assert.equal(ridgeMesh.material.color.getHexString(), '82909e', 'jiangnan must restore the GLB-origin color');
  fx.applyColorPalette('tuscan', clearSpring, false);
  assert.equal(ridgeMesh.material.roughness, ESTATE_STYLES.tuscan.materials.RoofRidgeDark.roughness);

  // 4. Separation & anti-glare assertions between nordic and modern
  for (const key of ['PlasterWhite', 'DarkBronzeFrame', 'WoodTeakDeck', 'BluestonePaver', 'RoofRidgeDark']) {
    assert.notEqual(
      ESTATE_STYLES.nordic.materials[key].color,
      ESTATE_STYLES.modern.materials[key].color,
      `nordic and modern must differ in ${key}`
    );
  }

  const assertNoBrightChannel = (hex, label) => {
    const clean = hex.replace('#', '');
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    assert.ok(r <= 0xc0 && g <= 0xc0 && b <= 0xc0, `${label} (${hex}) exceeds anti-glare cap 0xc0`);
  };

  for (const [styleKey, matKey] of [
    ['nordic', 'BluestonePaver'],
    ['nordic', 'TravertineStone'],
    ['modern', 'BluestonePaver'],
    ['modern', 'TravertineStone'],
    ['modern', 'WoodTeakDeck'],
    ['modern', 'RoofRidgeDark'],
    ['modern', 'PlasterWhite'],
  ]) {
    assertNoBrightChannel(ESTATE_STYLES[styleKey].materials[matKey].color, `${styleKey}.${matKey}`);
  }
});
