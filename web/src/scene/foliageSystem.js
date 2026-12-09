import * as THREE from 'three';
import { LANDMARKS } from '../config/sceneContract.js';

const makeSpecies = (key, tokens, translucencyColor, translucencyStrength, wrapAmount, windAmp, windFreq) =>
  Object.freeze({
    key, tokens: Object.freeze(tokens), translucencyColor: Object.freeze(translucencyColor),
    translucencyStrength, wrapAmount, windAmp, windFreq,
  });

export const FOLIAGE_SPECIES_PROFILES = Object.freeze({
  cherry: makeSpecies('cherry', ['FoliageCherryBlossom', 'FoliageCherryDeep'], [0.98, 0.44, 0.60], 0.44, 0.46, 0.052, 1.45),
  maple: makeSpecies('maple', ['FoliageMaple'], [1.0, 0.36, 0.14], 0.66, 0.54, 0.044, 1.55),
  bamboo: makeSpecies('bamboo', ['FoliageBamboo'], [0.70, 0.96, 0.38], 0.58, 0.50, 0.072, 1.85),
  pine: makeSpecies('pine', ['FoliagePine'], [0.46, 0.78, 0.34], 0.44, 0.46, 0.030, 1.25),
  wisteria: makeSpecies('wisteria', ['FoliageWisteriaBlossom', 'FoliageWisteriaDeep'], [0.84, 0.62, 1.0], 0.60, 0.54, 0.068, 1.50),
  broadleaf: makeSpecies('broadleaf', ['FoliageCamphor', 'FoliageZelkova', 'FoliageBirch', 'FoliageWisteriaLeaf'], [0.60, 0.88, 0.36], 0.52, 0.48, 0.042, 1.35),
});

export const SEASON_TRANSLUCENCY_COLORS = Object.freeze({
  spring: Object.freeze({
    cherry: Object.freeze([0.98, 0.44, 0.60]), maple: Object.freeze([1.0, 0.36, 0.14]),
    bamboo: Object.freeze([0.70, 0.96, 0.38]), pine: Object.freeze([0.46, 0.78, 0.34]),
    wisteria: Object.freeze([0.84, 0.62, 1.0]), broadleaf: Object.freeze([0.60, 0.88, 0.36]),
  }),
  summer: Object.freeze({
    cherry: Object.freeze([0.56, 0.86, 0.34]), maple: Object.freeze([0.82, 0.30, 0.16]),
    bamboo: Object.freeze([0.62, 0.90, 0.34]), pine: Object.freeze([0.42, 0.72, 0.30]),
    wisteria: Object.freeze([0.58, 0.84, 0.34]), broadleaf: Object.freeze([0.54, 0.84, 0.32]),
  }),
  autumn: Object.freeze({
    cherry: Object.freeze([0.96, 0.54, 0.18]), maple: Object.freeze([1.0, 0.24, 0.08]),
    bamboo: Object.freeze([0.76, 0.82, 0.36]), pine: Object.freeze([0.44, 0.68, 0.32]),
    wisteria: Object.freeze([0.90, 0.68, 0.24]), broadleaf: Object.freeze([0.92, 0.62, 0.20]),
  }),
  winter: Object.freeze({
    cherry: Object.freeze([0.78, 0.76, 0.72]), maple: Object.freeze([0.72, 0.68, 0.64]),
    bamboo: Object.freeze([0.54, 0.68, 0.46]), pine: Object.freeze([0.42, 0.62, 0.44]),
    wisteria: Object.freeze([0.76, 0.74, 0.70]), broadleaf: Object.freeze([0.64, 0.72, 0.58]),
  }),
});

export function resolveFoliageProfile(materialName = '') {
  for (const profile of Object.values(FOLIAGE_SPECIES_PROFILES)) {
    if (profile.tokens.some((tok) => materialName.includes(tok))) return profile;
  }
  return FOLIAGE_SPECIES_PROFILES.broadleaf;
}

export function resolveSeasonalTranslucencyColor(speciesKey = 'broadleaf', season = 'spring') {
  const palette = SEASON_TRANSLUCENCY_COLORS[season] || SEASON_TRANSLUCENCY_COLORS.spring;
  return palette[speciesKey] || palette.broadleaf;
}

export function buildFoliageCacheKey(profile) {
  return `foliage-sss-v2:${profile?.key || 'broadleaf'}`;
}

