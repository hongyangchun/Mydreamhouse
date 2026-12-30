import * as THREE from 'three';
import { mulberry32 } from './softFurnishing.js';

/**
 * Sunfall 2B · S7 壁炉火焰真实感（纯着色器 / 材质级，不改 GLB、不重烘）
 *
 * 现状：5 个 8 段圆锥用 KHR_materials_emissive_strength=28 的平色自发光，带硬边、
 * 刻面清楚，而且参与 PointLight 阴影投射，在炉膛后壁投出硬边锥形阴影；炭床是一整块
 * 发光砖；柴火被炉火点光照成粉色塑料管。
 *
 * 做法：
 * - 火焰：水滴收底开放网格（16 段 × 10 高度段）+ 自定义 ShaderMaterial：顶点随高度二次方摆动，
 *   片元按「底部柔和淡入 × 朝向相机菲涅尔 × 双层噪声火舌侵蚀」做加法混合，消除圆锥底边
 *   横切柴火的硬块感；颜色从琥珀白心 → 橙红 → 暗红渐隐。火焰不投影、不受光。
 * - 炭床 / 柴火：程序化暗炭块 + 细炽裂纹自发光贴图，随时段 fireEmissive 同步。
 */

export const HEARTH_CONFIG = Object.freeze({
  flame: Object.freeze({
    intensityScale: 0.48, // × atmo.fireEmissive
    heightScale: 1.48,
    radiusScale: 1.06,
    core: [1.0, 0.74, 0.3],
    mid: [1.0, 0.34, 0.04],
    tip: [0.76, 0.06, 0.01],
  }),
  ember: Object.freeze({ emissiveScale: 0.72, name: 'FireplaceEmberBed', repeat: 3.0 }),
  log: Object.freeze({ emissive: 0.28, name: 'FireplaceCharredLog' }),
  soot: Object.freeze({ name: 'FireplaceSoot', color: '#070605' }),
});

const FLAME_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uSeed;
  uniform float uHeight;
  varying vec3 vLocal;
  varying vec3 vNormalV;
  varying vec3 vViewDirV;
  void main() {
    vLocal = position;
    float t = clamp((position.y + uHeight * 0.5) / uHeight, 0.0, 1.0);
    vec3 p = position;
    float sway = t * t;
    p.x += sin(uTime * 2.9 + uSeed * 7.0 + t * 5.0) * 0.05 * sway;
    p.z += cos(uTime * 2.1 + uSeed * 3.0 + t * 3.0) * 0.03 * sway;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vNormalV = normalize(normalMatrix * normal);
    vViewDirV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

const FLAME_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uSeed;
  uniform float uHeight;
  uniform float uIntensity;
  uniform vec3 uCore;
  uniform vec3 uMid;
  uniform vec3 uTip;
  varying vec3 vLocal;
  varying vec3 vNormalV;
  varying vec3 vViewDirV;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vnoise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0; float a = 0.55;
    for (int i = 0; i < 3; i++) { v += a * vnoise(p); p = p * 2.1 + vec2(3.3, 1.7); a *= 0.5; }
    return v / 0.975;
  }

  void main() {
    float t = clamp((vLocal.y + uHeight * 0.5) / uHeight, 0.0, 1.0);
    float ang = atan(vLocal.z, vLocal.x);
    // 湍流沿高度向下滚动 → 视觉上火舌向上窜
    float n1 = fbm(vec2(ang * 1.7 + uSeed, t * 2.7 - uTime * 1.9));
    float n2 = fbm(vec2(ang * 3.3 - uSeed, t * 4.8 - uTime * 3.2));
    float facing = abs(dot(normalize(vNormalV), normalize(vViewDirV)));
    float body = pow(facing, 1.6) * 0.78;
    // 底部柔和起焰，避免圆锥下缘在柴火上切出亮色硬边
    float baseFade = smoothstep(0.05, 0.32, t + (n1 - 0.5) * 0.16);
    float tip = smoothstep(1.0, 0.20, t + (n1 - 0.5) * 0.52 + (n2 - 0.5) * 0.26);
    float lick = smoothstep(0.22, 0.78, n1 * 0.65 + n2 * 0.35 + (1.0 - t) * 0.42);
    float flicker = 0.87 + 0.13 * sin(uTime * 11.0 + uSeed * 5.0 + t * 9.0);
    float alpha = body * baseFade * tip * lick * flicker;
    vec3 col = mix(uCore, uMid, smoothstep(0.14, 0.48, t));
    col = mix(col, uTip, smoothstep(0.45, 0.92, t));
    float lum = mix(1.25, 0.42, t) * (0.75 + 0.55 * n2);
    gl_FragColor = vec4(col * lum * alpha * uIntensity, alpha);
  }
