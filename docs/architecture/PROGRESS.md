# 架构治理进度与清单 (PROGRESS)

> 分支：`refactor/architecture-governance` | 基准提交：`22cc8e2` | Worktree：`/Users/hongyangchun/Codebase/Mydreamhouse-arch-governance`

## 1. 现状诊断：重复实现、技术方案与规范偏离清单

### 1.1 重复实现清单
1. **跨脚本 `PROJECT_DIR` / `sys.path` 引导重复**：`build_scene.py`、`materials.py`、`lighting_cameras.py`、`generate_blueprint.py`、`fetch_assets.py`、`render_stills.py`、`render_video.py`、`assemble_video.py`、`gen_foliage_textures.py` 共 9 个文件各自重复拼接根目录与子目录路径。
2. **`set_collection_render_visible` 重复定义**：在 `render_stills.py` 与 `render_video.py` 中各自完整实现同一函数。
3. **`smoothstep` 与地形/水体曲线公式重复**：`_smoothstep`、天然湖岸线 `shore_y = -16.4 + 1.3*sin(0.085x) + 0.6*cos(0.21x)`、人工湖 `wobble = 1 + 0.1*sin(3a+0.6) + 0.06*cos(5a)` 在 `terrain_water.py`、`courtyard_bridge.py`、`generate_blueprint.py` 中分散重复多达 7 处。
4. **Box UV 投影逻辑重复**：`mesh_utils.apply_box_uv()` 与 `treehouse_forest._finalize_tree_mesh()` 各自实现完全相同的三向 Box UV 算法。
5. **ClayOverride 材质构造重复**：`materials.build_materials()` 与 `materials.apply_clay_override()` 重复创建 `ClayOverride` 节点图。
6. **纹理 RGBA MULTIPLY 着色连线重复**：`materials.make_textured_mat()` 与 `materials.make_foliage_card_mat()` 重复构建 `ShaderNodeMix`。
7. **门/斜坡碰撞体设置样板重复**：`architecture.py`、`courtyard_bridge.py` 多处重复设置 `collection="Colliders_Walkable"` + `obj["collider_only"] = True`。
8. **跨端建筑常量与地标坐标重复**：`config.py`、`generate_blueprint.py`、`lighting_cameras.py` 与 `web/src/main.js` 各自硬编码同一组坐标与高程。
9. **CSS 玻璃面板与激活按钮样式重复**：`web/src/style.css` 中 5 处玻璃卡片样式与 3 套按钮激活态重复声明。

### 1.2 现有技术方案清单
- **3D 建模与离线渲染**：Python 3 + Blender 5.3.0 (`bpy`, `bmesh`, `mathutils`, Cycles CPU + OIDN / EEVEE Next, `numpy`)
- **矢量工程图**：纯 Python SVG 拼接 (`generate_blueprint.py`) + 无头 Chrome / `qlmanage` 栅格化
- **视频后期**：FFmpeg (`assemble_video.py`)
- **Web 前端**：Vite 6 + Vanilla ESM + Three.js 0.174 (`EffectComposer`, `UnrealBloomPass`, `OrbitControls`, `PointerLockControls`, `DRACOLoader`, `Octree`, `Capsule`, `Water`) + Web Audio API + 原生 HTML `<dialog>` / `<input type="checkbox" switch>` + `input-switch-polyfill`
- **托管平台**：Cloudflare Workers Static Assets (`web/wrangler.jsonc`)

### 1.3 规范偏离与隐患清单
- **零测试、零 Lint、零 CI**：治理前仓库没有任何单元测试、架构检查或 CI 工作流。
- **巨型单体文件**：`web/src/main.js` 1,651 行承载全部子系统；`architecture.build_architecture()` 568 行；`courtyard_bridge.build_courtyard_and_bridge()` 382 行。
- **绝对路径硬编码缺陷**：`assets/textures/manifest.json` 绑定绝对路径，导致隔离 worktree 或跨机运行丢失 PBR 贴图。
- **状态所有权混乱与隐式 DOM 耦合**：`applySnowRoofAndGroundTint()` 直接读 `swClay.checked`；多处状态散落顶层 `let` 与 DOM `aria-*`。
- **过时遗留与死代码**：`main.js` 含已废弃的 `Pit_Step_`、`HerbTuft`、`[v6 Perf]`、注释“12 Bookmarks”（实际 13 个）；Python 模块含未用 `import bpy`、`roof_slate`/`roof_ridge`/`glass`/`dx_in`/`res` 等死变量。
- **热路径 GC 抖动**：`SpatialAudioEngine.update()` 每帧 `new THREE.Vector3()` 5 次。
- **文档漂移**：`README.md` 仍残留“下沉围炉客厅”旧版本描述。

