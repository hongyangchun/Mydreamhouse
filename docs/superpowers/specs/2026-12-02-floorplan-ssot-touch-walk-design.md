# 设计：户型数据全量 SSOT（含 Blender）+ 触屏摇杆漫游

> 日期：2026-12-02 · 状态：已实施 · 涉及：`shared/scene_spec.json`、`blender/`、`web/`

## 1. 意图与动机

两件独立的事，一份文档，分两个实施计划：

**A. 户型数据收口为唯一权威来源。** 今天墙体 / 开口 / 互动门 / 房间面积在仓库里有三份互不同步的副本：
`blender/architecture.py` 用「沿墙距离 `u0/u1`」定义 32 樘墙的开口和 19 樘互动门；
`blender/generate_blueprint.py` 一层把手算后的世界坐标再写一遍（L207–295），二层房间面积是手填字符串（L350–364），面积表总数也是手填（L488–495）。
副本已经漂移：一层手填「一层室内总面积 `318.4 m²`」既不等于 15 间室内房标签之和 `320.3 m²`（含室外风雨回廊则为 `349.9 m²`），其中健身区矩形 5.6 × 5.7 = `31.9 m²` 却手填 `30.8 m²`；二层更为明显——6 间室内房标签之和仅 `118.7 m²`，面积表却手填 `150.2 m²`（差了 `31.5 m²`）。
目标：spec 成为 Blender 构建、施工图 SVG、Web 互动平面图三个消费者的**唯一**数据源；面积一律计算得出；任何一处改墙，三处同步。

**B. 触屏摇杆。** 漫游模式在 iPad / 手机上目前只能拖拽转头、不能移动（没有键盘，也没有摇杆）。目标：触屏设备在漫步模式出现左下虚拟摇杆，推杆幅度决定速度；桌面端行为不变。

**实施顺序（我的决定，可调）**：先 B 后 A。B 半天、零 Blender 风险、可独立上线；A 需要 Blender 无头校验，周期 2–3 天。

## 2. 目标 / 非目标 / 反目标

### A
- 目标
  - `shared/scene_spec.json` 新增 `floorPlan` 节，承载墙体、开口、互动门、房间。
  - `architecture.py` 的墙与互动门改为遍历 spec；重构前后 Blender 场景**逐对象几何等价**（有机器可验的证明）。
  - `generate_blueprint.py` 一/二层平面与面积表完全由 spec 推导，源码中不再出现坐标字面量和 `m²` 字面量。
  - Web 端「视角」弹层新增可点击户型平面图（1F/2F 切换），点房间 → 相机飞至该房间（自动切到对应剖切阶段）。
  - spec 自校验：门必须落在同层墙体的开口里（显式豁免除外）、房间多边形合法、标签点在多边形内。
- 非目标
  - 家具 / 固定设施（壁炉、书柜、楼梯、锦鲤池、露台甲板）的坐标仍留在代码里——它们是「相对墙的摆放」，不是墙的定义。
  - 树屋几何仍由 `treehouse_forest.py` 拥有；面积表「树屋」一行暂保留字面量，总计 = 计算值 + 该字面量。
  - 不重导 GLB（几何等价 ⇒ 现有 `dream_house.glb` 不变）。
  - 房间面积按**轴线**（墙体中心线）计算，不做内表面净面积偏移。
  - 不改 `interiors.py` / `courtyard_bridge.py`。
- 反目标
  - Blender 场景任何对象的几何、材质槽、自定义属性发生变化。
  - 施工图五联版式、配色体系、字体、图签被重做（只换数据来源，不做视觉重设计）。
  - 为了过守卫而在 `generate_blueprint.py` 里留任何手填面积。

### B
- 目标
  - `(pointer: coarse)` 为真的设备：漫步模式显示虚拟摇杆；拖动摇杆 = 相机坐标系下移动，速度 ∝ 推杆幅度（含死区）。
  - 画布拖拽转向、点门开关沿用现有逻辑；触屏不再尝试 `requestPointerLock`。
  - 触屏专属提示文案；摇杆与底部提示条不重叠。
- 非目标：跳跃键、陀螺仪转向、底栏 / 弹层的移动端布局重排、触觉反馈。
- 反目标：桌面端任何可感知变化（不出现摇杆 DOM、鼠标锁定路径与键盘行为逐字节不变）。

## 3. 约束（来自仓库现有守卫，均已核对）

