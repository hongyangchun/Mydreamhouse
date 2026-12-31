import * as THREE from 'three';
import { COLLECTIONS, USER_DATA_KEYS } from '../config/sceneContract.js';
import { applyBoxUv } from './livingProps.js';
import { buildChamferedBox } from './furnitureGeometry.js';

/**
 * Phase 4A · 主考房克制生活物件（树屋书桌 & 临湖餐厅桌面）
 *
 * - 树屋书房：替换纯棕砖块 `Treehouse_BookOpen`，改以精装摊开手账本（带手写/草图页纹与书签带）、
 *   胡桃木黄铜钢笔、粗陶咖啡杯+软木垫、以及桌角皮面小记事本。
 * - 临湖餐厅：亚麻桌旗、粗陶手作花瓶插早春枯枝花苞、深木茶盘+手作陶壶与双茶杯、
 *   以及两组克制的侘寂餐垫、陶碗、小碟与筷架胡桃木筷。
 * - 所有物件向下射线取承托桌面（书桌/餐桌）的 uv1 与光图集，保持光照与阴影自然融合。
 */

function makeSketchPageTexture() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  if (!g) return null;
  g.fillStyle = '#f3ebd8';
  g.fillRect(0, 0, 256, 256);
  // Subtle center spine fold shadow
  const spine = g.createLinearGradient(0, 0, 26, 0);
  spine.addColorStop(0, 'rgba(65,50,34,0.28)');
  spine.addColorStop(1, 'rgba(65,50,34,0)');
  g.fillStyle = spine;
  g.fillRect(0, 0, 26, 256);
  // Fine horizontal notebook ruling
  g.fillStyle = 'rgba(130,118,98,0.22)';
  for (let y = 32; y < 236; y += 14) g.fillRect(28, y, 204, 1);
  // Architectural pencil sketch block on upper half
  g.strokeStyle = 'rgba(54,48,42,0.52)';
  g.lineWidth = 1.6;
  g.strokeRect(42, 38, 168, 82);
  g.beginPath();
  g.moveTo(42, 92);
  g.lineTo(108, 62);
  g.lineTo(170, 86);
  g.lineTo(210, 74);
  g.stroke();
  // Handwritten ink lines below
  g.fillStyle = 'rgba(46,40,36,0.58)';
  for (let y = 142; y < 220; y += 14) {
    const w = y > 200 ? 112 : 165 + ((y * 19) % 30);
    g.fillRect(36, y, w, 2.5);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeLinenRunnerTexture() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  if (!g) return null;
  g.fillStyle = '#c8beab';
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = 'rgba(92,82,68,0.16)';
  for (let i = 0; i < 128; i += 4) {
    g.fillRect(i, 0, 1, 128);
    g.fillRect(0, i, 128, 1);
  }
  g.fillStyle = 'rgba(72,62,50,0.22)';
  g.fillRect(0, 8, 128, 3);
  g.fillRect(0, 117, 128, 3);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 6);
  return tex;
}

function sampleSurfaceAt(root, x, yStart, z, raycaster = new THREE.Raycaster()) {
  raycaster.set(new THREE.Vector3(x, yStart, z), new THREE.Vector3(0, -1, 0));
  raycaster.far = 2.0;
  const hits = raycaster.intersectObject(root, true);
  raycaster.far = Infinity;
  const hit = hits.find(
    (h) => h.object.visible && h.uv1 && h.face && h.face.normal.clone().transformDirection(h.object.matrixWorld).y > 0.5
  );
  if (!hit) return null;
  const o = hit.object;
  const atlasId = o.userData?.lightmap_atlas || o.geometry?.userData?.lightmap_atlas || o.parent?.userData?.lightmap_atlas || '';
  return { uv1: [hit.uv1.x, hit.uv1.y], atlasId, y: hit.point.y, on: o.name };
}

