import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { PointerLockControls } from 'three/examples/jsm/controls/PointerLockControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { Octree } from 'three/examples/jsm/math/Octree.js';
import { Capsule } from 'three/examples/jsm/math/Capsule.js';
import { Water } from 'three/examples/jsm/objects/Water.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

if (!('switch' in HTMLInputElement.prototype)) {
  import('input-switch-polyfill');
}

const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------------------------------------------------------------------------
// DOM Elements
// ---------------------------------------------------------------------------
const canvas = document.getElementById('scene-canvas');
const loadingOverlay = document.getElementById('loading-overlay');
const loadProgress = document.getElementById('load-progress');
const loadPercent = document.getElementById('load-percent');
const toggleHudBtn = document.getElementById('toggle-hud-btn');
const controlDrawer = document.getElementById('control-drawer');
const walkHint = document.getElementById('walk-hint');
const fpsCrosshair = document.getElementById('fps-crosshair');
const doorPrompt = document.getElementById('door-prompt');
const doorPromptText = document.getElementById('door-prompt-text');
const statusAnnounce = document.getElementById('status-announce');

const swRoof = document.getElementById('sw-roof');
const swSecond = document.getElementById('sw-second');
const swForest = document.getElementById('sw-forest');
const swClay = document.getElementById('sw-clay');
const swAudio = document.getElementById('sw-audio');
const openBlueprintBtns = Array.from(document.querySelectorAll('.js-open-blueprint'));
const closeBlueprintBtn = document.getElementById('close-blueprint-btn');
const blueprintDialog = document.getElementById('blueprint-dialog');
const hudDock = document.getElementById('hud-dock');

const navModeBtns = Array.from(document.querySelectorAll('[data-nav-mode]'));
const moodBtns = Array.from(document.querySelectorAll('[data-mood]'));
const bookmarkBtns = Array.from(document.querySelectorAll('[data-cam]'));

// ---------------------------------------------------------------------------
// Renderer, Scene, Post-Processing (Bloom) & Camera
// ---------------------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;

function refreshShadows() {
  renderer.shadowMap.needsUpdate = true;
}

const scene = new THREE.Scene();
scene.background = new THREE.Color('#b9d4ea');
scene.fog = new THREE.FogExp2('#c4d8e6', 0.0022);

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 1200);
camera.position.set(-19.5, 18.5, 25.5);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.14,
  0.45,
  1.05
);
composer.addPass(bloomPass);

const orbit = new OrbitControls(camera, renderer.domElement);
orbit.enableDamping = true;
orbit.dampingFactor = 0.07;
orbit.maxPolarAngle = Math.PI * 0.495;
orbit.minDistance = 1.8;
orbit.maxDistance = 260.0;
orbit.target.set(0, 2.4, -4.5);

const pointerLock = new PointerLockControls(camera, renderer.domElement);

// ---------------------------------------------------------------------------
// HDRI Environment Maps + 5 Dynamic Lighting / Seasonal Presets
// ---------------------------------------------------------------------------
const pmrem = new THREE.PMREMGenerator(renderer);
pmrem.compileEquirectangularShader();
const rgbeLoader = new RGBELoader();
const hdriCache = new Map();

function applyEnvOnly(envMap, showAsBg) {
  scene.environment = envMap;
  if (showAsBg) {
    scene.background = envMap;
  }
}

function loadAndApplyHDRI(moodKey) {
  const hdriFile = moodKey === 'night' ? 'sunset' : moodKey === 'snow' ? 'morning' : moodKey;
  const showAsBg = moodKey !== 'night' && moodKey !== 'snow';
  if (hdriCache.has(hdriFile)) {
    applyEnvOnly(hdriCache.get(hdriFile), showAsBg);
    return;
  }
  rgbeLoader.load(
    `/hdri/${hdriFile}.hdr`,
    (hdrTex) => {
      hdrTex.mapping = THREE.EquirectangularReflectionMapping;
      const envMap = pmrem.fromEquirectangular(hdrTex).texture;
      hdrTex.dispose();
      hdriCache.set(hdriFile, envMap);
      const currentHdri = activeMood === 'night' ? 'sunset' : activeMood === 'snow' ? 'morning' : activeMood;
      if (currentHdri === hdriFile) {
        applyEnvOnly(envMap, activeMood !== 'night' && activeMood !== 'snow');
      }
    },
    undefined,
    () => {}
  );
}

const hemiLight = new THREE.HemisphereLight('#d6eaff', '#5d6b52', 0.65);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight('#fff4de', 2.4);
sunLight.position.set(-28, 38, 22);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 2;
sunLight.shadow.camera.far = 145;
sunLight.shadow.camera.left = -42;
sunLight.shadow.camera.right = 42;
sunLight.shadow.camera.top = 42;
sunLight.shadow.camera.bottom = -42;
sunLight.shadow.bias = -0.0004;
scene.add(sunLight);

// 7 Key Practical Warm Point Lights (balanced GPU cost; emissive + Bloom carry distant fixtures!)
const practicalLightSpecs = [
  [-4.55, 1.05, -10.15, 13.0, 15, '#ff7d29', true], // Living Room Hearth Fireplace
  [10.5, 0.95, 12.6, 12.0, 16, '#ff802a', true],    // SE Lakeside Starlight Fire Pit
  [-2.2, 3.1, -9.5, 8.5, 24, '#ffba66', false],     // 1F Living / Kitchen / Foyer Warm Core
  [-1.5, 6.4, -10.8, 8.0, 22, '#ffba66', false],    // 2F Master Suite & Onsen
  [0.5, 3.0, -2.5, 6.5, 22, '#ffba66', false],      // Courtyard Swing & Veranda
  [-22.0, 2.5, 6.8, 10.0, 22, '#ffba66', false],    // West Red Pavilion
  [14.5, 4.4, -15.5, 9.0, 26, '#ffba66', false],    // Treehouse Study, Skybridge & East Garden
];

const practicalLights = practicalLightSpecs.map(([x, y, z, baseIntensity, distance, color, fireFlicker]) => {
  const pl = new THREE.PointLight(color, baseIntensity * (fireFlicker ? 0.55 : 0.2), distance, 1.6);
  pl.position.set(x, y, z);
  pl.userData.baseIntensity = baseIntensity;
  pl.userData.alwaysWarm = fireFlicker;
  pl.userData.fireFlicker = fireFlicker;
  scene.add(pl);
  return pl;
});

const MOOD_PRESETS = {
  morning: {
    label: '清晨微雾',
    bg: '#cad7e2',
    fogColor: '#cfdbe4',
    fogDensity: 0.0046,
    sunPos: [32, 18, -16],
    sunColor: '#ffe8c6',
    sunIntensity: 1.9,
    hemiIntensity: 0.72,
    envIntensity: 0.9,
    practicalMult: 0.55,
    exposure: 0.96,
    bloomStrength: 0.22,
    waterColor: 0x0e444f,
  },
  afternoon: {
    label: '晴朗午后',
    bg: '#b9d4ea',
    fogColor: '#c4d8e6',
    fogDensity: 0.0022,
    sunPos: [-26, 38, 24],
    sunColor: '#fff5e2',
    sunIntensity: 2.5,
    hemiIntensity: 0.65,
    envIntensity: 1.0,
    practicalMult: 0.16,
    exposure: 1.0,
    bloomStrength: 0.14,
    waterColor: 0x0a3c48,
  },
  sunset: {
    label: '金色黄昏',
    bg: '#c99774',
    fogColor: '#c29070',
    fogDensity: 0.0030,
    sunPos: [-44, 10, 14],
    sunColor: '#ff9640',
    sunIntensity: 1.9,
    hemiIntensity: 0.45,
    envIntensity: 0.85,
    practicalMult: 1.25,
    exposure: 0.96,
    bloomStrength: 0.24,
    waterColor: 0x0b2c36,
  },
  night: {
    label: '静谧星夜（萤火虫）',
    bg: '#070e1e',
    fogColor: '#091224',
    fogDensity: 0.0036,
    sunPos: [30, 32, -26],
    sunColor: '#6d8fd8',
    sunIntensity: 0.42,
    hemiIntensity: 0.20,
    envIntensity: 0.22,
    practicalMult: 2.1,
    exposure: 0.92,
    bloomStrength: 0.36,
    waterColor: 0x04131e,
  },
  snow: {
    label: '冬日初雪（漫天飘雪）',
    bg: '#cfdbe6',
    fogColor: '#d7e2ec',
    fogDensity: 0.0044,
    sunPos: [-18, 28, 26],
    sunColor: '#edf5ff',
    sunIntensity: 1.55,
    hemiIntensity: 0.85,
    envIntensity: 0.72,
    practicalMult: 1.05,
    exposure: 0.98,
    bloomStrength: 0.22,
    waterColor: 0x103642,
  },
};