| 约束 | 来源 | 对设计的影响 |
|---|---|---|
| Web 单模块 ≤ 320 行 | `scripts/check_web_architecture.mjs` | `hudController.js` 现 308 行 → 漫游指针逻辑必须抽出；**`main.js` 现 318 行**（仅剩 2 行余量）→ 顺手抽离 `window.__PROMO__` 到 `engine/promoBridge.js`，并将房间状态切换收敛进 `viewerStore.selectRoom` |
| `ui/` 禁 `three`；`config/` `state/` 禁 `three` 与 DOM；`world/physics/audio/scene` 禁查 DOM | 同上 | 平面图几何放 `config/`（纯函数），SVG 拼装与事件放 `ui/`；`popViews.hidePopover()` 留在 `hudController.js` 不进 `main.js` |
| `config/` 只能依赖 `config/`；无循环依赖 | 同上 | `config/floorPlan.js` 只依赖 `sceneContract.js` |
| HTML `data-*` 与 JS 定义集合必须完全相等 | 同上 | 新增 `data-plan-level` 需加入 parity 检查 |
| Python 纯模块禁 `bpy`/`bmesh`；单函数 ≤ 220 行；跨模块禁重复定义指定函数 | `scripts/check_architecture.py` | 新纯模块 `blender/floor_plan.py` 加入 `PURE_PYTHON_MODULES`；`polygon_area` 登记到 `CANONICAL_FUNCTIONS` |
| CI 无 Blender | `.github/workflows/ci.yml` | 几何等价校验只能在本地 `--with-blender` 跑；spec 结构与一致性校验必须是纯 Python 可跑 |
| `scene_spec.json` 由 Vite 以 JSON 模块直接导入 | `web/src/config/sceneContract.js` | spec 新增节自动可见于 Web，无需构建步骤 |
| Blender 5.3 在本机可用 | `/Applications/Blender.app` | 可做基线快照与 diff |

## 4. 方案比较

### A
1. **只管图纸与平面图，Blender 不动 + AST 守卫比对**（方案一）。不碰 Blender，但 `architecture.py` 仍是第二份副本，守卫只能「发现漂移」。**用户已否决。**
2. **全量 SSOT：Blender 墙 / 门遍历 spec**（方案二，**选定**）。真正的单一来源。风险集中在 Blender 构建，用「重构前基线快照 + 重构后逐对象 diff」把等价性变成机器可证。已核实二层 12 樘墙集中在 `_build_second_floor_structure` L638–707，与楼板 / 烟囱不纠缠，可干净抽出。
3. *（考虑后放弃）* 从 Blender 场景反向导出墙体包围盒生成图纸。图纸会依赖 Blender 才能生成，且导出的数据不再是可以阅读和编辑的「设计意图」。

### B
1. **抽出新模块 `ui/walkInput.js` 统管漫游指针输入（鼠标锁定、拖拽转向、点门、摇杆），`moveKeys` 增加 `analog` 字段**（**选定**）。不突破行数上限，`walkController.update` 签名不变，`main.js` 不变。
2. *（放弃）* 把摇杆直接写进 `hudController.js`——308 + ~60 行必然超 320。
3. *（放弃）* 桌面端也显示摇杆作为鼠标锁定失败的回退——桌面有键盘，失败提示已存在，多一块 UI 只添噪音。
4. *（放弃）* 把 `update(dt, moveKeys, opts)` 改成统一 `input` 对象——牵动 `main.js` 与现有测试，没有收益。

## 5. 设计

### 5.1 A · `floorPlan` 数据结构（追加到 `shared/scene_spec.json`）

坐标系：Blender 右手 Z-up 的 XY 平面，单位米，与现有 `landmarks` 一致。Web 端沿用 `blenderToThree`，SVG 端做 Y 翻转。

