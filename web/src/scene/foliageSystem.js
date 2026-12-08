import * as THREE from 'three';
import { LANDMARKS } from '../config/sceneContract.js';

export const FOLIAGE_SPECIES_PROFILES = Object.freeze({
  cherry: Object.freeze({
    key: 'cherry',
    tokens: Object.freeze(['FoliageCherryBlossom', 'FoliageCherryDeep']),
    translucencyColor: Object.freeze([1.0, 0.70, 0.78]),
    translucencyStrength: 0.54, wrapAmount: 0.50, windAmp: 0.052, windFreq: 1.45,
  }),
  maple: Object.freeze({
    key: 'maple',
    tokens: Object.freeze(['FoliageMaple']),
    translucencyColor: Object.freeze([1.0, 0.36, 0.14]),
    translucencyStrength: 0.68, wrapAmount: 0.56, windAmp: 0.044, windFreq: 1.55,
  }),
  bamboo: Object.freeze({
    key: 'bamboo',
    tokens: Object.freeze(['FoliageBamboo']),
    translucencyColor: Object.freeze([0.70, 0.96, 0.38]),
    translucencyStrength: 0.58, wrapAmount: 0.50, windAmp: 0.072, windFreq: 1.85,
  }),
  pine: Object.freeze({
    key: 'pine',
    tokens: Object.freeze(['FoliagePine']),
    translucencyColor: Object.freeze([0.46, 0.78, 0.34]),
    translucencyStrength: 0.44, wrapAmount: 0.46, windAmp: 0.030, windFreq: 1.25,
  }),
  wisteria: Object.freeze({
    key: 'wisteria',
    tokens: Object.freeze(['FoliageWisteriaBlossom', 'FoliageWisteriaDeep']),
    translucencyColor: Object.freeze([0.84, 0.68, 1.0]),
    translucencyStrength: 0.66, wrapAmount: 0.58, windAmp: 0.068, windFreq: 1.50,
  }),
  broadleaf: Object.freeze({
    key: 'broadleaf',
    tokens: Object.freeze(['FoliageCamphor', 'FoliageZelkova', 'FoliageBirch', 'FoliageWisteriaLeaf']),
    translucencyColor: Object.freeze([0.60, 0.88, 0.36]),
    translucencyStrength: 0.52, wrapAmount: 0.48, windAmp: 0.042, windFreq: 1.35,
  }),
});

export function resolveFoliageProfile(materialName = '') {
  for (const profile of Object.values(FOLIAGE_SPECIES_PROFILES)) {
    if (profile.tokens.some((tok) => materialName.includes(tok))) return profile;
  }
  return FOLIAGE_SPECIES_PROFILES.broadleaf;
}

export function buildFoliageCacheKey(profile) {
  return `foliage-sss-v1:${profile?.key || 'broadleaf'}`;
}

export function createFoliageUniforms() {
  return {
    uFoliageTime: { value: 0.0 },
    uFoliageWindStrength: { value: 1.0 },
    uFoliageSunDir: { value: new THREE.Vector3(-0.5, 0.75, 0.43).normalize() },
    uFoliageSunColor: { value: new THREE.Color('#fff5e2') },
    uFoliageSunIntensity: { value: 1.0 },
  };
}

/**
 * Chain wrap lighting, view-dependent backlight subsurface translucency, non-flipping
 * spherical normals, and world-phase wind sway onto a foliage card material.
 */