`;

export function createFlameMaterial({ seed = 0, height = 1, intensity = 1 } = {}) {
  const { core, mid, tip } = HEARTH_CONFIG.flame;
  const mat = new THREE.ShaderMaterial({
    name: 'FireplaceFlameShader',
    uniforms: {
      uTime: { value: 0 },
      uSeed: { value: seed },
      uHeight: { value: height },
      uIntensity: { value: intensity },
      uCore: { value: new THREE.Vector3(...core) },
      uMid: { value: new THREE.Vector3(...mid) },
      uTip: { value: new THREE.Vector3(...tip) },
    },
    vertexShader: FLAME_VERTEX,
    fragmentShader: FLAME_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  mat.userData.isFlame = true;
  return mat;
}

function canvasTexture(canvas, colorSpace = THREE.SRGBColorSpace) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = colorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/** 炭床：不规则暗炭块 + 缝隙间细密炽红余烬（避免大圆点散斑感）。 */
export function makeEmberCanvas(size = 256, seed = 7) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const rng = mulberry32(seed);
  g.fillStyle = '#0e0907';
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 160; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 2 + rng() * 6.5;
    const hot = rng();
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(255,${(105 + hot * 115) | 0},${(12 + hot * 36) | 0},${(0.6 + rng() * 0.35).toFixed(2)})`);
    grad.addColorStop(0.55, `rgba(235,${(38 + hot * 48) | 0},6,${(0.28 + rng() * 0.25).toFixed(2)})`);
    grad.addColorStop(1, 'rgba(200,25,0,0)');
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // Overlay dark angular charcoal chunks so glow peeks out from crevices rather than polka dots.
  for (let i = 0; i < 140; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rx = 3 + rng() * 9;
    const ry = 2 + rng() * 6;
    g.save();
    g.translate(x, y);
    g.rotate(rng() * Math.PI);
    const v = 12 + ((rng() * 14) | 0);
    g.fillStyle = `rgba(${v + 3},${v},${v - 2},${(0.72 + rng() * 0.26).toFixed(2)})`;
    g.beginPath();
    g.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  return c;
}

/** 炭化柴火：深焦木纹底 + 细密炽热龟裂纹（避免粗糊粉斑）。 */
export function makeCharredCanvas(size = 256, seed = 11) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const rng = mulberry32(seed);
  g.fillStyle = '#0c0908';
  g.fillRect(0, 0, size, size);
  // Dark bark charcoal ridges
  for (let i = 0; i < 95; i++) {
    const x = rng() * size;
    const w = 1.2 + rng() * 3.5;
    const v = 14 + ((rng() * 20) | 0);
    g.fillStyle = `rgba(${v + 6},${v + 2},${v},0.65)`;
    g.fillRect(x, 0, w, size);
  }
  // Fine glowing ember fissures concentrated in charred cracks
  g.lineCap = 'round';
  for (let i = 0; i < 52; i++) {
    let x = rng() * size;
    let y = rng() * size;
    const hot = rng();
    g.strokeStyle = `rgba(255,${(85 + hot * 110) | 0},${(8 + hot * 24) | 0},${(0.4 + hot * 0.45).toFixed(2)})`;
    g.lineWidth = 0.6 + rng() * 1.1;
    g.beginPath();
    g.moveTo(x, y);
    for (let s = 0; s < 6; s++) {
      x += (rng() - 0.5) * 14;
      y += (rng() - 0.2) * 12;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  return c;
}

/** 水滴形开放火焰网格：底部略收腰，上部尖削，避免平底圆锥在柴火上形成硬切线。 */
function buildUnitFlameGeometry() {
  const geo = new THREE.ConeGeometry(1, 1, 16, 10, true);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = Math.min(Math.max(y + 0.5, 0), 1);
    const taper = t < 0.25 ? 0.58 + 0.42 * (t / 0.25) : 1.0;
    pos.setX(i, pos.getX(i) * taper);
    pos.setZ(i, pos.getZ(i) * taper);
  }
  geo.computeVertexNormals();
  return geo;
}

