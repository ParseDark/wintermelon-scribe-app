import { app } from 'electron'
import { config as loadDotenv } from 'dotenv'
import { join } from 'node:path'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import type { AppConfig } from '../shared/ipc'
import { DEFAULT_HOTKEY, isModifier, validateHotkey, type Hotkey } from '../shared/hotkey'

const envPath = join(app.getAppPath(), '.env')
if (existsSync(envPath)) {
  loadDotenv({ path: envPath })
}

function bool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback
  return value.toLowerCase() === 'true'
}

function defaultsFromEnv(): AppConfig {
  return {
    transcriptionProvider:
      (process.env.TRANSCRIPTION_PROVIDER || 'siliconflow').toLowerCase() === 'groq'
        ? 'groq'
        : 'siliconflow',
    siliconflow: {
      apiUrl: process.env.SILICONFLOW_API_URL || 'https://api.siliconflow.cn/v1/audio/transcriptions',
      apiKey: process.env.SILICONFLOW_API_KEY || '',
      model: process.env.SILICONFLOW_MODEL || 'FunAudioLLM/SenseVoiceSmall',
    },
    groq: {
      apiUrl:
        'https://gateway.ai.cloudflare.com/v1/b01c38cdbde6badc45f3c084e2a05485/proxy/groq/v1/audio/transcriptions',
      apiKey: process.env.GROQ_API_KEY || '',
      model: process.env.GROQ_MODEL || 'whisper-large-v3-turbo',
    },
    audio: {
      sampleRate: Number(process.env.AUDIO_SAMPLE_RATE || '16000'),
    },
    service: {
      // 线上部署地址（打包产物不带 .env，这些就是默认值）。
      // api 走 Cloudflare 隧道（https）；网关音频流直连服务器 IP：
      // 腾讯云会拦截未备案域名的 HTTP，但纯 ws://IP 无 SNI 不受影响，实测 16ms，
      // 走隧道要 400~700ms，流式体验没法接受。
      // authOrigin 是 Better Auth CSRF 校验用的 Origin，必须与服务端 AUTH_BASE_URL 一致。
      // 本地开发在仓库 .env 里覆盖成 127.0.0.1 即可（注意 localhost 会解析到 IPv6 上的其它进程）。
      apiUrl: process.env.TRANSCRIPTION_SERVICE_API_URL || 'https://api.lingsbot.online',
      gatewayUrl:
        process.env.TRANSCRIPTION_SERVICE_GATEWAY_URL || 'ws://110.42.231.21:8083/v1/asr',
      authOrigin: process.env.TRANSCRIPTION_SERVICE_AUTH_ORIGIN || 'https://api.lingsbot.online',
    },
    streaming: {
      enabled: bool(process.env.STREAMING_ENABLED, true),
      provider: 'paraformer',
      paraformerModel: process.env.ALIYUN_STT_MODEL || 'paraformer-realtime-v2',
      languageHints: (process.env.ALIYUN_STT_LANGUAGE_HINTS || 'zh,en')
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean),
      semanticPunctuation: bool(process.env.ALIYUN_STT_SEMANTIC_PUNCTUATION_ENABLED, false),
      disfluencyRemoval: bool(process.env.ALIYUN_STT_DISFLUENCY_REMOVAL_ENABLED, false),
    },
    llm: {
      enabled: bool(process.env.LLM_ENABLED, Boolean(process.env.OPENAI_API_KEY)),
      apiKey: process.env.OPENAI_API_KEY || '',
      apiBase: process.env.OPENAI_API_BASE || 'https://api.deepseek.com',
      model: process.env.OPENAI_MODEL || 'deepseek-v4-flash',
      customPrompt: process.env.LLM_CUSTOM_PROMPT || '',
    },
    notification: {
      enabled: bool(process.env.NOTIFICATION_ENABLED, true),
      soundEnabled: bool(process.env.NOTIFICATION_SOUND_ENABLED, true),
    },
    hotkey: DEFAULT_HOTKEY,
    onboarded: false,
  }
}

const configFilePath = join(app.getPath('userData'), 'config.json')

