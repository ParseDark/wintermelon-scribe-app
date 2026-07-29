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
} as const

export type PipelineStage = 'recording' | 'transcribing' | 'llm-processing' | 'pasting'

export type TranscriptionProviderLabel = 'deepgram-flux' | 'paraformer' | 'siliconflow' | 'groq'

export type StreamingProvider = 'paraformer' | 'deepgram'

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

export interface AppConfig {
  transcriptionProvider: 'siliconflow' | 'groq'
  siliconflow: { apiUrl: string; apiKey: string; model: string }
  groq: { apiUrl: string; apiKey: string; model: string }
  audio: { sampleRate: number }
  streaming: {
    enabled: boolean
    provider: StreamingProvider
    deepgramApiKey: string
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
}
