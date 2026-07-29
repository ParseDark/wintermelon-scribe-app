import { Notification } from 'electron'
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
