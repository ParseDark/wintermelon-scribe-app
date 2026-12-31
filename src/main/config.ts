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
    audio: {
      sampleRate: Number(process.env.AUDIO_SAMPLE_RATE || '16000'),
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
    const persisted = JSON.parse(readFileSync(configFilePath, 'utf-8')) as Record<string, unknown>
    const persistedAudio =
      persisted.audio && typeof persisted.audio === 'object' ? persisted.audio : {}
    const persistedLlm =
      persisted.llm && typeof persisted.llm === 'object'
        ? (persisted.llm as Partial<AppConfig['llm']>)
        : {}
    const persistedNotification =
      persisted.notification && typeof persisted.notification === 'object'
        ? persisted.notification
        : {}

    // 仅保留当前字段，自动丢弃早期版本的 transcriptionProvider / siliconflow / groq / service / streaming。
    return {
      audio: { ...defaults.audio, ...persistedAudio },
      llm: pickLlm({ ...defaults.llm, ...persistedLlm }),
      notification: { ...defaults.notification, ...persistedNotification },
      hotkey: sanitizeHotkey(persisted.hotkey),
      onboarded: typeof persisted.onboarded === 'boolean' ? persisted.onboarded : defaults.onboarded,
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

function pickLlm(llm: AppConfig['llm'] & Record<string, unknown>): AppConfig['llm'] {
  return {
    enabled: llm.enabled,
    apiKey: llm.apiKey,
    apiBase: llm.apiBase,
    model: llm.model,
    customPrompt: llm.customPrompt,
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
    audio: { ...config.audio, ...partial.audio },
    llm: { ...config.llm, ...partial.llm },
    notification: { ...config.notification, ...partial.notification },
    hotkey: partial.hotkey ? sanitizeHotkey(partial.hotkey) : config.hotkey,
  }
  Object.assign(config, merged)
  writePersistedConfig(config)
  return config
}
