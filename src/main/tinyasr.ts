import { app } from 'electron'
import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createServer } from 'node:net'
import { cpus } from 'node:os'
import { join } from 'node:path'
import type { TinyAsrStatus } from '../shared/ipc'

export interface TranscriptionResult {
  text: string
  inferenceTime: number
}

const HOST = '127.0.0.1'
const HEALTH_POLL_INTERVAL_MS = 200
const HEALTH_TIMEOUT_MS = 30_000
const TRANSCRIBE_TIMEOUT_MS = 30_000

let child: ChildProcess | null = null
let activePort: number | null = null
let readyPromise: Promise<void> | null = null
let shuttingDown = false
let status: TinyAsrStatus = { state: 'starting', port: null }

function resolveTinyAsrPaths(): { bin: string; model: string; vad: string } {
  const baseDir = app.isPackaged
    ? join(process.resourcesPath, 'tinyasr')
    : join(app.getAppPath(), 'vendor', 'tinyasr')
  return {
    bin: join(baseDir, 'aoa-asr'),
    model: join(baseDir, 'models', 'zh.tzf'),
    vad: join(baseDir, 'models', 'silero_vad.onnx'),
  }
}

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.unref()
    server.on('error', reject)
    server.listen(0, HOST, () => {
      const address = server.address()
      if (!address || typeof address === 'string') {
        server.close()
        reject(new Error('无法分配本地端口'))
        return
      }
      const { port } = address
      server.close(() => resolve(port))
    })
  })
}

async function waitForHealth(port: number, proc: ChildProcess): Promise<void> {
  const deadline = Date.now() + HEALTH_TIMEOUT_MS
  const url = `http://${HOST}:${port}/healthz`

  while (Date.now() < deadline) {
    if (shuttingDown || proc.exitCode !== null) {
      throw new Error(`本地语音引擎启动失败 (exit=${proc.exitCode})`)
    }
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(1000) })
      if (res.ok) {
        const body = (await res.json()) as { ok?: boolean }
        if (body.ok) return
      }
    } catch {
      // 还没就绪，继续轮询
    }
    await new Promise((r) => setTimeout(r, HEALTH_POLL_INTERVAL_MS))
  }

  throw new Error('本地语音引擎启动超时')
}

async function startServer(): Promise<void> {
  const { bin, model, vad } = resolveTinyAsrPaths()
  if (!existsSync(bin)) {
    throw new Error(`缺少内置语音引擎二进制文件: ${bin}`)
  }
  if (!existsSync(model)) {
    throw new Error(`缺少内置语音识别模型: ${model}`)
  }
  if (!existsSync(vad)) {
    throw new Error(`缺少内置 VAD 模型: ${vad}`)
  }

  const port = await getFreePort()
  const threads = String(Math.max(2, Math.min(8, cpus().length)))
  const args = [
    '--host',
    HOST,
    '--port',
    String(port),
    '--asr',
    model,
    '--vad',
    vad,
    '--lang',
    'zh',
    '--threads',
    threads,
    '--beam',
    '4',
    '--t2s',
    'on',
  ]

  console.log(`[tinyasr] spawning ${bin} on ${HOST}:${port} (threads=${threads})`)
  const proc = spawn(bin, args, {
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  child = proc
  activePort = port
  status = { state: 'starting', port }

  proc.stdout?.on('data', (chunk: Buffer) => {
    const line = chunk.toString().trim()
    if (line) console.log(`[tinyasr] ${line}`)
  })
  proc.stderr?.on('data', (chunk: Buffer) => {
    const line = chunk.toString().trim()
    if (line) console.log(`[tinyasr] ${line}`)
  })
  proc.on('exit', (code, signal) => {
    console.log(`[tinyasr] exited code=${code} signal=${signal}`)
    if (child === proc) {
      child = null
      activePort = null
      readyPromise = null
      if (!shuttingDown) {
        status = { state: 'error', port: null, error: `进程已退出 (code=${code ?? signal})` }
      }
    }
  })

  await waitForHealth(port, proc)
  status = { state: 'ready', port }
  console.log(`[tinyasr] ready at http://${HOST}:${port}`)
}

export function getTinyAsrStatus(): TinyAsrStatus {
  return status
}

export function initTinyAsr(): void {
  shuttingDown = false
  if (readyPromise) return
  status = { state: 'starting', port: null }
  readyPromise = startServer().catch((error) => {
    const message = error instanceof Error ? error.message : String(error)
    console.error('[tinyasr] 启动失败:', message)
    status = { state: 'error', port: null, error: message }
    readyPromise = null
    if (child) {
      try {
        child.kill('SIGTERM')
      } catch {
        /* ignore */
      }
      child = null
      activePort = null
    }
    throw error
  })
  // 启动阶段在后台跑，避免阻塞 app.whenReady()
  readyPromise.catch(() => undefined)
}

export async function ensureTinyAsrReady(): Promise<number> {
  if (status.state === 'ready' && activePort !== null && child && child.exitCode === null) {
    return activePort
  }
  if (!readyPromise) {
    initTinyAsr()
  }
  await readyPromise
  if (activePort === null) {
    throw new Error(status.error || '本地语音引擎未就绪')
  }
  return activePort
}

export function stopTinyAsr(): void {
  shuttingDown = true
  readyPromise = null
  activePort = null
  if (child) {
    try {
      child.kill('SIGTERM')
    } catch {
      /* ignore */
    }
    child = null
  }
}

export async function transcribePcm16WithTinyAsr(
  pcm16: Buffer,
  options?: { signal?: AbortSignal },
): Promise<TranscriptionResult> {
  const port = await ensureTinyAsrReady()
  const start = Date.now()
  const timeoutSignal = AbortSignal.timeout(TRANSCRIBE_TIMEOUT_MS)
  const signal = options?.signal
    ? AbortSignal.any([options.signal, timeoutSignal])
    : timeoutSignal

  const response = await fetch(`http://${HOST}:${port}/v1/audio/transcriptions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: new Uint8Array(pcm16),
    signal,
  })

  const inferenceTime = (Date.now() - start) / 1000

  if (!response.ok) {
    const errorBody = await response.text()
    console.error(`[tinyasr] 转录请求失败 (${response.status})`, errorBody)
    throw new Error(`本地语音识别失败 (${response.status})`)
  }

  const result = (await response.json()) as { text?: string }
  return { text: (result.text ?? '').trim(), inferenceTime }
}
