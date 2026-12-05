/**
 * Render a 150-second (3,600 frames @ 24 fps) 1920x1080 5-Act architectural
 * documentary tour (`renders/dream_house_tour_2min.mp4`) featuring dynamic FOV
 * lens grammar, Catmull-Rom curved camera splines, Clay-to-PBR architectural wipe,
 * same-frame cross-dissolves, live interactive doors, and full seasonal ecology.
 *
 * Usage:
 *   node scripts/render_promo_video.mjs --preview   # capture 30 keyframes -> 2 contact sheets
 *   node scripts/render_promo_video.mjs             # render full 150s 1080p MP4
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT_MP4 = path.join(ROOT, 'renders', 'dream_house_tour_2min.mp4');
const AUDIO_M4A = '/tmp/promo_audio_master.m4a';
const PREVIEW_DIR = '/tmp/promo_keyframes';
const CHROME_BIN = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const TARGET_URL = 'http://127.0.0.1:4173/?promo=1';
const CDP_PORT = 9229;
const FPS = 24;
const TOTAL_SEC = 150;
const TOTAL_FRAMES = FPS * TOTAL_SEC; // 3600 frames
const DEFAULT_DISSOLVE_SEC = 0.55;
const PREVIEW_MODE = process.argv.includes('--preview');

const SHOTS = [
  {
    id: '01_forest_arrival',
    t0: 0.0, t1: 10.0,
    dissolveIn: 0.0,
    style: 'jiangnan', cutaway: 'full', ease: 'sine',
    atmo: { season: 'spring', weather: 'mist', timeOfDay: 'morning' },
    pos: [[-16.9, 1.9, -86.0], [-16.9, 2.1, -60.0], [-17.4, 2.4, -32.0], [-17.8, 2.15, -13.2]],
    tgt: [[-16.5, 1.8, -72.0], [-16.6, 2.3, -34.0], [-15.8, 2.4, -14.0], [-12.6, 2.55, -12.6]],
    fov: [42, 42],
    tag: '一 · 归隐入林 · 深林私径与晨雾抵达',
  },
  {
    id: '02_lake_establishing',
    t0: 10.0, t1: 22.0,
    dissolveIn: 0.65,
    style: 'jiangnan', cutaway: 'full', ease: 'sine',
    atmo: { season: 'spring', weather: 'clear', timeOfDay: 'morning' },
    pos: [[0.0, 1.8, 43.0], [5.5, 5.2, 37.5], [16.5, 13.5, 31.0], [25.5, 19.5, 25.0]],
    tgt: [[0.0, 3.2, -3.5], [0.0, 3.4, -4.0], [-0.5, 3.4, -4.5], [-1.0, 3.0, -5.0]],
    fov: [32, 39],
    tag: '一 · 归隐入林 · 背林面湖与中轴全景',
  },
  {
    id: '03_clay_to_pbr',
    t0: 22.0, t1: 31.0,
    dissolveIn: 0.65,
    style: 'jiangnan', cutaway: 'full', ease: 'linear',
    atmo: { season: 'spring', weather: 'clear', timeOfDay: 'afternoon' },
    pos: [[24.0, 13.8, 17.5], [21.5, 12.6, 20.5], [18.0, 11.8, 22.8]],
    tgt: [[-0.5, 3.8, -5.5], [-0.5, 3.9, -5.8], [-0.5, 4.0, -6.0]],
    fov: [38, 37],
    clayWipe: { startU: 0.28, endU: 0.72 },
    tag: '二 · 建筑形体 · 素模体块与材质诞生',
  },
  {
    id: '04_four_styles',
    t0: 31.0, t1: 46.0,
    dissolveIn: 0.0,
    cutaway: 'full', ease: 'linear',
    atmo: { season: 'spring', weather: 'clear', timeOfDay: 'afternoon' },
    pos: [[18.0, 11.8, 22.8], [6.5, 11.2, 25.0], [-5.5, 11.4, 24.8], [-15.5, 12.2, 22.0]],
    tgt: [[-0.5, 4.0, -6.0], [-0.5, 4.0, -6.0], [-0.5, 4.0, -5.8], [-0.5, 4.0, -5.5]],
    fov: [37, 37],
    subDissolve: 0.6,
    subStates: [
      { t0: 31.00, t1: 34.75, style: 'jiangnan', tag: '二 · 四风格演绎 · 江南苏韵（黛瓦粉墙）' },
      { t0: 34.75, t1: 38.50, style: 'nordic',   tag: '二 · 四风格演绎 · 北欧森居（墨松焦木）' },
      { t0: 38.50, t1: 42.25, style: 'tuscan',   tag: '二 · 四风格演绎 · 托斯卡纳（暖赭陶瓦）' },
      { t0: 42.25, t1: 46.00, style: 'modern',   tag: '二 · 四风格演绎 · 现代灰墅（清水钛金）' },
    ],
  },
  {
    id: '05_cutaway_2f',
    t0: 46.0, t1: 56.0,
    dissolveIn: 0.65,
    style: 'jiangnan', cutaway: '2f', ease: 'sine',
    atmo: { season: 'spring', weather: 'clear', timeOfDay: 'afternoon' },
    pos: [[-16.0, 23.5, 16.0], [-5.0, 26.5, 19.5], [10.0, 25.0, 16.5], [17.0, 22.5, 11.5]],
    tgt: [[-2.5, 4.6, -7.8], [-1.0, 4.6, -7.2], [1.5, 4.6, -6.8], [2.0, 4.6, -6.5]],
    fov: [35, 35],
    tag: '三 · 空间解剖 · 二层L型主套、私汤与双翼露台',
  },
  {
    id: '06_cutaway_1f',
    t0: 56.0, t1: 66.0,
    dissolveIn: 0.6,
    style: 'jiangnan', cutaway: '1f', ease: 'sine',
    atmo: { season: 'spring', weather: 'clear', timeOfDay: 'afternoon' },
    pos: [[15.0, 22.0, 15.5], [4.0, 29.0, 14.5], [-2.5, 36.5, 9.0], [-1.5, 39.5, 3.5]],
    tgt: [[0.0, 1.4, -4.8], [-0.5, 1.2, -5.0], [-1.0, 1.0, -5.0], [-1.0, 1.0, -5.0]],
    fov: [36, 38],
    tag: '三 · 空间解剖 · 一层U型合院与全室动线',
  },
  {
    id: '07_living_courtyard',
    t0: 66.0, t1: 79.0,
    dissolveIn: 0.65,
    style: 'jiangnan', cutaway: 'full', ease: 'sine',
    atmo: { season: 'spring', weather: 'clear', timeOfDay: 'afternoon' },
    pos: [[1.8, 1.82, -10.4], [0.2, 1.80, -8.8], [-1.35, 1.82, -7.0], [-1.65, 1.88, -2.8], [-0.4, 2.15, 5.2]],
    tgt: [[-4.6, 1.45, -10.15], [-2.4, 1.50, -7.5], [0.8, 1.85, -2.5], [1.8, 2.55, -2.2], [1.4, 3.45, -4.5]],
    fov: [54, 52, 46],
    tag: '四 · 室内漫游 · 无柱客厅壁炉与穿门入樱庭',
  },
  {
    id: '08_west_kitchen_dining',
    t0: 79.0, t1: 89.0,
    dissolveIn: 0.55,
    style: 'jiangnan', cutaway: 'full', ease: 'sine',
    atmo: { season: 'spring', weather: 'clear', timeOfDay: 'afternoon' },
    pos: [[-8.2, 1.85, -6.2], [-8.3, 1.82, -3.4], [-8.4, 1.78, -1.2], [-8.8, 1.78, 0.2]],
    tgt: [[-11.0, 1.30, -4.2], [-10.5, 1.25, -1.2], [-10.6, 1.18, 0.85], [-11.4, 1.25, 2.8]],
    fov: [54, 52],
    tag: '四 · 室内漫游 · 中西餐厨与八人观湖餐厅',
  },
  {
    id: '09_east_study_gym',
    t0: 89.0, t1: 98.0,
    dissolveIn: 0.55,
    style: 'jiangnan', cutaway: 'full', ease: 'sine',
    atmo: { season: 'spring', weather: 'clear', timeOfDay: 'afternoon' },
    pos: [[8.15, 1.85, -5.8], [8.25, 1.82, -3.2], [8.30, 1.80, -0.6], [8.55, 1.78, 1.8]],
    tgt: [[10.9, 1.25, -4.0], [11.2, 1.28, -1.8], [11.9, 1.25, 0.3], [11.4, 1.22, 3.0]],
    fov: [54, 52],
    tag: '四 · 室内漫游 · 观林书房与观湖健身',
  },
  {
    id: '10_master_bath_onsen',
    t0: 98.0, t1: 110.0,
    dissolveIn: 0.55,
    style: 'jiangnan', cutaway: 'full', ease: 'sine',
    atmo: { season: 'spring', weather: 'clear', timeOfDay: 'morning' },
    doorEvents: [{ name: 'Door_Onsen_2F', openAt: 0.42 }],
    pos: [[-1.2, 5.65, -9.6], [-3.8, 5.65, -12.4], [-5.4, 5.62, -12.68], [-7.8, 5.62, -12.15], [-10.0, 5.60, -11.82], [-11.2, 5.55, -11.35]],
    tgt: [[-2.6, 5.15, -13.1], [-5.5, 5.30, -12.7], [-7.8, 4.95, -13.5], [-10.2, 5.10, -12.3], [-11.55, 4.95, -13.25], [-11.65, 4.88, -13.35]],
    fov: [54, 52],
    tag: '四 · 室内漫游 · 主卧套房、浴缸与推门见私汤',
  },
  {
    id: '11_skybridge_treehouse',
    t0: 110.0, t1: 118.0,
    dissolveIn: 0.55,
    style: 'jiangnan', cutaway: 'full', ease: 'sine',
    atmo: { season: 'spring', weather: 'clear', timeOfDay: 'afternoon' },
    doorEvents: [{ name: 'Door_Skybridge_2F', openAt: 0.06 }],
    // Begin in 2F north glass gallery -> glide east onto breeze-porch -> cross skybridge into octagon study
    pos: [[8.4, 5.65, -13.65], [10.85, 5.62, -13.65], [11.20, 5.55, -15.4], [11.10, 5.38, -18.6], [10.85, 5.25, -20.6]],
    tgt: [[11.15, 5.30, -14.2], [11.20, 5.20, -19.5], [11.10, 5.05, -21.4], [10.50, 4.90, -21.75], [9.95, 4.82, -21.85]],
    fov: [50, 52],
    tag: '四 · 室内漫游 · 树梢空中吊桥与古树屋书斋',
  },
  {
    id: '12_east_zen_wisteria',
    t0: 118.0, t1: 124.5,
    dissolveIn: 0.55,
    style: 'jiangnan', cutaway: 'full', ease: 'sine',
    atmo: { season: 'spring', weather: 'clear', timeOfDay: 'afternoon' },
    pos: [[15.2, 2.35, 1.8], [17.0, 2.05, 0.8], [19.0, 1.85, -0.5]],
    tgt: [[18.2, 1.2, -4.8], [21.2, 1.65, -1.8], [22.8, 1.75, -1.3]],
    fov: [42, 42],
    tag: '五 · 园林四季 · 东园枯山水与紫藤茶亭',
  },
  {
    id: '13_west_pavilion_waterfall',
    t0: 124.5, t1: 131.0,
    dissolveIn: 0.55,
    style: 'jiangnan', cutaway: 'full', ease: 'sine',
    atmo: { season: 'spring', weather: 'clear', timeOfDay: 'afternoon' },
    pos: [[-16.2, 2.0, 17.6], [-13.8, 2.9, 14.2], [-13.5, 3.8, 9.6]],
    tgt: [[-21.2, 1.5, 11.5], [-22.0, 2.2, 6.8], [-22.0, 2.4, 6.8]],
    fov: [40, 40],
    tag: '五 · 园林四季 · 西畔瀑布与八角飞檐红亭',
  },
  {
    id: '14_four_seasons',
    t0: 131.0, t1: 141.0,
    dissolveIn: 0.65,
    style: 'jiangnan', cutaway: 'full', ease: 'linear',
    pos: [[12.5, 6.2, 18.0], [6.0, 5.2, 14.0], [-2.0, 4.6, 11.5]],
    tgt: [[-0.5, 3.2, -4.5], [-0.5, 3.2, -4.5], [-0.5, 3.2, -4.5]],
    fov: [40, 40],
    subDissolve: 0.6,
    subStates: [
      { t0: 131.0, t1: 133.5, atmo: { season: 'spring', weather: 'clear', timeOfDay: 'afternoon' }, tag: '五 · 四季流转 · 阳春樱绽' },
      { t0: 133.5, t1: 136.0, atmo: { season: 'summer', weather: 'clear', timeOfDay: 'afternoon' }, tag: '五 · 四季流转 · 盛夏浓荫' },
      { t0: 136.0, t1: 138.5, atmo: { season: 'autumn', weather: 'clear', timeOfDay: 'sunset' },    tag: '五 · 四季流转 · 金秋霜枫' },
      { t0: 138.5, t1: 141.0, atmo: { season: 'winter', weather: 'snow',  timeOfDay: 'afternoon' }, tag: '五 · 四季流转 · 寒冬瑞雪与炊烟' },
    ],
  },
  {
    id: '15_rain_night_finale',
    t0: 141.0, t1: 150.0,
    dissolveIn: 0.65,
    style: 'jiangnan', cutaway: 'full', ease: 'sine',
    pos: [[12.5, 4.2, 16.5], [9.0, 4.8, 21.5], [4.0, 8.2, 32.5], [0.5, 12.2, 42.5]],
    tgt: [[-0.5, 2.8, -4.0], [-0.5, 2.8, -4.5], [0.0, 2.6, -5.0], [0.0, 2.5, -5.5]],
    fov: [42, 36],
    subDissolve: 1.0,
    subStates: [
      { t0: 141.0, t1: 144.5, atmo: { season: 'spring', weather: 'rain',  timeOfDay: 'afternoon' }, tag: '五 · 烟雨星夜 · 江南细雨润青瓦' },
      { t0: 144.5, t1: 150.0, atmo: { season: 'summer', weather: 'clear', timeOfDay: 'night' },     tag: '五 · 烟雨星夜 · 静谧星夜与流萤' },
    ],
  },
];

// 30 curated preview timestamps covering every act, wipe, style, room, door, season, and finale
const PREVIEW_SAMPLES = [
  { id: '01_forest_start',     t: 1.8,   label: '01 林径晨雾' },
  { id: '02_forest_end',       t: 8.5,   label: '01 抵达入口' },
  { id: '03_lake_axis',        t: 11.2,  label: '02 临湖中轴' },
  { id: '04_lake_crane',       t: 20.0,  label: '02 全景拉升' },
  { id: '05_clay_pure',        t: 23.2,  label: '03 建筑素模' },
  { id: '06_clay_wipe',        t: 26.5,  label: '03 素模转实景' },
  { id: '07_style_jiangnan',   t: 32.5,  label: '04 江南苏韵' },
  { id: '08_style_nordic',     t: 36.6,  label: '04 北欧森居' },
  { id: '09_style_tuscan',     t: 40.3,  label: '04 托斯卡纳' },
  { id: '10_style_modern',     t: 44.2,  label: '04 现代灰墅' },
  { id: '11_cutaway_2f',       t: 51.0,  label: '05 二层剖切' },
  { id: '12_cutaway_1f',       t: 61.5,  label: '06 一层剖切' },
  { id: '13_living_hearth',    t: 67.8,  label: '07 客厅壁炉' },
  { id: '14_living_doorway',   t: 72.5,  label: '07 穿推拉门' },
  { id: '15_courtyard_cherry', t: 77.5,  label: '07 中庭樱花' },
  { id: '16_kitchen_island',   t: 81.2,  label: '08 厨区中岛' },
  { id: '17_dining_lake',      t: 87.2,  label: '08 观湖餐厅' },
  { id: '18_study_bookcase',   t: 90.8,  label: '09 满墙书房' },
  { id: '19_gym_lake',         t: 96.2,  label: '09 观湖健身' },
  { id: '20_master_bed',       t: 99.6,  label: '10 二层主卧' },
  { id: '21_master_tub',       t: 103.5, label: '10 推门见私汤' },
  { id: '22_onsen_steam',      t: 108.5, label: '10 半室外私汤' },
  { id: '23_skybridge',        t: 113.5, label: '11 空中吊桥' },
  { id: '24_treehouse_study',  t: 116.8, label: '11 古树屋内' },
  { id: '25_east_zen',         t: 121.5, label: '12 东园紫藤' },
  { id: '26_west_pavilion',    t: 128.5, label: '13 红亭瀑布' },
  { id: '27_season_autumn',    t: 137.2, label: '14 金秋黄昏' },
  { id: '28_season_winter',    t: 139.8, label: '14 寒冬瑞雪' },
  { id: '29_spring_rain',      t: 142.6, label: '15 江南细雨' },
  { id: '30_night_fireflies',  t: 147.8, label: '15 星夜流萤' },
];

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function lerp(a, b, u) {
  return a + (b - a) * u;
}

function smoothstep01(u) {
  const c = clamp01(u);
  return c * c * (3 - 2 * c);
}

function easeShot(u, mode = 'sine') {
  const c = clamp01(u);
  if (mode === 'linear') return c;
  if (mode === 'easeOut') return 1 - Math.pow(1 - c, 3);
  if (mode === 'easeInOutQuad') return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
  return 0.5 - 0.5 * Math.cos(Math.PI * c);
}

function evalSpline(pts, u) {
  const n = pts.length;
  if (n === 1) return [...pts[0]];
  const c = clamp01(u);
  if (n === 2) {
    return [lerp(pts[0][0], pts[1][0], c), lerp(pts[0][1], pts[1][1], c), lerp(pts[0][2], pts[1][2], c)];
  }
  const seg = c * (n - 1);
  const i = Math.min(n - 2, Math.floor(seg));
  const t = seg - i;
  const t2 = t * t;
  const t3 = t2 * t;
  const p0 = pts[Math.max(0, i - 1)];
  const p1 = pts[i];
  const p2 = pts[i + 1];
  const p3 = pts[Math.min(n - 1, i + 2)];
  return [0, 1, 2].map((k) =>
    0.5 * (
      2 * p1[k]
      + (-p0[k] + p2[k]) * t
      + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2
      + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3
    )
  );
}

function evalScalar(vals, u) {
  if (!Array.isArray(vals)) return vals;
  if (vals.length === 1) return vals[0];
  const c = clamp01(u);
  const seg = c * (vals.length - 1);
  const i = Math.min(vals.length - 2, Math.floor(seg));
  return lerp(vals[i], vals[i + 1], seg - i);
}

function resolveDoorsForShot(shot, u) {
  const doors = { Door_Living_Slider: true };
  if (shot.doorEvents) {
    for (const ev of shot.doorEvents) {
      doors[ev.name] = u >= ev.openAt;
    }
  }
  return doors;
}

function resolveSubState(shot, t, idx) {
  if (!shot.subStates) {
    return {
      style: shot.style,
      cutaway: shot.cutaway,
      atmo: shot.atmo,
      tag: shot.tag,
      subBlend: null,
    };
  }
  const subs = shot.subStates;
  const rawIdx = subs.findIndex((s) => t >= s.t0 && t < s.t1);
  const subIdx = rawIdx === -1 ? subs.length - 1 : rawIdx;
  const cur = subs[subIdx];
  const d = shot.subDissolve ?? 0.55;
  const prev = subIdx > 0 ? subs[subIdx - 1] : null;
  let subBlend = null;
  if (prev && d > 0 && t - cur.t0 < d) {
    subBlend = {
      prev,
      alpha: smoothstep01((t - cur.t0) / d),
    };
  }
  return {
    style: cur.style ?? shot.style,
    cutaway: cur.cutaway ?? shot.cutaway,
    atmo: cur.atmo ?? shot.atmo,
    tag: cur.tag ?? shot.tag,
    subBlend,
  };
}

function evalShotPose(shot, t) {
  const dur = Math.max(0.001, shot.t1 - shot.t0);
  const uLinear = clamp01((t - shot.t0) / dur);
  const u = easeShot(uLinear, shot.ease);
  return {
    uLinear,
    pos: evalSpline(shot.pos, u),
    tgt: evalSpline(shot.tgt, u),
    fov: evalScalar(shot.fov, u),
    doors: resolveDoorsForShot(shot, uLinear),
  };
}

function buildStateFrom(shot, sub) {
  return {
    style: sub.style ?? shot.style ?? 'jiangnan',
    cutaway: sub.cutaway ?? shot.cutaway ?? 'full',
    clay: false,
    atmo: sub.atmo ?? shot.atmo,
  };
}

function computeTitleOpacity(t) {
  if (t >= 0.9 && t <= 4.8) {
    if (t < 1.7) return smoothstep01((t - 0.9) / 0.8);
    if (t > 4.0) return smoothstep01((4.8 - t) / 0.8);
    return 1;
  }
  if (t >= 145.2 && t <= 149.2) {
    if (t < 146.0) return smoothstep01((t - 145.2) / 0.8);
    if (t > 148.2) return smoothstep01((149.2 - t) / 1.0);
    return 1;
  }
  return 0;
}

function computeMasterFade(t) {
  if (t < 0.9) return clamp01(1.0 - t / 0.9);
  if (t > TOTAL_SEC - 1.6) return smoothstep01((t - (TOTAL_SEC - 1.6)) / 1.6);
  return 0;
}

function evaluateFramePlan(t, { instantDoors = false } = {}) {
  let shotIdx = SHOTS.findIndex((s) => t >= s.t0 && t < s.t1);
  if (shotIdx === -1) shotIdx = SHOTS.length - 1;
  const shot = SHOTS[shotIdx];
  const poseB = evalShotPose(shot, t);
  const subB = resolveSubState(shot, t, shotIdx);
  const stateB = buildStateFrom(shot, subB);
  stateB.doors = poseB.doors;

  const titleOpacity = computeTitleOpacity(t);
  const masterFade = computeMasterFade(t);
  const overlay = {
    tag: subB.tag,
    titleOpacity,
    masterFade,
  };

  // Shot-level cross-dissolve from previous shot
  const prevShot = shotIdx > 0 ? SHOTS[shotIdx - 1] : null;
  const dIn = shot.dissolveIn ?? (shotIdx === 0 ? 0 : DEFAULT_DISSOLVE_SEC);
  if (prevShot && dIn > 0 && t - shot.t0 < dIn) {
    const alpha = smoothstep01((t - shot.t0) / dIn);
    const poseA = evalShotPose(prevShot, t);
    const subA = resolveSubState(prevShot, prevShot.t1 - 0.001, shotIdx - 1);
    const stateA = buildStateFrom(prevShot, subA);
    stateA.doors = poseA.doors;
    return {
      mode: 'dissolve',
      alpha,
      instantDoors,
      dt: 1 / FPS,
      elapsed: t,
      a: { state: stateA, pos: poseA.pos, tgt: poseA.tgt, fov: poseA.fov },
      b: { state: stateB, pos: poseB.pos, tgt: poseB.tgt, fov: poseB.fov },
      overlay,
    };
  }

  // Intra-shot cross-dissolve (4 styles, 4 seasons, rain->night)
  if (subB.subBlend) {
    const stateA = buildStateFrom(shot, subB.subBlend.prev);
    stateA.doors = poseB.doors;
    return {
      mode: 'dissolve',
      alpha: subB.subBlend.alpha,
      instantDoors,
      dt: 1 / FPS,
      elapsed: t,
      a: { state: stateA, pos: poseB.pos, tgt: poseB.tgt, fov: poseB.fov },
      b: { state: stateB, pos: poseB.pos, tgt: poseB.tgt, fov: poseB.fov },
      overlay,
    };
  }

  // Shot 03: Architectural Clay -> PBR horizontal wipe
  if (shot.clayWipe) {
    const { startU, endU } = shot.clayWipe;
    if (poseB.uLinear < startU) {
      stateB.clay = true;
    } else if (poseB.uLinear <= endU) {
      const wipe = smoothstep01((poseB.uLinear - startU) / (endU - startU));
      const stateA = { ...stateB, clay: true };
      const statePbr = { ...stateB, clay: false };
      return {
        mode: 'wipe',
        wipe,
        instantDoors,
        dt: 1 / FPS,
        elapsed: t,
        a: { state: stateA, pos: poseB.pos, tgt: poseB.tgt, fov: poseB.fov },
        b: { state: statePbr, pos: poseB.pos, tgt: poseB.tgt, fov: poseB.fov },
        overlay,
      };
    }
  }

  return {
    mode: 'single',
    instantDoors,
    dt: 1 / FPS,
    elapsed: t,
    a: { state: stateB, pos: poseB.pos, tgt: poseB.tgt, fov: poseB.fov },
    overlay,
  };
}

async function createCdpClient(port) {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      const targets = await res.json();
      const page = targets.find((t) => t.type === 'page');
      if (page?.webSocketDebuggerUrl) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((resolve, reject) => {
          ws.addEventListener('open', resolve, { once: true });
          ws.addEventListener('error', reject, { once: true });
        });
        let nextId = 1;
        const pending = new Map();
        ws.addEventListener('message', (ev) => {
          const msg = JSON.parse(ev.data);
          if (msg.id && pending.has(msg.id)) {
            const { resolve, reject } = pending.get(msg.id);
            pending.delete(msg.id);
            if (msg.error) reject(new Error(msg.error.message));
            else resolve(msg.result);
          }
        });
        const send = (method, params = {}) =>
          new Promise((resolve, reject) => {
            const id = nextId++;
            pending.set(id, { resolve, reject });
            ws.send(JSON.stringify({ id, method, params }));
          });
        return { ws, send };
      }
    } catch {
      // Wait for Chrome DevTools endpoint
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Timed out waiting for Chrome DevTools Protocol');
}

const OVERLAY_SETUP_JS = `(() => {
  if (window.__PROMO_FRAME__) return;

  const style = document.createElement('style');
  style.textContent = \`
    #promo-blend {
      position: fixed; inset: 0; width: 1920px; height: 1080px;
      pointer-events: none; z-index: 8500; display: none;
    }
    #promo-wipe-line {
      position: fixed; top: 0; bottom: 0; width: 2px;
      background: linear-gradient(180deg, rgba(255,255,255,0.2), rgba(255,248,236,0.94), rgba(255,255,255,0.2));
      box-shadow: 0 0 12px rgba(255,248,236,0.72);
      z-index: 8600; display: none; pointer-events: none;
    }
    #promo-overlay {
      position: fixed; inset: 0; pointer-events: none; z-index: 9000;
      font-family: "PingFang SC", "Hiragino Sans GB", "Noto Sans SC", "Microsoft YaHei", sans-serif;
    }
    #promo-tag {
      position: absolute; top: 24px; left: 28px;
      padding: 7px 16px; border-radius: 999px;
      background: rgba(14, 19, 24, 0.56);
      border: 1px solid rgba(255, 255, 255, 0.16);
      backdrop-filter: blur(8px);
      font-size: 13px; letter-spacing: 0.08em; color: rgba(248, 244, 236, 0.94);
      text-shadow: 0 1px 4px rgba(0, 0, 0, 0.45);
    }
    #promo-title {
      position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
      text-align: center; color: #f9f6ef; opacity: 0;
      padding: 22px 44px; border-radius: 16px;
      background: radial-gradient(ellipse at center, rgba(10, 14, 18, 0.54) 0%, rgba(10, 14, 18, 0.0) 78%);
    }
    #promo-title .main {
      font-size: 46px; font-weight: 500; letter-spacing: 0.36em; padding-left: 0.36em;
      text-shadow: 0 3px 20px rgba(0, 0, 0, 0.65);
    }
    #promo-title .sub {
      margin-top: 10px; font-size: 13px; letter-spacing: 0.32em; padding-left: 0.32em;
      color: rgba(244, 238, 224, 0.85);
      text-shadow: 0 2px 12px rgba(0, 0, 0, 0.65);
    }
    #promo-preview-badge {
      position: absolute; bottom: 22px; right: 26px; display: none;
      padding: 6px 14px; border-radius: 8px;
      background: rgba(8, 12, 16, 0.78); border: 1px solid rgba(255, 210, 130, 0.45);
      color: #ffdfa8; font-size: 16px; font-weight: 600; letter-spacing: 0.05em;
    }
    #promo-fade {
      position: absolute; inset: 0; background: #05070a; opacity: 1;
    }
  \`;
  document.head.appendChild(style);

  const blendCanvas = document.createElement('canvas');
  blendCanvas.id = 'promo-blend';
  blendCanvas.width = 1920;
  blendCanvas.height = 1080;
  document.body.appendChild(blendCanvas);
  const blendCtx = blendCanvas.getContext('2d');

  const wipeLine = document.createElement('div');
  wipeLine.id = 'promo-wipe-line';
  document.body.appendChild(wipeLine);

  const overlayRoot = document.createElement('div');
  overlayRoot.id = 'promo-overlay';
  overlayRoot.innerHTML = \`
    <div id="promo-tag"></div>
    <div id="promo-title">
      <div class="main">山水幽居</div>
      <div class="sub">DREAM HOUSE · ARCHITECTURAL FILM</div>
    </div>
    <div id="promo-preview-badge"></div>
    <div id="promo-fade"></div>
  \`;
  document.body.appendChild(overlayRoot);

  const sceneCanvas = document.getElementById('scene-canvas');
  const tagEl = document.getElementById('promo-tag');
  const titleEl = document.getElementById('promo-title');
  const fadeEl = document.getElementById('promo-fade');
  const previewBadgeEl = document.getElementById('promo-preview-badge');

  const applied = {
    style: null,
    cutaway: null,
    clay: null,
    atmoKey: null,
    doors: {},
  };

  function applyState(st, instantDoors) {
    const p = window.__PROMO__;
    if (applied.style !== st.style) {
      p.setStyle(st.style);
      applied.style = st.style;
      applied.cutaway = 'full';
      applied.clay = false;
    }
    if (applied.cutaway !== st.cutaway) {
      p.setCutaway(st.cutaway);
      applied.cutaway = st.cutaway;
    }
    const atmoKey = st.atmo ? \`\${st.atmo.season}|\${st.atmo.weather}|\${st.atmo.timeOfDay}\` : null;
    if (atmoKey && applied.atmoKey !== atmoKey) {
      p.setAtmosphere(st.atmo);
      applied.atmoKey = atmoKey;
    }
    const wantClay = Boolean(st.clay);
    if (applied.clay !== wantClay) {
      p.setClay(wantClay);
      applied.clay = wantClay;
    }
    const wantDoors = st.doors || { Door_Living_Slider: true };
    for (const prevName of Object.keys(applied.doors)) {
      if (!(prevName in wantDoors) && applied.doors[prevName]) {
        p.setDoor(prevName, false, instantDoors);
        applied.doors[prevName] = false;
      }
    }
    for (const [dName, open] of Object.entries(wantDoors)) {
      if (applied.doors[dName] !== open || instantDoors) {
        p.setDoor(dName, open, instantDoors);
        applied.doors[dName] = open;
      }
    }
  }

  window.__PROMO_FRAME__ = (frame) => {
    const p = window.__PROMO__;
    const warmup = frame.warmup || 0;
    if (frame.mode === 'single') {
      applyState(frame.a.state, frame.instantDoors);
      p.setCamera(frame.a.pos, frame.a.tgt, frame.a.fov);
      for (let w = 0; w < warmup; w++) p.stepAndRender(frame.dt, frame.elapsed);
      p.stepAndRender(frame.dt, frame.elapsed);
      blendCanvas.style.display = 'none';
      wipeLine.style.display = 'none';
    } else if (frame.mode === 'dissolve') {
      applyState(frame.a.state, frame.instantDoors);
      p.setCamera(frame.a.pos, frame.a.tgt, frame.a.fov);
      for (let w = 0; w < warmup; w++) p.stepAndRender(frame.dt, frame.elapsed);
      p.stepAndRender(frame.dt, frame.elapsed);
      blendCtx.clearRect(0, 0, 1920, 1080);
      blendCtx.drawImage(sceneCanvas, 0, 0, 1920, 1080);
      blendCanvas.style.display = 'block';
      blendCanvas.style.clipPath = 'none';
      blendCanvas.style.opacity = String(Math.max(0, Math.min(1, 1 - frame.alpha)).toFixed(4));
      wipeLine.style.display = 'none';

      applyState(frame.b.state, frame.instantDoors);
      p.setCamera(frame.b.pos, frame.b.tgt, frame.b.fov);
      p.renderOnly();
    } else if (frame.mode === 'wipe') {
      const pct = (frame.wipe * 100).toFixed(2);
      applyState(frame.a.state, frame.instantDoors);
      p.setCamera(frame.a.pos, frame.a.tgt, frame.a.fov);
      p.stepAndRender(frame.dt, frame.elapsed);
      blendCtx.clearRect(0, 0, 1920, 1080);
      blendCtx.drawImage(sceneCanvas, 0, 0, 1920, 1080);
      blendCanvas.style.display = 'block';
      blendCanvas.style.opacity = '1';
      blendCanvas.style.clipPath = \`inset(0 0 0 \${pct}%)\`;
      wipeLine.style.display = 'block';
      wipeLine.style.left = \`\${pct}%\`;

      applyState(frame.b.state, frame.instantDoors);
      p.setCamera(frame.b.pos, frame.b.tgt, frame.b.fov);
      p.renderOnly();
    }

    tagEl.textContent = frame.overlay.tag || '';
    tagEl.style.display = frame.overlay.tag ? 'block' : 'none';
    titleEl.style.opacity = frame.overlay.titleOpacity.toFixed(3);
    fadeEl.style.opacity = frame.overlay.masterFade.toFixed(3);

    if (frame.previewBadge) {
      previewBadgeEl.style.display = 'block';
      previewBadgeEl.textContent = frame.previewBadge;
    } else {
      previewBadgeEl.style.display = 'none';
    }
  };
})()`;

async function prewarmHdris(cdp) {
  for (const timeOfDay of ['morning', 'sunset', 'afternoon']) {
    await cdp.send('Runtime.evaluate', {
      expression: `window.__PROMO__.setAtmosphere({ timeOfDay: ${JSON.stringify(timeOfDay)} });`,
    });
    await new Promise((r) => setTimeout(r, 500));
  }
  await cdp.send('Runtime.evaluate', {
    expression: `window.__PROMO__.setStyle('jiangnan'); window.__PROMO__.resetDoors();`,
  });
  await new Promise((r) => setTimeout(r, 150));
}

function buildContactSheets() {
  const inputs1 = [];
  const inputs2 = [];
  for (let i = 0; i < PREVIEW_SAMPLES.length; i++) {
    const file = path.join(PREVIEW_DIR, `frame_${String(i + 1).padStart(2, '0')}.jpg`);
    if (i < 15) inputs1.push(file);
    else inputs2.push(file);
  }
  const renderSheet = (files, outPath) => {
    const listFile = `${outPath}.txt`;
    fs.writeFileSync(listFile, files.map((f) => `file '${f}'`).join('\n'));
    const res = spawnSync('ffmpeg', [
      '-y', '-f', 'concat', '-safe', '0', '-i', listFile,
      '-vf', 'scale=640:360,pad=640:405:0:22:color=#0c1016,tile=3x5',
      '-frames:v', '1', '-q:v', '3', outPath,
    ], { encoding: 'utf8' });
    fs.rmSync(listFile, { force: true });
    if (res.status !== 0) {
      throw new Error(`ffmpeg contact sheet failed: ${res.stderr}`);
    }
  };
  renderSheet(inputs1, '/tmp/promo_contact_sheet_1.jpg');
  renderSheet(inputs2, '/tmp/promo_contact_sheet_2.jpg');
  console.log('Contact sheets written:');
  console.log('  /tmp/promo_contact_sheet_1.jpg (keyframes 1-15)');
  console.log('  /tmp/promo_contact_sheet_2.jpg (keyframes 16-30)');
}

async function runPreview(cdp) {
  fs.rmSync(PREVIEW_DIR, { recursive: true, force: true });
  fs.mkdirSync(PREVIEW_DIR, { recursive: true });

  for (let i = 0; i < PREVIEW_SAMPLES.length; i++) {
    const sample = PREVIEW_SAMPLES[i];
    const plan = evaluateFramePlan(sample.t, { instantDoors: true });
    plan.warmup = 8;
    plan.overlay.masterFade = 0;
    plan.overlay.titleOpacity = 0;
    plan.previewBadge = `#${String(i + 1).padStart(2, '0')} · t=${sample.t.toFixed(1)}s · ${sample.label}`;

    await cdp.send('Runtime.evaluate', {
      expression: `window.__PROMO_FRAME__(${JSON.stringify(plan)})`,
    });
    const shot = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 92 });
    const outFile = path.join(PREVIEW_DIR, `frame_${String(i + 1).padStart(2, '0')}.jpg`);
    fs.writeFileSync(outFile, Buffer.from(shot.data, 'base64'));
    console.log(`  Preview [${i + 1}/${PREVIEW_SAMPLES.length}] t=${sample.t.toFixed(1)}s -> ${outFile}`);
  }
  buildContactSheets();
}

async function runFullRender(cdp) {
  if (!fs.existsSync(AUDIO_M4A)) {
    throw new Error(`Missing audio master ${AUDIO_M4A}; run scripts/generate_promo_audio.py first`);
  }
  fs.mkdirSync(path.dirname(OUT_MP4), { recursive: true });

  const ffmpeg = spawn('ffmpeg', [
    '-y',
    '-f', 'image2pipe',
    '-vcodec', 'mjpeg',
    '-framerate', String(FPS),
    '-i', '-',
    '-i', AUDIO_M4A,
    '-map', '0:v',
    '-map', '1:a',
    '-c:v', 'libx264',
    '-preset', 'slow',
    '-crf', '23',
    '-maxrate', '4.4M',
    '-bufsize', '8.8M',
    '-pix_fmt', 'yuv420p',
    '-c:a', 'copy',
    '-shortest',
    '-movflags', '+faststart',
    OUT_MP4,
  ], { stdio: ['pipe', 'ignore', 'pipe'] });

  let ffStderr = '';
  ffmpeg.stderr.on('data', (d) => { ffStderr += d.toString(); });

  const tStart = Date.now();
  let lastWeather = null;
  for (let f = 0; f < TOTAL_FRAMES; f++) {
    const t = f / FPS;
    const plan = evaluateFramePlan(t, { instantDoors: false });
    const targetWeather = plan.b?.state?.atmo?.weather || plan.a.state.atmo.weather;
    if (lastWeather !== targetWeather) {
      plan.warmup = 10;
      lastWeather = targetWeather;
    }

    await cdp.send('Runtime.evaluate', {
      expression: `window.__PROMO_FRAME__(${JSON.stringify(plan)})`,
    });
    const shot = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 92 });
    const buf = Buffer.from(shot.data, 'base64');
    if (!ffmpeg.stdin.write(buf)) {
      await once(ffmpeg.stdin, 'drain');
    }

    if ((f + 1) % 240 === 0 || f === TOTAL_FRAMES - 1) {
      const elapsedSec = ((Date.now() - tStart) / 1000).toFixed(1);
      console.log(`  Rendered frame ${f + 1}/${TOTAL_FRAMES} (video ${(f + 1) / FPS}s, wall ${elapsedSec}s)`);
    }
  }

  ffmpeg.stdin.end();
  const [code] = await once(ffmpeg, 'close');
  if (code !== 0) {
    throw new Error(`ffmpeg exited with code ${code}: ${ffStderr.slice(-600)}`);
  }
  console.log(`Tour video written to: ${OUT_MP4}`);
}

async function main() {
  const profileDir = '/tmp/promo_chrome_profile';
  fs.rmSync(profileDir, { recursive: true, force: true });

  const chrome = spawn(CHROME_BIN, [
    '--headless=new',
    '--use-gl=angle',
    '--use-angle=metal',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--disable-gpu-vsync',
    '--hide-scrollbars',
    '--no-first-run',
    '--no-default-browser-check',
    `--user-data-dir=${profileDir}`,
    `--remote-debugging-port=${CDP_PORT}`,
    '--window-size=1920,1080',
    'about:blank',
  ], { stdio: 'ignore' });

  let cdp = null;
  try {
    cdp = await createCdpClient(CDP_PORT);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1920,
      height: 1080,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await cdp.send('Page.navigate', { url: TARGET_URL });

    let ready = false;
    for (let i = 0; i < 120; i++) {
      const r = await cdp.send('Runtime.evaluate', {
        expression: 'Boolean(window.__PROMO__ && window.__PROMO__.isReady())',
        returnByValue: true,
      });
      if (r.result?.value) {
        ready = true;
        break;
      }
      await new Promise((res) => setTimeout(res, 250));
    }
    if (!ready) throw new Error('3D viewer failed to become ready');

    await cdp.send('Runtime.evaluate', { expression: OVERLAY_SETUP_JS });
    await prewarmHdris(cdp);

    if (PREVIEW_MODE) {
      await runPreview(cdp);
    } else {
      await runFullRender(cdp);
    }
  } finally {
    try { cdp?.ws?.close(); } catch {}
    try { chrome?.kill('SIGKILL'); } catch {}
    fs.rmSync(profileDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
