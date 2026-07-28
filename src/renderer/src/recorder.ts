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
const streamingEnabled = params.get('streaming') === '1'
console.log(`[recorder] loaded, streamingEnabled=${streamingEnabled}, query=${window.location.search}`)

let mediaStream: MediaStream | null = null
let mediaRecorder: MediaRecorder | null = null
let audioContext: AudioContext | null = null
let workletNode: AudioWorkletNode | null = null

async function ensureStream(): Promise<MediaStream> {
  if (mediaStream) return mediaStream
  mediaStream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, sampleRate: 16000 },
  })
  return mediaStream
}

async function startPcmWorklet(stream: MediaStream): Promise<void> {
  audioContext = new AudioContext({ sampleRate: 16000 })

  const blobUrl = URL.createObjectURL(
    new Blob([PCM_WORKLET_SOURCE], { type: 'application/javascript' }),
  )
  try {
    await audioContext.audioWorklet.addModule(blobUrl)
  } finally {
    URL.revokeObjectURL(blobUrl)
  }

  const source = audioContext.createMediaStreamSource(stream)
  workletNode = new AudioWorkletNode(audioContext, 'pcm-worklet-processor')
  workletNode.port.onmessage = (event: MessageEvent<ArrayBuffer>) => {
    window.recorderBridge.sendAudioChunk(event.data)
  }
  source.connect(workletNode)
}

function stopPcmWorklet(): void {
  workletNode?.port.close()
  workletNode?.disconnect()
  workletNode = null
  audioContext?.close()
  audioContext = null
}

window.recorderBridge.onStart(() => {
  ensureStream()
    .then((stream) => {
      mediaRecorder = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' })
      mediaRecorder.start()

      if (streamingEnabled) {
        return startPcmWorklet(stream).then(() => {
          console.log('[recorder] PCM worklet started')
        })
      }
      return undefined
    })
    .catch((error) => {
      console.error('[recorder] 启动录音失败', error)
    })
})

window.recorderBridge.onStop(() => {
  stopPcmWorklet()

  if (!mediaRecorder) {
    window.recorderBridge.sendStopped(null)
    return
  }

  mediaRecorder.addEventListener(
    'dataavailable',
    (event) => {
      event.data.arrayBuffer().then((buffer) => window.recorderBridge.sendStopped(buffer))
    },
    { once: true },
  )
  mediaRecorder.stop()
  mediaRecorder = null
})
