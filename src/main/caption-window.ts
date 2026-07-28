import { BrowserWindow, screen } from 'electron'
import { join } from 'node:path'
import { is } from '@electron-toolkit/utils'
import { IpcChannel } from '../shared/ipc'
import { pipelineEvents } from './pipeline'

let captionWindow: BrowserWindow | null = null
let hideTimer: ReturnType<typeof setTimeout> | null = null

const WINDOW_WIDTH = 440
const WINDOW_HEIGHT = 72
const BOTTOM_MARGIN = 110

function createCaptionWindow(): BrowserWindow {
  const { workArea } = screen.getPrimaryDisplay()
  const x = Math.round(workArea.x + (workArea.width - WINDOW_WIDTH) / 2)
  const y = Math.round(workArea.y + workArea.height - WINDOW_HEIGHT - BOTTOM_MARGIN)

  const win = new BrowserWindow({
    x,
    y,
    width: WINDOW_WIDTH,
    height: WINDOW_HEIGHT,
    show: false,
    frame: false,
    transparent: true,
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: false,
    alwaysOnTop: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.mjs'),
      sandbox: false,
    },
  })

  win.setAlwaysOnTop(true, 'screen-saver')
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  win.setIgnoreMouseEvents(true, { forward: true })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(`${process.env['ELECTRON_RENDERER_URL']}/caption.html`)
  } else {
    win.loadFile(join(__dirname, '../renderer/caption.html'))
  }

  return win
}

function clearHideTimer(): void {
  if (hideTimer) clearTimeout(hideTimer)
  hideTimer = null
}

function showCaption(): void {
  clearHideTimer()
  captionWindow?.showInactive()
}

function scheduleHide(delayMs: number): void {
  clearHideTimer()
  hideTimer = setTimeout(() => captionWindow?.hide(), delayMs)
}

export function initCaptionWindow(): void {
  if (!captionWindow) captionWindow = createCaptionWindow()

  pipelineEvents.on(IpcChannel.PipelineStatus, () => showCaption())
  pipelineEvents.on(IpcChannel.PipelineResult, () => scheduleHide(1800))
  pipelineEvents.on(IpcChannel.PipelineError, () => scheduleHide(2000))
}
