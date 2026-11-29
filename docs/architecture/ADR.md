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
