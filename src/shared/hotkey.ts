/**
 * 快捷键的表示、校验与展示。主进程和渲染进程共用，保证「录制时判定合法」和
 * 「运行时能触发」用的是同一套规则。
 *
 * 存储格式：{ modifiers: [...], key: 'Slash' }
 * 不用 "Ctrl+Slash" 这种字符串，避免解析歧义（比如键名本身含加号）。
 */

export type HotkeyModifier = 'Ctrl' | 'Alt' | 'Shift' | 'Meta'

export interface Hotkey {
  modifiers: HotkeyModifier[]
  key: string
}

export const DEFAULT_HOTKEY: Hotkey = { modifiers: ['Ctrl'], key: 'Slash' }

// 修饰键顺序固定，保证同一组合永远显示成同一个样子（⌃⌥⇧⌘ 是 macOS 的惯例顺序）。
const MODIFIER_ORDER: HotkeyModifier[] = ['Ctrl', 'Alt', 'Shift', 'Meta']

const MODIFIER_SYMBOL: Record<HotkeyModifier, string> = {
  Ctrl: '⌃',
  Alt: '⌥',
  Shift: '⇧',
  Meta: '⌘',
}

// 主键的展示名。没列到的键直接显示键名本身（F1、A、Digit1 之类已经够直观）。
const KEY_LABEL: Record<string, string> = {
  Slash: '/',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Minus: '-',
  Equal: '=',
  Backquote: '`',
  BracketLeft: '[',
  BracketRight: ']',
  Space: '空格',
  Tab: 'Tab',
  Enter: '↩',
  Backspace: '⌫',
}

/**
 * 单独按下就会被系统或应用大量占用的键，不允许作为主键。
 *
 * Escape 要留给「取消」，Tab 是焦点切换，Enter/Backspace 在任何输入框里都是高频
 * 按键——把它们设成热键（哪怕带修饰键）也极易和系统或前台应用冲突。
 */
const FORBIDDEN_KEYS = new Set(['Escape', 'Tab', 'Enter', 'NumpadEnter', 'Backspace', 'Delete'])

/** 这些组合是系统级保留的，抢过来会破坏用户的基本操作。 */
const RESERVED: { modifiers: HotkeyModifier[]; key: string; reason: string }[] = [
  { modifiers: ['Meta'], key: 'Q', reason: '⌘Q 是退出应用' },
  { modifiers: ['Meta'], key: 'W', reason: '⌘W 是关闭窗口' },
  { modifiers: ['Meta'], key: 'Tab', reason: '⌘Tab 是切换应用' },
  { modifiers: ['Meta'], key: 'Space', reason: '⌘空格 是聚焦搜索' },
  { modifiers: ['Meta'], key: 'C', reason: '⌘C 是复制' },
  { modifiers: ['Meta'], key: 'V', reason: '⌘V 是粘贴' },
  { modifiers: ['Meta'], key: 'X', reason: '⌘X 是剪切' },
  { modifiers: ['Meta'], key: 'A', reason: '⌘A 是全选' },
  { modifiers: ['Meta'], key: 'Z', reason: '⌘Z 是撤销' },
  { modifiers: ['Meta'], key: 'S', reason: '⌘S 是保存' },
  { modifiers: ['Meta'], key: 'Comma', reason: '⌘, 是打开设置' },
]

export function isModifier(key: string): key is HotkeyModifier {
  return key === 'Ctrl' || key === 'Alt' || key === 'Shift' || key === 'Meta'
}

export function sortModifiers(modifiers: HotkeyModifier[]): HotkeyModifier[] {
  const unique = Array.from(new Set(modifiers))
  return MODIFIER_ORDER.filter((m) => unique.includes(m))
}

/** 展示成 "⌃/"、"⌥⇧A" 这样的形式。 */
export function formatHotkey(hotkey: Hotkey): string {
  const mods = sortModifiers(hotkey.modifiers).map((m) => MODIFIER_SYMBOL[m])
  return [...mods, KEY_LABEL[hotkey.key] ?? hotkey.key].join('')
}

/**
 * 校验一个组合能不能用。
 *
 * 规则参考常见的快捷键录制器：必须带修饰键（否则会在正常打字时被误触发），
 * 主键不能是修饰键本身，且不能占用系统保留组合。
 */
export function validateHotkey(hotkey: Hotkey): { ok: true } | { ok: false; message: string } {
  if (!hotkey.key) return { ok: false, message: '请按下一个主键' }

  if (isModifier(hotkey.key)) {
    return { ok: false, message: '主键不能是修饰键，请再按一个普通按键' }
  }

  if (hotkey.modifiers.length === 0) {
    // 没有修饰键的话，用户正常打字就会不停触发录音。
    return { ok: false, message: '至少需要一个修饰键（⌃ ⌥ ⇧ ⌘）' }
  }

  if (FORBIDDEN_KEYS.has(hotkey.key)) {
    return { ok: false, message: `${KEY_LABEL[hotkey.key] ?? hotkey.key} 键不可用于快捷键` }
  }

  const mods = sortModifiers(hotkey.modifiers)
  const reserved = RESERVED.find(
    (item) =>
      item.key.toLowerCase() === hotkey.key.toLowerCase() &&
      sortModifiers(item.modifiers).join() === mods.join(),
  )
  if (reserved) return { ok: false, message: `${reserved.reason}，请换一个组合` }

  return { ok: true }
}
