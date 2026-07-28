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
  await audioContext.audioWorklet.addModule('/pcm-worklet.js')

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
  ensureStream().then((stream) => {
    mediaRecorder = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' })
    mediaRecorder.start()

    if (streamingEnabled) startPcmWorklet(stream)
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
