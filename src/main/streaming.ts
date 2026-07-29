import { config } from './config'
import { isFluxConfigured, startFluxSession, pushAudioChunk, endFluxSession } from './flux-transcription'
import {
  isParaformerConfigured,
  startParaformerSession,
  pushParaformerChunk,
  endParaformerSession,
} from './paraformer-transcription'
import type { StreamListener } from './streaming-types'
import type { TranscriptionProviderLabel } from '../shared/ipc'

// 流式引擎的统一入口。pipeline / recorder-window 只跟这一层打交道，
// 切换引擎不需要改动调用方。
export type StreamingEngine = 'paraformer' | 'flux' | null

export function activeStreamingEngine(): StreamingEngine {
  if (config.streaming.provider === 'paraformer' && isParaformerConfigured()) return 'paraformer'
  if (config.streaming.provider === 'deepgram' && isFluxConfigured()) return 'flux'
  return null
}

export function isStreamingConfigured(): boolean {
  return activeStreamingEngine() !== null
}

export function streamingProviderLabel(): TranscriptionProviderLabel | null {
  const engine = activeStreamingEngine()
  if (engine === 'paraformer') return 'paraformer'
  if (engine === 'flux') return 'deepgram-flux'
  return null
}

export function startStreamingSession(listener: StreamListener): Promise<void> {
  const engine = activeStreamingEngine()
  if (engine === 'paraformer') return startParaformerSession(listener)
  if (engine === 'flux') return startFluxSession(listener)
  return Promise.resolve()
}

export function pushStreamingChunk(chunk: ArrayBuffer): void {
  const engine = activeStreamingEngine()
  if (engine === 'paraformer') pushParaformerChunk(chunk)
  else if (engine === 'flux') pushAudioChunk(chunk)
}

export function endStreamingSession(): Promise<string> {
  const engine = activeStreamingEngine()
  if (engine === 'paraformer') return endParaformerSession()
  if (engine === 'flux') return endFluxSession()
  return Promise.resolve('')
}