function createMats() {
  const sketchMap = makeSketchPageTexture();
  const runnerMap = makeLinenRunnerTexture();
  const m = (name, color, roughness, opts = {}) => {
    const { spec, metalness = 0, ...rest } = opts;
    return new THREE.MeshPhysicalMaterial({ name, color, roughness, metalness, specularIntensity: spec ?? 0.28, ...rest });
  };
  return {
    bookCover: m('Prop_JournalCover', '#2c3631', 0.78),
    leatherDark: m('Prop_LeatherNote', '#4a3224', 0.68),
    page: m('Prop_JournalPage', '#ffffff', 0.88, { map: sketchMap }),
    ribbon: m('Prop_RibbonRed', '#7d2a2a', 0.82),
    brass: m('Prop_BrassPen', '#b89044', 0.30, { metalness: 0.88, spec: 0.75 }),
    walnut: m('Prop_WalnutProp', '#8d6a48', 0.60),
    cork: m('Prop_CorkCoaster', '#9e7850', 0.92),
    mugGlaze: m('Prop_StonewareMug', '#e4dcd0', 0.44, { spec: 0.42 }),
    teaDark: m('Prop_TeaLiquid', '#2d1c11', 0.16, { spec: 0.65 }),
    vaseClay: m('Prop_WabiVase', '#b6ada0', 0.62, { spec: 0.30 }),
    branchWood: m('Prop_PrunedBranch', '#4a3628', 0.86),
    budPink: m('Prop_SpringBud', '#f6d8e2', 0.68),
    teapotIron: m('Prop_KyusuTeapot', '#4c4640', 0.54, { metalness: 0.18, spec: 0.38 }),
    cupGlaze: m('Prop_TeaCupGlaze', '#e6dfd2', 0.40, { spec: 0.45 }),
    runner: m('Prop_LinenRunner', '#ffffff', 0.92, { map: runnerMap, sheen: 0.4 }),
    placemat: m('Prop_WovenMat', '#9a8c74', 0.92, { sheen: 0.3 }),
    bowlGlaze: m('Prop_CeramicBowl', '#ece5d8', 0.38, { spec: 0.45 }),
  };
}

/** Build a stoneware vase lathe geometry. */
function makeVaseGeometry() {
  const pts = [
    new THREE.Vector2(0.0, 0.0), new THREE.Vector2(0.052, 0.0), new THREE.Vector2(0.068, 0.045),
    new THREE.Vector2(0.082, 0.12), new THREE.Vector2(0.072, 0.19), new THREE.Vector2(0.042, 0.25),
    new THREE.Vector2(0.036, 0.29), new THREE.Vector2(0.042, 0.305), new THREE.Vector2(0.034, 0.305),
  ];
  const g = new THREE.LatheGeometry(pts, 20);
  g.computeVertexNormals();
  return g;
}

/** Build a handmade ceramic bowl or teacup lathe geometry. */
function makeBowlGeometry(rBase, rTop, h) {
  const pts = [
    new THREE.Vector2(0.0, 0.0), new THREE.Vector2(rBase, 0.0), new THREE.Vector2(rBase * 1.05, h * 0.15),
    new THREE.Vector2(rTop * 0.94, h * 0.65), new THREE.Vector2(rTop, h), new THREE.Vector2(rTop - 0.006, h),
    new THREE.Vector2(rTop * 0.88, h * 0.62), new THREE.Vector2(rBase * 0.82, h * 0.16), new THREE.Vector2(0.0, h * 0.14),
  ];
  const g = new THREE.LatheGeometry(pts, 18);
  g.computeVertexNormals();
  return g;
}

