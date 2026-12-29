<p align="center">
  <img src="docs/banner.png" alt="Slate 自由画布" width="100%">
</p>

<h1 align="center">Slate</h1>

<p align="center">
  一个为 macOS 打造的极简自由画布工具。<br>
  保留 Scapple 纸面落字与拖放连线的轻盈手感，补齐拐弯折线、无限嵌套子画布与本地 Markdown 笔记融合。
</p>

<p align="center">
  <img src="docs/icon.png" alt="Slate 图标" width="96">
</p>

## 灵感来源

平时梳理文章大纲、工作架构和长线结构时，一直在用 **Scapple**——它双击即写、拖一个节点叠到另一个节点上自动连线的直觉手感至今无可替代，但也有几个绕不开的遗憾：

- 线条只能走直线，画稍复杂一点的架构图就容易交叉打架；
- 没法把一个节点直接变成另一张可钻入的**子画布**；
- 和本地的 Markdown 笔记库（如 FSNotes / Obsidian）彼此孤立，无法直接把旧卡片铺进画布里“扦插”生长。

而市面上的其他白板工具要么手绘风太重、连线繁琐，要么是重度订阅制 SaaS。**Slate** 就是为了填补这个空隙：外面套一层极简的 **原生 Swift `NSDocument` 壳**，里面用 **React Flow** 承接画布渲染，完整 `.app` 体积仅约 **2.3 MB**，不联网、不锁死数据。

## 特点

- **原生轻量**：原生 Swift AppKit `NSDocument` 外壳 + React Flow 画布内核，安装包约 2.3 MB；一窗一档，完整支持 macOS 原生标题栏（`Name / Tags / Where / Locked`）、自动保存与「窗口 → 合并所有窗口」。
- **Scapple 同款纸面手感**：
  - 双击空白处原地写无框纯字，宽与高随字数实时伸缩，空便签失焦自动清除；
  - **拖放连线**：把节点拖到另一节点上松手自动连**虚线**并弹回原位（再拖一次断开）；按住 `⌘` 拖放连**带箭头的实线**；按住 `⌥` 拖动自由叠放；
  - 左键拖空白框选，按住 `Space` 在画布任意位置（含节点和线条上）抓手平移。
- **会拐弯的架构图连线**：支持圆角折线、直角折线、曲线与直线一键切换；选中折线可手动拖动中点微调拐弯位置，双击连线直接在线上原位打标注。
- **节点即子画布（无限嵌套）**：任意节点可一键升级为子画布门户（`⌘G` / `⌘↓` 钻入，`⌘↑` 返回上层）；框选多个节点支持一键**打包进子画布**、一键套细黑分组框、批量改色、左对齐 / 居中 / 顶对齐与垂直紧贴堆叠。
- **本地 Markdown 笔记与 `[[` 双链**：内置左侧笔记库抽屉，原生挂载本地 FSNotes / Obsidian 目录，搜索并嵌入可折叠的 Markdown 卡片；编辑便签时输入 `[[` 或 `【【` 自动联想本地笔记与画布节点双链，点击即可在旁边展开并连线。
- **专属 `.slate` 格式与原生矢量空格预览**：`.slate` 文件本质是轻巧的纯矢量 SVG + 内嵌无损 JSON 数据，内置原生 **Quick Look Preview Extension**（`SlateQuickLook.appex`）——双击默认用 Slate 打开，在 Finder 按空格即可铺满纸面无级矢量预览；同时原生兼容打开 `.scap`（Scapple 文件）与一键导出 Markdown 大纲。

## 安装

适用于 Apple Silicon（M 系列芯片）、macOS 13 及以上的 Mac。

**直接下载**：到 [Releases](https://github.com/LiangSam/slate/releases/latest) 下载最新的 `Slate-arm64.dmg`，打开后把 `Slate.app` 拖进「应用程序」即可。

**首次打开与 Quick Look 启用**：由于没有 Apple 开发者公证，第一次打开时 macOS 可能会提示「无法验证开发者」或「已损坏，无法打开」。可以通过以下任一方式放行：

1. 双击打开一次被拦截后，打开「**系统设置 → 隐私与安全性**」，拉到底部点击「**仍要打开**」；
2. 或者直接在终端执行以下命令移除隔离属性并注册 Quick Look 预览扩展：

```bash
xattr -dr com.apple.quarantine /Applications/Slate.app
pluginkit -a /Applications/Slate.app/Contents/PlugIns/SlateQuickLook.appex
pluginkit -e use -i com.bob.slate.quicklook
```

**从源码构建**（需要 Node.js 20+、`pnpm` 与 Xcode Command Line Tools）：

```bash
git clone https://github.com/LiangSam/slate.git
cd slate
pnpm install
pnpm build:mac
cp -R macos/build/Slate.app /Applications/
open /Applications/Slate.app
```

## 快捷键

| 快捷键 | 功能 |
| :--- | :--- |
| `双击空白` | 原地新建无框便签（空内容失焦自动删除） |
| `左键拖空白` / `Space + 拖动` | 框选节点 / 任意位置抓手平移画布 |
| `拖到另一节点` / `⌘ + 拖到另一节点` | 连虚线 / 连带箭头的实线（松手弹回原位） |
| `Tab` / `⌘ + Enter` | 向右延伸新节点 / 向下堆叠同级便签 |
| `双击连线` | 在线条上原位输入标注 |
| `[[` 或 `【【` | 编辑时自动联想本地笔记 / 画布节点双链 |
| `⌘ + G` / `⌘ + ↓` / `⌘ + ↑` | 转为子画布 / 钻入子画布 / 返回上层 |
| `⌘ + A` / `⌘ + Z` / `⌘ + ⇧ + Z` | 全选节点 / 撤销 / 重做 |
| `⌘ + N` / `⌘ + O` / `⌘ + S` | 新建独立窗口 / 打开 / 保存 |
| `⌘ + ⇧ + B` / `⌘ + ⇧ + M` | 显示或隐藏笔记库 / 复制为 Markdown 大纲 |

## 许可证

[MIT](LICENSE)
