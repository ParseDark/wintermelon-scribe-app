import { app, BrowserWindow, ipcMain, shell } from 'electron'
import { join } from 'node:path'
import { is } from '@electron-toolkit/utils'
import { registerGlobalHotkey, unregisterGlobalHotkey } from './global-hotkey'
import { initCaptionWindow } from './caption-window'
import { initTray } from './tray'
import { getConfig, updateConfig } from './config'
import { IpcChannel, type AppConfig } from '../shared/ipc'

let mainWindow: BrowserWindow | null = null
let isQuitting = false

function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 480,
    height: 640,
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

app.whenReady().then(() => {
  mainWindow = createMainWindow()
  initCaptionWindow()
  initTray(showMainWindow)
  registerGlobalHotkey()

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
