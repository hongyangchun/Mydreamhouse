import { SEASON_BOTANY } from '../config/atmosphereConfig.js';

const BOTANY_TOKENS = [
  ['cherryBlossom', ['FoliageCherryBlossom', 'FoliageCherryDeep']],
  ['cherryPetals', ['CherryPetalPink']],
  ['wisteriaBlossom', ['FoliageWisteriaBlossom', 'FoliageWisteriaDeep']],
  ['wisteriaLeaf', ['FoliageWisteriaLeaf']],
  ['lotusPink', ['LotusPink']],
  ['lotusPad', ['LotusPad']],
  ['reedStalk', ['ReedStalk']],
  ['foliageMaple', ['FoliageMaple', 'LeafMapleRed']],
  ['foliageBirch', ['FoliageBirch']],
  ['foliageZelkova', ['FoliageZelkova']],
  ['grassLawn', ['GrassLawn']],
  ['grassWild', ['GrassWild']],
  ['mossVelvet', ['MossVelvet']],
  ['evergreenCard', ['FoliageCamphor', 'FoliagePine', 'FoliageBamboo']],
  ['evergreenSolid', ['BambooStalk', 'LeafDeepGreen', 'LeafMidGreen', 'LeafBrightGreen', 'LeafPine']],
];

export function classifyBotanyMaterial(matName = '') {
  for (const [category, tokens] of BOTANY_TOKENS) {
    if (tokens.some((tok) => matName.includes(tok))) return category;
  }
  return null;
}

/**
 * Dynamically synchronizes tree blossoms, foliage colors, lotus/wisteria blooming states,
 * and winter bare-branch deciduous visibility across static/batched meshes.
 */
export function createSeasonalBotany({ originalMaterials, snowTintMaterials, onSeasonChange = null }) {
  const matsByCategory = new Map();
  const blossomOriginalMaps = new Map();
  const blossomOriginalNormals = new Map();
  let broadleafCardMap = null;
  let broadleafCardNormal = null;

  function registerBotanyMaterial(mat) {
    if (!mat?.name) return;
    if (mat.name.includes('FoliageCamphor')) {
      if (mat.map && !broadleafCardMap) broadleafCardMap = mat.map;
      if (mat.normalMap && !broadleafCardNormal) broadleafCardNormal = mat.normalMap;
    }
    const category = classifyBotanyMaterial(mat.name);
    if (!category) return;
    if (!matsByCategory.has(category)) matsByCategory.set(category, new Set());
    matsByCategory.get(category).add(mat);
    if (category === 'cherryBlossom') {
      if (mat.map && !blossomOriginalMaps.has(mat)) blossomOriginalMaps.set(mat, mat.map);
      if (mat.normalMap && !blossomOriginalNormals.has(mat)) blossomOriginalNormals.set(mat, mat.normalMap);
    }
  }

  function applySeason(seasonKey) {
    const cfg = SEASON_BOTANY[seasonKey];
    if (!cfg) return;

    for (const [category, rule] of Object.entries(cfg)) {
      const mats = matsByCategory.get(category);
      if (!mats) continue;
      mats.forEach((mat) => {
        if (mat.color && rule.color) {
          mat.color.set(rule.color);
          if (snowTintMaterials.has(mat)) snowTintMaterials.get(mat).copy(mat.color);
        }
        if (category === 'cherryBlossom') {
          const useBroadleaf = rule.mapMode === 'broadleaf';
          const nextMap = useBroadleaf && broadleafCardMap ? broadleafCardMap : blossomOriginalMaps.get(mat) || null;
          const nextNor = useBroadleaf && broadleafCardNormal ? broadleafCardNormal : blossomOriginalNormals.get(mat) || null;
          if (nextMap && mat.map !== nextMap) {
            mat.map = nextMap;
            mat.needsUpdate = true;
          }
          if (nextNor && mat.normalMap !== nextNor) {
            mat.normalMap = nextNor;
            mat.needsUpdate = true;
          }
        }
      });
    }

    originalMaterials.forEach((info, mesh) => {
      const rule = cfg[classifyBotanyMaterial(info.mat?.name || '')];
      if (rule && typeof rule.visible === 'boolean') mesh.visible = rule.visible;
    });
    if (typeof onSeasonChange === 'function') onSeasonChange(seasonKey);
  }

  return { registerBotanyMaterial, applySeason };
}
