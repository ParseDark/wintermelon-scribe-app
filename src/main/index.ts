import { app, BrowserWindow, ipcMain, shell } from 'electron'
import { join } from 'node:path'
import { is } from '@electron-toolkit/utils'
import {
  registerGlobalHotkey,
  unregisterGlobalHotkey,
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
import {
  activateCode,
  getAuthStatus,
  getQuota,
  requestEmailCode,
  signIn,
  signOut,
  signUp,
  verifyEmailCode,
} from './auth-service'
import { IpcChannel, type AppConfig, type LlmModelsResult } from '../shared/ipc'

let mainWindow: BrowserWindow | null = null
let isQuitting = false

function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 760,
    height: 600,
    // 布局是按固定宽度设计的（内容区 max-w-[720px]），放开缩放只会出现大片留白，
    // 所以锁死尺寸：禁用拖拽缩放，同时去掉标题栏的最大化/全屏按钮。
    resizable: false,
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

  // keep the app running in the background as a tray-accessible tool instead
  // of quitting when the settings window is dismissed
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
// 把失败作为数据返回：直接 throw 的话渲染层只能拿到被包装过的
// "Error invoking remote method ..." 字符串，没法把真实原因显示给用户。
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
ipcMain.handle(IpcChannel.AuthStatus, () => getAuthStatus())
ipcMain.handle(IpcChannel.AuthSignIn, (_event, email: string, password: string) => signIn(email, password))
ipcMain.handle(IpcChannel.AuthSignUp, (_event, email: string, password: string) => signUp(email, password))
ipcMain.handle(IpcChannel.AuthSignOut, () => signOut())
ipcMain.handle(IpcChannel.AuthQuota, () => getQuota())
ipcMain.handle(IpcChannel.AuthRequestEmailCode, (_event, email: string) => requestEmailCode(email))
ipcMain.handle(IpcChannel.AuthVerifyEmailCode, (_event, email: string, code: string) =>
  verifyEmailCode(email, code),
)
ipcMain.handle(IpcChannel.AuthActivateCode, (_event, code: string) => activateCode(code))

app.whenReady().then(() => {
  // 必须在 registerGlobalHotkey() 之前采样：uIOhook.start() 之后再读就分不清
  // "本来就有权限"和"刚授权但钩子没生效"这两种情况了。
  captureLaunchPermissions()

  mainWindow = createMainWindow()
  initCaptionWindow()
  initTray(showMainWindow)
  registerGlobalHotkey()
  initHistory()

  app.on('activate', () => {
    showMainWindow()
  })
})

app.on('before-quit', () => {
  isQuitting = true
})

app.on('window-all-closed', () => {
  // tray-resident app: windows hide instead of quitting, so this only fires
  // during an actual app.quit()
})

app.on('will-quit', () => {
  unregisterGlobalHotkey()
})
