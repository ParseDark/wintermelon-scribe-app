import { shell, systemPreferences } from 'electron'
import type { PermissionsStatus } from '../shared/ipc'

export function checkPermissions(): PermissionsStatus {
  const microphone = systemPreferences.getMediaAccessStatus('microphone')
  const accessibility = systemPreferences.isTrustedAccessibilityClient(false)
  return { microphone, accessibility }
}

export async function requestMicrophoneAccess(): Promise<void> {
  // not-determined 时 askForMediaAccess 会弹出系统授权框；一旦用户拒绝过，
  // 系统不再弹窗，此时只能引导他去"系统设置 → 隐私与安全性 → 麦克风"手动开启。
  if (systemPreferences.getMediaAccessStatus('microphone') === 'not-determined') {
    await systemPreferences.askForMediaAccess('microphone')
    return
  }
  await shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone')
}

export function requestAccessibilityAccess(): void {
  // 传 true 会触发系统的"辅助功能"授权提示/跳转面板，这是 Electron 官方支持的
  // 触发方式，不需要额外用 shell.openExternal 跳 URL scheme。
  systemPreferences.isTrustedAccessibilityClient(true)
}
