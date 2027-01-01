<div align="center">
  <img src="./src/renderer/src/assets/logo-home.png" alt="Feiniao Scribe Logo" width="128">
</div>

# Feiniao Scribe (飞鸟速记)

<p align="center">
  <b>English</b> | <a href="./README.zh-CN.md">简体中文</a>
</p>

> Hold a global hotkey to speak, release to transcribe offline and paste straight at your cursor. A local-first macOS & Windows voice input tool built with Tauri 2, Rust, TinyASR, and React 19.

## 🎯 Overview

Feiniao Scribe is a lightweight system-wide voice input tool: hold a global hotkey to record, transcribe locally using the bundled TinyASR model (no login, no cloud ASR API key, audio never leaves your device), and paste the text directly into any focused app (IDE, chat, notes, terminal). Optionally polish the text via any OpenAI-compatible LLM (DeepSeek by default).

---

## ✨ Features

- **Offline Local Transcription**: 16 kHz mono PCM16 capture + Silero VAD with bundled `zh.tzf` and `silero_vad.onnx` models. Audio stays on your machine.
- **Global Hotkey**: Defaults to `⌃ /` (`Ctrl + /`). Hold to talk, release to transcribe and paste. Customizable with real-time conflict checking; press `Esc` to cancel.
- **Floating Caption Window**: Standalone transparent always-on-top window (`caption.html`) showing live recording, transcribing, polishing, and pasting states with typewriter preview.
- **Optional AI Polish**: Send transcribed text (only text, never audio) to any OpenAI-compatible LLM (default: DeepSeek `deepseek-v4-flash`), with model list fetching and custom System Prompt.
- **Local History & Export**: Persisted locally (`history.json`, last 30 days / 200 entries) with search, status filters, copy, re-paste, inline delete confirmation, and `.txt` export.
- **One-Page Onboarding**: Detects and prompts for Microphone & Accessibility permissions right on launch.
- **System Tray & Bilingual UI**: Lives in the menu bar / tray with English & Simplified Chinese UI switching.

---

## 🧰 Tech Stack

| Layer | Technology |
| --- | --- |
| Desktop Shell | Tauri 2 |
| Native Backend | Rust (edition 2024) |
| Local ASR / Audio | `tinyasr` (0.1.0), `cpal` (0.15) |
| Frontend | React 19, TypeScript, Vite 7, Tailwind CSS 4 |
| Linter | `oxlint` |

---

## 👨‍💻 Development

### Prerequisites

- macOS 12.0+ or Windows 10/11 (x64)
- Node.js 22+ and pnpm 10+
- Rust toolchain (see `src-tauri/rust-toolchain.toml`, CI uses 1.90.0)
- Models: download `zh.tzf` and `silero_vad.onnx` into `vendor/tinyasr/models/` (see `.github/workflows/release.yml`)

### Commands

```bash
# Install dependencies
pnpm install

# Start frontend Vite dev server (http://localhost:1420)
pnpm run dev

# Type-check and build frontend into dist-tauri/
pnpm run build

# Run linter
pnpm run lint

# Launch Tauri desktop dev mode
pnpm run tauri:dev

# Build desktop app bundle
pnpm run tauri:build

# Upload DMGs to Cloudflare R2 (requires R2_* env vars in .env)
pnpm run release:upload
```

CI (`.github/workflows/release.yml`) automatically builds **macOS (`arm64` & `x64` DMG)** and **Windows (`x64` NSIS `.exe` & MSI `.msi`)** on every push to `main` and publishes a GitHub Release (`v<version>-<short-sha>`).

---

## 🔧 Environment Variables (Optional)

All settings can be edited in-app and persisted in `config.json`. To pre-seed defaults via `.env`, see `.env.example`:

```env
# Audio sample rate (TinyASR uses 16 kHz mono PCM16)
AUDIO_SAMPLE_RATE=16000

# Optional AI polish (any OpenAI-compatible API)
LLM_ENABLED=false
OPENAI_API_KEY=
OPENAI_API_BASE=https://api.deepseek.com
OPENAI_MODEL=deepseek-v4-flash
# LLM_CUSTOM_PROMPT=

# System notifications
NOTIFICATION_ENABLED=true
NOTIFICATION_SOUND_ENABLED=true
```

---

## 🔐 Permissions

- **macOS (12.0+)**:
  1. **System Settings → Privacy & Security → Microphone** (for recording)
  2. **System Settings → Privacy & Security → Accessibility** (for global hotkey & auto-paste; restart the app once after granting)
  > Note: Release builds use ad-hoc signing without Apple notarization. If Gatekeeper flags the downloaded app, run: `xattr -cr /Applications/飞鸟速记.app`
- **Windows (x64)**:
  - Install and run directly. If pasting into an elevated (Administrator) window, run Feiniao Scribe as Administrator.

---

## 📁 Project Structure

```text
.
├── .github/workflows/release.yml   # macOS (arm64/x64) & Windows (x64) CI release workflow
├── features/                       # Design docs, mockups, and shared tokens
├── scripts/                        # Utility scripts (e.g., upload-release-to-r2.mjs)
├── src/
│   ├── renderer/                   # React 19 + Tailwind CSS 4 UI & floating caption window
│   └── shared/                     # Shared IPC types, constants, and hotkey rules
├── src-tauri/                      # Tauri 2 + Rust backend (TinyASR, audio, hotkey, paste, history)
│   ├── icons/                      # Generated app icons
│   ├── Cargo.toml                  # Rust dependencies & license metadata
│   └── tauri.conf.json             # Tauri window, bundle, and resource config
└── vendor/tinyasr/models/          # Bundled models (zh.tzf, silero_vad.onnx, gitignored)
```

---

## 📄 License

GPL-3.0-or-later — see [LICENSE](./LICENSE).
