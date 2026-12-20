# 广义相对论时空实验室

**太阳系弯曲时空与测地线 3D 交互式可视化桌面软件**（*General Relativity Spacetime Lab*）

一款基于 **React + TypeScript + Three.js + Electron + KaTeX** 构建的广义相对论物理可视化桌面应用。它不仅将太阳系在大质量天体周围弯曲的四维时空直观呈现在眼前，还通过“爱因斯坦电梯”、“测地线 → 自由落体加速度变形实验室”和“曲面测地线偏差”等交互实验，揭示广义相对论最核心的物理直觉：**引力并非神秘的超距拉力，而是弯曲时空中的测地线运动。**

---

## 立即下载（Windows 独立便携版）

无需安装 Node.js 或配置任何运行环境，直接从 GitHub Releases 下载单文件便携版 `.exe` 双击即可运行：

- **最新发布页**：[GitHub Releases — v1.0.0](https://github.com/xiaolongzhu44/gr-spacetime-solar/releases/tag/v1.0.0)
- **直接下载**：[`GR-Spacetime-Lab-v1.0.0-Portable-win-x64.exe`](https://github.com/xiaolongzhu44/gr-spacetime-solar/releases/download/v1.0.0/GR-Spacetime-Lab-v1.0.0-Portable-win-x64.exe)（Windows x64 便携独立版，约 73.94 MB）

> **系统要求**：Windows 10 / 11（64 位），支持硬件加速 WebGL 显卡。若在老旧显卡或虚拟机上需要强制软件渲染，可通过环境变量 `GR_SOFTWARE_WEBGL=1` 启动。

---

## 核心功能

### 模式一：太阳系弯曲时空模拟（Solar System Spacetime）

- **2D Flamm 抛物面势阱 & 3D 体积时空晶格**：支持在 2D 嵌入式 Flamm 抛物面、3D 向心收缩体积晶格以及双层叠加模式之间自由切换，并可调节时空曲率夸张倍率与曲率热力图着色。
- **水星近日点进动（RK4 数值积分）**：实时对比牛顿闭合椭圆（虚线）与广义相对论进动轨道（实线），同时显示真实物理进动值（约 `42.98"/世纪`）与可调视觉增强倍率。
- **引力光线偏折（零测地线）**：可交互发射掠日光子束，直观观察光线沿太阳周围弯曲时空零测地线发生偏折（真实太阳边缘偏折角约 `1.751"`）。
- **引力时间膨胀时钟阵列**：实时展示太阳表面、水星、地球、木星等天体与遥远平直空间坐标钟的固有时流逝差异（$d\tau/dt = \sqrt{1 - r_s/r}$）。
- **史瓦西度规物理遥测 HUD**：点击太阳或八大行星平滑聚焦，实时查看史瓦西半径 $r_s = 2GM/c^2$、度规分量 $g_{tt}$ 与 $g_{rr}$、时间膨胀因子等物理参数。

### 模式二：等效原理与测地线实验室（Equivalence Principle & Geodesic Lab）

- **爱因斯坦电梯实验**：一键切换四种物理参考系场景——**地球引力（1g）**、**深空火箭加速（1g）**、**自由落体失重（0g）**与**强引力潮汐力实验**，同步演示真空中铁球与羽毛下落、水平激光束弯曲以及真实加速度计读数对比。
- **测地线 → 自由落体加速度变形实验室（Geodesic-to-Gravity Morph）**：拖动核心变形滑块，在 **0% 弯曲时空度规**（自由落体沿直线测地线运动、加速度计读数为 `0.00 g`，而地面以 `+1.00 g` 向上加速追撞物体）与 **100% 平直坐标投影**（地面展平、自由落体呈现牛顿抛物线 $h(t)=h_0-\tfrac{1}{2}gt^2$）之间连续过渡，并可视化克里斯托费尔联络矢量 $\Gamma^r_{tt}$。
- **曲面测地线偏差（Geodesic Deviation）**：在**正曲率球面（$K > 0$）**、**零曲率平面（$K = 0$）**与**负曲率鞍面（$K < 0$）**上比较两条初始平行测地线的汇聚、平行与发散，直观阐释黎曼曲率张量与引力潮汐力的几何本质。

### 5 步交互式物理引导导览 & 公式面板

- 内置 **5 步引导导览（Guided Tour）**，从太阳系时空势阱出发，经水星进动与光线偏折、爱因斯坦电梯等效原理、测地线自由落体变形，直至黎曼曲率测地线偏差，一步步串联完整物理逻辑。
- 内置基于 **KaTeX** 渲染的实时广义相对论公式与中文物理解析面板。
- 桌面端快捷键：`F11` 切换全屏、`Ctrl+R` / `F5` 刷新、`Ctrl+Shift+I` / `F12` 开发者工具。

---

## 技术栈与项目结构

- **前端与渲染**：React 18、TypeScript 5、Three.js、Tailwind CSS、KaTeX、Lucide Icons
- **构建与测试**：Vite 6、Vitest（核心广义相对论物理计算单元测试）
- **桌面封装**：Electron 33、electron-builder（Windows x64 Portable 单文件打包）

```text
gr-spacetime-solar/
├── build/                 # 应用图标及图标生成脚本
├── electron/              # Electron 主进程与预加载安全桥接
├── src/
│   ├── components/        # 控制面板、遥测 HUD、引导导览、公式解析组件
│   ├── physics/           # 广义相对论度规、RK4 轨道、测地线数学引擎及单元测试
│   ├── scenes/            # Three.js 太阳系场景与等效原理/测地线 3D 实验室
│   └── types/             # 共享仿真配置与物理遥测类型定义
└── package.json
```

---

## 本地开发与构建

> 需要 **Node.js 18+** 与 **npm**。

```bash
# 1. 安装依赖
npm install

# 2. 启动 Web 开发服务器（浏览器预览）
npm run dev

# 3. 运行广义相对论物理单元测试
npm test

# 4. TypeScript 类型检查并构建生产版 Web 资源
npm run build

# 5. 以 Electron 桌面窗口运行（需先执行 npm run build）
npm run electron:dev

# 6. 打包 Windows x64 独立便携版 .exe（输出至 release/ 目录）
npm run electron:build:portable
```

---

## 许可证

本项目仅供学习、教学与科研可视化演示使用。
