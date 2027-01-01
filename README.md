<div align="center">
  <img src="./src/renderer/src/assets/logo-home.png" alt="飞鸟速记 Logo" width="128">
</div>

# 飞鸟速记 (WinterMelon Scribe)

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
- **3 步首次引导**：欢迎 → 系统权限检测与授权 → 完成，授权被撤销时自动切回权限引导页
- **系统托盘与通知**：以 macOS 菜单栏图标常驻后台，支持录音/转写状态系统通知与可选提示音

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

- macOS 12.0 及以上
- Node.js 22+ 与 pnpm 10+
- Rust 工具链（见 `src-tauri/rust-toolchain.toml`，CI 使用 1.90.0）
- 模型文件：将 `zh.tzf` 与 `silero_vad.onnx` 放到 `vendor/tinyasr/models/`（参考 `.github/workflows/release.yml` 中的下载步骤）

### 安装依赖

```bash
pnpm install
```

### 常用脚本

```bash
# 仅启动前端 Vite 开发服务器（http://localhost:1420）
pnpm run dev

# 类型检查并构建前端产物到 dist-tauri/
pnpm run build

# 代码检查
pnpm run lint

# 启动 Tauri 桌面开发模式
pnpm run tauri:dev

# 构建 macOS 桌面应用（.app / .dmg）
pnpm run tauri:build

# 上传 dmg 安装包到 Cloudflare R2（需在 .env 配置 R2_ACCOUNT_ID / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY / R2_BUCKET）
pnpm run release:upload

# 如需同时保留版本化路径：
pnpm run release:upload -- --version 0.2.4
```

CI 通过 `.github/workflows/release.yml` 在推送/合并到 `main` 时自动构建 `arm64` 与 `x64` 两个架构的 DMG 并自动发布 GitHub Release（标签格式 `v<version>-<short-sha>`）；推送 `v*` 标签或手动触发并填写 `tag` 时则使用对应标签发布。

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

## 🔐 权限要求（macOS）

最低系统版本：**macOS 12.0**

首次使用前需授予以下两项权限：

1. **系统设置 → 隐私与安全性 → 麦克风**：用于本地录音
2. **系统设置 → 隐私与安全性 → 辅助功能**：用于全局热键监听和自动粘贴

> 辅助功能权限在本次运行期间才授予时，需要重启应用后键盘监听才会接管（应用内会显示重启提示）。

---

## 🎮 使用方法

1. 按住热键（默认 `⌃ /`，可在设置中修改）开始说话
2. 悬浮字幕条实时展示识别预览与处理阶段
3. 松开热键，识别结果（可选经 AI 润色）自动粘贴到当前光标处
4. 录音或处理过程中按 `Esc` 可取消本轮

---

## 📁 目录结构

```text
.
├── .github/workflows/release.yml   # macOS arm64 / x64 Tauri DMG 构建与发布工作流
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

## 🛠️ 故障排除

| 问题 | 解决方案 |
| --- | --- |
| 热键无响应 | 检查「辅助功能」权限是否已授予；若刚授予需重启应用 |
| 粘贴失败 | 检查「辅助功能」权限 |
| 转录异常或无结果 | 检查「麦克风」权限，以及 `vendor/tinyasr/models/` 模型文件是否完整 |
| 开启 AI 润色但未生效 | 确认已填写 API Key 与 API Base URL，未填密钥时会跳过润色直接粘贴原文 |
| 查看历史记录文件 | 本地保存于应用数据目录下的 `history.json`（仅保留最近 30 天 / 200 条） |

---

## 📄 许可证

GPL-3.0-or-later，详见根目录 [LICENSE](./LICENSE)。
