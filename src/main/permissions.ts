import { systemPreferences } from 'electron'
import type { PermissionsStatus } from '../shared/ipc'

export function checkPermissions(): PermissionsStatus {
  const microphone = systemPreferences.getMediaAccessStatus('microphone')
  const accessibility = systemPreferences.isTrustedAccessibilityClient(false)
  return { microphone, accessibility }
}

export function requestAccessibilityAccess(): void {
  // 传 true 会触发系统的"辅助功能"授权提示/跳转面板，这是 Electron 官方支持的
  // 触发方式，不需要额外用 shell.openExternal 跳 URL scheme。
  systemPreferences.isTrustedAccessibilityClient(true)
}
