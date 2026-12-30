/**
 * Sunfall 观感基线：用无头 Chrome 走 CDP，把网页端 Three.js 相机摆到
 * `scripts/baseline_shots.json` 的同一机位并截 PNG（与 Blender Cycles 静帧左右并排用）。
 *
 * 复用线上已有的 `?promo=1` 自动化桥（window.__PROMO__），不改任何业务代码。
 * 坐标：JSON 为 Blender Z-up，网页端 Three.js Y-up = (x, z, -y)。
 *
 * 用法：
 *   node scripts/capture_web_shots.mjs [--url http://127.0.0.1:4173/?promo=1]
 *       [--out renders/sunfall_baseline/web] [--only id1,id2] [--warmup 12]
 *
 * 前置：cd web && npm run build && npx vite preview --port 4173 --strictPort
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const DEFAULT_SHOTS = path.join(ROOT, 'scripts', 'baseline_shots.json');
const CHROME_BIN = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const CDP_PORT = Number(process.env.CDP_PORT || 9231);

const argv = process.argv.slice(2);
const arg = (key, fallback) => (argv.includes(key) ? argv[argv.indexOf(key) + 1] : fallback);
const has = (key) => argv.includes(key);

const TARGET_URL = arg('--url', 'http://127.0.0.1:4173/?promo=1');
const OUT_DIR = path.resolve(arg('--out', path.join(ROOT, 'renders', 'sunfall_baseline', 'web')));
const SHOTS_PATH = path.resolve(arg('--shots', DEFAULT_SHOTS));
const ONLY = new Set(arg('--only', '').split(',').filter(Boolean));
const WARMUP = Number(arg('--warmup', '12'));
/** Optional JS evaluated once after readiness (diagnostics only; needs `vite dev` so ES modules are importable). */
const MUTATE = arg('--mutate', '');
/** Optional overrides for regression checks outside the baseline matrix: `--time-of-day night`, `--cutaway 1f|2f|full`. */
const TOD_OVERRIDE = arg('--time-of-day', '');
const CUTAWAY_OVERRIDE = arg('--cutaway', '');
/** Optional post-processing diagnostics (JSON) applied once after readiness, e.g. `--diag '{"aoIntensity":0}'`. */
const DIAG = arg('--diag', '');

/** Blender Z-up [x, y, z] -> Three.js Y-up [x, z, -y] (same as sceneContract.blenderToThree). */
const blenderToThree = ([x, y, z]) => [x, z, -y];

