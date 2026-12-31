import * as THREE from 'three';
import { COLLECTIONS, USER_DATA_KEYS } from '../config/sceneContract.js';
import { applyBoxUv } from './livingProps.js';
import { buildChamferedBox } from './furnitureGeometry.js';
import { buildPillowGeometry, SOFT_FURNISHING_PROFILES } from './softFurnishing.js';

/**
 * Phase 4A · 二层私汤细节重塑（自然叠石+竹筒出水、抛物线水流与涟漪、倒角石沿、木桶与折巾）
 *
 * 隐藏原 GLB 中的直角方石块 `Onsen2F_Spout`、粗短管 `Onsen2F_SpoutPipe` 与僵直水柱 `Onsen2F_Foam`，
 * 替换为叠石竹筒出水组、动态着色器水流弧线与水面涟漪环，并在池沿补齐木桶水勺、叠放毛巾与鹅卵石。
 */

const STREAM_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
  }
`;

const STREAM_FRAGMENT = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  float sHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
  float sNoise( vec2 p ) {
    vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( sHash(i), sHash(i + vec2(1,0)), f.x ), mix( sHash(i + vec2(0,1)), sHash(i + vec2(1,1)), f.x ), f.y );
  }
  void main() {
    float flow = sNoise( vec2( vUv.y * 5.0, vUv.x * 9.0 - uTime * 4.2 ) );
    float fine = sNoise( vec2( vUv.y * 12.0, vUv.x * 18.0 - uTime * 6.5 ) );
    float streak = smoothstep( 0.34, 0.85, flow * 0.65 + fine * 0.35 );
    float endFade = smoothstep( 0.0, 0.06, vUv.x ) * ( 1.0 - smoothstep( 0.90, 1.0, vUv.x ) );
    vec3 col = mix( vec3( 0.66, 0.82, 0.82 ), vec3( 0.95, 0.98, 0.99 ), streak );
    float alpha = ( 0.44 + 0.40 * streak ) * endFade;
    gl_FragColor = vec4( col, alpha );
  }
`;

const RIPPLE_FRAGMENT = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    float r = length( ( vUv - 0.5 ) * 2.0 );
    float w1 = sin( ( r * 14.0 - uTime * 3.8 ) ) * 0.5 + 0.5;
    float w2 = sin( ( r * 22.0 - uTime * 5.2 + 1.4 ) ) * 0.5 + 0.5;
    float core = exp( -r * r * 16.0 );
    float ring = pow( w1 * 0.65 + w2 * 0.35, 3.0 ) * ( 1.0 - smoothstep( 0.25, 1.0, r ) );
    float alpha = clamp( core * 0.58 + ring * 0.36, 0.0, 0.72 ) * ( 1.0 - smoothstep( 0.82, 1.0, r ) );
    gl_FragColor = vec4( vec3( 0.86, 0.94, 0.94 ), alpha );
  }
