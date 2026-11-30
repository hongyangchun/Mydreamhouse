import * as THREE from 'three';
import { AUDIO_SOURCES } from '../config/presets.js';

/**
 * Procedural Web Audio spatial ambient soundscape (zero external audio files).
 * Pre-allocates scratch vectors to remain allocation-free inside the render loop.
 */
export class SpatialAudioEngine {
  constructor(audioContextFactory = null) {
    this._audioContextFactory = audioContextFactory;
    this.ctx = null;
    this.enabled = false;
    this.master = null;
    this.channels = {};
    this.nextKnockAt = 0;
    this.nextBirdAt = 0;
    this._waterfallVec = new THREE.Vector3(...AUDIO_SOURCES.waterfall.pos);
    this._fireplaceVec = new THREE.Vector3(...AUDIO_SOURCES.fireplace.pos);
    this._bambooVec = new THREE.Vector3(...AUDIO_SOURCES.bambooFountain.pos);
  }

  setEnabled(on) {
    this.enabled = on;
    if (on) {
      if (!this.ctx) this._init();
      if (this.ctx.state === 'suspended') this.ctx.resume();
      this.master.gain.setTargetAtTime(0.65, this.ctx.currentTime, 0.25);
    } else if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(0.0, this.ctx.currentTime, 0.2);
    }
  }

  _makeNoiseBuffer(seconds = 2) {
    const len = this.ctx.sampleRate * seconds;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      data[i] = last * 3.2;
    }
    return buf;
  }

  _addLoop(name, filterType, freq, q) {
    const src = this.ctx.createBufferSource();
    src.buffer = this._makeNoiseBuffer(3);
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.0;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start();
    this.channels[name] = gain;
  }

  _init() {
    const AC = this._audioContextFactory || window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.0;
    this.master.connect(this.ctx.destination);

    this._addLoop('wind', 'bandpass', 320, 0.7);
    this._addLoop('waterfall', 'lowpass', 720, 0.5);
    this._addLoop('fire', 'bandpass', 520, 1.4);
    this._addLoop('rain', 'bandpass', 1450, 0.6);
  }

  _playHollowKnock(vol) {
    if (!this.ctx || vol < 0.03) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.14);
    g.gain.setValueAtTime(0.18 * vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  _playBirdChirp(vol) {
    if (!this.ctx || vol < 0.02) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const baseF = 2400 + Math.random() * 1400;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseF, now);
    osc.frequency.exponentialRampToValueAtTime(baseF * 1.28, now + 0.07);
    osc.frequency.exponentialRampToValueAtTime(baseF * 0.92, now + 0.16);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.045 * vol, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.20);
  }

  update(camPos, elapsed, atmoOrMood) {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const distAtt = (targetVec, maxD) => Math.max(0, 1 - camPos.distanceTo(targetVec) / maxD);
    const isAtmo = atmoOrMood && typeof atmoOrMood === 'object';
    const isRain = isAtmo ? Boolean(atmoOrMood.isRain) : atmoOrMood === 'rain';
    const isSnow = isAtmo ? Boolean(atmoOrMood.isSnow) : atmoOrMood === 'snow';
    const windGain = isRain || isSnow || (isAtmo && atmoOrMood.season === 'winter') ? 0.14 : 0.095;
    const birdsAllowed = isAtmo
      ? Boolean(atmoOrMood.birdsEnabled)
      : atmoOrMood !== 'night' && atmoOrMood !== 'rain' && atmoOrMood !== 'snow';

    this.channels.wind.gain.setTargetAtTime(windGain, now, 0.2);

    const wfGain = distAtt(this._waterfallVec, AUDIO_SOURCES.waterfall.maxDistance) * 0.26;
    this.channels.waterfall.gain.setTargetAtTime(wfGain, now, 0.15);

    const fireGain = distAtt(this._fireplaceVec, AUDIO_SOURCES.fireplace.maxDistance) * 0.24;
    this.channels.fire.gain.setTargetAtTime(fireGain, now, 0.15);
    this.channels.rain.gain.setTargetAtTime(isRain ? 0.16 : 0.0, now, 0.25);

    if (elapsed > this.nextKnockAt) {
      this.nextKnockAt = elapsed + 7.5 + Math.random() * 4.0;
      this._playHollowKnock(distAtt(this._bambooVec, AUDIO_SOURCES.bambooFountain.maxDistance));
    }

    if (birdsAllowed && elapsed > this.nextBirdAt) {
      this.nextBirdAt = elapsed + 3.2 + Math.random() * 4.5;
      this._playBirdChirp(0.8);
    }
  }
}