export function enhanceFoliageMaterial(material, sharedUniforms) {
  if (!material || material.userData?.__foliageEnhanced) return null;
  const profile = resolveFoliageProfile(material.name || '');
  const cacheKey = buildFoliageCacheKey(profile);

  Object.assign(material, {
    alphaTest: 0.42, transparent: false, depthWrite: true, side: THREE.DoubleSide,
    roughness: profile.key === 'cherry' || profile.key === 'wisteria' ? 0.72 : 0.78, metalness: 0.0,
  });
  if (material.normalScale) material.normalScale.set(0.75, 0.75);

  const prevCompile = material.onBeforeCompile;
  const hasCustomKey = typeof material.customProgramCacheKey === 'function'
    && material.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey;
  const prevCacheKey = hasCustomKey ? material.customProgramCacheKey : null;

  material.userData = { ...material.userData, __foliageEnhanced: true, foliageSpecies: profile.key };
  material.customProgramCacheKey = () => {
    const base = prevCacheKey ? prevCacheKey.call(material) : '';
    return base ? `${base}|${cacheKey}` : cacheKey;
  };

  const transColor = new THREE.Color(...profile.translucencyColor);
  material.onBeforeCompile = (shader, renderer) => {
    if (typeof prevCompile === 'function') prevCompile.call(material, shader, renderer);
    Object.assign(shader.uniforms, sharedUniforms, {
      uWindAmp: { value: profile.windAmp },
      uWindFreq: { value: profile.windFreq },
      uWrapAmount: { value: profile.wrapAmount },
      uTranslucencyColor: { value: transColor },
      uTranslucencyStrength: { value: profile.translucencyStrength },
    });

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uFoliageTime; uniform float uFoliageWindStrength;
        uniform float uWindAmp; uniform float uWindFreq;
        varying vec3 vFoliageWorldPos; varying vec3 vFoliageWorldNormal;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 _folWp = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          _folWp = instanceMatrix * _folWp;
        #endif
        _folWp = modelMatrix * _folWp;
        float _folAnchor = smoothstep( 0.45, 3.6, _folWp.y );
        float _folPhase = _folWp.x * 0.42 + _folWp.z * 0.37 + _folWp.y * 0.25;
        float _folSway = sin( uFoliageTime * uWindFreq + _folPhase );
        float _folFlutter = sin( uFoliageTime * uWindFreq * 2.35 + _folPhase * 2.1 ) * 0.32;
        float _folDisp = ( _folSway + _folFlutter ) * uWindAmp * uFoliageWindStrength * _folAnchor;
        transformed.x += _folDisp;
        transformed.z += _folDisp * 0.65;
        transformed.y += abs( _folFlutter ) * uWindAmp * 0.28 * uFoliageWindStrength * _folAnchor;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 _folWpOut = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          _folWpOut = instanceMatrix * _folWpOut;
        #endif
        _folWpOut = modelMatrix * _folWpOut;
        vFoliageWorldPos = _folWpOut.xyz;
        mat3 _folNMat = mat3( modelMatrix );
        #ifdef USE_INSTANCING
          _folNMat = _folNMat * mat3( instanceMatrix );
        #endif
        vFoliageWorldNormal = normalize( _folNMat * objectNormal );`);

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 uFoliageSunDir; uniform vec3 uFoliageSunColor; uniform float uFoliageSunIntensity;
        uniform float uWrapAmount; uniform vec3 uTranslucencyColor; uniform float uTranslucencyStrength;
        varying vec3 vFoliageWorldPos; varying vec3 vFoliageWorldNormal;`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        #if defined( DOUBLE_SIDED ) && ! defined( FLAT_SHADED )
          normal = normalize( vNormal );
          nonPerturbedNormal = normal;
          #if defined( USE_NORMALMAP_TANGENTSPACE )
            tbn[2] = normal;
          #endif
        #endif`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        vec3 _fN = normalize( vFoliageWorldNormal );
        vec3 _fL = normalize( uFoliageSunDir );
        vec3 _fV = normalize( cameraPosition - vFoliageWorldPos );
        float _fWrap = clamp( ( dot( _fN, _fL ) + uWrapAmount ) / ( 1.0 + uWrapAmount ), 0.0, 1.0 );
        float _fBack = pow( clamp( dot( _fV, -normalize( _fL + _fN * 0.38 ) ), 0.0, 1.0 ), 2.6 );
        float _fRim = 0.22 * _fWrap + 0.78 * _fBack;
        reflectedLight.directDiffuse += diffuseColor.rgb * uTranslucencyColor * uFoliageSunColor * uFoliageSunIntensity * uTranslucencyStrength * _fRim * 0.55;
        reflectedLight.indirectDiffuse += diffuseColor.rgb * uTranslucencyColor * ( 0.08 + 0.14 * _fWrap ) * uFoliageSunIntensity;`);
  };

  material.needsUpdate = true;
  return { profile, cacheKey };
}

function seededRand(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function createPetalGeometry() {
  const geom = new THREE.PlaneGeometry(0.068, 0.052, 2, 1);
  const pos = geom.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setZ(i, 0.012 * (1.0 - (pos.getX(i) / 0.034) ** 2) - 0.005 * (pos.getY(i) / 0.026));
  }
  geom.rotateX(-Math.PI * 0.5);
  geom.computeVertexNormals();
  return geom;
}

function createShoreReedGeometry() {
  const geom = new THREE.ConeGeometry(0.032, 0.62, 4, 2, true);
  geom.translate(0, 0.31, 0);
  const pos = geom.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setX(i, pos.getX(i) + 0.09 * (pos.getY(i) / 0.62) ** 2);
  }
  geom.computeVertexNormals();
  return geom;
}

/**
 * Lightweight instanced courtyard micro-detail scatter (2 GPU draw calls total):
 * fallen spring cherry petals + natural lakeside shoreline reed tufts.
 */
export function createCourtyardScatter(scene) {
  const rand = seededRand(202604);
  const [cx, , cz] = LANDMARKS.courtyardCherry;
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  const petalCount = 260;
  const petalGeom = createPetalGeometry();
  const petalMat = new THREE.MeshStandardMaterial({
    name: 'CourtyardFallenPetalInstanced', color: '#ffffff', roughness: 0.65, metalness: 0.0, side: THREE.DoubleSide,
  });
  const petalMesh = new THREE.InstancedMesh(petalGeom, petalMat, petalCount);
  petalMesh.name = 'Courtyard_FallenPetals_Instanced';
  petalMesh.receiveShadow = true;
  const petalPalette = ['#ffd9e6', '#f7b6cc', '#fce6ee', '#f09db9'];
  for (let i = 0; i < petalCount; i++) {
    const r = 0.65 + Math.pow(rand(), 0.72) * 5.6;
    const ang = rand() * Math.PI * 2.0;
    const px = THREE.MathUtils.clamp(cx + Math.cos(ang) * r, -6.6, 6.9);
    const pz = THREE.MathUtils.clamp(cz + Math.sin(ang) * r, -4.6, 8.8);
    dummy.position.set(px, 0.028 + rand() * 0.012, pz);
    dummy.rotation.set(rand() * 0.25 - 0.12, rand() * Math.PI * 2.0, rand() * 0.25 - 0.12);
    const sc = 0.72 + rand() * 0.85;
    dummy.scale.set(sc, sc, sc * (0.85 + rand() * 0.35));
    dummy.updateMatrix();
    petalMesh.setMatrixAt(i, dummy.matrix);
    petalMesh.setColorAt(i, color.set(petalPalette[i % petalPalette.length]));
  }
  petalMesh.instanceMatrix.needsUpdate = true;
  if (petalMesh.instanceColor) petalMesh.instanceColor.needsUpdate = true;
  scene.add(petalMesh);

  const reedCount = 140;
  const reedGeom = createShoreReedGeometry();
  const reedMat = new THREE.MeshStandardMaterial({
    name: 'LakesideReedInstanced', color: '#ffffff', roughness: 0.72, metalness: 0.0, side: THREE.DoubleSide,
  });
  const reedMesh = new THREE.InstancedMesh(reedGeom, reedMat, reedCount);
  reedMesh.name = 'Lakeside_Reeds_Instanced';
  reedMesh.receiveShadow = true;
  const reedPalette = ['#4b6e30', '#5c7f3a', '#3f5f28', '#738945'];
  for (let i = 0; i < reedCount; i++) {
    const rx = -18.5 + (i / reedCount) * 37.0 + (rand() - 0.5) * 0.6;
    if (Math.abs(rx) < 2.2) {
      dummy.scale.set(0, 0, 0);
    } else {
      const shoreZ = 16.4 - 1.3 * Math.sin(rx * 0.085) - 0.6 * Math.cos(rx * 0.21);
      dummy.position.set(rx, -1.16 + rand() * 0.18, shoreZ + (rand() - 0.5) * 0.85);
      dummy.rotation.set((rand() - 0.5) * 0.26, rand() * Math.PI * 2.0, (rand() - 0.5) * 0.26);
      const sc = 0.72 + rand() * 0.75;
      dummy.scale.set(sc, sc * (0.85 + rand() * 0.45), sc);
    }
    dummy.updateMatrix();
    reedMesh.setMatrixAt(i, dummy.matrix);
    reedMesh.setColorAt(i, color.set(reedPalette[i % reedPalette.length]));
  }
  reedMesh.instanceMatrix.needsUpdate = true;
  if (reedMesh.instanceColor) reedMesh.instanceColor.needsUpdate = true;
  scene.add(reedMesh);

  return {
    petalMesh,
    reedMesh,
    applyAtmosphere(atmoCfg) {
      if (!atmoCfg) return;
      petalMesh.visible = atmoCfg.season === 'spring';
      reedMat.color.set(atmoCfg.season === 'winter' ? '#b6a688' : atmoCfg.season === 'autumn' ? '#c8b46e' : '#ffffff');
    },
    dispose() {
      scene.remove(petalMesh, reedMesh);
      petalGeom.dispose();
      petalMat.dispose();
      reedGeom.dispose();
      reedMat.dispose();
    },
  };
}

export function createFoliageSystem({ scene, sunLight }) {
  const uniforms = createFoliageUniforms();
  const scatter = scene ? createCourtyardScatter(scene) : null;

  return {
    uniforms,
    scatter,
    registerFoliageMaterial: (material) => enhanceFoliageMaterial(material, uniforms),
    applyAtmosphere(atmoCfg) {
      if (!atmoCfg) return;
      if (sunLight?.position) uniforms.uFoliageSunDir.value.copy(sunLight.position).normalize();
      if (atmoCfg.sunColor) uniforms.uFoliageSunColor.value.set(atmoCfg.sunColor);
      uniforms.uFoliageSunIntensity.value = Math.min(1.4, Math.max(0.18, (atmoCfg.sunIntensity ?? 2.0) / 2.2));
      uniforms.uFoliageWindStrength.value = atmoCfg.isRain ? 1.45 : atmoCfg.isSnow ? 0.75 : 1.0;
      scatter?.applyAtmosphere(atmoCfg);
    },
    update(dt, prefersReducedMotion) {
      if (!prefersReducedMotion) uniforms.uFoliageTime.value += dt;
    },
    dispose: () => scatter?.dispose(),
  };
}
