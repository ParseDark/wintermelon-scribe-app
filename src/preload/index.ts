import { contextBridge, ipcRenderer } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'
import {
  IpcChannel,
  type PipelineStatusPayload,
  type PipelineResultPayload,
  type PipelineErrorPayload,
  type StreamingTranscriptPayload,
  type AppConfig,
} from '../shared/ipc'

const scribeBridge = {
  onPipelineStatus: (callback: (payload: PipelineStatusPayload) => void) =>
    ipcRenderer.on(IpcChannel.PipelineStatus, (_event, payload) => callback(payload)),
  onPipelineResult: (callback: (payload: PipelineResultPayload) => void) =>
    ipcRenderer.on(IpcChannel.PipelineResult, (_event, payload) => callback(payload)),
  onPipelineError: (callback: (payload: PipelineErrorPayload) => void) =>
    ipcRenderer.on(IpcChannel.PipelineError, (_event, payload) => callback(payload)),
  onStreamingTranscript: (callback: (payload: StreamingTranscriptPayload) => void) =>
    ipcRenderer.on(IpcChannel.StreamingTranscript, (_event, payload) => callback(payload)),
  getConfig: (): Promise<AppConfig> => ipcRenderer.invoke(IpcChannel.ConfigGet),
  setConfig: (partial: Partial<AppConfig>): Promise<AppConfig> =>
    ipcRenderer.invoke(IpcChannel.ConfigSet, partial),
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
