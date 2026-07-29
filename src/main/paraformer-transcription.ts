import { randomUUID } from 'node:crypto'
import { config } from './config'
import type { StreamListener } from './streaming-types'

// 阿里云 DashScope 实时语音识别（paraformer-realtime-v2）。
//
// 官方 Python SDK 走的是 WebSocket 协议，这里按同样的报文格式直接对接，避免在
// Electron 主进程里引入 Python/SDK 依赖。协议要点（对齐 dashscope 源码）：
//   - 端点 wss://dashscope.aliyuncs.com/api-ws/v1/inference
//   - 鉴权走 Authorization: bearer <key> 请求头
//   - 文本帧 { header: { action, task_id, streaming }, payload: {...} }
//   - 音频以二进制帧直接发送（即 continue-task，无需再包 JSON）
//   - 事件：task-started / result-generated / task-finished / task-failed
const ENDPOINT = 'wss://dashscope.aliyuncs.com/api-ws/v1/inference'

interface DashScopeMessage {
  header?: {
    event?: string
    task_id?: string
    error_code?: string
    error_message?: string
  }
  payload?: {
    output?: {
      sentence?: {
        text?: string
        sentence_id?: number
        end_time?: number | null
      }
    }
  }
}

let socket: WebSocket | null = null
let taskId = ''
let sessionId = 0
let onUpdate: StreamListener | null = null
let pendingChunks: ArrayBuffer[] = []
let taskStarted = false

// paraformer 以「句子」为单位下发，sentence_id 相同的后续包是对该句的修订。
// 用 map 按 id 覆盖，最后按 id 排序拼接，才能拿到完整的多句结果。
let sentences = new Map<number, string>()
let latestPartial = ''

export function isParaformerConfigured(): boolean {
  return config.streaming.enabled && Boolean(config.streaming.dashscopeApiKey)
}

function isOpen(): boolean {
  return socket !== null && socket.readyState === WebSocket.OPEN
}

function assembleText(): string {
  if (sentences.size > 0) {
    const ordered = [...sentences.entries()].sort((a, b) => a[0] - b[0])
    const joined = ordered.map(([, text]) => text).join('')
    if (joined.trim()) return joined.trim()
  }
  return latestPartial.trim()
}

function handleMessage(raw: string): void {
  let message: DashScopeMessage
  try {
    message = JSON.parse(raw)
  } catch {
    console.warn('[paraformer] 无法解析的消息', raw.slice(0, 200))
    return
  }

  const event = message.header?.event
  if (event === 'task-started') {
    taskStarted = true
    console.log('[paraformer] 任务已启动')
    flushPendingChunks()
    return
  }

  if (event === 'task-failed') {
    console.error(
      `[paraformer] 任务失败 code=${message.header?.error_code} message=${message.header?.error_message}`,
    )
    return
  }

  if (event !== 'result-generated') return

  const sentence = message.payload?.output?.sentence
  const text = sentence?.text
  if (typeof text !== 'string' || !text) return

  latestPartial = text

  // end_time 非空表示这句已经定稿，不会再被修订
  const isFinal = sentence?.end_time != null
  if (isFinal && typeof sentence?.sentence_id === 'number') {
    sentences.set(sentence.sentence_id, text)
  }

  onUpdate?.({ text: assembleText(), isFinal })
}

function flushPendingChunks(): void {
  if (!isOpen() || !taskStarted) return
  const queued = pendingChunks
  pendingChunks = []
  for (const chunk of queued) socket?.send(chunk)
  if (queued.length > 0) console.log(`[paraformer] 补发了 ${queued.length} 个握手期间缓冲的音频块`)
}

function buildRunTask(): string {
  return JSON.stringify({
    header: {
      action: 'run-task',
      task_id: taskId,
      streaming: 'duplex',
    },
    payload: {
      task_group: 'audio',
      task: 'asr',
      function: 'recognition',
      model: config.streaming.paraformerModel,
      parameters: {
        format: 'pcm',
        sample_rate: config.audio.sampleRate,
        language_hints: config.streaming.languageHints,
        semantic_punctuation_enabled: config.streaming.semanticPunctuation,
        disfluency_removal_enabled: config.streaming.disfluencyRemoval,
      },
      input: {},
    },
  })
}

