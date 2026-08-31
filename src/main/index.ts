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
let permissionWatchTimer: NodeJS.Timeout | null = null

const ACCESSIBILITY_WATCH_INTERVAL_MS = 500

function startAccessibilityPermissionWatch(): void {
  let hadAccessibility = checkPermissions().accessibility

  permissionWatchTimer = setInterval(() => {
    const hasAccessibility = checkPermissions().accessibility

    // 只处理 true -> false。运行期间重新授权仍要求重启，不能在同一进程里重建
    // uIOhook；这样可以避开 TCC 切换过程中反复创建/销毁原生 event tap。
    if (hadAccessibility && !hasAccessibility) {
      console.warn('[permissions] 辅助功能权限已撤销，正在停止全局键盘监听')
      pauseGlobalHotkey()
      cancelCurrentRound()
      unregisterGlobalHotkey()
    }

    hadAccessibility = hasAccessibility
  }, ACCESSIBILITY_WATCH_INTERVAL_MS)

  // 这个定时器不应单独阻止 Node/Electron 进程退出。
  permissionWatchTimer.unref()
}

function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 760,
    height: 600,
    // 布局是按固定宽度设计的（内容区 max-w-[720px]），只开放纵向拖拽，避免横向
    // 拉伸破坏页面布局；高度变化由页面内部的 overflow-y-auto 自适应处理。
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
ipcMain.handle(IpcChannel.AppVersion, () => app.getVersion())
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
  // 未授权时不要创建原生 CGEventTap。之后即使用户在本次运行中授权，也通过现有
  // needsRestart 流程重启后再启动监听，避免在 TCC 状态切换中操作 event tap。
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
  // tray-resident app: windows hide instead of quitting, so this only fires
  // during an actual app.quit()
})

app.on('will-quit', () => {
  if (permissionWatchTimer) {
    clearInterval(permissionWatchTimer)
    permissionWatchTimer = null
  }
  if (isGlobalHotkeyRegistered()) unregisterGlobalHotkey()
})