function readPersistedConfig(): AppConfig {
  const defaults = defaultsFromEnv()
  if (!existsSync(configFilePath)) return defaults

  try {
    const persisted = JSON.parse(readFileSync(configFilePath, 'utf-8'))
    return {
      ...defaults,
      ...persisted,
      siliconflow: { ...defaults.siliconflow, ...persisted.siliconflow },
      groq: { ...defaults.groq, ...persisted.groq },
      audio: { ...defaults.audio, ...persisted.audio },
      // service 是部署地址，始终读 .env 默认值，不被持久化配置覆盖——
      // 否则早期版本存进去的 localhost 会一直挡住新的 127.0.0.1。
      service: defaults.service,
      streaming: pickStreaming({ ...defaults.streaming, ...persisted.streaming }),
      llm: pickLlm({ ...defaults.llm, ...persisted.llm }),
      notification: { ...defaults.notification, ...persisted.notification },
      // 配置文件可能是手改的或来自更早的版本，存着一个不合法（甚至根本触发不了）
      // 的组合。这里兜回默认值，避免热键静默失效、用户完全找不到原因。
      hotkey: sanitizeHotkey(persisted.hotkey),
    }
  } catch {
    return defaults
  }
}

function sanitizeHotkey(value: unknown): Hotkey {
  if (!value || typeof value !== 'object') return DEFAULT_HOTKEY
  const candidate = value as Partial<Hotkey>
  if (typeof candidate.key !== 'string' || !Array.isArray(candidate.modifiers)) {
    return DEFAULT_HOTKEY
  }
  const hotkey: Hotkey = {
    key: candidate.key,
    modifiers: candidate.modifiers.filter(isModifier),
  }
  return validateHotkey(hotkey).ok ? hotkey : DEFAULT_HOTKEY
}

// 老版本存过 temperature / maxTokens，现在不再传给服务端。只按当前字段取值，
// 顺手把这些遗留键从磁盘上清掉，免得配置文件里一直留着看不懂的死字段。
function pickLlm(llm: AppConfig['llm'] & Record<string, unknown>): AppConfig['llm'] {
  return {
    enabled: llm.enabled,
    apiKey: llm.apiKey,
    apiBase: llm.apiBase,
    model: llm.model,
    customPrompt: llm.customPrompt,
  }
}

// 同理：早期版本把 DASHSCOPE_API_KEY 存进了 streaming，接入转录服务后不再需要，
// 这里按当前字段白名单取值，把遗留的 dashscopeApiKey 清掉。
function pickStreaming(
  streaming: AppConfig['streaming'] & Record<string, unknown>,
): AppConfig['streaming'] {
  return {
    enabled: streaming.enabled,
    provider: streaming.provider,
    paraformerModel: streaming.paraformerModel,
    languageHints: streaming.languageHints,
    semanticPunctuation: streaming.semanticPunctuation,
    disfluencyRemoval: streaming.disfluencyRemoval,
  }
}

function writePersistedConfig(next: AppConfig): void {
  writeFileSync(configFilePath, JSON.stringify(next, null, 2), 'utf-8')
}

// mutable so existing `config.xxx` reads elsewhere stay in sync after a settings save
export const config: AppConfig = readPersistedConfig()

export function getConfig(): AppConfig {
  return config
}

export function updateConfig(partial: Partial<AppConfig>): AppConfig {
  const merged: AppConfig = {
    ...config,
    ...partial,
    siliconflow: { ...config.siliconflow, ...partial.siliconflow },
    groq: { ...config.groq, ...partial.groq },
    audio: { ...config.audio, ...partial.audio },
    service: config.service,
    streaming: { ...config.streaming, ...partial.streaming },
    llm: { ...config.llm, ...partial.llm },
    notification: { ...config.notification, ...partial.notification },
    // hotkey 整体替换而不是浅合并：修饰键数组按「新值覆盖」语义处理，
    // 合并会让"从 ⌃⇧A 改成 ⌃A"这种减少修饰键的操作改不掉。
    hotkey: partial.hotkey ? sanitizeHotkey(partial.hotkey) : config.hotkey,
  }
  Object.assign(config, merged)
  writePersistedConfig(config)
  return config
}
