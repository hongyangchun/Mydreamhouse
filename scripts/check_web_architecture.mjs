import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BOOKMARKS, NAV_MODES, ORBIT_TOOLS } from '../web/src/config/presets.js';
import { SEASONS, TIMES_OF_DAY, WEATHERS } from '../web/src/config/atmosphereConfig.js';
import { ESTATE_STYLES } from '../web/src/config/colorPalettes.js';
import { PLAN_LEVELS } from '../web/src/config/floorPlan.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const WEB_SRC = path.join(ROOT, 'web', 'src');
const WEB_HTML = path.join(ROOT, 'web', 'index.html');
const PUBLIC_HDRI_DIR = path.join(ROOT, 'web', 'public', 'hdri');

const MAX_LINES_PER_MODULE = 320;
const FORBIDDEN_LEGACY_TOKENS = ['[v6 Perf]', 'Pit_Step_', 'HerbTuft'];
const HOT_LOOP_FN_RE = /(?:function\s+|\b)(update|updateWater|updateOrbitFly|updateCameraAnimation|resolveCollisions)\s*\([^)]*\)\s*\{/g;
const HOT_LOOP_ALLOC_RE = /\bnew\s+THREE\.(Vector[234]|Box[23]|Matrix[34]|Quaternion|Euler|Color)\b/g;

function extractBraceBlock(source, openBraceIdx) {
  let depth = 0;
  let i = openBraceIdx;
  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < source.length && source[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) i++;
      i += 2;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      i++;
      while (i < source.length && source[i] !== quote) {
        if (source[i] === '\\') i++;
        i++;
      }
      i++;
      continue;
    }
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return source.slice(openBraceIdx, i + 1);
    }
    i++;
  }
  return source.slice(openBraceIdx);
}

function checkHotLoopAllocations(rel, source, errors) {
  HOT_LOOP_FN_RE.lastIndex = 0;
  let m;
  while ((m = HOT_LOOP_FN_RE.exec(source)) !== null) {
    const fnName = m[1];
    const openBraceIdx = m.index + m[0].length - 1;
    const body = extractBraceBlock(source, openBraceIdx);
    HOT_LOOP_ALLOC_RE.lastIndex = 0;
    let alloc;
    while ((alloc = HOT_LOOP_ALLOC_RE.exec(body)) !== null) {
      errors.push(
        `${rel}: \`${fnName}()\` allocates \`${alloc[0]}\` inside a per-frame hot loop (pre-allocate a scratch instance outside \`${fnName}()\` and reuse it)`
      );
    }
  }
}

function collectJsFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectJsFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      out.push(full);
    }
  }
  return out.sort();
}

function getLayer(relPath) {
  const parts = relPath.split('/');
  if (parts.length === 1) return 'root';
  return parts[0];
}

