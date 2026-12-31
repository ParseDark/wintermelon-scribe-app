import { contextBridge, ipcRenderer } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'
import {
  IpcChannel,
  type PipelineStatusPayload,
  type PipelineResultPayload,
  type PipelineErrorPayload,
  type StreamingTranscriptPayload,
  type AppConfig,
  type HistoryEntry,
  type PermissionsStatus,
  type LlmModelsResult,
  type TinyAsrStatus,
} from '../shared/ipc'

function subscribe<T>(channel: string, callback: (payload: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, payload: T): void => callback(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const scribeBridge = {
  onPipelineStatus: (callback: (payload: PipelineStatusPayload) => void) =>
    subscribe(IpcChannel.PipelineStatus, callback),
  onPipelineResult: (callback: (payload: PipelineResultPayload) => void) =>
    subscribe(IpcChannel.PipelineResult, callback),
  onPipelineError: (callback: (payload: PipelineErrorPayload) => void) =>
    subscribe(IpcChannel.PipelineError, callback),
  onPipelineCancelled: (callback: () => void) => subscribe(IpcChannel.PipelineCancelled, callback),
  onStreamingTranscript: (callback: (payload: StreamingTranscriptPayload) => void) =>
    subscribe(IpcChannel.StreamingTranscript, callback),
  getConfig: (): Promise<AppConfig> => ipcRenderer.invoke(IpcChannel.ConfigGet),
  setConfig: (partial: Partial<AppConfig>): Promise<AppConfig> =>
    ipcRenderer.invoke(IpcChannel.ConfigSet, partial),
  listHistory: (): Promise<HistoryEntry[]> => ipcRenderer.invoke(IpcChannel.HistoryList),
  deleteHistoryEntry: (id: string): Promise<HistoryEntry[]> =>
    ipcRenderer.invoke(IpcChannel.HistoryDelete, id),
  clearHistory: (): Promise<HistoryEntry[]> => ipcRenderer.invoke(IpcChannel.HistoryClear),
  checkPermissions: (): Promise<PermissionsStatus> => ipcRenderer.invoke(IpcChannel.PermissionsCheck),
  requestAccessibilityAccess: (): Promise<PermissionsStatus> =>
    ipcRenderer.invoke(IpcChannel.PermissionsRequestAccessibility),
  requestMicrophoneAccess: (): Promise<PermissionsStatus> =>
    ipcRenderer.invoke(IpcChannel.PermissionsRequestMicrophone),
  relaunchApp: (): Promise<void> => ipcRenderer.invoke(IpcChannel.AppRelaunch),
  getAppVersion: (): Promise<string> => ipcRenderer.invoke(IpcChannel.AppVersion),
  listLlmModels: (apiBase: string, apiKey: string): Promise<LlmModelsResult> =>
    ipcRenderer.invoke(IpcChannel.LlmListModels, apiBase, apiKey),
  pauseHotkey: (): Promise<void> => ipcRenderer.invoke(IpcChannel.HotkeyPause),
  resumeHotkey: (): Promise<void> => ipcRenderer.invoke(IpcChannel.HotkeyResume),
  pasteText: (text: string): Promise<boolean> => ipcRenderer.invoke(IpcChannel.PasteText, text),
  getTinyAsrStatus: (): Promise<TinyAsrStatus> => ipcRenderer.invoke(IpcChannel.TinyAsrStatus),
}

if (process.contextIsolated) {
  contextBridge.exposeInMainWorld('electron', electronAPI)
  contextBridge.exposeInMainWorld('scribeBridge', scribeBridge)
} else {
  // @ts-expect-error non-isolated fallback
  window.electron = electronAPI
  // @ts-expect-error non-isolated fallback
  window.scribeBridge = scribeBridge
}
