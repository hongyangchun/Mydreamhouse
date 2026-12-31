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

/**
 * Crisp asymmetric heart-notched sakura petal texture (avoids blurry round snow-dot petals).
 */
export function createSakuraPetalTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 64, 64);
  ctx.save();
  ctx.translate(32, 34);
  ctx.rotate(-0.32);
  ctx.beginPath();
  ctx.moveTo(0, 20);
  ctx.bezierCurveTo(-18, 12, -22, -10, -8, -22);
  ctx.quadraticCurveTo(-2, -14, 0, -11);
  ctx.quadraticCurveTo(3, -15, 10, -21);
  ctx.bezierCurveTo(22, -8, 16, 13, 0, 20);
  ctx.closePath();
  const grad = ctx.createLinearGradient(0, 20, 0, -22);
  grad.addColorStop(0.0, 'rgba(232, 128, 164, 0.96)');
  grad.addColorStop(0.45, 'rgba(252, 188, 212, 0.96)');
  grad.addColorStop(1.0, 'rgba(255, 226, 236, 0.94)');
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.restore();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
