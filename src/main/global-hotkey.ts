import { uIOhook, UiohookKey } from 'uiohook-napi'
import { beginRecording, endRecordingAndProcess, isRecording, isRoundActive, cancelCurrentRound } from './pipeline'
import { config } from './config'
import type { HotkeyModifier } from '../shared/hotkey'

// uiohook 只是旁路监听，不会吞掉按键，因此这里的按下状态完全依赖能否收到成对的
// keyup。实际使用中 keyup 经常丢失（切换前台应用、系统抢占快捷键、粘贴时注入的
// 合成 ⌘V 等），一旦标志位残留为 true，下一次单独按修饰键就会被误判成热键，
// 从而在光标处凭空粘贴出上一轮的文字。
const MODIFIER_KEYCODES: Record<HotkeyModifier, number[]> = {
  Ctrl: [UiohookKey.Ctrl, UiohookKey.CtrlRight],
  Alt: [UiohookKey.Alt, UiohookKey.AltRight],
  Shift: [UiohookKey.Shift, UiohookKey.ShiftRight],
  Meta: [UiohookKey.Meta, UiohookKey.MetaRight],
}

const KEYCODE_TABLE = UiohookKey as unknown as Record<string, number | undefined>

/** 主键名（'Slash'、'A'）→ uiohook keycode。 */
export function keycodeForKey(key: string): number | undefined {
  return KEYCODE_TABLE[key]
}

/** 某个 keycode 属于哪个修饰键；不是修饰键则返回 undefined。 */
function modifierForKeycode(keycode: number): HotkeyModifier | undefined {
  for (const [modifier, codes] of Object.entries(MODIFIER_KEYCODES)) {
    if (codes.includes(keycode)) return modifier as HotkeyModifier
  }
  return undefined
}

const modifiersDown = new Set<HotkeyModifier>()
let mainKeyDown = false
let hotkeyActive = false
let paused = false
let registered = false

function clearKeyState(): void {
  modifiersDown.clear()
  mainKeyDown = false
}

export function pauseGlobalHotkey(): void {
  paused = true
  clearKeyState()
}

export function resumeGlobalHotkey(): void {
  paused = false
}

/**
 * 当前配置的组合是否已经按齐。
 *
 * 要求「修饰键集合完全相等」而不是「包含」：否则设成 ⌃/ 时，按 ⌘⌃/（比如某个应用
 * 自己的快捷键）也会误触发录音。
 */
function isHotkeySatisfied(): boolean {
  const required = config.hotkey.modifiers
  if (!mainKeyDown) return false
  if (modifiersDown.size !== required.length) return false
  return required.every((modifier) => modifiersDown.has(modifier))
}

export function registerGlobalHotkey(): void {
  // uIOhook 的原生实现不支持安全地重复 start。权限变化和应用退出可能从不同路径
  // 触发清理，因此这里和 unregister 都必须是幂等的。
  if (registered) return

  uIOhook.on('keydown', (event) => {
    if (paused) return

    // 只在浮窗可见（正在录音/识别/润色/粘贴）时响应，其余时候完全放行——
    // uiohook 是旁路监听，不吞按键，这里不处理就等于对全局其他应用没有任何
    // 影响，用户在别处按 ESC（关弹窗、退全屏等）不受干扰。
    if (event.keycode === UiohookKey.Escape) {
      if (isRoundActive()) {
        hotkeyActive = false
        clearKeyState()
        cancelCurrentRound()
      }
      return
    }

    const modifier = modifierForKeycode(event.keycode)
    if (modifier) {
      modifiersDown.add(modifier)
    } else if (event.keycode === keycodeForKey(config.hotkey.key)) {
      mainKeyDown = true
    } else {
      // 任何其他按键都说明用户在正常打字，此时残留的组合键状态一定是过期的。
      // 清掉它们可以避免下一次按修饰键时误触发。
      if (!hotkeyActive) clearKeyState()
      return
    }

    if (isHotkeySatisfied() && !hotkeyActive && !isRecording()) {
      hotkeyActive = true
      beginRecording()
    }
  })

  uIOhook.on('keyup', (event) => {
    const modifier = modifierForKeycode(event.keycode)
    if (modifier) modifiersDown.delete(modifier)
    if (event.keycode === keycodeForKey(config.hotkey.key)) mainKeyDown = false

    if (hotkeyActive && !isHotkeySatisfied()) {
      hotkeyActive = false
      // 录音结束后立即把状态清零，不再等待可能永远收不到的另一半 keyup。
      clearKeyState()
      void endRecordingAndProcess()
    }
  })

  uIOhook.start()
  registered = true
}

export function unregisterGlobalHotkey(): void {
  if (registered) {
    // 先标记为未注册，避免 stop 期间的重入再次操作同一个原生 event tap。
    registered = false
    uIOhook.stop()
  }
  clearKeyState()
  hotkeyActive = false
}

export function isGlobalHotkeyRegistered(): boolean {
  return registered
}
