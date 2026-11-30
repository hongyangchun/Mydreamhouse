import { SEASON_BOTANY } from '../config/atmosphereConfig.js';

const BOTANY_MATCHERS = [
  ['cherryBlossom', (n) => n.includes('FoliageCherryBlossom') || n.includes('FoliageCherryDeep')],
  ['cherryPetals', (n) => n.includes('CherryPetalPink')],
  ['wisteriaBlossom', (n) => n.includes('FoliageWisteriaBlossom') || n.includes('FoliageWisteriaDeep')],
  ['wisteriaLeaf', (n) => n.includes('FoliageWisteriaLeaf')],
  ['lotusPink', (n) => n.includes('LotusPink')],
  ['lotusPad', (n) => n.includes('LotusPad')],
  ['reedStalk', (n) => n.includes('ReedStalk')],
  ['foliageMaple', (n) => n.includes('FoliageMaple') || n.includes('LeafMapleRed')],
  ['foliageBirch', (n) => n.includes('FoliageBirch')],
  ['foliageZelkova', (n) => n.includes('FoliageZelkova')],
  ['grassLawn', (n) => n.includes('GrassLawn')],
  ['grassWild', (n) => n.includes('GrassWild')],
  ['mossVelvet', (n) => n.includes('MossVelvet')],
  [
    'evergreenCard',
    (n) => n.includes('FoliageCamphor') || n.includes('FoliagePine') || n.includes('FoliageBamboo'),
  ],
  [
    'evergreenSolid',
    (n) =>
      n.includes('BambooStalk') ||
      n.includes('LeafDeepGreen') ||
      n.includes('LeafMidGreen') ||
      n.includes('LeafBrightGreen') ||
      n.includes('LeafPine'),
  ],
];

export function classifyBotanyMaterial(matName = '') {
  for (const [category, matchFn] of BOTANY_MATCHERS) {
    if (matchFn(matName)) return category;
  }
  return null;
}

/**
 * Dynamically synchronizes tree blossoms, foliage colors, lotus/wisteria blooming states,
 * and winter bare-branch deciduous visibility across static/batched meshes.
 */
export function createSeasonalBotany({ originalMaterials, snowTintMaterials }) {
  const matsByCategory = new Map();
  const blossomOriginalMaps = new Map();
  let broadleafCardMap = null;

  function registerBotanyMaterial(mat) {
    if (!mat || !mat.name) return;
    if (mat.name.includes('FoliageCamphor') && mat.map && !broadleafCardMap) {
      broadleafCardMap = mat.map;
    }
    const category = classifyBotanyMaterial(mat.name);
    if (!category) return;
    if (!matsByCategory.has(category)) matsByCategory.set(category, new Set());
    matsByCategory.get(category).add(mat);
    if (category === 'cherryBlossom' && mat.map && !blossomOriginalMaps.has(mat)) {
      blossomOriginalMaps.set(mat, mat.map);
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
          if (snowTintMaterials.has(mat)) {
            snowTintMaterials.get(mat).copy(mat.color);
          }
        }
        if (category === 'cherryBlossom') {
          const origMap = blossomOriginalMaps.get(mat) || null;
          const nextMap = rule.mapMode === 'broadleaf' && broadleafCardMap ? broadleafCardMap : origMap;
          if (nextMap && mat.map !== nextMap) {
            mat.map = nextMap;
            mat.needsUpdate = true;
          }
        }
      });
    }

    originalMaterials.forEach((info, mesh) => {
      const cat = classifyBotanyMaterial(info.mat?.name || '');
      if (!cat) return;
      const rule = cfg[cat];
      if (rule && typeof rule.visible === 'boolean') {
        mesh.visible = rule.visible;
      }
    });
  }

  return {
    registerBotanyMaterial,
    applySeason,
  };
}
