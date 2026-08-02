/**
 * 浮窗样式本地预览页（不参与打包）。跑法：
 *   npx vite src/renderer --config src/renderer/src/preview.vite.config.ts
 * 用假的 scribeBridge 驱动真实的 Caption 组件，所以看到的就是实际上线的样式与打字机行为。
 */
import { StrictMode, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { Caption } from './Caption'
import type {
  PipelineErrorPayload,
  PipelineResultPayload,
  PipelineStatusPayload,
  StreamingTranscriptPayload,
} from '../../../shared/ipc'

type Listener<T> = (payload: T) => void

interface FakeBridge {
  bridge: unknown
  emitStatus: Listener<PipelineStatusPayload>
  emitStreaming: Listener<StreamingTranscriptPayload>
  emitResult: Listener<PipelineResultPayload>
  emitError: Listener<PipelineErrorPayload>
  emitCancelled: () => void
}

function makeBridge(): FakeBridge {
  const status: Listener<PipelineStatusPayload>[] = []
  const streaming: Listener<StreamingTranscriptPayload>[] = []
  const result: Listener<PipelineResultPayload>[] = []
  const error: Listener<PipelineErrorPayload>[] = []
  const cancelled: Listener<void>[] = []

  const add =
    <T,>(arr: Listener<T>[]) =>
    (cb: Listener<T>) => {
      arr.push(cb)
      return () => arr.splice(arr.indexOf(cb), 1)
    }

  return {
    bridge: {
      onPipelineStatus: add(status),
      onStreamingTranscript: add(streaming),
      onPipelineResult: add(result),
      onPipelineError: add(error),
      onPipelineCancelled: add(cancelled),
    },
    emitStatus: (p) => status.forEach((f) => f(p)),
    emitStreaming: (p) => streaming.forEach((f) => f(p)),
    emitResult: (p) => result.forEach((f) => f(p)),
    emitError: (p) => error.forEach((f) => f(p)),
    emitCancelled: () => cancelled.forEach((f) => f()),
  }
}

const SENTENCE = '今天下午三点和产品团队对一下浮窗的交互细节，顺便把打字机效果确认一遍。'

/** 每格一个独立 bridge，通过 prop 注入，避免五个 Caption 争抢同一个全局。 */
function Cell({ tag, drive }: { tag: string; drive: (b: FakeBridge) => void }): React.JSX.Element {
  const bridgeRef = useRef<FakeBridge | null>(null)
  if (bridgeRef.current === null) bridgeRef.current = makeBridge()

  useEffect(() => {
    // Caption 的订阅 effect 先于父组件的 effect 跑完，这里驱动一定能被收到。
    drive(bridgeRef.current!)
  }, [drive])

  return (
    <>
      <div className="tag">{tag}</div>
      <div className="stage">
        <Caption bridge={bridgeRef.current.bridge as never} />
      </div>
    </>
  )
}

function App(): React.JSX.Element {
  return (
    <>
      <Cell
        tag="录音中 / listening"
        drive={(b) => b.emitStatus({ stage: 'recording', provider: 'paraformer' })}
      />
      <Cell
        tag="流式打字机 / streaming"
        drive={(b) => {
          b.emitStatus({ stage: 'recording', provider: 'paraformer' })
          // 模拟 Paraformer 送"累积全文"
          let i = 6
          const id = setInterval(() => {
            i += 3
            b.emitStreaming({ text: SENTENCE.slice(0, i), isFinal: false })
            if (i >= SENTENCE.length) clearInterval(id)
          }, 260)
        }}
      />
      <Cell
        tag="润色中 / spinner"
        drive={(b) => b.emitStatus({ stage: 'llm-processing', provider: 'paraformer' })}
      />
      {/* result/error 在真实流程里 1.8s / 2s 后自动隐藏；预览页周期性重发，好让它们一直可见 */}
      <Cell
        tag="完成 / result"
        drive={(b) => {
          const fire = (): void => b.emitResult({ finalText: SENTENCE } as PipelineResultPayload)
          fire()
          setInterval(fire, 1500)
        }}
      />
      <Cell
        tag="错误 / error"
        drive={(b) => {
          const fire = (): void =>
            b.emitError({ message: '识别服务连接超时' } as PipelineErrorPayload)
          fire()
          setInterval(fire, 1500)
        }}
      />
      {/* 未配置是最长的一条错误文案，单独放一格盯着它别撑破胶囊 */}
      <Cell
        tag="未配置 / error"
        drive={(b) => {
          const fire = (): void =>
            b.emitError({
              message: '语音转录未配置：请在设置里填写 API Key',
            } as PipelineErrorPayload)
          fire()
          setInterval(fire, 1500)
        }}
      />
    </>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