let activeMood = 'afternoon';
const emissiveMaterials = [];
const threeWaterObjects = [];
const fastWaterMaterials = []; // Zero-extra-render-pass HDRI + scrolling normal water
const snowTintMaterials = new Map(); // mat -> baseColor

// Procedural Starfield Dome + Snowfall + Fireflies + Chimney Smoke / Onsen Steam
let starfieldPoints = null;
let snowPoints = null;
let snowVelocities = null;
let fireflyPoints = null;
let fireflyBasePos = null;
const smokeSprites = [];
const steamSprites = [];

function createSoftGlowSpriteTex(innerRgba, outerRgba) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  g.addColorStop(0, innerRgba);
  g.addColorStop(0.55, innerRgba.replace(/[\d.]+\)$/, '0.35)'));
  g.addColorStop(1, outerRgba);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  return tex;
}

function initLivingAtmosphere() {
  // 1. Starry Night Dome (1800 twinkling stars)
  const starCount = 1800;
  const starPos = new Float32Array(starCount * 3);
  const starCol = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(Math.random() * 0.92 + 0.08);
    const r = 360 + Math.random() * 60;
    starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = r * Math.cos(phi);
    starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    const warm = Math.random();
    starCol[i * 3] = warm > 0.7 ? 1.0 : 0.82;
    starCol[i * 3 + 1] = warm > 0.7 ? 0.92 : 0.90;
    starCol[i * 3 + 2] = warm > 0.7 ? 0.78 : 1.0;
  }
  const starGeom = new THREE.BufferGeometry();
  starGeom.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starGeom.setAttribute('color', new THREE.BufferAttribute(starCol, 3));
  const starMat = new THREE.PointsMaterial({
    size: 1.85,
    vertexColors: true,
    transparent: true,
    opacity: 0.92,
    fog: false,
    depthWrite: false,
  });
  starfieldPoints = new THREE.Points(starGeom, starMat);
  starfieldPoints.visible = false;
  scene.add(starfieldPoints);

  // 2. Fireflies over East Bamboo Creek & Treehouse (Night mood)
  const ffCount = 90;
  const ffPos = new Float32Array(ffCount * 3);
  fireflyBasePos = [];
  for (let i = 0; i < ffCount; i++) {
    const inTree = i < 24;
    const bx = inTree ? 8 + Math.random() * 8 : 14.5 + Math.random() * 12;
    const by = inTree ? 1.5 + Math.random() * 5.0 : 0.4 + Math.random() * 3.0;
    const bz = inTree ? -(16 + Math.random() * 9) : -(-12 + Math.random() * 28);
    ffPos[i * 3] = bx;
    ffPos[i * 3 + 1] = by;
    ffPos[i * 3 + 2] = bz;
    fireflyBasePos.push({ bx, by, bz, phase: Math.random() * Math.PI * 2, speed: 0.8 + Math.random() * 1.1 });
  }
  const ffGeom = new THREE.BufferGeometry();
  ffGeom.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
  const ffMat = new THREE.PointsMaterial({
    size: 0.34,
    map: createSoftGlowSpriteTex('rgba(255, 224, 96, 1.0)', 'rgba(255, 190, 40, 0.0)'),
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    opacity: 0.95,
  });
  fireflyPoints = new THREE.Points(ffGeom, ffMat);
  fireflyPoints.visible = false;
  scene.add(fireflyPoints);

  // 3. Winter Snowfall (1200 falling flakes)
  const snowCount = 1200;
  const snPos = new Float32Array(snowCount * 3);
  snowVelocities = [];
  for (let i = 0; i < snowCount; i++) {
    snPos[i * 3] = (Math.random() - 0.5) * 76;
    snPos[i * 3 + 1] = Math.random() * 26;
    snPos[i * 3 + 2] = (Math.random() - 0.5) * 76 - 2;
    snowVelocities.push({
      vy: 1.4 + Math.random() * 1.5,
      driftX: (Math.random() - 0.5) * 0.65,
      phase: Math.random() * Math.PI * 2,
    });
  }
  const snGeom = new THREE.BufferGeometry();
  snGeom.setAttribute('position', new THREE.BufferAttribute(snPos, 3));
  const snMat = new THREE.PointsMaterial({
    size: 0.26,
    map: createSoftGlowSpriteTex('rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0.0)'),
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });
  snowPoints = new THREE.Points(snGeom, snMat);
  snowPoints.visible = false;
  scene.add(snowPoints);

  // 4. Rising Smoke from Tall Chimney & Steam from 2F Outdoor Onsen
  const smokeTex = createSoftGlowSpriteTex('rgba(242, 246, 250, 0.52)', 'rgba(242, 246, 250, 0.0)');
  for (let i = 0; i < 24; i++) {
    const spMat = new THREE.SpriteMaterial({ map: smokeTex, transparent: true, opacity: 0.0, depthWrite: false });
    const sp = new THREE.Sprite(spMat);
    scene.add(sp);
    smokeSprites.push({ sp, t: i / 24, drift: (Math.random() - 0.5) * 0.45 });
  }
  const steamTex = createSoftGlowSpriteTex('rgba(255, 255, 255, 0.42)', 'rgba(255, 255, 255, 0.0)');
  for (let i = 0; i < 14; i++) {
    const spMat = new THREE.SpriteMaterial({ map: steamTex, transparent: true, opacity: 0.0, depthWrite: false });
    const sp = new THREE.Sprite(spMat);
    scene.add(sp);
    steamSprites.push({ sp, t: i / 14, ox: (Math.random() - 0.5) * 1.6, oz: (Math.random() - 0.5) * 1.4 });
  }
}
initLivingAtmosphere();

function applySnowRoofAndGroundTint(enableSnow) {
  const snowWhite = new THREE.Color('#ebf2f8');
  snowTintMaterials.forEach((baseColor, mat) => {
    if (!baseColor || swClay.checked) return;
    if (enableSnow) {
      const ratio = mat.name.includes('Roof') || mat.name.includes('Grass') ? 0.62 : 0.34;
      mat.color.copy(baseColor).lerp(snowWhite, ratio);
    } else {
      mat.color.copy(baseColor);
    }
  });
}

