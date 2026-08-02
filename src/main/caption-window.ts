import { BrowserWindow, screen } from 'electron'
import { join } from 'node:path'
import { is } from '@electron-toolkit/utils'
import { IpcChannel } from '../shared/ipc'
import { pipelineEvents } from './pipeline'

let captionWindow: BrowserWindow | null = null
let hideTimer: ReturnType<typeof setTimeout> | null = null

// 胶囊最宽可占屏幕工作区的 70%。窗口本身按这个上限铺开，胶囊在其中居中并
// 随文字长度自适应（见 caption.css 的 max-width: 100%），因此窗口宽度只是
// 「可生长的上限」，不是胶囊的实际视觉宽度。
const MAX_WIDTH_RATIO = 0.7
// 文字很短时也不至于窄到放不下图标 + 一两个字。
const MIN_WINDOW_WIDTH = 460
// 比胶囊本体高一截，留给发光描边、弹入时的位移和缩放，否则会被窗口边缘裁掉。
const WINDOW_HEIGHT = 88
const BOTTOM_MARGIN = 104
// 错误文案（"…请在设置里填写 API Key"）比结果预览长，也更需要读完，给得比
// 成功态的 1800ms 宽裕些。renderer 侧 Caption.tsx 用同样的时长收起内容。
const ERROR_VISIBLE_MS = 3600

function captionWindowWidth(workAreaWidth: number): number {
  return Math.max(MIN_WINDOW_WIDTH, Math.round(workAreaWidth * MAX_WIDTH_RATIO))
}

function createCaptionWindow(): BrowserWindow {
  const { workArea } = screen.getPrimaryDisplay()
  const windowWidth = captionWindowWidth(workArea.width)
  const x = Math.round(workArea.x + (workArea.width - windowWidth) / 2)
  const y = Math.round(workArea.y + workArea.height - WINDOW_HEIGHT - BOTTOM_MARGIN)

  const win = new BrowserWindow({
    x,
    y,
    width: windowWidth,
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
      // 浮窗永远不获得焦点（showInactive + focusable:false），默认的后台节流会把
      // requestAnimationFrame 降频甚至挂起，打字机和光环动画会卡住，必须关掉。
      backgroundThrottling: false,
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
  // 出错也要先 show：配置缺失这类错误在 beginRecording 里就直接返回了，从来没
  // 发过 PipelineStatus，浮窗还没显示过。只 scheduleHide 的话用户按了热键屏幕上
  // 什么都不会发生，看起来就是"静默失败"。
  pipelineEvents.on(IpcChannel.PipelineError, () => {
    showCaption()
    scheduleHide(ERROR_VISIBLE_MS)
  })
}
