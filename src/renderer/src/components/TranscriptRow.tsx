import { useState } from 'react'
import type { HistoryEntry } from '../../../shared/ipc'
import { useI18n, type Locale } from '../lib/i18n'
import { Badge } from './ui/badge'
import { Button } from './ui/button'

function formatTime(timestamp: number, locale: Locale): string {
  const date = new Date(timestamp)
  const now = new Date()
  const isToday = date.toDateString() === now.toDateString()
  const time = date.toLocaleTimeString(locale === 'zh' ? 'zh-CN' : 'en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  if (isToday) return time
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (date.toDateString() === yesterday.toDateString()) {
    return locale === 'zh' ? `昨天 ${time}` : `Yesterday ${time}`
  }
  return `${date.getMonth() + 1}/${date.getDate()} ${time}`
}

function formatDuration(sec: number): string {
  if (sec < 1) return `${Math.round(sec * 1000)}ms`
  return `${sec.toFixed(1)}s`
}

function formatMetrics(
  entry: HistoryEntry,
  variant: 'compact' | 'full',
  t: (zh: string, en: string) => string,
): string | null {
  const infer = entry.inferenceTime
  if (infer == null || !Number.isFinite(infer) || infer <= 0) return null

  const audio = entry.recordTime
  const hasAudio = audio != null && Number.isFinite(audio) && audio > 0
  const rtfx = hasAudio ? audio / infer : null

  if (variant === 'compact') {
    const parts = [formatDuration(infer)]
    if (rtfx != null && Number.isFinite(rtfx)) parts.push(`${rtfx.toFixed(1)}x`)
    return parts.join(' · ')
  }

  const parts: string[] = []
  if (hasAudio) {
    parts.push(t(`音频 ${formatDuration(audio)}`, `${formatDuration(audio)} audio`))
  }
  const inferLabel =
    rtfx != null && Number.isFinite(rtfx)
      ? t(
          `转写 ${formatDuration(infer)} (${rtfx.toFixed(1)}x)`,
          `${formatDuration(infer)} ASR (${rtfx.toFixed(1)}x)`,
        )
      : t(`转写 ${formatDuration(infer)}`, `${formatDuration(infer)} ASR`)
  parts.push(inferLabel)

  const llm = entry.llmTime
  if (entry.llmApplied && llm != null && Number.isFinite(llm) && llm > 0) {
    parts.push(t(`润色 ${formatDuration(llm)}`, `${formatDuration(llm)} polish`))
  }

  return parts.join(' · ')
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
  const { locale, t } = useI18n()
  const [confirmingDelete, setConfirmingDelete] = useState(false)

  function providerLabel(provider: string): string {
    switch (provider) {
      case 'tinyasr':
        return t('本地', 'Local')
      case 'paraformer':
        return t('快速', 'Fast')
      case 'siliconflow':
      case 'groq':
        return t('普通', 'Standard')
      default:
        return provider
    }
  }

  function renderDeleteAction(): React.JSX.Element | null {
    if (!onDelete) return null
    if (confirmingDelete) {
      return (
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" onClick={() => setConfirmingDelete(false)}>
            {t('取消', 'Cancel')}
          </Button>
          <Button
            variant="destructive"
            size="sm"
            onClick={() => {
              setConfirmingDelete(false)
              onDelete(entry.id)
            }}
          >
            {t('确认删除', 'Confirm')}
          </Button>
        </div>
      )
    }
    return (
      <Button variant="destructive" size="sm" onClick={() => setConfirmingDelete(true)}>
        {t('删除', 'Delete')}
      </Button>
    )
  }

  if (!entry.success) {
    const errorText = entry.errorMessage ?? t('转录失败', 'Transcription failed')

    if (variant === 'compact') {
      return (
        <div className="flex items-center gap-4 px-7 py-4">
          <span className="w-16 shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">
            {formatTime(entry.timestamp, locale)}
          </span>
          <p className="flex-1 truncate text-[13px] italic text-muted-foreground">{errorText}</p>
          <Badge variant="destructive">{t('转录失败', 'Failed')}</Badge>
        </div>
      )
    }

    return (
      <div className="group flex flex-col gap-2 px-6 py-3.5">
        <div className="flex items-center justify-between gap-3">
          <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
            {formatTime(entry.timestamp, locale)}
          </span>
          <Badge variant="destructive">{t('转录失败', 'Failed')}</Badge>
        </div>
        <p className="text-[13px] leading-relaxed break-words text-muted-foreground italic">
          {errorText}
        </p>
        <div className="flex items-center justify-end gap-1.5 opacity-70 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
          {onCopy && (
            <Button variant="ghost" size="sm" onClick={() => onCopy(errorText)}>
              {t('⧉ 复制错误', '⧉ Copy Error')}
            </Button>
          )}
          {renderDeleteAction()}
        </div>
      </div>
    )
  }

  const metricsLabel = formatMetrics(entry, variant, t)

  const badges = (
    <div className="flex shrink-0 items-center gap-1.5">
      {entry.provider && entry.provider !== 'tinyasr' && (
        <Badge variant="secondary">{providerLabel(entry.provider)}</Badge>
      )}
      {entry.llmApplied && <Badge>{t('已润色', 'Polished')}</Badge>}
    </div>
  )

  if (variant === 'compact') {
    return (
      <div className="flex items-center gap-4 px-7 py-4">
        <span className="w-16 shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">
          {formatTime(entry.timestamp, locale)}
        </span>
        <p className="flex-1 truncate text-[13px] text-card-foreground">{entry.finalText}</p>
        {metricsLabel && (
          <span
            className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground"
            title={formatMetrics(entry, 'full', t) ?? undefined}
          >
            {metricsLabel}
          </span>
        )}
        {badges}
        {onCopy && (
          <Button variant="ghost" size="sm" onClick={() => onCopy(entry.finalText)}>
            {t('⧉ 复制', '⧉ Copy')}
          </Button>
        )}
      </div>
    )
  }

  return (
    <div className="group flex flex-col gap-2 px-6 py-3.5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono text-[11px] tabular-nums text-muted-foreground">
          <span>{formatTime(entry.timestamp, locale)}</span>
          {metricsLabel && (
            <>
              <span aria-hidden="true" className="opacity-40">
                |
              </span>
              <span>{metricsLabel}</span>
            </>
          )}
        </div>
        {badges}
      </div>
      <p className="text-[13px] leading-relaxed text-card-foreground">{entry.finalText}</p>
      <div className="flex items-center justify-end gap-1.5 opacity-70 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
        {onCopy && (
          <Button variant="ghost" size="sm" onClick={() => onCopy(entry.finalText)}>
            {t('⧉ 复制', '⧉ Copy')}
          </Button>
        )}
        {onRepaste && (
          <Button variant="ghost" size="sm" onClick={() => onRepaste(entry.finalText)}>
            {t('↩ 重新粘贴', '↩ Re-paste')}
          </Button>
        )}
        {renderDeleteAction()}
      </div>
    </div>
  )
}
