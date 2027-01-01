import { useCallback, useEffect, useState } from 'react'
import { ArrowRight, Mic, RefreshCw, Sparkles } from 'lucide-react'
import { formatHotkey } from '../../../shared/hotkey'
import type { AppConfig, HistoryEntry, TinyAsrStatus } from '../../../shared/ipc'
import { useI18n } from '../lib/i18n'
import type { View } from '../components/NavTabs'
import { Card } from '../components/ui/card'
import { Button } from '../components/ui/button'
import { Separator } from '../components/ui/separator'
import { RestartBanner } from '../components/RestartBanner'
import { TranscriptRow } from '../components/TranscriptRow'

export function Home({
  config,
  onNavigate,
  needsRestart = false,
}: {
  config: AppConfig
  onNavigate: (view: View) => void
  needsRestart?: boolean
}): React.JSX.Element {
  const { t } = useI18n()
  const [recent, setRecent] = useState<HistoryEntry[]>([])
  const [asrStatus, setAsrStatus] = useState<TinyAsrStatus | null>(null)

  const refreshAsrStatus = useCallback((): void => {
    window.scribeBridge
      .getTinyAsrStatus()
      .then(setAsrStatus)
      .catch((err) => console.error('获取引擎状态失败:', err))
  }, [])

  useEffect(() => {
    function refresh(): void {
      window.scribeBridge
        .listHistory()
        .then((entries) => setRecent(entries.slice(0, 3)))
        .catch((err) => console.error('获取最近记录失败:', err))
    }
    refresh()
    refreshAsrStatus()

    const poll = setInterval(() => {
      window.scribeBridge
        .getTinyAsrStatus()
        .then((next) => {
          setAsrStatus(next)
          if (next.state !== 'starting') clearInterval(poll)
        })
        .catch((err) => {
          console.error('轮询引擎状态失败:', err)
          clearInterval(poll)
        })
    }, 500)

    const offResult = window.scribeBridge.onPipelineResult(() => {
      refresh()
      refreshAsrStatus()
    })
    const offError = window.scribeBridge.onPipelineError(() => {
      refresh()
      refreshAsrStatus()
    })
    return () => {
      clearInterval(poll)
      offResult()
      offError()
    }
  }, [refreshAsrStatus])

  const asr =
    !asrStatus || asrStatus.state === 'starting'
      ? {
          label: t('引擎启动中', 'Starting'),
          dotClass: 'bg-warning',
          pillClass: 'border-warning/30 bg-warning/10 text-warning',
        }
      : asrStatus.state === 'ready'
        ? {
            label: t('离线就绪', 'Offline Ready'),
            dotClass: 'bg-success',
            pillClass: 'border-success/25 bg-success/10 text-success',
          }
        : {
            label: t('启动异常', 'Error'),
            dotClass: 'bg-destructive',
            pillClass: 'border-destructive/25 bg-destructive/10 text-destructive',
          }

  const hotkeyLabel = formatHotkey(config.hotkey)

  async function handleCopy(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text)
    } catch (err) {
      console.error('复制失败:', err)
    }
  }

  return (
    <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-6 py-5">
      {needsRestart && <RestartBanner />}

      <Card className="relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/45 to-transparent"
        />
        <div className="flex items-center justify-between gap-4 px-6 py-4.5">
          <div className="flex items-center gap-3.5">
            <div className="relative flex size-11 shrink-0 items-center justify-center rounded-2xl border border-primary/20 bg-primary/10 text-primary">
              <Mic className="size-5" />
              <span className="absolute -right-0.5 -bottom-0.5 flex size-3">
                {asrStatus?.state === 'starting' && (
                  <span
                    className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-55 ${asr.dotClass}`}
                  />
                )}
                <span
                  className={`relative inline-flex size-3 rounded-full ring-2 ring-card ${asr.dotClass}`}
                />
              </span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[15.5px] font-semibold tracking-tight">
                  {t('随时开始听写', 'Ready to Dictate')}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-medium ${asr.pillClass}`}
                >
                  {asr.label}
                </span>
                {asrStatus?.state === 'error' && (
                  <button
                    type="button"
                    onClick={refreshAsrStatus}
                    title={t('刷新状态', 'Refresh status')}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    <RefreshCw size={12} />
                  </button>
                )}
              </div>
              <div className="mt-0.5 flex items-center gap-2 text-[12px] text-muted-foreground">
                <span>
                  {t(
                    '按住热键说话，松开自动离线转写并粘贴',
                    'Hold hotkey to speak, release to transcribe offline & paste',
                  )}
                </span>
                {config.llm.enabled && (
                  <button
                    type="button"
                    onClick={() => onNavigate('settings')}
                    className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-1.5 py-0.5 text-[10.5px] font-medium text-primary hover:bg-primary/15"
                  >
                    <Sparkles className="size-2.5" />
                    {t('润色已开', 'AI Polish On')}
                  </button>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="flex shrink-0 items-center gap-1.5 rounded-xl border border-border bg-muted/60 px-2.5 py-2 transition-colors hover:bg-accent/70"
            title={t('修改触发热键', 'Change hotkey')}
          >
            <span className="kbd-cap">{hotkeyLabel}</span>
          </button>
        </div>

        {asrStatus?.state === 'error' && asrStatus.error && (
          <>
            <Separator />
            <div className="px-6 py-3 text-[12px] text-destructive">{asrStatus.error}</div>
          </>
        )}
      </Card>

      <section className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between px-1">
          <span className="text-[11.5px] font-semibold tracking-wide text-muted-foreground">
            {t('最近转写', 'Recent Transcripts')}
          </span>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 gap-1 px-2 text-[12px] text-muted-foreground hover:text-foreground"
            onClick={() => onNavigate('history')}
          >
            {t('查看全部', 'View All')}
            <ArrowRight className="size-3.5" />
          </Button>
        </div>

        {recent.length === 0 ? (
          <Card>
            <div className="flex flex-col items-center gap-2 px-6 py-9 text-center">
              <div className="flex size-10 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                <Mic className="size-4.5" />
              </div>
              <div className="text-[13px] font-medium text-foreground">
                {t('还没有转写记录', 'No transcripts yet')}
              </div>
              <div className="text-[12px] text-muted-foreground">
                {t('在任意输入框按住 ', 'Hold ')}
                <span className="kbd-cap mx-0.5 h-5 text-[11px]">{hotkeyLabel}</span>
                {t(' 说一句话试试', ' in any text field and speak')}
              </div>
            </div>
          </Card>
        ) : (
          <Card className="overflow-hidden">
            {recent.map((entry, index) => (
              <div key={entry.id} className="transition-colors hover:bg-muted/45">
                {index > 0 && <Separator />}
                <TranscriptRow entry={entry} variant="compact" onCopy={handleCopy} />
              </div>
            ))}
          </Card>
        )}
      </section>
    </div>
  )
}