const UNIT_FLAME = buildUnitFlameGeometry();

/**
 * 壁炉系统：持有火焰 / 炭床 / 柴火材质，供 materialEffects 装饰网格与逐帧更新。
 */
export function createHearthSystem() {
  const flameMaterials = [];
  let emberMaterial = null;
  let logMaterial = null;
  let sootMaterial = null;
  let fireEmissive = 2.8;
  let time = 0;

  function decorateMesh(mesh) {
    const name = mesh.name || '';
    if (!mesh.isMesh) return false;
    if (name.includes('Fireplace_Flame')) {
      const src = mesh.geometry;
      if (!src.boundingBox) src.computeBoundingBox();
      const size = new THREE.Vector3();
      src.boundingBox.getSize(size);
      const { heightScale, radiusScale, intensityScale } = HEARTH_CONFIG.flame;
      const geometry = UNIT_FLAME.clone();
      geometry.scale(size.x * 0.5 * radiusScale, size.y * heightScale, size.z * 0.5 * radiusScale);
      mesh.geometry = geometry;
      mesh.position.y += size.y * 0.1;
      mesh.material = createFlameMaterial({
        seed: (name.length * 1.7 + size.x * 13.0) % 6.28,
        height: size.y * heightScale,
        intensity: fireEmissive * intensityScale,
      });
      flameMaterials.push(mesh.material);
      mesh.userData = { ...mesh.userData, hearthFlame: true };
      return true;
    }
    if (name === 'Fireplace_EmberBed') {
      if (!emberMaterial) {
        const tex = canvasTexture(makeEmberCanvas());
        tex.repeat.set(HEARTH_CONFIG.ember.repeat, HEARTH_CONFIG.ember.repeat);
        emberMaterial = new THREE.MeshStandardMaterial({
          name: HEARTH_CONFIG.ember.name, map: tex, color: '#2b221e', roughness: 0.96, metalness: 0,
          emissive: new THREE.Color('#ff6214'), emissiveMap: tex, emissiveIntensity: fireEmissive * HEARTH_CONFIG.ember.emissiveScale,
        });
      }
      mesh.material = emberMaterial;
      return true;
    }
    if (/^Fireplace_Log_\d+$/.test(name)) {
      if (!logMaterial) {
        const tex = canvasTexture(makeCharredCanvas());
        tex.repeat.set(2, 2);
        logMaterial = new THREE.MeshStandardMaterial({
          name: HEARTH_CONFIG.log.name, map: tex, color: '#2d2420', roughness: 0.95, metalness: 0,
          emissive: new THREE.Color('#ff4810'), emissiveMap: tex, emissiveIntensity: HEARTH_CONFIG.log.emissive,
        });
      }
      mesh.material = logMaterial;
      return true;
    }
    if (name === 'Fireplace_FireboxBack' || name === 'Fireplace_FireboxFloor') {
      if (!sootMaterial) {
        sootMaterial = new THREE.MeshStandardMaterial({ name: HEARTH_CONFIG.soot.name, color: HEARTH_CONFIG.soot.color, roughness: 0.98, metalness: 0 });
      }
      mesh.material = sootMaterial;
      return true;
    }
    return false;
  }

  function applyFireIntensity(next) {
    fireEmissive = Number(next) || fireEmissive;
    const flame = fireEmissive * HEARTH_CONFIG.flame.intensityScale;
    flameMaterials.forEach((m) => { m.uniforms.uIntensity.value = flame; });
    if (emberMaterial) emberMaterial.emissiveIntensity = fireEmissive * HEARTH_CONFIG.ember.emissiveScale;
  }

  function update(dt, prefersReducedMotion = false) {
    if (prefersReducedMotion) return;
    time += dt;
    for (let i = 0; i < flameMaterials.length; i++) flameMaterials[i].uniforms.uTime.value = time;
  }

  function dispose() {
    flameMaterials.forEach((m) => m.dispose());
    emberMaterial?.map?.dispose();
    emberMaterial?.dispose();
    logMaterial?.map?.dispose();
    logMaterial?.dispose();
    sootMaterial?.dispose();
  }

  return { decorateMesh, applyFireIntensity, update, dispose, flameMaterials };
}