---

## 2. 优化任务池（执行批次追踪）

| 批次 | 内容 | 状态 | Commit |
| :--- | :--- | :--- | :--- |
| Batch 1 | 隔离 worktree、`shared/scene_spec.json` SSOT、架构/ADR/进度文档、Python 基线测试 | `done` | Batch 1 |
| Batch 2 | 纯 Python 领域层 `blender/scene_spec.py` + `config`/`mesh_utils`/`materials`/`fetch_assets` 基础设施归一 | `done` | Batch 2 |
| Batch 3 | `architecture`/`interiors`/`terrain_water`/`courtyard_bridge`/`treehouse_forest`/`generate_blueprint` 解耦与 Blender 5.3 验证 | `done` | Batch 3 |
| Batch 4 | `web/src/` 分层深模块重构（`config`/`state`/`engine`/`scene`/`world`/`physics`/`audio`/`ui`/`main`）+ 前端单测 | `done` | Batch 4 |
| Batch 5 | `web/src/style.css` 设计系统归一、`web/index.html` 契约对齐、`README.md` 同步 | `done` | Batch 5 |
| Batch 6 | Python AST & Web 边界自动化守卫、`verify_all.sh`、GitHub Actions CI 与最终复审 | `done` | Batch 6 |
| Batch 7 | 视频镜头 SSOT 归一、`append_bm_box` 原语与 `generate_blueprint`/`terrain_water` 拆分 | `done` | Batch 7 |
| Batch 8 | Web 粒子系统解耦、可见性同步统一、Vite 分块优化与核心测试补全 | `done` | Batch 8 |
| Batch 9 | 收紧 Python/Web 架构守卫阈值、更新 ADR/进度与全量收官验证 | `done` | Batch 9 |
| Batch 10 | 抽出 `ui/walkInput.js`，新增多指隔离触屏漫步摇杆与 `walkController` 比例移动 | `done` | Batch 10 |
| Batch 11 | `floorPlan` 全量 SSOT（含 Blender 建筑/19 门、快照零差异证明、CAD 施工图推导、Web 可点击平面图） | `done` | Batch 11 |

---

## 3. 待确认事项（需产品/人工决策）

1. **大体积二进制资产是否随分支重新导出并提交**：`assets/dream_house.blend` (2.6 MB)、`web/public/models/dream_house.glb` (7.1 MB)、`renders/dream_house_showcase.mp4`、`renders/stills/*.png` 等已提交二进制文件暂不在本重构分支中盲目覆盖，改为通过 `scripts/verify_blender_scene.py` 内存态验证完整构建。如需重导出并更新线上模型，可在合并前运行 `build_scene.py`、`generate_blueprint.py` 与 `wrangler deploy`。
2. **是否需要迁移前端至 TypeScript**：当前在不引入额外构建复杂度下通过 ESM 分层 + JSDoc + 自动化边界守卫 + `node:test` 实现强约束；是否引入 `tsc --noEmit` 可在后续演进中决定。
3. **HTML 控件列表是否由 JS 模板动态渲染**：当前保留 `web/index.html` 语义化静态标记以支持首屏零 JS 闪烁，并通过 `check_web_architecture.mjs` 强制保证 HTML 与 `presets.js` 100% 同步。
4. **大文件 Git LFS 管理**：`renders/` 下静态渲染与视频文件建议后续评估是否迁入 Git LFS 或对象存储。
5. **Cloudflare Workers 生产部署发布**：`web/dist` 构建验证在本分支完成，生产发布 (`wrangler deploy`) 需在用户确认合并至 `main` 后执行。

---

## 4. 批次执行日志

