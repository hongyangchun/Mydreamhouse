import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  SOFT_FURNISHING_PROFILES,
  LIGHTMAP_CHART_INSET,
  applySoftFurnishing,
  buildPillowGeometry,
  resolveSoftFurnishingRule,
  upgradeFabricMaterial,
} from '../src/scene/softFurnishing.js';
import { extractFaceMaps } from '../src/scene/pillowUv.js';
import { createHearthSystem, HEARTH_CONFIG } from '../src/scene/hearthFlames.js';
import { addContactShadows } from '../src/scene/contactShadows.js';
import { buildLivingProps } from '../src/scene/livingProps.js';
import { isHighPolyNonCollider } from '../src/scene/sceneLoader.js';
import { DISPLAY_LOOK_SHADER } from '../src/engine/displayLook.js';

/** Build a box with smoothed normals tilted < 0.9 (simulating Blender beveled smooth shading) and distinct UV1 islands per face. */
function makeBeveledSmoothBox(sx, sy, sz) {
  const geo = new THREE.BoxGeometry(sx, sy, sz);
  const pos = geo.getAttribute('position');
  const nrm = geo.getAttribute('normal');
  const uv1 = new Float32Array(pos.count * 2);
  // Assign each of the 6 faces its own small 0.08x0.08 lightmap chart (far apart in the atlas).
  const charts = [
    [0.05, 0.05], [0.20, 0.05], [0.35, 0.05],
    [0.50, 0.05], [0.65, 0.05], [0.80, 0.05],
  ];
  for (let face = 0; face < 6; face++) {
    const [u0, v0] = charts[face];
    for (let k = 0; k < 4; k++) {
      const i = face * 4 + k;
      const u = geo.getAttribute('uv').getX(i);
      const v = geo.getAttribute('uv').getY(i);
      uv1[i * 2] = u0 + u * 0.08;
      uv1[i * 2 + 1] = v0 + v * 0.08;
      // Tilt vertex normals inward like Blender's smooth bevel shading (< 0.85 along the face axis).
      const vN = new THREE.Vector3(nrm.getX(i), nrm.getY(i), nrm.getZ(i));
      const tilt = new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)).normalize().multiplyScalar(0.75);
      vN.add(tilt).normalize();
      nrm.setXYZ(i, vN.x, vN.y, vN.z);
    }
  }
  geo.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
  return geo;
}

test('pillowUv extracts all 6 face maps from smooth-beveled box and keeps pillow UV1 strictly inside charts with no cross-island triangles', () => {
  const src = makeBeveledSmoothBox(0.84, 0.52, 0.18);
  const maps = extractFaceMaps(src, 'uv1');
  assert.equal(maps.filter(Boolean).length, 6, 'all 6 faces should be detected via geometric triangle normals');

  const pillow = buildPillowGeometry({
    size: [0.84, 0.52, 0.18],
    profile: SOFT_FURNISHING_PROFILES.backCushion,
    seed: 42,
    source: src,
    slices: 24,
    stacks: 16,
  });
  const uv1 = pillow.getAttribute('uv1');
  const idx = pillow.getIndex();
  assert.ok(uv1 && idx);

  // Every triangle must stay within a single 0.08 chart (no cross-atlas spanning at the equator!).
  for (let t = 0; t < idx.count; t += 3) {
    const a = idx.getX(t);
    const b = idx.getX(t + 1);
    const c = idx.getX(t + 2);
    const du = Math.max(uv1.getX(a), uv1.getX(b), uv1.getX(c)) - Math.min(uv1.getX(a), uv1.getX(b), uv1.getX(c));
    const dv = Math.max(uv1.getY(a), uv1.getY(b), uv1.getY(c)) - Math.min(uv1.getY(a), uv1.getY(b), uv1.getY(c));
    assert.ok(du < 0.08 && dv < 0.08, `triangle ${t / 3} spans across lightmap charts (du=${du}, dv=${dv})`);
  }

  // Every vertex UV1 must stay inset inside either +Z chart [0.65,0.73] or -Z chart [0.80,0.88].
  for (let i = 0; i < uv1.count; i++) {
    const u = uv1.getX(i);
    const v = uv1.getY(i);
    const inFront = u >= 0.65 + LIGHTMAP_CHART_INSET * 0.9 && u <= 0.73 - LIGHTMAP_CHART_INSET * 0.9;
    const inBack = u >= 0.80 + LIGHTMAP_CHART_INSET * 0.9 && u <= 0.88 - LIGHTMAP_CHART_INSET * 0.9;
    assert.ok(inFront || inBack, `vertex ${i} uv1.u=${u} fell outside source charts`);
    assert.ok(v >= 0.05 + LIGHTMAP_CHART_INSET * 0.9 && v <= 0.13 - LIGHTMAP_CHART_INSET * 0.9);
  }
});

