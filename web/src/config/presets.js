import { LANDMARKS, PRACTICAL_LIGHT_SPECS } from './sceneContract.js';

export const NAV_MODES = ['orbit', 'walk'];

export const CUTAWAY_STAGES = {
  full: { label: '完整', roof: true, secondFloor: true },
  '2f': { label: '二层', roof: false, secondFloor: true },
  '1f': { label: '一层', roof: false, secondFloor: false },
};

export const DEFAULT_BOOKMARK = 'hearth';

// 8 Curated Simple-Viewer Bookmarks (Three.js Y-up: X, Z_blender, -Y_blender)
export const BOOKMARKS = {
  hearth:    { label: '客厅壁炉', pos: [1.9, 1.85, -10.3],   target: [-5.0, 1.3, -10.15],  roof: true,  sec: true,  thumb: '/thumbs/hearth.webp' },
  dining:    { label: '临湖餐厅', pos: [-10.2, 1.65, -2.5],  target: [-10.2, 1.05, 3.5],   roof: true,  sec: true,  thumb: '/thumbs/dining.webp' },
  onsen:     { label: '二层私汤', pos: [-11.25, 5.5, -11.3], target: [-11.6, 4.75, -13.7], roof: true,  sec: true,  thumb: '/thumbs/onsen.webp' },
  courtyard: { label: '庭院全景', pos: [-3.8, 1.85, 5.2],    target: [0.6, 3.8, -3.8],     roof: true,  sec: true,  thumb: '/thumbs/courtyard.webp' },
  treehouse: { label: '树屋书房', pos: [10.5, 5.05, -20.5],  target: [11.6, 4.65, -23.0],  roof: true,  sec: true,  thumb: '/thumbs/treehouse.webp' },
  aerial:    { label: '鸟瞰全景', pos: [21.5, 21.5, 27.5],   target: [-1.5, 2.6, -3.5],    roof: true,  sec: true,  thumb: '/thumbs/aerial.webp' },
  cutaway1f: { label: '一层户型', pos: [-1.5, 48.0, 1.5],    target: [-1.5, 1.0, 1.0],     roof: false, sec: false, thumb: '/thumbs/cutaway1f.webp' },
  cutaway2f: { label: '二层户型', pos: [-1.5, 49.0, 1.5],    target: [-1.5, 1.0, 1.0],     roof: false, sec: true,  thumb: '/thumbs/cutaway2f.webp' },
};

export const PRACTICAL_LIGHTS = PRACTICAL_LIGHT_SPECS;

const [pavX, , pavZ] = LANDMARKS.pavilion;
const [poolX, poolY, poolZ] = LANDMARKS.mirrorPoolCenter;

const buildFlock = ({ prefix, ...base }, rows) =>
  rows.map(([i, phase, offsetX, offsetZ, wakeRadius]) => ({
    ...base,
    name: `${prefix}${i}`,
    phase,
    offsetX,
    offsetZ,
    wakeRadius,
  }));

export const KOI_SPECS = [
  [pavX, -0.45, pavZ, 3.1, 3.4, 0.42, 0.2, '#e84814'],
  [pavX, -0.46, pavZ, 2.7, 3.8, 0.36, 1.7, '#f4f0e8'],
  [pavX, -0.44, pavZ, 3.4, 2.6, 0.45, 3.1, '#f08c20'],
  [pavX, -0.47, pavZ, 2.5, 2.9, -0.38, 4.5, '#e84814'],
  [pavX, -0.45, pavZ, 3.0, 3.2, -0.34, 5.4, '#f6efe4'],
  [poolX, poolY, poolZ, 1.15, 0.38, 0.55, 0.4, '#e84814'],
  [poolX, poolY, poolZ, 0.95, 0.42, -0.48, 2.2, '#f4f0e8'],
  [poolX, poolY, poolZ, 1.25, 0.32, 0.42, 4.1, '#f09024'],
].map(([cx, cy, cz, rx, rz, speed, phase, col]) => ({ cx, cy, cz, rx, rz, speed, phase, col }));

export const PLAYER_CONFIG = {
  radius: 0.34, height: 1.66, gravity: 24.0, stepsPerFrame: 4,
  spawnPos: [0, 0.15, 2.5], spawnLookTarget: [0, 1.8, -10.0],
  deepWaterThresholdY: -0.55,
  respawnPos: [0, 0.25, 14.0], respawnLookTarget: [0, 1.8, -6.0],
};

export const WATERFOWL_SPECS = [
  ...buildFlock(
    { prefix: 'Waterfowl_Duck_', kind: 'duck', cx: 12.2, waterY: -1.16, cz: 26.4, rx: 3.6, rz: 2.6, speed: 0.26 },
    [
      [0, 0.0, -0.6, -0.4, 0.24], [1, -0.22, 0.4, 0.3, 0.22], [2, -0.44, -0.2, 0.6, 0.24],
      [3, -0.66, 0.7, -0.2, 0.22], [4, -0.88, -0.5, 0.4, 0.22], [5, -1.12, 0.2, -0.5, 0.24],
      [6, -1.35, 0.6, 0.5, 0.22],
    ]
  ),
  ...buildFlock(
    { prefix: 'Waterfowl_Goose_', kind: 'goose', cx: -9.8, waterY: -1.165, cz: 25.0, rx: 3.8, rz: 2.7, speed: -0.19 },
    [[0, 0.40, 0.0, 0.0, 0.34], [1, 0.78, 0.35, -0.25, 0.32], [2, 1.16, -0.30, 0.25, 0.32]]
  ),
];
