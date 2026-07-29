import { app } from 'electron'
import { config as loadDotenv } from 'dotenv'
import { join } from 'node:path'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import type { AppConfig } from '../shared/ipc'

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
    streaming: {
      enabled: bool(process.env.STREAMING_ENABLED, true),
      // 默认走阿里云 paraformer-realtime-v2：中文场景下延迟明显低于 Deepgram Flux
      provider: (process.env.STREAMING_PROVIDER || 'paraformer').toLowerCase() === 'deepgram'
        ? 'deepgram'
        : 'paraformer',
      deepgramApiKey: process.env.DEEPGRAM_API_KEY || '',
      dashscopeApiKey: process.env.DASHSCOPE_API_KEY || '',
      paraformerModel: process.env.ALIYUN_STT_MODEL || 'paraformer-realtime-v2',
      languageHints: (process.env.ALIYUN_STT_LANGUAGE_HINTS || 'zh,en')
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean),
      semanticPunctuation: bool(process.env.ALIYUN_STT_SEMANTIC_PUNCTUATION_ENABLED, false),
      disfluencyRemoval: bool(process.env.ALIYUN_STT_DISFLUENCY_REMOVAL_ENABLED, false),
    },
    llm: {
      enabled: bool(process.env.LLM_ENABLED, true),
      apiKey: process.env.OPENAI_API_KEY || '',
      apiBase: process.env.OPENAI_API_BASE || 'https://api.openai.com/v1',
      model: process.env.OPENAI_MODEL || 'gpt-3.5-turbo',
      temperature: Number(process.env.LLM_TEMPERATURE || '0.7'),
      maxTokens: Number(process.env.LLM_MAX_TOKENS || '1000'),
      customPrompt: process.env.LLM_CUSTOM_PROMPT || '',
    },
    notification: {
      enabled: bool(process.env.NOTIFICATION_ENABLED, true),
      soundEnabled: bool(process.env.NOTIFICATION_SOUND_ENABLED, true),
    },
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
      streaming: { ...defaults.streaming, ...persisted.streaming },
      llm: { ...defaults.llm, ...persisted.llm },
      notification: { ...defaults.notification, ...persisted.notification },
    }
  } catch {
    return defaults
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
    streaming: { ...config.streaming, ...partial.streaming },
    llm: { ...config.llm, ...partial.llm },
    notification: { ...config.notification, ...partial.notification },
  }
  Object.assign(config, merged)
  writePersistedConfig(config)
  return config
}
