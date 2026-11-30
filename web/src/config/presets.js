import { LANDMARKS } from './sceneContract.js';

export const NAV_MODES = ['orbit', 'walk'];
export const ORBIT_TOOLS = ['rotate', 'pan'];

export const CUTAWAY_STAGES = {
  full: { label: '完整', roof: true, secondFloor: true },
  '2f': { label: '二层', roof: false, secondFloor: true },
  '1f': { label: '一层', roof: false, secondFloor: false },
};

// 8 Curated Camera Bookmarks (Three.js Y-up: X, Z_blender, -Y_blender)
export const BOOKMARKS = {
  aerial:    { label: '鸟瞰全景', pos: [21.5, 21.5, 27.5],  target: [-1.5, 2.6, -3.5],  roof: true,  sec: true },
  cutaway2f: { label: '二层剖切', pos: [-1.5, 49.0, 1.5],   target: [-1.5, 1.0, 1.0],   roof: false, sec: true },
  cutaway1f: { label: '一层户型', pos: [-1.5, 48.0, 1.5],   target: [-1.5, 1.0, 1.0],   roof: false, sec: false },
  living:    { label: '客厅樱庭', pos: [-3.8, 1.85, 5.2],   target: [0.6, 3.8, -3.8],   roof: true,  sec: true },
  wisteria:  { label: '紫藤茶亭', pos: [17.2, 2.05, 1.0],   target: [22.8, 1.85, -1.35], roof: true, sec: true },
  pavilion:  { label: '飞檐红亭', pos: [-13.8, 3.8, 17.8],  target: [-22.0, 2.2, 6.8],  roof: true,  sec: true },
  treehouse: { label: '树屋吊桥', pos: [17.8, 6.4, -15.2],  target: [10.4, 5.1, -19.0], roof: true,  sec: true },
  boat:      { label: '泛舟观鹅', pos: [0.0, 2.15, 38.0],   target: [0.0, 1.5, 8.0],    roof: true,  sec: true, cruise: true },
};

export const PRACTICAL_LIGHTS = [
  { pos: LANDMARKS.livingFireplace, baseIntensity: 13.0, distance: 15, color: '#ff7d29', fireFlicker: true },
  { pos: [-2.2, 3.1, -9.5], baseIntensity: 8.5, distance: 24, color: '#ffba66', fireFlicker: false },
  { pos: [-2.4, 6.4, -10.6], baseIntensity: 8.5, distance: 22, color: '#ffba66', fireFlicker: false },
  { pos: [2.5, 6.4, -9.4], baseIntensity: 7.5, distance: 22, color: '#ffba66', fireFlicker: false },
  { pos: [LANDMARKS.pavilion[0], 2.5, LANDMARKS.pavilion[2]], baseIntensity: 10.0, distance: 22, color: '#ffba66', fireFlicker: false },
  { pos: [14.5, 4.4, -15.5], baseIntensity: 9.0, distance: 26, color: '#ffba66', fireFlicker: false },
];

const [pavX, , pavZ] = LANDMARKS.pavilion;
const [poolX, poolY, poolZ] = LANDMARKS.mirrorPoolCenter;

export const KOI_SPECS = [
  { cx: pavX, cy: -0.45, cz: pavZ, rx: 3.1, rz: 3.4, speed: 0.42, phase: 0.2, col: '#e84814' },
  { cx: pavX, cy: -0.46, cz: pavZ, rx: 2.7, rz: 3.8, speed: 0.36, phase: 1.7, col: '#f4f0e8' },
  { cx: pavX, cy: -0.44, cz: pavZ, rx: 3.4, rz: 2.6, speed: 0.45, phase: 3.1, col: '#f08c20' },
  { cx: pavX, cy: -0.47, cz: pavZ, rx: 2.5, rz: 2.9, speed: -0.38, phase: 4.5, col: '#e84814' },
  { cx: pavX, cy: -0.45, cz: pavZ, rx: 3.0, rz: 3.2, speed: -0.34, phase: 5.4, col: '#f6efe4' },
  { cx: poolX, cy: poolY, cz: poolZ, rx: 1.15, rz: 0.38, speed: 0.55, phase: 0.4, col: '#e84814' },
  { cx: poolX, cy: poolY, cz: poolZ, rx: 0.95, rz: 0.42, speed: -0.48, phase: 2.2, col: '#f4f0e8' },
  { cx: poolX, cy: poolY, cz: poolZ, rx: 1.25, rz: 0.32, speed: 0.42, phase: 4.1, col: '#f09024' },
];

