import { app, BrowserWindow, ipcMain, shell } from 'electron'
import { join } from 'node:path'
import { is } from '@electron-toolkit/utils'
import {
  registerGlobalHotkey,
  unregisterGlobalHotkey,
  isGlobalHotkeyRegistered,
  pauseGlobalHotkey,
  resumeGlobalHotkey,
} from './global-hotkey'
import { initCaptionWindow } from './caption-window'
import { initTray } from './tray'
import { getConfig, updateConfig } from './config'
import { initHistory, listHistory, deleteHistoryEntry, clearHistory } from './history'
import {
  captureLaunchPermissions,
  checkPermissions,
  relaunchApp,
  requestAccessibilityAccess,
  requestMicrophoneAccess,
} from './permissions'
import { listLlmModels } from './llm'
import { pasteToCursor } from './paste'
import { cancelCurrentRound } from './pipeline'
import { getTinyAsrStatus, initTinyAsr, stopTinyAsr } from './tinyasr'
import { initRecorderWindow } from './recorder-window'
import { IpcChannel, type AppConfig, type LlmModelsResult } from '../shared/ipc'

let mainWindow: BrowserWindow | null = null
let isQuitting = false
let permissionWatchTimer: NodeJS.Timeout | null = null

const ACCESSIBILITY_WATCH_INTERVAL_MS = 500

function startAccessibilityPermissionWatch(): void {
  let hadAccessibility = checkPermissions().accessibility

  permissionWatchTimer = setInterval(() => {
    const hasAccessibility = checkPermissions().accessibility

    if (hadAccessibility && !hasAccessibility) {
      console.warn('[permissions] 辅助功能权限已撤销，正在停止全局键盘监听')
      pauseGlobalHotkey()
      cancelCurrentRound()
      unregisterGlobalHotkey()
    }

    hadAccessibility = hasAccessibility
  }, ACCESSIBILITY_WATCH_INTERVAL_MS)

  permissionWatchTimer.unref()
}

function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 760,
    height: 600,
    resizable: true,
    minWidth: 760,
    maxWidth: 760,
    minHeight: 440,
    maximizable: false,
    fullscreenable: false,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.mjs'),
      sandbox: false,
    },
  })

  win.on('ready-to-show', () => {
    win.show()
  })

  win.on('close', (event) => {
    if (isQuitting) return
    event.preventDefault()
    win.hide()
  })

  win.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return win
}

function showMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    mainWindow = createMainWindow()
  }
  mainWindow.show()
  mainWindow.focus()
}

ipcMain.handle(IpcChannel.ConfigGet, () => getConfig())
ipcMain.handle(IpcChannel.ConfigSet, (_event, partial: Partial<AppConfig>) => updateConfig(partial))
ipcMain.handle(IpcChannel.HistoryList, () => listHistory())
ipcMain.handle(IpcChannel.HistoryDelete, (_event, id: string) => deleteHistoryEntry(id))
ipcMain.handle(IpcChannel.HistoryClear, () => clearHistory())
ipcMain.handle(IpcChannel.PermissionsCheck, () => checkPermissions())
ipcMain.handle(IpcChannel.PermissionsRequestAccessibility, () => {
  requestAccessibilityAccess()
  return checkPermissions()
})
ipcMain.handle(IpcChannel.PermissionsRequestMicrophone, async () => {
  await requestMicrophoneAccess()
  return checkPermissions()
})
ipcMain.handle(IpcChannel.AppRelaunch, () => relaunchApp())
ipcMain.handle(IpcChannel.AppVersion, () => app.getVersion())
ipcMain.handle(
  IpcChannel.LlmListModels,
  async (_event, apiBase: string, apiKey: string): Promise<LlmModelsResult> => {
    try {
      return { ok: true, models: await listLlmModels(apiBase, apiKey) }
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) }
    }
  },
)
ipcMain.handle(IpcChannel.HotkeyPause, () => pauseGlobalHotkey())
ipcMain.handle(IpcChannel.HotkeyResume, () => resumeGlobalHotkey())
ipcMain.handle(IpcChannel.PasteText, (_event, text: string) => pasteToCursor(text))
ipcMain.handle(IpcChannel.TinyAsrStatus, () => getTinyAsrStatus())

app.whenReady().then(() => {
  captureLaunchPermissions()

  // 后台预热内置 TinyASR 引擎和隐藏录音窗口，用户首次按下热键即可立即开始录音与识别。
  initTinyAsr()
  initRecorderWindow()

  mainWindow = createMainWindow()
  initCaptionWindow()
  initTray(showMainWindow)
  if (checkPermissions().accessibility) registerGlobalHotkey()
  startAccessibilityPermissionWatch()
  initHistory()

  app.on('activate', () => {
    showMainWindow()
  })
})

app.on('before-quit', () => {
  isQuitting = true
})

app.on('window-all-closed', () => {
  // tray-resident app: windows hide instead of quitting
})

app.on('will-quit', () => {
  if (permissionWatchTimer) {
    clearInterval(permissionWatchTimer)
    permissionWatchTimer = null
  }
  if (isGlobalHotkeyRegistered()) unregisterGlobalHotkey()
  stopTinyAsr()
})
