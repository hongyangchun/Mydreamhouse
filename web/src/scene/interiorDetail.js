import * as THREE from 'three';
import { COLLECTIONS, USER_DATA_KEYS } from '../config/sceneContract.js';
import { addContactShadows } from './contactShadows.js';
import { buildLivingProps, createGroundSampler } from './livingProps.js';
import { applySoftFurnishing, isFabricMaterial, upgradeFabricMaterial } from './softFurnishing.js';

/**
 * Sunfall 2B · 客厅试点装饰入口（由 sceneLoader 在合批前调用）
 *
 * - `decorateLivingMesh`：每个 GLB 网格注册材质之前 —— 壁炉火焰 / 炭床 / 柴火换材质与几何；
 *   客厅靠垫 / 坐垫 / 靠背换枕头几何；所有织物材质加 sheen。
 * - `decorateLivingScene`：全部网格注册完、静态合批之前 —— 生成触地软阴影面片与生活小物，
 *   小物经 `registerMesh` 走正规材质 / 光图 / 碰撞管线。
 */

export function decorateLivingMesh(mesh, hearth) {
  if (!mesh?.isMesh) return false;
  if (hearth.decorateMesh(mesh)) return true;
  const softened = applySoftFurnishing(mesh);
  if (isFabricMaterial(mesh.material)) upgradeFabricMaterial(mesh.material);
  return softened;
}

export function decorateLivingScene({ root, registerMesh, registerToBucket }) {
  const shadows = addContactShadows({ root, registerToBucket, collection: COLLECTIONS.interiorFurniture });
  const group = new THREE.Group();
  group.name = 'LivingRoomProps';
  group.userData[USER_DATA_KEYS.collection] = COLLECTIONS.interiorFurniture;
  root.add(group);
  const props = buildLivingProps(createGroundSampler(root));
  props.forEach((mesh) => {
    group.add(mesh);
    registerMesh(mesh);
  });
  return {
    shadowReport: shadows.report,
    propCount: props.length,
    props: props.map((m) => ({ name: m.name, on: m.userData.propSupport.on, atlas: m.userData.propSupport.atlasId || '(none)' })),
  };
}
