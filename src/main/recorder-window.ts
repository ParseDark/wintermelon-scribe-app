import { BrowserWindow, ipcMain } from 'electron'
import { join } from 'node:path'
import { is } from '@electron-toolkit/utils'
import { config } from './config'
import { IpcChannel } from '../shared/ipc'
import { isStreamingConfigured, pushStreamingChunk } from './streaming'

let recorderWindow: BrowserWindow | null = null
let resolveStop: ((audio: Buffer) => void) | null = null
// stopMicRecording 可能在录音器窗口还没跑到注册 RecordingStop 监听器之前就被
// 调用（按键极短时）；提前发送会被丢弃，永远等不到 recorder:stopped。用这个
// Promise 让 stop 先等 start 真正送达，再发送停止指令。
let recorderReady: Promise<void> | null = null

function createRecorderWindow(): BrowserWindow {
  const win = new BrowserWindow({
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/recorder.mjs'),
      sandbox: false,
    },
  })

  const query = `?sampleRate=${config.audio.sampleRate}&streaming=${isStreamingConfigured() ? '1' : '0'}`
  console.log(`[recorder-window] creating with query=${query}`)
  win.webContents.on('console-message', (_event, _level, message) => {
    console.log(`[recorder-window console] ${message}`)
  })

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
  try {
    pushStreamingChunk(chunk)
  } catch (error) {
    console.error('[recorder-window] 转发音频块失败', error)
  }
})

export function startMicRecording(): void {
  // recreate every time: the recorder window's streaming/sampleRate mode is baked
  // into its URL query at load time, so a stale window would silently keep using
  // whatever config was active when it was first created.
  if (recorderWindow) {
    recorderWindow.destroy()
    recorderWindow = null
  }
  recorderWindow = createRecorderWindow()
  const win = recorderWindow
  recorderReady = new Promise((resolve) => {
    win.webContents.once('did-finish-load', () => {
      win.webContents.send(IpcChannel.RecordingStart)
      resolve()
    })
  })
}

export async function stopMicRecording(): Promise<Buffer> {
  await recorderReady
  return new Promise((resolve) => {
    resolveStop = resolve
    recorderWindow?.webContents.send(IpcChannel.RecordingStop)
  })
}