function extractImports(source) {
  const specs = [];
  const staticRe = /import\s+(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g;
  const dynamicRe = /import\(\s*['"]([^'"]+)['"]\s*\)/g;
  let m;
  while ((m = staticRe.exec(source)) !== null) specs.push(m[1]);
  while ((m = dynamicRe.exec(source)) !== null) specs.push(m[1]);
  return specs;
}

function extractDataAttrs(html, attrName) {
  const re = new RegExp(`${attrName}="([^"]+)"`, 'g');
  const values = new Set();
  let m;
  while ((m = re.exec(html)) !== null) {
    values.add(m[1]);
  }
  return values;
}

function assertSetsEqual(actualSet, expectedKeys, label, configModule, errors) {
  const expectedSet = new Set(expectedKeys);
  for (const v of actualSet) {
    if (!expectedSet.has(v)) {
      errors.push(`HTML attribute ${label}="${v}" has no matching definition in ${configModule}`);
    }
  }
  for (const v of expectedSet) {
    if (!actualSet.has(v)) {
      errors.push(`${configModule} key ${label}="${v}" is missing from web/index.html`);
    }
  }
}

function main() {
  const errors = [];
  const jsFiles = collectJsFiles(WEB_SRC);
  const graph = new Map();

  for (const file of jsFiles) {
    const rel = path.relative(WEB_SRC, file).replace(/\\/g, '/');
    const layer = getLayer(rel);
    const source = fs.readFileSync(file, 'utf8');
    const lineCount = source.split('\n').length;

    if (lineCount > MAX_LINES_PER_MODULE) {
      errors.push(`${rel}: ${lineCount} lines exceeds module cap of ${MAX_LINES_PER_MODULE} lines`);
    }

    for (const token of FORBIDDEN_LEGACY_TOKENS) {
      if (source.includes(token)) {
        errors.push(`${rel}: forbidden obsolete token \`${token}\` found`);
      }
    }

    if (layer === 'ui' && /from\s+['"]three/.test(source)) {
      errors.push(`${rel}: UI layer must not import \`three\``);
    }

    if (['config', 'state'].includes(layer)) {
      if (/from\s+['"]three/.test(source)) {
        errors.push(`${rel}: ${layer}/ layer must not import \`three\``);
      }
      if (/\bdocument\.(getElementById|querySelector|querySelectorAll)\b/.test(source)) {
        errors.push(`${rel}: ${layer}/ layer must not access DOM`);
      }
    }

    if (['world', 'physics', 'audio', 'scene'].includes(layer)) {
      if (/\bdocument\.(getElementById|querySelector|querySelectorAll)\b/.test(source)) {
        errors.push(`${rel}: ${layer}/ layer must not query HUD DOM elements directly`);
      }
    }

    if (rel === 'main.js') {
      if (/\bdocument\.(querySelector|querySelectorAll)\b/.test(source)) {
        errors.push(`${rel}: composition root must not use document.querySelector/All (belongs in ui/)`);
      }
    }

    if (layer !== 'ui') {
      if (/\.checked\b|\.getAttribute\(\s*['"]aria-/.test(source)) {
        errors.push(`${rel}: non-UI layer must not infer state from DOM \`.checked\` or \`aria-*\` (read from state/viewerStore.js instead)`);
      }
    }

    if (rel === 'world/environmentSystem.js') {
      if (/\bnew\s+THREE\.(Points|BufferGeometry)\b/.test(source)) {
        errors.push(`${rel}: particle systems must not live in environmentSystem.js (place them in world/atmosphereParticles.js or world/seasonalParticles.js)`);
      }
    }

    checkHotLoopAllocations(rel, source, errors);

    const deps = new Set();
    for (const spec of extractImports(source)) {
      if (spec.startsWith('.')) {
        const resolved = path.resolve(path.dirname(file), spec);
        const relDep = path.relative(WEB_SRC, resolved).replace(/\\/g, '/');
        if (!relDep.startsWith('..')) {
          deps.add(relDep);
          const depLayer = getLayer(relDep);
          if (layer === 'config' && depLayer !== 'config') {
            errors.push(`${rel}: config/ cannot depend on ${relDep}`);
          }
          if (layer === 'state' && !['config', 'state'].includes(depLayer)) {
            errors.push(`${rel}: state/ cannot depend on ${relDep}`);
          }
        }
      }
    }
    graph.set(rel, deps);
  }

  // Cycle detection in web/src ESM graph
  const visiting = new Set();
  const visited = new Set();
  function dfs(node, stack) {
    visiting.add(node);
    stack.push(node);
    for (const dep of graph.get(node) || []) {
      if (visiting.has(dep)) {
        const cycle = stack.slice(stack.indexOf(dep)).concat(dep).join(' -> ');
        errors.push(`Circular ESM import detected: ${cycle}`);
      } else if (!visited.has(dep) && graph.has(dep)) {
        dfs(dep, stack);
      }
    }
    stack.pop();
    visiting.delete(node);
    visited.add(node);
  }
  for (const node of graph.keys()) {
    if (!visited.has(node)) dfs(node, []);
  }

  // HTML <-> JS contract parity
  const html = fs.readFileSync(WEB_HTML, 'utf8');
  assertSetsEqual(extractDataAttrs(html, 'data-nav-mode'), NAV_MODES, 'data-nav-mode', 'config/presets.js', errors);
  assertSetsEqual(extractDataAttrs(html, 'data-orbit-tool'), ORBIT_TOOLS, 'data-orbit-tool', 'config/presets.js', errors);
  assertSetsEqual(extractDataAttrs(html, 'data-season'), Object.keys(SEASONS), 'data-season', 'config/atmosphereConfig.js', errors);
  assertSetsEqual(extractDataAttrs(html, 'data-weather'), Object.keys(WEATHERS), 'data-weather', 'config/atmosphereConfig.js', errors);
  assertSetsEqual(extractDataAttrs(html, 'data-time-of-day'), Object.keys(TIMES_OF_DAY), 'data-time-of-day', 'config/atmosphereConfig.js', errors);
  assertSetsEqual(extractDataAttrs(html, 'data-estate-style'), Object.keys(ESTATE_STYLES), 'data-estate-style', 'config/colorPalettes.js', errors);
  assertSetsEqual(extractDataAttrs(html, 'data-cam'), Object.keys(BOOKMARKS), 'data-cam', 'config/presets.js', errors);
  assertSetsEqual(extractDataAttrs(html, 'data-plan-level'), Object.keys(PLAN_LEVELS), 'data-plan-level', 'config/floorPlan.js', errors);

  // Time-of-day HDRI assets exist
  for (const [tod, cfg] of Object.entries(TIMES_OF_DAY)) {
    const hdrPath = path.join(PUBLIC_HDRI_DIR, `${cfg.hdriFile}.hdr`);
    if (!fs.existsSync(hdrPath)) {
      errors.push(`TimeOfDay "${tod}" references missing HDRI file: ${hdrPath}`);
    }
  }

  if (errors.length > 0) {
    console.error('Web architecture check FAILED:');
    for (const err of errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  console.log(
    `[ARCH OK] Web modules verified (${jsFiles.length} JS modules, 0 cycles, max ${MAX_LINES_PER_MODULE} lines/file, HTML/HDRI parity intact)`
  );
}

main();
