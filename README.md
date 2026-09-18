<div align="center">
  <img src="./icon_home.jpg" alt="冬瓜速记 Logo" width="200">
</div>

# 冬瓜速记 (WinterMelon Scribe)

> 按住热键说话，松开自动转写并粘贴到光标处。基于 Electron + React + Tailwind 构建的 macOS 本地语音输入工具。

## 🎯 产品定位

冬瓜速记是一个系统级的语音输入工具：全局热键触发录音，识别结果直接粘贴到当前光标所在的任意应用（IDE、聊天窗口、笔记软件……），可选交给大模型润色表达。目标是**让语音成为系统级的输入方式，让输入更高效**。

---

## ✨ 功能特性

- **全局热键录音**：默认 `⌃ /`（Ctrl+/），按住说话、松开自动处理并粘贴；热键可在设置里自定义并实时校验冲突
- **快速模式** ⚡：接入阿里云 DashScope Paraformer 流式识别，边说边出字，中文场景延迟低
- **普通模式**：SiliconFlow / Groq 整段转录，录完一次性转写，速度稍慢但对长句更稳
- **AI 润色**：转写结果可选交给 LLM（默认 DeepSeek，兼容任意 OpenAI 协议服务）整理表达，支持自定义 System Prompt
- **录音悬浮字幕**：录音/转写/润色/粘贴各阶段状态实时展示在屏幕悬浮条上，支持打字机效果预览
- **失败不静默**：API Key 未填、请求出错等情况都会在悬浮条上给出明确提示，不会出现「按了热键却什么都没发生」
- **历史记录**：转写结果本地持久化（`history.json`，保留 30 天/最近 200 条），主页展示最近记录，支持复制
- **权限引导**：首次启动检测麦克风、辅助功能权限，未授权时引导至系统设置并提示重启生效
- **系统通知与提示音**：录音开始/结束、转写完成/失败均有系统通知与可选提示音
- **托盘常驻**：安装后以菜单栏图标常驻后台运行

---

## 👨‍💻 开发环境

### 环境准备

```bash
# Node.js 18+，推荐使用 pnpm
corepack enable
node -v
```

### 安装依赖

```bash
pnpm install
```

### 开发模式

```bash
pnpm run dev
```

### 代码检查

```bash
pnpm run lint
```

---

## 📦 构建打包

```bash
# 仅编译
pnpm run build

# 打包 macOS 应用（dmg + zip，支持 arm64 / x64）
pnpm run build:mac

# 上传 dmg 安装包到 Cloudflare R2 的 releases/latest/（需先在 .env 配置 R2_ACCOUNT_ID / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY / R2_BUCKET）
pnpm run release:upload

# 如需同时保留版本化文件：
pnpm run release:upload -- --version 0.2.4
```

构建产物输出到 `release/` 目录；默认上传的安装包会覆盖 Cloudflare R2 中的 `releases/latest/`。

---

## 🔧 配置

首次启动会进入 4 步引导流程（权限授权 → 转录服务 → AI 润色 → 完成），也可以随时在应用内「设置」页调整。所有配置项均可在应用内配置并本地持久化，无需手动编辑文件；如需通过环境变量预置默认值，可参考 `.env.example` 创建 `.env`：

