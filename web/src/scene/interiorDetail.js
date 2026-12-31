import * as THREE from 'three';
import { COLLECTIONS, USER_DATA_KEYS } from '../config/sceneContract.js';
import { addContactShadows } from './contactShadows.js';
import { buildLivingProps, createGroundSampler } from './livingProps.js';
import { applySoftFurnishing, isFabricMaterial, upgradeFabricMaterial } from './softFurnishing.js';
import { upgradeHeroFurniture } from './heroFurniture.js';
import { buildHeroRoomProps } from './heroRoomProps.js';
import { buildOnsenDetail } from './onsenDetail.js';
import { buildSofaStructureDetail } from './sofaDetail.js';
import { buildCourtyardCherryBase, buildForestUnderstory } from './forestUnderstory.js';
import { upgradeBedrooms } from './bedroomDetail.js';
import { upgradeRoomsDetail } from './roomsDetail.js';

/**
 * Sunfall 2B + Phase 4A · 室内与主考机位精细节装饰入口（由 sceneLoader 在合批前调用）
 *
 * - `decorateLivingMesh`：单网格材质注册前 —— 壁炉火焰/烟灰替换、客厅软包枕头与织物 sheen、
 *   以及隐藏待替换的平绿樱花树塑料圆盘 `Courtyard_Cherry_Moss`。
 * - `decorateLivingScene`：全部 GLB 网格注册完、静态合批前 —— 升级主考机位家具建模、
 *   私汤叠石竹筒与器物、沙发滚边分层、林下地被与樱花树自然基座、生活小物与触地软阴影。
 */

export function decorateLivingMesh(mesh, hearth) {
  if (!mesh?.isMesh) return false;
  if (mesh.name === 'Courtyard_Cherry_Moss') {
    mesh.visible = false;
    mesh.userData = { ...mesh.userData, __phase4aReplaced: true };
    return true;
  }
  if (hearth.decorateMesh(mesh)) return true;
  const softened = applySoftFurnishing(mesh);
  if (isFabricMaterial(mesh.material)) upgradeFabricMaterial(mesh.material);
  return softened;
}

function seededFarShoreRand(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/**
 * Phase 4C · Break up the regular row spacing and uniform skyline height of `FarShore_Tree_*`
 * across the south lake via deterministic grove clustering & non-uniform scale before static batching.
 * Zero extra triangles, zero extra draw calls, zero collider coupling (`Forest` is non-collider).
 */
export function perturbFarShoreTrees(root) {
  const targets = [];
  root.traverse((obj) => {
    const nm = obj.name || '';
    if (!nm.startsWith('FarShore_Tree_')) return;
    if (obj.parent?.name?.startsWith('FarShore_Tree_')) return;
    targets.push(obj);
  });
  let perturbed = 0;
  for (const node of targets) {
    const m = node.name.match(/FarShore_Tree_(\d+)/);
    const idx = m ? Number(m[1]) : perturbed;
    const rand = seededFarShoreRand(404901 + idx * 7919);
    // Cluster pairs/triplets slightly toward alternating grove centers while opening organic gaps
    const clusterPhase = Math.sin(idx * 1.05 + 0.4);
    const dx = clusterPhase * 4.4 + (rand() - 0.5) * 3.8;
    const dz = (rand() - 0.5) * 22.0;
    const dy = -0.35 - rand() * 0.65;
    const sHoriz = 0.78 + rand() * 0.62;
    const sVert = 0.66 + rand() * 0.78;
    node.position.x += dx;
    node.position.y += dy;
    node.position.z += dz;
    node.rotation.y += (rand() - 0.5) * Math.PI * 2.0;
    node.scale.set(node.scale.x * sHoriz, node.scale.y * sVert, node.scale.z * sHoriz);
    node.updateMatrixWorld(true);
    perturbed += 1;
  }
  return { perturbed };
}

export function decorateLivingScene({ root, scene, registerMesh, registerToBucket }) {
  // 1. Phase 4A hero furniture replacements (before props & contact shadows so raycasts hit new surfaces)
  const furniture = upgradeHeroFurniture({ root, registerMesh });
  const sofa = buildSofaStructureDetail({ root, registerMesh });
  const onsen = buildOnsenDetail({ root, registerMesh });
  const cherryBase = buildCourtyardCherryBase({ root, registerMesh });
  const understory = scene ? buildForestUnderstory({ root, scene }) : { drawCalls: 0 };

  // 2. Phase 2B living room props + Phase 4A treehouse/dining props
  const group = new THREE.Group();
  group.name = 'LivingRoomProps';
  group.userData[USER_DATA_KEYS.collection] = COLLECTIONS.interiorFurniture;
  root.add(group);
  const props = buildLivingProps(createGroundSampler(root));
  props.forEach((mesh) => {
    group.add(mesh);
    registerMesh(mesh);
  });
  const heroProps = buildHeroRoomProps({ root, registerMesh });

  // 2b. Phase 4B non-hero rooms (2F master/east suite/family tea room, 1F study/bedrooms/foyer)
  const bedrooms = upgradeBedrooms({ root, registerMesh });
  const roomsDetail = upgradeRoomsDetail({ root, registerMesh });

  // 2c. Phase 4C far-shore tree row natural grove clustering (before staticBatcher merges Forest)
  const farShore = perturbFarShoreTrees(root);

  // 3. Contact shadows across living room, hero rooms & Phase 4B non-hero rooms
  const shadows = addContactShadows({ root, registerToBucket, collection: COLLECTIONS.interiorFurniture });

  return {
    onsenUpdater: onsen.update,
    report: {
      shadowReport: shadows.report,
      propCount: props.length,
      props: props.map((m) => ({ name: m.name, on: m.userData.propSupport.on, atlas: m.userData.propSupport.atlasId || '(none)' })),
      phase4a: { furniture, sofa, onsenParts: onsen.partCount, cherryBase, understory, heroProps },
      phase4b: { bedrooms, roomsDetail },
      phase4c: { farShore },
    },
  };
}