```jsonc
"floorPlan": {
  "levels": {
    "1F": { "floorZ": "floor1Z", "wallHeight": "wall1H", "collection": "groundFloor", "kindThickness": {} },
    "2F": { "floorZ": "floor2Z", "wallHeight": "wall2H", "collection": "secondFloor", "kindThickness": { "ext": 0.22 } }
  },
  "wallKinds": {
    "ext": { "thickness": "extWallT", "wall": "plaster_white",     "frame": "bronze_frame" },
    "int": { "thickness": "intWallT", "wall": "plaster_interior",  "frame": "wood_walnut"  }
  },
  "doorLeaves": {
    "wood":  { "leaf": "wood_walnut", "handle": "brass_handle", "glass": false },
    "glass": { "leaf": "glass",       "handle": "brass_handle", "glass": true, "frame": "bronze_frame" }
  },
  "walls": [
    { "id": "Wall_NorthExt", "level": "1F", "kind": "ext", "from": [-13.0, 14.5], "to": [13.0, 14.5],
      "openings": [
        { "u0": 1.2, "u1": 4.4, "z0": 0.40, "z1": 2.85, "type": "window", "mullions": 3, "note": "Foyer north forest window" },
        { "u0": 22.7, "u1": 24.3, "z0": 0.0, "z1": 2.45, "type": "open", "note": "NE Garden Door" }
      ] }
  ],
  "doors": [
    { "id": "Door_Entry_L", "level": "1F", "kind": "swing", "hinge": [-13.0, 12.0], "width": 0.70, "height": 2.50,
      "thickness": 0.06, "rotZ": 90.0, "openDeg": 95.0, "leaf": "wood", "label": "主入户左门", "zOffset": 0.0 },
    { "id": "Door_Living_Slider", "level": "1F", "kind": "slide", "hinge": [-2.8, 7.0], "width": 2.80, "height": 2.80,
      "thickness": 0.06, "rotZ": 0.0, "leaf": "glass", "slideVec": [2.6, 0.0, 0.0], "label": "客厅中庭推拉门", "zOffset": 0.0 },
    { "id": "Door_Skybridge_2F", "level": "2F", "kind": "swing", "hinge": [10.64, 14.0], "width": 1.14, "height": 1.14,
      "thickness": 0.045, "rotZ": 0.0, "openDeg": 88.0, "leaf": "glass", "label": "树梢空中吊桥安全门",
      "zOffset": 0.04, "standalone": true }
  ],
  "rooms": [
    { "id": "foyer", "level": "1F", "name": "入户玄关", "category": "interior",
      "poly": [[-13.0, 10.4], [-7.4, 10.4], [-7.4, 14.5], [-13.0, 14.5]], "labelAt": [-10.2, 12.5] },
    { "id": "westTerrace", "level": "2F", "name": "西翼落日大露台", "category": "terrace",
      "poly": [[-13.0, -4.5], [-7.4, -4.5], [-7.4, 5.05], [-13.0, 5.05]], "labelAt": [-10.2, 0.3] }
  ]
}
```

字段语义：
- `levels.*.floorZ / wallHeight`：对 `elevations` 键的引用。墙 `z_base = floorZ`，`height = wallHeight`；开口 `z0/z1` 相对墙基。
- `wallKinds.*.thickness`：对 `elevations` 键的引用或数字；`levels.*.kindThickness` 可按层覆盖（二层外墙 0.22）。材质键即 `materials.build_materials()` 返回字典的键。
- `walls[].openings[].type`：`window` | `door`（门洞，带 `leaveOpen: true` 时表示互动推拉门所在洞口，墙留空；由 `floor_plan.blender_openings()` 转换为 `mesh_utils` 约定的 `leave_open`）| `open`（无门扇的垭口）。`u0/u1` 为沿墙从 `from` 到 `to` 的距离，与现有 `add_wall_with_openings` 完全一致，`mullions` 原样透传。
- `doors[]`：与 `add_interactive_door` 参数一一对应；`hinge.z = floorZ + zOffset`；`standalone: true` 表示门扇不嵌在墙体开口内（仅吊桥安全门）。
- `rooms[].category`：`interior` | `bath` | `circulation` | `terrace`（半室外 / 室外露台与风雨回廊归入 `terrace`，不计入室内面积）。面积 = 多边形鞋带公式，按轴线计算。
- 数组顺序即 Blender 对象创建顺序，必须与今日代码顺序一致（1F 20 樘按 `_build_ground_walls` 顺序；2F 先 5 樘外墙、后 7 樘内墙；19 樘门按 `_build_interactive_doors` 顺序）。

**房间清单**（名称与 `labelAt` 取自今日施工图；多边形由建造者按「边界 = 同层墙体轴线」推导）：

| 层 | id | 名称 | category |
|---|---|---|---|
| 1F | foyer / laundry / westHall | 入户玄关 / 独立洗衣房 / 西玄关走廊 | interior / interior / circulation |
| 1F | kitchenDining / dining8 | 中西餐厨区 / 8人观湖餐厅 | interior / interior |
| 1F | bath1 / gallery | 公共客卫1 / 观樱框景廊 | bath / circulation |
| 1F | living / northGallery | 无柱大客厅 / 北向采光长廊 | interior / circulation |
| 1F | guestBed / eastCorridor | 庭院客房(卧2) / 东短廊 | interior / circulation |
| 1F | elderSuite / bath2 | 无障碍长辈套(卧1) / 长辈套卫2 | interior / bath |
| 1F | study / gym / southVeranda | 大尺度观林书房 / 观湖健身区 / 南向风雨回廊 | interior / interior / terrace |
| 2F | masterBed / masterCloset / bath4 | 主卧区(卧4) / 双排衣帽间 / 5件套主卫4 | interior / interior / bath |
| 2F | familyTea / northGallery2F / eastSuite / bath5 | 观樱家庭茶厅 / 二层北廊 / 东次卧套房(卧3) / 次卧套卫5 | interior / circulation / interior / bath |
| 2F | breezePorch / westTerrace / eastTerrace / southBalcony | 树屋风雨廊 / 西翼落日大露台 / 东翼星空露台 / 南向观樱连廊 | terrace / terrace / terrace / terrace |

