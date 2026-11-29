# 山水幽居 · Dream House 写实 3D 可视化与游戏级交互漫游

- **在线 3D 交互体验（Cloudflare Workers）**：https://mydreamhouse.hongyangchun.workers.dev
- **GitHub 开源仓库**：https://github.com/hongyangchun/Mydreamhouse

基于手绘构想图打造的 **v8 安缦美学山居合院（4 室 4 卫）**，采用 **Blender 5.3 + Poly Haven CC0 PBR 贴图与实景 HDRI 天空 + Three.js 批合并 60 FPS 游戏级物理碰撞引擎 + Web Audio 空间声景 + 全套建筑工程施工总图**，支持公网秒开与第一人称沉浸漫游。

## v8 全面升级核心亮点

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
   - 保留 5 大实景四季模式、树屋 2F 独占空中安全吊桥 + 可锁 `Door_Skybridge_2F`、西北 6.6 m 回转悬挑车库、中庭按 `E` 荡秋千、二层西露台私汤、下沉围炉客厅与泛舟巡湖。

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
