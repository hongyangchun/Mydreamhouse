import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BOOKMARKS, DEFAULT_BOOKMARK, KOI_SPECS, NAV_MODES, PRACTICAL_LIGHTS, WATERFOWL_SPECS } from '../src/config/presets.js';
import { DEFAULT_TIME_OF_DAY, TIMES_OF_DAY, composeAtmosphere } from '../src/config/atmosphereConfig.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '../public');
const PUBLIC_HDRI_DIR = path.join(PUBLIC_DIR, 'hdri');

test('all 3 simple daylight/evening presets compose cleanly with compact HDRIs', () => {
  assert.equal(DEFAULT_TIME_OF_DAY, 'afternoon');
  assert.deepEqual(Object.keys(TIMES_OF_DAY), ['afternoon', 'sunset', 'night']);
  for (const [key, cfg] of Object.entries(TIMES_OF_DAY)) {
    const hdrPath = path.join(PUBLIC_HDRI_DIR, `${cfg.hdriFile}.hdr`);
    assert.ok(fs.existsSync(hdrPath), `Missing HDRI for timeOfDay ${key}: ${hdrPath}`);
    assert.ok(fs.statSync(hdrPath).size <= 200 * 1024, `HDRI ${cfg.hdriFile}.hdr must stay <= 200 KB`);
  }

  const aft = composeAtmosphere({ timeOfDay: 'afternoon' });
  assert.equal(aft.starfieldVisible, false);
  assert.equal(aft.petalsVisible, true);
  assert.equal(aft.hdriFile, 'afternoon');

  const night = composeAtmosphere({ timeOfDay: 'night' });
  assert.equal(night.isNight, true);
  assert.equal(night.starfieldVisible, true);
  assert.equal(night.showHdriBackground, false);
  assert.equal(night.hdriFile, 'sunset');
});

test('all 8 curated simple-viewer bookmarks and nav modes are valid with thumbnails', () => {
  assert.deepEqual(NAV_MODES, ['orbit', 'walk']);
  assert.equal(DEFAULT_BOOKMARK, 'hearth');
  assert.deepEqual(Object.keys(BOOKMARKS), [
    'hearth', 'dining', 'onsen', 'courtyard', 'treehouse', 'aerial', 'cutaway1f', 'cutaway2f',
  ]);
  for (const [k, bm] of Object.entries(BOOKMARKS)) {
    assert.equal(bm.pos.length, 3);
    assert.equal(bm.target.length, 3);
    assert.equal(typeof bm.roof, 'boolean');
    assert.equal(typeof bm.sec, 'boolean');
    assert.ok(bm.thumb?.startsWith('/thumbs/'), `Bookmark ${k} missing thumb path`);
    assert.ok(fs.existsSync(path.join(PUBLIC_DIR, bm.thumb.slice(1))), `Missing thumbnail file for ${k}: ${bm.thumb}`);
  }
  assert.equal(BOOKMARKS.cutaway1f.roof, false);
  assert.equal(BOOKMARKS.cutaway1f.sec, false);
  assert.equal(BOOKMARKS.cutaway2f.roof, false);
  assert.equal(BOOKMARKS.cutaway2f.sec, true);
});

test('practical lights, koi schools, and waterfowl flock are well-formed', () => {
  assert.equal(PRACTICAL_LIGHTS.length, 12);
  const lightIds = new Set(PRACTICAL_LIGHTS.map((l) => l.id));
  for (const id of ['livingFireplace', 'livingPendant', 'diningPendant', 'studyCeiling', 'foyerCeiling', 'onsen2F', 'onsenEaveFill', 'treehouseDesk']) {
    assert.ok(lightIds.has(id), `Missing expected practical light: ${id}`);
  }
  assert.equal(KOI_SPECS.length, 8);
  assert.equal(WATERFOWL_SPECS.filter((w) => w.kind === 'duck').length, 7);
  assert.equal(WATERFOWL_SPECS.filter((w) => w.kind === 'goose').length, 3);
});
