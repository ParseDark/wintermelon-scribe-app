import { BrowserWindow } from 'electron'
import { EventEmitter } from 'node:events'
import { startMicRecording, stopMicRecording } from './recorder-window'
import { transcribe, isTranscriptionConfigured } from './transcription'
import {
  isStreamingConfigured,
  startStreamingSession,
  endStreamingSession,
  streamingProviderLabel,
} from './streaming'
import { processWithLlm, isLlmConfigured, isLlmEnabledButUnconfigured } from './llm'
import { pasteToCursor } from './paste'
import { config } from './config'
import { notify, playCue } from './notify'
import {
  IpcChannel,
  type PipelineStatusPayload,
  type PipelineResultPayload,
  type PipelineErrorPayload,
  type StreamingTranscriptPayload,
  type TranscriptionProviderLabel,
} from '../shared/ipc'

let recording = false
let recordStartedAt = 0
let streamingThisRound = false
let cancelled = false
// true 从 beginRecording 到这一轮彻底收尾（成功/失败/取消）为止，覆盖录音→
// 转录→润色→粘贴整个区间。recording 只覆盖"物理录音中"，热键一松开就变
// false，但 pipeline 往往还在跑，caption 浮窗也还显示着——ESC 能否取消要看
// 这个，不能看 recording。
let roundActive = false

// In-main-process pub/sub for windows (e.g. caption-window) that need to react
// to pipeline events without round-tripping through a renderer.
export const pipelineEvents = new EventEmitter()

function broadcast<T>(channel: string, payload: T): void {
  pipelineEvents.emit(channel, payload)
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send(channel, payload)
  }
}

function emitStatus(stage: PipelineStatusPayload['stage'], provider?: TranscriptionProviderLabel): void {
  broadcast<PipelineStatusPayload>(IpcChannel.PipelineStatus, { stage, provider })
}

function emitError(stage: PipelineErrorPayload['stage'], message: string): void {
  broadcast<PipelineErrorPayload>(IpcChannel.PipelineError, { stage, message })
  notify('转录出错', message)
}

function emitStreamingTranscript(payload: StreamingTranscriptPayload): void {
  broadcast<StreamingTranscriptPayload>(IpcChannel.StreamingTranscript, payload)
}

function emitCancelled(): void {
  broadcast<undefined>(IpcChannel.PipelineCancelled, undefined)
}

function currentProvider(streaming: boolean): TranscriptionProviderLabel {
  if (streaming) return streamingProviderLabel() ?? 'paraformer'
  return config.transcriptionProvider === 'groq' ? 'groq' : 'siliconflow'
}

export function beginRecording(): void {
  if (recording) return

  const streaming = config.streaming.enabled
  console.log(`[pipeline] beginRecording streaming=${streaming} provider=${config.streaming.provider}`)
  // 配置缺失时这一轮根本起不来。此处 return 之前必须把错误播出去（浮窗会因此
  // 弹出并显示原因），否则用户按了热键屏幕上毫无反应，无从判断是没填 Key 还是
  // 热键没生效。
  // 面向用户的文案统一用「快速 / 普通」这套模式名，不出现具体服务商（DashScope、
  // SiliconFlow…）：那是实现细节，用户在设置页面对的也是同一套模式名，暴露厂商
  // 只会让人对不上号。
  if (streaming && !isStreamingConfigured()) {
    emitError('transcribing', '快速模式 API Key 未设置，请在设置里填写')
    return
  }
  if (!streaming && !isTranscriptionConfigured()) {
    emitError('transcribing', '普通模式 API Key 未设置，请在设置里填写')
    return
  }

  // 记住本轮的选择：停止时若重新读取配置，用户中途改设置会导致启动/结束走到
  // 不同的引擎，流式结果就白白丢掉了。
  streamingThisRound = streaming
  recording = true
  cancelled = false
  roundActive = true
  recordStartedAt = Date.now()
  playCue('start')
  emitStatus('recording', currentProvider(streaming))
  startMicRecording()

  if (streaming) {
    startStreamingSession(emitStreamingTranscript).catch((error) => {
      console.error('[streaming] 启动流式识别会话失败', error)
    })
  }
}