export const AUDIO_SOURCES = {
  waterfall: { pos: LANDMARKS.waterfall, maxDistance: 32 },
  fireplace: { pos: LANDMARKS.livingFireplaceAudio, maxDistance: 14 },
  bambooFountain: { pos: LANDMARKS.bambooFountain, maxDistance: 28 },
};

export const PLAYER_CONFIG = {
  radius: 0.34,
  height: 1.66,
  gravity: 24.0,
  stepsPerFrame: 4,
  spawnPos: [0, 0.15, 2.5],
  spawnLookTarget: [0, 1.8, -10.0],
  deepWaterThresholdY: -0.55,
  respawnPos: [0, 0.25, 14.0],
  respawnLookTarget: [0, 1.8, -6.0],
};

export const WATERFOWL_SPECS = [
  // Flock of 7 swimming ducks (east of south wooden pier & moored boat)
  { name: 'Waterfowl_Duck_0', kind: 'duck', cx: 12.2, waterY: -1.16, cz: 26.4, rx: 3.6, rz: 2.6, speed: 0.26, phase: 0.0, offsetX: -0.6, offsetZ: -0.4, wakeRadius: 0.24 },
  { name: 'Waterfowl_Duck_1', kind: 'duck', cx: 12.2, waterY: -1.16, cz: 26.4, rx: 3.6, rz: 2.6, speed: 0.26, phase: -0.22, offsetX: 0.4, offsetZ: 0.3, wakeRadius: 0.22 },
  { name: 'Waterfowl_Duck_2', kind: 'duck', cx: 12.2, waterY: -1.16, cz: 26.4, rx: 3.6, rz: 2.6, speed: 0.26, phase: -0.44, offsetX: -0.2, offsetZ: 0.6, wakeRadius: 0.24 },
  { name: 'Waterfowl_Duck_3', kind: 'duck', cx: 12.2, waterY: -1.16, cz: 26.4, rx: 3.6, rz: 2.6, speed: 0.26, phase: -0.66, offsetX: 0.7, offsetZ: -0.2, wakeRadius: 0.22 },
  { name: 'Waterfowl_Duck_4', kind: 'duck', cx: 12.2, waterY: -1.16, cz: 26.4, rx: 3.6, rz: 2.6, speed: 0.26, phase: -0.88, offsetX: -0.5, offsetZ: 0.4, wakeRadius: 0.22 },
  { name: 'Waterfowl_Duck_5', kind: 'duck', cx: 12.2, waterY: -1.16, cz: 26.4, rx: 3.6, rz: 2.6, speed: 0.26, phase: -1.12, offsetX: 0.2, offsetZ: -0.5, wakeRadius: 0.24 },
  { name: 'Waterfowl_Duck_6', kind: 'duck', cx: 12.2, waterY: -1.16, cz: 26.4, rx: 3.6, rz: 2.6, speed: 0.26, phase: -1.35, offsetX: 0.6, offsetZ: 0.5, wakeRadius: 0.22 },
  // Three white geese gliding in formation (west of south pier)
  { name: 'Waterfowl_Goose_0', kind: 'goose', cx: -9.8, waterY: -1.165, cz: 25.0, rx: 3.8, rz: 2.7, speed: -0.19, phase: 0.40, offsetX: 0.0, offsetZ: 0.0, wakeRadius: 0.34 },
  { name: 'Waterfowl_Goose_1', kind: 'goose', cx: -9.8, waterY: -1.165, cz: 25.0, rx: 3.8, rz: 2.7, speed: -0.19, phase: 0.78, offsetX: 0.35, offsetZ: -0.25, wakeRadius: 0.32 },
  { name: 'Waterfowl_Goose_2', kind: 'goose', cx: -9.8, waterY: -1.165, cz: 25.0, rx: 3.8, rz: 2.7, speed: -0.19, phase: 1.16, offsetX: -0.30, offsetZ: 0.25, wakeRadius: 0.32 },
];

export const BOAT_CRUISE_CONFIG = {
  radiusX: 14.0,
  radiusZ: 3.5,
  centerZ: 34.5,
  baseY: 2.15,
  bobAmp: 0.06,
  bobFreq: 1.3,
  angularSpeed: 0.14,
  target: [0.0, 1.5, 8.0],
};