补充空间切分约定：
- 1F：`living` 与 `northGallery` 在 x ∈ [−5.4, 3.8] 之间无墙连通，按 y = 12.9 切分，将楼梯第 1 跑占位（x 2.6–3.8, y 9.6–12.9）从 `living` 中扣除；`northGallery` 下方保留 ≥ 2.36 m 净空可穿行至东北园门，按完整连续北向长廊计算（x −7.4..13.0, y 12.9..14.5）；`southVeranda` 位于 `Wall_NorthSouthFacing`（y = 7.0）之外，归入 `terrace`。
- 2F：`familyTea` 覆盖 x ∈ [0.0, 6.8], y ∈ [7.2, 14.5] 并扣除二层楼梯井洞口（x 2.6–3.8, y 10.8–14.5 与 x 3.8–5.4, y 12.8–14.5）；`northGallery2F` 覆盖 x ∈ [5.4, 10.6], y ∈ [12.8, 14.5]（对应楼梯口至树屋风雨廊的室内通廊）；`breezePorch` 位于 `Wall2_NorthGallery_E`（x = 10.6）之外，归入 `terrace`（从而保证 2F 室内合计 ≤ 外墙轮廓面积）。带顶私汤池区仍作为固定设施留在图纸与 3D 中（非房间列表项）。

### 5.2 A · 纯 Python 层 `blender/floor_plan.py`（新建，零 `bpy`）

依赖 `scene_spec`，被 `architecture.py` 与 `generate_blueprint.py` 依赖。导出：

- `LEVELS`、`WALL_KINDS`、`DOOR_LEAVES`、`walls(level=None, kind=None)`、`doors(level=None)`、`rooms(level=None)`
- `wall_length(w)`、`wall_thickness(w, level)`、`wall_materials(kind, mats)`、`wall_solid_segments(w)`（被开口切开的实墙段 `[(u_a, u_b)]`）、`blender_openings(w)`（将 JSON `leaveOpen` 映射为 `mesh_utils.add_wall_with_openings` 约定的 `leave_open`，其余键透传）
- `opening_world_rect(w, op)` → `(x0, y0, x1, y1)` 轴对齐矩形（所有墙均轴对齐；若出现非轴对齐墙则抛 `ValueError`）
- `polygon_area(poly)`、`polygon_centroid(poly)`、`point_in_polygon(pt, poly)`
- `door_leaf_segment(d)`、`door_swing_arc(d)` → `(hx, hy, r, a_closed_deg, a_open_deg)`
- `level_floor_z(level)`、`door_hinge_z(d)`
- `validate_floor_plan()` → 错误字符串列表（空列表即合法），规则见 5.5

### 5.3 A · Blender 消费者 `blender/architecture.py`

- `_build_ground_walls(mats)`：函数体替换为对 `walls("1F")` 的循环，逐墙调用 `add_wall_with_openings(id, from, to, floorZ, wallHeight, thickness, blender_openings(w), *materials, collection=levels["1F"].collection)`。材质从 `mats[WALL_KINDS[kind].wall]` 等解析。
- `_build_second_floor_structure`：L638–683 替换为 `walls("2F", kind="ext")` 循环；烟囱块原位保留；L695–707 替换为 `walls("2F", kind="int")` 循环（同样经 `blender_openings(w)`）。两段循环之间保持烟囱代码不动，以维持对象创建顺序。
- `_build_interactive_doors(mats)`：替换为对 `doors()` 的循环，参数逐一映射到 `add_interactive_door`，并写 `d["door_label"] = label`。
- `mesh_utils.add_wall_with_openings` / `add_interactive_door` 签名不变。

### 5.4 A · 几何等价证明（本地，`--with-blender`）

