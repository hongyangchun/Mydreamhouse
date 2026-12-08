import * as THREE from 'three';

/**
 * Procedural soft radial glow & multi-lobe feathered mist canvas textures
 * for atmospheric billboards (fireflies, petals, smoke, onsen steam, lake mist).
 */
export function createSoftGlowSpriteTexture(innerRgba, outerRgba) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  grad.addColorStop(0, innerRgba);
  grad.addColorStop(0.55, innerRgba.replace(/[\d.]+\)$/, '0.35)'));
  grad.addColorStop(1, outerRgba);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

export function createFeatheredMistTexture(rgb = '246, 249, 252') {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const lobes = [
    [64, 64, 54, 0.52],
    [48, 58, 38, 0.28],
    [80, 66, 36, 0.26],
    [62, 76, 34, 0.22],
  ];
  for (const [cx, cy, r, peak] of lobes) {
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    grad.addColorStop(0.0, `rgba(${rgb}, ${peak})`);
    grad.addColorStop(0.32, `rgba(${rgb}, ${(peak * 0.58).toFixed(3)})`);
    grad.addColorStop(0.65, `rgba(${rgb}, ${(peak * 0.16).toFixed(3)})`);
    grad.addColorStop(0.92, `rgba(${rgb}, 0.0)`);
    grad.addColorStop(1.0, `rgba(${rgb}, 0.0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}
