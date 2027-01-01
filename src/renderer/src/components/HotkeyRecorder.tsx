import { useCallback, useEffect, useRef, useState } from 'react'
import {
  DEFAULT_HOTKEY,
  formatHotkey,
  isModifier,
  sortModifiers,
  validateHotkey,
  type Hotkey,
  type HotkeyModifier,
} from '../../../shared/hotkey'
import { useI18n } from '../lib/i18n'
import { Button } from './ui/button'

/** 浏览器 KeyboardEvent.code → 我们（uiohook）用的键名。 */
function keyNameFromEvent(event: KeyboardEvent): string | null {
  const { code } = event
  if (code.startsWith('Key')) return code.slice(3) // KeyA -> A
  if (code.startsWith('Digit')) return code.slice(5) // Digit1 -> 1
  if (code.startsWith('Numpad')) return code // uiohook 里也是 Numpad* 命名
  if (/^F\d+$/.test(code)) return code

  // 剩下的符号/功能键：浏览器带 Left/Right 后缀的修饰键在别处处理，这里只需把
  // 名字对齐 uiohook 的拼写。
  const direct: Record<string, string> = {
    Slash: 'Slash',
    Backslash: 'Backslash',
    Semicolon: 'Semicolon',
    Quote: 'Quote',
    Comma: 'Comma',
    Period: 'Period',
    Minus: 'Minus',
    Equal: 'Equal',
    Backquote: 'Backquote',
    BracketLeft: 'BracketLeft',
    BracketRight: 'BracketRight',
    Space: 'Space',
    Tab: 'Tab',
    Enter: 'Enter',
    Escape: 'Escape',
    Backspace: 'Backspace',
    Delete: 'Delete',
  }
  return direct[code] ?? null
}

function modifiersFromEvent(event: KeyboardEvent): HotkeyModifier[] {
  const mods: HotkeyModifier[] = []
  if (event.ctrlKey) mods.push('Ctrl')
  if (event.altKey) mods.push('Alt')
  if (event.shiftKey) mods.push('Shift')
  if (event.metaKey) mods.push('Meta')
  return mods
}

export function HotkeyRecorder({
  value,
  onChange,
}: {
  value: Hotkey
  onChange: (hotkey: Hotkey) => void
}): React.JSX.Element {
  const { t } = useI18n()
  const [recording, setRecording] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // 录制中实时显示已按下的修饰键，让用户看到"还差一个主键"。
  const [preview, setPreview] = useState<HotkeyModifier[]>([])
  const boxRef = useRef<HTMLDivElement>(null)

  const stop = useCallback((): void => {
    setRecording(false)
    setPreview([])
  }, [])

  useEffect(() => {
    if (!recording) return

    const onKeyDown = (event: KeyboardEvent): void => {
      // 录制期间必须吃掉所有按键，否则 Tab 会切走焦点、空格会滚动页面。
      event.preventDefault()
      event.stopPropagation()

      // Esc 取消录制，而不是被录成快捷键。
      if (event.code === 'Escape') {
        stop()
        setError(null)
        return
      }

      const mods = modifiersFromEvent(event)
      const key = keyNameFromEvent(event)

      // 还没按主键，只更新预览。
      if (!key || isModifier(key)) {
        setPreview(mods)
        return
      }

      const candidate: Hotkey = { modifiers: sortModifiers(mods), key }
      const result = validateHotkey(candidate)
      if (!result.ok) {
        // 停在录制态，让用户直接再按一个合法组合，不用重新点按钮。
        setError(result.message)
        setPreview(mods)
        return
      }

      setError(null)
      onChange(candidate)
      stop()
    }

    const onKeyUp = (event: KeyboardEvent): void => {
      event.preventDefault()
      setPreview(modifiersFromEvent(event))
    }

    // capture 阶段监听，抢在其它组件（比如 Radix 的按键处理）之前拿到事件。
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('keyup', onKeyUp, true)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('keyup', onKeyUp, true)
    }
  }, [recording, onChange, stop])

  // 点击别处结束录制，避免录制态一直挂着吃掉所有按键。
  useEffect(() => {
    if (!recording) return
    const onPointerDown = (event: PointerEvent): void => {
      if (!boxRef.current?.contains(event.target as Node)) stop()
    }
    window.addEventListener('pointerdown', onPointerDown, true)
    return () => window.removeEventListener('pointerdown', onPointerDown, true)
  }, [recording, stop])

  const previewText =
    preview.length > 0 ? formatHotkey({ modifiers: sortModifiers(preview), key: '' }) : ''

  return (
    <div ref={boxRef} className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setError(null)
            setRecording((prev) => !prev)
          }}
          className={[
            'flex h-10 min-w-[140px] items-center justify-center rounded-lg border px-4',
            'font-mono text-[15px] font-semibold transition-colors',
            recording
              ? 'border-primary bg-primary/10 text-primary'
              : 'border-input bg-muted text-foreground hover:border-ring',
          ].join(' ')}
        >
          {recording ? previewText || t('请按下组合键…', 'Press a key combo…') : formatHotkey(value)}
        </button>

        {recording ? (
          <Button variant="secondary" size="sm" onClick={stop}>
            {t('取消', 'Cancel')}
          </Button>
        ) : (
          <Button
            variant="secondary"
            size="sm"
            disabled={formatHotkey(value) === formatHotkey(DEFAULT_HOTKEY)}
            onClick={() => {
              setError(null)
              onChange(DEFAULT_HOTKEY)
            }}
          >
            {t('恢复默认', 'Reset')}
          </Button>
        )}
      </div>

      {error ? (
        <p className="text-[11px] text-destructive">{error}</p>
      ) : (
        <p className="text-[11px] text-muted-foreground">
          {recording
            ? t(
                '按下想要的组合键，需包含至少一个修饰键；按 Esc 取消。',
                'Press your desired shortcut with at least one modifier. Press Esc to cancel.',
              )
            : t('点击左侧方框后按下新的组合键。', 'Click the box and press a new shortcut.')}
        </p>
      )}
    </div>
  )
}