async function createCdpClient(port) {
  for (let i = 0; i < 80; i++) {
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const GPU_INFO_JS = `(() => {
  const c = document.getElementById('scene-canvas');
  const gl = c && (c.getContext('webgl2') || c.getContext('webgl'));
  if (!gl) return { error: 'no-webgl' };
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return {
    version: gl.getParameter(gl.VERSION),
    vendor: ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
    renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
    maxSamples: gl.getParameter(gl.MAX_SAMPLES),
    canvas: [c.width, c.height], css: [c.clientWidth, c.clientHeight], dpr: window.devicePixelRatio,
  };
})()`;

const APPLY_SHOT_JS = (plan) => `(() => {
  const p = window.__PROMO__;
  p.setStyle(${JSON.stringify(plan.style)});
  p.setCutaway(${JSON.stringify(plan.cutaway)});
  p.setAtmosphere(${JSON.stringify(plan.atmo)});
  p.resetDoors();
  for (const [name, open] of Object.entries(${JSON.stringify(plan.doors)})) p.setDoor(name, open, true);
  p.setCamera(${JSON.stringify(plan.pos)}, ${JSON.stringify(plan.tgt)}, ${JSON.stringify(plan.vfov)});
  let elapsed = 0;
  for (let i = 0; i < ${plan.warmup}; i++) { elapsed += 1 / 24; p.stepAndRender(1 / 24, elapsed); }
  return true;
})()`;

async function main() {
  if (!fs.existsSync(CHROME_BIN)) throw new Error(`Chrome not found: ${CHROME_BIN}`);
  const cfg = JSON.parse(fs.readFileSync(SHOTS_PATH, 'utf8'));
  if (CUTAWAY_OVERRIDE) cfg.cutaway = CUTAWAY_OVERRIDE;
  if (TOD_OVERRIDE) cfg.shots = cfg.shots.map((s) => ({ ...s, timeOfDay: TOD_OVERRIDE }));
  const [width, height] = cfg.resolution;
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const profileDir = path.join('/tmp', `mydh_baseline_chrome_${process.pid}`);
  fs.rmSync(profileDir, { recursive: true, force: true });
  const chrome = spawn(CHROME_BIN, [
    '--headless=new', '--use-gl=angle', '--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist',
    '--disable-gpu-vsync', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
    `--user-data-dir=${profileDir}`, `--remote-debugging-port=${CDP_PORT}`, `--window-size=${width},${height}`, 'about:blank',
  ], { stdio: 'ignore' });

  const report = { url: TARGET_URL, resolution: cfg.resolution, warmup: WARMUP, gpu: null, shots: [] };
  let cdp = null;
  try {
    cdp = await createCdpClient(CDP_PORT);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await cdp.send('Page.navigate', { url: TARGET_URL });

    let ready = false;
    for (let i = 0; i < 480 && !ready; i++) {
      const r = await cdp.send('Runtime.evaluate', { expression: 'Boolean(window.__PROMO__ && window.__PROMO__.isReady())', returnByValue: true });
      ready = Boolean(r.result?.value);
      if (!ready) await sleep(250);
    }
    if (!ready) throw new Error('3D viewer failed to become ready (is `vite preview` running on the target URL?)');

    const gpu = await cdp.send('Runtime.evaluate', { expression: GPU_INFO_JS, returnByValue: true });
    report.gpu = gpu.result?.value;
    console.log('[WEB-BASELINE] GPU:', JSON.stringify(report.gpu));

    if (MUTATE) {
      // `__mod(path)` re-imports the *same* module instance the app loaded. After a Vite HMR
      // invalidation the app imports `/src/x.js?t=<ts>`, so a bare `import('/src/x.js')` would
      // mutate a detached copy and the override would silently do nothing.
      const mutated = await cdp.send('Runtime.evaluate', {
        expression: `(async () => { const __mod = async (p) => { const u = (performance.getEntriesByType('resource').find((e) => e.name.includes(p)) || {}).name || p; return import(u); }; ${MUTATE} })()`,
        awaitPromise: true,
        returnByValue: true,
      });
      if (mutated.exceptionDetails) throw new Error(`--mutate failed: ${mutated.exceptionDetails.text} ${mutated.exceptionDetails.exception?.description || ''}`);
      report.mutate = MUTATE;
      console.log('[WEB-BASELINE] applied --mutate override');
    }

    if (DIAG) {
      const applied = await cdp.send('Runtime.evaluate', { expression: `window.__PROMO__.setPostDiag(${DIAG})`, returnByValue: true });
      if (applied.exceptionDetails) throw new Error(`--diag failed: ${applied.exceptionDetails.text}`);
      report.diag = JSON.parse(DIAG);
      console.log('[WEB-BASELINE] applied --diag override', DIAG);
    }
    const decoration = await cdp.send('Runtime.evaluate', {
      expression: 'JSON.stringify(window.__PROMO__.getDecorationReport ? window.__PROMO__.getDecorationReport() : null)',
      returnByValue: true,
    });
    if (decoration.result?.value && decoration.result.value !== 'null') {
      report.decoration = JSON.parse(decoration.result.value);
      console.log('[WEB-BASELINE] decoration:', JSON.stringify(report.decoration));
    }

    // Pre-warm every HDRI + atmosphere used so the first capture never shows a flat background.
    const todSet = [...new Set(cfg.shots.map((s) => s.timeOfDay))];
    for (const timeOfDay of todSet) {
      await cdp.send('Runtime.evaluate', { expression: `window.__PROMO__.setAtmosphere(${JSON.stringify({ season: cfg.season, weather: cfg.weather, timeOfDay })})` });
      await sleep(400);
    }

    for (const shot of cfg.shots) {
      if (ONLY.size && !ONLY.has(shot.id)) continue;
      const plan = {
        style: cfg.style, cutaway: cfg.cutaway,
        atmo: { season: cfg.season, weather: cfg.weather, timeOfDay: shot.timeOfDay },
        doors: shot.doors || {}, pos: blenderToThree(shot.pos), tgt: blenderToThree(shot.tgt), vfov: shot.vfov, warmup: WARMUP,
      };
      const t0 = Date.now();
      const applied = await cdp.send('Runtime.evaluate', { expression: APPLY_SHOT_JS(plan), returnByValue: true });
      if (applied.exceptionDetails) throw new Error(`Applying ${shot.id} failed: ${applied.exceptionDetails.text}`);
      await sleep(150); // let HDRI swap / async env load settle before grabbing pixels
      await cdp.send('Runtime.evaluate', { expression: 'window.__PROMO__.renderOnly()' });
      const png = await cdp.send('Page.captureScreenshot', { format: 'png' });
      const outFile = path.join(OUT_DIR, `${shot.id}.png`);
      fs.writeFileSync(outFile, Buffer.from(png.data, 'base64'));
      report.shots.push({ id: shot.id, label: shot.label, file: outFile, timeOfDay: shot.timeOfDay, pos: plan.pos, tgt: plan.tgt, vfov: plan.vfov, ms: Date.now() - t0 });
      console.log(`[WEB-BASELINE] ${shot.id} -> ${outFile} (${Date.now() - t0} ms)`);
    }
    const reportPath = path.join(OUT_DIR, 'capture_report.json');
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
    console.log(`[WEB-BASELINE] report -> ${reportPath}`);
  } finally {
    try { cdp?.ws?.close(); } catch {}
    try { chrome?.kill('SIGKILL'); } catch {}
    fs.rmSync(profileDir, { recursive: true, force: true });
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