1. **先于任何改动**，在当前代码上运行新脚本 `scripts/dump_scene_snapshot.py`（Blender `-b --python`，复用 `verify_blender_scene.py` 的构建流程与 `MYDREAMHOUSE_ASSETS_DIR` 约定；先调用 `bpy.context.view_layer.update()` 刷新世界矩阵），对 `bpy.data.objects` 每个对象输出一行 `sha1(name | collection | matrix_world(6 位小数) | bound_box 世界坐标 8 点(6 位小数) | 网格顶点数/loop数与量化顶点+loop哈希 | 材质槽名序列 | 自定义属性排序 JSON)`，按名称排序写入 `tests/python/baselines/scene_objects.sha`。加入网格顶点+loop 哈希可防止「外包围盒不变但内部窗棂/洞口偏移」漏检。
2. **连续生成两次基线**，文件必须完全相同（确定性检查；已核实 `blender/` 内所有 `random.Random` 均带固定种子）。若仍有集合两次不一致，从快照中排除该集合并在此处记录原因——墙 / 门 / 楼板所在集合不得排除。
3. 重构 `architecture.py` 后再次生成，`scripts/verify_scene_snapshot.py` 逐行比对，差异必须为空。任何差异都先当作数据录入错误排查，不得修改基线来「通过」。
4. `verify_all.sh --with-blender` 末尾追加该比对步骤。快照为空差异 ⇒ 不重导 GLB。

### 5.5 A · spec 自校验（纯 Python，进 CI）

`validate_floor_plan()` 规则，由 `tests/python/test_floor_plan.py` 断言返回空列表，并由 `check_architecture.py` 在 CI 重复执行：

- `walls` / `doors` / `rooms` 的 `id` 全局唯一；`level` 存在；`kind` / `category` / `leaf` 在枚举内。
- 墙：`from ≠ to`；轴对齐；开口 `0 ≤ u0 < u1 ≤ 墙长`，互不重叠，`0 ≤ z0 < z1 ≤ 墙高`；`window` 必须有 `z0 > 0`。
- 门：`width > 0`；非 `standalone` 的门扇线段必须完全落在同层某面墙的某个 `door` / `open` 开口内（容差 5 cm）；`standalone` 必须显式为 `true` 且在源码注释中说明原因。
- 房间：多边形 ≥ 3 点、面积 > 0、`labelAt` 在多边形内；同层两个非 `terrace` 房间的重叠面积 ≤ 0.1 m²；同层所有 `interior + bath + circulation` 面积之和 ≤ 该层外墙外轮廓面积。
- 面积表：`generate_blueprint.py` 源码中不得出现匹配 `\d+\.\d+\s*m²` 的字面量（`check_architecture.py` 新增守卫）。同步清理现文件 L5 docstring 的 `254.6m²` 与 L509 技术说明里的 `32.5m²`（改为从 `floor_plan` 动态插值）；树屋面积使用模块常量 `TREEHOUSE_AREA_M2 = 31.2` + `f"{TREEHOUSE_AREA_M2:.1f} m²"` 格式化，避免硬编码字面量。

### 5.6 A · 施工图消费者 `blender/generate_blueprint.py`

`_draw_panel_1f_plan`：
- L207–217 房间填充 → 遍历 `rooms("1F")`，按 `category` 填色（沿用今日四档填充色：interior / bath / circulation / terrace）。
- L252–264 墙线 → 遍历墙：按 `wall_solid_segments` 画**分段**实墙，线宽 = `thickness × s1`（外墙 `#dcecff`，内墙 `#9ac4e8`）。
- L266–272 玻璃线 → 遍历 `type == window` 开口，`opening_world_rect` → 青色粗线（`#45d6ff, sw 5.5`）。
- L274–280 门弧 → 遍历 `doors("1F")`：`swing` 用 `door_swing_arc`（世界角取负映射至 SVG Y 向下坐标系，`a_start = -a_closed_deg`、`a_end = -a_open_deg`，**`sweep = 0 if openDeg > 0 else 1`**，与 Three.js 实际开启方向严格一致）；`slide` 画两段错位细矩形；`open` / `door` 开口画背景色缺口 + 两侧短垭口线。
- L282–295 标签 → 遍历房间：名称 + `f"{polygon_area(poly):.1f} m²"`。
- 中庭甲板、锦鲤池、晚樱、壁炉、书柜、楼梯、轴线与尺寸标注保持原样（它们是固定设施 / 图纸注记）。

`_draw_panel_2f_and_treehouse`：L306–316 → 房间遍历（`terrace` 用虚线描边）；新增墙体 / 开口 / 门符号（与 1F 同一套绘制函数，抽成 `_draw_plan_walls(b, proj, level, scale)` 与 `_draw_plan_doors(...)` 供两层共用）；L318–321 的单条墙线与手绘弧删除；L350–364 标签 → 房间遍历。树屋、吊桥、楼梯井、烟道、私汤注记保持原样。