`;

function makeBoulderGeom(seed, rx, ry, rz) {
  const g = new THREE.IcosahedronGeometry(1.0, 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const n = 1.0 + 0.14 * Math.sin(x * 4.3 + seed) * Math.cos(z * 5.1 + seed * 1.7) + 0.07 * Math.sin(y * 7.2 + seed);
    const flatBot = y < -0.35 ? -0.35 + (y + 0.35) * 0.32 : y;
    p.setXYZ(i, x * rx * n, flatBot * ry * n, z * rz * n);
  }
  g.computeVertexNormals();
  return g;
}

export function buildOnsenDetail({ root, registerMesh }) {
  let rimUv1 = [0.5, 0.5];
  let atlasId = 'lm_arch_2f';
  let boulderMatSrc = null;
  let cedarMatSrc = null;

  root.traverse((obj) => {
    if (!obj.isMesh) return;
    if (obj.name === 'Onsen2F_Spout' || obj.name === 'Onsen2F_SpoutPipe' || obj.name === 'Onsen2F_Foam') {
      obj.visible = false;
      obj.userData = { ...obj.userData, __phase4aReplaced: true };
    }
    if (obj.name === 'Onsen2F_RimS' && obj.geometry?.attributes?.uv1) {
      const a = obj.geometry.attributes.uv1;
      const n = obj.geometry.attributes.normal;
      let su = 0;
      let sv = 0;
      let cnt = 0;
      for (let i = 0; i < a.count; i++) {
        if (!n || n.getY(i) > 0.7) {
          su += a.getX(i);
          sv += a.getY(i);
          cnt += 1;
        }
      }
      rimUv1 = cnt > 0 ? [su / cnt, sv / cnt] : [a.getX(0), a.getY(0)];
      atlasId = obj.userData?.lightmap_atlas || 'lm_arch_2f';
    }
    if (!boulderMatSrc && obj.material?.name === 'BoulderRock') boulderMatSrc = obj.material;
    if (!cedarMatSrc && obj.material?.name === 'WoodCedar') cedarMatSrc = obj.material;
  });

  const group = new THREE.Group();
  group.name = 'Onsen2F_Detail_Phase4A';
  group.userData[USER_DATA_KEYS.collection] = COLLECTIONS.secondFloor;
  root.add(group);

  const wetBasaltMat = boulderMatSrc
    ? boulderMatSrc.clone()
    : new THREE.MeshPhysicalMaterial({ color: '#c4c7c2', roughness: 0.36, specularIntensity: 0.45 });
  wetBasaltMat.name = 'BoulderRock_OnsenWet';
  wetBasaltMat.color.set('#c8cbc6');
  wetBasaltMat.roughness = 0.36;
  delete wetBasaltMat.userData?.__surfaceEnhanced;
  delete wetBasaltMat.userData?.__surfaceMicroDetail;
  delete wetBasaltMat.userData?.__lightmapAttached;

  const rimBevelMat = boulderMatSrc
    ? boulderMatSrc.clone()
    : new THREE.MeshPhysicalMaterial({ color: '#7c7e7a', roughness: 0.28, specularIntensity: 0.44 });
  rimBevelMat.name = 'BoulderRock_CopingBevel';
  rimBevelMat.color.set('#7a7d78');
  rimBevelMat.roughness = 0.28;
  delete rimBevelMat.userData?.__surfaceEnhanced;
  delete rimBevelMat.userData?.__surfaceMicroDetail;
  delete rimBevelMat.userData?.__lightmapAttached;

  const bambooMat = new THREE.MeshPhysicalMaterial({
    name: 'Onsen_BambooSpout', color: '#94a668', roughness: 0.42, metalness: 0.0, specularIntensity: 0.36,
  });
  const bambooDarkMat = new THREE.MeshPhysicalMaterial({
    name: 'Onsen_BambooBore', color: '#1b2214', roughness: 0.88,
  });
  const twineMat = new THREE.MeshPhysicalMaterial({
    name: 'Onsen_BlackTwine', color: '#2a2724', roughness: 0.92,
  });
  const hinokiMat = cedarMatSrc
    ? cedarMatSrc.clone()
    : new THREE.MeshPhysicalMaterial({ name: 'WoodCedar_Hinoki', color: '#f5dec0', roughness: 0.56 });
  hinokiMat.name = 'WoodCedar_Hinoki';
  hinokiMat.color.set('#f8e4c8');
  delete hinokiMat.userData?.__surfaceEnhanced;
  delete hinokiMat.userData?.__surfaceMicroDetail;
  delete hinokiMat.userData?.__lightmapAttached;

  const copperMat = new THREE.MeshPhysicalMaterial({
    name: 'Onsen_CopperHoop', color: '#d48c58', roughness: 0.28, metalness: 0.86,
  });
  const towelMat = new THREE.MeshPhysicalMaterial({
    name: 'FabricLinen_OnsenTowel', color: '#faf6ef', roughness: 0.92, sheen: 0.55, sheenRoughness: 0.78, specularIntensity: 0.16,
  });
  const pebbleMat = new THREE.MeshPhysicalMaterial({
    name: 'Onsen_RiverPebble', color: '#6b6f6d', roughness: 0.26, specularIntensity: 0.48,
  });

  const add = (name, geom, mat, pos, rot = [0, 0, 0]) => {
    applyBoxUv(geom, rimUv1, 1.0);
    const m = new THREE.Mesh(geom, mat);
    m.name = name;
    m.position.set(...pos);
    m.rotation.set(...rot);
    m.userData.lightmap_atlas = atlasId;
    group.add(m);
    registerMesh(m);
    return m;
  };

  // 1. Natural stacked wet basalt boulder cairn on the west rim (x=-12.46, y=4.63, z=-13.22)
  const cairnSpecs = [
    ['BaseA', 1, [0.16, 0.12, 0.21], [-12.48, 4.69, -13.24], [0, 0.2, 0]],
    ['BaseB', 3, [0.14, 0.10, 0.16], [-12.45, 4.67, -13.02], [0.1, -0.4, 0]],
    ['BaseC', 5, [0.13, 0.09, 0.15], [-12.46, 4.67, -13.44], [-0.08, 0.6, 0]],
    ['TopStone', 9, [0.14, 0.11, 0.17], [-12.49, 4.82, -13.22], [0.05, 0.35, -0.06]],
  ];
  for (const [tag, seed, rad, pos, rot] of cairnSpecs) {
    add(`Onsen2F_Spout_Rock_${tag}`, makeBoulderGeom(seed, ...rad), wetBasaltMat, pos, rot);
  }

  // 2. Angled traditional bamboo spout (kakehi) emerging from the stacked stones
  const spoutCenter = [-12.24, 4.78, -13.22];
  const spoutTilt = -0.18; // tilts gently down toward +X (into the tub)
  const pipeGeom = new THREE.CylinderGeometry(0.028, 0.032, 0.44, 14);
  pipeGeom.rotateZ(Math.PI * 0.5);
  add('Onsen2F_Spout_Bamboo', pipeGeom, bambooMat, spoutCenter, [0, 0, spoutTilt]);
  // Raised bamboo node rings + dark hollow mouth
  for (const ox of [-0.12, 0.04]) {
    const node = new THREE.TorusGeometry(0.030, 0.0045, 8, 14);
    node.rotateY(Math.PI * 0.5);
    add(`Onsen2F_Spout_Node_${ox > 0 ? 1 : 0}`, node, bambooMat, [spoutCenter[0] + ox, spoutCenter[1] + ox * Math.tan(spoutTilt), spoutCenter[2]], [0, 0, spoutTilt]);
  }
  const bore = new THREE.CylinderGeometry(0.020, 0.020, 0.015, 12);
  bore.rotateZ(Math.PI * 0.5);
  add('Onsen2F_Spout_Bore', bore, bambooDarkMat, [-12.025, 4.742, -13.22], [0, 0, spoutTilt]);
  // Cross bamboo support legs & black twine lashing
  for (const [k, s] of [['A', 1], ['B', -1]]) {
    const prop = new THREE.CylinderGeometry(0.011, 0.013, 0.24, 8);
    add(`Onsen2F_Spout_Prop${k}`, prop, bambooMat, [-12.34, 4.72, -13.22 + s * 0.045], [s * 0.34, 0, 0]);
  }
  const lash = new THREE.TorusGeometry(0.036, 0.006, 6, 12);
  lash.rotateY(Math.PI * 0.5);
  add('Onsen2F_Spout_Twine', lash, twineMat, [-12.34, 4.795, -13.22], [0, 0, spoutTilt]);

  // 3. Animated parabolic pouring water arc + concentric splash ripples on water surface (y=4.545)
  const streamUniforms = { uTime: { value: 0 } };
  const arc = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-12.03, 4.738, -13.22),
    new THREE.Vector3(-11.95, 4.685, -13.22),
    new THREE.Vector3(-11.92, 4.530, -13.22)
  );
  const streamMesh = new THREE.Mesh(
    new THREE.TubeGeometry(arc, 16, 0.017, 10, false),
    new THREE.ShaderMaterial({
      name: 'Onsen_WaterStream',
      uniforms: streamUniforms,
      vertexShader: STREAM_VERTEX,
      fragmentShader: STREAM_FRAGMENT,
      transparent: true,
      depthWrite: false,
    })
  );
  streamMesh.name = 'Onsen2F_SpoutStream';
  streamMesh.userData.cannotReceiveAO = true;
  group.add(streamMesh);

  const rippleMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.56, 0.56).rotateX(-Math.PI * 0.5),
    new THREE.ShaderMaterial({
      name: 'Onsen_SplashRipples',
      uniforms: streamUniforms,
      vertexShader: STREAM_VERTEX,
      fragmentShader: RIPPLE_FRAGMENT,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  rippleMesh.name = 'Onsen2F_SpoutRipples';
  rippleMesh.position.set(-11.92, 4.548, -13.22);
  rippleMesh.userData.cannotReceiveAO = true;
  group.add(rippleMesh);

  // 4. Subtle chamfered wet-granite inner coping trim softening the 90-degree rim lip
  const lipY = 4.629;
  const lipH = 0.012;
  const lipW = 0.032;
  add('Onsen2F_CopingBevel_S', buildChamferedBox(1.75, lipH, lipW, 0.005, rimUv1), rimBevelMat, [-11.525, lipY, -12.518]);
  add('Onsen2F_CopingBevel_N', buildChamferedBox(1.75, lipH, lipW, 0.005, rimUv1), rimBevelMat, [-11.525, lipY, -13.932]);
  add('Onsen2F_CopingBevel_E', buildChamferedBox(lipW, lipH, 1.45, 0.005, rimUv1), rimBevelMat, [-10.668, lipY, -13.225]);
  add('Onsen2F_CopingBevel_W', buildChamferedBox(lipW, lipH, 1.45, 0.005, rimUv1), rimBevelMat, [-12.382, lipY, -13.225]);

  // 5. Hinoki wooden soaking bucket (oke) with copper bands + wooden ladle on SE coping
  const bx = -10.76;
  const bz = -12.40;
  const by = 4.63;
  const bucketOuter = new THREE.CylinderGeometry(0.112, 0.098, 0.125, 22, 1, true);
  add('Onsen2F_Bucket_Wall', bucketOuter, hinokiMat, [bx, by + 0.063, bz]);
  add('Onsen2F_Bucket_Base', new THREE.CylinderGeometry(0.096, 0.096, 0.016, 20), hinokiMat, [bx, by + 0.014, bz]);
  for (const [hi, hy, hr] of [[0, 0.034, 0.103], [1, 0.092, 0.110]]) {
    const hoop = new THREE.TorusGeometry(hr, 0.004, 6, 22);
    hoop.rotateX(Math.PI * 0.5);
    add(`Onsen2F_Bucket_Hoop_${hi}`, hoop, copperMat, [bx, by + hy, bz]);
  }
  // Wooden ladle (hishaku) resting diagonally across the bucket rim
  add('Onsen2F_Ladle_Cup', new THREE.CylinderGeometry(0.034, 0.031, 0.052, 14), hinokiMat, [bx - 0.02, by + 0.140, bz - 0.02], [0.12, 0.4, 0.15]);
  const lHandle = new THREE.CylinderGeometry(0.006, 0.005, 0.28, 8);
  lHandle.rotateZ(Math.PI * 0.5);
  add('Onsen2F_Ladle_Handle', lHandle, hinokiMat, [bx + 0.06, by + 0.138, bz + 0.04], [0, -0.58, 0.04]);

  // 6. Two neatly folded cream waffle-cotton bath towels on south coping
  for (const [ti, dy, yaw, sz] of [[0, 0.022, 0.14, [0.28, 0.042, 0.18]], [1, 0.060, -0.08, [0.25, 0.038, 0.165]]]) {
    const tw = buildPillowGeometry({
      size: sz,
      profile: SOFT_FURNISHING_PROFILES.seatCushion,
      seed: 91 + ti,
      uv1Constant: rimUv1,
      slices: 20,
      stacks: 8,
    });
    add(`Towel_Onsen_Fold_${ti}`, tw, towelMat, [-11.98 + ti * 0.01, by + dy, -12.41], [0, yaw, 0]);
  }

  // 7. Cluster of smooth dark wet river pebbles on coping corners
  const pebbles = [
    [-12.44, -12.43, 0.045, 0.024, 0.036], [-12.36, -12.38, 0.034, 0.019, 0.028],
    [-12.48, -12.50, 0.030, 0.016, 0.025], [-10.60, -13.98, 0.048, 0.025, 0.038],
    [-10.71, -14.03, 0.035, 0.019, 0.030], [-12.42, -13.98, 0.042, 0.022, 0.035],
    [-12.32, -14.04, 0.031, 0.017, 0.026],
  ];
  pebbles.forEach(([px, pz, rx, ry, rz], i) => {
    add(`Onsen2F_Boulder_Pebble_${i}`, makeBoulderGeom(21 + i, rx, ry, rz), pebbleMat, [px, by + ry * 0.65, pz], [0, i * 0.9, 0]);
  });

  return {
    partCount: group.children.length,
    update(dt, prefersReducedMotion) {
      if (!prefersReducedMotion) streamUniforms.uTime.value += dt;
    },
  };
}
