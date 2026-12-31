import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AUDIO_SOURCES, BOOKMARKS, DEFAULT_BOOKMARK, KOI_SPECS, ORBIT_TOOLS, PRACTICAL_LIGHTS, WATERFOWL_SPECS } from '../src/config/presets.js';
import { SEASONS, TIMES_OF_DAY, WEATHERS, composeAtmosphere } from '../src/config/atmosphereConfig.js';
import { ESTATE_STYLES } from '../src/config/colorPalettes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_HDRI_DIR = path.resolve(__dirname, '../public/hdri');

test('all 4 seasons, 4 weathers, and 4 time-of-day presets compose cleanly with valid HDRIs', () => {
  assert.deepEqual(Object.keys(SEASONS), ['spring', 'summer', 'autumn', 'winter']);
  assert.deepEqual(Object.keys(WEATHERS), ['clear', 'mist', 'rain', 'snow']);
  assert.deepEqual(Object.keys(TIMES_OF_DAY), ['morning', 'afternoon', 'sunset', 'night']);
  for (const [key, cfg] of Object.entries(TIMES_OF_DAY)) {
    const hdrPath = path.join(PUBLIC_HDRI_DIR, `${cfg.hdriFile}.hdr`);
    assert.ok(fs.existsSync(hdrPath), `Missing HDRI for timeOfDay ${key}: ${hdrPath}`);
  }
  const summerNight = composeAtmosphere({ season: 'summer', weather: 'clear', timeOfDay: 'night' });
  assert.equal(summerNight.firefliesVisible, true);
  assert.equal(summerNight.starfieldVisible, true);

  const winterSnow = composeAtmosphere({ season: 'winter', weather: 'snow', timeOfDay: 'night' });
  assert.equal(winterSnow.isSnow, true);
  assert.equal(winterSnow.firefliesVisible, false);
  assert.equal(winterSnow.birdsEnabled, false);
  assert.equal(winterSnow.bg, '#122033');
});

test('all 9 curated camera bookmarks, estate styles, and orbit tools are valid with thumbnails', () => {
  assert.deepEqual(ORBIT_TOOLS, ['rotate', 'pan']);
  assert.deepEqual(Object.keys(ESTATE_STYLES), ['jiangnan', 'nordic', 'tuscan', 'modern']);
  assert.equal(DEFAULT_BOOKMARK, 'hearth');
  const keys = Object.keys(BOOKMARKS);
  assert.equal(keys.length, 9);
  assert.ok(keys.includes('hearth') && keys.includes('aerial') && keys.includes('wisteria'));
  const publicDir = path.resolve(__dirname, '../public');
  for (const [k, bm] of Object.entries(BOOKMARKS)) {
    assert.equal(bm.pos.length, 3);
    assert.equal(bm.target.length, 3);
    assert.equal(typeof bm.roof, 'boolean');
    assert.equal(typeof bm.sec, 'boolean');
    assert.ok(bm.thumb?.startsWith('/thumbs/'), `Bookmark ${k} missing thumb path`);
    assert.ok(fs.existsSync(path.join(publicDir, bm.thumb.slice(1))), `Missing thumbnail file for ${k}: ${bm.thumb}`);
  }
});

test('practical lights, koi schools, waterfowl flock, and audio sources are well-formed', () => {
  assert.equal(PRACTICAL_LIGHTS.length, 12);
  const lightIds = new Set(PRACTICAL_LIGHTS.map((l) => l.id));
  for (const id of ['livingFireplace', 'livingPendant', 'diningPendant', 'studyCeiling', 'foyerCeiling', 'onsen2F', 'onsenEaveFill', 'treehouseDesk']) {
    assert.ok(lightIds.has(id), `Missing expected practical light: ${id}`);
  }
  assert.equal(KOI_SPECS.length, 8);
  const ducks = WATERFOWL_SPECS.filter((w) => w.kind === 'duck');
  const geese = WATERFOWL_SPECS.filter((w) => w.kind === 'goose');
  assert.equal(ducks.length, 7);
  assert.equal(geese.length, 3);
  assert.equal(AUDIO_SOURCES.waterfall.maxDistance, 32);
  assert.equal(AUDIO_SOURCES.bambooFountain.maxDistance, 28);
});