function applyMood(moodKey) {
  const cfg = MOOD_PRESETS[moodKey];
  if (!cfg) return;
  activeMood = moodKey;
  scene.background = new THREE.Color(cfg.bg);
  scene.fog = new THREE.FogExp2(cfg.fogColor, cfg.fogDensity);
  sunLight.position.set(...cfg.sunPos);
  sunLight.color.set(cfg.sunColor);
  sunLight.intensity = cfg.sunIntensity;
  hemiLight.intensity = cfg.hemiIntensity;
  scene.environmentIntensity = cfg.envIntensity;
  renderer.toneMappingExposure = cfg.exposure;
  bloomPass.strength = cfg.bloomStrength;

  if (starfieldPoints) starfieldPoints.visible = moodKey === 'night';
  if (fireflyPoints) fireflyPoints.visible = moodKey === 'night';
  if (snowPoints) snowPoints.visible = moodKey === 'snow';
  applySnowRoofAndGroundTint(moodKey === 'snow');

  loadAndApplyHDRI(moodKey);

  practicalLights.forEach((pl) => {
    const mult = pl.userData.alwaysWarm ? Math.max(0.75, cfg.practicalMult) : cfg.practicalMult;
    pl.intensity = pl.userData.baseIntensity * mult;
  });
  emissiveMaterials.forEach((mat) => {
    const isFire = (mat.name || '').includes('Fireplace');
    const isEv = (mat.name || '').includes('EVCharger');
    if (isFire) {
      mat.emissiveIntensity = moodKey === 'night' || moodKey === 'snow' || moodKey === 'sunset' ? 4.4 : 2.9;
    } else if (isEv) {
      mat.emissiveIntensity = 2.4;
    } else {
      mat.emissiveIntensity = moodKey === 'night' ? 3.8 : moodKey === 'sunset' ? 3.1 : moodKey === 'snow' ? 2.4 : moodKey === 'morning' ? 1.5 : 0.7;
    }
  });

  const sunDir = sunLight.position.clone().normalize();
  threeWaterObjects.forEach((w) => {
    if (w.material?.uniforms) {
      w.material.uniforms.sunDirection.value.copy(sunDir);
      w.material.uniforms.sunColor.value.set(cfg.sunColor);
      w.material.uniforms.waterColor.value.setHex(w.userData?.fixedColor ?? cfg.waterColor);
    }
  });
  fastWaterMaterials.forEach((fw) => {
    if (!fw.fixedColor) {
      fw.mat.color.setHex(moodKey === 'night' ? 0x062028 : (fw.defaultColor ?? 0x0e4d57));
    }
  });
  refreshShadows();

  moodBtns.forEach((btn) => {
    const active = btn.dataset.mood === moodKey;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
  statusAnnounce.textContent = `已切换至：${cfg.label}`;
}

// ---------------------------------------------------------------------------
// Living World Entities: Swing Pivot, Boat, Animated Flames & Swimming Koi
// ---------------------------------------------------------------------------
let swingPivot = null;
let isSwinging = false;
let boatRoot = null;
let boatCruiseActive = false;
let boatCruiseAngle = 0;
const animatedFlameMeshes = [];
const koiSwimmers = [];

function spawnKoiSchools() {
  const specs = [
    // 5 Koi gliding smoothly inside West Artificial Lake under Red Pavilion
    { cx: -22.0, cy: -0.45, cz: 6.8, rx: 3.1, rz: 3.4, speed: 0.42, phase: 0.2, col: '#e84814' },
    { cx: -22.0, cy: -0.46, cz: 6.8, rx: 2.7, rz: 3.8, speed: 0.36, phase: 1.7, col: '#f4f0e8' },
    { cx: -22.0, cy: -0.44, cz: 6.8, rx: 3.4, rz: 2.6, speed: 0.45, phase: 3.1, col: '#f08c20' },
    { cx: -22.0, cy: -0.47, cz: 6.8, rx: 2.5, rz: 2.9, speed: -0.38, phase: 4.5, col: '#e84814' },
    { cx: -22.0, cy: -0.45, cz: 6.8, rx: 3.0, rz: 3.2, speed: -0.34, phase: 5.4, col: '#f6efe4' },
    // 3 Koi gliding inside Courtyard West Shallow Mirror Pool
    { cx: -4.45, cy: 0.045, cz: 0.45, rx: 1.15, rz: 0.38, speed: 0.55, phase: 0.4, col: '#e84814' },
    { cx: -4.45, cy: 0.045, cz: 0.45, rx: 0.95, rz: 0.42, speed: -0.48, phase: 2.2, col: '#f4f0e8' },
    { cx: -4.45, cy: 0.045, cz: 0.45, rx: 1.25, rz: 0.32, speed: 0.42, phase: 4.1, col: '#f09024' },
  ];
  const bodyGeo = new THREE.ConeGeometry(0.055, 0.32, 7);
  bodyGeo.rotateX(Math.PI / 2);
  const tailGeo = new THREE.ConeGeometry(0.045, 0.14, 4);
  tailGeo.rotateX(-Math.PI / 2);
  tailGeo.translate(0, 0, -0.20);

  specs.forEach((s) => {
    const group = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: s.col, roughness: 0.25, metalness: 0.05 });
    const body = new THREE.Mesh(bodyGeo, mat);
    const tail = new THREE.Mesh(tailGeo, mat);
    group.add(body, tail);
    scene.add(group);
    koiSwimmers.push({ ...s, group, tail });
  });
}
spawnKoiSchools();

// ---------------------------------------------------------------------------
// Game-Grade Physics World (Octree + Capsule Collider) & Interactive Doors
// ---------------------------------------------------------------------------
const worldOctree = new Octree();
let octreeReady = false;

const PLAYER_RADIUS = 0.34;
const PLAYER_HEIGHT = 1.66;
const GRAVITY = 24.0;
const STEPS_PER_FRAME = 4;

const playerCollider = new Capsule(
  new THREE.Vector3(0, PLAYER_RADIUS + 0.05, 4.0),
  new THREE.Vector3(0, PLAYER_HEIGHT - PLAYER_RADIUS + 0.05, 4.0),
  PLAYER_RADIUS
);
const playerVelocity = new THREE.Vector3();
let playerOnFloor = false;
let walkBobTime = 0;

const interactiveDoors = [];
const doorRaycaster = new THREE.Raycaster();
doorRaycaster.far = 3.2;
let hoveredDoor = null;
let swingInRange = false;

function registerInteractiveDoor(node) {
  const kind = node.userData.interactive_door;
  if (!kind) return;
  const openDeg = Number(node.userData.door_open_deg || 85);
  const slideArr = node.userData.door_slide || [0, 0, 0];
  const slideVec = new THREE.Vector3(slideArr[0], slideArr[2], -slideArr[1]);
  const meshes = [];
  node.traverse((c) => {
    if (c.isMesh) meshes.push(c);
  });
  const doorEntry = {
    root: node,
    kind,
    baseRotY: node.rotation.y,
    openAngleRad: THREE.MathUtils.degToRad(openDeg),
    basePos: node.position.clone(),
    slideVec,
    isOpen: node.name === 'Door_Living_Slider',
    progress: node.name === 'Door_Living_Slider' ? 1 : 0,
    label: node.userData.door_label || node.name,
    meshes,
    box: new THREE.Box3(),
  };
  if (doorEntry.isOpen) {
    if (kind === 'slide') node.position.copy(doorEntry.basePos).add(slideVec);
    else node.rotation.y = doorEntry.baseRotY + doorEntry.openAngleRad;
  }
  interactiveDoors.push(doorEntry);
}

function toggleDoor(door) {
  if (!door) return;
  door.isOpen = !door.isOpen;
  statusAnnounce.textContent = `${door.isOpen ? '已打开' : '已关闭'}：${door.label}`;
}

function toggleSwingRide() {
  if (!swingPivot || navMode !== 'walk') return;
  if (isSwinging) {
    isSwinging = false;
    // Step cleanly off onto swing bluestone pad
    placePlayerAt(3.15, 0.05, -0.35, new THREE.Vector3(4.35, 1.3, -1.15));
    statusAnnounce.textContent = '已离开中庭秋千，可继续漫步探索';
  } else {
    isSwinging = true;
    statusAnnounce.textContent = '已坐上中庭胡桃木秋千：迎风赏红亭与大湖（按 E 或 Space 起身）';
  }
}

function updateDoors(dt) {
  let anyMoved = false;
  for (let i = 0; i < interactiveDoors.length; i++) {
    const d = interactiveDoors[i];
    const target = d.isOpen ? 1 : 0;
    if (Math.abs(d.progress - target) > 0.002) {
      d.progress += (target - d.progress) * Math.min(1, dt * 8.5);
      if (Math.abs(d.progress - target) < 0.004) {
        d.progress = target;
        refreshShadows();
      }
      if (d.kind === 'slide') {
        d.root.position.copy(d.basePos).addScaledVector(d.slideVec, d.progress);
      } else {
        d.root.rotation.y = d.baseRotY + d.openAngleRad * d.progress;
      }
      d.root.updateMatrixWorld(true);
      anyMoved = true;
    }
    d.box.setFromObject(d.root);
    d.box.expandByScalar(0.06);
  }
  return anyMoved;
}

