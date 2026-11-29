# 山水幽居 · Dream House 写实 3D 可视化与游戏级交互漫游

- **在线 3D 交互体验（Cloudflare Workers）**：https://mydreamhouse.hongyangchun.workers.dev
- **GitHub 开源仓库**：https://github.com/hongyangchun/Mydreamhouse

基于手绘构想图打造的 **v6 安缦美学山居合院（4 室 4 卫）**，采用 **Blender 5.3 + Poly Haven CC0 PBR 贴图与实景 HDRI 天空 + Three.js 批合并 60 FPS 游戏级物理碰撞引擎 + Web Audio 空间声景**，支持公网秒开与第一人称沉浸漫游。

## v6 全面升级核心亮点

1. **安缦 / 隈研吾极薄刀锋立边金属斜屋顶 + 极致 WebGL 60 FPS 优化**：
   - 全屋屋顶升级为 `13.5°–15.5°` 舒展低坡深炭立边咬合金属屋面，配 `11cm` 极薄深铜刀锋檐口、雪松木吊顶与暗藏檐下暖光灯带，穿屋顶石材烟囱与一体光伏瓦、莲花铜雨链严格契合。
   - **WebGL 性能深度优化（Draw Call 降至百余次、帧率大幅飙升）**：按集合+材质自动合并静态网格（`BufferGeometryUtils.mergeGeometries`）、主湖保留实时镜像水面而小池改用零额外 Pass 流动法线 HDRI 水面、`shadowMap.autoUpdate = false` 按需刷新、精简 7 盏关键动态点光源并限制 DPR `≤ 1.5`。
2. **「东林苔石竹苑」枯山水园林 + 舒畅悬挑车库动线**：
   - 移除东侧人工水沟，改为纯干式与山林浑然一体的 **枯山水苔石微景（白砂砾、三尊景石、绒苔坡、曲径青石汀步）** 与紧贴林荫地面的 **东林茶歇木平台（轻钢雪松凉棚 + 吊灯 + 石墩）**，书房窗外保留禅意竹泉（惊鹿）。
   - 西北车库升级 **6.6 m 宽回转通道 + 后置立柱深悬挑钢木车棚（东侧零立柱！）** 与 **3.16 m 净高跨车道无中柱雨棚**，三辆汽车均可顺畅出入。
3. **树屋 2F 专属私密安防 + 全屋沉浸漫游体验**：
   - 移除树屋地面露天楼梯，改由二楼东露台经 **`Door_Skybridge_2F` 可上锁青铜玻璃门** 独占直通树屋书房；空中吊桥与树屋平台全面升级 `1.14 m` 夹胶玻璃 + 密距青铜竖杆（`≤ 10cm` 防坠间距）与夜间贴地导光灯带。
   - 保留 5 大实景四季模式（含 1,800 繁星夜空、萤火虫与 1,200 片飘雪）、中庭按 **`E`** 可荡秋千、二层西露台私汤、下沉围炉客厅、泛舟巡湖与 4 室 4 卫全室内无穿行户型。

## 目录结构

| 路径 | 说明 |
| :--- | :--- |
| `assets/dream_house.blend` | Blender 5.3 主工程源文件（完整 14 个分层集合） |
| `blender/` | 全流程参数化建模、材质、静帧与视频渲染 Python 脚本 |
| `renders/dream_house_showcase.mp4` | 1280×720 / 24fps 多机位展示视频（白模擦除 + 三段剖切 + 黄昏拉远） |
| `renders/stills/*.png` | 8 张 Cycles + HDRI 高清静帧渲染图 |
| `web/` | Three.js + Vite 游戏级交互漫游网页源码与 Cloudflare Workers 配置（`wrangler.jsonc`） |

## 本地运行与重新构建

```bash
# 1. 启动 3D 交互网页
cd web
npm install
npm run dev

# 2. (可选) 重新拉取 Poly Haven 原始贴图并从 Blender 重建场景
python3 blender/fetch_assets.py
/Applications/Blender.app/Contents/MacOS/Blender -b --python blender/build_scene.py
```

打开 `http://localhost:5173/`（或直接访问线上地址 https://mydreamhouse.hongyangchun.workers.dev），切换 **「第一人称游戏漫步」** 点击画面锁定鼠标即可畅游（`WASD` 移动、`Shift` 奔跑、`Space` 跳跃、`E` 开关门、`Esc` 释放鼠标）。
