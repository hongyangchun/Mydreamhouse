# 山水幽居 · Dream House 写实 3D 可视化与游戏级交互漫游

- **在线 3D 交互体验（Cloudflare Workers）**：https://mydreamhouse.hongyangchun.workers.dev
- **GitHub 开源仓库**：https://github.com/hongyangchun/Mydreamhouse

基于手绘构想图打造的 **v9 安缦美学山居合院（4 室 4 卫）**，采用 **Blender 5.3 + Poly Haven CC0 PBR 贴图与实景 HDRI 天空 + Three.js 批合并 60 FPS 游戏级物理碰撞引擎 + Web Audio 空间声景 + 全套建筑工程施工总图**，支持公网秒开与第一人称沉浸漫游。

## 2 分钟 1080p 建筑巡礼成片

[![山 水 幽 居 · 2 分钟 1080p 建筑巡礼成片（点击在线观看）](renders/tour_video_cover.jpg)](https://mydreamhouse.hongyangchun.workers.dev/tour.html)

- **在线 1080p 秒播影院页（含 12 章节跳转）**：https://mydreamhouse.hongyangchun.workers.dev/tour.html
- **仓库 83 MB 高码率原片下载**：[renders/dream_house_tour_2min.mp4](renders/dream_house_tour_2min.mp4)
- **3D 实时交互漫游**：https://mydreamhouse.hongyangchun.workers.dev

> 现代灰墅（清水混凝土 × 枪灰钛金）主视角 · 四向立面环绕（南/西/东/北与空中树屋） · 四大建筑风格同机位锁定对比 · 45° 等轴测二层/一层立体剖切 · 无柱大客厅/观湖餐厅/二层露台与半室外私汤动线 · 暮色流金至星夜流萤。

## v9 全面升级核心亮点

1. **方案 A「上坡下平」屋顶与 `254.6 m²` U 型屋顶大露台**：
   - 将东西两厢屋顶全面拉平并无缝打通至二层南观湖连廊（西厢设落日观亭酒廊、东厢设星空茶台与户外瑜伽区，配全周 `1.10 m` 无框夹胶安全玻璃护栏），而二楼主卧核心体块保留 `15.4°` 安缦刀锋立边金属缓坡顶与光伏瓦。
2. **二楼主卧隐私重构（独立套房分区）**：
   - 在 `X = 1.72 m` 增设通高隔音实墙与可交互胡桃木套房门 `Door_Master2F_Suite`，彻底分隔「公共楼梯间/二层茶歇/树屋空中吊桥动线」与「私密主卧/衣帽间/主卫/户外私汤」，并保留 0 卡顿顺滑楼梯通行；南侧阳台连廊同步增设雪松格栅半隐私屏风。
3. **全屋门窗平整精修 + 一层客厅改平 + 东厢房窗位布局重排**：
   - 底层重构无共面零穿插门窗框（一层窗顶统一 `+2.85 m`，二层统一 `+2.75 m`，合并相邻落地门窗并补齐二层三面推拉玻璃门，消平烟道与门套外凸）；
   - 取消一层客厅原 `-240 mm` 下沉坑与踏步，客厅地板全程齐平至 `±0.000 (+0.360 m)`；
   - 东厢书房书柜北移至实墙彻底释放竹泉东窗，同步校正健身房、公卫 3 与次卧 2 东窗避让隔墙并新增北走廊东端景窗，施工总图全套同步更新。

## 历代核心架构特性

1. **67 m 深林北向退界 + 山门路口景石碑 + 极简无遮挡 HUD**：
   - 将北侧乡间主路外推一倍至距屋后 **`67.0 m`**，中间以多树种自然乔灌深林隔噪填充；取消原西北菜园子，并将「山水幽居」花岗岩景石碑与对称暖灯门柱迁至 **北向入户岔路口**；
   - 重构网页 UI：右侧控制抽屉默认收起，首屏仅保留左上角单行标题药丸与底部 `38px` 极细悬浮快捷条，**超 94% 视口留白赏景**。

1. **飞檐红亭碧水池修复 & 全周滨水/木桥安全防护**：
   - 修复人工湖圆盘网格朝上法线、`WaterNormalTex` 异步加载绑定与 `DoubleSide` 材质，恢复翡翠碧水光影并透现池底游弋锦鲤；
   - 沿人工湖岸线增设 **`H = 1.05 m` 青铜胡桃木滨水防坠围栏（立杆净距 `≤ 100 mm`）** 与跨湖三桥全高夹胶安全玻璃护栏，并加密红亭美人靠上下护栏，消除跌水隐患。
2. **自然多树种真实枝叶森林体系**：
   - 新增程序化生成 **512×512 RGBA Alpha 镂空植物枝叶贴图**（古樟阔叶、高挑榉树、双干浅皮白桦、造型卧枝黑松、五裂鸡爪槭红枫、弯节细竹），配合平滑多段弯曲树干、板状根与弧面叶簇卡片，告别棱角假树，同时在 Three.js 端通过 `alphaTest` 与同材质自动批合并维持 60 FPS 流畅渲染。
3. **安缦极薄刀锋立边金属屋顶 + 东林苔石枯山水 + 建筑施工总图**：
   - 在界面内嵌 **[查看建筑施工图]** 高清矢量 CAD 弹窗（同步保存 [renders/construction_blueprint.svg](renders/construction_blueprint.svg) 与 [renders/construction_blueprint.png](renders/construction_blueprint.png)），涵盖 1F/2F 建筑施工平面（轴号、毫米尺寸、门窗开关方向、净面积）、场地安全总图、南向立面与安缦立边屋顶剖面标高及技术总说明。
   - 保留 5 大实景四季模式、树屋 2F 独占空中安全吊桥 + 可锁 `Door_Skybridge_2F`、西北 6.6 m 回转悬挑车库、中庭按 `E` 荡秋千、二层西露台私汤、平层围炉客厅与泛舟巡湖。
4. **可点击户型平面图**：
   - 在「视角」弹层内置由 `shared/scene_spec.json` (`floorPlan` SSOT) 实时生成的 1F/2F 矢量平面图，点击任意房间即可自动切换剖切楼层并平滑飞至对应空间。
5. **触屏摇杆漫游**：
   - 手机与平板等触屏设备进入第一人称漫步模式时自动在左下角呈现虚拟摇杆，支持左手推杆调速移动与右手拖动屏幕环顾、点门开关的多指独立操控。

## 目录结构

| 路径 | 说明 |
| :--- | :--- |
| `shared/scene_spec.json` | 跨 Blender 与 Three.js 的唯一权威场景规范（标高、地标坐标、集合与 glTF 契约） |
| `assets/dream_house.blend` | Blender 5.3 主工程源文件（完整 14 个分层集合） |
| `blender/` | 全流程参数化建模、材质、静帧与视频渲染、CAD 施工图 Python 模块 |
| `renders/dream_house_tour_2min.mp4` | 1920×1080 / 24fps 2 分钟建筑巡礼成片：四向立面 + 四大风格锁定对比 + 45° 轴测剖切 + 室内动线 + 暮色星夜 |
| `renders/stills/*.png` | 8 张 Cycles + HDRI 高清静帧渲染图 |
| `web/` | Three.js + Vite 交互漫游源码、在线巡礼影院页（`public/tour.html`）及 Cloudflare Workers（`worker.js` / `wrangler.jsonc`） |
| `docs/architecture/` | 架构全景图（`ARCHITECTURE.md`）、架构决策记录（`ADR.md`）与治理进度（`PROGRESS.md`） |
| `scripts/` & `tests/` | 自动化架构防回归检查（`verify_all.sh`）、Blender 无头校验与 Python/JS 单元测试 |

## 本地运行与重新构建

```bash
# 1. 启动 3D 交互网页
cd web
npm install
npm run dev

# 2. 运行全量架构检查与测试（可附加 --with-blender 执行 Blender 无头场景构建校验）
./scripts/verify_all.sh

# 3. (可选) 重新拉取 Poly Haven 原始贴图并从 Blender 重建场景
python3 blender/fetch_assets.py
/Applications/Blender.app/Contents/MacOS/Blender -b --python blender/build_scene.py
```

打开 `http://localhost:5173/`（或直接访问线上地址 https://mydreamhouse.hongyangchun.workers.dev），切换 **「第一人称游戏漫步」** 点击画面锁定鼠标即可畅游（`WASD` 移动、`Shift` 奔跑、`Space` 跳跃、`E` 开关门、`Esc` 释放鼠标）。