function checkWalkPrompts() {
  if (navMode !== 'walk') {
    hoveredDoor = null;
    swingInRange = false;
    doorPrompt.hidden = true;
    return;
  }
  if (isSwinging) {
    doorPromptText.textContent = '按 E 或 Space 下秋千';
    doorPrompt.hidden = false;
    return;
  }
  // Check proximity to Courtyard Swing (X=4.35, Z_threejs=-1.15)
  const dxSw = camera.position.x - 4.35;
  const dzSw = camera.position.z - (-1.15);
  swingInRange = swingPivot && Math.hypot(dxSw, dzSw) < 2.65 && camera.position.y < 2.8;

  doorRaycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
  let best = null;
  let bestDist = Infinity;
  for (let i = 0; i < interactiveDoors.length; i++) {
    const d = interactiveDoors[i];
    const hits = doorRaycaster.intersectObjects(d.meshes, false);
    if (hits.length > 0 && hits[0].distance < bestDist) {
      bestDist = hits[0].distance;
      best = d;
    }
  }
  hoveredDoor = best;
  if (hoveredDoor) {
    const dName = hoveredDoor.label || '门';
    doorPromptText.textContent = `按 E 或点击 ${hoveredDoor.isOpen ? '关闭' : '打开'} ${dName}`;
    doorPrompt.hidden = false;
  } else if (swingInRange) {
    doorPromptText.textContent = '按 E 坐上中庭秋千荡起来';
    doorPrompt.hidden = false;
  } else {
    doorPrompt.hidden = true;
  }
}

// ---------------------------------------------------------------------------
// Scene Model Loading, Collections, Realistic Water & Clay Mode
// ---------------------------------------------------------------------------
const collectionBuckets = new Map();
const originalMaterials = new Map();

const clayMaterial = new THREE.MeshStandardMaterial({
  color: '#dad8d2',
  roughness: 0.80,
  metalness: 0.02,
});

const textureLoader = new THREE.TextureLoader();
const waterNormalTex = textureLoader.load('/textures/waternormals.png', (tex) => {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  fastWaterMaterials.forEach((fw) => {
    if (fw.mat.normalMap) {
      fw.mat.normalMap.image = tex.image;
      fw.mat.normalMap.needsUpdate = true;
      fw.mat.needsUpdate = true;
    }
  });
});

function resolveCollection(obj) {
  let cur = obj;
  while (cur) {
    if (cur.userData?.collection) return cur.userData.collection;
    cur = cur.parent;
  }
  return 'Other';
}

function isInsideInteractiveDoor(obj) {
  let cur = obj;
  while (cur) {
    if (cur.userData?.interactive_door) return true;
    cur = cur.parent;
  }
  return false;
}

function isDynamicSubtree(obj) {
  let cur = obj;
  while (cur) {
    if (cur.userData?.interactive_door || cur.name === 'Swing_Pivot' || cur.name === 'Lake_Boat_Root') {
      return true;
    }
    cur = cur.parent;
  }
  return false;
}

function registerMesh(mesh, colliderGroup, mergeCandidates) {
  let colName = resolveCollection(mesh);
  if (colName === 'Interior_Furniture') {
    mesh.updateMatrixWorld(true);
    const tb = new THREE.Box3().setFromObject(mesh);
    if (tb.min.y > 3.7) colName = 'Second_Floor';
  }
  if (!collectionBuckets.has(colName)) {
    collectionBuckets.set(colName, []);
  }
  collectionBuckets.get(colName).push(mesh);

  const isColliderOnly = Boolean(mesh.userData?.collider_only || mesh.parent?.userData?.collider_only || colName === 'Colliders_Walkable');
  if (isColliderOnly) {
    mesh.visible = false;
    mesh.updateMatrixWorld(true);
    const cMesh = new THREE.Mesh(mesh.geometry);
    cMesh.applyMatrix4(mesh.matrixWorld);
    colliderGroup.add(cMesh);
    return;
  }

  const mat = mesh.material;
  const matName = mat?.name || '';
  const isGlass = matName.includes('Glass') || (mat && mat.transparent && mat.opacity < 0.55);
  const isFoliageCard = matName.includes('Foliage');
  const isWater = (mesh.name.startsWith('Water_') || matName.includes('Water')) &&
    !matName.includes('Foam') && !mesh.name.includes('Foam') && !mesh.name.includes('Stream') && !mesh.name.includes('Weir');

  if (isWater) {
    mesh.updateMatrixWorld(true);
    const bbox = new THREE.Box3().setFromObject(mesh);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    bbox.getSize(size);
    bbox.getCenter(center);

    const isArtLake = mesh.name.includes('Artificial');
    const isMirrorPool = mesh.name.includes('MirrorPool');
    const isOnsen = mesh.name.includes('Onsen2F_Water');
    const isFountain = mesh.name.includes('BambooFountain_Water');

    if (mesh.name === 'Water_Natural') {
      const waterGeom = new THREE.PlaneGeometry(size.x, size.z);
      const water = new Water(waterGeom, {
        textureWidth: 512,
        textureHeight: 512,
        waterNormals: waterNormalTex,
        sunDirection: sunLight.position.clone().normalize(),
        sunColor: 0xfff5e2,
        waterColor: 0x0a3c48,
        distortionScale: 2.6,
        fog: true,
      });
      if (water.material?.uniforms?.size) {
        water.material.uniforms.size.value = 1.65;
      }
      water.rotation.x = -Math.PI / 2;
      water.position.set(center.x, center.y, center.z);
      scene.add(water);
      threeWaterObjects.push(water);
      mesh.visible = false;
      return;
    }

    // Zero-extra-render-pass animated HDRI water for ponds, mirror pool, onsen & bamboo fountain
    const normCopy = waterNormalTex.clone();
    normCopy.wrapS = THREE.RepeatWrapping;
    normCopy.wrapT = THREE.RepeatWrapping;
    normCopy.repeat.set(Math.max(2, size.x * 0.65), Math.max(2, size.z * 0.65));
    normCopy.needsUpdate = true;
    const fixedColor = isMirrorPool ? 0x06232a : isOnsen ? 0x0f4c52 : isFountain ? 0x105560 : null;
    const fastMat = new THREE.MeshStandardMaterial({
      color: fixedColor ?? (isArtLake ? 0x136874 : 0x0e4d57),
      roughness: isMirrorPool ? 0.04 : 0.05,
      metalness: 0.14,
      envMapIntensity: 2.0,
      normalMap: normCopy,
      normalScale: new THREE.Vector2(isMirrorPool ? 0.18 : 0.34, isMirrorPool ? 0.18 : 0.34),
      transparent: true,
      opacity: isMirrorPool ? 0.90 : 0.84,
      side: THREE.DoubleSide,
    });
    mesh.material = fastMat;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    fastWaterMaterials.push({
      mat: fastMat,
      speedX: isOnsen || isFountain ? 0.18 : 0.045,
      speedY: isOnsen || isFountain ? -0.14 : 0.032,
      fixedColor,
      defaultColor: isArtLake ? 0x136874 : 0x0e4d57,
    });
    originalMaterials.set(mesh, { mat: fastMat, isGlass: false, isWater: true });
    return;
  }

  const isFlame = mesh.name.includes('Fireplace_Flame') || mesh.name.includes('FirePit_Flame');
  if (isFlame) {
    animatedFlameMeshes.push({ mesh, baseY: mesh.position.y, baseScaleY: mesh.scale.y, seed: Math.random() * 10 });
  }

  if (isGlass) {
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    if (mat) {
      mat.transparent = true;
      mat.opacity = 0.25;
      mat.roughness = 0.04;
      mat.metalness = 0.1;
      mat.envMapIntensity = 1.6;
      mat.depthWrite = false;
    }
  } else if (isFoliageCard) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (mat) {
      mat.alphaTest = 0.42;
      mat.transparent = false;
      mat.depthWrite = true;
      mat.side = THREE.DoubleSide;
      mat.roughness = 0.80;
      mat.metalness = 0.0;
      if (!snowTintMaterials.has(mat)) {
        snowTintMaterials.set(mat, mat.color.clone());
      }
    }
  } else {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (mat && mat.emissive && mat.emissive.getHex() !== 0) {
      emissiveMaterials.push(mat);
    }
    if (mat && mat.color && (
      matName.includes('Roof') ||
      matName.includes('Grass') ||
      matName.includes('Leaf') ||
      matName.includes('Foliage') ||
      matName.includes('PavilionRed')
    )) {
      if (!snowTintMaterials.has(mat)) {
        snowTintMaterials.set(mat, mat.color.clone());
      }
    }
  }

  originalMaterials.set(mesh, { mat: mesh.material, isGlass, isWater: false });

  const skipCollider =
    isInsideInteractiveDoor(mesh) ||
    colName === 'Roof_Main' ||
    colName === 'Forest' ||
    mesh.name.includes('Stair_Tread') ||
    mesh.name.includes('Stair_Handrail') ||
    mesh.name.includes('Floor2_Landing_N') ||
    mesh.name.includes('Pit_Step_') ||
    mesh.name.includes('Treehouse_AncientTree') ||
    mesh.name.includes('Bridge_Plank_') ||
    mesh.name.includes('SteppingStone_') ||
    mesh.name.includes('Swing_Rope') ||
    mesh.name.includes('Swing_Seat') ||
    mesh.name.includes('Swing_Pillow') ||
    mesh.name.includes('RainChain') ||
    mesh.name.includes('FirePit_Flame') ||
    mesh.name.includes('HerbTuft') ||
    mesh.name.includes('GardenBollard') ||
    mesh.name.includes('Pet_') ||
    mesh.name.includes('Lotus') ||
    mesh.name.includes('Reed') ||
    mesh.name.includes('Lantern');

  if (!skipCollider) {
    mesh.updateMatrixWorld(true);
    const cMesh = new THREE.Mesh(mesh.geometry);
    cMesh.applyMatrix4(mesh.matrixWorld);
    colliderGroup.add(cMesh);
  }

  // Queue single-material static meshes for draw-call batch merging
  if (mergeCandidates && mat && !Array.isArray(mat) && !isFlame && !isDynamicSubtree(mesh) && mesh.geometry?.attributes?.position) {
    const key = `${colName}::${mat.uuid}::${isGlass ? 1 : 0}`;
    if (!mergeCandidates.has(key)) {
      mergeCandidates.set(key, { colName, mat, isGlass, meshes: [] });
    }
    mergeCandidates.get(key).meshes.push(mesh);
  }
}

