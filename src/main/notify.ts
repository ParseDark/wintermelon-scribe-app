import { Notification } from 'electron'
import { spawn } from 'node:child_process'
import { config } from './config'

export function notify(title: string, body: string): void {
  if (!config.notification.enabled) return
  if (!Notification.isSupported()) return

  new Notification({
    title,
    body,
    silent: !config.notification.soundEnabled,
  }).show()
}

/**
 * 按下/松开热键时的轻量提示音，跟系统通知无关（通知只在转写完成/出错时弹）。
 * 复用同一个 notification.soundEnabled 开关，不额外加设置项。用 afplay 播系统
 * 自带音效，macOS-only，跟本项目其余部分一样不考虑跨平台。
 */
export function playCue(kind: 'start' | 'stop'): void {
  if (!config.notification.soundEnabled) return
  const file = kind === 'start' ? '/System/Library/Sounds/Tink.aiff' : '/System/Library/Sounds/Pop.aiff'
  const child = spawn('afplay', [file], { stdio: 'ignore' })
  child.on('error', (error) => console.error('[notify] 播放提示音失败', error))
}
