import { useState } from 'react'
import type { HistoryEntry } from '../../../shared/ipc'
import { Badge } from './ui/badge'
import { Button } from './ui/button'

const PROVIDER_LABEL: Record<string, string> = {
  tinyasr: '本地',
  paraformer: '快速',
  siliconflow: '普通',
  groq: '普通',
}

function formatTime(timestamp: number): string {
  const date = new Date(timestamp)
  const now = new Date()
  const isToday = date.toDateString() === now.toDateString()
  const time = date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
  if (isToday) return time
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (date.toDateString() === yesterday.toDateString()) return `昨天 ${time}`
  return `${date.getMonth() + 1}/${date.getDate()} ${time}`
}

interface TranscriptRowProps {
  entry: HistoryEntry
  variant: 'compact' | 'full'
  onCopy?: (text: string) => void
  onRepaste?: (text: string) => void
  onDelete?: (id: string) => void
}

export function TranscriptRow({
  entry,
  variant,
  onCopy,
  onRepaste,
  onDelete,
}: TranscriptRowProps): React.JSX.Element {
  const [confirmingDelete, setConfirmingDelete] = useState(false)

  function renderDeleteAction(): React.JSX.Element | null {
    if (!onDelete) return null
    if (confirmingDelete) {
      return (
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setConfirmingDelete(false)}
          >
            取消
          </Button>
          <Button
            variant="destructive"
            size="sm"
            onClick={() => {
              setConfirmingDelete(false)
              onDelete(entry.id)
            }}
          >
            确认删除
          </Button>
        </div>
      )
    }
    return (
      <Button variant="destructive" size="sm" onClick={() => setConfirmingDelete(true)}>
        删除
      </Button>
    )
  }

  if (!entry.success) {
    const errorText = entry.errorMessage ?? '转录失败'

    if (variant === 'compact') {
      return (
        <div className="flex items-center gap-4 px-7 py-4">
          <span className="w-16 shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">
            {formatTime(entry.timestamp)}
          </span>
          <p className="flex-1 truncate text-[13px] italic text-muted-foreground">{errorText}</p>
          <Badge variant="destructive">转录失败</Badge>
        </div>
      )
    }

    return (
      <div className="group flex flex-col gap-2 px-6 py-3.5">
        <div className="flex items-center justify-between gap-3">
          <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
            {formatTime(entry.timestamp)}
          </span>
          <Badge variant="destructive">转录失败</Badge>
        </div>
        <p className="text-[13px] leading-relaxed break-words text-muted-foreground italic">
          {errorText}
        </p>
        <div className="flex items-center justify-end gap-1.5 opacity-70 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
          {onCopy && (
            <Button variant="ghost" size="sm" onClick={() => onCopy(errorText)}>
              ⧉ 复制错误
            </Button>
          )}
          {renderDeleteAction()}
        </div>
      </div>
    )
  }

  const badges = (
    <div className="flex shrink-0 gap-1.5">
      {entry.provider && entry.provider !== 'tinyasr' && (
        <Badge variant="secondary">
          {PROVIDER_LABEL[entry.provider] ?? entry.provider}
        </Badge>
      )}
      {entry.llmApplied && <Badge>已润色</Badge>}
    </div>
  )

  if (variant === 'compact') {
    return (
      <div className="flex items-center gap-4 px-7 py-4">
        <span className="w-16 shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">
          {formatTime(entry.timestamp)}
        </span>
        <p className="flex-1 truncate text-[13px] text-card-foreground">{entry.finalText}</p>
        {badges}
        {onCopy && (
          <Button variant="ghost" size="sm" onClick={() => onCopy(entry.finalText)}>
            ⧉ 复制
          </Button>
        )}
      </div>
    )
  }

  return (
    <div className="group flex flex-col gap-2 px-6 py-3.5">
      <div className="flex items-center justify-between gap-3">
        <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
          {formatTime(entry.timestamp)}
        </span>
        {badges}
      </div>
      <p className="text-[13px] leading-relaxed text-card-foreground">{entry.finalText}</p>
      <div className="flex items-center justify-end gap-1.5 opacity-70 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
        {onCopy && (
          <Button variant="ghost" size="sm" onClick={() => onCopy(entry.finalText)}>
            ⧉ 复制
          </Button>
        )}
        {onRepaste && (
          <Button variant="ghost" size="sm" onClick={() => onRepaste(entry.finalText)}>
            ↩ 重新粘贴
          </Button>
        )}
        {renderDeleteAction()}
      </div>
    </div>
  )
}
