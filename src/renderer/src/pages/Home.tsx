import { useCallback, useEffect, useState } from 'react'
import { ArrowRight, Cpu, Mic, RefreshCw, Sparkles, Zap } from 'lucide-react'
import { formatHotkey } from '../../../shared/hotkey'
import type { AppConfig, HistoryEntry, TinyAsrStatus } from '../../../shared/ipc'
import type { View } from '../components/NavTabs'
import { Card, CardHeader, CardTitle, CardDescription } from '../components/ui/card'
import { Button } from '../components/ui/button'
import { Separator } from '../components/ui/separator'
import { TranscriptRow } from '../components/TranscriptRow'

function statusMeta(status: TinyAsrStatus | null): {
  label: string
  dotClass: string
  pillClass: string
} {
  if (!status || status.state === 'starting') {
    return {
      label: '引擎启动中',
      dotClass: 'bg-warning',
      pillClass: 'border-warning/30 bg-warning/10 text-warning',
    }
  }
  if (status.state === 'ready') {
    return {
      label: '离线就绪',
      dotClass: 'bg-success',
      pillClass: 'border-success/25 bg-success/10 text-success',
    }
  }
  return {
    label: '启动异常',
    dotClass: 'bg-destructive',
    pillClass: 'border-destructive/25 bg-destructive/10 text-destructive',
  }
}

export function Home({
  config,
  onNavigate,
  needsRestart = false,
}: {
  config: AppConfig
  onNavigate: (view: View) => void
  needsRestart?: boolean
}): React.JSX.Element {
  const [recent, setRecent] = useState<HistoryEntry[]>([])
  const [asrStatus, setAsrStatus] = useState<TinyAsrStatus | null>(null)

  const refreshAsrStatus = useCallback((): void => {
    void window.scribeBridge.getTinyAsrStatus().then(setAsrStatus)
  }, [])

  useEffect(() => {
    function refresh(): void {
      window.scribeBridge.listHistory().then((entries) => setRecent(entries.slice(0, 3)))
    }
    refresh()
    refreshAsrStatus()

    const poll = setInterval(() => {
      void window.scribeBridge.getTinyAsrStatus().then((next) => {
        setAsrStatus(next)
        if (next.state !== 'starting') clearInterval(poll)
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

  const asr = statusMeta(asrStatus)
  const hotkeyLabel = formatHotkey(config.hotkey)

  async function handleCopy(text: string): Promise<void> {
    await navigator.clipboard.writeText(text)
  }

  return (
    <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-6 py-5">
      {needsRestart && (
        <Card className="border-primary/30 bg-primary/10">
          <CardHeader>
            <div>
              <CardTitle className="text-[14px]">需要重启后热键才生效</CardTitle>
              <CardDescription>
                辅助功能权限是本次运行期间才授予的，重启应用后键盘监听才会接管。
              </CardDescription>
            </div>
            <Button size="sm" onClick={() => window.scribeBridge.relaunchApp()}>
              立即重启
            </Button>
          </CardHeader>
        </Card>
      )}

      {/* Hero 状态卡片 */}
      <Card className="relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/45 to-transparent"
        />
        <div className="flex items-center justify-between gap-4 px-6 py-5">
          <div className="flex items-center gap-3.5">
            <div className="relative flex size-11 shrink-0 items-center justify-center rounded-2xl border border-primary/20 bg-primary/10 text-primary">
              <Mic className="size-5" />
              <span className="absolute -right-0.5 -bottom-0.5 flex size-3">
                <span
                  className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-55 ${asr.dotClass}`}
                />
                <span
                  className={`relative inline-flex size-3 rounded-full ring-2 ring-card ${asr.dotClass}`}
                />
              </span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[16px] font-semibold tracking-tight">随时开始听写</span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-medium ${asr.pillClass}`}
                >
                  {asr.label}
                </span>
              </div>
              <p className="mt-0.5 text-[12px] text-muted-foreground">
                按住热键说话，边说边出字，松开自动粘贴到光标处
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="flex shrink-0 items-center gap-1.5 rounded-xl border border-border bg-muted/60 px-2.5 py-2 transition-colors hover:bg-accent/70"
            title="修改触发热键"
          >
            <span className="kbd-cap">{hotkeyLabel}</span>
          </button>
        </div>

        <Separator />

        <div className="grid grid-cols-3 divide-x divide-border">
          <div className="flex items-center gap-3 px-5 py-3.5">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
              <Cpu className="size-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[10.5px] font-medium text-muted-foreground">识别引擎</div>
              <div className="flex items-center gap-1 truncate text-[12.5px] font-semibold">
                TinyASR 本地
                {asrStatus?.state === 'error' && (
                  <button
                    type="button"
                    onClick={refreshAsrStatus}
                    title="刷新状态"
                    className="text-muted-foreground hover:text-foreground"
                  >
                    <RefreshCw size={11} />
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 px-5 py-3.5">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
              <Zap className="size-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[10.5px] font-medium text-muted-foreground">实时预览</div>
              <div className="truncate text-[12.5px] font-semibold">自适应 300ms</div>
            </div>
          </div>

          <div className="flex items-center gap-3 px-5 py-3.5">
            <div
              className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${
                config.llm.enabled ? 'bg-primary/12 text-primary' : 'bg-muted text-muted-foreground'
              }`}
            >
              <Sparkles className="size-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[10.5px] font-medium text-muted-foreground">AI 润色</div>
              <div className="truncate text-[12.5px] font-semibold">
                {config.llm.enabled ? '已开启' : '已关闭'}
              </div>
            </div>
          </div>
        </div>

        {asrStatus?.state === 'error' && asrStatus.error && (
          <>
            <Separator />
            <div className="px-6 py-3 text-[12px] text-destructive">{asrStatus.error}</div>
          </>
        )}
      </Card>

      {/* 最近转写 */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between px-1">
          <span className="text-[11.5px] font-semibold tracking-wide text-muted-foreground">
            最近转写
          </span>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 gap-1 px-2 text-[12px] text-muted-foreground hover:text-foreground"
            onClick={() => onNavigate('history')}
          >
            查看全部
            <ArrowRight className="size-3.5" />
          </Button>
        </div>

        {recent.length === 0 ? (
          <Card>
            <div className="flex flex-col items-center gap-2 px-6 py-9 text-center">
              <div className="flex size-10 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                <Mic className="size-4.5" />
              </div>
              <div className="text-[13px] font-medium text-foreground">还没有转写记录</div>
              <div className="text-[12px] text-muted-foreground">
                在任意输入框按住 <span className="kbd-cap mx-0.5 h-5 text-[11px]">{hotkeyLabel}</span>{' '}
                说一句话试试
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

      <p className="px-1 pb-2 text-center text-[11px] leading-relaxed text-muted-foreground">
        全程本地离线识别（16 kHz PCM），录音不会离开本机；仅在开启 AI 润色时发送文本至所选模型服务。
      </p>
    </div>
  )
}