- **Batch 1**：创建隔离 worktree `/Users/hongyangchun/Codebase/Mydreamhouse-arch-governance`（分支 `refactor/architecture-governance`），建立 `shared/scene_spec.json`、`ARCHITECTURE.md`、`ADR.md`、`PROGRESS.md` 与 `tests/python/test_scene_spec.py`（4 个单元测试通过）。
- **Batch 2**：提取纯 Python 领域层 `blender/scene_spec.py`，统一 `config.py`、`mesh_utils.py`、`materials.py`、`fetch_assets.py`、`gen_foliage_textures.py`、`build_scene.py`、`lighting_cameras.py`、`render_stills.py`、`render_video.py`、`assemble_video.py`，消除重复 `set_collection_render_visible`、重复着色器连线、重复路径引导并实现 `manifest.json` 可移植路径解析（8 个单元测试通过）。
- **Batch 3**：重构 `terrain_water.py`、`courtyard_bridge.py`、`architecture.py`、`interiors.py`、`treehouse_forest.py` 与 `generate_blueprint.py`，消除 7 处重复岸线/湖泊数学、重复 Box UV、死变量与巨型构建函数，并将蓝图数据彻底接入 `scene_spec` SSOT；新增 `test_blueprint.py`（9 项 Python 单测通过）与 `scripts/verify_blender_scene.py`（Blender 5.3.0 无头全量验证：14 集合 / 2464 对象 / 18 扇交互门 / 13 碰撞体 / 77 材质）。
- **Batch 4**：将 1,651 行巨型单体 `web/src/main.js` 拆解为 14 个单向分层深模块（`config/sceneContract.js`、`config/presets.js`、`state/viewerStore.js`、`engine/rendererContext.js`、`scene/{proceduralTextures,materialEffects,staticBatcher,sceneLoader}.js`、`world/{environmentSystem,livingWorld,doorSystem}.js`、`physics/walkController.js`、`audio/spatialAudio.js`、`ui/hudController.js`）与精简组合根 `main.js`（~200 行）；消除热循环 `Vector3` GC 分配、共享锦鲤材质、移除过时 `Pit_Step_`/`HerbTuft`/`[v6 Perf]` 并新增 5 套前端单元测试（9 项全通过，Vite 生产构建通过）。
- **Batch 5**：重构 `web/src/style.css`（提取全套 `:root` Design Tokens、合并 5 处重复玻璃拟态卡片与 3 套激活态按钮样式、补全 `prefers-reduced-motion` 与 `:focus-visible` 规则）并同步更新 `README.md`（修正过时“下沉围炉客厅”表述并补充新目录与验证命令）。
- **Batch 6**：建立 Python AST 架构守卫 `scripts/check_architecture.py`、Web 边界与契约守卫 `scripts/check_web_architecture.mjs`、一键验证脚本 `scripts/verify_all.sh` 及 `.github/workflows/ci.yml`，同步修正 `ARCHITECTURE.md` 依赖图，并通过全部自动化检查与 Blender 5.3.0 无头全量验证。
- **Batch 7**：将视频镜头列表/帧率/淡入淡出偏移收口到 `blender/scene_spec.py` (`VIDEO_FPS`、`VIDEO_SHOTS`、`VIDEO_CLIPS`、`compute_crossfade_offsets`) 并由 `render_video.py` 与 `assemble_video.py` 共用；新增 `mesh_utils.append_bm_box` 消除 14+ 处 `bmesh.ops.create_cube` 样板；拆分 `terrain_water.build_terrain_and_water` 与 `generate_blueprint.build_blueprint_svg` 为单职责辅助函数；清理旧版本注释并新增 `tests/python/test_video_pipeline.py`。
- **Batch 8**：将 `environmentSystem.js` 内的星空/萤火/降雪/炊烟/温泉蒸汽拆入 `web/src/world/atmosphereParticles.js`；将巡湖航拍参数与小舟基准高度接入 `BOAT_CRUISE_CONFIG` / `LANDMARKS.lakeBoat`；将相机平滑飞渡/第一人称视角旋转/PointerLock 收口至 `rendererContext.js`，并以 `applySceneVisibility()` 统一 `main.js` 可见性与阴影刷新；为 `materialEffects.js`、`spatialAudio.js`、`walkController.js` 补齐测试，并在 `vite.config.js` 增加 `manualChunks` 消除构建超大包告警。
- **Batch 9**：将 `scripts/check_architecture.py` 增强为单函数 `<= 220` 行硬上限、`append_bm_box`/`compute_crossfade_offsets` 唯一定义检查，以及 `materials.py` 贴图槽位与 `VIDEO_SHOTS` 相机名的跨模块 AST 校验；将 `scripts/check_web_architecture.mjs` 模块上限收紧至 320 行并禁止 `main.js` 直接调用 `document.querySelector/All`；补充 ADR-007/ADR-008 并通过全部收官验证。
- **Batch 10**：抽出 `web/src/ui/walkInput.js` 独立托管第一人称指针输入与触屏虚拟摇杆（`pointer: coarse` 显隐、多指 `pointerId` 隔离、`computeDeflection` 0.12 死区与单位圆裁剪），为 `walkController.js` 增加 `moveKeys.analog` 比例推进并补全 `walkInput.test.js` / `walkController.test.js` 单元测试。
- **Batch 11**：在 `shared/scene_spec.json` 建立 `floorPlan` SSOT（2 楼层、32 樘墙、19 扇交互门、27 个房间），新建纯 Python `blender/floor_plan.py` 统一服务 `architecture.py` 与 `generate_blueprint.py`；先于重构采集 `tests/python/baselines/scene_objects.sha` 并在重构后通过 `scripts/verify_scene_snapshot.py` 证明 2,533 个 Blender 对象零差异；在 `check_architecture.py` 加入 `validate_floor_plan()` 与 `m²` 字面量防线；Web 端新建 `config/floorPlan.js`、`ui/planView.js` 与 `engine/promoBridge.js`，在「视角」弹层实现一/二层切换及点击房间飞览（ADR-009/010）。