function optimizeStaticBatches(mergeCandidates) {
  const mergedRoot = new THREE.Group();
  mergedRoot.name = 'MergedStaticBatches';
  scene.add(mergedRoot);

  let mergedOldCount = 0;
  let mergedBatchCount = 0;

  mergeCandidates.forEach(({ colName, mat, isGlass, meshes }) => {
    if (meshes.length < 2) return;
    const normGeoms = [];
    for (let i = 0; i < meshes.length; i++) {
      const m = meshes[i];
      m.updateMatrixWorld(true);
      let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      g.applyMatrix4(m.matrixWorld);
      if (!g.attributes.normal) {
        g.computeVertexNormals();
      }
      if (!g.attributes.uv) {
        const count = g.attributes.position.count;
        g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
      }
      Object.keys(g.attributes).forEach((attrName) => {
        if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
          g.deleteAttribute(attrName);
        }
      });
      normGeoms.push(g);
    }

    const mergedGeom = mergeGeometries(normGeoms, false);
    normGeoms.forEach((g) => g.dispose());
    if (!mergedGeom) return;

    const mergedMesh = new THREE.Mesh(mergedGeom, mat);
    mergedMesh.name = `Merged_${colName}_${mergedBatchCount}`;
    mergedMesh.castShadow = !isGlass;
    mergedMesh.receiveShadow = !isGlass;
    mergedRoot.add(mergedMesh);

    const bucket = collectionBuckets.get(colName) || [];
    const dropSet = new Set(meshes);
    const nextBucket = bucket.filter((item) => !dropSet.has(item));
    nextBucket.push(mergedMesh);
    collectionBuckets.set(colName, nextBucket);

    originalMaterials.set(mergedMesh, { mat, isGlass, isWater: false });
    meshes.forEach((m) => {
      originalMaterials.delete(m);
      if (m.parent) m.parent.remove(m);
      m.geometry.dispose();
    });

    mergedOldCount += meshes.length;
    mergedBatchCount += 1;
  });

  console.log(`[v6 Perf] Merged ${mergedOldCount} static meshes into ${mergedBatchCount} GPU batches`);
}

function setCollectionVisible(colName, visible) {
  const list = collectionBuckets.get(colName) || [];
  list.forEach((obj) => {
    if (!obj.userData?.collider_only) obj.visible = visible;
  });
  refreshShadows();
}

function setClayMode(enabled) {
  originalMaterials.forEach((info, mesh) => {
    if (info.isGlass || info.isWater) return;
    mesh.material = enabled ? clayMaterial : info.mat;
  });
  if (!enabled && activeMood === 'snow') {
    applySnowRoofAndGroundTint(true);
  }
  statusAnnounce.textContent = enabled ? '已开启白模素模模式（保留玻璃与湖面反射）' : '已恢复实景 PBR 贴图材质';
}

const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath('/draco/');
const loader = new GLTFLoader();
loader.setDRACOLoader(dracoLoader);
loader.load(
  '/models/dream_house.glb',
  (gltf) => {
    const root = gltf.scene;
    scene.add(root);
    root.updateMatrixWorld(true);

    const colliderGroup = new THREE.Group();
    const mergeCandidates = new Map();
    root.traverse((child) => {
      if (child.name === 'Swing_Pivot') swingPivot = child;
      if (child.name === 'Lake_Boat_Root') boatRoot = child;
      if (child.userData?.interactive_door) {
        registerInteractiveDoor(child);
      }
      if (child.isMesh) {
        registerMesh(child, colliderGroup, mergeCandidates);
      }
    });
    optimizeStaticBatches(mergeCandidates);

    loadPercent.textContent = '正在构建游戏级物理碰撞网格…';
    setTimeout(() => {
      worldOctree.fromGraphNode(colliderGroup);
      octreeReady = true;
      applyMood('afternoon');
      refreshShadows();
      loadingOverlay.hidden = true;
      statusAnnounce.textContent = '加载完成 · v9 东西厢平顶大露台(254.6m²) + 2F主卧隔音套房 + 全平客厅与平整门窗';
    }, 60);
  },
  (xhr) => {
    if (xhr.total > 0) {
      const pct = Math.min(99, Math.round((xhr.loaded / xhr.total) * 100));
      loadProgress.value = pct;
      loadPercent.textContent = `${pct}%`;
    }
  },
  (err) => {
    console.error('Failed to load GLB:', err);
    loadPercent.textContent = '模型加载失败，请检查 /models/dream_house.glb';
  }
);

// ---------------------------------------------------------------------------
// 12 Smooth Camera Bookmarks (Three.js Y-up: X, Z_blender, -Y_blender)
// ---------------------------------------------------------------------------
const BOOKMARKS = {
  aerial:    { label: '鸟瞰全景',   pos: [24.0, 20.0, 24.0],    target: [-1.0, 2.6, -4.0],     roof: true,  sec: true },
  cutaway2f: { label: '二层剖切',   pos: [-1.5, 49.0, 1.5],     target: [-1.5, 1.0, 1.0],      roof: false, sec: true },
  cutaway1f: { label: '一层全户型', pos: [-1.5, 48.0, 1.5],     target: [-1.5, 1.0, 1.0],      roof: false, sec: false },
  boat:      { label: '泛舟巡湖',   pos: [5.0, 1.4, 29.0],      target: [-2.0, 2.4, -2.0],     roof: true,  sec: true, cruise: true },
  skybridge: { label: '空中吊桥',   pos: [6.4, 7.6, -12.6],     target: [11.2, 4.3, -17.2],    roof: true,  sec: true },
  onsen:     { label: '二层私汤',   pos: [-7.2, 6.2, -8.8],     target: [-11.0, 4.5, -12.5],   roof: true,  sec: true },
  living:    { label: '壁炉客厅',   pos: [0.95, 1.95, -8.2],    target: [-4.8, 1.05, -10.15],  roof: true,  sec: true },
  pavilion:  { label: '飞檐红亭',   pos: [-13.5, 4.3, 18.5],    target: [-22.0, 1.5, 6.8],     roof: true,  sec: true },
  treehouse: { label: '树屋书房',   pos: [8.4, 6.2, -13.0],     target: [10.8, 4.7, -21.5],    roof: true,  sec: true },
  master2f:  { label: '二层主卧',   pos: [1.0, 5.8, -8.2],      target: [-1.8, 4.9, -12.2],    roof: true,  sec: true },
  bridge:    { label: '庭院木桥',   pos: [0, 2.3, 25.5],        target: [0, 2.6, -7.0],        roof: true,  sec: true },
  foyer:     { label: '入户玄关',   pos: [-15.8, 2.2, -12.6],   target: [-10.0, 1.7, -12.6],   roof: true,  sec: true },
  entrance:  { label: '山门路口',   pos: [-15.2, 3.2, -88.2],   target: [-13.5, 1.3, -79.4],   roof: true,  sec: true },
};

