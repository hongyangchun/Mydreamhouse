# 山水幽居 · Dream House 写实 3D 可视化与游戏级交互漫游

- **在线 3D 交互体验（Cloudflare Workers）**：https://mydreamhouse.hongyangchun.workers.dev
- **GitHub 开源仓库**：https://github.com/hongyangchun/Mydreamhouse

基于手绘构想图打造的 **4 卧 4 卫新中式现代落地窗合院**，采用 **Blender 5.3 + Poly Haven CC0 PBR 贴图与实景 HDRI 天空 + FFmpeg + Three.js 游戏级物理碰撞引擎**，支持公网秒开与第一人称沉浸漫游。

## 核心亮点

1. **真实摄影级 PBR 材质 + 三套实景 HDRI 天空**：
   - 引入 14 套 Poly Haven CC0 PBR 材质（白墙灰泥、青灰筒瓦、红陶瓦、橡木地板、柚木甲板、黑胡桃木、青石板、花岗岩、草地、树皮、沥青、大理石、亚麻织物与岩石），配合三平面世界尺度 UV 映射。
   - 清晨微雾（`kloofendal_misty_morning`）、晴朗午后（`meadow_2`）、金色黄昏（`sunset_meadow_path`）三套实景 HDRI 光影与实时 `Water` 镜面水波倒影。
   - WebGL 端启用 **Draco 网格压缩** + 自托管解码器（`web/public/draco/`），将完整 PBR 场景 `dream_house.glb` 压缩至 **3.32 MB**，全球 CDN 秒级加载。
2. **v3 最优 4 室 4 卫全室内无穿行户型与客厅燃木壁炉**：
   - **西厢房**：停车场旁正式**入户玄关门厅** + **2.4m 独立玄关过廊** + **侧置封闭洗衣房**（彻底告别穿洗衣房进厨房）+ L 型中西厨中岛 + 8 人南向全景餐厅；并通过**全室内厨客联通门厅**直通客厅，风雨无阻。
   - **北厢主楼**：贯通 **1.6m 采光北景廊** + **临北廊公共客卫 1**（客人如厕不进卧室）+ **50m² 宽厅与洞石燃木壁炉**（花岗岩炉台、发光余烬与立体火焰、胡桃木壁炉架及屋顶烟囱）+ **零卡顿连续缓坡二楼楼梯** + **一层长辈独卫套房（卧室 1 + 独卫 2）**。
   - **东厢房**：新增 **1.6m 临庭院阳光东内廊**，全室内无缝串联 **卧室 2**（东北树屋景）、居中 **双卧公卫 3**、**卧室 3**（东向林景）及南端 **观湖书房与全景家庭健身房**，全程无需绕出室外。
   - **局部二层**：**全景大主卧套房（卧室 4）** + 步入式衣帽间更衣廊 + **临林浴缸主卫 4** + 东向茶室角 + 东西双柚木露台与南向观景阳台。
3. **背山面水与 360° 无阻挡步行景观环线**：
   - 屋前自然湖加宽 5 倍至约 **262 米开阔湖面**，配亲水木桥与湖畔观景栈台。
   - 人工湖采用**八角重檐飞檐红亭**，正东/正南双桥居中敞开无柱，并由**瀑布观景木桥**横跨跌水瀑布串联回庭院。
   - 东北角古樟树屋改造为**极简森林书房**（胡桃木书桌、台灯、书椅、开放三层书架与地毯），配备独立 18 级缓坡原木楼梯与南向登梯平台；屋后公路远推至 33 米深幽静林带之外，高大疏朗乔木/松柏搭配林下灌木丛，人车分流、全院 360° 步步通达。
4. **游戏级 3D 物理交互漫游（Three.js `Octree` + `Capsule`）**：
   - 墙体、关闭房门、护栏与家具真实阻挡；
   - 室内二楼楼梯采用**三段式连续缓坡碰撞曲面（主坡 → 17.7° 坡顶圆弧过渡 → 二楼水平平台）**并移除楼梯上方过梁，支持丝滑登顶并自由走入二楼大主卧、南向观景阳台与东向茶室露台；
   - 按 `E` 键或点击可实时开关全屋 10 扇交互房门。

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
