import { config } from './config'

export interface FluxUpdate {
  text: string
  isFinal: boolean
}

type UpdateListener = (update: FluxUpdate) => void

interface TurnInfoMessage {
  type: string
  event?: string
  transcript?: string
}

let socket: WebSocket | null = null
let finalText = ''
let onUpdate: UpdateListener | null = null
let pendingChunks: ArrayBuffer[] = []
let sessionId = 0

export function isFluxConfigured(): boolean {
  return config.streaming.enabled && Boolean(config.streaming.deepgramApiKey)
}

function isOpen(): boolean {
  return socket !== null && socket.readyState === WebSocket.OPEN
}

function handleMessage(raw: string): void {
  let message: TurnInfoMessage
  try {
    message = JSON.parse(raw)
  } catch {
    console.warn('[flux] 无法解析的消息', raw.slice(0, 200))
    return
  }

  if (message.type !== 'TurnInfo' || typeof message.transcript !== 'string') return

  const isFinal = message.event === 'EndOfTurn'
  // EndOfTurn only fires after a silence timeout, which push-to-talk never reaches;
  // keep the latest interim transcript so releasing the key still yields text
  if (message.transcript) finalText = message.transcript

  if (message.transcript) {
    console.log(`[flux] event=${message.event} isFinal=${isFinal} transcript="${message.transcript}"`)
    onUpdate?.({ text: message.transcript, isFinal })
  }
}

function flushPendingChunks(): void {
  if (!isOpen()) return
  const queued = pendingChunks
  pendingChunks = []
  for (const chunk of queued) socket?.send(chunk)
  if (queued.length > 0) console.log(`[flux] 补发了 ${queued.length} 个握手期间缓冲的音频块`)
}

// The official SDK's v2 socket wrapper never reaches an open state under Electron's
// Node runtime, so this talks to the documented /v2/listen endpoint directly.
export function startFluxSession(listener: UpdateListener): Promise<void> {
  onUpdate = listener
  finalText = ''
  pendingChunks = []
  sessionId += 1
  const mySession = sessionId

  const params = new URLSearchParams({
    model: 'flux-general-en',
    encoding: 'linear16',
    sample_rate: String(config.audio.sampleRate),
  })
  const ws = new WebSocket(`wss://api.deepgram.com/v2/listen?${params}`, [
    'token',
    config.streaming.deepgramApiKey,
  ])
  ws.binaryType = 'arraybuffer'
  socket = ws

  ws.addEventListener('message', (event) => {
    if (mySession !== sessionId) return
    handleMessage(String(event.data))
  })
  ws.addEventListener('error', () => {
    console.error('[flux] WebSocket 错误')
  })
  ws.addEventListener('close', (event) => {
    console.log(`[flux] 连接关闭 code=${event.code}`)
  })

  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Flux 连接超时')), 8000)

    ws.addEventListener(
      'open',
      () => {
        clearTimeout(timeout)
        if (mySession !== sessionId) {
          ws.close()
          resolve()
          return
        }
        console.log('[flux] 连接已建立')
        flushPendingChunks()
        resolve()
      },
      { once: true },
    )

    ws.addEventListener(
      'close',
      () => {
        clearTimeout(timeout)
        resolve()
      },
      { once: true },
    )
  })
}

export function pushAudioChunk(chunk: ArrayBuffer): void {
  // the handshake takes a moment; buffer instead of dropping so the first few
  // hundred ms of speech still reach Flux
  if (!isOpen()) {
    pendingChunks.push(chunk)
    return
  }

  try {
    socket?.send(chunk)
  } catch (error) {
    console.error('[flux] 发送音频块失败', error)
  }
}

export function endFluxSession(): Promise<string> {
  const activeSocket = socket
  const wasOpen = isOpen()
  socket = null
  onUpdate = null
  pendingChunks = []
  sessionId += 1

  if (!activeSocket) return Promise.resolve(finalText)

  // Flux emits EndOfTurn shortly after CloseStream; wait briefly for that final
  // transcript instead of tearing the socket down immediately
  if (!wasOpen) {
    try {
      activeSocket.close()
    } catch {
      /* already closing */
    }
    return Promise.resolve(finalText)
  }

  return new Promise((resolve) => {
    const finish = (): void => {
      clearTimeout(timer)
      try {
        activeSocket.close()
      } catch {
        /* already closing */
      }
      resolve(finalText)
    }

    // short grace period: CloseStream sometimes yields one last, more complete
    // transcript, but we already have interim text so don't stall the paste
    const timer = setTimeout(finish, 600)

    activeSocket.addEventListener('message', (event) => {
      try {
        const message = JSON.parse(String(event.data)) as TurnInfoMessage
        if (message.type !== 'TurnInfo' || typeof message.transcript !== 'string') return
        if (message.transcript) finalText = message.transcript
        if (message.event === 'EndOfTurn') finish()
      } catch {
        /* ignore malformed tail messages */
      }
    })

    try {
      activeSocket.send(JSON.stringify({ type: 'CloseStream' }))
    } catch {
      finish()
    }
  })
}
