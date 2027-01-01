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
  // instant: 流式模式下这段文字用户已经边说边看着它出现了，结果态不再重打一遍。
  | { kind: 'result'; text: string; instant: boolean }
  | { kind: 'error'; message: string }

const STAGE_LABEL: Record<PipelineStage, string> = {
  recording: '正在聆听',
  transcribing: '正在识别',
  'llm-processing': '正在润色',
  pasting: '正在粘贴',
}

const PROVIDER_LABEL: Record<TranscriptionProviderLabel, string> = {
  tinyasr: '本地',
  paraformer: '快速',
  siliconflow: '普通',
  groq: '普通',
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
  | 'onPipelineStatus'
  | 'onPipelineResult'
  | 'onPipelineError'
  | 'onStreamingTranscript'
  | 'onPipelineCancelled'
>

export function Caption({ bridge }: { bridge?: CaptionBridge } = {}): React.JSX.Element {
  const [view, setView] = useState<ViewState>({ kind: 'hidden' })
  const [provider, setProvider] = useState<TranscriptionProviderLabel | null>(null)
  const [statusBadge, setStatusBadge] = useState<Exclude<PipelineStage, 'recording'> | null>(null)
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // 本轮是否出现过流式文本。事件回调只注册一次，读 state 会拿到闭包里的旧值，用 ref。
  const sawStreamingRef = useRef(false)
  const lastStreamingTextRef = useRef('')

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
      // recording 是每轮的起点，在这里重置本轮状态。
      if (stage === 'recording') {
        sawStreamingRef.current = false
        lastStreamingTextRef.current = ''
        setStatusBadge(null)
        setView({ kind: 'stage', stage })
        return
      }
      // 已经有流式文本时，松手后的「正在识别/润色/粘贴」不再清掉正文，
      // 改为挂在胶囊左上角的小 badge，避免气泡剧烈收缩和文字闪烁。
      if (sawStreamingRef.current && lastStreamingTextRef.current) {
        setStatusBadge(stage)
        setView({ kind: 'streaming', text: lastStreamingTextRef.current })
        return
      }
      setStatusBadge(null)
      setView({ kind: 'stage', stage })
    })

    // Interim tokens arrive here during recording and replace the "正在聆听" stage label;
    // isFinal updates still flow through onPipelineResult once the whole pipeline completes.
    source.onStreamingTranscript(({ text }) => {
      if (!text) return
      clearHideTimer()
      sawStreamingRef.current = true
      lastStreamingTextRef.current = text
      setView({ kind: 'streaming', text })
    })

    source.onPipelineResult((payload: PipelineResultPayload) => {
      setStatusBadge(null)
      // 快速模式下文字已经边说边显示过了，结果态直接定格；普通模式没有流式过程，
      // 这时才用打字机把结果打出来。
      setView({
        kind: 'result',
        text: headPreview(payload.finalText),
        instant: sawStreamingRef.current,
      })
      // 已经有流式预览时用户已经所见即所得，结果态短促闪一下绿勾即可收起。
      scheduleHide(sawStreamingRef.current ? 450 : 1400)
    })

    source.onPipelineError((payload: PipelineErrorPayload) => {
      setStatusBadge(null)
      setView({ kind: 'error', message: payload.message })
      // 与 caption-window.ts 的 ERROR_VISIBLE_MS 保持一致：内容先于窗口消失会
      // 留下一个空胶囊，反之窗口先关则文字被截断。
      scheduleHide(3600)
    })

    // 用户主动用 ESC 喊停：不留"已取消"的过渡态，浮窗直接消失，语义上和
    // "这一轮从未发生过"一致。
    source.onPipelineCancelled(() => {
      clearHideTimer()
      setStatusBadge(null)
      setView({ kind: 'hidden' })
    })

    return clearHideTimer
  }, [bridge])

  // Hook 不能放在 early return 之后，所以 hidden 状态也要先算出打字机目标文本。
  // 流式态不截断：文本整句交给打字机，超出宽度的部分靠 CSS 往左滑出可视区（见
  // .caption-text--scroll），这样最新吐出的字永远贴在光标前面。
  // instant 的结果态不进打字机：把 target 置空，hook 不会启动动画，文字直接整段渲染。
  const instantResult = view.kind === 'result' && view.instant
  const typeTarget =
    view.kind === 'streaming'
      ? view.text.trim()
      : view.kind === 'result' && !view.instant
        ? view.text
        : ''
  const typed = useTypewriter(typeTarget)

  if (view.kind === 'hidden') return <></>

  const isListening = view.kind === 'stage' && view.stage === 'recording'
  const isTyping = view.kind === 'streaming' || view.kind === 'result'
  const shownText = instantResult ? view.text : typed
  const caretActive = !instantResult && isTyping && typed.length < typeTarget.length
  // result/error 已经是终态，没有可取消的东西了，只在进行中的阶段提示。
  const cancellable = view.kind === 'stage' || view.kind === 'streaming'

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

        {statusBadge && view.kind === 'streaming' && (
          <span className="caption-status-badge">
            <span className="caption-status-dot" aria-hidden="true" />
            {STAGE_LABEL[statusBadge]}
          </span>
        )}

        <span className="caption-lead" aria-hidden="true">
          {view.kind === 'error' ? (
            <span className="caption-warn">!</span>
          ) : view.kind === 'result' ? (
            <span className="caption-check">✓</span>
          ) : statusBadge ? (
            <span className="caption-spinner" />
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
            <span className="caption-typed">{shownText}</span>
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
        {cancellable && <span className="caption-esc-hint">Esc 终止</span>}
      </div>
    </div>
  )
}
