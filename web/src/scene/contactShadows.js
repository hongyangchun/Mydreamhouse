import * as THREE from 'three';
import { USER_DATA_KEYS } from '../config/sceneContract.js';

/**
 * Sunfall 2B · 家具触地软阴影（纯网页端 decals，不改 GLB、不重烘）
 *
 * 光图只承载低频 GI，分辨率不足以在 1F 客厅的沙发 / 茶几 / 座椅落地处形成渐变；
 * N8AO 又只在屏幕空间做窄带遮蔽。这里按家具包围盒在地面上贴一张圆角矩形 SDF 衰减
 * 的黑色透明面片：内部实、向外 `softness` 米内渐隐，形成 Cycles 里「接触处深、向外散」
 * 的阴影。面片放在被采样到的地面（木地板或地毯顶面）之上 4 mm，不吃光、不投影、不进碰撞。
 */

export const CONTACT_SHADOW_RULES = Object.freeze([
  { token: 'Living_Sofa_Base', softness: 0.17, opacity: 0.6, inset: 0.02 },
  { token: 'Living_Sofa_EastBase', softness: 0.17, opacity: 0.6, inset: 0.02 },
  { token: 'Living_CoffeeTable_Base', softness: 0.15, opacity: 0.58, inset: 0.02 },
  { token: 'Living_FiresideChair', softness: 0.28, opacity: 0.42, inset: -0.1 },
  { token: 'Pet_HearthCat', softness: 0.14, opacity: 0.48, inset: -0.05 },
  { token: 'Fireplace_HearthPlinth', softness: 0.09, opacity: 0.5, inset: 0.0 },
  { token: 'Fireplace_ToolBase', softness: 0.1, opacity: 0.42, inset: -0.04 },
  { token: 'Living_Rug', softness: 0.13, opacity: 0.28, inset: 0.0 },
  // Phase 4A: hero room furniture & tabletop contact grounding
  { token: 'Treehouse_DeskCraft', softness: 0.18, opacity: 0.42, inset: -0.06, collection: 'Treehouse' },
  { token: 'Treehouse_Chair_Craft', softness: 0.16, opacity: 0.40, inset: -0.05, collection: 'Treehouse' },
  { token: 'Book_Treehouse_Cover', softness: 0.045, opacity: 0.44, inset: 0.0, collection: 'Treehouse' },
  { token: 'Cup_Treehouse_Coaster', softness: 0.032, opacity: 0.46, inset: 0.0, collection: 'Treehouse' },
  { token: 'Dining_Leg_N', softness: 0.18, opacity: 0.52, inset: 0.01 },
  { token: 'Dining_Leg_S', softness: 0.18, opacity: 0.52, inset: 0.01 },
  { token: 'Dining_Chair_E_015_Craft', softness: 0.18, opacity: 0.36, inset: -0.06 },
  { token: 'Dining_Chair_E_-052_Craft', softness: 0.18, opacity: 0.36, inset: -0.06 },
  { token: 'Dining_Chair_E_-118_Craft', softness: 0.18, opacity: 0.36, inset: -0.06 },
  { token: 'Dining_Chair_E_-185_Craft', softness: 0.18, opacity: 0.36, inset: -0.06 },
  { token: 'Dining_Chair_W_015_Craft', softness: 0.18, opacity: 0.36, inset: -0.06 },
  { token: 'Dining_Chair_W_-052_Craft', softness: 0.18, opacity: 0.36, inset: -0.06 },
  { token: 'Dining_Chair_W_-118_Craft', softness: 0.18, opacity: 0.36, inset: -0.06 },
  { token: 'Dining_Chair_W_-185_Craft', softness: 0.18, opacity: 0.36, inset: -0.06 },
  { token: 'Teapot_Dining_Tray', softness: 0.055, opacity: 0.45, inset: 0.0 },
  { token: 'Vase_Dining_Main', softness: 0.045, opacity: 0.50, inset: -0.01 },
  { token: 'Onsen2F_Bucket_Base', softness: 0.055, opacity: 0.52, inset: 0.0, collection: 'Second_Floor' },
  { token: 'Towel_Onsen_Fold_0', softness: 0.045, opacity: 0.46, inset: 0.0, collection: 'Second_Floor' },
  // Phase 4B: 2F bedrooms, family tea room, 1F study, guest/elder beds & foyer
  { token: 'Bed4_Master2F_Frame', softness: 0.24, opacity: 0.54, inset: 0.02, collection: 'Second_Floor' },
  { token: 'Bed4_Master2F_NS_L_Case', softness: 0.14, opacity: 0.46, inset: -0.02, collection: 'Second_Floor' },
  { token: 'Bed4_Master2F_NS_R_Case', softness: 0.14, opacity: 0.46, inset: -0.02, collection: 'Second_Floor' },
  { token: 'Master2F_BenchCraft', softness: 0.18, opacity: 0.48, inset: -0.04, collection: 'Second_Floor' },
  { token: 'Master2F_ReadingChair_Craft', softness: 0.18, opacity: 0.42, inset: -0.06, collection: 'Second_Floor' },
  { token: 'Bed3_2F_Frame', softness: 0.24, opacity: 0.54, inset: 0.02, collection: 'Second_Floor' },
  { token: 'Bed3_2F_NS_L_Case', softness: 0.14, opacity: 0.46, inset: -0.02, collection: 'Second_Floor' },
  { token: 'Bed3_2F_NS_R_Case', softness: 0.14, opacity: 0.46, inset: -0.02, collection: 'Second_Floor' },
  { token: 'Family2F_SofaBase', softness: 0.18, opacity: 0.56, inset: 0.02, collection: 'Second_Floor' },
  { token: 'Family2F_TeaTable', softness: 0.16, opacity: 0.48, inset: -0.04, collection: 'Second_Floor' },
  { token: 'Family2F_TeaChairE_Craft', softness: 0.18, opacity: 0.40, inset: -0.06, collection: 'Second_Floor' },
  { token: 'Teapot_Family2F_Tray', softness: 0.045, opacity: 0.44, inset: 0.0, collection: 'Second_Floor' },
  { token: 'Study_DeskCraft', softness: 0.18, opacity: 0.50, inset: -0.04 },
  { token: 'Study_Chair_Craft', softness: 0.18, opacity: 0.40, inset: -0.06 },
  { token: 'Study_ReadingChair_Craft', softness: 0.18, opacity: 0.40, inset: -0.06 },
  { token: 'Study_Bookcase_Back', softness: 0.16, opacity: 0.45, inset: 0.0 },
  { token: 'Bed1_Elder_Frame', softness: 0.22, opacity: 0.52, inset: 0.02 },
  { token: 'Bed2_Guest_Frame', softness: 0.22, opacity: 0.52, inset: 0.02 },
  { token: 'Foyer_BenchCraft', softness: 0.16, opacity: 0.46, inset: -0.03 },
  { token: 'Foyer_ConsoleCraft', softness: 0.14, opacity: 0.44, inset: -0.03 },
]);

