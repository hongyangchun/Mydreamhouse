/**
 * Composable 3-Axis Environment & Seasonal Botany System (pure JS, zero DOM/Three):
 *   Season (spring | summer | autumn | winter)
 * × Weather (clear | mist | rain | snow)
 * × TimeOfDay (morning | afternoon | sunset | night)
 */
export const DEFAULT_ATMOSPHERE = {
  season: 'spring',
  weather: 'clear',
  timeOfDay: 'afternoon',
};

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

export const TIMES_OF_DAY = {
  morning: {
    label: '清晨',
    bg: '#cddce8',
    fogColor: '#d4e0e9',
    fogDensity: 0.0028,
    sunPos: [32, 18, -16],
    sunColor: '#ffe7c4',
    sunIntensity: 2.0,
    hemiIntensity: 0.72,
    envIntensity: 0.92,
    practicalMult: 0.50,
    exposure: 0.98,
    bloomStrength: 0.20,
    waterColor: 0x0e4652,
    fastWaterColor: 0x0f525c,
    hdriFile: 'morning',
    showHdriBackground: true,
    fireEmissive: 2.8,
    lampEmissive: 1.4,
  },
  afternoon: {
    label: '午后',
    bg: '#b9d4ea',
    fogColor: '#c4d8e6',
    fogDensity: 0.0020,
    sunPos: [-26, 38, 24],
    sunColor: '#fff5e2',
    sunIntensity: 2.55,
    hemiIntensity: 0.68,
    envIntensity: 1.0,
    practicalMult: 0.16,
    exposure: 1.02,
    bloomStrength: 0.14,
    waterColor: 0x0a3c48,
    fastWaterColor: 0x0e4d57,
    hdriFile: 'afternoon',
    showHdriBackground: true,
    fireEmissive: 2.8,
    lampEmissive: 0.7,
  },
  sunset: {
    label: '黄昏',
    bg: '#ca9874',
    fogColor: '#c49272',
    fogDensity: 0.0028,
    sunPos: [-44, 11, 14],
    sunColor: '#ff9842',
    sunIntensity: 1.95,
    hemiIntensity: 0.48,
    envIntensity: 0.86,
    practicalMult: 1.25,
    exposure: 0.96,
    bloomStrength: 0.24,
    waterColor: 0x0b2c36,
    fastWaterColor: 0x0e4d57,
    hdriFile: 'sunset',
    showHdriBackground: true,
    fireEmissive: 4.4,
    lampEmissive: 3.1,
  },
  night: {
    label: '星夜',
    bg: '#070e1e',
    fogColor: '#091224',
    fogDensity: 0.0034,
    sunPos: [30, 32, -26],
    sunColor: '#6d8fd8',
    sunIntensity: 0.44,
    hemiIntensity: 0.22,
    envIntensity: 0.24,
    practicalMult: 2.15,
    exposure: 0.94,
    bloomStrength: 0.36,
    waterColor: 0x04131e,
    fastWaterColor: 0x062028,
    hdriFile: 'sunset',
    showHdriBackground: false,
    fireEmissive: 4.5,
    lampEmissive: 3.9,
  },
};

export const LEGACY_MOOD_MAP = {
  morning: { season: 'spring', weather: 'mist', timeOfDay: 'morning' },
  afternoon: { season: 'spring', weather: 'clear', timeOfDay: 'afternoon' },
  sunset: { season: 'autumn', weather: 'clear', timeOfDay: 'sunset' },
  rain: { season: 'spring', weather: 'rain', timeOfDay: 'afternoon' },
  night: { season: 'summer', weather: 'clear', timeOfDay: 'night' },
  snow: { season: 'winter', weather: 'snow', timeOfDay: 'afternoon' },
};

