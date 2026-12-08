import { ESTATE_STYLES } from '../config/colorPalettes.js';

const BASE_MAT_KEYS = Array.from(new Set(Object.values(ESTATE_STYLES).flatMap((cfg) => Object.keys(cfg.materials))));
const MAP_CHANNELS = ['map', 'normalMap', 'roughnessMap', 'aoMap'];
const REFERENCE_SLOTS = [
  ['PlasterWhite', 'plaster'], ['WoodWalnut', 'wood_dark'], ['WoodTeakDeck', 'teak'],
  ['PlinthGranite', 'granite'], ['RoofSlateTile', 'slate'], ['PavilionRedTile', 'red_tile'],
  ['BluestonePaver', 'stone_path'],
];
const BUNDLE_SWAP_RULES = {
  PlasterWhite: ['wallMapSource', 'plaster'],
  WoodTeakDeck: ['deckMapSource', 'teak'],
  BluestonePaver: ['paverMapSource', 'stone_path'],
  RoofMetalStandingSeam: ['roofMetalMapSource', 'none'],
};

function applyBundle(mat, bundle) {
  if (!bundle) return;
  let dirty = false;
  for (const ch of MAP_CHANNELS) {
    if (mat[ch] !== bundle[ch]) {
      mat[ch] = bundle[ch];
      dirty = true;
    }
  }
  if (dirty) mat.needsUpdate = true;
}

/**
 * Track architectural/interior/landscape glTF materials and apply unified
 * whole-estate style palettes (color, PBR texture-map swap, & Kelvin lamp glow)
 * while preserving snow/rain base values.
 */
export function createPaletteApplier({ snowTintMaterials, rainWetMaterials, fastWaterMaterials }) {
  const trackedByMatName = new Map();
  const carportGlassMaterials = [];
  const lampGlowMaterials = [];
  const coveGlowMaterials = [];
  const mapBundles = new Map([['none', { map: null, normalMap: null, roughnessMap: null, aoMap: null }]]);

  function registerPaletteMaterial(mesh, mat, isGlass) {
    if (!mat) return;
    if (isGlass && mesh.name === 'Carport_GlassTop') {
      const cloned = Object.assign(mat.clone(), { name: 'CarportSmokedGlass', transparent: true, depthWrite: false });
      mesh.material = cloned;
      carportGlassMaterials.push(cloned);
      return;
    }
    if (isGlass || !mat.name) return;

    if (mat.name.includes('WarmLanternGlow')) { lampGlowMaterials.push(mat); return; }
    if (mat.name.includes('WarmCoveGlow')) { coveGlowMaterials.push(mat); return; }

    for (const [token, slot] of REFERENCE_SLOTS) {
      if (mat.name.includes(token) && mat.map && !mapBundles.has(slot)) {
        mapBundles.set(slot, {
          map: mat.map || null,
          normalMap: mat.normalMap || null,
          roughnessMap: mat.roughnessMap || null,
          aoMap: mat.aoMap || null,
        });
      }
    }

    for (const key of BASE_MAT_KEYS) {
      if (mat.name === key || mat.name.startsWith(`${key}_`) || mat.name.includes(key)) {
        if (!trackedByMatName.has(key)) trackedByMatName.set(key, new Set());
        trackedByMatName.get(key).add(mat);
      }
    }
  }

  function swapMapsForMaterial(matKey, mat, cfg) {
    const rule = BUNDLE_SWAP_RULES[matKey];
    if (rule) {
      const [cfgField, fallback] = rule;
      applyBundle(mat, mapBundles.get(cfg[cfgField]) || mapBundles.get(fallback));
    } else if (matKey === 'PavilionRedTile') {
      const bundle = mapBundles.get(cfg.pavilionUsesSlateMap ? 'slate' : 'red_tile') || mapBundles.get('red_tile') || mapBundles.get('slate');
      if (bundle && mat.map !== bundle.map) {
        mat.map = bundle.map;
        mat.needsUpdate = true;
      }
    }
  }

  function applyPalette(styleKey) {
    const cfg = ESTATE_STYLES[styleKey];
    if (!cfg) return false;

    for (const [matKey, spec] of Object.entries(cfg.materials)) {
      const mats = trackedByMatName.get(matKey);
      if (!mats) continue;
      mats.forEach((mat) => {
        if (mat.color && spec.color) {
          mat.color.set(spec.color);
          if (snowTintMaterials.has(mat)) snowTintMaterials.get(mat).copy(mat.color);
        }
        if (typeof spec.roughness === 'number') {
          mat.roughness = spec.roughness;
          if (rainWetMaterials.has(mat)) rainWetMaterials.set(mat, spec.roughness);
        }
        if (typeof spec.metalness === 'number') mat.metalness = spec.metalness;
        swapMapsForMaterial(matKey, mat, cfg);
      });
    }

    const tintGlow = (list, color) => list.forEach((mat) => {
      if (mat.color) mat.color.set(color);
      if (mat.emissive) mat.emissive.set(color);
    });
    tintGlow(lampGlowMaterials, cfg.lampColor);
    tintGlow(coveGlowMaterials, cfg.coveColor);

    carportGlassMaterials.forEach((mat) => {
      mat.color.set(cfg.carportGlass.color);
      mat.opacity = cfg.carportGlass.opacity;
      mat.roughness = cfg.carportGlass.roughness;
      mat.needsUpdate = true;
    });

    fastWaterMaterials.forEach((fw) => {
      if (fw.isArtLake) {
        fw.fixedColor = cfg.artLakeColor;
        fw.mat.color.setHex(cfg.artLakeColor);
      }
    });
    return true;
  }

  return { registerPaletteMaterial, applyPalette };
}