export const CONTACT_SHADOW_LIFT = 0.004;

const SHADOW_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SHADOW_FRAGMENT = /* glsl */ `
  uniform vec2 uHalf;
  uniform vec2 uPlane;
  uniform float uSoft;
  uniform float uOpacity;
  varying vec2 vUv;
  float sdBox(vec2 p, vec2 b) {
    vec2 d = abs(p) - b;
    return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
  }
  void main() {
    vec2 p = (vUv - 0.5) * uPlane;
    float d = sdBox(p, uHalf);
    float a = 1.0 - smoothstep(0.0, uSoft, d);
    gl_FragColor = vec4(vec3(0.015, 0.012, 0.01), a * uOpacity);
  }
`;

const PLANE = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

export function createContactShadowMaterial(half, plane, softness, opacity) {
  return new THREE.ShaderMaterial({
    name: 'ContactShadow',
    uniforms: {
      uHalf: { value: new THREE.Vector2(half[0], half[1]) },
      uPlane: { value: new THREE.Vector2(plane[0], plane[1]) },
      uSoft: { value: softness },
      uOpacity: { value: opacity },
    },
    vertexShader: SHADOW_VERTEX,
    fragmentShader: SHADOW_FRAGMENT,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
}

/** 按规则 token 聚合网格世界包围盒（同一个家具的多个零件合成一张阴影）。 */
export function collectShadowGroups(root) {
  const groups = new Map();
  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    if (!obj.isMesh || !obj.visible || obj.userData?.[USER_DATA_KEYS.colliderOnly] || obj.userData?.__phase4aReplaced) return;
    const rule = CONTACT_SHADOW_RULES.find((r) => obj.name.includes(r.token));
    if (!rule) return;
    if (!groups.has(rule.token)) groups.set(rule.token, { rule, box: new THREE.Box3(), meshes: [] });
    const g = groups.get(rule.token);
    g.box.expandByObject(obj);
    g.meshes.push(obj);
  });
  return [...groups.values()];
}

