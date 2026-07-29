import { useEffect, useRef, useState } from 'react'
import type {
  PipelineErrorPayload,
  PipelineResultPayload,
  PipelineStage,
  TranscriptionProviderLabel,
} from '../../../shared/ipc'
import './caption.css'

type ViewState =
  | { kind: 'hidden' }
  | { kind: 'stage'; stage: PipelineStage }
  | { kind: 'streaming'; text: string }
  | { kind: 'result'; text: string }
  | { kind: 'error'; message: string }

const STAGE_LABEL: Record<PipelineStage, string> = {
  recording: '🎙️ 正在聆听...',
  transcribing: '✨ 正在识别...',
  'llm-processing': '🤖 正在润色...',
  pasting: '📋 正在粘贴...',
}

const PROVIDER_LABEL: Record<TranscriptionProviderLabel, string> = {
  'deepgram-flux': 'Deepgram Flux',
  paraformer: 'Paraformer',
  siliconflow: 'SiliconFlow',
  groq: 'Groq',
}

function previewText(text: string): string {
  const trimmed = text.trim()
  return trimmed.length > 50 ? `${trimmed.slice(0, 50)}...` : trimmed
}

export function Caption(): React.JSX.Element {
  const [view, setView] = useState<ViewState>({ kind: 'hidden' })
  const [provider, setProvider] = useState<TranscriptionProviderLabel | null>(null)
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    const clearHideTimer = (): void => {
      if (hideTimer.current) clearTimeout(hideTimer.current)
      hideTimer.current = null
    }

    const scheduleHide = (delayMs: number): void => {
      clearHideTimer()
      hideTimer.current = setTimeout(() => setView({ kind: 'hidden' }), delayMs)
    }

    window.scribeBridge.onPipelineStatus(({ stage, provider: nextProvider }) => {
      clearHideTimer()
      if (nextProvider) setProvider(nextProvider)
      setView({ kind: 'stage', stage })
    })

    // Interim Flux tokens arrive here during recording and replace the "正在聆听" stage label;
    // isFinal updates still flow through onPipelineResult once the whole pipeline completes.
    window.scribeBridge.onStreamingTranscript(({ text }) => {
      if (!text) return
      clearHideTimer()
      setView({ kind: 'streaming', text })
    })

    window.scribeBridge.onPipelineResult((payload: PipelineResultPayload) => {
      setView({ kind: 'result', text: previewText(payload.finalText) })
      scheduleHide(1800)
    })

    window.scribeBridge.onPipelineError((payload: PipelineErrorPayload) => {
      setView({ kind: 'error', message: payload.message })
      scheduleHide(2000)
    })

    return clearHideTimer
  }, [])

  if (view.kind === 'hidden') return <></>

  const label =
    view.kind === 'stage'
      ? STAGE_LABEL[view.stage]
      : view.kind === 'streaming' || view.kind === 'result'
        ? view.text
        : `⚠️ ${view.message}`

  return (
    <div className="caption-root">
      <div className={`caption-pill${view.kind === 'error' ? ' caption-pill--error' : ''}`}>
        {((view.kind === 'stage' && view.stage === 'recording') || view.kind === 'streaming') && (
          <span className="caption-pulse" aria-hidden="true" />
        )}
        <span className="caption-text">{label}</span>
        {provider && view.kind !== 'error' && (
          <span className="caption-provider">{PROVIDER_LABEL[provider]}</span>
        )}
      </div>
    </div>
  )
}
