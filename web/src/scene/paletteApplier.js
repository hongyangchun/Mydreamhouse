import { ESTATE_STYLES } from '../config/colorPalettes.js';

const BASE_MAT_KEYS = Array.from(
  new Set(Object.values(ESTATE_STYLES).flatMap((cfg) => Object.keys(cfg.materials)))
);

function captureBundle(mat) {
  return {
    map: mat.map || null,
    normalMap: mat.normalMap || null,
    roughnessMap: mat.roughnessMap || null,
  };
}

function applyBundle(mat, bundle) {
  if (!bundle) return;
  let dirty = false;
  if (mat.map !== bundle.map) {
    mat.map = bundle.map;
    dirty = true;
  }
  if (mat.normalMap !== bundle.normalMap) {
    mat.normalMap = bundle.normalMap;
    dirty = true;
  }
  if (mat.roughnessMap !== bundle.roughnessMap) {
    mat.roughnessMap = bundle.roughnessMap;
    dirty = true;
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
  const mapBundles = new Map([['none', { map: null, normalMap: null, roughnessMap: null }]]);

  function registerReferenceBundle(mat) {
    const name = mat.name || '';
    const slotMap = [
      ['PlasterWhite', 'plaster'],
      ['WoodWalnut', 'wood_dark'],
      ['WoodTeakDeck', 'teak'],
      ['PlinthGranite', 'granite'],
      ['RoofSlateTile', 'slate'],
      ['PavilionRedTile', 'red_tile'],
      ['BluestonePaver', 'stone_path'],
    ];
    for (const [token, slot] of slotMap) {
      if (name.includes(token) && mat.map && !mapBundles.has(slot)) {
        mapBundles.set(slot, captureBundle(mat));
      }
    }
  }

  function registerPaletteMaterial(mesh, mat, isGlass) {
    if (!mat) return;
    if (isGlass && mesh.name === 'Carport_GlassTop') {
      const cloned = mat.clone();
      cloned.name = 'CarportSmokedGlass';
      cloned.transparent = true;
      cloned.depthWrite = false;
      mesh.material = cloned;
      carportGlassMaterials.push(cloned);
      return;
    }
    if (isGlass || !mat.name) return;

    if (mat.name.includes('WarmLanternGlow')) {
      lampGlowMaterials.push(mat);
      return;
    }
    if (mat.name.includes('WarmCoveGlow')) {
      coveGlowMaterials.push(mat);
      return;
    }

    registerReferenceBundle(mat);

    for (const key of BASE_MAT_KEYS) {
      if (mat.name === key || mat.name.startsWith(`${key}_`) || mat.name.includes(key)) {
        if (!trackedByMatName.has(key)) trackedByMatName.set(key, new Set());
        trackedByMatName.get(key).add(mat);
      }
    }
  }

  function swapMapsForMaterial(matKey, mat, cfg) {
    if (matKey === 'PlasterWhite') {
      applyBundle(mat, mapBundles.get(cfg.wallMapSource) || mapBundles.get('plaster'));
    } else if (matKey === 'WoodTeakDeck') {
      applyBundle(mat, mapBundles.get(cfg.deckMapSource) || mapBundles.get('teak'));
    } else if (matKey === 'BluestonePaver') {
      // Entry & courtyard paving: stone_path (jiangnan/tuscan) vs granite (nordic/modern).
      applyBundle(mat, mapBundles.get(cfg.paverMapSource) || mapBundles.get('stone_path'));
    } else if (matKey === 'RoofMetalStandingSeam') {
      applyBundle(mat, mapBundles.get(cfg.roofMetalMapSource) || mapBundles.get('none'));
    } else if (matKey === 'PavilionRedTile') {
      const targetSlot = cfg.pavilionUsesSlateMap ? 'slate' : 'red_tile';
      const bundle = mapBundles.get(targetSlot) || mapBundles.get('red_tile') || mapBundles.get('slate');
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
          if (snowTintMaterials.has(mat)) {
            snowTintMaterials.get(mat).copy(mat.color);
          }
        }
        if (typeof spec.roughness === 'number') {
          mat.roughness = spec.roughness;
          if (rainWetMaterials.has(mat)) {
            rainWetMaterials.set(mat, spec.roughness);
          }
        }
        if (typeof spec.metalness === 'number') {
          mat.metalness = spec.metalness;
        }
        swapMapsForMaterial(matKey, mat, cfg);
      });
    }

    lampGlowMaterials.forEach((mat) => {
      if (mat.color) mat.color.set(cfg.lampColor);
      if (mat.emissive) mat.emissive.set(cfg.lampColor);
    });
    coveGlowMaterials.forEach((mat) => {
      if (mat.color) mat.color.set(cfg.coveColor);
      if (mat.emissive) mat.emissive.set(cfg.coveColor);
    });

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

  return {
    registerPaletteMaterial,
    applyPalette,
  };
}
