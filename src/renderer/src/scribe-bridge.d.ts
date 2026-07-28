import type {
  AppConfig,
  PipelineErrorPayload,
  PipelineResultPayload,
  PipelineStatusPayload,
  StreamingTranscriptPayload,
} from '../../shared/ipc'

interface ScribeBridge {
  onPipelineStatus: (callback: (payload: PipelineStatusPayload) => void) => void
  onPipelineResult: (callback: (payload: PipelineResultPayload) => void) => void
  onPipelineError: (callback: (payload: PipelineErrorPayload) => void) => void
  onStreamingTranscript: (callback: (payload: StreamingTranscriptPayload) => void) => void
  getConfig: () => Promise<AppConfig>
  setConfig: (partial: Partial<AppConfig>) => Promise<AppConfig>
}

declare global {
  interface Window {
    scribeBridge: ScribeBridge
  }
}

export {}