function buildTreehouseDeskProps({ root, registerMesh, mats }) {
  const sup = sampleSurfaceAt(root, 9.96, 5.1, -21.82);
  if (!sup) return 0;
  const group = new THREE.Group();
  group.name = 'Treehouse_DeskProps';
  group.userData[USER_DATA_KEYS.collection] = COLLECTIONS.treehouse;
  root.add(group);
  const y0 = sup.y;

  const put = (name, geom, mat, pos, rot = [0, 0, 0]) => {
    applyBoxUv(geom, sup.uv1, 1.0);
    const m = new THREE.Mesh(geom, mat);
    m.name = name;
    m.position.set(...pos);
    m.rotation.set(...rot);
    m.userData.lightmap_atlas = sup.atlasId || 'lm_courtyard';
    group.add(m);
    registerMesh(m);
    return m;
  };

  // 1. Open linen-bound journal at (9.96, y0, -21.80) slightly angled toward chair
  const jx = 9.98;
  const jz = -21.78;
  const jYaw = 0.22;
  put('Book_Treehouse_Cover', buildChamferedBox(0.24, 0.005, 0.34, 0.002, sup.uv1), mats.bookCover, [jx, y0 + 0.003, jz], [0, jYaw, 0]);
  for (const side of [-1, 1]) {
    const pg = new THREE.BoxGeometry(0.22, 0.012, 0.158);
    pg.translate(0, 0, side * 0.082);
    pg.rotateX(side * -0.055);
    put(`Book_Treehouse_Page_${side > 0 ? 'S' : 'N'}`, pg, mats.page, [jx, y0 + 0.012, jz], [0, jYaw, 0]);
  }
  put('Book_Treehouse_Ribbon', new THREE.BoxGeometry(0.010, 0.002, 0.22), mats.ribbon, [jx + 0.06, y0 + 0.016, jz + 0.06], [0, jYaw + 0.18, 0]);

  // 2. Walnut & brass fountain pen resting beside the open journal
  const penBody = new THREE.CylinderGeometry(0.0045, 0.0058, 0.135, 10);
  penBody.rotateZ(Math.PI * 0.5);
  put('Book_Treehouse_PenBody', penBody, mats.walnut, [jx + 0.07, y0 + 0.006, jz + 0.22], [0, -0.45, 0]);
  const penNib = new THREE.ConeGeometry(0.0046, 0.024, 10);
  penNib.rotateZ(-Math.PI * 0.5);
  put('Book_Treehouse_PenNib', penNib, mats.brass, [jx + 0.14, y0 + 0.006, jz + 0.252], [0, -0.45, 0]);

  // 3. Handmade stoneware mug on cork coaster (north-east of journal)
  const mx = 10.04;
  const mz = -21.42;
  put('Cup_Treehouse_Coaster', new THREE.CylinderGeometry(0.052, 0.054, 0.005, 18), mats.cork, [mx, y0 + 0.0025, mz]);
  put('Cup_Treehouse_Mug', makeBowlGeometry(0.036, 0.042, 0.088), mats.mugGlaze, [mx, y0 + 0.005, mz]);
  const handle = new THREE.TorusGeometry(0.022, 0.005, 8, 14, Math.PI);
  put('Cup_Treehouse_Handle', handle, mats.mugGlaze, [mx + 0.039, y0 + 0.050, mz], [0, 0.35, -Math.PI * 0.5]);
  put('Cup_Treehouse_Coffee', new THREE.CylinderGeometry(0.036, 0.036, 0.004, 16), mats.teaDark, [mx, y0 + 0.076, mz]);

  // 4. Closed leather pocket notebook tucked near the lamp
  put('Book_Treehouse_Pocket', buildChamferedBox(0.13, 0.018, 0.18, 0.004, sup.uv1), mats.leatherDark, [9.82, y0 + 0.009, -22.12], [0, -0.32, 0]);

  return group.children.length;
}

