import type {
  AppConfig,
  PipelineErrorPayload,
  PipelineResultPayload,
  PipelineStatusPayload,
  StreamingTranscriptPayload,
  HistoryEntry,
  PermissionsStatus,
  LlmModelsResult,
  TinyAsrStatus,
} from '../../shared/ipc'

interface ScribeBridge {
  onPipelineStatus: (callback: (payload: PipelineStatusPayload) => void) => () => void
  onPipelineResult: (callback: (payload: PipelineResultPayload) => void) => () => void
  onPipelineError: (callback: (payload: PipelineErrorPayload) => void) => () => void
  onPipelineCancelled: (callback: () => void) => () => void
  onStreamingTranscript: (callback: (payload: StreamingTranscriptPayload) => void) => () => void
  getConfig: () => Promise<AppConfig>
  setConfig: (partial: Partial<AppConfig>) => Promise<AppConfig>
  listHistory: () => Promise<HistoryEntry[]>
  deleteHistoryEntry: (id: string) => Promise<HistoryEntry[]>
  clearHistory: () => Promise<HistoryEntry[]>
  checkPermissions: () => Promise<PermissionsStatus>
  requestAccessibilityAccess: () => Promise<PermissionsStatus>
  requestMicrophoneAccess: () => Promise<PermissionsStatus>
  relaunchApp: () => Promise<void>
  getAppVersion: () => Promise<string>
  listLlmModels: (apiBase: string, apiKey: string) => Promise<LlmModelsResult>
  pauseHotkey: () => Promise<void>
  resumeHotkey: () => Promise<void>
  pasteText: (text: string) => Promise<boolean>
  getTinyAsrStatus: () => Promise<TinyAsrStatus>
}

declare global {
  interface Window {
    scribeBridge: ScribeBridge
  }
}

export {}
