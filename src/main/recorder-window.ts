import { BrowserWindow, ipcMain } from 'electron'
import { join } from 'node:path'
import { is } from '@electron-toolkit/utils'
import { config } from './config'
import { IpcChannel } from '../shared/ipc'

let recorderWindow: BrowserWindow | null = null
let resolveStop: ((audio: Buffer) => void) | null = null
let chunkListener: ((chunk: Buffer) => void) | null = null
let recorderLoaded: Promise<void> | null = null

function ensureRecorderWindow(): { win: BrowserWindow; ready: Promise<void> } {
  if (recorderWindow && !recorderWindow.isDestroyed() && recorderLoaded) {
    return { win: recorderWindow, ready: recorderLoaded }
  }

  const win = new BrowserWindow({
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/recorder.mjs'),
      sandbox: false,
    },
  })

  const query = `?sampleRate=${config.audio.sampleRate}`
  console.log(`[recorder-window] creating reusable window with query=${query}`)
  win.webContents.on('console-message', (_event, _level, message) => {
    console.log(`[recorder-window console] ${message}`)
  })
  win.on('closed', () => {
    if (recorderWindow === win) {
      recorderWindow = null
      recorderLoaded = null
    }
  })

  const ready = new Promise<void>((resolve) => {
    win.webContents.once('did-finish-load', () => resolve())
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(`${process.env['ELECTRON_RENDERER_URL']}/recorder.html${query}`)
  } else {
    win.loadFile(join(__dirname, '../renderer/recorder.html'), { search: query })
  }

  recorderWindow = win
  recorderLoaded = ready
  return { win, ready }
}

ipcMain.on('recorder:stopped', (_event, chunk: ArrayBuffer | null) => {
  resolveStop?.(chunk ? Buffer.from(chunk) : Buffer.alloc(0))
  resolveStop = null
})

ipcMain.on(IpcChannel.AudioChunk, (_event, chunk: ArrayBuffer) => {
  chunkListener?.(Buffer.from(chunk))
})

export function initRecorderWindow(): void {
  ensureRecorderWindow()
}

export function startMicRecording(onChunk?: (chunk: Buffer) => void): void {
  chunkListener = onChunk ?? null
  const { win, ready } = ensureRecorderWindow()
  void ready.then(() => {
    if (!win.isDestroyed()) {
      win.webContents.send(IpcChannel.RecordingStart)
    }
  })
}

export async function stopMicRecording(): Promise<Buffer> {
  chunkListener = null
  if (recorderLoaded) await recorderLoaded
  if (!recorderWindow || recorderWindow.isDestroyed()) return Buffer.alloc(0)
  return new Promise((resolve) => {
    resolveStop = resolve
    recorderWindow?.webContents.send(IpcChannel.RecordingStop)
  })
}
