import { useCallback, useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import type { AppConfig, HistoryEntry, TinyAsrStatus } from '../../../shared/ipc'
import type { View } from '../components/NavTabs'
import { Card, CardHeader, CardTitle, CardDescription } from '../components/ui/card'
import { Badge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { Separator } from '../components/ui/separator'
import { TranscriptRow } from '../components/TranscriptRow'

function statusText(status: TinyAsrStatus | null): { label: string; dotClass: string } {
  if (!status || status.state === 'starting') {
    return { label: '启动中', dotClass: 'bg-warning' }
  }
  if (status.state === 'ready') {
    return { label: '已就绪', dotClass: 'bg-success' }
  }
  return { label: '启动失败', dotClass: 'bg-destructive' }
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

  const asr = statusText(asrStatus)

  async function handleCopy(text: string): Promise<void> {
    await navigator.clipboard.writeText(text)
  }

  return (
    <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-6 py-6">
      {needsRestart && (
        <Card className="border-primary/35 bg-primary/10">
          <CardHeader>
            <div>
              <CardTitle className="text-[14px]">需要重启后热键才生效</CardTitle>
              <CardDescription>
                辅助功能权限是本次运行期间才授予的，键盘监听需要重启应用才能接管。
              </CardDescription>
            </div>
            <Button size="sm" onClick={() => window.scribeBridge.relaunchApp()}>
              立即重启
            </Button>
          </CardHeader>
        </Card>
      )}

      {/* 状态卡片 */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <span className="relative flex size-3 shrink-0">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-50" />
              <span className="relative inline-flex size-3 rounded-full bg-success" />
            </span>
            <div>
              <CardTitle className="text-[16px]">正在监听热键</CardTitle>
              <CardDescription>按住即可开始录音，松开自动本地识别并粘贴</CardDescription>
            </div>
          </div>
          <Badge variant="secondary" className="px-3 py-1.5 font-mono text-[12px]">
            ⌃ + /
          </Badge>
        </CardHeader>
        <Separator />
        <div className="grid grid-cols-3 gap-6 px-7 py-5">
          <div className="flex flex-col gap-1">
            <span className="text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">
              语音识别
            </span>
            <span className="flex items-center gap-1.5 text-[13px] font-semibold">
              <span className={`size-1.5 rounded-full ${asr.dotClass}`} />
              {asr.label}
              {asrStatus?.state === 'error' && (
                <button
                  type="button"
                  onClick={refreshAsrStatus}
                  title="刷新状态"
                  className="ml-1 text-muted-foreground hover:text-foreground"
                >
                  <RefreshCw size={12} />
                </button>
              )}
            </span>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">
              运行方式
            </span>
            <span className="flex items-center gap-1.5 text-[13px] font-semibold">
              <span className="size-1.5 rounded-full bg-success" />
              内置 TinyASR
            </span>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">
              AI 润色
            </span>
            <span className="flex items-center gap-1.5 text-[13px] font-semibold">
              <span className={`size-1.5 rounded-full ${config.llm.enabled ? 'bg-success' : 'bg-muted-foreground'}`} />
              {config.llm.enabled ? '已开启' : '已关闭'}
            </span>
          </div>
        </div>
        {asrStatus?.state === 'error' && asrStatus.error && (
          <>
            <Separator />
            <div className="px-7 py-3 text-[12px] text-destructive">{asrStatus.error}</div>
          </>
        )}
      </Card>

      {/* 最近转写 */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-baseline justify-between px-0.5">
          <span className="text-[11.5px] font-semibold uppercase tracking-wide text-muted-foreground">
            最近转写
          </span>
          <Button variant="link" className="h-auto p-0" onClick={() => onNavigate('history')}>
            查看全部 →
          </Button>
        </div>

        {recent.length === 0 ? (
          <Card>
            <div className="px-7 py-8 text-center text-[12.5px] text-muted-foreground">
              还没有转写记录，试试按住 ⌃ + / 说话
            </div>
          </Card>
        ) : (
          <Card className="overflow-hidden">
            {recent.map((entry, index) => (
              <div key={entry.id}>
                {index > 0 && <Separator />}
                <TranscriptRow entry={entry} variant="compact" onCopy={handleCopy} />
              </div>
            ))}
          </Card>
        )}
        <p className="px-0.5 text-center text-[11px] text-muted-foreground">
          仅展示本地最近记录，历史页可搜索与导出
        </p>
      </section>

      <p className="px-0.5 pb-2 text-[11px] leading-relaxed text-muted-foreground">
        语音识别使用内置 TinyASR 本地离线完成（16 kHz PCM），无需账号、API Key 或联网；仅在开启 AI 润色时才会将文本发送至所配置的模型服务。
      </p>
    </div>
  )
}
