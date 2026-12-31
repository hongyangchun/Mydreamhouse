import * as THREE from 'three';
import { COLLECTIONS, USER_DATA_KEYS } from '../config/sceneContract.js';
import { applyBoxUv } from './livingProps.js';
import { buildChamferedBox, buildTaperedLeg } from './furnitureGeometry.js';
import { boxOf, getAtlas, hideOld, readUv1 } from './roomDetailHelpers.js';

/**
 * Phase 4B · 一层观林书房精细节（开放 5 格胡桃木书柜 + 多色精装书列 + 行政书桌 + 工作室显示器）
 *
 * 解决原 GLB `Study_Bookshelf` 实心箱体埋没书本与 `Study_Monitor` 浮空灰板的硬伤，
 * 补齐三抽屉胡桃木柜体、皮革桌垫、键鼠、黄铜建筑台灯与细边框图纸显示器。
 */

export function makeMonitorScreenTex() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 144;
  const g = c.getContext('2d');
  if (!g) return null;
  g.fillStyle = '#1b1e23';
  g.fillRect(0, 0, 256, 144);
  g.fillStyle = '#252a32';
  g.fillRect(8, 8, 56, 128);
  g.fillStyle = '#22272f';
  g.fillRect(72, 8, 176, 128);
  g.strokeStyle = 'rgba(218,195,155,0.68)';
  g.lineWidth = 1.5;
  g.strokeRect(92, 26, 136, 86);
  g.beginPath();
  g.moveTo(148, 26);
  g.lineTo(148, 112);
  g.moveTo(92, 68);
  g.lineTo(228, 68);
  g.stroke();
  g.fillStyle = 'rgba(180,192,204,0.45)';
  for (let y = 20; y < 116; y += 14) g.fillRect(16, y, 36 - (y % 12), 4);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function upgradeStudy1F({ root, registerMesh, mats }) {
  let shelf = null;
  let deskTop = null;
  let deskLeg = null;
  let deskPed = null;
  let monitor = null;
  const oldBooks = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    if (o.name === 'Study_Bookshelf') shelf = o;
    else if (o.name === 'Study_Desk_Top') deskTop = o;
    else if (o.name === 'Study_Desk_Leg') deskLeg = o;
    else if (o.name === 'Study_Desk_Ped') deskPed = o;
    else if (o.name === 'Study_Monitor') monitor = o;
    else if (o.name.startsWith('Study_Books_')) oldBooks.push(o);
  });
  if (!shelf && !deskTop) return 0;

  const group = new THREE.Group();
  group.name = 'Study1F_Detail_Phase4B';
  group.userData[USER_DATA_KEYS.collection] = COLLECTIONS.interiorFurniture;
  root.add(group);

  const add = (name, geom, mat, pos, rot = [0, 0, 0], atlasId = 'lm_interior_1f') => {
    const m = new THREE.Mesh(geom, mat);
    m.name = name;
    m.position.set(...pos);
    m.rotation.set(...rot);
    m.userData.lightmap_atlas = atlasId;
    group.add(m);
    registerMesh(m);
    return m;
  };

  if (shelf) {
    const sb = boxOf(shelf);
    const sC = sb.getCenter(new THREE.Vector3());
    const sSz = sb.getSize(new THREE.Vector3());
    const uv1 = readUv1(shelf);
    const atlas = getAtlas(shelf, 'lm_interior_1f');
    const shelfD = sSz.z;

    add('Study_Bookcase_Back', applyBoxUv(new THREE.BoxGeometry(sSz.x - 0.04, sSz.y - 0.04, 0.03), uv1), mats.woodBack, [sC.x, sC.y, sb.min.z + 0.025], [0, 0, 0], atlas);
    for (let k = 0; k <= 5; k++) {
      const sy = sb.min.y + 0.06 + (k / 5) * (sSz.y - 0.10);
      add(`Study_Bookcase_Shelf_${k}`, buildChamferedBox(sSz.x, k === 0 || k === 5 ? 0.044 : 0.032, shelfD, 0.005, uv1), mats.wood, [sC.x, sy, sC.z], [0, 0, 0], atlas);
    }
    const bays = 5;
    for (let b = 0; b <= bays; b++) {
      const sx = sb.min.x + 0.025 + (b / bays) * (sSz.x - 0.05);
      add(`Study_Bookcase_Div_${b}`, applyBoxUv(new THREE.BoxGeometry(0.036, sSz.y - 0.06, shelfD - 0.01), uv1), mats.woodDark, [sx, sC.y, sC.z], [0, 0, 0], atlas);
    }
    const bayW = (sSz.x - 0.05) / bays;
    let bookIdx = 0;
    for (let row = 0; row < 5; row++) {
      const shelfTopY = sb.min.y + 0.08 + (row / 5) * (sSz.y - 0.10);
      for (let b = 0; b < bays; b++) {
        const bx0 = sb.min.x + 0.07 + b * bayW;
        if (row === 4) {
          if (b === 1 || b === 3) {
            add(`Vase_Study_Top_${b}`, applyBoxUv(new THREE.CylinderGeometry(0.042, 0.066, 0.24, 12), uv1), mats.vaseClay, [bx0 + bayW * 0.48, shelfTopY + 0.12, sC.z + 0.04], [0, 0, 0], atlas);
          } else if (b === 0 || b === 4) {
            add(`Book_Study_Top_${bookIdx++}`, applyBoxUv(new THREE.BoxGeometry(0.28, 0.042, 0.21), uv1), mats.books[b % 5], [bx0 + 0.22, shelfTopY + 0.021, sC.z + 0.05], [0, 0.06, 0], atlas);
            add(`Book_Study_Top_${bookIdx++}`, applyBoxUv(new THREE.BoxGeometry(0.24, 0.034, 0.19), uv1), mats.books[(b + 3) % 5], [bx0 + 0.22, shelfTopY + 0.059, sC.z + 0.05], [0, -0.08, 0], atlas);
          }
          continue;
        }
        if ((row + b) % 4 === 1) {
          add(`Vase_Study_Shelf_${row}_${b}`, applyBoxUv(new THREE.CylinderGeometry(0.036, 0.058, 0.22, 12), uv1), mats.vaseClay, [bx0 + bayW * 0.62, shelfTopY + 0.11, sC.z + 0.04], [0, 0, 0], atlas);
          add(`Book_Study_Flat_${bookIdx++}`, applyBoxUv(new THREE.BoxGeometry(0.24, 0.036, 0.19), uv1), mats.books[(row + b) % 5], [bx0 + 0.16, shelfTopY + 0.018, sC.z + 0.05], [0, 0.08, 0], atlas);
          continue;
        }
        for (let k = 0; k < 4; k++) {
          const bh = 0.22 + ((row * 7 + b * 3 + k * 5) % 5) * 0.022;
          const bw = 0.085 + ((k + b) % 3) * 0.022;
          const tiltZ = k === 3 && (row + b) % 2 === 0 ? -0.18 : 0;
          add(`Book_Study_Row_${bookIdx++}`, applyBoxUv(new THREE.BoxGeometry(bw, bh, 0.22), uv1), mats.books[(row * 2 + b + k) % 5], [bx0 + 0.06 + k * 0.125, shelfTopY + bh * 0.5, sC.z + 0.04], [0, 0, tiltZ], atlas);
        }
      }
    }
    hideOld(shelf);
    oldBooks.forEach(hideOld);
  }

  if (deskTop) {
    const tb = boxOf(deskTop);
    const tC = tb.getCenter(new THREE.Vector3());
    const tSz = tb.getSize(new THREE.Vector3());
    const uv1 = readUv1(deskTop);
    const atlas = getAtlas(deskTop, 'lm_interior_1f');
    const topY = tb.max.y;
    const floorY = deskPed ? boxOf(deskPed).min.y : 0.36;

    add('Study_DeskCraft_Top', buildChamferedBox(tSz.x + 0.02, tSz.y * 0.9, tSz.z + 0.02, 0.009, uv1), mats.wood, [tC.x, topY - tSz.y * 0.45, tC.z], [0, 0, 0], atlas);
    if (deskPed) {
      const pb = boxOf(deskPed);
      const pC = pb.getCenter(new THREE.Vector3());
      const pSz = pb.getSize(new THREE.Vector3());
      add('Study_DeskCraft_Ped', buildChamferedBox(pSz.x - 0.02, pSz.y - 0.03, pSz.z - 0.02, 0.006, uv1), mats.woodDark, [pC.x, pC.y, pC.z], [0, 0, 0], atlas);
      for (let d = 0; d < 3; d++) {
        const dy = pb.min.y + 0.13 + d * 0.22;
        add(`Study_DeskCraft_Drawer_${d}`, buildChamferedBox(0.018, 0.19, pSz.z - 0.06, 0.004, uv1), mats.wood, [pb.min.x - 0.004, dy, pC.z], [0, 0, 0], atlas);
        add(`Study_DeskCraft_Pull_${d}`, applyBoxUv(new THREE.BoxGeometry(0.014, 0.008, 0.10), uv1), mats.brass, [pb.min.x - 0.020, dy, pC.z], [0, 0, 0], atlas);
      }
      hideOld(deskPed);
    }
    if (deskLeg) {
      const lb = boxOf(deskLeg);
      const lC = lb.getCenter(new THREE.Vector3());
      const lH = tb.min.y - floorY;
      const lg = buildTaperedLeg(0.026, 0.018, lH, uv1, 10);
      add('Study_DeskCraft_LegW', lg.clone(), mats.woodDark, [tC.x - tSz.x * 0.36, floorY + lH * 0.5, lC.z], [0, 0, 0.04], atlas);
      add('Study_DeskCraft_LegE', lg.clone(), mats.woodDark, [tC.x + tSz.x * 0.36, floorY + lH * 0.5, lC.z], [0, 0, -0.04], atlas);
      add('Study_DeskCraft_LegRail', buildChamferedBox(tSz.x * 0.72, 0.032, 0.036, 0.005, uv1), mats.woodDark, [tC.x, floorY + 0.20, lC.z], [0, 0, 0], atlas);
      lg.dispose();
      hideOld(deskLeg);
    }
    hideOld(deskTop);

    add('Study_DeskProp_Blotter', buildChamferedBox(0.42, 0.004, 0.76, 0.002, uv1), mats.leather, [tC.x - 0.12, topY + 0.002, tC.z], [0, 0, 0], atlas);
    add('Study_DeskProp_Keyboard', buildChamferedBox(0.12, 0.012, 0.32, 0.003, uv1), mats.aluminum, [tC.x - 0.14, topY + 0.010, tC.z], [0, 0, 0], atlas);
    add('Study_DeskProp_Mouse', buildChamferedBox(0.09, 0.018, 0.056, 0.008, uv1), mats.metalDark, [tC.x - 0.14, topY + 0.012, tC.z + 0.24], [0, 0.1, 0], atlas);
    add('Book_Study_DeskNote', buildChamferedBox(0.19, 0.014, 0.25, 0.003, uv1), mats.books[3], [tC.x - 0.10, topY + 0.008, tC.z - 0.56], [0, 0.16, 0], atlas);
    add('Cup_Study_DeskMug', applyBoxUv(new THREE.CylinderGeometry(0.038, 0.033, 0.082, 14), uv1), mats.ceramic, [tC.x + 0.14, topY + 0.041, tC.z - 0.58], [0, 0, 0], atlas);

    const lx = tC.x + 0.22;
    const lz = tC.z + 0.64;
    add('Study_Lamp_Base', applyBoxUv(new THREE.CylinderGeometry(0.082, 0.090, 0.018, 16), uv1), mats.brass, [lx, topY + 0.009, lz], [0, 0, 0], atlas);
    add('Study_Lamp_Stem', applyBoxUv(new THREE.CylinderGeometry(0.009, 0.010, 0.42, 8), uv1), mats.brass, [lx, topY + 0.21, lz], [0, 0, 0.12], atlas);
    add('Study_Lamp_Shade', applyBoxUv(new THREE.ConeGeometry(0.105, 0.095, 16), uv1), mats.metalDark, [lx - 0.07, topY + 0.40, lz - 0.06], [0.22, 0, 0.35], atlas);

    if (monitor) {
      const mb = boxOf(monitor);
      const mC = mb.getCenter(new THREE.Vector3());
      const mSz = mb.getSize(new THREE.Vector3());
      add('Study_Monitor_Bezel', buildChamferedBox(0.022, mSz.y, mSz.z, 0.005, uv1), mats.metalDark, [mC.x, mC.y + 0.03, mC.z], [0, 0, 0], atlas);
      add('Study_Monitor_Screen', applyBoxUv(new THREE.BoxGeometry(0.004, mSz.y - 0.024, mSz.z - 0.024), uv1), mats.screen, [mC.x - 0.012, mC.y + 0.03, mC.z], [0, 0, 0], atlas);
      add('Study_Monitor_Stand', buildChamferedBox(0.020, mC.y - topY + 0.02, 0.065, 0.004, uv1), mats.aluminum, [mC.x + 0.028, (mC.y + topY) * 0.5, mC.z], [0, 0, 0.08], atlas);
      add('Study_Monitor_Foot', buildChamferedBox(0.18, 0.010, 0.24, 0.003, uv1), mats.aluminum, [mC.x + 0.01, topY + 0.005, mC.z], [0, 0, 0], atlas);
      hideOld(monitor);
    }
  }
  return group.children.length;
}
