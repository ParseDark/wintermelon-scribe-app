import { app } from 'electron'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { pipelineEvents } from './pipeline'
import {
  IpcChannel,
  type HistoryEntry,
  type PipelineResultPayload,
  type PipelineErrorPayload,
  type PipelineStatusPayload,
  type TranscriptionProviderLabel,
} from '../shared/ipc'

const historyFilePath = join(app.getPath('userData'), 'history.json')
const MAX_ENTRIES = 200
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000 // 30 天，与 features/history/README.md 声明的保留策略一致

function readPersistedHistory(): HistoryEntry[] {
  if (!existsSync(historyFilePath)) return []
  try {
    const parsed = JSON.parse(readFileSync(historyFilePath, 'utf-8'))
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

let entries: HistoryEntry[] = readPersistedHistory()
let lastKnownProvider: TranscriptionProviderLabel | null = null

function prune(list: HistoryEntry[]): HistoryEntry[] {
  const cutoff = Date.now() - MAX_AGE_MS
  return list.filter((entry) => entry.timestamp >= cutoff).slice(-MAX_ENTRIES)
}

function persist(): void {
  entries = prune(entries)
  writeFileSync(historyFilePath, JSON.stringify(entries, null, 2), 'utf-8')
}

function append(entry: HistoryEntry): void {
  entries.push(entry)
  persist()
}

export function listHistory(): HistoryEntry[] {
  return [...entries].sort((a, b) => b.timestamp - a.timestamp)
}

export function deleteHistoryEntry(id: string): HistoryEntry[] {
  entries = entries.filter((entry) => entry.id !== id)
  persist()
  return listHistory()
}

export function clearHistory(): HistoryEntry[] {
  entries = []
  persist()
  return listHistory()
}

export function initHistory(): void {
  pipelineEvents.on(IpcChannel.PipelineStatus, (payload: PipelineStatusPayload) => {
    if (payload.provider) lastKnownProvider = payload.provider
  })

  pipelineEvents.on(IpcChannel.PipelineResult, (payload: PipelineResultPayload) => {
    append({
      id: randomUUID(),
      timestamp: Date.now(),
      rawText: payload.rawText,
      finalText: payload.finalText,
      provider: lastKnownProvider,
      llmApplied: payload.llmApplied,
      pasteSuccess: payload.pasteSuccess,
      success: true,
    })
    lastKnownProvider = null
  })

  pipelineEvents.on(IpcChannel.PipelineError, (payload: PipelineErrorPayload) => {
    // llm-processing/pasting 阶段的失败发生在转录已经成功之后，不应该计入
    // "转录失败"——那样会误导用户以为是识别引擎不可靠。
    if (payload.stage === 'llm-processing' || payload.stage === 'pasting') {
      lastKnownProvider = null
      return
    }
    append({
      id: randomUUID(),
      timestamp: Date.now(),
      rawText: '',
      finalText: '',
      provider: lastKnownProvider,
      llmApplied: false,
      pasteSuccess: false,
      success: false,
      errorMessage: payload.message,
    })
    lastKnownProvider = null
  })
}
