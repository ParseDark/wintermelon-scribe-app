import { DeepgramClient } from '@deepgram/sdk'
import { config } from './config'

export interface FluxUpdate {
  text: string
  isFinal: boolean
}

type UpdateListener = (update: FluxUpdate) => void
type FluxSocket = Awaited<ReturnType<DeepgramClient['listen']['v2']['connect']>>

let socket: FluxSocket | null = null
let socketOpen = false
let finalText = ''
let onUpdate: UpdateListener | null = null

export function isFluxConfigured(): boolean {
  return config.streaming.enabled && Boolean(config.streaming.deepgramApiKey)
}

export function startFluxSession(listener: UpdateListener): Promise<void> {
  onUpdate = listener
  finalText = ''
  socketOpen = false

  const client = new DeepgramClient({ apiKey: config.streaming.deepgramApiKey })

  return client.listen.v2
    .connect({
      model: 'flux-general-en',
      encoding: 'linear16',
      sample_rate: config.audio.sampleRate,
      Authorization: `token ${config.streaming.deepgramApiKey}`,
    })
    .then((conn) => {
      socket = conn
      socket.on('message', (message) => {
        // TurnInfo schema isn't fully documented; guard against unexpected shapes
        // instead of trusting the SDK's typed union blindly.
        if (!message || typeof message !== 'object' || (message as { type?: string }).type !== 'TurnInfo') return

        const turn = message as { event?: string; transcript?: string }
        if (typeof turn.transcript !== 'string') {
          console.warn('[flux] TurnInfo 消息缺少 transcript 字段', message)
          return
        }

        const isFinal = turn.event === 'EndOfTurn'
        if (isFinal) finalText = turn.transcript

        onUpdate?.({ text: turn.transcript, isFinal })
      })
      socket.on('error', (error) => {
        console.error('[flux] 连接错误', error)
      })
      socket.on('close', () => {
        socketOpen = false
      })

      return socket.waitForOpen().then(() => {
        socketOpen = true
      })
    })
}

export function pushAudioChunk(chunk: ArrayBuffer): void {
  socket?.sendMedia(chunk)
}

export function endFluxSession(): Promise<string> {
  const activeSocket = socket
  const wasOpen = socketOpen
  socket = null
  socketOpen = false
  onUpdate = null

  if (!activeSocket) return Promise.resolve(finalText)

  try {
    if (wasOpen) {
      activeSocket.sendCloseStream({ type: 'CloseStream' })
    }
    activeSocket.close()
  } catch (error) {
    console.error('[flux] 关闭连接时出错', error)
  }

  return Promise.resolve(finalText)
}
