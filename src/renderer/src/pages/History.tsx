import { useEffect, useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import type { HistoryEntry } from '../../../shared/ipc'
import { Card } from '../components/ui/card'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { Separator } from '../components/ui/separator'
import { TranscriptRow } from '../components/TranscriptRow'

type Filter = 'all' | 'polished' | 'raw-only' | 'failed'

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: '全部' },
  { value: 'polished', label: '已润色' },
  { value: 'raw-only', label: '仅原文' },
  { value: 'failed', label: '失败' },
]

function dayLabel(timestamp: number): string {
  const date = new Date(timestamp)
  const now = new Date()
  if (date.toDateString() === now.toDateString()) return '今天'
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (date.toDateString() === yesterday.toDateString()) return '昨天'
  return date.toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' })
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
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<Filter>('all')

  function refresh(): void {
    window.scribeBridge
      .listHistory()
      .then((next) => {
        setEntries(next)
        setLoading(false)
      })
      .catch((err) => {
        console.error('加载历史记录失败:', err)
        setLoading(false)
      })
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
      }
    })
  }, [entries, search, filter])

  const groups = useMemo(() => groupByDay(filtered), [filtered])

  async function handleCopy(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text)
    } catch (err) {
      console.error('复制失败:', err)
    }
  }

  async function handleRepaste(text: string): Promise<void> {
    try {
      await window.scribeBridge.pasteText(text)
    } catch (err) {
      console.error('重新粘贴失败:', err)
    }
  }

  async function handleDelete(id: string): Promise<void> {
    try {
      const next = await window.scribeBridge.deleteHistoryEntry(id)
      setEntries(next)
    } catch (err) {
      console.error('删除记录失败:', err)
    }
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
    link.download = `飞鸟速记-历史记录-${new Date().toISOString().slice(0, 10)}.txt`
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      {!loading && entries.length > 0 && (
        <div className="flex flex-col gap-2.5 border-b border-border/60 px-6 py-3.5">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="搜索转写内容..."
                className="h-8 pr-3 pl-8 text-[12.5px]"
              />
            </div>
            <Button variant="outline" size="sm" className="h-8" disabled={filtered.length === 0} onClick={handleExport}>
              导出
            </Button>
          </div>
          <div className="flex gap-1.5 overflow-x-auto">
            {FILTERS.map((item) => {
              const active = filter === item.value
              return (
                <button
                  key={item.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(item.value)}
                  className={`inline-flex shrink-0 cursor-pointer items-center rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'border-transparent bg-primary text-primary-foreground'
                      : 'border-border bg-transparent text-muted-foreground hover:bg-muted hover:text-foreground'
                  }`}
                >
                  {item.label}
                </button>
              )
            })}
          </div>
        </div>
      )}

      <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-6 py-5">
        {loading ? (
          <Card>
            <div className="px-7 py-8 text-center text-[12.5px] text-muted-foreground">
              加载中...
            </div>
          </Card>
        ) : entries.length === 0 ? (
          <Card>
            <div className="px-7 py-8 text-center text-[12.5px] text-muted-foreground">
              还没有转写记录
            </div>
          </Card>
        ) : groups.length === 0 ? (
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