```env
# 普通模式的转录服务：siliconflow | groq
TRANSCRIPTION_PROVIDER=siliconflow
SILICONFLOW_API_KEY=your-api-key-here
SILICONFLOW_API_URL=https://api.siliconflow.cn/v1/audio/transcriptions
SILICONFLOW_MODEL=FunAudioLLM/SenseVoiceSmall

GROQ_API_KEY=your-groq-api-key-here
GROQ_MODEL=whisper-large-v3-turbo

AUDIO_SAMPLE_RATE=16000

# 内置语音服务（打包应用默认使用以下地址；本地开发可覆盖）
TRANSCRIPTION_SERVICE_API_URL=http://127.0.0.1:4000
TRANSCRIPTION_SERVICE_GATEWAY_URL=ws://127.0.0.1:8080/v1/asr
TRANSCRIPTION_SERVICE_AUTH_ORIGIN=http://localhost:4000

# 快速模式（默认开启）
STREAMING_ENABLED=true

# AI 润色（默认接入 DeepSeek，可替换为任意 OpenAI 协议兼容服务）
LLM_ENABLED=true
OPENAI_API_KEY=your-openai-api-key-here
OPENAI_API_BASE=https://api.deepseek.com
OPENAI_MODEL=deepseek-v4-flash
LLM_TEMPERATURE=0.7
LLM_MAX_TOKENS=1000
# LLM_CUSTOM_PROMPT=请优化以下文本的表达，使其更加清晰和专业：

# 系统通知
NOTIFICATION_ENABLED=true
NOTIFICATION_SOUND_ENABLED=true
```

### 内置语音服务 endpoint

打包后的应用默认连接以下服务，无需在客户端手动填写：

| 用途 | Endpoint |
| --- | --- |
| 账号鉴权、额度 | `http://lingsbot.online:4000` |
| 流式语音识别 WebSocket | `ws://lingsbot.online:8083/v1/asr` |

> WebSocket 地址必须使用 `ws://`（加密连接则使用 `wss://`），不能直接使用 `http://`。

本地开发时可在 `.env` 中覆盖 `TRANSCRIPTION_SERVICE_API_URL`、`TRANSCRIPTION_SERVICE_GATEWAY_URL` 和 `TRANSCRIPTION_SERVICE_AUTH_ORIGIN`。

### API 服务获取

| 用途 | 服务商 | 获取地址 |
| --- | --- | --- |
| 快速模式 ⚡（推荐） | 阿里云 DashScope（Paraformer） | https://dashscope.console.aliyun.com |
| 普通模式（免费） | SiliconFlow | https://siliconflow.cn |
| 普通模式（备选） | Groq | https://groq.com |
| AI 润色 | DeepSeek / OpenAI 协议兼容服务 | https://platform.deepseek.com |

> 应用内统一用「快速 / 普通」称呼这两种模式，界面上不出现具体服务商名称。带 ⚡ 角标的即为快速模式。

---

## 🔧 macOS 权限设置

首次录音/粘贴前需要授予以下权限，应用内引导流程会自动检测并跳转：

1. **系统设置 → 隐私与安全性 → 麦克风**：用于录音
2. **系统设置 → 隐私与安全性 → 辅助功能**：用于全局热键监听和自动粘贴

> ⚠️ 辅助功能权限在应用启动时才会生效，中途授权后需要重启应用（应用内会提示）

---

## 🎮 使用方法

1. 按住热键（默认 `⌃ /`，可在设置中自定义）开始说话
2. 屏幕悬浮字幕条实时显示识别/润色状态
3. 松开热键，识别结果（可选经 AI 润色）自动粘贴到当前光标处
4. 录音过程中按 `Esc` 可取消本轮

支持任意可接收文本输入的 macOS 应用：VS Code、Cursor、JetBrains IDEs、终端编辑器、Obsidian/Notion、聊天窗口等。

---

## 🛠️ 故障排除

| 问题 | 解决方案 |
| --- | --- |
| 热键无响应 | 检查「辅助功能」权限是否已授予，若刚授权需重启应用 |
| 粘贴失败 | 检查「辅助功能」权限；查看悬浮条报错提示 |
| 转录为空/失败 | 检查麦克风权限和转录服务 API Key 是否正确 |
| 悬浮条提示「快速模式 API Key 未设置」 | 在设置页填写快速模式的 API Key；或把转录模式切到「普通」 |
| 结果没经过润色 | 若开了润色开关却没填 Key，会跳过润色直接粘贴原文，并弹通知说明 |
| 想看详细报错 | 悬浮条只显示归类后的简短提示，完整的上游返回体在开发者控制台 |
| 想看历史记录 | 打开应用「历史」页，本地存储于 `~/Library/Application Support/冬瓜速记/history.json` |

---

## 📄 许可证

MIT License
