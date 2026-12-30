import { SUN_POSITIONS } from './sceneContract.js';

/**
 * Composable 3-Axis Environment & Seasonal Botany System (pure JS, zero DOM/Three):
 *   Season (spring | summer | autumn | winter)
 * × Weather (clear | mist | rain | snow)
 * × TimeOfDay (morning | afternoon | sunset | night)
 */
export const DEFAULT_ATMOSPHERE = { season: 'spring', weather: 'clear', timeOfDay: 'afternoon' };

export const SEASONS = {
  spring: { label: '春', fullLabel: '阳春 · 樱绽藤垂', sunElevScale: 1.0, fogWarmth: '#dbe8ee' },
  summer: { label: '夏', fullLabel: '盛夏 · 荷香浓荫', sunElevScale: 1.18, fogWarmth: '#cde3ef' },
  autumn: { label: '秋', fullLabel: '金秋 · 霜枫染林', sunElevScale: 0.86, fogWarmth: '#dfd6c8' },
  winter: { label: '冬', fullLabel: '冬韵 · 寒枝映雪', sunElevScale: 0.72, fogWarmth: '#dbe4ec' },
};

export const WEATHERS = {
  clear: { label: '晴朗', shortLabel: '晴' },
  mist: { label: '薄雾', shortLabel: '雾' },
  rain: { label: '细雨', shortLabel: '雨' },
  snow: { label: '飘雪', shortLabel: '雪' },
};

// Sunfall S2 calibration (Blender Cycles same-pose baseline, renders/sunfall_phase2a/README.md):
// `sunIntensity` / `envIntensity` / `exposure` now mirror the Blender `_LIGHTING_PRESETS`
// (sun W/m2, HDRI strength, view exposure) 1:1 so sunlit exteriors and the sky read the same.
// `hemiIntensity` is a non-physical unoccluded fill; the baked GI lightmap carries interior
// indirect light, so the fill is only a token against pitch-black unlit backsides.
export const TIMES_OF_DAY = {
  morning: {
    label: '清晨', bg: '#cddce8', fogColor: '#d4e0e9', fogDensity: 0.0011,
    sunPos: [...SUN_POSITIONS.morning], sunColor: '#ffe7c4', sunIntensity: 2.6, hemiIntensity: 0.03,
    envIntensity: 1.05, practicalMult: 0.45, exposure: 0.93, bloomStrength: 0.21,
    waterColor: 0x0e4652, fastWaterColor: 0x0f525c, hdriFile: 'morning',
    showHdriBackground: true, fireEmissive: 2.8, lampEmissive: 1.4,
  },
  afternoon: {
    label: '午后', bg: '#b9d4ea', fogColor: '#c4d8e6', fogDensity: 0.0010,
    sunPos: [...SUN_POSITIONS.afternoon], sunColor: '#fff5e2', sunIntensity: 3.8, hemiIntensity: 0.03,
    envIntensity: 1.15, practicalMult: 0.18, exposure: 0.87, bloomStrength: 0.19,
    waterColor: 0x0a3c48, fastWaterColor: 0x0e4d57, hdriFile: 'afternoon',
    showHdriBackground: true, fireEmissive: 2.8, lampEmissive: 0.7,
  },
  sunset: {
    label: '黄昏', bg: '#ca9874', fogColor: '#c49272', fogDensity: 0.0011,
    sunPos: [...SUN_POSITIONS.sunset], sunColor: '#ff9842', sunIntensity: 3.2, hemiIntensity: 0.03,
    envIntensity: 0.90, practicalMult: 1.30, exposure: 0.97, bloomStrength: 0.26,
    waterColor: 0x0b2c36, fastWaterColor: 0x0e4d57, hdriFile: 'sunset',
    showHdriBackground: true, fireEmissive: 4.4, lampEmissive: 3.1,
  },
  night: {
    label: '星夜', bg: '#070e1e', fogColor: '#091224', fogDensity: 0.0034,
    sunPos: [...SUN_POSITIONS.night], sunColor: '#6d8fd8', sunIntensity: 0.46, hemiIntensity: 0.12,
    envIntensity: 0.26, practicalMult: 1.55, exposure: 0.92, bloomStrength: 0.30,
    waterColor: 0x04131e, fastWaterColor: 0x062028, hdriFile: 'sunset',
    showHdriBackground: false, fireEmissive: 4.5, lampEmissive: 3.9,
  },
};

const BOTANY_KEYS = [
  'cherryBlossom', 'cherryPetals', 'wisteriaBlossom', 'wisteriaLeaf', 'lotusPink',
  'lotusPad', 'reedStalk', 'foliageMaple', 'foliageBirch', 'foliageZelkova',
  'evergreenCard', 'evergreenSolid', 'grassLawn', 'grassWild', 'mossVelvet',
];

// Each row: [color, visible = true, mapMode?] aligned to BOTANY_KEYS
function buildBotanySeason(rows) {
  return Object.fromEntries(
    BOTANY_KEYS.map((key, idx) => {
      const [color, visible = true, mapMode] = rows[idx];
      return [key, mapMode ? { visible, mapMode, color } : { visible, color }];
    })
  );
}

