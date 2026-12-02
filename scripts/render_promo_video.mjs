/**
 * Render a clean, clutter-free 120-second (2,880 frames @ 24 fps) 1920x1080
 * multi-angle architectural tour video (`renders/dream_house_tour_2min.mp4`)
 * with zero voiceover, zero marketing subtitles, and only a discrete top-left angle tag.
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

const VIEWS = [
  {
    id: 'orbit360', t0: 0, t1: 24, mood: 'afternoon', style: 'jiangnan', cutaway: 'full',
    orbit360: { center: [0.0, 2.8, -3.5], radius: 29.0, height: 25.0, startDeg: 35, sweepDeg: 360 },
    tag: '01 · 江南苏韵 · 全宅 360° 环绕俯瞰',
  },
  {
    id: 'styles', t0: 24, t1: 40, mood: 'afternoon', cutaway: 'full',
    pos0: [21.0, 13.5, 19.5], pos1: [14.0, 13.0, 22.0], tgt0: [0.0, 5.0, -7.5], tgt1: [0.0, 5.0, -7.5],
    dynamicStyle: (t) => (t < 28 ? 'jiangnan' : t < 32 ? 'nordic' : t < 36 ? 'tuscan' : 'modern'),
    tag: (t) => (
      t < 28 ? '02 · 整宅风格 · 江南苏韵（银青黛瓦）'
        : t < 32 ? '02 · 整宅风格 · 北欧森居（墨松焦木）'
          : t < 36 ? '02 · 整宅风格 · 托斯卡纳（暖赭陶瓦）'
            : '02 · 整宅风格 · 现代灰墅（清水钛金）'
    ),
  },
  {
    id: 'cutaway2f', t0: 40, t1: 50, mood: 'afternoon', style: 'jiangnan', cutaway: '2f',
    pos0: [-1.5, 45.5, 8.5], pos1: [-1.5, 45.5, 1.5], tgt0: [-1.5, 2.0, -1.5], tgt1: [-1.5, 2.0, -1.5],
    tag: '03 · 二层立体剖切 · L型双套房 / 私汤 / 全通大露台',
  },
  {
    id: 'cutaway1f', t0: 50, t1: 61, mood: 'afternoon', style: 'jiangnan', cutaway: '1f',
    pos0: [-1.5, 45.5, 1.5], pos1: [-1.5, 45.5, 6.5], tgt0: [-1.5, 1.0, -1.5], tgt1: [-1.5, 1.0, -1.5],
    tag: '04 · 一层立体剖切 · 四卧四卫 / 无柱客厅 / 观林书房',
  },
  {
    id: 'courtyard', t0: 61, t1: 70, mood: 'afternoon', style: 'jiangnan', cutaway: 'full',
    pos0: [-4.6, 2.0, 6.0], pos1: [-1.8, 2.1, 1.5], tgt0: [1.0, 3.4, -3.8], tgt1: [2.2, 3.8, -2.2],
    tag: '05 · 中庭樱树与客厅立面',
  },
  {
    id: 'west_onsen', t0: 70, t1: 78, mood: 'afternoon', style: 'jiangnan', cutaway: 'full',
    pos0: [-15.8, 9.2, 7.5], pos1: [-16.2, 8.8, -7.5], tgt0: [-9.5, 4.8, -2.5], tgt1: [-10.8, 5.0, -11.5],
    tag: '06 · 二层西露台与半室外私汤',
  },
  {
    id: 'wisteria', t0: 78, t1: 85, mood: 'afternoon', style: 'jiangnan', cutaway: 'full',
    pos0: [16.6, 2.1, 1.6], pos1: [18.0, 2.0, -0.4], tgt0: [22.8, 1.85, -1.35], tgt1: [22.8, 1.85, -1.35],
    tag: '07 · 东园紫藤茶亭',
  },
  {
    id: 'pavilion', t0: 85, t1: 92, mood: 'afternoon', style: 'jiangnan', cutaway: 'full',
    pos0: [-12.8, 4.2, 18.8], pos1: [-14.8, 3.6, 16.5], tgt0: [-22.0, 2.2, 6.8], tgt1: [-22.0, 2.2, 6.8],
    tag: '08 · 西畔八角飞檐红亭',
  },
  {
    id: 'treehouse', t0: 92, t1: 99, mood: 'afternoon', style: 'jiangnan', cutaway: 'full',
    pos0: [18.0, 6.8, -14.8], pos1: [16.2, 5.8, -16.6], tgt0: [10.4, 5.1, -19.0], tgt1: [10.4, 5.1, -19.0],
    tag: '09 · 东北空中吊桥与树屋',
  },
  {
    id: 'sunset_lake', t0: 99, t1: 106, mood: 'sunset', style: 'jiangnan', cutaway: 'full',
    pos0: [-10.0, 2.4, 36.5], pos1: [8.0, 2.5, 35.5], tgt0: [0.0, 2.2, 3.0], tgt1: [0.0, 2.2, 3.0],
    tag: '10 · 金秋黄昏 · 湖畔栈桥全览',
  },
  {
    id: 'rain', t0: 106, t1: 113, mood: 'rain', style: 'jiangnan', cutaway: 'full',
    pos0: [11.0, 6.5, 19.0], pos1: [6.0, 5.5, 15.0], tgt0: [-0.5, 2.8, -3.5], tgt1: [-0.5, 2.8, -3.5],
    tag: '11 · 江南细雨 · 庭院烟雨',
  },
  {
    id: 'night', t0: 113, t1: 120, mood: 'night', style: 'jiangnan', cutaway: 'full',
    pos0: [11.5, 4.6, 21.5], pos1: [4.0, 3.6, 14.5], tgt0: [-1.5, 2.8, -4.0], tgt1: [-1.5, 2.8, -4.0],
    tag: '12 · 静谧星夜 · 建筑灯光与流萤',
  },
];

function lerp(a, b, u) {
  return a + (b - a) * u;
}
function smoothstep01(u) {
  const c = Math.max(0, Math.min(1, u));
  return c * c * (3 - 2 * c);
}
function lerpVec(a, b, u) {
  return [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];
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
      font-family: "PingFang SC", "Hiragino Sans GB", "STHeiti", "Microsoft YaHei", sans-serif;
    }
    #promo-tag {
      position: absolute; top: 24px; left: 28px;
      padding: 7px 16px; border-radius: 999px;
      background: rgba(14, 19, 24, 0.56);
      border: 1px solid rgba(255, 255, 255, 0.16);
      backdrop-filter: blur(8px);
      font-size: 14px; letter-spacing: 0.06em; color: rgba(248, 244, 236, 0.92);
      text-shadow: 0 1px 4px rgba(0,0,0,0.45);
    }
    #promo-fade {
      position: absolute; inset: 0; background: #05070a; opacity: 1;
    }
  \`;
  document.head.appendChild(style);
  const root = document.createElement('div');
  root.id = 'promo-overlay';
  root.innerHTML = \`
    <div id="promo-tag"></div>
    <div id="promo-fade"></div>
  \`;
  document.body.appendChild(root);
})()`;

async function main() {
  if (!fs.existsSync(AUDIO_M4A)) {
    throw new Error(`Missing audio master ${AUDIO_M4A}; run scripts/generate_promo_audio.py first`);
  }
  fs.mkdirSync(path.dirname(OUT_MP4), { recursive: true });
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
      '-crf', '24',
      '-maxrate', '5.5M',
      '-bufsize', '11M',
      '-pix_fmt', 'yuv420p',
      '-c:a', 'copy',
      '-shortest',
      '-movflags', '+faststart',
      OUT_MP4,
    ], { stdio: ['pipe', 'ignore', 'pipe'] });

    let ffStderr = '';
    ffmpeg.stderr.on('data', (d) => { ffStderr += d.toString(); });

    let curMood = null;
    let curStyle = null;
    let curCutaway = null;
    const tStart = Date.now();

    for (let f = 0; f < TOTAL_FRAMES; f++) {
      const t = f / FPS;
      const view = VIEWS.find((v) => t >= v.t0 && t < v.t1) || VIEWS[VIEWS.length - 1];
      const uLinear = (t - view.t0) / Math.max(0.001, view.t1 - view.t0);

      let pos;
      let tgt;
      if (view.orbit360) {
        const { center, radius, height, startDeg, sweepDeg } = view.orbit360;
        const rad = ((startDeg + sweepDeg * Math.min(1, Math.max(0, uLinear))) * Math.PI) / 180;
        pos = [center[0] + radius * Math.sin(rad), height, center[2] + radius * Math.cos(rad)];
        tgt = center;
      } else {
        const u = smoothstep01(uLinear);
        pos = lerpVec(view.pos0, view.pos1, u);
        tgt = lerpVec(view.tgt0, view.tgt1, u);
      }

      const desiredMood = view.mood;
      const desiredStyle = view.dynamicStyle ? view.dynamicStyle(t) : view.style;
      const desiredCutaway = view.cutaway;

      const moodChanged = curMood !== desiredMood;
      if (moodChanged) {
        await cdp.send('Runtime.evaluate', {
          expression: `window.__PROMO__.setMood(${JSON.stringify(desiredMood)});`,
        });
        await new Promise((r) => setTimeout(r, 350));
        curMood = desiredMood;
      }

      const cmds = [];
      if (curStyle !== desiredStyle) {
        cmds.push(`p.setStyle(${JSON.stringify(desiredStyle)});`);
        curStyle = desiredStyle;
        curCutaway = 'full';
      }
      if (curCutaway !== desiredCutaway) {
        cmds.push(`p.setCutaway(${JSON.stringify(desiredCutaway)});`);
        curCutaway = desiredCutaway;
      }

      let fadeOpacity = 0;
      if (t < 0.7) fadeOpacity = Math.max(fadeOpacity, 1.0 - t / 0.7);
      if (t > TOTAL_SEC - 1.0) fadeOpacity = Math.max(fadeOpacity, (t - (TOTAL_SEC - 1.0)) / 1.0);
      if (view.t0 > 0) {
        const dtIn = t - view.t0;
        const dtOut = view.t1 - t;
        if (dtIn < 0.22) fadeOpacity = Math.max(fadeOpacity, 0.75 * (1.0 - dtIn / 0.22));
        if (dtOut < 0.22 && view.t1 < TOTAL_SEC) fadeOpacity = Math.max(fadeOpacity, 0.75 * (1.0 - dtOut / 0.22));
      }

      const tagText = typeof view.tag === 'function' ? view.tag(t) : view.tag;
      const warmup = moodChanged ? 22 : 0;

      const expr = `(() => {
        const p = window.__PROMO__;
        ${cmds.join('\n')}
        p.setCamera(${JSON.stringify(pos)}, ${JSON.stringify(tgt)}, 46);
        for (let w = 0; w < ${warmup}; w++) p.stepAndRender(1/${FPS}, ${t.toFixed(4)});
        p.stepAndRender(1/${FPS}, ${t.toFixed(4)});
        document.getElementById('promo-tag').textContent = ${JSON.stringify(tagText)};
        document.getElementById('promo-fade').style.opacity = '${Math.max(0, Math.min(1, fadeOpacity)).toFixed(3)}';
      })()`;

      await cdp.send('Runtime.evaluate', { expression: expr });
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