---

## 5. 治理前后核心指标对比

| 维度 | 治理前基线 (`22cc8e2`) | 第 2 轮收敛后状态 (`refactor/architecture-governance`) |
| :--- | :--- | :--- |
| 跨端权威数据源 | 分散在 5+ 个 Py/JS 文件硬编码，含 v8 废弃残留 | 唯一 `shared/scene_spec.json` + Python/JS 双端投影 + 视频镜头/巡湖参数 SSOT |
| Python 模块与函数复杂度 | 最长函数 568 行（`architecture`/`courtyard`/`blueprint`/`terrain`），大量重复盒体变换 | 17 个 Python 文件、0 循环依赖、最长函数 181 行（守卫上限 220 行） |
| 前端入口与模块划分 | `web/src/main.js` 1,651 行单文件巨型单体 | 213 行组合根 + 15 个单向分层深模块（共 16 文件、最长 248 行、守卫上限 320 行） |
| Vite 生产打包体积 | 单体主包 > 680 kB，触发超大 chunk 告警 | `index` 43.63 kB + `three-addons` 109.26 kB + `three-core` 211.29 kB + `three-engine` 322.08 kB（0 告警） |
| 循环依赖与跨层访问 | 未受控；`applySnowRoofAndGroundTint` 隐式读取 DOM | **0 循环依赖**；`ui/` 禁 `three`，`config/`/`state/` 禁 `three` & DOM，`main.js` 禁 `querySelector` |
| 状态所有权 | 多处全局 `let` 与 DOM 属性混杂 | 唯一权威 `viewerStore.js` 状态机 + 订阅同步 |
| 重复实现 & 死代码 | 多组重复逻辑 + 5 处死变量 + 14 处 BMesh 盒体样板 + 过时 v2~v7 注释 | 全部收敛为权威单实现并删除被替代旧逻辑 |
| 自动化测试与验证覆盖 | 0 测试、0 CI | 13 项 Python 单测 + 12 项 Node/Three.js 单测 + Blender 5.3.0 全量校验 + CI |

---

## 6. 验收标准逐项核对

- [x] **每种核心业务概念拥有明确的权威实现**：标高/地标/集合/契约归口 `shared/scene_spec.json`；水体公式与视频镜头表归口 `scene_spec.py`；视图状态归口 `viewerStore.js`。
- [x] **每个核心模块拥有清晰的职责和公开接口**：Blender 与 Web 均有明确分层边界、低扇出导出函数与状态所有权地图。
- [x] **同一语义不存在未经说明的多套实现**：消除重复 `set_collection_render_visible`、重复水体/岸线公式、重复 Box UV、重复 `bmesh.ops.create_cube`、重复视频时序、重复 `ClayOverride` 与重复 CSS 面板样式。
- [x] **核心模块间不存在未经批准的循环依赖**：`check_architecture.py`（17 个 Python 模块）与 `check_web_architecture.mjs`（16 个 ESM 模块）静态校验均为 0 循环依赖。
- [x] **业务逻辑与 UI、存储、框架和外部服务合理解耦**：纯 Python 领域层与 `bpy` 解耦；纯 JS `config/`/`state/` 与 `three`/DOM 解耦；`ui/hudController.js` 与 `three` 解耦。
- [x] **新增功能可以在明确的模块边界内完成**：多 Agent 可按 `config` / `state` / `scene` / `world` / `physics` / `audio` / `ui` 及 Blender 分区独立并行开发。
- [x] **已确定的关键架构规范具备自动化防回归检查**：`scripts/verify_all.sh` 与 `.github/workflows/ci.yml` 强制门禁。
- [x] **所有现有功能、数据兼容性和对外契约得到保留**：14 个 Blender 集合、2,464 个对象、18 扇交互门、13 个碰撞体、77 个材质、13 个机位、5 种光影 HDRI 预设及 `vite build` 静态产出完全保持等价。
