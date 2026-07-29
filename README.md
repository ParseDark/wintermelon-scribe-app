<div align="center">
  <img src="https://cdn.jsdelivr.net/gh/ParseDark/wintermelon_scribe@main/assets/logo.jpg" alt="WinterMelon Scribe Logo" width="200">
</div>

# 冬瓜速记 (WinterMelon Scribe)

按住热键说话，松开自动转写并粘贴到光标处。基于 Electron + React + Tailwind 构建的本地语音输入工具。

## 功能

- **实时转录**：接入阿里云 Paraformer 实时语音识别，中文场景延迟低
- **备用转录**：SiliconFlow / Groq 整段转录兜底
- **AI 润色**：转写后可选交给大模型整理表达
- **历史记录**：本地保存转写历史，支持搜索、筛选、导出
- **首次引导**：权限检测（麦克风/辅助功能）+ 快速上手

## 开发

```bash
pnpm install
pnpm run dev
```

## 构建

```bash
pnpm run build
pnpm run build:mac
```

录音采样率固定为 16 kHz，识别与粘贴均在本地完成。
