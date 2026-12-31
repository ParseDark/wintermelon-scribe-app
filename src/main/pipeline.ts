import { BrowserWindow } from 'electron'
import { EventEmitter } from 'node:events'
import { startMicRecording, stopMicRecording } from './recorder-window'
import { transcribePcm16WithTinyAsr } from './tinyasr'
import { processWithLlm, isLlmConfigured, isLlmEnabledButUnconfigured } from './llm'
import { pasteToCursor } from './paste'
import { notify, playCue } from './notify'
import {
  IpcChannel,
  type PipelineStatusPayload,
  type PipelineResultPayload,
  type PipelineErrorPayload,
  type StreamingTranscriptPayload,
  type TranscriptionProviderLabel,
} from '../shared/ipc'

// TinyASR 本地推理很快：短句以 300ms 基础间隔快速出字；长句按上次解码耗时自动降频，
// 避免 CPU 拉满或在松开热键时抢占 aoa-asr 的模型锁。
const BASE_PARTIAL_INTERVAL_MS = 300
const PARTIAL_BACKOFF_FACTOR = 1.2
// 16 kHz / 单声道 / PCM16 = 32,000 bytes/s，攒够 250ms 音频即触发第一次中间识别。
const MIN_PARTIAL_BYTES = 16000 * 2 * 0.25

let recording = false
let recordStartedAt = 0
let cancelled = false
// true 从 beginRecording 到这一轮彻底收尾（成功/失败/取消）为止，覆盖录音→
// 转录→润色→粘贴整个区间。ESC 能否取消要看这个，不能看 recording。
let roundActive = false

let partialChunks: Buffer[] = []
let partialBytes = 0
let partialTimer: NodeJS.Timeout | null = null
let partialInFlight = false
let partialAbort: AbortController | null = null
let lastPartialText = ''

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

function stopPartialLoop(): void {
  if (partialTimer) {
    clearTimeout(partialTimer)
    partialTimer = null
  }
  if (partialAbort) {
    partialAbort.abort()
    partialAbort = null
  }
  partialInFlight = false
  partialChunks = []
  partialBytes = 0
  lastPartialText = ''
}

function scheduleNextPartial(delayMs: number): void {
  if (!recording || cancelled) return
  if (partialTimer) clearTimeout(partialTimer)
  partialTimer = setTimeout(() => {
    partialTimer = null
    runPartialTranscribe()
  }, delayMs)
}

function runPartialTranscribe(): void {
  if (!recording || cancelled || partialInFlight) return
  if (partialBytes < MIN_PARTIAL_BYTES) return

  const snapshot = Buffer.concat(partialChunks)
  const controller = new AbortController()
  partialInFlight = true
  partialAbort = controller
  let lastInferMs = 0

  transcribePcm16WithTinyAsr(snapshot, { signal: controller.signal })
    .then(({ text, inferenceTime }) => {
      lastInferMs = inferenceTime * 1000
      if (!recording || cancelled || !text || text === lastPartialText) return
      lastPartialText = text
      emitStreamingTranscript({ text, isFinal: false })
    })
    .catch((error: unknown) => {
      if (controller.signal.aborted) return
      console.warn('[pipeline] 中间识别失败（已忽略，不影响最终结果）', error)
    })
    .finally(() => {
      if (partialAbort === controller) {
        partialAbort = null
        partialInFlight = false
        const nextDelay = Math.max(
          BASE_PARTIAL_INTERVAL_MS,
          Math.round(lastInferMs * PARTIAL_BACKOFF_FACTOR),
        )
        scheduleNextPartial(nextDelay)
      }
    })
}

export function beginRecording(): void {
  if (recording) return

  console.log('[pipeline] beginRecording provider=tinyasr (adaptive streaming preview)')
  stopPartialLoop()
  recording = true
  cancelled = false
  roundActive = true
  recordStartedAt = Date.now()
  playCue('start')
  emitStatus('recording', 'tinyasr')

  startMicRecording((chunk) => {
    if (!recording || cancelled) return
    partialChunks.push(chunk)
    partialBytes += chunk.byteLength
    // 首段音频攒够 250ms 立刻触发第一次识别，不等定时器。
    if (!partialInFlight && !partialTimer && partialBytes >= MIN_PARTIAL_BYTES) {
      runPartialTranscribe()
    }
  })
}

export async function endRecordingAndProcess(): Promise<void> {
  if (!recording) return
  recording = false
  stopPartialLoop()
  playCue('stop')

  try {
    const recordTime = (Date.now() - recordStartedAt) / 1000
    const audio = await stopMicRecording()

    if (cancelled) return
    if (audio.length === 0) return

    emitStatus('transcribing', 'tinyasr')
    const result = await transcribePcm16WithTinyAsr(audio)
    const rawText = result.text
    const inferenceTime = result.inferenceTime

    if (cancelled) return

    if (!rawText) {
      emitError('transcribing', '未识别到语音内容')
      return
    }

    let finalText = rawText
    let llmTime = 0
    let llmApplied = isLlmConfigured()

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
          llmApplied = false
        }
      } catch (error) {
        llmApplied = false
        emitError('llm-processing', error instanceof Error ? error.message : String(error))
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
  stopPartialLoop()
  emitCancelled()
  if (recording) void endRecordingAndProcess()
}

export function isRoundActive(): boolean {
  return roundActive
}

export function isRecording(): boolean {
  return recording
}
