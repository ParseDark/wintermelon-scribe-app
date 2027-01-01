import type { Hotkey } from './hotkey'

export const IpcChannel = {
  RecordingStart: 'recording:start',
  RecordingStop: 'recording:stop',
  AudioChunk: 'recording:audio-chunk',
  StreamingTranscript: 'streaming:transcript',
  PipelineStatus: 'pipeline:status',
  PipelineResult: 'pipeline:result',
  PipelineError: 'pipeline:error',
  PipelineCancelled: 'pipeline:cancelled',
  ConfigGet: 'config:get',
  ConfigSet: 'config:set',
  HistoryList: 'history:list',
  HistoryDelete: 'history:delete',
  HistoryClear: 'history:clear',
  PermissionsCheck: 'permissions:check',
  PermissionsRequestAccessibility: 'permissions:request-accessibility',
  PermissionsRequestMicrophone: 'permissions:request-microphone',
  AppRelaunch: 'app:relaunch',
  AppVersion: 'app:version',
  LlmListModels: 'llm:list-models',
  HotkeyPause: 'hotkey:pause',
  HotkeyResume: 'hotkey:resume',
  PasteText: 'paste:text',
  TinyAsrStatus: 'tinyasr:status',
} as const

export const DEFAULT_LLM_PROMPT =
  '你会接收到一些语音转录后的文本，请帮我优化一下，保留原意和用词不变，去掉语气词，使其更清晰、正式、流畅。只输出最终的文本：'

export type PipelineStage = 'recording' | 'transcribing' | 'llm-processing' | 'pasting'

// 历史记录可能包含旧版本写下的 provider，这里保留兼容字符串供 UI 展示，新记录统一为 'tinyasr'。
export type TranscriptionProviderLabel = 'tinyasr' | 'paraformer' | 'siliconflow' | 'groq'

export interface TinyAsrStatus {
  state: 'starting' | 'ready' | 'error'
  port: number | null
  error?: string
}

export interface PipelineStatusPayload {
  stage: PipelineStage
  provider?: TranscriptionProviderLabel
}

export interface PipelineResultPayload {
  rawText: string
  finalText: string
  recordTime: number
  inferenceTime: number
  llmTime: number
  llmApplied: boolean
  pasteSuccess: boolean
}

export interface PipelineErrorPayload {
  stage: 'recording' | 'transcribing' | 'llm-processing' | 'pasting'
  message: string
}

export interface StreamingTranscriptPayload {
  text: string
  isFinal: boolean
}

export interface HistoryEntry {
  id: string
  timestamp: number
  rawText: string
  finalText: string
  provider: TranscriptionProviderLabel | null
  llmApplied: boolean
  pasteSuccess: boolean
  success: boolean
  errorMessage?: string
  recordTime?: number
  inferenceTime?: number
  llmTime?: number
}

export type LlmModelsResult = { ok: true; models: string[] } | { ok: false; message: string }

export interface PermissionsStatus {
  microphone: 'not-determined' | 'granted' | 'denied' | 'restricted' | 'unknown'
  accessibility: boolean
  // 辅助功能是在本次运行期间才授权的：全局键盘钩子已经以"无权限"的状态启动，
  // 必须重启应用热键才会真正生效。
  needsRestart: boolean
}

export interface AppConfig {
  audio: { sampleRate: number }
  llm: {
    enabled: boolean
    apiKey: string
    apiBase: string
    model: string
    customPrompt: string
  }
  notification: { enabled: boolean; soundEnabled: boolean }
  hotkey: Hotkey
  onboarded: boolean
}