export const SEASON_BOTANY = {
  spring: buildBotanySeason([
    ['#ffffff', true, 'blossom'], ['#f5adc8'], ['#ffffff'], ['#b4e08c'], ['#e67a94', false],
    ['#78c05a'], ['#70a84c'], ['#e07a60'], ['#d4e898'], ['#c4dc88'],
    ['#d4e8c8'], ['#3a7a28'], ['#c8ecaa'], ['#a8ca8c'], ['#325a24'],
  ]),
  summer: buildBotanySeason([
    ['#6ea454', true, 'broadleaf'], ['#f5adc8', false], ['#ffffff', false], ['#68a252'], ['#f07898'],
    ['#4c9c44'], ['#528c3a'], ['#9c4632'], ['#8ebe60'], ['#7eb25c'],
    ['#bad8b4'], ['#2a6620'], ['#b2dc94'], ['#8cb472'], ['#284c1c'],
  ]),
  autumn: buildBotanySeason([
    ['#ff9e44', true, 'broadleaf'], ['#f5adc8', false], ['#ffffff', false], ['#dfb04c'], ['#e67a94', false],
    ['#a8964e'], ['#ccb068'], ['#ff4220'], ['#f0c444'], ['#e58e34'],
    ['#c4cca8'], ['#4a6b28'], ['#cbb87c'], ['#b09d68'], ['#4c5422'],
  ]),
  winter: buildBotanySeason([
    ['#d8c8b8', false, 'broadleaf'], ['#f5adc8', false], ['#ffffff', false], ['#dfb04c', false], ['#e67a94', false],
    ['#a8964e', false], ['#a2906c'], ['#ff4220', false], ['#f0c444', false], ['#e58e34', false],
    ['#b8ccb8'], ['#2c5426'], ['#b4ad8a'], ['#9c9578'], ['#3b4a30'],
  ]),
};

export function composeAtmosphere({ season = 'spring', weather = 'clear', timeOfDay = 'afternoon' } = {}) {
  const sCfg = SEASONS[season] || SEASONS.spring;
  const tCfg = TIMES_OF_DAY[timeOfDay] || TIMES_OF_DAY.afternoon;
  const wCfg = WEATHERS[weather] || WEATHERS.clear;

  const isRain = weather === 'rain';
  const isSnow = weather === 'snow';
  const isMist = weather === 'mist';
  const isNight = timeOfDay === 'night';
  const sunPos = [...tCfg.sunPos];
  if (!isNight) sunPos[1] = Number((sunPos[1] * sCfg.sunElevScale).toFixed(2));

  let { bg, fogColor, fogDensity, sunIntensity, hemiIntensity, envIntensity, practicalMult, lampEmissive, showHdriBackground } = tCfg;

  if (isMist) {
    fogDensity = Math.max(fogDensity, 0.0048);
    if (isNight) {
      fogColor = '#101d32';
    } else {
      bg = fogColor = sCfg.fogWarmth;
      sunIntensity *= 0.85;
      showHdriBackground = false;
    }
    practicalMult = Math.max(practicalMult, 0.85);
  } else if (isRain || isSnow) {
    fogDensity = isRain ? 0.0046 : 0.0044;
    sunIntensity *= isRain ? (isNight ? 0.85 : 0.42) : (isNight ? 1.15 : 0.70);
    hemiIntensity = isNight ? (isRain ? 0.28 : 0.34) : 0.88;
    envIntensity = isRain ? envIntensity * 0.65 : (isNight ? 0.34 : 0.78);
    practicalMult = Math.max(practicalMult, isRain ? (isNight ? 2.25 : 1.55) : (isNight ? 2.2 : 1.15));
    lampEmissive = Math.max(lampEmissive, isRain ? 2.8 : 2.5);
    showHdriBackground = false;
    bg = isRain ? (isNight ? '#0a1422' : '#8c9fa9') : (isNight ? '#122033' : '#cfdbe6');
    fogColor = isRain ? (isNight ? '#0c1828' : '#96a8b2') : (isNight ? '#16263a' : '#d7e2ec');
  }

  return {
    season, weather, timeOfDay,
    shortSummary: `${sCfg.label}·${tCfg.label}·${wCfg.shortLabel}`,
    label: `${sCfg.fullLabel} · ${tCfg.label} · ${wCfg.label}`,
    bg, fogColor, fogDensity, sunPos,
    sunColor: isRain && !isNight ? '#d0e2ee' : isSnow && !isNight ? '#edf5ff' : tCfg.sunColor,
    sunIntensity, hemiIntensity, envIntensity, practicalMult,
    exposure: tCfg.exposure,
    bloomStrength: isRain ? Math.max(tCfg.bloomStrength, 0.24) : tCfg.bloomStrength,
    waterColor: isRain ? (isNight ? 0x051420 : 0x0c2e38) : tCfg.waterColor,
    fastWaterColor: isRain ? (isNight ? 0x061926 : 0x0a3e48) : tCfg.fastWaterColor,
    hdriFile: tCfg.hdriFile,
    showHdriBackground,
    isRain, isSnow, isNight,
    starfieldVisible: isNight && !isRain && !isSnow,
    firefliesVisible: season === 'summer' && isNight && !isRain,
    petalsVisible: season === 'spring' && !isRain,
    autumnLeavesVisible: season === 'autumn' && !isRain,
    birdsEnabled: season !== 'winter' && !isNight && !isRain && !isSnow,
    smokeVisibility: season === 'winter' ? 0.56 : isRain ? 0.42 : timeOfDay === 'sunset' || isNight ? 0.40 : 0.24,
    steamVisibility: season === 'winter' ? 0.48 : isRain ? 0.46 : timeOfDay !== 'afternoon' ? 0.32 : 0.16,
    fireEmissive: season === 'winter' || isNight || timeOfDay === 'sunset' ? 4.5 : isRain ? 4.0 : tCfg.fireEmissive,
    lampEmissive,
  };
}
