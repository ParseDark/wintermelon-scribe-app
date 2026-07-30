import { useEffect, useRef, useState } from 'react'
import type {
  PipelineErrorPayload,
  PipelineResultPayload,
  PipelineStage,
  TranscriptionProviderLabel,
} from '../../../shared/ipc'
import { useTypewriter } from './useTypewriter'
import './caption.css'

type ViewState =
  | { kind: 'hidden' }
  | { kind: 'stage'; stage: PipelineStage }
  | { kind: 'streaming'; text: string }
  | { kind: 'result'; text: string }
  | { kind: 'error'; message: string }

const STAGE_LABEL: Record<PipelineStage, string> = {
  recording: '正在聆听',
  transcribing: '正在识别',
  'llm-processing': '正在润色',
  pasting: '正在粘贴',
}

const PROVIDER_LABEL: Record<TranscriptionProviderLabel, string> = {
  paraformer: 'Paraformer',
  siliconflow: 'SiliconFlow',
  groq: 'Groq',
}

// 结果态是"打完就走"的一句话，超长时从头部截断即可（用户已经看到全文粘贴出去了）。
const MAX_RESULT_CHARS = 46

function headPreview(text: string): string {
  const trimmed = text.trim()
  return trimmed.length > MAX_RESULT_CHARS ? `${trimmed.slice(0, MAX_RESULT_CHARS)}…` : trimmed
}

/** Caption 订阅的事件源。默认就是 preload 注入的全局 bridge；预览页会传入假的。 */
type CaptionBridge = Pick<
  typeof window.scribeBridge,
  'onPipelineStatus' | 'onPipelineResult' | 'onPipelineError' | 'onStreamingTranscript'
>

export function Caption({ bridge }: { bridge?: CaptionBridge } = {}): React.JSX.Element {
  const [view, setView] = useState<ViewState>({ kind: 'hidden' })
  const [provider, setProvider] = useState<TranscriptionProviderLabel | null>(null)
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    const source: CaptionBridge = bridge ?? window.scribeBridge

    const clearHideTimer = (): void => {
      if (hideTimer.current) clearTimeout(hideTimer.current)
      hideTimer.current = null
    }

    const scheduleHide = (delayMs: number): void => {
      clearHideTimer()
      hideTimer.current = setTimeout(() => setView({ kind: 'hidden' }), delayMs)
    }

    source.onPipelineStatus(({ stage, provider: nextProvider }) => {
      clearHideTimer()
      if (nextProvider) setProvider(nextProvider)
      setView({ kind: 'stage', stage })
    })

    // Interim tokens arrive here during recording and replace the "正在聆听" stage label;
    // isFinal updates still flow through onPipelineResult once the whole pipeline completes.
    source.onStreamingTranscript(({ text }) => {
      if (!text) return
      clearHideTimer()
      setView({ kind: 'streaming', text })
    })

    source.onPipelineResult((payload: PipelineResultPayload) => {
      setView({ kind: 'result', text: headPreview(payload.finalText) })
      scheduleHide(1800)
    })

    source.onPipelineError((payload: PipelineErrorPayload) => {
      setView({ kind: 'error', message: payload.message })
      scheduleHide(2000)
    })

    return clearHideTimer
  }, [bridge])

  // Hook 不能放在 early return 之后，所以 hidden 状态也要先算出打字机目标文本。
  // 流式态不截断：文本整句交给打字机，超出宽度的部分靠 CSS 往左滑出可视区（见
  // .caption-text--scroll），这样最新吐出的字永远贴在光标前面。
  const typeTarget =
    view.kind === 'streaming' ? view.text.trim() : view.kind === 'result' ? view.text : ''
  const typed = useTypewriter(typeTarget)

  if (view.kind === 'hidden') return <></>

  const isListening = view.kind === 'stage' && view.stage === 'recording'
  const isTyping = view.kind === 'streaming' || view.kind === 'result'
  const caretActive = isTyping && typed.length < typeTarget.length

  return (
    <div className="caption-root">
      <div
        className={[
          'caption-pill',
          `caption-pill--${view.kind}`,
          isListening ? 'caption-pill--listening' : '',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <span className="caption-glow" aria-hidden="true" />

        <span className="caption-lead" aria-hidden="true">
          {view.kind === 'error' ? (
            <span className="caption-warn">!</span>
          ) : view.kind === 'result' ? (
            <span className="caption-check">✓</span>
          ) : isListening || view.kind === 'streaming' ? (
            <span className="caption-wave">
              <i />
              <i />
              <i />
              <i />
            </span>
          ) : (
            <span className="caption-spinner" />
          )}
        </span>

        {isTyping ? (
          <span
            className={`caption-text${view.kind === 'streaming' ? ' caption-text--scroll' : ''}`}
          >
            <span className="caption-typed">{typed}</span>
            <span
              className={`caption-caret${caretActive ? ' caption-caret--typing' : ''}`}
              aria-hidden="true"
            />
          </span>
        ) : (
          <span className="caption-text caption-text--stage">
            {view.kind === 'error' ? (
              view.message
            ) : (
              <span className="caption-shimmer">{STAGE_LABEL[view.stage]}</span>
            )}
          </span>
        )}

        {provider && view.kind !== 'error' && (
          <span className="caption-provider">{PROVIDER_LABEL[provider]}</span>
        )}
      </div>
    </div>
  )
}
