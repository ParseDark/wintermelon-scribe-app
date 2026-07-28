import { contextBridge, ipcRenderer } from 'electron'
import { IpcChannel } from '../shared/ipc'

contextBridge.exposeInMainWorld('recorderBridge', {
  onStart: (callback: () => void) => ipcRenderer.on(IpcChannel.RecordingStart, callback),
  onStop: (callback: () => void) => ipcRenderer.on(IpcChannel.RecordingStop, callback),
  sendStopped: (chunk: ArrayBuffer | null) => ipcRenderer.send('recorder:stopped', chunk),
  sendAudioChunk: (chunk: ArrayBuffer) => ipcRenderer.send(IpcChannel.AudioChunk, chunk),
})
