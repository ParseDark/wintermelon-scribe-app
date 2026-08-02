import { useEffect, useMemo, useState } from 'react'
import type { HistoryEntry, TranscriptionProviderLabel } from '../../../shared/ipc'
import { Card } from '../components/ui/card'
import { Badge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { Separator } from '../components/ui/separator'
import { TranscriptRow } from '../components/TranscriptRow'

type Filter = 'all' | 'polished' | 'raw-only' | 'failed' | TranscriptionProviderLabel

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: '全部' },
  { value: 'polished', label: '已润色' },
  { value: 'raw-only', label: '仅原文' },
  { value: 'failed', label: '失败' },
  { value: 'paraformer', label: '快速' },
  { value: 'siliconflow', label: '普通' },
]

function dayLabel(timestamp: number): string {
  const date = new Date(timestamp)
  const now = new Date()
  if (date.toDateString() === now.toDateString()) return '今天'
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (date.toDateString() === yesterday.toDateString()) return '昨天'
  return date.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' })
}

function groupByDay(entries: HistoryEntry[]): { label: string; entries: HistoryEntry[] }[] {
  const groups = new Map<string, HistoryEntry[]>()
  for (const entry of entries) {
    const label = dayLabel(entry.timestamp)
    const list = groups.get(label) ?? []
    list.push(entry)
    groups.set(label, list)
  }
  return [...groups.entries()].map(([label, list]) => ({ label, entries: list }))
}

export function History(): React.JSX.Element {
  const [entries, setEntries] = useState<HistoryEntry[]>([])
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<Filter>('all')

  function refresh(): void {
    window.scribeBridge.listHistory().then(setEntries)
  }

  useEffect(() => {
    refresh()
    const offResult = window.scribeBridge.onPipelineResult(refresh)
    const offError = window.scribeBridge.onPipelineError(refresh)
    return () => {
      offResult()
      offError()
    }
  }, [])

  const filtered = useMemo(() => {
    return entries.filter((entry) => {
      if (search.trim()) {
        const q = search.trim().toLowerCase()
        if (!entry.finalText.toLowerCase().includes(q) && !entry.rawText.toLowerCase().includes(q)) {
          return false
        }
      }
      switch (filter) {
        case 'all':
          return true
        case 'polished':
          return entry.success && entry.llmApplied
        case 'raw-only':
          return entry.success && !entry.llmApplied
        case 'failed':
          return !entry.success
        default:
          return entry.provider === filter
      }
    })
  }, [entries, search, filter])

  const groups = useMemo(() => groupByDay(filtered), [filtered])

  async function handleCopy(text: string): Promise<void> {
    await navigator.clipboard.writeText(text)
  }

  async function handleRepaste(text: string): Promise<void> {
    await window.scribeBridge.pasteText(text)
  }

  async function handleDelete(id: string): Promise<void> {
    if (!confirm('确认删除这条记录？')) return
    const next = await window.scribeBridge.deleteHistoryEntry(id)
    setEntries(next)
  }

  function handleExport(): void {
    const lines = [...filtered]
      .sort((a, b) => a.timestamp - b.timestamp)
      .map((entry) => {
        const time = new Date(entry.timestamp).toLocaleString('zh-CN')
        const text = entry.success ? entry.finalText : `[转录失败] ${entry.errorMessage ?? ''}`
        return `[${time}] ${text}`
      })
    const blob = new Blob([lines.join('\n\n')], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `冬瓜速记-历史记录-${new Date().toISOString().slice(0, 10)}.txt`
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <div className="px-6 pt-5">
        <Card className="flex flex-col gap-3 px-6 py-4">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[12px] text-muted-foreground">
                ⌕
              </span>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="搜索转写内容..."
                className="h-8 w-full rounded-md border border-input bg-input pr-3 pl-8 text-[12.5px] text-foreground shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
              />
            </div>
            <Button variant="outline" disabled={filtered.length === 0} onClick={handleExport}>
              导出
            </Button>
          </div>
          <div className="flex gap-1.5 overflow-x-auto">
            {FILTERS.map((item) => (
              <Badge
                key={item.value}
                variant={filter === item.value ? 'default' : 'outline'}
                className="cursor-pointer px-2.5 py-1 text-[11.5px]"
                onClick={() => setFilter(item.value)}
              >
                {item.label}
                {/* 这一排是 overflow-x-auto，绝对定位的角标会被裁掉，改成行内跟在
                    文字后面。 */}
                {item.value === 'paraformer' && (
                  <span aria-hidden="true" className="ml-0.5 text-[12px] leading-none text-warning">
                    ⚡
                  </span>
                )}
              </Badge>
            ))}
          </div>
        </Card>
      </div>

      <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-6 py-5">
        {groups.length === 0 ? (
          <Card>
            <div className="px-7 py-8 text-center text-[12.5px] text-muted-foreground">
              没有找到匹配的记录
            </div>
          </Card>
        ) : (
          groups.map((group) => (
            <div key={group.label} className="flex flex-col gap-2.5">
              <div className="px-0.5 text-[11.5px] font-semibold text-muted-foreground uppercase tracking-wide">
                {group.label}
              </div>
              <Card className="overflow-hidden">
                {group.entries.map((entry, index) => (
                  <div key={entry.id}>
                    {index > 0 && <Separator />}
                    <TranscriptRow
                      entry={entry}
                      variant="full"
                      onCopy={handleCopy}
                      onRepaste={handleRepaste}
                      onDelete={handleDelete}
                    />
                  </div>
                ))}
              </Card>
            </div>
          ))
        )}
        <p className="pb-2 text-center text-[11px] text-muted-foreground">
          仅显示最近 30 天记录 · 数据保存在本地
        </p>
      </div>
    </div>
  )
}
