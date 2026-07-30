export const IpcChannel = {
  RecordingStart: 'recording:start',
  RecordingStop: 'recording:stop',
  RecordingAudioData: 'recording:audio-data',
  AudioChunk: 'recording:audio-chunk',
  StreamingTranscript: 'streaming:transcript',
  PipelineStatus: 'pipeline:status',
  PipelineResult: 'pipeline:result',
  PipelineError: 'pipeline:error',
  ConfigGet: 'config:get',
  ConfigSet: 'config:set',
  HistoryList: 'history:list',
  HistoryDelete: 'history:delete',
  HistoryClear: 'history:clear',
  PermissionsCheck: 'permissions:check',
  PermissionsRequestAccessibility: 'permissions:request-accessibility',
  PermissionsRequestMicrophone: 'permissions:request-microphone',
  HotkeyPause: 'hotkey:pause',
  HotkeyResume: 'hotkey:resume',
  PasteText: 'paste:text',
} as const

export type PipelineStage = 'recording' | 'transcribing' | 'llm-processing' | 'pasting'

export type TranscriptionProviderLabel = 'paraformer' | 'siliconflow' | 'groq'

export type StreamingProvider = 'paraformer'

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

export interface PermissionsStatus {
  microphone: 'not-determined' | 'granted' | 'denied' | 'restricted' | 'unknown'
  accessibility: boolean
}

export interface AppConfig {
  transcriptionProvider: 'siliconflow' | 'groq'
  siliconflow: { apiUrl: string; apiKey: string; model: string }
  groq: { apiUrl: string; apiKey: string; model: string }
  audio: { sampleRate: number }
  streaming: {
    enabled: boolean
    provider: StreamingProvider
    dashscopeApiKey: string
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
    temperature: number
    maxTokens: number
    customPrompt: string
  }
  notification: { enabled: boolean; soundEnabled: boolean }
  onboarded: boolean
}