/**
 * 向下射线找到家具脚下的承托面（地毯顶或木地板），返回命中点与命中对象。
 * 只认朝上的面（排除同轴线上方零件的底盖），排除同组网格与已生成的阴影面片。
 */
export function sampleSupportSurface(raycaster, root, group, probe = new THREE.Vector3()) {
  const exclude = new Set(group.meshes);
  raycaster.set(probe, new THREE.Vector3(0, -1, 0));
  raycaster.far = 2.5;
  const hits = raycaster.intersectObject(root, true).filter(
    (h) => h.object.visible && !exclude.has(h.object) && !h.object.userData?.contactShadow && !h.object.userData?.__phase4aReplaced
  );
  raycaster.far = Infinity;
  const up = new THREE.Vector3();
  return hits.find((h) => h.face && up.copy(h.face.normal).transformDirection(h.object.matrixWorld).y > 0.5) || null;
}

/**
 * 在场景中生成全部触地阴影面片。`registerToBucket` 把面片归入家具集合（随剖切 / 楼层显隐）。
 * 返回 { planes, report } 供诊断。
 */
export function addContactShadows({ root, raycaster = new THREE.Raycaster(), registerToBucket = null, collection = 'Interior_Furniture' }) {
  const planes = [];
  const report = [];
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  for (const group of collectShadowGroups(root)) {
    const { rule } = group;
    group.box.getCenter(center);
    group.box.getSize(size);
    const probe = new THREE.Vector3(center.x, group.box.min.y + 0.03, center.z);
    const hit = sampleSupportSurface(raycaster, root, group, probe);
    const groundY = hit ? hit.point.y : group.box.min.y;
    const w = size.x + rule.softness * 2;
    const d = size.z + rule.softness * 2;
    const mesh = new THREE.Mesh(PLANE, createContactShadowMaterial(
      [size.x / 2 + rule.inset, size.z / 2 + rule.inset], [w, d], rule.softness, rule.opacity
    ));
    mesh.name = `ContactShadow_${rule.token}`;
    mesh.position.set(center.x, groundY + CONTACT_SHADOW_LIFT, center.z);
    mesh.scale.set(w, 1, d);
    mesh.userData = { [USER_DATA_KEYS.collection]: rule.collection || collection, contactShadow: true };
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    root.add(mesh);
    if (registerToBucket) registerToBucket(mesh);
    planes.push(mesh);
    report.push({ token: rule.token, groundY: Number(groundY.toFixed(4)), on: hit?.object?.name || 'bbox-min', size: [Number(size.x.toFixed(3)), Number(size.z.toFixed(3))] });
  }
  return { planes, report };
}
