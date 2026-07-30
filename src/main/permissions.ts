import { app, shell, systemPreferences } from 'electron'
import type { PermissionsStatus } from '../shared/ipc'

// uIOhook 在 app.whenReady() 时就 start() 了，而 macOS 的辅助功能信任状态是在
// 进程创建全局事件钩子时确定的：启动时没授权，之后在系统设置里打开也不会让
// 已经跑起来的钩子生效——热键会一直沉默，但 isTrustedAccessibilityClient 已经
// 返回 true，UI 上看起来"已授权"，非常容易误判。
// 所以要记录进程启动那一刻的授权状态：若启动时未授权、现在已授权，就说明需要
// 重启才能真正生效。
//
// 必须由 index.ts 在 whenReady 里显式调用来采样，而不是在模块顶层求值：模块
// 顶层会在 import 时执行，那时 app 还没 ready，systemPreferences 的结果不可靠。
let accessibilityGrantedAtLaunch: boolean | null = null

export function captureLaunchPermissions(): void {
  if (accessibilityGrantedAtLaunch === null) {
    accessibilityGrantedAtLaunch = systemPreferences.isTrustedAccessibilityClient(false)
  }
}

export function checkPermissions(): PermissionsStatus {
  const microphone = systemPreferences.getMediaAccessStatus('microphone')
  const accessibility = systemPreferences.isTrustedAccessibilityClient(false)
  return {
    microphone,
    accessibility,
    // 麦克风由 Chromium 每次采集时按需申请，改动即时生效，不需要重启。
    // accessibilityGrantedAtLaunch 为 null 说明还没采样过，此时不谈重启。
    needsRestart: accessibility && accessibilityGrantedAtLaunch === false,
  }
}

export function relaunchApp(): void {
  app.relaunch()
  app.exit(0)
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
