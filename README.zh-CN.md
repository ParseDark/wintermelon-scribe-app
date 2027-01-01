<div align="center">
  <img src="./src/renderer/src/assets/logo-home.png" alt="飞鸟速记 Logo" width="128">
</div>

# 飞鸟速记 (Feiniao Scribe)

<p align="center">
  <a href="./README.md">English</a> | <b>简体中文</b>
</p>

> 按住热键说话，松开自动离线转写并粘贴到光标处。基于 Tauri 2 + Rust + TinyASR + React 19 构建的 macOS / Windows 本地语音输入工具。

## 🎯 产品定位

飞鸟速记是一个系统级的语音输入工具：全局热键触发录音，通过内置的 TinyASR 模型在本地完成离线识别，并将结果直接粘贴到当前光标所在的任意应用（IDE、聊天窗口、笔记软件……），可选交给兼容 OpenAI 协议的大模型润色表达。

---

## ✨ 核心特性

- **本地离线转录**：基于 16 kHz 单声道 PCM16 音频流与 Silero VAD，内置 `zh.tzf` 与 `silero_vad.onnx` 模型，录音无需离开本机
- **全局热键触发**：默认 `⌃ /`（Ctrl + /），按住说话、松开自动处理并粘贴；支持自定义并实时校验冲突，处理过程中按 `Esc` 可取消
- **独立悬浮字幕窗**：独立透明置顶窗口（`caption.html`），实时展示录音、转写、润色、粘贴状态与流式预览文字
- **可选 AI 润色**：转写结果可选交给兼容 OpenAI 协议的大模型整理表达（默认 DeepSeek `deepseek-v4-flash`），支持拉取模型列表与自定义 System Prompt
- **历史记录与导出**：转写结果本地持久化（`history.json`，保留 30 天 / 最近 200 条），支持搜索、按状态筛选、复制、重新粘贴、单条删除及导出文本
- **极简权限引导**：单页完成麦克风与辅助功能权限检测与授权，授权被撤销时自动回到引导页
- **系统托盘与中英双语**：常驻菜单栏 / 系统托盘，支持简体中文与 English 界面切换

---

## 🧰 技术栈

| 层级 | 技术 |
| --- | --- |
| 桌面容器 | Tauri 2 |
| 原生后端 | Rust (edition 2024) |
| 本地 ASR / 音频 | `tinyasr` (0.1.0)、`cpal` (0.15) |
| 前端界面 | React 19、TypeScript、Vite 7、Tailwind CSS 4 |
| 校验工具 | `oxlint` |

---

## 👨‍💻 开发环境

### 环境准备

- macOS 12.0+ 或 Windows 10/11 (x64)
- Node.js 22+ 与 pnpm 10+
- Rust 工具链（见 `src-tauri/rust-toolchain.toml`，CI 使用 1.90.0）
- 模型文件：将 `zh.tzf` 与 `silero_vad.onnx` 放到 `vendor/tinyasr/models/`（参考 `.github/workflows/release.yml` 中的下载步骤）

### 常用脚本

```bash
# 安装依赖
pnpm install

# 仅启动前端 Vite 开发服务器（http://localhost:1420）
pnpm run dev

# 类型检查并构建前端产物到 dist-tauri/
pnpm run build

# 代码检查
pnpm run lint

# 启动 Tauri 桌面开发模式
pnpm run tauri:dev

# 构建桌面应用（macOS .app/.dmg 或 Windows .exe/.msi）
pnpm run tauri:build

# 上传 dmg 安装包到 Cloudflare R2（需在 .env 配置 R2_* 环境变量）
pnpm run release:upload
```

CI 通过 `.github/workflows/release.yml` 在推送/合并到 `main` 时自动构建 `macOS arm64`、`macOS x64`（DMG）与 `Windows x64`（NSIS `.exe` / `.msi`），并自动发布 GitHub Release（标签格式 `v<version>-<short-sha>`）；推送 `v*` 标签或手动触发并填写 `tag` 时则使用对应标签发布。

---

## 🔧 环境变量（可选）

所有配置均可在应用内「设置」页调整并本地持久化（`config.json`）。如需通过 `.env` 预置默认值，可参考 `.env.example`：

```env
# 录音采样率（内置 TinyASR 固定使用 16 kHz 单声道 PCM16）
AUDIO_SAMPLE_RATE=16000

# AI 润色（可选，兼容任意 OpenAI 协议服务）
LLM_ENABLED=false
OPENAI_API_KEY=
OPENAI_API_BASE=https://api.deepseek.com
OPENAI_MODEL=deepseek-v4-flash
# LLM_CUSTOM_PROMPT=请优化以下文本的表达，使其更加清晰和专业：

# 系统通知
NOTIFICATION_ENABLED=true
NOTIFICATION_SOUND_ENABLED=true
```

---

## 🔐 权限要求

- **macOS（最低 12.0）**：
  1. **系统设置 → 隐私与安全性 → 麦克风**：用于本地录音
  2. **系统设置 → 隐私与安全性 → 辅助功能**：用于全局热键监听和自动粘贴（首次授权后需重启一次应用）
  > 当前打包使用 ad-hoc 签名（未做 Apple 公证），如遇浏览器下载隔离提示，执行 `xattr -cr /Applications/飞鸟速记.app` 即可打开。
- **Windows（x64）**：
  - 直接安装使用；若目标窗口为管理员权限，请以管理员身份运行飞鸟速记。

---

## 📁 目录结构

```text
.
├── .github/workflows/release.yml   # macOS arm64 / x64 与 Windows x64 构建发布工作流
├── features/                       # 各页面设计文档、mockup 与设计 tokens
├── scripts/                        # 发布上传等脚本（如 upload-release-to-r2.mjs）
├── src/
│   ├── renderer/                   # React 19 + Tailwind CSS 4 界面与悬浮字幕窗（caption.html）
│   └── shared/                     # 前后端共享的 IPC 类型、常量与热键规则
├── src-tauri/                      # Tauri 2 + Rust 后端（TinyASR、音频、热键、粘贴、历史、配置）
│   ├── icons/                      # 应用图标
│   ├── Cargo.toml                  # Rust 依赖与许可证声明
│   └── tauri.conf.json             # Tauri 窗口、打包与内置资源配置
└── vendor/tinyasr/models/          # 内置模型（zh.tzf、silero_vad.onnx，git 忽略）
```

---

## 📄 许可证

GPL-3.0-or-later，详见根目录 [LICENSE](./LICENSE)。