export function startParaformerSession(listener: StreamListener): Promise<void> {
  onUpdate = listener
  pendingChunks = []
  sentences = new Map()
  latestPartial = ''
  taskStarted = false
  taskId = randomUUID().replace(/-/g, '')
  sessionId += 1
  const mySession = sessionId

  // DashScope 用 Authorization 请求头鉴权（Deepgram 走的是子协议）。
  // Node 的 undici WebSocket 支持 headers 选项，但标准 DOM 类型里没有，故此处断言。
  //
  // 注意：不要加 X-DashScope-DataInspection 头。实测带上它握手会直接被拒（close
  // 1006），而只带 Authorization 可以正常建连；该头本身只用于开启内容审查日志。
  const ws = new WebSocket(ENDPOINT, {
    headers: {
      Authorization: `bearer ${config.streaming.dashscopeApiKey}`,
    },
  } as unknown as ConstructorParameters<typeof WebSocket>[1])
  ws.binaryType = 'arraybuffer'
  socket = ws

  ws.addEventListener('message', (event) => {
    if (mySession !== sessionId) return
    handleMessage(String(event.data))
  })
  ws.addEventListener('error', () => {
    console.error('[paraformer] WebSocket 错误')
  })
  ws.addEventListener('close', (event) => {
    console.log(`[paraformer] 连接关闭 code=${event.code}`)
  })

  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Paraformer 连接超时')), 8000)

    ws.addEventListener(
      'open',
      () => {
        clearTimeout(timeout)
        if (mySession !== sessionId) {
          ws.close()
          resolve()
          return
        }
        console.log(`[paraformer] 连接已建立 model=${config.streaming.paraformerModel}`)
        // 音频必须等 task-started 之后才能发，这里只负责下发 run-task
        ws.send(buildRunTask())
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

export function pushParaformerChunk(chunk: ArrayBuffer): void {
  // 握手 + task-started 往返期间先缓冲，避免丢掉开头几百毫秒的语音
  if (!isOpen() || !taskStarted) {
    pendingChunks.push(chunk)
    return
  }

  try {
    socket?.send(chunk)
  } catch (error) {
    console.error('[paraformer] 发送音频块失败', error)
  }
}

export function endParaformerSession(): Promise<string> {
  const activeSocket = socket
  const wasOpen = isOpen()
  const startedTask = taskStarted
  const finishTaskId = taskId
  socket = null
  onUpdate = null
  taskStarted = false
  sessionId += 1

  const flushRemaining = pendingChunks
  pendingChunks = []

  if (!activeSocket) return Promise.resolve(assembleText())

  if (!wasOpen || !startedTask) {
    try {
      activeSocket.close()
    } catch {
      /* already closing */
    }
    return Promise.resolve(assembleText())
  }

  return new Promise((resolve) => {
    const finish = (): void => {
      clearTimeout(timer)
      try {
        activeSocket.close()
      } catch {
        /* already closing */
      }
      resolve(assembleText())
    }

    // finish-task 之后服务端会把剩余音频识别完再回 task-finished。
    // 给一个宽限期拿最终结果，但不能无限等，否则粘贴会卡住。
    const timer = setTimeout(() => {
      console.warn('[paraformer] 等待 task-finished 超时，使用当前已识别文本')
      finish()
    }, 1500)

    activeSocket.addEventListener('message', (event) => {
      try {
        const message = JSON.parse(String(event.data)) as DashScopeMessage
        const name = message.header?.event
        if (name === 'result-generated') {
          handleMessage(String(event.data))
          return
        }
        if (name === 'task-finished' || name === 'task-failed') finish()
      } catch {
        /* ignore malformed tail messages */
      }
    })

    try {
      // 补发缓冲中还没来得及送出的音频，否则这部分语音会整段丢失
      for (const chunk of flushRemaining) activeSocket.send(chunk)
      activeSocket.send(
        JSON.stringify({
          header: { action: 'finish-task', task_id: finishTaskId, streaming: 'duplex' },
          payload: { input: {} },
        }),
      )
    } catch {
      finish()
    }
  })
}