let camAnim = null;

function jumpToBookmark(key) {
  const bm = BOOKMARKS[key];
  if (!bm) return;
  if (navMode === 'walk') setNavMode('orbit');
  boatCruiseActive = Boolean(bm.cruise);

  swRoof.checked = bm.roof;
  swSecond.checked = bm.sec;
  setCollectionVisible('Roof_Main', bm.roof);
  setCollectionVisible('Second_Floor', bm.sec);

  const endPos = new THREE.Vector3(...bm.pos);
  const endTarget = new THREE.Vector3(...bm.target);
  if (prefersReducedMotion && !bm.cruise) {
    camera.position.copy(endPos);
    orbit.target.copy(endTarget);
    orbit.update();
  } else {
    camAnim = { startPos: camera.position.clone(), endPos, startTarget: orbit.target.clone(), endTarget, t: 0, duration: 0.9 };
  }

  bookmarkBtns.forEach((btn) => {
    const active = btn.dataset.cam === key;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
  statusAnnounce.textContent = bm.cruise ? '正在泛舟巡湖：缓缓绕湖饱览山水幽居全貌（拖拽鼠标即可随时接管）' : `已切换机位：${bm.label}`;
}

orbit.addEventListener('start', () => {
  if (boatCruiseActive) {
    boatCruiseActive = false;
  }
});

// ---------------------------------------------------------------------------
// First-Person Game Walk Physics & Controls
// ---------------------------------------------------------------------------
let navMode = 'orbit';
const moveKeys = { w: false, a: false, s: false, d: false, shift: false, space: false };

function placePlayerAt(x, feetY, z, lookTarget) {
  playerCollider.start.set(x, feetY + PLAYER_RADIUS, z);
  playerCollider.end.set(x, feetY + PLAYER_HEIGHT - PLAYER_RADIUS, z);
  playerVelocity.set(0, 0, 0);
  camera.position.copy(playerCollider.end);
  if (lookTarget) camera.lookAt(lookTarget);
}

function setNavMode(mode) {
  navMode = mode;
  boatCruiseActive = false;
  isSwinging = false;
  navModeBtns.forEach((btn) => {
    const active = btn.dataset.navMode === mode;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });

  if (mode === 'walk') {
    orbit.enabled = false;
    if (hudDock) hudDock.hidden = true;
    walkHint.hidden = false;
    fpsCrosshair.hidden = false;
    swRoof.checked = true;
    swSecond.checked = true;
    setCollectionVisible('Roof_Main', true);
    setCollectionVisible('Second_Floor', true);
    placePlayerAt(0, 0.15, 2.5, new THREE.Vector3(0, 1.8, -10.0));
    statusAnnounce.textContent = '进入第一人称漫游：可上二楼、过空中吊桥进树屋，靠近秋千按 E 荡起来';
  } else {
    if (pointerLock.isLocked) pointerLock.unlock();
    if (hudDock) hudDock.hidden = false;
    walkHint.hidden = true;
    fpsCrosshair.hidden = true;
    doorPrompt.hidden = true;
    orbit.enabled = true;
    const lookDir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    orbit.target.copy(camera.position).addScaledVector(lookDir, 6.0);
    orbit.update();
    statusAnnounce.textContent = '轨道俯瞰模式：拖拽旋转 · 滚轮缩放 · 右键平移';
  }
}

function playerCollisions() {
  if (!octreeReady) return;
  playerOnFloor = false;
  for (let iter = 0; iter < 3; iter++) {
    const result = worldOctree.capsuleIntersect(playerCollider);
    if (!result) break;
    if (result.normal.y > 0.35) {
      playerOnFloor = true;
    } else {
      playerVelocity.addScaledVector(result.normal, -result.normal.dot(playerVelocity));
    }
    if (result.depth >= 1e-6) {
      playerCollider.translate(result.normal.multiplyScalar(result.depth));
    }
  }

  const pBox = new THREE.Box3(
    new THREE.Vector3(playerCollider.start.x - PLAYER_RADIUS, playerCollider.start.y - PLAYER_RADIUS, playerCollider.start.z - PLAYER_RADIUS),
    new THREE.Vector3(playerCollider.end.x + PLAYER_RADIUS, playerCollider.end.y + PLAYER_RADIUS, playerCollider.end.z + PLAYER_RADIUS)
  );
  for (let i = 0; i < interactiveDoors.length; i++) {
    const d = interactiveDoors[i];
    if (d.progress > 0.45) continue;
    if (pBox.intersectsBox(d.box)) {
      const center = new THREE.Vector3();
      d.box.getCenter(center);
      const push = new THREE.Vector3(playerCollider.start.x - center.x, 0, playerCollider.start.z - center.z);
      if (push.lengthSq() < 1e-5) push.set(0, 0, 1);
      push.normalize().multiplyScalar(0.08);
      playerCollider.translate(push);
    }
  }

  if (playerCollider.start.y < -0.55) {
    placePlayerAt(0, 0.25, 14.0, new THREE.Vector3(0, 1.8, -6.0));
    statusAnnounce.textContent = '已触及深水区，自动返回亲水木桥岸边';
  }
}

function updatePlayerPhysics(dt) {
  if (isSwinging && swingPivot) {
    // Ride attached smoothly above swinging seat
    const seatWorld = new THREE.Vector3(0, -2.02 + 0.95, 0.02);
    swingPivot.localToWorld(seatWorld);
    camera.position.copy(seatWorld);
    return;
  }

  const stepDt = dt / STEPS_PER_FRAME;
  const forward = new THREE.Vector3();
  camera.getWorldDirection(forward);
  forward.y = 0;
  if (forward.lengthSq() > 1e-6) forward.normalize();
  const side = new THREE.Vector3().crossVectors(forward, camera.up).normalize();

  const moveSpeed = (moveKeys.shift ? 26.0 : 15.5) * (playerOnFloor ? 1.0 : 0.38);
  const inputDir = new THREE.Vector3();
  if (moveKeys.w) inputDir.add(forward);
  if (moveKeys.s) inputDir.sub(forward);
  if (moveKeys.d) inputDir.add(side);
  if (moveKeys.a) inputDir.sub(side);
  if (inputDir.lengthSq() > 0) inputDir.normalize();

  for (let s = 0; s < STEPS_PER_FRAME; s++) {
    playerVelocity.addScaledVector(inputDir, moveSpeed * stepDt);

    if (playerOnFloor && moveKeys.space) {
      playerVelocity.y = 7.4;
      playerOnFloor = false;
    }

    const damping = Math.exp(-6.5 * stepDt) - 1;
    if (!playerOnFloor) {
      playerVelocity.y -= GRAVITY * stepDt;
      playerVelocity.x += playerVelocity.x * damping * 0.15;
      playerVelocity.z += playerVelocity.z * damping * 0.15;
    } else if (inputDir.lengthSq() === 0 && !moveKeys.space) {
      playerVelocity.multiplyScalar(Math.exp(-18.0 * stepDt));
      if (playerVelocity.lengthSq() < 0.01) playerVelocity.set(0, 0, 0);
    } else {
      playerVelocity.y -= GRAVITY * 0.25 * stepDt;
      playerVelocity.addScaledVector(playerVelocity, damping);
    }

    const deltaPos = playerVelocity.clone().multiplyScalar(stepDt);
    playerCollider.translate(deltaPos);
    playerCollisions();
  }

  const horizSpeed = Math.hypot(playerVelocity.x, playerVelocity.z);
  let bobOffset = 0;
  if (playerOnFloor && horizSpeed > 0.6 && !prefersReducedMotion) {
    walkBobTime += dt * (moveKeys.shift ? 13.0 : 9.0);
    bobOffset = Math.sin(walkBobTime) * 0.032;
  }
  camera.position.set(playerCollider.end.x, playerCollider.end.y + bobOffset, playerCollider.end.z);
}

// ---------------------------------------------------------------------------
// Living World Animation Update (Smoke, Steam, Fire, Koi, Swing, Snow, Cruise)
// ---------------------------------------------------------------------------
function updateLivingWorld(dt, elapsed) {
  if (prefersReducedMotion) return;

  // 1. Courtyard Swing Motion
  if (swingPivot) {
    const amp = isSwinging ? 0.34 : 0.065;
    const freq = isSwinging ? 1.85 : 1.35;
    swingPivot.rotation.x = Math.sin(elapsed * freq) * amp;
    swingPivot.updateMatrixWorld(true);
  }

  // 2. Boat Gentle Lake Bob + Scenic Cruise Camera
  if (boatRoot) {
    boatRoot.position.y = -1.11 + Math.sin(elapsed * 1.4) * 0.025;
    boatRoot.rotation.z = Math.sin(elapsed * 1.1) * 0.025;
    boatRoot.rotation.x = Math.cos(elapsed * 0.9) * 0.018;
  }
  if (boatCruiseActive && navMode === 'orbit' && !camAnim) {
    boatCruiseAngle += dt * 0.16;
    const bx = 22.0 * Math.sin(boatCruiseAngle);
    const bz = 44.0 + 18.0 * Math.cos(boatCruiseAngle);
    const by = 1.45 + Math.sin(elapsed * 1.3) * 0.08;
    camera.position.set(bx, by, bz);
    orbit.target.set(0.0, 2.4, -3.5);
    orbit.update();
  }

  // 3. Fireplace & Fire Pit Flicker
  for (let i = 0; i < animatedFlameMeshes.length; i++) {
    const f = animatedFlameMeshes[i];
    const pulse = 1.0 + 0.14 * Math.sin(elapsed * 9.5 + f.seed) + 0.08 * Math.cos(elapsed * 15.0 + f.seed * 2);
    f.mesh.scale.y = f.baseScaleY * pulse;
    f.mesh.scale.x = 1.0 + (1.0 - pulse) * 0.35;
  }
  for (let i = 0; i < practicalLights.length; i++) {
    const pl = practicalLights[i];
    if (!pl.userData.fireFlicker) continue;
    const cfg = MOOD_PRESETS[activeMood];
    const mult = Math.max(0.75, cfg.practicalMult);
    const flicker = 0.88 + 0.16 * Math.sin(elapsed * 11.0 + i * 2.1) + 0.08 * Math.cos(elapsed * 17.5);
    pl.intensity = pl.userData.baseIntensity * mult * flicker;
  }

  // 4. Swimming Koi Schools
  for (let i = 0; i < koiSwimmers.length; i++) {
    const k = koiSwimmers[i];
    const ang = elapsed * k.speed + k.phase;
    const nx = k.cx + k.rx * Math.cos(ang);
    const nz = k.cz + k.rz * Math.sin(ang);
    const vx = -k.rx * k.speed * Math.sin(ang);
    const vz = k.rz * k.speed * Math.cos(ang);
    k.group.position.set(nx, k.cy + Math.sin(elapsed * 2.0 + k.phase) * 0.01, nz);
    k.group.rotation.y = Math.atan2(vx, vz);
    k.tail.rotation.y = Math.sin(elapsed * 9.0 + k.phase) * 0.35;
  }

  // 5. Chimney Smoke Puffs (-5.12, 10.12, -10.125)
  const smokeVisibility = activeMood === 'snow' ? 0.52 : activeMood === 'sunset' || activeMood === 'night' ? 0.40 : 0.24;
  for (let i = 0; i < smokeSprites.length; i++) {
    const item = smokeSprites[i];
    item.t = (item.t + dt * 0.16) % 1.0;
    const p = item.t;
    item.sp.position.set(
      -5.12 + p * 1.45 + Math.sin(p * 5 + i) * 0.18 + item.drift * p,
      10.12 + p * 5.2,
      -10.125 - p * 1.15
    );
    const sc = 0.32 + p * 1.85;
    item.sp.scale.set(sc, sc, 1);
    item.sp.material.opacity = Math.sin(p * Math.PI) * smokeVisibility;
  }

  // 6. Outdoor Onsen Rising Steam (-10.75, 4.65, -12.55)
  const steamVis = activeMood === 'snow' ? 0.45 : activeMood === 'morning' || activeMood === 'night' || activeMood === 'sunset' ? 0.32 : 0.15;
  for (let i = 0; i < steamSprites.length; i++) {
    const item = steamSprites[i];
    item.t = (item.t + dt * 0.24) % 1.0;
    const p = item.t;
    item.sp.position.set(
      -10.75 + item.ox + Math.sin(elapsed + i) * 0.14,
      4.68 + p * 1.55,
      -12.55 + item.oz + Math.cos(elapsed * 0.8 + i) * 0.12
    );
    const sc = 0.45 + p * 1.15;
    item.sp.scale.set(sc, sc, 1);
    item.sp.material.opacity = Math.sin(p * Math.PI) * steamVis;
  }

  // 7. Starry Night Fireflies
  if (fireflyPoints && fireflyPoints.visible) {
    const attr = fireflyPoints.geometry.attributes.position;
    for (let i = 0; i < fireflyBasePos.length; i++) {
      const f = fireflyBasePos[i];
      attr.setXYZ(
        i,
        f.bx + Math.sin(elapsed * f.speed + f.phase) * 0.9,
        f.by + Math.sin(elapsed * (f.speed * 1.4) + f.phase) * 0.45,
        f.bz + Math.cos(elapsed * (f.speed * 0.9) + f.phase) * 0.9
      );
    }
    attr.needsUpdate = true;
    fireflyPoints.material.opacity = 0.65 + 0.35 * Math.sin(elapsed * 2.4);
  }

  // 8. Winter Snowfall
  if (snowPoints && snowPoints.visible) {
    const attr = snowPoints.geometry.attributes.position;
    for (let i = 0; i < snowVelocities.length; i++) {
      const v = snowVelocities[i];
      let x = attr.getX(i) + (v.driftX + Math.sin(elapsed + v.phase) * 0.3) * dt;
      let y = attr.getY(i) - v.vy * dt;
      let z = attr.getZ(i) + Math.cos(elapsed * 0.7 + v.phase) * 0.2 * dt;
      if (y < -1.0) {
        y = 25.0;
        x = (Math.random() - 0.5) * 76;
        z = (Math.random() - 0.5) * 76 - 2;
      }
      attr.setXYZ(i, x, y, z);
    }
    attr.needsUpdate = true;
  }
}

// ---------------------------------------------------------------------------
// Procedural Web Audio Spatial Ambient Soundscape (Zero External Audio Files!)
// ---------------------------------------------------------------------------
class SpatialAudioEngine {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this.master = null;
    this.channels = {};
    this.nextKnockAt = 0;
    this.nextBirdAt = 0;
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
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.0;
    this.master.connect(this.ctx.destination);

    this._addLoop('wind', 'bandpass', 320, 0.7);
    this._addLoop('waterfall', 'lowpass', 720, 0.5);
    this._addLoop('fire', 'bandpass', 520, 1.4);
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

  update(camPos, elapsed) {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const distAtt = (ax, ay, az, maxD) => Math.max(0, 1 - camPos.distanceTo(new THREE.Vector3(ax, ay, az)) / maxD);

    // Wind audible gently everywhere outside/terraces
    this.channels.wind.gain.setTargetAtTime(0.10, now, 0.2);
    // West Red Pavilion Waterfall
    const wfGain = distAtt(-20.4, 0, 14.2, 32) * 0.26;
    this.channels.waterfall.gain.setTargetAtTime(wfGain, now, 0.15);
    // Fireplace + Fire Pit warmth crackle
    const fireGain = Math.max(distAtt(-4.8, 1.0, -10.1, 14), distAtt(10.5, 0.4, 12.6, 18)) * 0.24;
    this.channels.fire.gain.setTargetAtTime(fireGain, now, 0.15);

    // Periodic Bamboo Fountain *shishi-odoshi* knock (`惊鹿`)
    if (elapsed > this.nextKnockAt) {
      this.nextKnockAt = elapsed + 7.5 + Math.random() * 4.0;
      this._playHollowKnock(distAtt(16.15, 0.5, -2.55, 28));
    }
    // Gentle distant mountain birds during sunlit moods
    if (activeMood !== 'night' && elapsed > this.nextBirdAt) {
      this.nextBirdAt = elapsed + 3.2 + Math.random() * 4.5;
      this._playBirdChirp(0.8);
    }
  }
}
const audioEngine = new SpatialAudioEngine();

// ---------------------------------------------------------------------------
// Input & UI Event Bindings
// ---------------------------------------------------------------------------
let walkDragLooking = false;
let walkLastX = 0;
let walkLastY = 0;
let walkDragMoved = false;

renderer.domElement.addEventListener('pointerdown', (e) => {
  if (navMode === 'walk' && !pointerLock.isLocked && e.button === 0) {
    walkDragLooking = true;
    walkDragMoved = false;
    walkLastX = e.clientX;
    walkLastY = e.clientY;
  }
});

window.addEventListener('pointermove', (e) => {
  if (navMode === 'walk' && walkDragLooking && !pointerLock.isLocked) {
    const dx = e.clientX - walkLastX;
    const dy = e.clientY - walkLastY;
    if (Math.abs(dx) > 2 || Math.abs(dy) > 2) walkDragMoved = true;
    walkLastX = e.clientX;
    walkLastY = e.clientY;
    const euler = new THREE.Euler(0, 0, 0, 'YXZ');
    euler.setFromQuaternion(camera.quaternion);
    euler.y -= dx * 0.0032;
    euler.x = Math.max(-Math.PI * 0.44, Math.min(Math.PI * 0.44, euler.x - dy * 0.0032));
    camera.quaternion.setFromEuler(euler);
  }
});

window.addEventListener('pointerup', () => {
  walkDragLooking = false;
});

renderer.domElement.addEventListener('click', () => {
  if (navMode === 'walk') {
    if (walkDragMoved) {
      walkDragMoved = false;
      return;
    }
    if (hoveredDoor) {
      toggleDoor(hoveredDoor);
    }
    if (!pointerLock.isLocked && renderer.domElement.requestPointerLock) {
      try {
        const res = renderer.domElement.requestPointerLock();
        if (res && typeof res.catch === 'function') {
          res.catch(() => {
            statusAnnounce.textContent = '可按住鼠标左键拖拽环顾四周 · WASD 移动 · E 开关门/荡秋千';
          });
        }
      } catch (_) {
        statusAnnounce.textContent = '可按住鼠标左键拖拽环顾四周 · WASD 移动 · E 开关门/荡秋千';
      }
    }
  }
});

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (k === 'w' || e.key === 'ArrowUp') moveKeys.w = true;
  if (k === 's' || e.key === 'ArrowDown') moveKeys.s = true;
  if (k === 'a' || e.key === 'ArrowLeft') moveKeys.a = true;
  if (k === 'd' || e.key === 'ArrowRight') moveKeys.d = true;
  if (e.key === 'Shift') moveKeys.shift = true;
  if (e.code === 'Space') {
    moveKeys.space = true;
    if (navMode === 'walk') {
      e.preventDefault();
      if (isSwinging) toggleSwingRide();
    }
  }
  if (k === 'e' && navMode === 'walk') {
    if (hoveredDoor) toggleDoor(hoveredDoor);
    else if (isSwinging || swingInRange) toggleSwingRide();
  }
});

