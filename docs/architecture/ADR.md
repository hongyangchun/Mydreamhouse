# 架构决策记录 (ADR)

## ADR-001：采用 `shared/scene_spec.json` 作为跨端唯一权威数据源（SSOT）

- **背景**：项目此前在 `blender/config.py`、`blender/generate_blueprint.py`、`blender/terrain_water.py`、`blender/courtyard_bridge.py` 与 `web/src/main.js` 中分别硬编码了标高、地标坐标、集合名称、人工湖曲线公式与 glTF `userData` 键名，且存在已废弃的 v8 残留项（如 `Pit_Step_`、`HerbTuft`）。
- **决策**：建立纯 JSON 文件 `shared/scene_spec.json` 存储全部跨端共享规范，Python 侧由 `blender/scene_spec.py` 读取，Web 侧由 `web/src/config/sceneContract.js` 导入，坐标统一以 Blender 右手 Z-up 为基准并在 Web 边界通过 `blenderToThree()` 转换。
- **后果**：修改地标、标高、集合或 glTF 契约只需改动单一逻辑位置，并通过静态护栏脚本与单测自动化校验两端一致性。

---

## ADR-002：分离纯 Python 领域层与 Blender 运行时层

- **背景**：`blender/config.py` 无条件 `import bpy`，导致纯 Python 脚本（如 `generate_blueprint.py`、`fetch_assets.py`）与普通 `python3` 单元测试无法复用任何常量或几何数学公式，只能各自复制一份常量与公式。
- **决策**：新建零 Blender 依赖的 `blender/scene_spec.py` 承载路径解析、高程/地标/集合常量与纯数学函数（`smoothstep`、`natural_shore_y`、`art_lake_wobble`、`art_lake_point`、`blender_to_three`）；`blender/config.py` 重导出上述常量并专注 `bpy` 运行时配置。
- **后果**：可在标准 `python3` 环境下直接对建筑规范、坐标转换、水体数学与 SVG 施工图生成进行快速单元测试。

---

## ADR-003：Web 前端解耦为单向分层深模块与集中式 `ViewerStore`

- **背景**：原 `web/src/main.js`（1,651 行）将渲染上下文、HDRI/四季氛围、实体动画、物理碰撞、交互门、GLB 加载批合并、空间音频、DOM 操作与全局可变状态全部混杂在同一作用域中，存在直接读取 DOM 复选框（`swClay.checked`）决定渲染逻辑等隐式耦合。
- **决策**：拆分为 `config/`、`state/`、`engine/`、`scene/`、`world/`、`physics/`、`audio/`、`ui/` 与组合根 `main.js`，状态统一收口于纯 JS 的 `viewerStore.js`，严禁渲染/材质层反向读取 DOM。
- **后果**：状态流向清晰可测，UI 层不依赖 Three.js，核心逻辑可在 Node 测试环境中独立验证，适合多 Agent 并行开发。

---

## ADR-004：资产清单路径可移植化与环境注入

- **背景**：`assets/textures/manifest.json` 内记录了本地绝对路径（如 `/Users/.../assets/textures/...`），一旦切换到隔离 Git worktree 或其他开发者机器/CI 环境，`blender/materials.py` 会因找不到贴图而静默退化为纯色材质。
- **决策**：`fetch_assets.py` 写入相对 `ASSETS_DIR` 的路径；`scene_spec.resolve_asset_path()` 同时兼容相对路径与旧绝对路径回退，并支持 `MYDREAMHOUSE_ASSETS_DIR` 环境变量覆盖资产根目录。
- **后果**：无需复制数百 MB 贴图/HDRI 文件即可在任意隔离 worktree 中完整复现带贴图的 Blender 构建。

---

## ADR-005：渲染热循环零分配与实体材质复用

- **背景**：原 `SpatialAudioEngine.update()` 每帧创建 5 个 `THREE.Vector3`，`spawnKoiSchools()` 为 8 条锦鲤重复创建 8 个材质实例。
- **决策**：在音频与物理控制器内部预分配并复用 `Vector3`/`Box3` 暂存对象，锦鲤鱼群按颜色复用共享材质。
- **后果**：降低渲染帧循环 GC 压力，保持稳定 60 FPS。

---

## ADR-006：自动化架构防回归护栏与 CI

- **背景**：规范若只停留在文档中，后续迭代或 Agent 并行修改极易重新引入循环依赖、文件膨胀、未注册契约或死代码。
- **决策**：新增 `scripts/check_architecture.py`（Python AST 检查循环依赖、`bpy` 隔离、重复函数与未用导入）、`scripts/check_web_architecture.mjs`（ESM 依赖边界、单文件行数上限、HTML↔JS 契约一致性、HDRI 资产存在性）、`scripts/verify_all.sh` 与 `.github/workflows/ci.yml`。
- **后果**：核心架构约束变为机器可执行门禁。

---

## ADR-007：视频管线镜头规范与 BMesh 基础原语收口

