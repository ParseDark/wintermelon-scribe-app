import { app, Menu, Tray, nativeImage } from 'electron'
import { join } from 'node:path'
import { is } from '@electron-toolkit/utils'

let tray: Tray | null = null

export function initTray(onOpenSettings: () => void): void {
  // dev: public/ assets are only served over the Vite dev server, not written to
  // disk, so the main process (Node, not HTTP) has to read them from source instead
  const iconPath =
    is.dev && process.env['ELECTRON_RENDERER_URL']
      ? join(__dirname, '../../src/renderer/public/icons/trayIconTemplate.png')
      : join(__dirname, '../renderer/icons/trayIconTemplate.png')
  const icon = nativeImage.createFromPath(iconPath)
  icon.setTemplateImage(true)

  tray = new Tray(icon)
  tray.setToolTip('冬瓜速记')

  const menu = Menu.buildFromTemplate([
    { label: '打开设置', click: onOpenSettings },
    { type: 'separator' },
    { label: '退出冬瓜速记', click: () => app.quit() },
  ])
  tray.setContextMenu(menu)
  tray.on('click', onOpenSettings)
}