window.addEventListener('keyup', (e) => {
  const k = e.key.toLowerCase();
  if (k === 'w' || e.key === 'ArrowUp') moveKeys.w = false;
  if (k === 's' || e.key === 'ArrowDown') moveKeys.s = false;
  if (k === 'a' || e.key === 'ArrowLeft') moveKeys.a = false;
  if (k === 'd' || e.key === 'ArrowRight') moveKeys.d = false;
  if (e.key === 'Shift') moveKeys.shift = false;
  if (e.code === 'Space') moveKeys.space = false;
});

toggleHudBtn.addEventListener('click', () => {
  const isExpanded = toggleHudBtn.getAttribute('aria-expanded') === 'true';
  const next = !isExpanded;
  toggleHudBtn.setAttribute('aria-expanded', String(next));
  toggleHudBtn.textContent = next ? '收起面板' : '设置面板';
  controlDrawer.hidden = !next;
});

navModeBtns.forEach((btn) => btn.addEventListener('click', () => setNavMode(btn.dataset.navMode)));
moodBtns.forEach((btn) => btn.addEventListener('click', () => applyMood(btn.dataset.mood)));
bookmarkBtns.forEach((btn) => btn.addEventListener('click', () => jumpToBookmark(btn.dataset.cam)));

swRoof.addEventListener('change', () => setCollectionVisible('Roof_Main', swRoof.checked));
swSecond.addEventListener('change', () => setCollectionVisible('Second_Floor', swSecond.checked));
swForest.addEventListener('change', () => setCollectionVisible('Forest', swForest.checked));
swClay.addEventListener('change', () => setClayMode(swClay.checked));
if (swAudio) {
  swAudio.addEventListener('change', () => {
    audioEngine.setEnabled(swAudio.checked);
    statusAnnounce.textContent = swAudio.checked ? '已开启空间环境音效（随位置渐变瀑布、炉火、惊鹿与鸟鸣）' : '已静音空间环境音效';
  });
}
if (blueprintDialog) {
  openBlueprintBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      if (pointerLock.isLocked) pointerLock.unlock();
      blueprintDialog.showModal();
    });
  });
}
if (closeBlueprintBtn && blueprintDialog) {
  closeBlueprintBtn.addEventListener('click', () => blueprintDialog.close());
  blueprintDialog.addEventListener('click', (e) => {
    if (e.target === blueprintDialog) blueprintDialog.close();
  });
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
});

