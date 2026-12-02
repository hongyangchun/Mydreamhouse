# 系统架构地图 · Mydreamhouse (山水幽居 v9)

## 1. 系统全景

本仓库由两大运行时子系统与一份跨端唯一权威规范（Single Source of Truth）构成：

- **`shared/scene_spec.json`**：跨 Python/Blender 与 JS/Three.js 的唯一建筑参数、集合名称、地标坐标、水体几何参数与 glTF 节点/`userData` 契约源。
- **`blender/`**：离线参数化 3D 建筑建模、Poly Haven PBR 材质构建、CAD 矢量施工图生成、Cycles 静帧与 EEVEE 视频渲染、以及 WebGL `.glb` 导出管线。
- **`web/`**：基于 Vite + Three.js 的实时 3D 交互漫游网页应用（部署于 Cloudflare Workers Static Assets）。

---

## 2. 目标分层与模块依赖图

### 2.1 Blender / Python 子系统依赖图（严守 DAG，无循环依赖）

```mermaid
flowchart TD
  SSOT["shared/scene_spec.json"] --> PY_SPEC["blender/scene_spec.py (Pure Python SSOT)"]
  PY_SPEC --> FLOOR_PLAN["blender/floor_plan.py (Pure Python FloorPlan SSOT)"]
  PY_SPEC --> CONFIG["blender/config.py (Blender Runtime Config)"]
  PY_SPEC --> GEN_FOL["blender/gen_foliage_textures.py"]
  PY_SPEC --> FETCH["blender/fetch_assets.py (Pure Python)"]
  PY_SPEC --> BP["blender/generate_blueprint.py (Pure Python CAD SVG)"]
  FLOOR_PLAN --> BP
  PY_SPEC --> ASSEMBLE["blender/assemble_video.py (Pure Python FFmpeg)"]
  CONFIG --> MESH_UTILS["blender/mesh_utils.py"]
  CONFIG --> MATERIALS["blender/materials.py"]
  GEN_FOL --> MATERIALS
  CONFIG --> LIGHT["blender/lighting_cameras.py"]
  PY_SPEC --> LIGHT
  MESH_UTILS --> TERRAIN["blender/terrain_water.py"]
  PY_SPEC --> TERRAIN
  MESH_UTILS --> ARCH["blender/architecture.py"]
  FLOOR_PLAN --> ARCH
  CONFIG --> ARCH
  MESH_UTILS --> INT["blender/interiors.py"]
  CONFIG --> INT
  MESH_UTILS --> COURT["blender/courtyard_bridge.py"]
  TERRAIN --> COURT
  PY_SPEC --> COURT
  MESH_UTILS --> TREE["blender/treehouse_forest.py"]
  TERRAIN --> TREE
  PY_SPEC --> TREE
  ARCH --> BUILD["blender/build_scene.py"]
  INT --> BUILD
  COURT --> BUILD
  TREE --> BUILD
  TERRAIN --> BUILD
  MATERIALS --> BUILD
  LIGHT --> BUILD
  CONFIG --> STILLS["blender/render_stills.py"]
  MATERIALS --> STILLS
  LIGHT --> STILLS
  CONFIG --> VIDEO["blender/render_video.py"]
  MATERIALS --> VIDEO
  LIGHT --> VIDEO
```

### 2.2 Web 前端子系统依赖图（严守单向 DAG，UI 与 3D 引擎解耦）

```mermaid
flowchart TD
  SSOT["shared/scene_spec.json"] --> CONTRACT["web/src/config/sceneContract.js (No Three/DOM)"]
  CONTRACT --> PRESETS["web/src/config/presets.js (No Three/DOM)"]
  CONTRACT --> FLOOR_PLAN_WEB["web/src/config/floorPlan.js (No Three/DOM)"]
  PRESETS --> STORE["web/src/state/viewerStore.js (No Three/DOM)"]
  FLOOR_PLAN_WEB --> STORE

  CONTRACT --> MAT["web/src/scene/materialEffects.js"]
  CONTRACT --> LOADER["web/src/scene/sceneLoader.js"]
  BATCHER["web/src/scene/staticBatcher.js"] --> LOADER

  PROC_TEX["web/src/scene/proceduralTextures.js"] --> ATMO["web/src/world/atmosphereParticles.js"]
  CONTRACT --> ATMO
  PRESETS --> ATMO
  ATMO --> ENV["web/src/world/environmentSystem.js"]
  PRESETS --> ENV
  CONTRACT --> LIVING["web/src/world/livingWorld.js"]
  PRESETS --> LIVING
  CONTRACT --> DOOR["web/src/world/doorSystem.js"]
  PRESETS --> WALK["web/src/physics/walkController.js"]
  PRESETS --> AUDIO["web/src/audio/spatialAudio.js"]

  STORE --> MAIN["web/src/main.js (Composition Root)"]
  CONTRACT --> MAIN
  PRESETS --> MAIN
  FLOOR_PLAN_WEB --> MAIN
  RENDERER["web/src/engine/rendererContext.js"] --> MAIN
  PROMO["web/src/engine/promoBridge.js"] --> MAIN
  MAT --> MAIN
  LOADER --> MAIN
  ENV --> MAIN
  LIVING --> MAIN
  WALK --> MAIN
  DOOR --> MAIN
  AUDIO --> MAIN
  FLOOR_PLAN_WEB --> PLAN_VIEW["web/src/ui/planView.js (No Three)"]
  PLAN_VIEW --> HUD["web/src/ui/hudController.js (No Three)"]
  WALK_INPUT["web/src/ui/walkInput.js (No Three)"] --> HUD
  HUD --> MAIN
```