- **背景**：`render_video.py` 与 `assemble_video.py` 各自硬编码同一组视频帧数/淡入淡出时长，且建筑/庭院/树屋构建代码中存在 14 处重复 `bmesh.ops.create_cube` 变换样板及长达 237~453 行的巨型生成函数。
- **决策**：将 `VIDEO_FPS`、`VIDEO_SHOTS`、`VIDEO_CLIPS` 与 `compute_crossfade_offsets` 收口至纯 Python 的 `blender/scene_spec.py`；在 `mesh_utils.py` 新增权威原语 `append_bm_box`；拆分 `build_blueprint_svg` 与 `build_terrain_and_water`；在 `check_architecture.py` 固化函数上限（`<= 220` 行）、纹理槽位与视频相机静态交叉检查。
- **后果**：新增或调整视频镜头只需修改单处 `VIDEO_SHOTS`/`VIDEO_CLIPS`；单函数复杂度可被 CI 自动拦截。

---

## ADR-008：Web 氛围粒子解耦、相机控制收口与构建产物分包

- **背景**：`environmentSystem.js`（306 行）混杂了 HDRI/主光与 5 类氛围粒子；`main.js` 仍手写 `lookEuler`、相机插值与重复集合显隐；Vite 默认将 Three.js 核心打入单个 681 kB 包触发 >500 kB 告警；`walkController` / `materialEffects` / `spatialAudio` 尚缺单元测试。
- **决策**：拆分 `web/src/world/atmosphereParticles.js` 专注星空/萤火/降雪/炊烟/热泉；将相机动画/视角旋转/PointerLock 收口至 `rendererContext.js`；将 `manualChunks` 切分为 `three-core` / `three-engine` / `three-addons` 并为 `materialEffects` / `spatialAudio` 引入可选依赖注入参数以支持 Node 单测；将 `check_web_architecture.mjs` 模块上限收紧至 320 行并禁止 `main.js` 使用 `querySelector`/`All`。
- **后果**：前后端模块粒度、依赖方向与构建产物体积全部纳入硬守卫门禁。

---

## ADR-009：户型数据全量收口为 `shared/scene_spec.json` `floorPlan` SSOT（含 Blender 与快照等价证明）

- **背景**：全屋 32 樘墙、开口、19 扇互动门与 27 个房间空间此前分别散落硬编码于 `blender/architecture.py`、`blender/generate_blueprint.py` 与文字面积表中，且已出现多处面积漂移与图纸门扇方向不一致；Web 端施工图也仅为静态图片，无法按房间点击飞览。
- **决策**：在 `shared/scene_spec.json` 新增 `floorPlan` 节统一定义 `levels`、`wallKinds`、`doorLeaves`、`walls`、`doors`、`rooms`；新增纯 Python 领域层 `blender/floor_plan.py` 负责几何推导（`wall_solid_segments`、`opening_world_rect`、`polygon_area`、`door_swing_arc` 等）与结构自校验 `validate_floor_plan()`（含 18 扇非 `standalone` 门与墙体开口重合检验）；`blender/architecture.py`、`blender/generate_blueprint.py` 与 Web `web/src/config/floorPlan.js` + `web/src/ui/planView.js` 全部改由 `floorPlan` 单一来源驱动；抽离 `web/src/engine/promoBridge.js` 保持 `main.js` 低于 320 行上限，并以重构前采集的 `tests/python/baselines/scene_objects.sha` + `scripts/verify_scene_snapshot.py` 证明重构前后 2,533 个 Blender 对象逐对象零差异。
- **后果**：改墙即三端（3D 建模、CAD 施工图、Web 可交互平面图）同步，面积一律经鞋带公式实时计算，`check_architecture.py` 静态拦截任何硬编码 `m²` 字面量与 `floorPlan` 校验违规，且不破坏已导出 `dream_house.glb`。

---

## ADR-010：抽离漫游输入控制 `ui/walkInput.js` 并支持多指隔离触屏摇杆

- **背景**：第一人称漫步模式此前将画布拖拽环顾与鼠标锁定逻辑直接内嵌在 `web/src/ui/hudController.js`（308 行，已逼近 320 行上限），且触屏设备（`pointer: coarse`）缺少移动输入手段。
- **决策**：抽出 `web/src/ui/walkInput.js` 统一管理漫步态指针输入，并在 `(pointer: coarse)` 设备上启用左下角虚拟摇杆（通过独立 `lookPointerId` 与 `joyPointerId` 实现左手推杆与右手转向互不干扰）；`computeDeflection(dx, dy, radius)` 实行单位圆裁剪、0.12 死区与 Y 取反，通过 `moveKeys.analog` 注入 `walkController.js` 实现比例变速，桌面端保持零摇杆 DOM 与逐字节一致的鼠标锁定/键盘行为。
- **后果**：平板/手机用户可在漫步模式自由行走并同时环顾、开关门，`hudController.js` 维持在 320 行护栏内且核心输入计算可在 Node 中直接单元测试。
