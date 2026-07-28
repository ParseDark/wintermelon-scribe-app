import { BrowserWindow, ipcMain } from 'electron'
import { join } from 'node:path'
import { is } from '@electron-toolkit/utils'
import { config } from './config'
import { IpcChannel } from '../shared/ipc'
import { isFluxConfigured, pushAudioChunk } from './flux-transcription'

let recorderWindow: BrowserWindow | null = null
let resolveStop: ((audio: Buffer) => void) | null = null

function createRecorderWindow(): BrowserWindow {
  const win = new BrowserWindow({
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/recorder.mjs'),
      sandbox: false,
    },
  })

  const query = `?sampleRate=${config.audio.sampleRate}&streaming=${isFluxConfigured() ? '1' : '0'}`
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(`${process.env['ELECTRON_RENDERER_URL']}/recorder.html${query}`)
  } else {
    win.loadFile(join(__dirname, '../renderer/recorder.html'), { search: query })
  }

  return win
}

ipcMain.on('recorder:stopped', (_event, chunk: ArrayBuffer | null) => {
  resolveStop?.(chunk ? Buffer.from(chunk) : Buffer.alloc(0))
  resolveStop = null
})

ipcMain.on(IpcChannel.AudioChunk, (_event, chunk: ArrayBuffer) => {
  pushAudioChunk(chunk)
})

export function startMicRecording(): void {
  if (!recorderWindow) recorderWindow = createRecorderWindow()
  recorderWindow.webContents.send(IpcChannel.RecordingStart)
}

export function stopMicRecording(): Promise<Buffer> {
  return new Promise((resolve) => {
    resolveStop = resolve
    recorderWindow?.webContents.send(IpcChannel.RecordingStop)
  })
}