`_draw_panel_schedule_and_title`：前两行与「二层露台与连廊」改为按 `category` 求和（1F 室内：1F 的 `interior + bath + circulation`；2F 室内：2F 的 `interior + bath + circulation`；露台与连廊：2F 的 `terrace`，1F 的 `southVeranda` 归 `terrace` 并可在说明中注明或合并展示）；第一行说明文字改为「玄关/洗衣/厨餐/客厅/客房/长辈套/书房健身 + 走廊」；「树屋」行使用常量 `TREEHOUSE_AREA_M2 = 31.2` 并注释原因；「总计」= 上述四项之和。

### 5.7 A · Web 消费者

- `web/src/config/sceneContract.js`：导出 `FLOOR_PLAN = sceneSpec.floorPlan`。
- 新建 `web/src/config/floorPlan.js`（纯函数，无 `three` / DOM）：`PLAN_LEVELS`、`roomsForLevel`、`wallsForLevel`、`polygonArea`、`roomBBox`、`planBounds(level)`、`planToSvg(level)` → `{ walls: [...], openings: [...], doors: [...], rooms: [...] }`（每项已含 SVG 坐标与样式类别名，不含字符串拼装）、`roomCameraPose(room)` → `{ pos, target }`（Three.js Y-up 数组：target = 多边形包围盒中心 × 该层 `floorZ`；pos = target + (0.3, h, 0.3)，`h = clamp(max(bboxW, bboxH) × 1.9, 7, 40)`）。
- `web/src/state/viewerStore.js`：新增 `planLevel: '1F'`、`setPlanLevel(level)`（校验 ∈ `PLAN_LEVELS`）以及 `selectRoom(room)`（一次原子更新：`navMode → 'orbit'`、`autoOrbit = false`、`visibility.roof = false`、`visibility.secondFloor = (room.level === '2F')`、`statusMessage = \`已飞至：${room.name}\``，避免 `main.js` 连续触发 3 次 `notify()`）。
- 新建 `web/src/ui/planView.js`（DOM，无 `three`）：顶层具名导出纯字符串函数 `buildPlanSvgMarkup(level)`（供纯 Node 单元测试）；`createPlanView({ store, mount, onSelectRoom })` 订阅 store，`planLevel` 变化即重渲染；房间为 `<polygon data-room="id">` + `<title>` 悬浮提示 + 名称 / 面积 `<text>`（窄小房间自动省略面积子行防重叠）；点击房间 → `onSelectRoom(id)`。
- `web/index.html`：`#pop-views` 新增第一个 section「户型平面图 · 点击房间飞至」，含 1F / 2F 切换按钮（`data-plan-level`，复用 `.atmo-pill` 样式）与 `<div id="plan-view" class="plan-view">`；`.dock-popover` 增加 `max-height: min(72vh, 640px); overflow-y: auto`；`.pop-views` 宽度由 `304px` 放宽至 `min(380px, calc(100vw - 24px))` 以保证平面图可读性。
- `web/src/style.css`：`.plan-view svg` 宽 100%，房间填充按 `category` 四档（基于现有 `:root` 令牌的低透明度），`:hover` / `.is-active` 提亮 + `--accent-color` 描边；文本使用 `paint-order: stroke` 描边保证可读；`prefers-reduced-motion` 下无过渡。
- `web/src/ui/hudController.js`：挂载 `createPlanView`、同步 `data-plan-level` 按钮状态，点击房间后由 `hudController` 调用 `onRoomSelect(roomId)` 并关闭 `popViews?.hidePopover?.()`（与 `bookmarkBtns` 职责一致，避免 `main.js` 触碰 DOM）。
- `web/src/engine/promoBridge.js`（新建）与 `web/src/main.js`：`main.js` 当前已 318/320 行，将 `window.__PROMO__` 桥接逻辑（L269–316，约 48 行）抽离至 `engine/promoBridge.js` 释放约 40 行余量；`main.js` 新增 `selectRoom(roomId)`：若在漫步模式先 `setNavMode('orbit')` → `livingWorld.setBoatCruiseActive(false)` → `store.selectRoom(room)` → `applySceneVisibility()` → `engine.animateCameraTo(pos, target, { duration: 0.9, instant: prefersReducedMotion })`。
- `scripts/check_web_architecture.mjs`：新增 `data-plan-level` ↔ `Object.keys(PLAN_LEVELS)` 的 parity 断言。

平面图在弹层中的样子（文字示意）：

