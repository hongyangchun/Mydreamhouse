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

const navModeBtns = Array.from(document.querySelectorAll('[data-nav-mode]'));
const moodBtns = Array.from(document.querySelectorAll('[data-mood]'));
const bookmarkBtns = Array.from(document.querySelectorAll('[data-cam]'));

// ---------------------------------------------------------------------------
// Renderer, Scene, Post-Processing (Bloom) & Camera
// ---------------------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#b9d4ea');
scene.fog = new THREE.FogExp2('#c4d8e6', 0.0042);

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 1200);
camera.position.set(-19.5, 18.5, 25.5);

// Post-processing with subtle cinematic bloom on sunset lanterns
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.12,
  0.45,
  1.05
);
composer.addPass(bloomPass);

// Controls
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.enableDamping = true;
orbit.dampingFactor = 0.07;
orbit.maxPolarAngle = Math.PI * 0.495;
orbit.minDistance = 1.8;
orbit.maxDistance = 260.0;
orbit.target.set(0, 2.4, -4.5);

const pointerLock = new PointerLockControls(camera, renderer.domElement);

// ---------------------------------------------------------------------------
// HDRI Environment Maps + Dynamic Lighting System
// ---------------------------------------------------------------------------
const pmrem = new THREE.PMREMGenerator(renderer);
pmrem.compileEquirectangularShader();
const rgbeLoader = new RGBELoader();
const hdriCache = new Map();

