import { PCM_WORKLET_SOURCE } from './pcm-worklet-source'

interface RecorderBridge {
  onStart: (callback: () => void) => void
  onStop: (callback: () => void) => void
  sendStopped: (chunk: ArrayBuffer | null) => void
  sendAudioChunk: (chunk: ArrayBuffer) => void
}

declare global {
  interface Window {
    recorderBridge: RecorderBridge
  }
}

const params = new URLSearchParams(window.location.search)
const targetSampleRate = Number(params.get('sampleRate') || '16000')
console.log(`[recorder] loaded, sampleRate=${targetSampleRate}`)

let mediaStream: MediaStream | null = null
let audioContext: AudioContext | null = null
let workletNode: AudioWorkletNode | null = null
let pcmChunks: Uint8Array[] = []
let stopped = false

function cleanup(): void {
  workletNode?.port.close()
  workletNode?.disconnect()
  workletNode = null
  if (audioContext) {
    void audioContext.close()
    audioContext = null
  }
  if (mediaStream) {
    for (const track of mediaStream.getTracks()) track.stop()
    mediaStream = null
  }
}

function concatChunks(chunks: Uint8Array[]): ArrayBuffer | null {
  let total = 0
  for (const chunk of chunks) total += chunk.byteLength
  if (total === 0) return null
  const merged = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.byteLength
  }
  return merged.buffer
}

window.recorderBridge.onStart(() => {
  stopped = false
  pcmChunks = []

  void (async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, sampleRate: targetSampleRate },
      })
      if (stopped) {
        for (const track of stream.getTracks()) track.stop()
        return
      }
      mediaStream = stream

      audioContext = new AudioContext({ sampleRate: targetSampleRate })
      if (audioContext.sampleRate !== targetSampleRate) {
        console.warn(
          `[recorder] AudioContext sampleRate=${audioContext.sampleRate} (expected ${targetSampleRate})`,
        )
      }

      const blobUrl = URL.createObjectURL(
        new Blob([PCM_WORKLET_SOURCE], { type: 'application/javascript' }),
      )
      try {
        await audioContext.audioWorklet.addModule(blobUrl)
      } finally {
        URL.revokeObjectURL(blobUrl)
      }

      if (stopped) {
        cleanup()
        return
      }

      const source = audioContext.createMediaStreamSource(stream)
      workletNode = new AudioWorkletNode(audioContext, 'pcm-worklet-processor')
      workletNode.port.onmessage = (event: MessageEvent<ArrayBuffer>) => {
        pcmChunks.push(new Uint8Array(event.data))
        window.recorderBridge.sendAudioChunk(event.data)
      }
      source.connect(workletNode)
      console.log('[recorder] PCM worklet started')
    } catch (error) {
      console.error('[recorder] 启动录音失败', error)
      cleanup()
    }
  })()
})

window.recorderBridge.onStop(() => {
  stopped = true
  cleanup()
  const merged = concatChunks(pcmChunks)
  pcmChunks = []
  window.recorderBridge.sendStopped(merged)
})
