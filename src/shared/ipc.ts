import type { Hotkey } from './hotkey'

export const IpcChannel = {
  RecordingStart: 'recording:start',
  RecordingStop: 'recording:stop',
  RecordingAudioData: 'recording:audio-data',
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
  AuthStatus: 'auth:status',
  AuthSignIn: 'auth:sign-in',
  AuthSignUp: 'auth:sign-up',
  AuthSignOut: 'auth:sign-out',
  AuthQuota: 'auth:quota',
  AuthRequestEmailCode: 'auth:request-email-code',
  AuthVerifyEmailCode: 'auth:verify-email-code',
  AuthActivateCode: 'auth:activate-code',
} as const

export const DEFAULT_LLM_PROMPT =
  '你会接收到一些语音转录后的文本，请帮我优化一下，保留原意和用词不变，去掉语气词，使其更清晰、正式、流畅。只输出最终的文本：'

export type PipelineStage = 'recording' | 'transcribing' | 'llm-processing' | 'pasting'

export type TranscriptionProviderLabel = 'paraformer' | 'siliconflow' | 'groq'

export type StreamingProvider = 'paraformer'

export interface AuthStatus {
  loggedIn: boolean
  email?: string
  userId?: string
  /** 注册即发验证码；未验证前为 false。发码/验码接口只在登录后可用。 */
  emailVerified?: boolean
}

export type AuthResult = { ok: true; status: AuthStatus } | { ok: false; message: string }

export type EmailCodeResult = { ok: true } | { ok: false; message: string }

/** 激活码兑换结果：成功时带回最新额度 */
export type ActivateResult = { ok: true; quota: QuotaInfo } | { ok: false; message: string }

export interface QuotaInfo {
  totalSeconds: number
  usedSeconds: number
  availableSeconds: number | null
  resetAt: string
  maxConcurrency: number
  maxSessionSeconds: number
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
  transcriptionProvider: 'siliconflow' | 'groq'
  siliconflow: { apiUrl: string; apiKey: string; model: string }
  groq: { apiUrl: string; apiKey: string; model: string }
  audio: { sampleRate: number }
  // 语音转录服务（鉴权 + 计费 + 流式 ASR 网关）。快速模式走这里的网关。
  service: { apiUrl: string; gatewayUrl: string; authOrigin: string }
  streaming: {
    enabled: boolean
    provider: StreamingProvider
    paraformerModel: string
    languageHints: string[]
    semanticPunctuation: boolean
    disfluencyRemoval: boolean
  }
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