function loadAndApplyHDRI(moodKey) {
  if (hdriCache.has(moodKey)) {
    const tex = hdriCache.get(moodKey);
    scene.environment = tex;
    scene.background = tex;
    return;
  }
  rgbeLoader.load(
    `/hdri/${moodKey}.hdr`,
    (hdrTex) => {
      hdrTex.mapping = THREE.EquirectangularReflectionMapping;
      const envMap = pmrem.fromEquirectangular(hdrTex).texture;
      hdrTex.dispose();
      hdriCache.set(moodKey, envMap);
      if (activeMood === moodKey) {
        scene.environment = envMap;
        scene.background = envMap;
      }
    },
    undefined,
    () => {
      // Fallback gracefully to solid sky color if HDRI unavailable
    }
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

// Practical warm point lights (Three.js Y-up: X, Z_blender, -Y_blender)
const practicalLightSpecs = [
  [-1.5, 3.1, -10.1, 7.5, 18, '#ffba66', false],   // Living room
  [-4.55, 1.05, -10.15, 12.0, 14, '#ff7d29', true], // Living room glowing hearth fireplace!
  [-10.2, 3.1, -1.5, 6.5, 16, '#ffba66', false],   // Kitchen & Dining
  [-10.2, 3.1, -12.6, 5.5, 14, '#ffba66', false],  // Entry Foyer
  [10.2, 3.1, -1.2, 6.0, 16, '#ffba66', false],    // Study & Gym
  [-1.2, 6.6, -10.2, 7.0, 16, '#ffba66', false],   // 2F Master Suite
  [4.4, 6.5, -11.0, 6.0, 15, '#ffba66', false],    // 2F Tea Corner
  [0, 3.3, -6.0, 4.5, 14, '#ffba66', false],       // Veranda
  [-22.0, 2.5, 6.8, 9.5, 20, '#ffba66', false],    // Red Pavilion
  [11.2, 5.85, -21.8, 9.5, 20, '#ffba66', false],  // NE Treehouse Study
  [0, 1.4, 23.5, 5.5, 14, '#ffba66', false],       // Wooden Pier
  [4.35, 2.25, -1.15, 5.5, 14, '#ffba66', false],  // Courtyard Swing
  [-10.8, 1.1, 12.6, 4.5, 12, '#ffba66', false],   // SW Lakeside Viewing Bench
  [24.6, 1.5, -1.5, 6.0, 14, '#ffba66', false],    // East Woodland Creek Tea Deck
  [8.8, 6.45, -10.4, 6.0, 14, '#ffba66', false],   // 2F East Pergola
  [-23.5, 2.75, -13.0, 7.0, 16, '#ffba66', false], // NW Slatted Carport
];

const practicalLights = practicalLightSpecs.map(([x, y, z, baseIntensity, distance, color, alwaysWarm]) => {
  const pl = new THREE.PointLight(color, baseIntensity * (alwaysWarm ? 0.55 : 0.2), distance, 1.6);
  pl.position.set(x, y, z);
  pl.userData.baseIntensity = baseIntensity;
  pl.userData.alwaysWarm = alwaysWarm;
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
    practicalMult: 1.25,
    exposure: 0.96,
    bloomStrength: 0.22,
    waterColor: 0x0b2c36,
  },
};

let activeMood = 'afternoon';
const emissiveMaterials = [];
const threeWaterObjects = [];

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
  renderer.toneMappingExposure = cfg.exposure;
  bloomPass.strength = cfg.bloomStrength;

  loadAndApplyHDRI(moodKey);

  practicalLights.forEach((pl) => {
    const mult = pl.userData.alwaysWarm ? Math.max(0.55, cfg.practicalMult) : cfg.practicalMult;
    pl.intensity = pl.userData.baseIntensity * mult;
  });
  emissiveMaterials.forEach((mat) => {
    const isFire = (mat.name || '').includes('Fireplace');
    mat.emissiveIntensity = isFire
      ? (moodKey === 'sunset' ? 4.2 : 2.8)
      : (moodKey === 'sunset' ? 3.2 : moodKey === 'morning' ? 1.5 : 0.7);
  });

  const sunDir = sunLight.position.clone().normalize();
  threeWaterObjects.forEach((w) => {
    if (w.material?.uniforms) {
      w.material.uniforms.sunDirection.value.copy(sunDir);
      w.material.uniforms.sunColor.value.set(cfg.sunColor);
      w.material.uniforms.waterColor.value.setHex(cfg.waterColor);
    }
  });

  moodBtns.forEach((btn) => {
    const active = btn.dataset.mood === moodKey;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
  statusAnnounce.textContent = `已切换至${cfg.label} HDRI 光影`;
}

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

// Interactive doors list
const interactiveDoors = []; // { root, kind, baseRotY, openAngleRad, basePos, slideVec, isOpen, progress, label, meshes, box }
const doorRaycaster = new THREE.Raycaster();
doorRaycaster.far = 3.2;
let hoveredDoor = null;

function registerInteractiveDoor(node) {
  const kind = node.userData.interactive_door;
  if (!kind) return;
  const openDeg = Number(node.userData.door_open_deg || 85);
  const slideArr = node.userData.door_slide || [0, 0, 0];
  // Blender (X, Y, Z) -> Three.js (X, Z, -Y)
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
    isOpen: node.name === 'Door_Living_Slider', // Living slider starts open for welcoming courtyard vista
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

function updateDoors(dt) {
  for (let i = 0; i < interactiveDoors.length; i++) {
    const d = interactiveDoors[i];
    const target = d.isOpen ? 1 : 0;
    if (Math.abs(d.progress - target) > 0.001) {
      d.progress = THREE.MathUtils.lerp(d.progress, target, Math.min(1, dt * 7.0));
      if (d.kind === 'slide') {
        d.root.position.copy(d.basePos).addScaledVector(d.slideVec, d.progress);
      } else {
        d.root.rotation.y = d.baseRotY + d.openAngleRad * d.progress;
      }
      d.root.updateMatrixWorld(true);
    }
    // Update closed-door blocking AABB
    d.box.setFromObject(d.root);
    d.box.expandByScalar(0.06);
  }
}

function checkDoorHover() {
  if (navMode !== 'walk') {
    hoveredDoor = null;
    doorPrompt.hidden = true;
    return;
  }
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
    doorPromptText.textContent = `${hoveredDoor.isOpen ? '关闭' : '打开'}门`;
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

function registerMesh(mesh, colliderGroup) {
  let colName = resolveCollection(mesh);
  // Also auto-group any elevated 2nd-floor interior furniture into Second_Floor so 1F cutaway hides it cleanly
  if (colName === 'Interior_Furniture') {
    mesh.updateMatrixWorld(true);
    const tb = new THREE.Box3().setFromObject(mesh);
    if (tb.min.y > 3.7) colName = 'Second_Floor';
  }
  if (!collectionBuckets.has(colName)) {
    collectionBuckets.set(colName, []);
  }
  collectionBuckets.get(colName).push(mesh);

  // Invisible walkable stair & threshold ramps (added to physics Octree, hidden visually)
  // IMPORTANT: build fresh Mesh(mesh.geometry) before applyMatrix4(matrixWorld) so transforms are NOT applied twice!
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
  const isWater = mesh.name.startsWith('Water_') || matName.includes('Water');

  if (isWater) {
    // Hide raw GLB water plane & replace with real-time mirror-reflective Three.js Water shader!
    mesh.updateMatrixWorld(true);
    const bbox = new THREE.Box3().setFromObject(mesh);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    bbox.getSize(size);
    bbox.getCenter(center);

    const isArtLake = mesh.name.includes('Artificial');
    const isEastCreek = mesh.name.includes('EastCreek');
    const isMirrorPool = mesh.name.includes('MirrorPool');
    const isFountain = mesh.name.includes('BambooFountain_Water');

    let waterGeom;
    if (isEastCreek) {
      // Preserve exact winding stream geometry mapped into Water's local XY plane
      const srcPos = mesh.geometry.attributes.position;
      const srcIdx = mesh.geometry.index;
      const tmp = new THREE.Vector3();
      const verts = [];
      const uvs = [];
      const pushVert = (vi) => {
        tmp.fromBufferAttribute(srcPos, vi).applyMatrix4(mesh.matrixWorld);
        verts.push(tmp.x - center.x, -(tmp.z - center.z), 0);
        uvs.push((tmp.x - center.x) * 0.25, -(tmp.z - center.z) * 0.25);
      };
      if (srcIdx) {
        for (let k = 0; k < srcIdx.count; k += 3) {
          const i0 = srcIdx.getX(k), i1 = srcIdx.getX(k + 1), i2 = srcIdx.getX(k + 2);
          const p0 = new THREE.Vector3().fromBufferAttribute(srcPos, i0).applyMatrix4(mesh.matrixWorld);
          const p1 = new THREE.Vector3().fromBufferAttribute(srcPos, i1).applyMatrix4(mesh.matrixWorld);
          const p2 = new THREE.Vector3().fromBufferAttribute(srcPos, i2).applyMatrix4(mesh.matrixWorld);
          const crossZ = (p1.x - p0.x) * (-(p2.z - p0.z)) - (-(p1.z - p0.z)) * (p2.x - p0.x);
          if (crossZ >= 0) { pushVert(i0); pushVert(i1); pushVert(i2); }
          else { pushVert(i0); pushVert(i2); pushVert(i1); }
        }
      } else {
        for (let k = 0; k < srcPos.count; k += 3) {
          pushVert(k); pushVert(k + 1); pushVert(k + 2);
        }
      }
      waterGeom = new THREE.BufferGeometry();
      waterGeom.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      waterGeom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      waterGeom.computeVertexNormals();
    } else if (isArtLake || isFountain) {
      waterGeom = new THREE.CircleGeometry(Math.max(size.x, size.z) * 0.52, isFountain ? 24 : 48);
    } else {
      waterGeom = new THREE.PlaneGeometry(size.x, size.z);
    }

    const water = new Water(waterGeom, {
      textureWidth: isArtLake || isEastCreek || isMirrorPool ? 512 : 1024,
      textureHeight: isArtLake || isEastCreek || isMirrorPool ? 512 : 1024,
      waterNormals: waterNormalTex,
      sunDirection: sunLight.position.clone().normalize(),
      sunColor: 0xfff5e2,
      waterColor: isMirrorPool ? 0x061f26 : isArtLake || isEastCreek ? 0x105560 : 0x0a3c48,
      distortionScale: isMirrorPool ? 0.45 : isEastCreek ? 1.4 : isArtLake ? 1.8 : 2.8,
      fog: true,
    });
    if (!isArtLake && !isEastCreek && !isMirrorPool && water.material?.uniforms?.size) {
      water.material.uniforms.size.value = 1.65;
    }
    water.rotation.x = -Math.PI / 2;
    water.position.set(center.x, center.y, center.z);
    scene.add(water);
    threeWaterObjects.push(water);
    mesh.visible = false;
    return;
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
  } else {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (mat && mat.emissive && mat.emissive.getHex() !== 0) {
      emissiveMaterials.push(mat);
    }
  }

  originalMaterials.set(mesh, { mat: mesh.material, isGlass, isWater: false });

  // Add solid architectural/terrain/bridge/pavilion/treehouse/furniture geometry to Octree physics!
  // Skip high-poly foliage leaves (`Forest` canopies), raw individual stair treads & gapped bridge planks (replaced by smooth ramps/decks!) and interactive doors.
  const skipCollider =
    isInsideInteractiveDoor(mesh) ||
    colName === 'Roof_Main' ||
    colName === 'Forest' ||
    mesh.name.includes('Stair_Tread') ||
    mesh.name.includes('Stair_Handrail') ||
    mesh.name.includes('Floor2_Landing_N') ||
    mesh.name.includes('Treehouse_StairTread') ||
    mesh.name.includes('Treehouse_AncientTree') ||
    mesh.name.includes('Bridge_Plank_') ||
    mesh.name.includes('SteppingStone_') ||
    mesh.name.includes('Swing_Rope') ||
    mesh.name.includes('HerbTuft') ||
    mesh.name.includes('GardenBollard') ||
    mesh.name.includes('Lotus') ||
    mesh.name.includes('Reed') ||
    mesh.name.includes('Lantern');

  if (!skipCollider) {
    mesh.updateMatrixWorld(true);
    const cMesh = new THREE.Mesh(mesh.geometry);
    cMesh.applyMatrix4(mesh.matrixWorld);
    colliderGroup.add(cMesh);
  }
}

function setCollectionVisible(colName, visible) {
  const list = collectionBuckets.get(colName) || [];
  list.forEach((obj) => {
    if (!obj.userData?.collider_only) obj.visible = visible;
  });
}

function setClayMode(enabled) {
  originalMaterials.forEach((info, mesh) => {
    if (info.isGlass || info.isWater) return;
    mesh.material = enabled ? clayMaterial : info.mat;
  });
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
    root.traverse((child) => {
      if (child.userData?.interactive_door) {
        registerInteractiveDoor(child);
      }
      if (child.isMesh) {
        registerMesh(child, colliderGroup);
      }
    });

    // Build game Octree collider (in next frame so loading progress finishes cleanly)
    loadPercent.textContent = '正在构建游戏级物理碰撞网格…';
    setTimeout(() => {
      worldOctree.fromGraphNode(colliderGroup);
      octreeReady = true;
      applyMood('afternoon');
      loadingOverlay.hidden = true;
      statusAnnounce.textContent = '加载完成 · 切换「第一人称游戏漫步」可体验真实墙体阻挡、爬楼梯、进树屋与按 E 开关门';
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
// 9 Smooth Camera Bookmarks (Three.js Y-up: X, Z_blender, -Y_blender)
// ---------------------------------------------------------------------------
const BOOKMARKS = {
  aerial:    { label: '鸟瞰全景',   pos: [-19.5, 18.5, 25.5], target: [0, 2.4, -4.5],     roof: true,  sec: true },
  cutaway2f: { label: '二层剖切',   pos: [-1.5, 49.0, 1.5],   target: [-1.5, 1.0, 1.0],   roof: false, sec: true },
  cutaway1f: { label: '一层全户型', pos: [-1.5, 48.0, 1.5],   target: [-1.5, 1.0, 1.0],   roof: false, sec: false },
  bridge:    { label: '庭院木桥',   pos: [0, 2.3, 25.5],      target: [0, 2.6, -7.0],     roof: true,  sec: true },
  pavilion:  { label: '飞檐红亭',   pos: [-13.5, 4.3, 18.5],  target: [-22.0, 1.5, 6.8],  roof: true,  sec: true },
  treehouse: { label: '古树树屋',   pos: [8.4, 6.2, -13.0],   target: [10.6, 4.8, -21.2], roof: true,  sec: true },
  master2f:  { label: '二层主卧',   pos: [1.2, 5.8, -8.2],    target: [-1.8, 4.9, -12.2], roof: true,  sec: true },
  living:    { label: '全景客厅',   pos: [0.85, 2.0, -8.3],   target: [-4.8, 1.25, -10.15], roof: true,  sec: true },
  foyer:     { label: '入户玄关',   pos: [-15.8, 2.2, -12.6], target: [-10.0, 1.7, -12.6],roof: true,  sec: true },
};

let camAnim = null;

function jumpToBookmark(key) {
  const bm = BOOKMARKS[key];
  if (!bm) return;
  if (navMode === 'walk') setNavMode('orbit');

  swRoof.checked = bm.roof;
  swSecond.checked = bm.sec;
  setCollectionVisible('Roof_Main', bm.roof);
  setCollectionVisible('Second_Floor', bm.sec);

  const endPos = new THREE.Vector3(...bm.pos);
  const endTarget = new THREE.Vector3(...bm.target);
  if (prefersReducedMotion) {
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
  statusAnnounce.textContent = `已切换机位：${bm.label}`;
}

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
  navModeBtns.forEach((btn) => {
    const active = btn.dataset.navMode === mode;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });

  if (mode === 'walk') {
    orbit.enabled = false;
    walkHint.hidden = false;
    fpsCrosshair.hidden = false;
    // Restore roofs & 2F so walking through the house feels real
    swRoof.checked = true;
    swSecond.checked = true;
    setCollectionVisible('Roof_Main', true);
    setCollectionVisible('Second_Floor', true);
    // Spawn on courtyard stone path looking toward the grand living room & 2F master suite
    placePlayerAt(0, 0.15, 2.5, new THREE.Vector3(0, 1.8, -10.0));
    statusAnnounce.textContent = '进入第一人称游戏漫步：点击画面锁定视角，WASD 行走，空格跳跃，E 键开关门';
  } else {
    if (pointerLock.isLocked) pointerLock.unlock();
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
  // Multi-iteration resolution prevents getting snagged at ramp-to-landing seams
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

  // Closed interactive doors physically block passage!
  const pBox = new THREE.Box3(
    new THREE.Vector3(playerCollider.start.x - PLAYER_RADIUS, playerCollider.start.y - PLAYER_RADIUS, playerCollider.start.z - PLAYER_RADIUS),
    new THREE.Vector3(playerCollider.end.x + PLAYER_RADIUS, playerCollider.end.y + PLAYER_RADIUS, playerCollider.end.z + PLAYER_RADIUS)
  );
  for (let i = 0; i < interactiveDoors.length; i++) {
    const d = interactiveDoors[i];
    if (d.progress > 0.45) continue; // open door lets player walk right through
    if (pBox.intersectsBox(d.box)) {
      const center = new THREE.Vector3();
      d.box.getCenter(center);
      const push = new THREE.Vector3(playerCollider.start.x - center.x, 0, playerCollider.start.z - center.z);
      if (push.lengthSq() < 1e-5) push.set(0, 0, 1);
      push.normalize().multiplyScalar(0.08);
      playerCollider.translate(push);
    }
  }

  // Safety water boundary: prevent sinking underwater below Z=-0.45 (respawn cleanly on nearest dry ground)
  if (playerCollider.start.y < -0.55) {
    placePlayerAt(0, 0.25, 14.0, new THREE.Vector3(0, 1.8, -6.0));
    statusAnnounce.textContent = '已触及深水区，自动返回亲水木桥岸边';
  }
}

function updatePlayerPhysics(dt) {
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

    // Damping & Gravity (suppress passive gravity slide when standing still on stairs/ramps!)
    const damping = Math.exp(-6.5 * stepDt) - 1;
    if (!playerOnFloor) {
      playerVelocity.y -= GRAVITY * stepDt;
      playerVelocity.x += playerVelocity.x * damping * 0.15;
      playerVelocity.z += playerVelocity.z * damping * 0.15;
    } else if (inputDir.lengthSq() === 0 && !moveKeys.space) {
      playerVelocity.multiplyScalar(Math.exp(-18.0 * stepDt));
      if (playerVelocity.lengthSq() < 0.01) playerVelocity.set(0, 0, 0);
    } else {
      // Gentle downward stick-to-slope force while walking up/down ramps
      playerVelocity.y -= GRAVITY * 0.25 * stepDt;
      playerVelocity.addScaledVector(playerVelocity, damping);
    }

    const deltaPos = playerVelocity.clone().multiplyScalar(stepDt);
    playerCollider.translate(deltaPos);
    playerCollisions();
  }

  // Subtle realistic walking head-bob
  const horizSpeed = Math.hypot(playerVelocity.x, playerVelocity.z);
  let bobOffset = 0;
  if (playerOnFloor && horizSpeed > 0.6 && !prefersReducedMotion) {
    walkBobTime += dt * (moveKeys.shift ? 13.0 : 9.0);
    bobOffset = Math.sin(walkBobTime) * 0.032;
  }
  camera.position.set(playerCollider.end.x, playerCollider.end.y + bobOffset, playerCollider.end.z);
}

// ---------------------------------------------------------------------------
// Input & UI Event Bindings
// ---------------------------------------------------------------------------
renderer.domElement.addEventListener('click', () => {
  if (navMode === 'walk') {
    if (hoveredDoor) {
      toggleDoor(hoveredDoor);
    }
    if (!pointerLock.isLocked) {
      pointerLock.lock();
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
    if (navMode === 'walk') e.preventDefault();
  }
  if (k === 'e' && navMode === 'walk' && hoveredDoor) {
    toggleDoor(hoveredDoor);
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
  toggleHudBtn.textContent = next ? '收起面板' : '展开面板';
  controlDrawer.hidden = !next;
});

navModeBtns.forEach((btn) => btn.addEventListener('click', () => setNavMode(btn.dataset.navMode)));
moodBtns.forEach((btn) => btn.addEventListener('click', () => applyMood(btn.dataset.mood)));
bookmarkBtns.forEach((btn) => btn.addEventListener('click', () => jumpToBookmark(btn.dataset.cam)));

swRoof.addEventListener('change', () => setCollectionVisible('Roof_Main', swRoof.checked));
swSecond.addEventListener('change', () => setCollectionVisible('Second_Floor', swSecond.checked));
swForest.addEventListener('change', () => setCollectionVisible('Forest', swForest.checked));
swClay.addEventListener('change', () => setClayMode(swClay.checked));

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

  if (camAnim) {
    camAnim.t += dt / camAnim.duration;
    const u = Math.min(1, camAnim.t);
    const ease = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
    camera.position.lerpVectors(camAnim.startPos, camAnim.endPos, ease);
    orbit.target.lerpVectors(camAnim.startTarget, camAnim.endTarget, ease);
    if (u >= 1) camAnim = null;
  }

  updateDoors(dt);

  if (navMode === 'orbit') {
    orbit.update();
  } else {
    updatePlayerPhysics(dt);
    checkDoorHover();
  }

  // Animate real-time reflective Three.js Water shader waves
  if (!prefersReducedMotion) {
    for (let i = 0; i < threeWaterObjects.length; i++) {
      const w = threeWaterObjects[i];
      if (w.material?.uniforms?.time) {
        w.material.uniforms.time.value += dt * 0.55;
      }
    }
  }

  composer.render();
}

animate();