test('applySoftFurnishing & upgradeFabricMaterial cover living sofa cushions and stay idempotent', () => {
  assert.equal(resolveSoftFurnishingRule('Living_Cushion_-1.50')?.profile, 'throwPillow');
  assert.equal(resolveSoftFurnishingRule('Living_Sofa_Seat_0')?.profile, 'seatCushion');
  assert.equal(resolveSoftFurnishingRule('Living_Sofa_EastBack')?.profile, 'backCushion');
  assert.equal(resolveSoftFurnishingRule('Dining_Table'), null);

  const mesh = new THREE.Mesh(makeBeveledSmoothBox(0.4, 0.34, 0.16), new THREE.MeshPhysicalMaterial({ name: 'FabricTerracotta', color: '#a8543a' }));
  mesh.name = 'Living_Cushion_-0.65';
  assert.equal(applySoftFurnishing(mesh), true);
  assert.equal(mesh.userData.softFurnishing, 'throwPillow');
  assert.ok(mesh.rotation.x < 0, 'throw pillow leans toward backrest');

  upgradeFabricMaterial(mesh.material);
  assert.ok(mesh.material.sheen > 0.4);
  const sheenColor = mesh.material.sheenColor.clone();
  upgradeFabricMaterial(mesh.material);
  assert.equal(mesh.material.sheenColor.getHex(), sheenColor.getHex());
});

test('createHearthSystem upgrades flames and firebox soot without shadow casting and updates intensity', () => {
  const hearth = createHearthSystem();
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.36, 8), new THREE.MeshStandardMaterial({ name: 'FireGlow' }));
  flame.name = 'Fireplace_Flame_0';
  const y0 = flame.position.y;
  assert.equal(hearth.decorateMesh(flame), true);
  assert.equal(flame.material.userData.isFlame, true);
  assert.equal(flame.material.blending, THREE.AdditiveBlending);
  assert.ok(flame.position.y > y0, 'flame rises gently above log cut plane');

  hearth.applyFireIntensity(4.0);
  assert.ok(Math.abs(flame.material.uniforms.uIntensity.value - 4.0 * HEARTH_CONFIG.flame.intensityScale) < 1e-6);
  hearth.update(0.25, false);
  assert.ok(flame.material.uniforms.uTime.value > 0);

  const back = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.1), new THREE.MeshStandardMaterial({ name: 'BlackMatte' }));
  back.name = 'Fireplace_FireboxBack';
  assert.equal(hearth.decorateMesh(back), true);
  assert.equal(back.material.name, HEARTH_CONFIG.soot.name);
  hearth.dispose();
});

test('addContactShadows places grounded decals and buildLivingProps generates restrained non-collider props', () => {
  const root = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.BoxGeometry(8, 0.1, 8), new THREE.MeshStandardMaterial());
  floor.name = 'Living_Rug';
  floor.position.set(0, 0.33, 0);
  root.add(floor);
  const table = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.34, 0.5), new THREE.MeshStandardMaterial());
  table.name = 'Living_CoffeeTable_Base';
  table.position.set(0, 0.55, 0);
  root.add(table);

  const { planes, report } = addContactShadows({ root });
  assert.equal(planes.length, 2);
  const tableShadow = report.find((r) => r.token === 'Living_CoffeeTable_Base');
  assert.equal(tableShadow.on, 'Living_Rug');
  assert.ok(Math.abs(tableShadow.groundY - 0.38) < 1e-3);

  const props = buildLivingProps(() => ({ uv1: [0.4, 0.6], atlasId: 'lm_interior_1f', groundY: 0.4, on: 'Living_Rug' }));
  assert.ok(props.length >= 15 && props.length <= 24);
  for (const p of props) {
    assert.equal(p.userData.lightmap_atlas, 'lm_interior_1f');
    assert.ok(p.geometry.getAttribute('uv1'), `${p.name} inherits support uv1`);
    if (p.name.includes('Book') || p.name.includes('Cushion') || p.name.includes('Leaf')) {
      assert.equal(isHighPolyNonCollider(p.name), true, `${p.name} should skip walk collider`);
    }
  }
});

test('DisplayLookShader relaxes contrast slope in deep shadows to avoid clip_lo crushing', () => {
  assert.match(DISPLAY_LOOK_SHADER.fragmentShader, /smoothstep\(\s*0\.03\s*,\s*0\.24\s*,\s*luma\s*\)/);
});
