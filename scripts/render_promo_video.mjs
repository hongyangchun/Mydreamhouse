/**
 * Render an architectural photography monograph tour video (`renders/dream_house_tour_2min.mp4`)
 * — 120 seconds (2,880 frames @ 24 fps, 1920x1080) with variable architectural FOV (34°–44°),
 * smooth Bezier & cylindrical dolly arcs, 4-facade coverage, 4-style locked comparison,
 * 3D axonometric cutaways, interior walkthroughs, and locked zero-ghosting optical morph dissolves.
 *
 * Usage:
 *   node scripts/render_promo_video.mjs                              # render full 120s 1080p MP4
 *   node scripts/render_promo_video.mjs --preview-keyframes <dir>    # capture PNG keyframes only
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT_MP4 = path.join(ROOT, 'renders', 'dream_house_tour_2min.mp4');
const AUDIO_M4A = '/tmp/promo_audio_master.m4a';
const CHROME_BIN = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const TARGET_URL = 'http://127.0.0.1:4173/?promo=1';
const CDP_PORT = 9229;
const FPS = 24;
const TOTAL_SEC = 120;
const TOTAL_FRAMES = FPS * TOTAL_SEC; // 2880 frames

const DEFAULT_ATMO = { season: 'spring', weather: 'clear', timeOfDay: 'afternoon' };

const SHOTS = [
  {
    id: 'south_elevation',
    t0: 0,
    t1: 9,
    fov: 38,
    pos0: [0.0, 2.75, 31.5],
    pos1: [0.0, 2.35, 19.5],
    tgt0: [0.0, 3.6, -6.0],
    tgt1: [0.0, 3.5, -6.5],
    state: { style: 'modern', cutaway: 'full', season: 'spring', weather: 'clear', timeOfDay: 'morning' },
    kicker: '01 / SOUTH ELEVATION',
    title: '南向正立面 · 临湖轴线与樱庭水景',
    captionWindow: [3.6, 7.9],
  },
  {
    id: 'overview_arc',
    t0: 9,
    t1: 17,
    fov: 38,
    bezier: {
      pos0: [23.5, 14.5, 22.5],
      posCtrl: [2.0, 16.0, 29.5],
      pos1: [-21.0, 14.8, 23.0],
    },
    tgt0: [-0.5, 3.2, -5.0],
    tgt1: [-0.5, 3.2, -5.0],
    state: { style: 'modern', cutaway: 'full', ...DEFAULT_ATMO },
    kicker: '02 / ARCHITECTURAL OVERVIEW',
    title: '高空 3/4 全景鸟瞰 · L型双层体量与山水格局',
  },
  {
    id: 'west_elevation',
    t0: 17,
    t1: 24,
    fov: 40,
    pos0: [-27.5, 5.2, -13.5],
    pos1: [-28.5, 4.8, 3.5],
    tgt0: [-10.0, 3.6, -6.5],
    tgt1: [-10.0, 3.6, -2.5],
    state: { style: 'modern', cutaway: 'full', ...DEFAULT_ATMO },
    kicker: '03 / WEST ELEVATION',
    title: '西侧立面 · 林荫车棚与归家入户礼序',
  },
  {
    id: 'east_elevation',
    t0: 24,
    t1: 32,
    fov: 42,
    pos0: [17.5, 5.4, 15.2],
    pos1: [16.8, 6.0, 8.6],
    tgt0: [10.8, 3.6, -1.8],
    tgt1: [12.0, 3.6, -5.2],
    state: { style: 'modern', cutaway: 'full', ...DEFAULT_ATMO },
    kicker: '04 / EAST ELEVATION',
    title: '东侧立面 · 禅意枯山水与星空露台',
  },
  {
    id: 'north_treehouse',
    t0: 32,
    t1: 40,
    fov: 42,
    pos0: [-10.8, 3.8, -18.8],
    pos1: [1.5, 4.4, -18.8],
    tgt0: [2.0, 3.8, -14.5],
    tgt1: [10.2, 4.5, -18.5],
    state: { style: 'modern', cutaway: 'full', ...DEFAULT_ATMO },
    kicker: '05 / NORTH FACADE & TREEHOUSE',
    title: '北向观林立面与古樟空中树屋',
  },
  {
    id: 'four_styles',
    t0: 40,
    t1: 60,
    fov: 36,
    ease: 'linear',
    pos0: [-16.8, 7.2, 18.2],
    pos1: [-10.8, 6.6, 20.6],
    tgt0: [0.8, 3.8, -6.2],
    tgt1: [0.8, 3.8, -6.2],
    kicker: '06 / FOUR ARCHITECTURAL EDITIONS',
    segments: [
      {
        t0: 40,
        t1: 45,
        morphDur: 0,
        state: { style: 'modern', cutaway: 'full', ...DEFAULT_ATMO },
        title: '现代灰墅 · 清水混凝土与枪灰钛金',
      },
      {
        t0: 45,
        t1: 50,
        morphDur: 0.6,
        state: { style: 'jiangnan', cutaway: 'full', ...DEFAULT_ATMO },
        title: '江南苏韵 · 明雅粉墙与银青黛瓦',
      },
      {
        t0: 50,
        t1: 55,
        morphDur: 0.6,
        state: { style: 'nordic', cutaway: 'full', ...DEFAULT_ATMO },
        title: '北欧森居 · 深墨松绿与焦糖胡桃木',
      },
      {
        t0: 55,
        t1: 60,
        morphDur: 0.6,
        state: { style: 'tuscan', cutaway: 'full', ...DEFAULT_ATMO },
        title: '托斯卡纳 · 暖赭灰泥与陶红瓦顶',
      },
    ],
  },
  {
    id: 'axonometric_section',
    t0: 60,
    t1: 78,
    fov: 34,
    ease: 'linear',
    orbitArc: {
      center: [-0.5, 2.2, -3.5],
      radius0: 34.0,
      radius1: 33.0,
      height0: 31.5,
      height1: 31.5,
      startDeg: -26,
      endDeg: 24,
    },
    kicker: '07 / AXONOMETRIC SECTION',
    segments: [
      {
        t0: 60,
        t1: 63,
        morphDur: 0,
        state: { style: 'modern', cutaway: 'full', ...DEFAULT_ATMO },
        title: '整宅轴测 · 建筑体量解剖',
      },
      {
        t0: 63,
        t1: 70.5,
        morphDur: 0.7,
        state: { style: 'modern', cutaway: '2f', ...DEFAULT_ATMO },
        title: '二层立体剖切 · L型双套房 / 半室外私汤 / 全通大露台',
      },
      {
        t0: 70.5,
        t1: 78,
        morphDur: 0.7,
        state: { style: 'modern', cutaway: '1f', ...DEFAULT_ATMO },
        title: '一层立体剖切 · 无柱客厅 / 中西餐厨 / 四卧四卫格局',
      },
    ],
  },
  {
    id: 'living_pavilion',
    t0: 78,
    t1: 86,
    fov: 46,
    pos0: [1.8, 1.65, -8.4],
    pos1: [-1.4, 1.65, -7.6],
    tgt0: [-3.2, 1.48, -10.2],
    tgt1: [-1.2, 1.75, -1.5],
    state: { style: 'modern', cutaway: 'full', ...DEFAULT_ATMO },
    kicker: '08 / LIVING PAVILION',
    title: '室内 · 无柱大客厅、洞石壁炉与观樱轴线',
  },
  {
    id: 'dining_courtyard',
    t0: 86,
    t1: 94,
    fov: 45,
    pos0: [-8.4, 1.78, -5.6],
    pos1: [-9.2, 1.72, -1.4],
    tgt0: [-10.3, 1.25, 0.4],
    tgt1: [-10.0, 1.38, 3.4],
    state: { style: 'modern', cutaway: 'full', ...DEFAULT_ATMO },
    kicker: '09 / DINING & LAKE VIEW',
    title: '西翼 · 中岛厨房与观湖全景餐厅',
  },
  {
    id: 'sky_terrace_onsen',
    t0: 94,
    t1: 102,
    fov: 40,
    pos0: [-11.6, 5.62, 2.4],
    pos1: [-11.3, 5.62, -6.8],
    tgt0: [-10.6, 5.15, -12.6],
    tgt1: [-11.2, 5.05, -13.2],
    state: { style: 'modern', cutaway: 'full', ...DEFAULT_ATMO },
    kicker: '10 / SKY TERRACE & ONSEN',
    title: '二层 · 西翼落日大露台与半室外私汤',
  },
  {
    id: 'golden_hour',
    t0: 102,
    t1: 109,
    fov: 36,
    pos0: [-19.5, 4.0, 19.5],
    pos1: [-13.5, 4.4, 21.8],
    tgt0: [1.2, 3.6, -5.5],
    tgt1: [1.2, 3.6, -5.5],
    state: { style: 'modern', cutaway: 'full', season: 'spring', weather: 'clear', timeOfDay: 'sunset' },
    kicker: '11 / GOLDEN HOUR',
    title: '暮色流金 · 黄金时刻建筑立面光影',
  },
  {
    id: 'twilight_to_night',
    t0: 109,
    t1: 120,
    fov: 38,
    ease: 'linear',
    pos0: [0.0, 3.0, 17.5],
    pos1: [0.0, 4.8, 26.5],
    tgt0: [0.0, 3.4, -7.0],
    tgt1: [0.0, 3.4, -7.0],
    kicker: '12 / TWILIGHT TO NIGHT',
    captionWindow: [109.5, 115.7],
    segments: [
      {
        t0: 109,
        t1: 112,
        morphDur: 0,
        state: { style: 'modern', cutaway: 'full', season: 'summer', weather: 'clear', timeOfDay: 'sunset' },
        title: '华灯初上 · 暮色入夜与星夜流萤',
      },
      {
        t0: 112,
        t1: 120,
        morphDur: 1.0,
        state: { style: 'modern', cutaway: 'full', season: 'summer', weather: 'clear', timeOfDay: 'night' },
        title: '华灯初上 · 暮色入夜与星夜流萤',
      },
    ],
  },
];

const PREVIEW_KEYFRAMES = [
  { tag: 'shot01_open_title', t: 1.6 },
  { tag: 'shot01_south_caption', t: 4.8 },
  { tag: 'shot02_overview_se', t: 10.5 },
  { tag: 'shot02_overview_mid', t: 13.5 },
  { tag: 'shot02_overview_sw', t: 16.2 },
  { tag: 'shot03_west_start', t: 18.5 },
  { tag: 'shot03_west_end', t: 22.5 },
  { tag: 'shot04_east_start', t: 25.5 },
  { tag: 'shot04_east_end', t: 30.5 },
  { tag: 'shot05_north_start', t: 33.5 },
  { tag: 'shot05_north_end', t: 38.5 },
  { tag: 'shot06_style_modern', t: 42.0 },
  { tag: 'shot06_morph_modern_jiangnan', t: 45.3 },
  { tag: 'shot06_style_jiangnan', t: 47.5 },
  { tag: 'shot06_style_nordic', t: 52.5 },
  { tag: 'shot06_style_tuscan', t: 57.5 },
  { tag: 'shot07_axon_full', t: 61.5 },
  { tag: 'shot07_axon_2f', t: 66.5 },
  { tag: 'shot07_axon_1f', t: 74.0 },
  { tag: 'shot08_living_start', t: 80.0 },
  { tag: 'shot08_living_end', t: 84.5 },
  { tag: 'shot09_dining_start', t: 88.0 },
  { tag: 'shot09_dining_end', t: 92.5 },
  { tag: 'shot10_terrace_start', t: 96.0 },
  { tag: 'shot10_onsen_end', t: 100.5 },
  { tag: 'shot11_golden_hour', t: 105.5 },
  { tag: 'shot12_twilight', t: 110.5 },
  { tag: 'shot12_morph_night', t: 112.5 },
  { tag: 'shot12_starry_night', t: 115.5 },
  { tag: 'shot12_closing_title', t: 118.4 },
];

function clamp01(u) {
  return Math.max(0, Math.min(1, u));
}

function lerp(a, b, u) {
  return a + (b - a) * u;
}

function smoothstep01(u) {
  const c = clamp01(u);
  return c * c * (3 - 2 * c);
}

function lerpVec(a, b, u) {
  return [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];
}

function quadBezierVec(p0, pc, p1, u) {
  const s = 1 - u;
  return [
    s * s * p0[0] + 2 * s * u * pc[0] + u * u * p1[0],
    s * s * p0[1] + 2 * s * u * pc[1] + u * u * p1[1],
    s * s * p0[2] + 2 * s * u * pc[2] + u * u * p1[2],
  ];
}

function evalCamera(shot, t) {
  const uLinear = clamp01((t - shot.t0) / Math.max(0.001, shot.t1 - shot.t0));
  const u = shot.ease === 'linear' ? uLinear : smoothstep01(uLinear);

  let pos;
  let tgt;
  if (shot.orbitArc) {
    const { center, radius0, radius1, height0, height1, startDeg, endDeg } = shot.orbitArc;
    const deg = lerp(startDeg, endDeg, u);
    const rad = (deg * Math.PI) / 180;
    const r = lerp(radius0, radius1, u);
    const h = lerp(height0, height1, u);
    pos = [center[0] + r * Math.sin(rad), h, center[2] + r * Math.cos(rad)];
    tgt = center;
  } else if (shot.bezier) {
    pos = quadBezierVec(shot.bezier.pos0, shot.bezier.posCtrl, shot.bezier.pos1, u);
    tgt = lerpVec(shot.tgt0, shot.tgt1, u);
  } else {
    pos = lerpVec(shot.pos0, shot.pos1, u);
    tgt = lerpVec(shot.tgt0, shot.tgt1, u);
  }

  const fov0 = shot.fov0 ?? shot.fov ?? 38;
  const fov1 = shot.fov1 ?? shot.fov ?? fov0;
  const fov = lerp(fov0, fov1, u);
  return { pos, tgt, fov };
}

function resolveFrameDescriptor(t) {
  const shot = SHOTS.find((s) => t >= s.t0 && t < s.t1) || SHOTS[SHOTS.length - 1];
  const cam = evalCamera(shot, t);

  let activeState = shot.state;
  let prevState = null;
  let morphAlpha = null;
  let captionTitle = shot.title;
  let capWin = shot.captionWindow || [shot.t0 + 0.45, Math.min(shot.t1 - 0.85, shot.t0 + 4.2)];

  if (shot.segments) {
    const segIdx = Math.max(
      0,
      shot.segments.findIndex((seg) => t >= seg.t0 && t < seg.t1)
    );
    const seg = shot.segments[segIdx];
    activeState = seg.state;
    captionTitle = seg.title;

    if (segIdx > 0 && seg.morphDur > 0 && t < seg.t0 + seg.morphDur) {
      prevState = shot.segments[segIdx - 1].state;
      morphAlpha = smoothstep01((t - seg.t0) / seg.morphDur);
    }

    if (!shot.captionWindow) {
      const segDur = seg.t1 - seg.t0;
      const inOff = segDur <= 3.5 ? 0.15 : 0.25;
      const outOff = segDur <= 3.5 ? 0.35 : 0.65;
      capWin = [seg.t0 + inOff, seg.t1 - outOff];
    }
  }

  let captionOpacity = 0;
  const [cStart, cEnd] = capWin;
  if (t >= cStart && t <= cEnd) {
    const fadeIn = clamp01((t - cStart) / 0.42);
    const fadeOut = clamp01((cEnd - t) / 0.48);
    captionOpacity = Math.min(fadeIn, fadeOut);
  }

  let titleOpacity = 0;
  if (t >= 0.4 && t <= 3.4) {
    if (t < 1.3) titleOpacity = smoothstep01((t - 0.4) / 0.9);
    else if (t <= 2.5) titleOpacity = 1;
    else titleOpacity = 1 - smoothstep01((t - 2.5) / 0.9);
  } else if (t >= 117.0) {
    if (t < 118.2) titleOpacity = smoothstep01((t - 117.0) / 1.2);
    else if (t <= 119.3) titleOpacity = 1;
    else titleOpacity = 1 - smoothstep01((t - 119.3) / 0.7);
  }

  let fadeOpacity = 0;
  if (t < 0.65) fadeOpacity = Math.max(fadeOpacity, 1 - t / 0.65);
  if (t > TOTAL_SEC - 0.85) fadeOpacity = Math.max(fadeOpacity, (t - (TOTAL_SEC - 0.85)) / 0.85);
  if (shot.t0 > 0) {
    const dtIn = t - shot.t0;
    const dtOut = shot.t1 - t;
    if (dtIn < 0.22) fadeOpacity = Math.max(fadeOpacity, 0.72 * (1 - dtIn / 0.22));
    if (dtOut < 0.22 && shot.t1 < TOTAL_SEC) fadeOpacity = Math.max(fadeOpacity, 0.72 * (1 - dtOut / 0.22));
  }

  return {
    shot,
    cam,
    activeState,
    prevState,
    morphAlpha,
    kicker: shot.kicker,
    title: captionTitle,
    captionOpacity,
    titleOpacity,
    fadeOpacity: clamp01(fadeOpacity),
  };
}

function buildStateSyncCommands(cur, next) {
  const cmds = [];
  const seasonChanged = cur?.season !== next.season;
  const weatherChanged = cur?.weather !== next.weather;
  const todChanged = cur?.timeOfDay !== next.timeOfDay;
  const styleChanged = cur?.style !== next.style;
  const cutawayChanged = cur?.cutaway !== next.cutaway;

  if (seasonChanged) cmds.push(`p.setSeason(${JSON.stringify(next.season)});`);
  if (weatherChanged) cmds.push(`p.setWeather(${JSON.stringify(next.weather)});`);
  if (todChanged) cmds.push(`p.setTimeOfDay(${JSON.stringify(next.timeOfDay)});`);
  if (styleChanged) cmds.push(`p.setStyle(${JSON.stringify(next.style)});`);
  if (styleChanged || cutawayChanged) cmds.push(`p.setCutaway(${JSON.stringify(next.cutaway)});`);
  return cmds;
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
  if (document.getElementById('promo-overlay')) return;
  const style = document.createElement('style');
  style.textContent = \`
    #promo-overlay {
      position: fixed; inset: 0; pointer-events: none; z-index: 9000;
      font-family: "PingFang SC", "Hiragino Sans GB", "Noto Sans SC", "Microsoft YaHei", sans-serif;
    }
    #promo-dissolve {
      position: absolute; inset: 0; width: 100%; height: 100%;
      object-fit: cover; opacity: 0; z-index: 1;
    }
    #promo-vignette {
      position: absolute; inset: 0; z-index: 2;
      background:
        linear-gradient(to top, rgba(6, 10, 14, 0.42) 0%, rgba(6, 10, 14, 0.14) 16%, rgba(6, 10, 14, 0) 32%),
        radial-gradient(ellipse at center, rgba(0, 0, 0, 0) 64%, rgba(6, 10, 14, 0.28) 100%);
    }
    #promo-title {
      position: absolute; inset: 0; z-index: 3;
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      opacity: 0; text-align: center;
      background: radial-gradient(ellipse at center, rgba(6, 10, 14, 0.50) 0%, rgba(6, 10, 14, 0.22) 38%, rgba(6, 10, 14, 0) 68%);
    }
    .promo-title-rule {
      width: 56px; height: 1px; background: rgba(228, 205, 168, 0.78);
      margin-bottom: 22px; box-shadow: 0 1px 6px rgba(0, 0, 0, 0.4);
    }
    .promo-title-cn {
      font-family: "Songti SC", "STSong", "Noto Serif SC", "PingFang SC", serif;
      font-size: 44px; font-weight: 500; letter-spacing: 0.42em; padding-left: 0.42em;
      color: rgba(250, 246, 238, 0.96);
      text-shadow: 0 3px 22px rgba(0, 0, 0, 0.58);
      margin-bottom: 14px;
    }
    .promo-title-en {
      font-size: 13px; font-weight: 500; letter-spacing: 0.28em; padding-left: 0.28em;
      color: rgba(228, 205, 168, 0.92);
      text-shadow: 0 2px 10px rgba(0, 0, 0, 0.55);
    }
    #promo-caption {
      position: absolute; bottom: 44px; left: 56px; z-index: 3;
      display: flex; align-items: center; gap: 14px; opacity: 0;
    }
    .promo-cap-bar {
      width: 2px; height: 34px; background: rgba(228, 205, 168, 0.88);
      box-shadow: 0 1px 6px rgba(0, 0, 0, 0.45);
    }
    .promo-cap-text {
      display: flex; flex-direction: column; gap: 4px;
    }
    .promo-cap-kicker {
      font-size: 11px; font-weight: 600; letter-spacing: 0.24em;
      color: rgba(228, 205, 168, 0.92);
      text-shadow: 0 1px 6px rgba(0, 0, 0, 0.65);
    }
    .promo-cap-title {
      font-size: 19px; font-weight: 500; letter-spacing: 0.08em;
      color: rgba(250, 247, 242, 0.96);
      text-shadow: 0 2px 12px rgba(0, 0, 0, 0.72);
    }
    #promo-fade {
      position: absolute; inset: 0; z-index: 4;
      background: #05070a; opacity: 1;
    }
  \`;
  document.head.appendChild(style);
  const root = document.createElement('div');
  root.id = 'promo-overlay';
  root.innerHTML = \`
    <img id="promo-dissolve" alt="" />
    <div id="promo-vignette"></div>
    <div id="promo-title">
      <div class="promo-title-rule"></div>
      <div class="promo-title-cn">山水幽居</div>
      <div class="promo-title-en">DREAM HOUSE  ·  ARCHITECTURAL MONOGRAPH</div>
    </div>
    <div id="promo-caption">
      <div class="promo-cap-bar"></div>
      <div class="promo-cap-text">
        <div id="promo-cap-kicker" class="promo-cap-kicker"></div>
        <div id="promo-cap-title" class="promo-cap-title"></div>
      </div>
    </div>
    <div id="promo-fade"></div>
  \`;
  document.body.appendChild(root);
})()`;

async function prewarmHdris(cdp) {
  for (const tod of ['morning', 'sunset', 'afternoon']) {
    await cdp.send('Runtime.evaluate', {
      expression: `(() => {
        const p = window.__PROMO__;
        p.setSeason('spring');
        p.setWeather('clear');
        p.setTimeOfDay(${JSON.stringify(tod)});
        p.stepAndRender(1/24, 0.05);
      })()`,
    });
    await new Promise((r) => setTimeout(r, 700));
    await cdp.send('Runtime.evaluate', {
      expression: 'window.__PROMO__.stepAndRender(1/24, 0.10);',
    });
  }
}

async function renderFrameAt(cdp, curState, t, { format = 'jpeg', quality = 92 } = {}) {
  const desc = resolveFrameDescriptor(t);
  const { cam, activeState, prevState, morphAlpha, kicker, title, captionOpacity, titleOpacity, fadeOpacity } = desc;
  const camJson = `${JSON.stringify(cam.pos)}, ${JSON.stringify(cam.tgt)}, ${cam.fov.toFixed(3)}`;

  let nextCurState = activeState;

  if (prevState !== null && morphAlpha !== null) {
    // 1. Render outgoing state A with overlays hidden so they aren't double-composited
    const cmdsA = buildStateSyncCommands(curState, prevState);
    await cdp.send('Runtime.evaluate', {
      expression: `(() => {
        const p = window.__PROMO__;
        document.getElementById('promo-dissolve').style.opacity = '0';
        document.getElementById('promo-vignette').style.opacity = '0';
        document.getElementById('promo-title').style.opacity = '0';
        document.getElementById('promo-caption').style.opacity = '0';
        document.getElementById('promo-fade').style.opacity = '0';
        ${cmdsA.join('\n        ')}
        p.setCamera(${camJson});
        p.stepAndRender(0, ${t.toFixed(4)});
      })()`,
    });
    const shotA = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 92 });

    // 2. Render incoming state B and composite outgoing imgA via optical opacity
    const cmdsB = buildStateSyncCommands(prevState, activeState);
    const imgOpacity = (1 - morphAlpha).toFixed(4);
    await cdp.send('Runtime.evaluate', {
      awaitPromise: true,
      expression: `(async () => {
        const p = window.__PROMO__;
        ${cmdsB.join('\n        ')}
        p.setCamera(${camJson});
        p.stepAndRender(1/${FPS}, ${t.toFixed(4)});
        const img = document.getElementById('promo-dissolve');
        img.src = ${JSON.stringify('data:image/jpeg;base64,' + shotA.data)};
        await img.decode();
        img.style.opacity = '${imgOpacity}';
        document.getElementById('promo-vignette').style.opacity = '1';
        document.getElementById('promo-title').style.opacity = '${titleOpacity.toFixed(3)}';
        document.getElementById('promo-cap-kicker').textContent = ${JSON.stringify(kicker)};
        document.getElementById('promo-cap-title').textContent = ${JSON.stringify(title)};
        document.getElementById('promo-caption').style.opacity = '${captionOpacity.toFixed(3)}';
        document.getElementById('promo-fade').style.opacity = '${fadeOpacity.toFixed(3)}';
      })()`,
    });
  } else {
    const cmds = buildStateSyncCommands(curState, activeState);
    await cdp.send('Runtime.evaluate', {
      expression: `(() => {
        const p = window.__PROMO__;
        ${cmds.join('\n        ')}
        p.setCamera(${camJson});
        p.stepAndRender(1/${FPS}, ${t.toFixed(4)});
        document.getElementById('promo-dissolve').style.opacity = '0';
        document.getElementById('promo-vignette').style.opacity = '1';
        document.getElementById('promo-title').style.opacity = '${titleOpacity.toFixed(3)}';
        document.getElementById('promo-cap-kicker').textContent = ${JSON.stringify(kicker)};
        document.getElementById('promo-cap-title').textContent = ${JSON.stringify(title)};
        document.getElementById('promo-caption').style.opacity = '${captionOpacity.toFixed(3)}';
        document.getElementById('promo-fade').style.opacity = '${fadeOpacity.toFixed(3)}';
      })()`,
    });
  }

  const shot = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality });
  return { buf: Buffer.from(shot.data, 'base64'), nextCurState };
}

function parseArgs(argv) {
  const idx = argv.indexOf('--preview-keyframes');
  if (idx !== -1) {
    const dir = argv[idx + 1];
    if (!dir) throw new Error('--preview-keyframes requires an output directory argument');
    return { previewDir: path.resolve(dir) };
  }
  return { previewDir: null };
}

async function main() {
  const { previewDir } = parseArgs(process.argv.slice(2));
  if (!previewDir && !fs.existsSync(AUDIO_M4A)) {
    throw new Error(`Missing audio master ${AUDIO_M4A}; run scripts/generate_promo_audio.py first`);
  }
  if (previewDir) {
    fs.mkdirSync(previewDir, { recursive: true });
  } else {
    fs.mkdirSync(path.dirname(OUT_MP4), { recursive: true });
  }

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

  let ffmpeg = null;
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

    let curState = null;

    if (previewDir) {
      for (let i = 0; i < PREVIEW_KEYFRAMES.length; i++) {
        const kf = PREVIEW_KEYFRAMES[i];
        const { buf, nextCurState } = await renderFrameAt(cdp, curState, kf.t, { quality: 95 });
        curState = nextCurState;
        const idxStr = String(i).padStart(2, '0');
        const outImg = path.join(previewDir, `kf_${idxStr}_${kf.tag}.jpg`);
        fs.writeFileSync(outImg, buf);
        console.log(`Preview keyframe [${i + 1}/${PREVIEW_KEYFRAMES.length}] t=${kf.t.toFixed(2)}s -> ${outImg}`);
      }
      return;
    }

    ffmpeg = spawn('ffmpeg', [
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
      '-maxrate', '6M',
      '-bufsize', '12M',
      '-pix_fmt', 'yuv420p',
      '-c:a', 'copy',
      '-shortest',
      '-movflags', '+faststart',
      OUT_MP4,
    ], { stdio: ['pipe', 'ignore', 'pipe'] });

    let ffStderr = '';
    ffmpeg.stderr.on('data', (d) => { ffStderr += d.toString(); });
    const tStart = Date.now();

    for (let f = 0; f < TOTAL_FRAMES; f++) {
      const t = f / FPS;
      const { buf, nextCurState } = await renderFrameAt(cdp, curState, t, { format: 'jpeg', quality: 92 });
      curState = nextCurState;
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
