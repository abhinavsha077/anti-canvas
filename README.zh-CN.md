# Atelier

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Next.js](https://img.shields.io/badge/Next.js-16-black)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-blue)](https://www.typescriptlang.org/)
[![BYOK](https://img.shields.io/badge/BYOK-Anthropic%20%7C%20OpenAI%20%7C%20OpenRouter-green)](#快速开始)

**开源 Claude Design / Claude Artifacts 替代方案** — 左侧对话，右侧无限平移/缩放多画板。生成 HTML、React、SVG、Markdown、Mermaid；预先生成可实时调节的 **Tweaks**；钉选评论；导出 HTML / ZIP / PDF / PNG / PPTX。MIT 许可，可自托管的 Next.js 应用，支持自带密钥（BYOK）。

[English](README.md) · [简体中文](README.zh-CN.md) · [对比](docs/COMPARISON.md) · [架构](docs/ARCHITECTURE.md) · [Design Components](docs/DC-PROTOCOL.md)

![在真实中文界面点击活泼，同一页面标题立即变化](docs/media/bilingual/zh-CN/feature-8s.gif)

[观看中文界面完整视频](docs/media/bilingual/zh-CN/demo.mp4) · [English video](docs/media/bilingual/en/demo.mp4) · [录制方法与验收](docs/media/bilingual/README.md)

首页和工具栏可通过 **English / 简体中文** 切换工作台及微调控件语言。新打开的中文示例包含中文首页文案；切换界面语言保留已有项目内容。中文覆盖本段演示流程，尚未覆盖所有弹窗和示例页面。

Atelier 是独立产品。它借鉴了 Claude Artifacts / Claude Design 的**交互形态**（对话 + 实时画布 + 隔离 iframe + Tweaks），但**不复制** Anthropic 的提示词、商标或源码。

## 为什么选 Atelier

| 需求 | 你会得到 |
| --- | --- |
| 类似 Claude Design 的工作室、无锁定 | MIT、可自托管，演示无需 Anthropic 账号 |
| 多页评审 | 项目级**联动 Tweaks** — 改一次 Look 或移动 Pricing，Home / Pricing / About 一起变 |
| 真实 HTML 画板 | 沙箱不透明源 iframe、流式 `<artboard>`、编辑 / 检查 / 评论 |
| 可复用设计件 | 原创 `.dc.html` Design Components 协议（props、插槽、`<dc-import>`） |
| 自己的模型 | BYOK：Anthropic、OpenAI、OpenRouter 或任意 OpenAI 兼容接口 |

完整对比：[docs/COMPARISON.md](docs/COMPARISON.md)。

## 功能

- **工作室布局** — 对话、无限画布、Tweaks / 检查 / 评论 / 文件栏
- **多画板** — 新增、复制、拖拽、排列；布局写入项目
- **不透明源 iframe** — `sandbox="allow-scripts"` 且无 `allow-same-origin`；带 nonce 的 postMessage 协议
- **流式渲染** — 模型还在写时，`<artboard>` 就会出现在画布上
- **自检** — iframe 报错后自动发起一轮修复
- **直接操作** — 编辑 / 检查 / 评论模式
- **Tweaks** — 为**该设计**准备的生成式旋钮，不是 CSS 检查器。代理（或「生成旋钮」）会给出 Mood / 方案数量 / 指标密度 / 区块显隐，改完即时重组布局和文案。项目级主题仍跨页联动（`linked in N boards`）。**Apply across canvas** 把当前色板推到其他画板。Global 栏（主题 / 密度 / 网格 / 吸附 / 减少动效）与 Tweaks 分层。**Present**、Compare、**Approved** 照旧。不必再生成一轮。
- **Design Components** — `.dc.html` 类型化 props、插槽、`<dc-import>` 组合、循环检测、组件库拖到画布、`dc-write` / `dc-set-props`、导出时内联。协议：[docs/DC-PROTOCOL.md](docs/DC-PROTOCOL.md)
- **钉选评论** — 进入下一轮上下文，模型按 id 标记已处理
- **项目文件与历史** — 每次生成后快照
- **可选设计体系提取** — 图片色板、URL CSS、GitHub 仓库
- **画板内 AI** — `window.artifact.complete(prompt)` 经宿主转发
- **导出** — HTML、ZIP（含 `canvas.json`）、PDF（页面尺寸取自画板）、PNG、PPTX、分享链接
- **自带密钥** — Anthropic / OpenAI / OpenRouter / 任意 OpenAI 兼容接口

## 截图

| 画布 | 编辑模式 | Tweaks | 导出 |
| --- | --- | --- | --- |
| ![多画板无限画布](docs/screenshots/canvas-multi-artboard.png) | ![画板内编辑模式](docs/screenshots/edit-mode.png) | ![联动主题 Tweaks 面板](docs/screenshots/tweak-panel.png) | ![导出对话框 HTML ZIP PDF PNG PPTX](docs/screenshots/export-dialog.png) |

| 组件库 | 组合 DC | 实例属性 |
| --- | --- | --- |
| ![Design Components 组件库](docs/screenshots/dc-library-panel.png) | ![画布上组合的设计组件](docs/screenshots/dc-composed.png) | ![实例属性调节界面](docs/screenshots/dc-props-tweak.png) |

Tweaks 用户故事 8 秒 GIF：[docs/media/tweaks-v4.gif](docs/media/tweaks-v4.gif)；完整录像 [docs/media/tweaks-v4.mp4](docs/media/tweaks-v4.mp4)；v3：[docs/media/tweaks-v3.gif](docs/media/tweaks-v3.gif)；v2：[docs/media/tweaks-v2.gif](docs/media/tweaks-v2.gif)；v1：[docs/media/tweaks-v1.gif](docs/media/tweaks-v1.gif)；故事：[docs/media/story/story-tweaks.md](docs/media/story/story-tweaks.md)。

## 快速开始

```bash
npm install
npm run dev          # http://127.0.0.1:43173（端口被系统保留时改用 4317）
```

在首页打开 **Northbound** 演示。没有密钥时使用本地草稿模型。真实模型：点齿轮粘贴 API key，或配置环境变量。

```bash
ANTHROPIC_API_KEY=sk-ant-...
# 或 OPENAI_API_KEY=...
# 或 OPENROUTER_API_KEY=...
```

```bash
npm run verify       # 本地合并门禁：prompts 只增不改、typecheck、lint、vitest、Playwright
npm run build
```

验证用 `npm run verify`（或 Cursor skill `/verify`），没有 GitHub Actions CI。

## 部署

```bash
npm run build
npm start -- --port 43173
```

也可导入 Vercel。分享链接写入 `.data/shares/`，生产环境请挂载持久盘。

用其他域名访问时，请把域名写入 `ATELIER_ALLOWED_HOSTS`（逗号分隔），否则 API 会拒绝请求。服务端密钥可被任何能访问该地址的人使用，请先加登录保护。

## 连接编程代理（MCP）

保持工作室运行，然后点击界面上的 **Connect an agent** 复制配置，或执行：

```bash
claude mcp add --transport http anti-canvas http://127.0.0.1:43173/api/mcp
```

Codex、Gemini CLI、Antigravity、OpenCode 和 stdio 客户端的配置见 [README.md](README.md)。

可以同时连接多个代理：每个代理都有自己颜色的光标，显示它正在哪个画板上做什么。点击代理名称即可跟随。

## 导入 Claude 画布

点击工具栏的 **导入**，或把文件拖到画布上。支持 Claude 设计画布（含 `canvas.json` 的 ZIP 或文件夹）、Claude artifact、ChatGPT canvas，以及 HTML、JSX、TSX、SVG、Markdown、Mermaid 文件。claude.ai 链接需要登录才能查看，工作室无法直接读取：请先导出 ZIP，或让同时连接了本画布和 Claude artifacts 的代理来复制。

## 文档

| 文档 | 内容 |
| --- | --- |
| [docs/COMPARISON.md](docs/COMPARISON.md) | Atelier 与 Claude Artifacts / Claude Design 对比 |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | 代理循环、画布、iframe、服务端代理 |
| [docs/DC-PROTOCOL.md](docs/DC-PROTOCOL.md) | Design Components（`.dc.html`）协议 |

## 常见问题

### Atelier 是否与 Anthropic 或 Claude 有关联？

没有。Atelier 是独立的 MIT 项目，借鉴了 Claude Artifacts 与 Claude Design 的**交互形态**（对话 + 实时画布 + Tweaks），但不复制 Anthropic 的提示词、商标或源码。

### 支持哪些模型？

自带密钥（BYOK）：Anthropic、OpenAI、OpenRouter，或任意 OpenAI 兼容接口。密钥可放在 `localStorage` 或服务端环境变量。Northbound 演示对话无需密钥（本地草稿模型）。

### 如何自托管？

```bash
npm install
npm run build
npm start -- --port 43173
```

也可将仓库导入 Vercel / 任意可运行 Next.js 16 的 Node 主机。若使用分享链接，生产环境请为 `.data/shares/` 挂载持久卷。

### 必须有 Anthropic 账号吗？

不必。你可以使用 OpenAI、OpenRouter 或其他兼容接口。Anthropic 密钥是可选的。

## 相关项目

- [html-artifacts](https://github.com/liush2yuxjtu/html-artifacts) — 用于自包含交互式 HTML artifacts 的 Claude Code skill
- [pi-debug-mode](https://github.com/liush2yuxjtu/pi-debug-mode) — 面向 Pi coding agent 的 Cursor 风格、证据优先 Debug Mode

## 引用

学术或写作中使用 Atelier 时，请参见 [CITATION.cff](CITATION.cff)。

## 许可

[MIT](LICENSE) — Copyright (c) 2026 Atelier contributors
