import { SUN_POSITIONS } from './sceneContract.js';

/**
 * Simple 3-preset daylight/evening atmosphere system (pure JS, zero DOM/Three):
 *   afternoon (午后 · default) | sunset (黄昏) | night (星夜)
 */
export const DEFAULT_TIME_OF_DAY = 'afternoon';
export const DEFAULT_ATMOSPHERE = Object.freeze({ timeOfDay: DEFAULT_TIME_OF_DAY });

export const TIMES_OF_DAY = {
  afternoon: {
    label: '午后',
    bg: '#b9d4ea',
    fogColor: '#c4d8e6',
    fogDensity: 0.0010,
    sunPos: [...SUN_POSITIONS.afternoon],
    sunColor: '#fff5e2',
    sunIntensity: 3.8,
    hemiIntensity: 0.03,
    envIntensity: 1.15,
    practicalMult: 0.18,
    exposure: 0.87,
    bloomStrength: 0.19,
    waterColor: 0x0a3c48,
    fastWaterColor: 0x0e4d57,
    hdriFile: 'afternoon',
    showHdriBackground: true,
    fireEmissive: 2.8,
    lampEmissive: 0.7,
    smokeVisibility: 0.24,
    steamVisibility: 0.16,
  },
  sunset: {
    label: '黄昏',
    bg: '#ca9874',
    fogColor: '#c49272',
    fogDensity: 0.0011,
    sunPos: [...SUN_POSITIONS.sunset],
    sunColor: '#ff9842',
    sunIntensity: 3.2,
    hemiIntensity: 0.03,
    envIntensity: 0.90,
    practicalMult: 1.30,
    exposure: 0.97,
    bloomStrength: 0.26,
    waterColor: 0x0b2c36,
    fastWaterColor: 0x0e4d57,
    hdriFile: 'sunset',
    showHdriBackground: true,
    fireEmissive: 4.5,
    lampEmissive: 3.1,
    smokeVisibility: 0.40,
    steamVisibility: 0.32,
  },
  night: {
    label: '星夜',
    bg: '#070e1e',
    fogColor: '#091224',
    fogDensity: 0.0034,
    sunPos: [...SUN_POSITIONS.night],
    sunColor: '#6d8fd8',
    sunIntensity: 0.46,
    hemiIntensity: 0.12,
    envIntensity: 0.26,
    practicalMult: 1.55,
    exposure: 0.92,
    bloomStrength: 0.30,
    waterColor: 0x04131e,
    fastWaterColor: 0x062028,
    hdriFile: 'sunset',
    showHdriBackground: false,
    fireEmissive: 4.5,
    lampEmissive: 3.9,
    smokeVisibility: 0.40,
    steamVisibility: 0.32,
  },
};

export function composeAtmosphere({ timeOfDay = DEFAULT_TIME_OF_DAY } = {}) {
  const key = TIMES_OF_DAY[timeOfDay] ? timeOfDay : DEFAULT_TIME_OF_DAY;
  const t = TIMES_OF_DAY[key];
  const isNight = key === 'night';
  return {
    season: 'spring',
    weather: 'clear',
    timeOfDay: key,
    label: t.label,
    bg: t.bg,
    fogColor: t.fogColor,
    fogDensity: t.fogDensity,
    sunPos: [...t.sunPos],
    sunColor: t.sunColor,
    sunIntensity: t.sunIntensity,
    hemiIntensity: t.hemiIntensity,
    envIntensity: t.envIntensity,
    practicalMult: t.practicalMult,
    exposure: t.exposure,
    bloomStrength: t.bloomStrength,
    waterColor: t.waterColor,
    fastWaterColor: t.fastWaterColor,
    hdriFile: t.hdriFile,
    showHdriBackground: t.showHdriBackground,
    isNight,
    starfieldVisible: isNight,
    petalsVisible: true,
    smokeVisibility: t.smokeVisibility,
    steamVisibility: t.steamVisibility,
    fireEmissive: t.fireEmissive,
    lampEmissive: t.lampEmissive,
  };
}