```
┌─ 视角 ──────────────────────────────────┐
│ 户型平面图 · 点击房间飞至                 │
│ [ 一层 ] [ 二层 ]                         │
│ ┌───────────────────────────────────┐   │
│ │ 入户玄关   洗衣房  │  廊  │ 无柱大客厅 …│   │
│ │  23.0 m²    9.6 m² │     │  50.3 m²   │   │
│ │════════════════════════════════════│   │
│ │ 中西餐厨区 29.1 m² │ 8人观湖餐厅 37.5│   │
│ └───────────────────────────────────┘   │
│ 户型俯视机位  [二层剖切] [一层户型]        │
│ 精选风景机位  …                           │
└─────────────────────────────────────────┘
```

### 5.8 B · 漫游输入模块 `web/src/ui/walkInput.js`（新建）

把 `hudController.js` 中 `walkDragLooking / walkLastX / walkLastY / walkDragMoved`、`handlePointerDown / handlePointerMove / handlePointerUp / handleCanvasClick`（约 40 行）**整体迁入**，并新增摇杆。导出：

```js
export function computeDeflection(dx, dy, radius) // 顶层具名导出，纯函数，供纯 Node 单元测试直接导入
export function createWalkInput({ canvas, store, moveKeys, joystickEl, knobEl, isPointerLocked,
                                  requestPointerLock, onWalkLookDelta, onWalkPrimaryClick })
  → { setActive, dispose }
```

- 启动时 `document.documentElement.classList.toggle('is-touch', matchMedia('(pointer: coarse)').matches)`，并缓存为 `isCoarse`。
- **多指独立追踪（关键）**：`lookPointerId` 与 `joyPointerId` 相互隔离——画布拖拽转向只响应 `e.pointerId === lookPointerId`（忽略摇杆手指产生的 `window` `pointermove/pointerup/pointercancel`），摇杆只响应 `e.pointerId === joyPointerId`，确保 iPad / 手机上左手推摇杆、右手拖画面转向可同时进行互不打断；同时监听 `pointercancel` 防止状态卡死。
- 画布拖拽转向与点门逻辑保留；触屏下将点击/拖拽判定阈值适当放宽（总位移 `> 6px` 才算拖拽，桌面保持 `> 2px`）提升点门成功率；`handleCanvasClick` 在 `isCoarse` 时**跳过** `requestPointerLock`。
- 摇杆（仅 `isCoarse` 时绑定）：`joystickEl` 上 `pointerdown` → `e.stopPropagation()` + `setPointerCapture(e.pointerId)`，`pointermove` 计算偏移，`pointerup / pointercancel / lostpointercapture` 归零；`touch-action: none`。推杆向量写入共享的 `moveKeys.analog = { x, y }`（归零时写 `null`）。
- 纯函数 `computeDeflection(dx, dy, radius)` → `{x, y}`：长度裁到单位圆，`|v| < 0.12` 视为 0（死区），`y` 取负使「向上推 = 前进」。
- `setActive(isWalk)`：由 `hudController` 在 store 订阅里调用，控制 `joystickEl.hidden = !(isWalk && isCoarse)`；失活时强制归零（同时释放 `lookPointerId` / `joyPointerId`）。
- `hudController.js`：删除上述 40 行，新增约 12 行接线（创建 `walkInput`、在订阅中调用 `walkInput.setActive(isWalk)`、`resetMoveKeys` 同时 `moveKeys.analog = null`、`dispose` 级联），A+B 合计后预计约 295–305 行（≤ 320）。

### 5.9 B · 物理层 `web/src/physics/walkController.js`

`update()` 中，在键盘贡献之后：

```js
if (moveKeys.analog) {
  inputDir.addScaledVector(forward, moveKeys.analog.y);
  inputDir.addScaledVector(side, moveKeys.analog.x);
}
const mag = Math.min(1, inputDir.length());
if (inputDir.lengthSq() > 0) inputDir.normalize();
// 子步循环内：playerVelocity.addScaledVector(inputDir, moveSpeed * mag * stepDt);
```

键盘单键 / 双键 `length ≥ 1` ⇒ `mag = 1`，行为逐字节不变；摇杆 `mag = |v|` ⇒ 模拟量变速。步行摆动阈值 `horizSpeed > 0.6` 自然适应。

### 5.10 B · HTML / CSS

- `web/index.html`：`#viewer-root` 内新增
  `<div id="walk-joystick" class="walk-joystick" hidden aria-label="虚拟摇杆：拖动移动"><i class="joystick-knob"></i></div>`；
  `#walk-hint` 的提示拆为两段 `<span class="walk-keys walk-keys-desktop">`（现文案）与 `<span class="walk-keys walk-keys-touch">左下摇杆移动 · 拖动画面转向 · 点门开关</span>`。
