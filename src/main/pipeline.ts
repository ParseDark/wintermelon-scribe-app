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
import { processWithLlm, isLlmConfigured } from './llm'
import { pasteToCursor } from './paste'
import { config } from './config'
import { notify } from './notify'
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

function currentProvider(streaming: boolean): TranscriptionProviderLabel {
  if (streaming) return streamingProviderLabel() ?? 'paraformer'
  return config.transcriptionProvider === 'groq' ? 'groq' : 'siliconflow'
}

export function beginRecording(): void {
  if (recording) return

  const streaming = isStreamingConfigured()
  console.log(
    `[pipeline] beginRecording streaming=${streaming} provider=${config.streaming.provider} enabled=${config.streaming.enabled}`,
  )
  if (!streaming && !isTranscriptionConfigured()) {
    emitError('transcribing', '语音转录服务未配置，请设置 API 密钥')
    return
  }

  // 记住本轮的选择：停止时若重新读取配置，用户中途改设置会导致启动/结束走到
  // 不同的引擎，流式结果就白白丢掉了。
  streamingThisRound = streaming
  recording = true
  recordStartedAt = Date.now()
  emitStatus('recording', currentProvider(streaming))
  startMicRecording()

  if (streaming) {
    startStreamingSession(emitStreamingTranscript).catch((error) => {
      console.error('[streaming] 启动流式识别会话失败，本次录音将回退为整段转录', error)
    })
  }
}

export async function endRecordingAndProcess(): Promise<void> {
  if (!recording) return
  recording = false

  const recordTime = (Date.now() - recordStartedAt) / 1000
  const streaming = streamingThisRound
  streamingThisRound = false
  const [audio, streamedText] = await Promise.all([
    stopMicRecording(),
    streaming
      ? endStreamingSession().catch((error) => {
          console.error('[streaming] 结束流式识别会话失败，回退到整段转录', error)
          return ''
        })
      : Promise.resolve(''),
  ])

  try {
    let rawText = streamedText
    let inferenceTime = 0

    if (!rawText) {
      if (audio.length === 0) return
      emitStatus('transcribing', currentProvider(false))
      const result = await transcribe(audio)
      rawText = result.text
      inferenceTime = result.inferenceTime
    }

    if (!rawText) {
      emitError('transcribing', '转录失败或无内容')
      return
    }

    let finalText = rawText
    let llmTime = 0
    const llmApplied = isLlmConfigured()

    if (llmApplied) {
      emitStatus('llm-processing')
      try {
        const llmResult = await processWithLlm(rawText)
        if (llmResult.text) {
          finalText = llmResult.text
          llmTime = llmResult.processTime
        }
      } catch (error) {
        emitError('llm-processing', error instanceof Error ? error.message : String(error))
      }
    }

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
    emitError('transcribing', error instanceof Error ? error.message : String(error))
  }
}

export function isRecording(): boolean {
  return recording
}