// ---------------------------------------------------------------------------
// Main Render Loop
// ---------------------------------------------------------------------------
const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;

  if (camAnim) {
    camAnim.t += dt / camAnim.duration;
    const u = Math.min(1, camAnim.t);
    const ease = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
    camera.position.lerpVectors(camAnim.startPos, camAnim.endPos, ease);
    orbit.target.lerpVectors(camAnim.startTarget, camAnim.endTarget, ease);
    if (u >= 1) camAnim = null;
  }

  updateDoors(dt);
  updateLivingWorld(dt, elapsed);
  audioEngine.update(camera.position, elapsed);

  if (navMode === 'orbit') {
    orbit.update();
  } else {
    updatePlayerPhysics(dt);
    checkWalkPrompts();
  }

  if (!prefersReducedMotion) {
    for (let i = 0; i < threeWaterObjects.length; i++) {
      const w = threeWaterObjects[i];
      if (w.material?.uniforms?.time) {
        w.material.uniforms.time.value += dt * 0.55;
      }
    }
    for (let i = 0; i < fastWaterMaterials.length; i++) {
      const fw = fastWaterMaterials[i];
      if (fw.mat.normalMap) {
        fw.mat.normalMap.offset.x = (fw.mat.normalMap.offset.x + dt * fw.speedX) % 1.0;
        fw.mat.normalMap.offset.y = (fw.mat.normalMap.offset.y + dt * fw.speedY) % 1.0;
      }
    }
  }

  composer.render();
}

animate();