---

## 3. 状态所有权地图（State Ownership Map）

| 状态域 | 权威拥有者（Single Owner） | 读写方式 | 禁止事项 |
| :--- | :--- | :--- | :--- |
| 应用 UI/漫游/平面图状态（`navMode`, `orbitTool`, `season`, `weather`, `timeOfDay`, `estateStyle`, `bookmark`, `planLevel`, `selectedRoomId`, `visibility`, `clayMode`, `audioEnabled`, `autoOrbit`, `loading`, `statusMessage`） | `web/src/state/viewerStore.js` | 通过 Store 命令（含 `setPlanLevel`, `selectRoom`）更新，订阅者被动响应 | 禁止从 DOM `.checked` / `aria-*` 反推业务状态 |
| 漫步指针拖拽转向、多指 ID 与模拟摇杆向量（`moveKeys.analog`） | `web/src/ui/walkInput.js` | 通过 `setActive` 启停并将归一化矢量写入共享 `moveKeys.analog` | 禁止由其他模块覆写 `joyPointerId` 或 `lookPointerId` |
| 门开关进度、包围盒与悬停门 | `web/src/world/doorSystem.js` | `toggleDoor`, `update`, `raycastHover`, `resolvePlayerBoxCollisions` | 禁止外部直接修改 `door.progress` |
| 玩家碰撞体、速度与荡秋千状态 | `web/src/physics/walkController.js` | `placePlayerAt`, `toggleSwingRide`, `update` | 禁止外部直接改写 `playerCollider` |
| 巡湖视角角度与活态动画实体 | `web/src/world/livingWorld.js` | `setBoatCruiseActive`, `setEntities`, `update` | 禁止渲染层外直接驱动动画骨骼 |
| 光影与 HDRI 缓存 | `web/src/world/environmentSystem.js` | `applyMood`, `update` | 禁止从全局读 `activeMood` 或直接触发 `refreshShadows` |
| 氛围粒子系统（星空/萤火/飞雪/炊烟/热泉） | `web/src/world/atmosphereParticles.js` | `setMood`, `update` | 禁止散落于环境灯光控制代码内 |
| 材质原始备份、白模切换、水面滚动 | `web/src/scene/materialEffects.js` | `registerMeshMaterial`, `setClayMode`, `applyMoodMaterials` | 禁止读取 DOM 复选框判断白模状态 |
| Web Audio 上下文与混音通道 | `web/src/audio/spatialAudio.js` | `setEnabled`, `update(camPos, elapsed, activeMood)` | 禁止在帧循环中分配临时向量 |

---

## 4. 跨端 glTF 契约（Blender Export ↔ Three.js Runtime）

1. **集合分桶**：Blender 中每个对象通过 `link_obj()` 写入 `obj["collection"]`，导出为 glTF `extras.collection`（Three.js `userData.collection`）。
2. **2F 家具归桶特例**：`Interior_Furniture` 集合中世界包围盒 `min.y > 3.7` 的网格在 Three.js 端归入 `Second_Floor` 桶，以配合二层剖切隐藏。
3. **无渲染仅碰撞网格**：位于 `Colliders_Walkable` 或携带 `userData.collider_only === true` 的对象在 Web 端设为不可见并送入 `Octree` 碰撞世界，且跳过静态批合并。
4. **交互门契约**：携带 `userData.interactive_door`（`"swing"` 或 `"slide"`）以及 `door_open_deg`、`door_slide`（Blender 坐标系，Web 端以 `blenderToThree` 映射）、`door_label`；`Door_Living_Slider` 初始处于打开态。
5. **动态节点名**：`Swing_Pivot`（秋千枢轴）、`Lake_Boat_Root`（湖面小舟）、`Water_Natural`（外围大湖替换为 `Three.Water`）、`Fireplace_Flame*` / `FirePit_Flame*`（火焰脉动）。

---

## 5. 多 Agent 并行开发边界指南

- 新增建筑尺寸或地标坐标：只需更新 `shared/scene_spec.json`（Python 与 Web 端自动同步）。
- 修改前端光影预设或机位书签：只需修改 `web/src/config/presets.js`（并同步 `web/index.html` 的按钮节点，CI 自动校验一致性）。
- 修改物理漫游 / 门交互 / 音频 / HUD 样式：各模块封装在独立目录下，接口稳定、互不侵入。
- 提交前必须运行 `./scripts/verify_all.sh`（如涉及 Blender 几何/材质改动，附加 `--with-blender`）。
