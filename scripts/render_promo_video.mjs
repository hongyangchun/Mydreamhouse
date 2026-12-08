/**
 * Render a 150-second (3,600 frames @ 24 fps) 1920x1080 5-Act architectural
 * documentary tour (`renders/dream_house_tour_2min.mp4`) featuring dynamic FOV
 * lens grammar, Catmull-Rom curved camera splines, Clay-to-PBR wipe,
 * same-frame cross-dissolves, live interactive doors, and seasonal ecology.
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
const TOTAL_FRAMES = FPS * TOTAL_SEC;
const DEFAULT_DISSOLVE_SEC = 0.55;
const PREVIEW_MODE = process.argv.includes('--preview');

const ATMO = {
  springMist: { season: 'spring', weather: 'mist', timeOfDay: 'morning' },
  springMorn: { season: 'spring', weather: 'clear', timeOfDay: 'morning' },
  springAft: { season: 'spring', weather: 'clear', timeOfDay: 'afternoon' },
  summerAft: { season: 'summer', weather: 'clear', timeOfDay: 'afternoon' },
  autumnSun: { season: 'autumn', weather: 'clear', timeOfDay: 'sunset' },
  winterSnow: { season: 'winter', weather: 'snow', timeOfDay: 'afternoon' },
  springRain: { season: 'spring', weather: 'rain', timeOfDay: 'afternoon' },
  summerNight: { season: 'summer', weather: 'clear', timeOfDay: 'night' },
};

const SHOTS = [
  { id: '01_forest_arrival', t0: 0, t1: 10, dissolveIn: 0, style: 'jiangnan', cutaway: 'full', ease: 'sine', atmo: ATMO.springMist,
    pos: [[-16.9, 1.9, -86], [-16.9, 2.1, -60], [-17.4, 2.4, -32], [-17.8, 2.15, -13.2]],
    tgt: [[-16.5, 1.8, -72], [-16.6, 2.3, -34], [-15.8, 2.4, -14], [-12.6, 2.55, -12.6]], fov: [42, 42], tag: '一 · 归隐入林 · 深林私径与晨雾抵达' },
  { id: '02_lake_establishing', t0: 10, t1: 22, dissolveIn: 0.65, style: 'jiangnan', cutaway: 'full', ease: 'sine', atmo: ATMO.springMorn,
    pos: [[0, 1.8, 43], [5.5, 5.2, 37.5], [16.5, 13.5, 31], [25.5, 19.5, 25]],
    tgt: [[0, 3.2, -3.5], [0, 3.4, -4], [-0.5, 3.4, -4.5], [-1, 3, -5]], fov: [32, 39], tag: '一 · 归隐入林 · 背林面湖与中轴全景' },
  { id: '03_clay_to_pbr', t0: 22, t1: 31, dissolveIn: 0.65, style: 'jiangnan', cutaway: 'full', ease: 'linear', atmo: ATMO.springAft,
    pos: [[24, 13.8, 17.5], [21.5, 12.6, 20.5], [18, 11.8, 22.8]],
    tgt: [[-0.5, 3.8, -5.5], [-0.5, 3.9, -5.8], [-0.5, 4, -6]], fov: [38, 37], clayWipe: { startU: 0.28, endU: 0.72 }, tag: '二 · 建筑形体 · 素模体块与材质诞生' },
  { id: '04_four_styles', t0: 31, t1: 46, dissolveIn: 0, cutaway: 'full', ease: 'linear', atmo: ATMO.springAft,
    pos: [[18, 11.8, 22.8], [6.5, 11.2, 25], [-5.5, 11.4, 24.8], [-15.5, 12.2, 22]],
    tgt: [[-0.5, 4, -6], [-0.5, 4, -6], [-0.5, 4, -5.8], [-0.5, 4, -5.5]], fov: [37, 37], subDissolve: 0.6,
    subStates: [
      { t0: 31, t1: 34.75, style: 'jiangnan', tag: '二 · 四风格演绎 · 江南苏韵（黛瓦粉墙）' },
      { t0: 34.75, t1: 38.5, style: 'nordic', tag: '二 · 四风格演绎 · 北欧森居（墨松焦木）' },
      { t0: 38.5, t1: 42.25, style: 'tuscan', tag: '二 · 四风格演绎 · 托斯卡纳（暖赭陶瓦）' },
      { t0: 42.25, t1: 46, style: 'modern', tag: '二 · 四风格演绎 · 现代灰墅（清水钛金）' },
    ] },
  { id: '05_cutaway_2f', t0: 46, t1: 56, dissolveIn: 0.65, style: 'jiangnan', cutaway: '2f', ease: 'sine', atmo: ATMO.springAft,
    pos: [[-16, 23.5, 16], [-5, 26.5, 19.5], [10, 25, 16.5], [17, 22.5, 11.5]],
    tgt: [[-2.5, 4.6, -7.8], [-1, 4.6, -7.2], [1.5, 4.6, -6.8], [2, 4.6, -6.5]], fov: [35, 35], tag: '三 · 空间解剖 · 二层L型主套、私汤与双翼露台' },
  { id: '06_cutaway_1f', t0: 56, t1: 66, dissolveIn: 0.6, style: 'jiangnan', cutaway: '1f', ease: 'sine', atmo: ATMO.springAft,
    pos: [[15, 22, 15.5], [4, 29, 14.5], [-2.5, 36.5, 9], [-1.5, 39.5, 3.5]],
    tgt: [[0, 1.4, -4.8], [-0.5, 1.2, -5], [-1, 1, -5], [-1, 1, -5]], fov: [36, 38], tag: '三 · 空间解剖 · 一层U型合院与全室动线' },
  { id: '07_living_courtyard', t0: 66, t1: 79, dissolveIn: 0.65, style: 'jiangnan', cutaway: 'full', ease: 'sine', atmo: ATMO.springAft,
    pos: [[1.8, 1.82, -10.4], [0.2, 1.8, -8.8], [-1.35, 1.82, -7], [-1.65, 1.88, -2.8], [-0.4, 2.15, 5.2]],
    tgt: [[-4.6, 1.45, -10.15], [-2.4, 1.5, -7.5], [0.8, 1.85, -2.5], [1.8, 2.55, -2.2], [1.4, 3.45, -4.5]], fov: [54, 52, 46], tag: '四 · 室内漫游 · 无柱客厅壁炉与穿门入樱庭' },
  { id: '08_west_kitchen_dining', t0: 79, t1: 89, dissolveIn: 0.55, style: 'jiangnan', cutaway: 'full', ease: 'sine', atmo: ATMO.springAft,
    pos: [[-8.2, 1.85, -6.2], [-8.3, 1.82, -3.4], [-8.4, 1.78, -1.2], [-8.8, 1.78, 0.2]],
    tgt: [[-11, 1.3, -4.2], [-10.5, 1.25, -1.2], [-10.6, 1.18, 0.85], [-11.4, 1.25, 2.8]], fov: [54, 52], tag: '四 · 室内漫游 · 中西餐厨与八人观湖餐厅' },
  { id: '09_east_study_gym', t0: 89, t1: 98, dissolveIn: 0.55, style: 'jiangnan', cutaway: 'full', ease: 'sine', atmo: ATMO.springAft,
    pos: [[8.15, 1.85, -5.8], [8.25, 1.82, -3.2], [8.3, 1.8, -0.6], [8.55, 1.78, 1.8]],
    tgt: [[10.9, 1.25, -4], [11.2, 1.28, -1.8], [11.9, 1.25, 0.3], [11.4, 1.22, 3]], fov: [54, 52], tag: '四 · 室内漫游 · 观林书房与观湖健身' },
  { id: '10_master_bath_onsen', t0: 98, t1: 110, dissolveIn: 0.55, style: 'jiangnan', cutaway: 'full', ease: 'sine', atmo: ATMO.springMorn,
    doorEvents: [{ name: 'Door_Onsen_2F', openAt: 0.42 }],
    pos: [[-1.2, 5.65, -9.6], [-3.8, 5.65, -12.4], [-5.4, 5.62, -12.68], [-7.8, 5.62, -12.15], [-10, 5.6, -11.82], [-11.2, 5.55, -11.35]],
    tgt: [[-2.6, 5.15, -13.1], [-5.5, 5.3, -12.7], [-7.8, 4.95, -13.5], [-10.2, 5.1, -12.3], [-11.55, 4.95, -13.25], [-11.65, 4.88, -13.35]], fov: [54, 52], tag: '四 · 室内漫游 · 主卧套房、浴缸与推门见私汤' },
  { id: '11_skybridge_treehouse', t0: 110, t1: 118, dissolveIn: 0.55, style: 'jiangnan', cutaway: 'full', ease: 'sine', atmo: ATMO.springAft,
    doorEvents: [{ name: 'Door_Skybridge_2F', openAt: 0.06 }],
    pos: [[8.4, 5.65, -13.65], [10.85, 5.62, -13.65], [11.2, 5.55, -15.4], [11.1, 5.38, -18.6], [10.85, 5.25, -20.6]],
    tgt: [[11.15, 5.3, -14.2], [11.2, 5.2, -19.5], [11.1, 5.05, -21.4], [10.5, 4.9, -21.75], [9.95, 4.82, -21.85]], fov: [50, 52], tag: '四 · 室内漫游 · 树梢空中吊桥与古树屋书斋' },
  { id: '12_east_zen_wisteria', t0: 118, t1: 124.5, dissolveIn: 0.55, style: 'jiangnan', cutaway: 'full', ease: 'sine', atmo: ATMO.springAft,
    pos: [[15.2, 2.35, 1.8], [17, 2.05, 0.8], [19, 1.85, -0.5]], tgt: [[18.2, 1.2, -4.8], [21.2, 1.65, -1.8], [22.8, 1.75, -1.3]], fov: [42, 42], tag: '五 · 园林四季 · 东园枯山水与紫藤茶亭' },
  { id: '13_west_pavilion_waterfall', t0: 124.5, t1: 131, dissolveIn: 0.55, style: 'jiangnan', cutaway: 'full', ease: 'sine', atmo: ATMO.springAft,
    pos: [[-16.2, 2, 17.6], [-13.8, 2.9, 14.2], [-13.5, 3.8, 9.6]], tgt: [[-21.2, 1.5, 11.5], [-22, 2.2, 6.8], [-22, 2.4, 6.8]], fov: [40, 40], tag: '五 · 园林四季 · 西畔瀑布与八角飞檐红亭' },
  { id: '14_four_seasons', t0: 131, t1: 141, dissolveIn: 0.65, style: 'jiangnan', cutaway: 'full', ease: 'linear',
    pos: [[12.5, 6.2, 18], [6, 5.2, 14], [-2, 4.6, 11.5]], tgt: [[-0.5, 3.2, -4.5], [-0.5, 3.2, -4.5], [-0.5, 3.2, -4.5]], fov: [40, 40], subDissolve: 0.6,
    subStates: [
      { t0: 131, t1: 133.5, atmo: ATMO.springAft, tag: '五 · 四季流转 · 阳春樱绽' },
      { t0: 133.5, t1: 136, atmo: ATMO.summerAft, tag: '五 · 四季流转 · 盛夏浓荫' },
      { t0: 136, t1: 138.5, atmo: ATMO.autumnSun, tag: '五 · 四季流转 · 金秋霜枫' },
      { t0: 138.5, t1: 141, atmo: ATMO.winterSnow, tag: '五 · 四季流转 · 寒冬瑞雪与炊烟' },
    ] },
  { id: '15_rain_night_finale', t0: 141, t1: 150, dissolveIn: 0.65, style: 'jiangnan', cutaway: 'full', ease: 'sine',
    pos: [[12.5, 4.2, 16.5], [9, 4.8, 21.5], [4, 8.2, 32.5], [0.5, 12.2, 42.5]],
    tgt: [[-0.5, 2.8, -4], [-0.5, 2.8, -4.5], [0, 2.6, -5], [0, 2.5, -5.5]], fov: [42, 36], subDissolve: 1.0,
    subStates: [
      { t0: 141, t1: 144.5, atmo: ATMO.springRain, tag: '五 · 烟雨星夜 · 江南细雨润青瓦' },
      { t0: 144.5, t1: 150, atmo: ATMO.summerNight, tag: '五 · 烟雨星夜 · 静谧星夜与流萤' },
    ] },
];

const PREVIEW_SAMPLES = [
  ['01_forest_start', 1.8, '01 林径晨雾'], ['02_forest_end', 8.5, '01 抵达入口'], ['03_lake_axis', 11.2, '02 临湖中轴'],
  ['04_lake_crane', 20.0, '02 全景拉升'], ['05_clay_pure', 23.2, '03 建筑素模'], ['06_clay_wipe', 26.5, '03 素模转实景'],
  ['07_style_jiangnan', 32.5, '04 江南苏韵'], ['08_style_nordic', 36.6, '04 北欧森居'], ['09_style_tuscan', 40.3, '04 托斯卡纳'],
  ['10_style_modern', 44.2, '04 现代灰墅'], ['11_cutaway_2f', 51.0, '05 二层剖切'], ['12_cutaway_1f', 61.5, '06 一层剖切'],
  ['13_living_hearth', 67.8, '07 客厅壁炉'], ['14_living_doorway', 72.5, '07 穿推拉门'], ['15_courtyard_cherry', 77.5, '07 中庭樱花'],
  ['16_kitchen_island', 81.2, '08 厨区中岛'], ['17_dining_lake', 87.2, '08 观湖餐厅'], ['18_study_bookcase', 90.8, '09 满墙书房'],
  ['19_gym_lake', 96.2, '09 观湖健身'], ['20_master_bed', 99.6, '10 二层主卧'], ['21_master_tub', 103.5, '10 推门见私汤'],
  ['22_onsen_steam', 108.5, '10 半室外私汤'], ['23_skybridge', 113.5, '11 空中吊桥'], ['24_treehouse_study', 116.8, '11 古树屋内'],
  ['25_east_zen', 121.5, '12 东园紫藤'], ['26_west_pavilion', 128.5, '13 红亭瀑布'], ['27_season_autumn', 137.2, '14 金秋黄昏'],
  ['28_season_winter', 139.8, '14 寒冬瑞雪'], ['29_spring_rain', 142.6, '15 江南细雨'], ['30_night_fireflies', 147.8, '15 星夜流萤'],
].map(([id, t, label]) => ({ id, t, label }));

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const lerp = (a, b, u) => a + (b - a) * u;
const smoothstep01 = (u) => { const c = clamp01(u); return c * c * (3 - 2 * c); };

function easeShot(u, mode = 'sine') {
  const c = clamp01(u);
  if (mode === 'linear') return c;
  if (mode === 'easeOut') return 1 - (1 - c) ** 3;
  if (mode === 'easeInOutQuad') return c < 0.5 ? 2 * c * c : 1 - ((-2 * c + 2) ** 2) / 2;
  return 0.5 - 0.5 * Math.cos(Math.PI * c);
}

function evalSpline(pts, u) {
  const n = pts.length;
  if (n === 1) return [...pts[0]];
  const c = clamp01(u);
  if (n === 2) return [0, 1, 2].map((k) => lerp(pts[0][k], pts[1][k], c));
  const seg = c * (n - 1);
  const i = Math.min(n - 2, Math.floor(seg));
  const t = seg - i;
  const [p0, p1, p2, p3] = [pts[Math.max(0, i - 1)], pts[i], pts[i + 1], pts[Math.min(n - 1, i + 2)]];
  return [0, 1, 2].map((k) => 0.5 * (
    2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t * t * t
  ));
}

function evalScalar(vals, u) {
  if (!Array.isArray(vals)) return vals;
  if (vals.length === 1) return vals[0];
  const seg = clamp01(u) * (vals.length - 1);
  const i = Math.min(vals.length - 2, Math.floor(seg));
  return lerp(vals[i], vals[i + 1], seg - i);
}

function resolveDoorsForShot(shot, u) {
  const doors = { Door_Living_Slider: true };
  for (const ev of shot.doorEvents || []) doors[ev.name] = u >= ev.openAt;
  return doors;
}

function resolveSubState(shot, t) {
  if (!shot.subStates) return { style: shot.style, cutaway: shot.cutaway, atmo: shot.atmo, tag: shot.tag, subBlend: null };
  const subs = shot.subStates;
  const rawIdx = subs.findIndex((s) => t >= s.t0 && t < s.t1);
  const subIdx = rawIdx === -1 ? subs.length - 1 : rawIdx;
  const cur = subs[subIdx];
  const d = shot.subDissolve ?? 0.55;
  const prev = subIdx > 0 ? subs[subIdx - 1] : null;
  const subBlend = prev && d > 0 && t - cur.t0 < d ? { prev, alpha: smoothstep01((t - cur.t0) / d) } : null;
  return { style: cur.style ?? shot.style, cutaway: cur.cutaway ?? shot.cutaway, atmo: cur.atmo ?? shot.atmo, tag: cur.tag ?? shot.tag, subBlend };
}

function evalShotPose(shot, t) {
  const uLinear = clamp01((t - shot.t0) / Math.max(0.001, shot.t1 - shot.t0));
  const u = easeShot(uLinear, shot.ease);
  return { uLinear, pos: evalSpline(shot.pos, u), tgt: evalSpline(shot.tgt, u), fov: evalScalar(shot.fov, u), doors: resolveDoorsForShot(shot, uLinear) };
}

const buildStateFrom = (shot, sub, doors) => ({
  style: sub.style ?? shot.style ?? 'jiangnan', cutaway: sub.cutaway ?? shot.cutaway ?? 'full', clay: false, atmo: sub.atmo ?? shot.atmo, doors,
});

function computeTitleOpacity(t) {
  for (const [s, fIn, fOut, e] of [[0.9, 1.7, 4.0, 4.8], [145.2, 146.0, 148.2, 149.2]]) {
    if (t >= s && t <= e) return t < fIn ? smoothstep01((t - s) / (fIn - s)) : (t > fOut ? smoothstep01((e - t) / (e - fOut)) : 1);
  }
  return 0;
}

const computeMasterFade = (t) => (t < 0.9 ? clamp01(1 - t / 0.9) : (t > TOTAL_SEC - 1.6 ? smoothstep01((t - (TOTAL_SEC - 1.6)) / 1.6) : 0));

function evaluateFramePlan(t, { instantDoors = false } = {}) {
  let shotIdx = SHOTS.findIndex((s) => t >= s.t0 && t < s.t1);
  if (shotIdx === -1) shotIdx = SHOTS.length - 1;
  const shot = SHOTS[shotIdx];
  const poseB = evalShotPose(shot, t);
  const subB = resolveSubState(shot, t);
  const stateB = buildStateFrom(shot, subB, poseB.doors);
  const base = { instantDoors, dt: 1 / FPS, elapsed: t, overlay: { tag: subB.tag, titleOpacity: computeTitleOpacity(t), masterFade: computeMasterFade(t) } };
  const frameB = { state: stateB, pos: poseB.pos, tgt: poseB.tgt, fov: poseB.fov };

  const prevShot = shotIdx > 0 ? SHOTS[shotIdx - 1] : null;
  const dIn = shot.dissolveIn ?? (shotIdx === 0 ? 0 : DEFAULT_DISSOLVE_SEC);
  if (prevShot && dIn > 0 && t - shot.t0 < dIn) {
    const poseA = evalShotPose(prevShot, t);
    const subA = resolveSubState(prevShot, prevShot.t1 - 0.001);
    return { ...base, mode: 'dissolve', alpha: smoothstep01((t - shot.t0) / dIn), a: { state: buildStateFrom(prevShot, subA, poseA.doors), pos: poseA.pos, tgt: poseA.tgt, fov: poseA.fov }, b: frameB };
  }
  if (subB.subBlend) {
    return { ...base, mode: 'dissolve', alpha: subB.subBlend.alpha, a: { state: buildStateFrom(shot, subB.subBlend.prev, poseB.doors), pos: poseB.pos, tgt: poseB.tgt, fov: poseB.fov }, b: frameB };
  }
  if (shot.clayWipe) {
    const { startU, endU } = shot.clayWipe;
    if (poseB.uLinear < startU) stateB.clay = true;
    else if (poseB.uLinear <= endU) {
      return { ...base, mode: 'wipe', wipe: smoothstep01((poseB.uLinear - startU) / (endU - startU)), a: { state: { ...stateB, clay: true }, pos: poseB.pos, tgt: poseB.tgt, fov: poseB.fov }, b: { state: { ...stateB, clay: false }, pos: poseB.pos, tgt: poseB.tgt, fov: poseB.fov } };
    }
  }
  return { ...base, mode: 'single', a: frameB };
}

async function createCdpClient(port) {
  for (let i = 0; i < 40; i++) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const page = targets.find((t) => t.type === 'page');
      if (page?.webSocketDebuggerUrl) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', reject, { once: true }); });
        let nextId = 1;
        const pending = new Map();
        ws.addEventListener('message', (ev) => {
          const msg = JSON.parse(ev.data);
          if (!msg.id || !pending.has(msg.id)) return;
          const { resolve, reject } = pending.get(msg.id);
          pending.delete(msg.id);
          if (msg.error) reject(new Error(msg.error.message));
          else resolve(msg.result);
        });
        const send = (method, params = {}) => new Promise((resolve, reject) => {
          const id = nextId++;
          pending.set(id, { resolve, reject });
          ws.send(JSON.stringify({ id, method, params }));
        });
        return { ws, send };
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Timed out waiting for Chrome DevTools Protocol');
}

const OVERLAY_SETUP_JS = `(() => {
  if (window.__PROMO_FRAME__) return;
  const style = document.createElement('style');
  style.textContent = \`
    #promo-blend { position:fixed; inset:0; width:1920px; height:1080px; pointer-events:none; z-index:8500; display:none; }
    #promo-wipe-line { position:fixed; top:0; bottom:0; width:2px; background:linear-gradient(180deg, rgba(255,255,255,.2), rgba(255,248,236,.94), rgba(255,255,255,.2)); box-shadow:0 0 12px rgba(255,248,236,.72); z-index:8600; display:none; pointer-events:none; }
    #promo-overlay { position:fixed; inset:0; pointer-events:none; z-index:9000; font-family:"PingFang SC","Hiragino Sans GB","Noto Sans SC","Microsoft YaHei",sans-serif; }
    #promo-tag { position:absolute; top:24px; left:28px; padding:7px 16px; border-radius:999px; background:rgba(14,19,24,.56); border:1px solid rgba(255,255,255,.16); backdrop-filter:blur(8px); font-size:13px; letter-spacing:.08em; color:rgba(248,244,236,.94); text-shadow:0 1px 4px rgba(0,0,0,.45); }
    #promo-title { position:absolute; left:50%; top:50%; transform:translate(-50%,-50%); text-align:center; color:#f9f6ef; opacity:0; padding:22px 44px; border-radius:16px; background:radial-gradient(ellipse at center, rgba(10,14,18,.54) 0%, rgba(10,14,18,0) 78%); }
    #promo-title .main { font-size:46px; font-weight:500; letter-spacing:.36em; padding-left:.36em; text-shadow:0 3px 20px rgba(0,0,0,.65); }
    #promo-title .sub { margin-top:10px; font-size:13px; letter-spacing:.32em; padding-left:.32em; color:rgba(244,238,224,.85); text-shadow:0 2px 12px rgba(0,0,0,.65); }
    #promo-preview-badge { position:absolute; bottom:22px; right:26px; display:none; padding:6px 14px; border-radius:8px; background:rgba(8,12,16,.78); border:1px solid rgba(255,210,130,.45); color:#ffdfa8; font-size:16px; font-weight:600; letter-spacing:.05em; }
    #promo-fade { position:absolute; inset:0; background:#05070a; opacity:1; }
  \`;
  document.head.appendChild(style);
  const blendCanvas = Object.assign(document.createElement('canvas'), { id: 'promo-blend', width: 1920, height: 1080 });
  const wipeLine = Object.assign(document.createElement('div'), { id: 'promo-wipe-line' });
  const overlayRoot = Object.assign(document.createElement('div'), {
    id: 'promo-overlay',
    innerHTML: '<div id="promo-tag"></div><div id="promo-title"><div class="main">山水幽居</div><div class="sub">DREAM HOUSE · ARCHITECTURAL FILM</div></div><div id="promo-preview-badge"></div><div id="promo-fade"></div>',
  });
  document.body.append(blendCanvas, wipeLine, overlayRoot);
  const blendCtx = blendCanvas.getContext('2d');
  const sceneCanvas = document.getElementById('scene-canvas');
  const [tagEl, titleEl, fadeEl, previewBadgeEl] = ['promo-tag', 'promo-title', 'promo-fade', 'promo-preview-badge'].map((id) => document.getElementById(id));
  const applied = { style: null, cutaway: null, clay: null, atmoKey: null, doors: {} };

  function applyState(st, instantDoors) {
    const p = window.__PROMO__;
    if (applied.style !== st.style) { p.setStyle(st.style); applied.style = st.style; applied.cutaway = 'full'; applied.clay = false; }
    if (applied.cutaway !== st.cutaway) { p.setCutaway(st.cutaway); applied.cutaway = st.cutaway; }
    const atmoKey = st.atmo ? \`\${st.atmo.season}|\${st.atmo.weather}|\${st.atmo.timeOfDay}\` : null;
    if (atmoKey && applied.atmoKey !== atmoKey) { p.setAtmosphere(st.atmo); applied.atmoKey = atmoKey; }
    const wantClay = Boolean(st.clay);
    if (applied.clay !== wantClay) { p.setClay(wantClay); applied.clay = wantClay; }
    const wantDoors = st.doors || { Door_Living_Slider: true };
    for (const prev of Object.keys(applied.doors)) if (!(prev in wantDoors) && applied.doors[prev]) { p.setDoor(prev, false, instantDoors); applied.doors[prev] = false; }
    for (const [dName, open] of Object.entries(wantDoors)) if (applied.doors[dName] !== open || instantDoors) { p.setDoor(dName, open, instantDoors); applied.doors[dName] = open; }
  }

  window.__PROMO_FRAME__ = (frame) => {
    const p = window.__PROMO__;
    const warmup = frame.warmup || 0;
    applyState(frame.a.state, frame.instantDoors);
    p.setCamera(frame.a.pos, frame.a.tgt, frame.a.fov);
    for (let w = 0; w < warmup; w++) p.stepAndRender(frame.dt, frame.elapsed);
    p.stepAndRender(frame.dt, frame.elapsed);

    if (frame.mode === 'single') {
      blendCanvas.style.display = 'none';
      wipeLine.style.display = 'none';
    } else {
      blendCtx.clearRect(0, 0, 1920, 1080);
      blendCtx.drawImage(sceneCanvas, 0, 0, 1920, 1080);
      blendCanvas.style.display = 'block';
      if (frame.mode === 'dissolve') {
        blendCanvas.style.clipPath = 'none';
        blendCanvas.style.opacity = String(Math.max(0, Math.min(1, 1 - frame.alpha)).toFixed(4));
        wipeLine.style.display = 'none';
      } else {
        const pct = (frame.wipe * 100).toFixed(2);
        blendCanvas.style.opacity = '1';
        blendCanvas.style.clipPath = \`inset(0 0 0 \${pct}%)\`;
        wipeLine.style.display = 'block';
        wipeLine.style.left = \`\${pct}%\`;
      }
      applyState(frame.b.state, frame.instantDoors);
      p.setCamera(frame.b.pos, frame.b.tgt, frame.b.fov);
      p.renderOnly();
    }

    tagEl.textContent = frame.overlay.tag || '';
    tagEl.style.display = frame.overlay.tag ? 'block' : 'none';
    titleEl.style.opacity = frame.overlay.titleOpacity.toFixed(3);
    fadeEl.style.opacity = frame.overlay.masterFade.toFixed(3);
    previewBadgeEl.style.display = frame.previewBadge ? 'block' : 'none';
    if (frame.previewBadge) previewBadgeEl.textContent = frame.previewBadge;
  };
})()`;

async function prewarmHdris(cdp) {
  for (const timeOfDay of ['morning', 'sunset', 'afternoon']) {
    await cdp.send('Runtime.evaluate', { expression: `window.__PROMO__.setAtmosphere({ timeOfDay: ${JSON.stringify(timeOfDay)} });` });
    await new Promise((r) => setTimeout(r, 500));
  }
  await cdp.send('Runtime.evaluate', { expression: "window.__PROMO__.setStyle('jiangnan'); window.__PROMO__.resetDoors();" });
  await new Promise((r) => setTimeout(r, 150));
}

function buildContactSheets() {
  const files = PREVIEW_SAMPLES.map((_, i) => path.join(PREVIEW_DIR, `frame_${String(i + 1).padStart(2, '0')}.jpg`));
  for (const [slice, outPath] of [[files.slice(0, 15), '/tmp/promo_contact_sheet_1.jpg'], [files.slice(15), '/tmp/promo_contact_sheet_2.jpg']]) {
    const listFile = `${outPath}.txt`;
    fs.writeFileSync(listFile, slice.map((f) => `file '${f}'`).join('\n'));
    const res = spawnSync('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', listFile, '-vf', 'scale=640:360,pad=640:405:0:22:color=#0c1016,tile=3x5', '-frames:v', '1', '-q:v', '3', outPath], { encoding: 'utf8' });
    fs.rmSync(listFile, { force: true });
    if (res.status !== 0) throw new Error(`ffmpeg contact sheet failed: ${res.stderr}`);
  }
  console.log('Contact sheets written:\n  /tmp/promo_contact_sheet_1.jpg (keyframes 1-15)\n  /tmp/promo_contact_sheet_2.jpg (keyframes 16-30)');
}

async function runPreview(cdp) {
  fs.rmSync(PREVIEW_DIR, { recursive: true, force: true });
  fs.mkdirSync(PREVIEW_DIR, { recursive: true });
  for (let i = 0; i < PREVIEW_SAMPLES.length; i++) {
    const sample = PREVIEW_SAMPLES[i];
    const plan = evaluateFramePlan(sample.t, { instantDoors: true });
    Object.assign(plan, { warmup: 8, previewBadge: `#${String(i + 1).padStart(2, '0')} · t=${sample.t.toFixed(1)}s · ${sample.label}` });
    plan.overlay.masterFade = 0;
    plan.overlay.titleOpacity = 0;
    await cdp.send('Runtime.evaluate', { expression: `window.__PROMO_FRAME__(${JSON.stringify(plan)})` });
    const shot = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 92 });
    const outFile = path.join(PREVIEW_DIR, `frame_${String(i + 1).padStart(2, '0')}.jpg`);
    fs.writeFileSync(outFile, Buffer.from(shot.data, 'base64'));
    console.log(`  Preview [${i + 1}/${PREVIEW_SAMPLES.length}] t=${sample.t.toFixed(1)}s -> ${outFile}`);
  }
  buildContactSheets();
}

async function runFullRender(cdp) {
  if (!fs.existsSync(AUDIO_M4A)) throw new Error(`Missing audio master ${AUDIO_M4A}; run scripts/generate_promo_audio.py first`);
  fs.mkdirSync(path.dirname(OUT_MP4), { recursive: true });
  const ffmpeg = spawn('ffmpeg', [
    '-y', '-f', 'image2pipe', '-vcodec', 'mjpeg', '-framerate', String(FPS), '-i', '-', '-i', AUDIO_M4A,
    '-map', '0:v', '-map', '1:a', '-c:v', 'libx264', '-preset', 'slow', '-crf', '23', '-maxrate', '4.4M',
    '-bufsize', '8.8M', '-pix_fmt', 'yuv420p', '-c:a', 'copy', '-shortest', '-movflags', '+faststart', OUT_MP4,
  ], { stdio: ['pipe', 'ignore', 'pipe'] });
  let ffStderr = '';
  ffmpeg.stderr.on('data', (d) => { ffStderr += d.toString(); });

  const tStart = Date.now();
  let lastWeather = null;
  for (let f = 0; f < TOTAL_FRAMES; f++) {
    const plan = evaluateFramePlan(f / FPS, { instantDoors: false });
    const targetWeather = plan.b?.state?.atmo?.weather || plan.a.state.atmo.weather;
    if (lastWeather !== targetWeather) { plan.warmup = 10; lastWeather = targetWeather; }
    await cdp.send('Runtime.evaluate', { expression: `window.__PROMO_FRAME__(${JSON.stringify(plan)})` });
    const shot = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 92 });
    if (!ffmpeg.stdin.write(Buffer.from(shot.data, 'base64'))) await once(ffmpeg.stdin, 'drain');
    if ((f + 1) % 240 === 0 || f === TOTAL_FRAMES - 1) {
      console.log(`  Rendered frame ${f + 1}/${TOTAL_FRAMES} (video ${(f + 1) / FPS}s, wall ${((Date.now() - tStart) / 1000).toFixed(1)}s)`);
    }
  }
  ffmpeg.stdin.end();
  const [code] = await once(ffmpeg, 'close');
  if (code !== 0) throw new Error(`ffmpeg exited with code ${code}: ${ffStderr.slice(-600)}`);
  console.log(`Tour video written to: ${OUT_MP4}`);
}

async function main() {
  const profileDir = '/tmp/promo_chrome_profile';
  fs.rmSync(profileDir, { recursive: true, force: true });
  const chrome = spawn(CHROME_BIN, [
    '--headless=new', '--use-gl=angle', '--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist',
    '--disable-gpu-vsync', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
    `--user-data-dir=${profileDir}`, `--remote-debugging-port=${CDP_PORT}`, '--window-size=1920,1080', 'about:blank',
  ], { stdio: 'ignore' });

  let cdp = null;
  try {
    cdp = await createCdpClient(CDP_PORT);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
    await cdp.send('Page.navigate', { url: TARGET_URL });

    let ready = false;
    for (let i = 0; i < 120 && !ready; i++) {
      const r = await cdp.send('Runtime.evaluate', { expression: 'Boolean(window.__PROMO__ && window.__PROMO__.isReady())', returnByValue: true });
      ready = Boolean(r.result?.value);
      if (!ready) await new Promise((res) => setTimeout(res, 250));
    }
    if (!ready) throw new Error('3D viewer failed to become ready');

    await cdp.send('Runtime.evaluate', { expression: OVERLAY_SETUP_JS });
    await prewarmHdris(cdp);
    await (PREVIEW_MODE ? runPreview(cdp) : runFullRender(cdp));
  } finally {
    try { cdp?.ws?.close(); } catch {}
    try { chrome?.kill('SIGKILL'); } catch {}
    fs.rmSync(profileDir, { recursive: true, force: true });
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