function buildDiningTableProps({ root, registerMesh, mats }) {
  const sup = sampleSurfaceAt(root, -10.5, 1.8, 0.85);
  if (!sup) return 0;
  const group = new THREE.Group();
  group.name = 'Dining_TableProps';
  group.userData[USER_DATA_KEYS.collection] = COLLECTIONS.interiorFurniture;
  root.add(group);
  const y0 = sup.y;

  const put = (name, geom, mat, pos, rot = [0, 0, 0]) => {
    applyBoxUv(geom, sup.uv1, 1.0);
    const m = new THREE.Mesh(geom, mat);
    m.name = name;
    m.position.set(...pos);
    m.rotation.set(...rot);
    m.userData.lightmap_atlas = sup.atlasId || 'lm_interior_1f';
    group.add(m);
    registerMesh(m);
    return m;
  };

  // 1. Woven natural linen center runner along Z (table x=-10.5, z in [-0.55, 2.25])
  put('Cushion_Dining_Runner', new THREE.BoxGeometry(0.36, 0.003, 2.38), mats.runner, [-10.5, y0 + 0.002, 0.85]);

  // 2. Sculpted stoneware vase with pruned dark branches & tiny spring buds
  const vx = -10.52;
  const vz = 1.18;
  put('Vase_Dining_Main', makeVaseGeometry(), mats.vaseClay, [vx, y0 + 0.003, vz]);
  const branchSpecs = [
    [[0, 0.25, 0], [0.05, 0.44, -0.04], [0.14, 0.62, -0.09]],
    [[0, 0.25, 0], [-0.06, 0.42, 0.05], [-0.15, 0.56, 0.12]],
    [[0, 0.24, 0], [0.02, 0.39, 0.08], [0.07, 0.51, 0.17]],
  ];
  branchSpecs.forEach((pts, bi) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    put(`Prop_Leaf_DiningBranch_${bi}`, new THREE.TubeGeometry(curve, 12, 0.0045, 6, false), mats.branchWood, [vx, y0 + 0.003, vz]);
    const tip = pts[2];
    const mid = pts[1];
    for (const [k, pt] of [[0, tip], [1, mid]]) {
      put(
        `Prop_Leaf_DiningBud_${bi}_${k}`,
        new THREE.SphereGeometry(k === 0 ? 0.011 : 0.0085, 7, 6),
        mats.budPink,
        [vx + pt[0], y0 + 0.003 + pt[1], vz + pt[2]]
      );
    }
  });

  // 3. Dark walnut rectangular tea tray + cast-iron teapot (kyusu) + 2 stoneware teacups
  const tx = -10.48;
  const tz = 0.48;
  put('Teapot_Dining_Tray', buildChamferedBox(0.32, 0.016, 0.42, 0.004, sup.uv1), mats.walnut, [tx, y0 + 0.010, tz], [0, 0.06, 0]);
  const potBody = new THREE.SphereGeometry(0.068, 16, 12);
  potBody.scale(1.0, 0.72, 1.0);
  put('Teapot_Dining_Body', potBody, mats.teapotIron, [tx - 0.02, y0 + 0.062, tz - 0.04]);
  put('Teapot_Dining_LidKnob', new THREE.SphereGeometry(0.012, 10, 8), mats.teapotIron, [tx - 0.02, y0 + 0.114, tz - 0.04]);
  const spout = new THREE.CylinderGeometry(0.007, 0.013, 0.075, 8);
  put('Teapot_Dining_Spout', spout, mats.teapotIron, [tx + 0.052, y0 + 0.076, tz - 0.04], [0, 0, -0.82]);
  const handle = new THREE.CylinderGeometry(0.008, 0.006, 0.08, 8);
  put('Teapot_Dining_Handle', handle, mats.walnut, [tx - 0.085, y0 + 0.072, tz - 0.09], [0.25, 0.5, 1.25]);
  for (const [ci, ox, oz] of [[0, 0.04, 0.11], [1, -0.06, 0.13]]) {
    put(`TeaCup_Dining_${ci}`, makeBowlGeometry(0.022, 0.032, 0.052), mats.cupGlaze, [tx + ox, y0 + 0.018, tz + oz]);
  }

  // 4. Two restrained place settings (East & West of table center)
  for (const [side, px, pz] of [['E', -10.14, 0.72], ['W', -10.86, 1.02]]) {
    put(`Cushion_Dining_Mat_${side}`, buildChamferedBox(0.32, 0.004, 0.42, 0.002, sup.uv1), mats.placemat, [px, y0 + 0.003, pz]);
    put(`Bowl_Dining_${side}`, makeBowlGeometry(0.036, 0.068, 0.058), mats.bowlGlaze, [px, y0 + 0.005, pz - 0.02]);
    put(`Bowl_Dining_Plate_${side}`, new THREE.CylinderGeometry(0.088, 0.072, 0.012, 18), mats.cupGlaze, [px, y0 + 0.010, pz + 0.11]);
    // Chopstick rest + 2 slender walnut chopsticks
    const dir = side === 'E' ? 1 : -1;
    put(`Bowl_Dining_Rest_${side}`, buildChamferedBox(0.014, 0.010, 0.038, 0.002, sup.uv1), mats.vaseClay, [px + dir * 0.11, y0 + 0.009, pz - 0.06]);
    for (const k of [-0.007, 0.007]) {
      const stick = new THREE.CylinderGeometry(0.0025, 0.0038, 0.22, 6);
      stick.rotateX(Math.PI * 0.5);
      put(`Bowl_Dining_Stick_${side}_${k > 0 ? 1 : 0}`, stick, mats.walnut, [px + dir * 0.11 + k, y0 + 0.016, pz + 0.01]);
    }
  }

  return group.children.length;
}

export function buildHeroRoomProps({ root, registerMesh }) {
  const mats = createMats();
  const treehouseProps = buildTreehouseDeskProps({ root, registerMesh, mats });
  const diningProps = buildDiningTableProps({ root, registerMesh, mats });
  return { treehouseProps, diningProps };
}