export function createFoliageUniforms() {
  const speciesTranslucency = Object.fromEntries(
    Object.values(FOLIAGE_SPECIES_PROFILES).map((p) => [p.key, { value: new THREE.Color(...p.translucencyColor) }])
  );
  return {
    uFoliageTime: { value: 0.0 },
    uFoliageWindStrength: { value: 1.0 },
    uFoliageSunDir: { value: new THREE.Vector3(-0.5, 0.75, 0.43).normalize() },
    uFoliageSunColor: { value: new THREE.Color('#fff5e2') },
    uFoliageSunIntensity: { value: 1.0 },
    speciesTranslucency,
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

  const transUniform = sharedUniforms.speciesTranslucency?.[profile.key]
    || { value: new THREE.Color(...profile.translucencyColor) };
  material.onBeforeCompile = (shader, renderer) => {
    if (typeof prevCompile === 'function') prevCompile.call(material, shader, renderer);
    Object.assign(shader.uniforms, {
      uFoliageTime: sharedUniforms.uFoliageTime,
      uFoliageWindStrength: sharedUniforms.uFoliageWindStrength,
      uFoliageSunDir: sharedUniforms.uFoliageSunDir,
      uFoliageSunColor: sharedUniforms.uFoliageSunColor,
      uFoliageSunIntensity: sharedUniforms.uFoliageSunIntensity,
      uWindAmp: { value: profile.windAmp },
      uWindFreq: { value: profile.windFreq },
      uWrapAmount: { value: profile.wrapAmount },
      uTranslucencyColor: transUniform,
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
        float _fNoL = dot( _fN, _fL );
        float _fWrap = clamp( ( _fNoL + uWrapAmount ) / ( 1.0 + uWrapAmount ), 0.0, 1.0 );
        float _fBack = pow( clamp( dot( _fV, -normalize( _fL + _fN * 0.38 ) ), 0.0, 1.0 ), 2.6 );
        float _fShoulder = 1.0 - 0.42 * max( _fNoL, 0.0 );
        float _fRim = ( 0.18 * _fWrap + 0.82 * _fBack ) * _fShoulder;
        reflectedLight.directDiffuse += diffuseColor.rgb * uTranslucencyColor * uFoliageSunColor * uFoliageSunIntensity * uTranslucencyStrength * _fRim * 0.52;
        reflectedLight.indirectDiffuse += diffuseColor.rgb * uTranslucencyColor * ( 0.06 + 0.12 * _fWrap ) * _fShoulder * uFoliageSunIntensity;`);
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

export function createCourtyardScatter(scene) {
  const rand = seededRand(202604);
  const [cx, , cz] = LANDMARKS.courtyardCherry;
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  const petalGeom = createPetalGeometry();
  const petalMat = new THREE.MeshStandardMaterial({
    name: 'CourtyardFallenPetalInstanced', color: '#ffffff', roughness: 0.65, metalness: 0.0, side: THREE.DoubleSide,
  });
  const petalMesh = new THREE.InstancedMesh(petalGeom, petalMat, 260);
  petalMesh.name = 'Courtyard_FallenPetals_Instanced';
  petalMesh.receiveShadow = true;
  const petalPalette = ['#ffd9e6', '#f7b6cc', '#fce6ee', '#f09db9'];
  for (let i = 0; i < 260; i++) {
    const r = 0.65 + Math.pow(rand(), 0.72) * 5.6;
    const ang = rand() * Math.PI * 2.0;
    dummy.position.set(THREE.MathUtils.clamp(cx + Math.cos(ang) * r, -6.6, 6.9), 0.028 + rand() * 0.012, THREE.MathUtils.clamp(cz + Math.sin(ang) * r, -4.6, 8.8));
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

  const reedGeom = createShoreReedGeometry();
  const reedMat = new THREE.MeshStandardMaterial({
    name: 'LakesideReedInstanced', color: '#ffffff', roughness: 0.72, metalness: 0.0, side: THREE.DoubleSide,
  });
  const reedMesh = new THREE.InstancedMesh(reedGeom, reedMat, 140);
  reedMesh.name = 'Lakeside_Reeds_Instanced';
  reedMesh.receiveShadow = true;
  const reedPalette = ['#4b6e30', '#5c7f3a', '#3f5f28', '#738945'];
  for (let i = 0; i < 140; i++) {
    const rx = -18.5 + (i / 140) * 37.0 + (rand() - 0.5) * 0.6;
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

  function applySeasonTranslucency(season = 'spring') {
    for (const [speciesKey, uniform] of Object.entries(uniforms.speciesTranslucency)) {
      const [r, g, b] = resolveSeasonalTranslucencyColor(speciesKey, season);
      uniform.value.setRGB(r, g, b);
    }
  }

  return {
    uniforms,
    scatter,
    registerFoliageMaterial: (material) => enhanceFoliageMaterial(material, uniforms),
    applySeasonTranslucency,
    applyAtmosphere(atmoCfg) {
      if (!atmoCfg) return;
      if (atmoCfg.season) applySeasonTranslucency(atmoCfg.season);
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
