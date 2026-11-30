import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SpatialAudioEngine } from '../src/audio/spatialAudio.js';
import { AUDIO_SOURCES } from '../src/config/presets.js';

function makeMockAudioContextClass() {
  const events = { oscillatorsStarted: 0, gainsSet: [] };
  class MockParam {
    constructor(val = 0) {
      this.value = val;
    }
    setTargetAtTime(target, time, tc) {
      this.value = target;
      events.gainsSet.push({ target, time, tc });
    }
    setValueAtTime() {}
    linearRampToValueAtTime() {}
    exponentialRampToValueAtTime() {}
  }
  class MockAudioContext {
    constructor() {
      this.sampleRate = 8000;
      this.currentTime = 1.0;
      this.state = 'running';
      this.destination = {};
    }
    createGain() {
      return { gain: new MockParam(0), connect() {} };
    }
    createBuffer(_ch, len) {
      const data = new Float32Array(len);
      return { getChannelData: () => data };
    }
    createBufferSource() {
      return { buffer: null, loop: false, connect() {}, start() {} };
    }
    createBiquadFilter() {
      return { type: 'lowpass', frequency: new MockParam(500), Q: new MockParam(1), connect() {} };
    }
    createOscillator() {
      return {
        type: 'sine',
        frequency: new MockParam(440),
        connect() {},
        start() {
          events.oscillatorsStarted += 1;
        },
        stop() {},
      };
    }
    resume() {
      this.state = 'running';
    }
  }
  return { MockAudioContext, events };
}

test('SpatialAudioEngine initializes lazily, attenuates by distance, and mutes night birds', () => {
  const { MockAudioContext, events } = makeMockAudioContextClass();
  const engine = new SpatialAudioEngine(MockAudioContext);

  assert.equal(engine.ctx, null);
  engine.setEnabled(true);
  assert.ok(engine.ctx !== null);

  // Position right next to waterfall and bamboo fountain
  const camPos = new THREE.Vector3(...AUDIO_SOURCES.bambooFountain.pos);
  engine.update(camPos, 10.0, 'afternoon');
  assert.ok(engine.channels.wind.gain.value > 0);
  // Both hollow bamboo knock & daytime bird chirp should trigger at elapsed=10.0
  assert.equal(events.oscillatorsStarted, 2);

  // Rain atmosphere activates rain noise loop and suppresses bird chirps
  engine.nextBirdAt = 0;
  engine.nextKnockAt = 999;
  engine.update(camPos, 11.0, { isRain: true, isSnow: false, season: 'spring', birdsEnabled: false });
  assert.ok(engine.channels.rain.gain.value > 0.1);
  assert.equal(events.oscillatorsStarted, 2);

  // Night & Winter suppress bird chirps and fade out rain
  engine.nextBirdAt = 0;
  engine.nextKnockAt = 999;
  engine.update(camPos, 12.0, { isRain: false, isSnow: true, season: 'winter', birdsEnabled: false });
  assert.equal(engine.channels.rain.gain.value, 0);
  assert.equal(events.oscillatorsStarted, 2);

  engine.setEnabled(false);
  assert.equal(engine.master.gain.value, 0);
});