- `web/src/style.css`：
  - `.walk-joystick`：`position: fixed; left: 18px; bottom: 18px; width: 112px; height: 112px; border-radius: 50%;` 背景 / 边框 / 模糊用现有 `--bg-glass` `--border-glass` `--blur-glass`，`z-index: var(--z-hud); touch-action: none; user-select: none;`
  - `.joystick-knob`：48 px 圆，居中，`transform` 由 JS 设置。
  - `html.is-touch .walk-keys-desktop { display: none }`，`html:not(.is-touch) .walk-keys-touch { display: none }`。
  - `html.is-touch .walk-hint { left: auto; right: 14px; transform: none; }`，避免与左下摇杆重叠。
  - `.walk-joystick[hidden] { display: none }`。

## 6. 可见变化清单（需要知情批准）

**施工图（五联图纸）**
1. 所有房间面积与面积表总数变为计算值，与今日手填值不同（例：1F 客厅扣除楼梯后约 `50.3 m²`、北长廊约 `28.2 m²`、健身区 `31.9 m²`，一层室内总面积约 `315.4 m²`；2F 室内合计约 `148.8 m²`，与各室标签精确吻合）。
2. 墙线在门窗洞口处真正断开（今日门弧叠在连续墙线上）。
3. 一层门符号由 8 个手绘弧变为 8 平开 + 3 推拉 + 全部垭口，且开启方向与 3D 模型完全一致（例如主入户双门将从原图纸手绘的内开变为真实 3D 的外开）；二层从 1 条墙线 + 3 个弧变为完整墙体 / 开口 / 门。
4. 外墙线宽由固定 0.24 变为真实厚度 0.26（1F）/ 0.22（2F）。

**Web**
5. 「视角」弹层顶部多一块平面图，弹层略微加宽（`380px`）并可滚动。
6. 触屏设备漫步模式出现左下摇杆，提示文案不同。

**Blender / GLB**：无变化（机器证明）。

## 7. 文档与治理同步

- `docs/architecture/ADR.md`：ADR-009（`floorPlan` 全量 SSOT，含 Blender 消费者与快照等价证明）、ADR-010（漫游输入抽离与触屏摇杆）。
- `docs/architecture/ARCHITECTURE.md`：Python DAG 加入 `floor_plan` 节点；Web DAG 加入 `config/floorPlan`、`ui/planView`、`ui/walkInput`、`engine/promoBridge`；状态所有权表加入 `planLevel`；修正「18 扇交互门」为 19（`verify_blender_scene.py` 断言 19）。
- `docs/architecture/PROGRESS.md`：Batch 10（摇杆）、Batch 11（户型 SSOT）。
- `README.md`：历代特性补「可点击户型平面图」「触屏摇杆漫游」两条。

## 8. 验收标准

A：
- [ ] `./scripts/verify_all.sh --with-blender` 全绿，且 `verify_scene_snapshot.py` 报告 0 差异（基线由当前代码生成并已通过两次一致性检查）。
- [ ] `grep -nE '[0-9]+\.[0-9]+ ?m²' blender/generate_blueprint.py` 无输出。
- [ ] `validate_floor_plan()` 返回空；18 樘非 `standalone` 门全部通过「落在开口内」校验。
- [ ] 施工图重新栅格化后人工过目：五联版式不变，仅第 6 节所列变化。
- [ ] Web：`npm test` 覆盖 `floorPlan.js` 全部导出、`planView.buildPlanSvgMarkup`、`viewerStore.planLevel / selectRoom`；`check_web_architecture.mjs` parity 与 ≤320 行约束全部通过；手测点击每个房间相机落在正确楼层与范围。

B：
- [ ] `walkController.test.js` 新增：摇杆前推沿相机前进方向位移；推一半位移约为满推一半；`analog = null` 时位移与今天完全一致。
- [ ] `walkInput.test.js`：`computeDeflection` 单位圆裁剪、死区、Y 取负。
- [ ] 桌面端（DevTools 非触屏）无摇杆 DOM 可见、鼠标锁定与键盘行为不变；触屏模拟下摇杆出现、可左手推杆同时右手拖画面转向、点门可开关、提示文案正确、与提示条不重叠。

## 9. 留给建造者

- 27 个房间多边形的精确坐标（按 5.1 规则与清单推导）。
- 快照行的具体序列化格式与哈希算法（满足 5.4 的字段要求即可）。
- 平面图 SVG 的具体颜色值（在现有 `:root` 令牌范围内）与文字大小。
- 测试用例命名与组织；每个计划内部的任务切分。
