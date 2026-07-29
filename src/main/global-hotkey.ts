import { uIOhook, UiohookKey } from 'uiohook-napi'
import { beginRecording, endRecordingAndProcess, isRecording } from './pipeline'

// uiohook 只是旁路监听，不会吞掉按键，因此这里的按下状态完全依赖能否收到成对的
// keyup。实际使用中 keyup 经常丢失（切换前台应用、系统抢占快捷键、粘贴时注入的
// 合成 ⌘V 等），一旦标志位残留为 true，下一次单独按 Ctrl 就会被误判成热键，
// 从而在光标处凭空粘贴出上一轮的文字。
const CTRL_KEYCODES = new Set<number>([UiohookKey.Ctrl, UiohookKey.CtrlRight])

let ctrlDown = false
let slashDown = false
let hotkeyActive = false
let paused = false

function clearKeyState(): void {
  ctrlDown = false
  slashDown = false
}

export function pauseGlobalHotkey(): void {
  paused = true
  clearKeyState()
}

export function resumeGlobalHotkey(): void {
  paused = false
}

export function registerGlobalHotkey(): void {
  uIOhook.on('keydown', (event) => {
    if (paused) return

    if (CTRL_KEYCODES.has(event.keycode)) ctrlDown = true
    else if (event.keycode === UiohookKey.Slash) slashDown = true
    else {
      // 任何其他按键都说明用户在正常打字，此时残留的组合键状态一定是过期的。
      // 清掉它们可以避免下一次按 Ctrl 时误触发。
      if (!hotkeyActive) clearKeyState()
      return
    }

    if (ctrlDown && slashDown && !hotkeyActive && !isRecording()) {
      hotkeyActive = true
      beginRecording()
    }
  })

  uIOhook.on('keyup', (event) => {
    if (CTRL_KEYCODES.has(event.keycode)) ctrlDown = false
    if (event.keycode === UiohookKey.Slash) slashDown = false

    if (hotkeyActive && !(ctrlDown && slashDown)) {
      hotkeyActive = false
      // 录音结束后立即把状态清零，不再等待可能永远收不到的另一半 keyup。
      clearKeyState()
      void endRecordingAndProcess()
    }
  })

  uIOhook.start()
}

export function unregisterGlobalHotkey(): void {
  uIOhook.stop()
  clearKeyState()
  hotkeyActive = false
}