export async function endRecordingAndProcess(): Promise<void> {
  if (!recording) return
  recording = false
  playCue('stop')

  try {
    const recordTime = (Date.now() - recordStartedAt) / 1000
    const streaming = streamingThisRound
    streamingThisRound = false
    const [audio, streamedText] = await Promise.all([
      stopMicRecording(),
      streaming
        ? endStreamingSession().catch((error) => {
            console.error('[streaming] 结束流式识别会话失败', error)
            return ''
          })
        : Promise.resolve(''),
    ])

    // 音频/流式结果到手之后才检查：确保录音器和流式会话总能被正常收尾，不留
    // 悬挂的连接或窗口，只是不再往下走转录/润色/粘贴。
    if (cancelled) return

    let rawText = streamedText
    let inferenceTime = 0

    if (!streaming) {
      if (audio.length === 0) return
      emitStatus('transcribing', currentProvider(false))
      const result = await transcribe(audio)
      rawText = result.text
      inferenceTime = result.inferenceTime
    }

    if (cancelled) return

    if (!rawText) {
      emitError('transcribing', '转录失败或无内容')
      return
    }

    let finalText = rawText
    let llmTime = 0
    // 先按"打算润色"初始化，真正拿到润色结果前不算数：润色抛错时要回落成 false，
    // 否则历史记录里会留下一条"已润色"、内容却是原文的条目。
    let llmApplied = isLlmConfigured()

    // 开了润色却没填 Key：以前这里静默走 else 分支，用户拿到的是未润色的原文，
    // 却完全不知道润色没跑过。提示一次，但不中断——转录结果本身仍然有效，照常粘贴。
    if (isLlmEnabledButUnconfigured()) {
      notify('润色已跳过', '润色 API Key 未设置，已直接粘贴原文')
    }

    if (llmApplied) {
      emitStatus('llm-processing')
      try {
        const llmResult = await processWithLlm(rawText, (accumulated) =>
          emitStreamingTranscript({ text: accumulated, isFinal: false }),
        )
        if (llmResult.text) {
          finalText = llmResult.text
          llmTime = llmResult.processTime
          emitStreamingTranscript({ text: finalText, isFinal: true })
        } else {
          // 请求成功但没吐出任何内容，等同于没润色。
          llmApplied = false
        }
      } catch (error) {
        // 流式中途失败：已经吐给悬浮字幕的润色片段作废，finalText 保持
        // 原文（rawText），不粘贴被截断的半截润色结果。
        llmApplied = false
        emitError('llm-processing', error instanceof Error ? error.message : String(error))
        // 把浮窗上残留的半截润色文字改回原文，否则用户看到的是被截断的润色稿，
        // 跟真正粘贴出去的原文对不上。
        emitStreamingTranscript({ text: rawText, isFinal: true })
      }
    }

    if (cancelled) return

    emitStatus('pasting')
    const pasteSuccess = await pasteToCursor(finalText)

    broadcast<PipelineResultPayload>(IpcChannel.PipelineResult, {
      rawText,
      finalText,
      recordTime,
      inferenceTime,
      llmTime,
      llmApplied,
      pasteSuccess,
    })
    notify(pasteSuccess ? '转写完成' : '转写完成，但粘贴失败', finalText)
  } catch (error) {
    if (!cancelled) emitError('transcribing', error instanceof Error ? error.message : String(error))
  } finally {
    roundActive = false
  }
}

/**
 * ESC 取消当前这一轮。调用方（global-hotkey）必须只在浮窗可见（roundActive）
 * 时响应，否则会误伤用户在别处按的 ESC。
 */
export function cancelCurrentRound(): void {
  if (!roundActive) return
  cancelled = true
  emitCancelled()
  if (recording) void endRecordingAndProcess()
}

export function isRoundActive(): boolean {
  return roundActive
}

export function isRecording(): boolean {
  return recording
}
