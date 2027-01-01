import { invoke } from '@tauri-apps/api/core'
import { listen, type UnlistenFn } from '@tauri-apps/api/event'
import type {
  AppConfig,
  HistoryEntry,
  LlmModelsResult,
  PermissionsStatus,
  PipelineErrorPayload,
  PipelineResultPayload,
  PipelineStatusPayload,
  StreamingTranscriptPayload,
  TinyAsrStatus,
} from '../../shared/ipc'

function subscribe<T>(eventName: string, callback: (payload: T) => void): () => void {
  let active = true
  let unlisten: UnlistenFn | null = null
  void listen<T>(eventName, (event) => {
    if (active) callback(event.payload)
  }).then((fn) => {
    if (!active) fn()
    else unlisten = fn
  })
  return () => {
    active = false
    unlisten?.()
  }
}

export function installTauriBridge(): void {
  if (typeof window === 'undefined') return
  if (window.scribeBridge) return
  if (!('__TAURI_INTERNALS__' in window)) return

  window.scribeBridge = {
    onPipelineStatus: (cb: (payload: PipelineStatusPayload) => void) =>
      subscribe('pipeline:status', cb),
    onPipelineResult: (cb: (payload: PipelineResultPayload) => void) =>
      subscribe('pipeline:result', cb),
    onPipelineError: (cb: (payload: PipelineErrorPayload) => void) =>
      subscribe('pipeline:error', cb),
    onPipelineCancelled: (cb: () => void) => subscribe('pipeline:cancelled', () => cb()),
    onStreamingTranscript: (cb: (payload: StreamingTranscriptPayload) => void) =>
      subscribe('streaming:transcript', cb),
    getConfig: (): Promise<AppConfig> => invoke('config_get'),
    setConfig: (partial: Partial<AppConfig>): Promise<AppConfig> =>
      invoke('config_set', { partial }),
    listHistory: (): Promise<HistoryEntry[]> => invoke('history_list'),
    deleteHistoryEntry: (id: string): Promise<HistoryEntry[]> =>
      invoke('history_delete', { id }),
    clearHistory: (): Promise<HistoryEntry[]> => invoke('history_clear'),
    checkPermissions: (): Promise<PermissionsStatus> => invoke('permissions_check'),
    requestAccessibilityAccess: (): Promise<PermissionsStatus> =>
      invoke('permissions_request_accessibility'),
    requestMicrophoneAccess: (): Promise<PermissionsStatus> =>
      invoke('permissions_request_microphone'),
    relaunchApp: (): Promise<void> => invoke('app_relaunch'),
    getAppVersion: (): Promise<string> => invoke('app_version'),
    listLlmModels: (apiBase: string, apiKey: string): Promise<LlmModelsResult> =>
      invoke('llm_list_models', { apiBase, apiKey }),
    pauseHotkey: (): Promise<void> => invoke('hotkey_pause'),
    resumeHotkey: (): Promise<void> => invoke('hotkey_resume'),
    pasteText: (text: string): Promise<boolean> => invoke('paste_text', { text }),
    getTinyAsrStatus: (): Promise<TinyAsrStatus> => invoke('tinyasr_status'),
  }
}

installTauriBridge()
