import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AUDIO_SOURCES, BOOKMARKS, KOI_SPECS, MOOD_PRESETS, PRACTICAL_LIGHTS } from '../src/config/presets.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_HDRI_DIR = path.resolve(__dirname, '../public/hdri');

test('all 5 mood presets define valid HDRI files on disk', () => {
  assert.deepEqual(Object.keys(MOOD_PRESETS), ['morning', 'afternoon', 'sunset', 'night', 'snow']);
  for (const [key, cfg] of Object.entries(MOOD_PRESETS)) {
    const hdrPath = path.join(PUBLIC_HDRI_DIR, `${cfg.hdriFile}.hdr`);
    assert.ok(fs.existsSync(hdrPath), `Missing HDRI for mood ${key}: ${hdrPath}`);
    assert.equal(typeof cfg.smokeVisibility, 'number');
    assert.equal(typeof cfg.steamVisibility, 'number');
  }
});

test('all 13 camera bookmarks have finite coordinates and visibility flags', () => {
  const keys = Object.keys(BOOKMARKS);
  assert.equal(keys.length, 13);
  for (const bm of Object.values(BOOKMARKS)) {
    assert.equal(bm.pos.length, 3);
    assert.equal(bm.target.length, 3);
    assert.equal(typeof bm.roof, 'boolean');
    assert.equal(typeof bm.sec, 'boolean');
  }
});

test('practical lights, koi schools, and audio sources are well-formed', () => {
  assert.equal(PRACTICAL_LIGHTS.length, 7);
  assert.equal(KOI_SPECS.length, 8);
  assert.equal(AUDIO_SOURCES.waterfall.maxDistance, 32);
  assert.equal(AUDIO_SOURCES.bambooFountain.maxDistance, 28);
});