export const SEASON_BOTANY = {
  spring: {
    cherryBlossom: { visible: true, mapMode: 'blossom', color: '#ffffff' },
    cherryPetals: { visible: true, color: '#f5adc8' },
    wisteriaBlossom: { visible: true, color: '#ffffff' },
    wisteriaLeaf: { visible: true, color: '#b4e08c' },
    lotusPink: { visible: false, color: '#e67a94' },
    lotusPad: { visible: true, color: '#78c05a' },
    reedStalk: { visible: true, color: '#70a84c' },
    foliageMaple: { visible: true, color: '#e07a60' },
    foliageBirch: { visible: true, color: '#d4e898' },
    foliageZelkova: { visible: true, color: '#c4dc88' },
    evergreenCard: { visible: true, color: '#d4e8c8' },
    evergreenSolid: { visible: true, color: '#3a7a28' },
    grassLawn: { visible: true, color: '#c8ecaa' },
    grassWild: { visible: true, color: '#a8ca8c' },
    mossVelvet: { visible: true, color: '#325a24' },
  },
  summer: {
    cherryBlossom: { visible: true, mapMode: 'broadleaf', color: '#6ea454' },
    cherryPetals: { visible: false, color: '#f5adc8' },
    wisteriaBlossom: { visible: false, color: '#ffffff' },
    wisteriaLeaf: { visible: true, color: '#68a252' },
    lotusPink: { visible: true, color: '#f07898' },
    lotusPad: { visible: true, color: '#4c9c44' },
    reedStalk: { visible: true, color: '#528c3a' },
    foliageMaple: { visible: true, color: '#9c4632' },
    foliageBirch: { visible: true, color: '#8ebe60' },
    foliageZelkova: { visible: true, color: '#7eb25c' },
    evergreenCard: { visible: true, color: '#bad8b4' },
    evergreenSolid: { visible: true, color: '#2a6620' },
    grassLawn: { visible: true, color: '#b2dc94' },
    grassWild: { visible: true, color: '#8cb472' },
    mossVelvet: { visible: true, color: '#284c1c' },
  },
  autumn: {
    cherryBlossom: { visible: true, mapMode: 'broadleaf', color: '#ff9e44' },
    cherryPetals: { visible: false, color: '#f5adc8' },
    wisteriaBlossom: { visible: false, color: '#ffffff' },
    wisteriaLeaf: { visible: true, color: '#dfb04c' },
    lotusPink: { visible: false, color: '#e67a94' },
    lotusPad: { visible: true, color: '#a8964e' },
    reedStalk: { visible: true, color: '#ccb068' },
    foliageMaple: { visible: true, color: '#ff4220' },
    foliageBirch: { visible: true, color: '#f0c444' },
    foliageZelkova: { visible: true, color: '#e58e34' },
    evergreenCard: { visible: true, color: '#c4cca8' },
    evergreenSolid: { visible: true, color: '#4a6b28' },
    grassLawn: { visible: true, color: '#cbb87c' },
    grassWild: { visible: true, color: '#b09d68' },
    mossVelvet: { visible: true, color: '#4c5422' },
  },
  winter: {
    cherryBlossom: { visible: false, mapMode: 'broadleaf', color: '#d8c8b8' },
    cherryPetals: { visible: false, color: '#f5adc8' },
    wisteriaBlossom: { visible: false, color: '#ffffff' },
    wisteriaLeaf: { visible: false, color: '#dfb04c' },
    lotusPink: { visible: false, color: '#e67a94' },
    lotusPad: { visible: false, color: '#a8964e' },
    reedStalk: { visible: true, color: '#a2906c' },
    foliageMaple: { visible: false, color: '#ff4220' },
    foliageBirch: { visible: false, color: '#f0c444' },
    foliageZelkova: { visible: false, color: '#e58e34' },
    evergreenCard: { visible: true, color: '#b8ccb8' },
    evergreenSolid: { visible: true, color: '#2c5426' },
    grassLawn: { visible: true, color: '#b4ad8a' },
    grassWild: { visible: true, color: '#9c9578' },
    mossVelvet: { visible: true, color: '#3b4a30' },
  },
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
  if (!isNight) {
    sunPos[1] = Number((sunPos[1] * sCfg.sunElevScale).toFixed(2));
  }

  let bg = tCfg.bg;
  let fogColor = tCfg.fogColor;
  let fogDensity = tCfg.fogDensity;
  let sunIntensity = tCfg.sunIntensity;
  let hemiIntensity = tCfg.hemiIntensity;
  let envIntensity = tCfg.envIntensity;
  let practicalMult = tCfg.practicalMult;
  let lampEmissive = tCfg.lampEmissive;
  let showHdriBackground = tCfg.showHdriBackground;

  if (isMist) {
    fogDensity = Math.max(fogDensity, 0.0048);
    if (!isNight) {
      bg = sCfg.fogWarmth;
      fogColor = sCfg.fogWarmth;
      sunIntensity *= 0.85;
      showHdriBackground = false;
    } else {
      fogColor = '#101d32';
    }
    practicalMult = Math.max(practicalMult, 0.85);
  } else if (isRain) {
    fogDensity = 0.0046;
    sunIntensity *= isNight ? 0.85 : 0.42;
    hemiIntensity = isNight ? 0.28 : 0.88;
    envIntensity *= 0.65;
    practicalMult = Math.max(practicalMult, isNight ? 2.25 : 1.55);
    lampEmissive = Math.max(lampEmissive, 2.8);
    showHdriBackground = false;
    bg = isNight ? '#0a1422' : '#8c9fa9';
    fogColor = isNight ? '#0c1828' : '#96a8b2';
  } else if (isSnow) {
    fogDensity = 0.0044;
    sunIntensity *= isNight ? 1.15 : 0.70;
    hemiIntensity = isNight ? 0.34 : 0.88;
    envIntensity = isNight ? 0.34 : 0.78;
    practicalMult = Math.max(practicalMult, isNight ? 2.2 : 1.15);
    lampEmissive = Math.max(lampEmissive, 2.5);
    showHdriBackground = false;
    bg = isNight ? '#122033' : '#cfdbe6';
    fogColor = isNight ? '#16263a' : '#d7e2ec';
  }

  const smokeVisibility = season === 'winter' ? 0.56 : isRain ? 0.42 : timeOfDay === 'sunset' || isNight ? 0.40 : 0.24;
  const steamVisibility = season === 'winter' ? 0.48 : isRain ? 0.46 : timeOfDay !== 'afternoon' ? 0.32 : 0.16;

  return {
    season,
    weather,
    timeOfDay,
    shortSummary: `${sCfg.label}·${tCfg.label}·${wCfg.shortLabel}`,
    label: `${sCfg.fullLabel} · ${tCfg.label} · ${wCfg.label}`,
    bg,
    fogColor,
    fogDensity,
    sunPos,
    sunColor: isRain && !isNight ? '#d0e2ee' : isSnow && !isNight ? '#edf5ff' : tCfg.sunColor,
    sunIntensity,
    hemiIntensity,
    envIntensity,
    practicalMult,
    exposure: tCfg.exposure,
    bloomStrength: isRain ? Math.max(tCfg.bloomStrength, 0.24) : tCfg.bloomStrength,
    waterColor: isRain ? (isNight ? 0x051420 : 0x0c2e38) : tCfg.waterColor,
    fastWaterColor: isRain ? (isNight ? 0x061926 : 0x0a3e48) : tCfg.fastWaterColor,
    hdriFile: tCfg.hdriFile,
    showHdriBackground,
    isRain,
    isSnow,
    isNight,
    starfieldVisible: isNight && !isRain && !isSnow,
    firefliesVisible: season === 'summer' && isNight && !isRain,
    petalsVisible: season === 'spring' && !isRain,
    autumnLeavesVisible: season === 'autumn' && !isRain,
    birdsEnabled: season !== 'winter' && !isNight && !isRain && !isSnow,
    smokeVisibility,
    steamVisibility,
    fireEmissive: season === 'winter' || isNight || timeOfDay === 'sunset' ? 4.5 : isRain ? 4.0 : tCfg.fireEmissive,
    lampEmissive,
  };
}
