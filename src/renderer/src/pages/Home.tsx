import { useEffect, useState } from 'react'
import type { AppConfig, HistoryEntry } from '../../../shared/ipc'
import type { View } from '../components/NavTabs'
import { Card, CardHeader, CardTitle, CardDescription } from '../components/ui/card'
import { Badge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { Separator } from '../components/ui/separator'
import { TranscriptRow } from '../components/TranscriptRow'

export function Home({
  config,
  onNavigate,
  needsRestart = false,
}: {
  config: AppConfig
  onNavigate: (view: View) => void
  // 本次运行期间才授予辅助功能权限：热键要等重启才生效，需要就地提示。
  needsRestart?: boolean
}): React.JSX.Element {
  const [recent, setRecent] = useState<HistoryEntry[]>([])
  const [paused, setPaused] = useState(false)

  useEffect(() => {
    function refresh(): void {
      window.scribeBridge.listHistory().then((entries) => setRecent(entries.slice(0, 3)))
    }
    refresh()
    const offResult = window.scribeBridge.onPipelineResult(refresh)
    const offError = window.scribeBridge.onPipelineError(refresh)
    return () => {
      offResult()
      offError()
    }
  }, [])

  const streamingOk = config.streaming.enabled && !!config.streaming.dashscopeApiKey
  const batchKey =
    config.transcriptionProvider === 'siliconflow' ? config.siliconflow.apiKey : config.groq.apiKey
  const batchOk = !!batchKey

  async function togglePause(): Promise<void> {
    if (paused) {
      await window.scribeBridge.resumeHotkey()
      setPaused(false)
    } else {
      await window.scribeBridge.pauseHotkey()
      setPaused(true)
    }
  }

  async function handleCopy(text: string): Promise<void> {
    await navigator.clipboard.writeText(text)
  }

  return (
    <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-6 py-6">
      {/* 刚授予辅助功能权限时，下面的"正在监听热键"其实是假的——键盘钩子在启动时
          就以无权限状态跑起来了，必须重启。这里必须显式提示，否则用户只会觉得
          热键坏了。 */}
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
              {!paused && (
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-50" />
              )}
              <span
                className={`relative inline-flex size-3 rounded-full ${paused ? 'bg-muted-foreground' : 'bg-success'}`}
              />
            </span>
            <div>
              <CardTitle className="text-[16px]">{paused ? '热键已暂停' : '正在监听热键'}</CardTitle>
              <CardDescription>
                {paused ? '再次点击暂停按钮以恢复监听' : '按住即可开始录音，松开自动转写并粘贴'}
              </CardDescription>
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
              快速模式
            </span>
            <span className="flex items-center gap-1.5 text-[13px] font-semibold">
              <span className={`size-1.5 rounded-full ${streamingOk ? 'bg-success' : 'bg-destructive'}`} />
              阿里云 Paraformer
            </span>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">
              普通模式
            </span>
            <span className="flex items-center gap-1.5 text-[13px] font-semibold">
              <span className={`size-1.5 rounded-full ${batchOk ? 'bg-success' : 'bg-destructive'}`} />
              {config.transcriptionProvider === 'siliconflow' ? 'SiliconFlow' : 'Groq'}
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
      </Card>

      {/* 快捷操作 */}
      <Card className="overflow-hidden">
        <div className="flex items-center gap-3 px-7 py-4">
          <div className="flex size-8 items-center justify-center rounded-md bg-muted text-[14px]">
            {paused ? '▶️' : '⏸️'}
          </div>
          <div className="flex-1">
            <div className="text-[13px] font-semibold">{paused ? '恢复热键' : '暂停热键'}</div>
            <div className="text-[11px] text-muted-foreground">
              {paused ? '当前不会响应热键' : '临时停止监听'}
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={togglePause}>
            {paused ? '恢复' : '暂停'}
          </Button>
        </div>
        <Separator />
        <div className="flex items-center gap-3 px-7 py-4">
          <div className="flex size-8 items-center justify-center rounded-md bg-muted text-[14px]">⌨️</div>
          <div className="flex-1">
            <div className="text-[13px] font-semibold">修改快捷键</div>
            <div className="text-[11px] text-muted-foreground">当前 ⌃ + /，暂不支持自定义</div>
          </div>
          <Button variant="outline" size="sm" onClick={() => onNavigate('settings')}>
            查看
          </Button>
        </div>
        <Separator />
        <div className="flex items-center gap-3 px-7 py-4">
          <div className="flex size-8 items-center justify-center rounded-md bg-muted text-[14px]">⚙️</div>
          <div className="flex-1">
            <div className="text-[13px] font-semibold">打开设置</div>
            <div className="text-[11px] text-muted-foreground">引擎与密钥</div>
          </div>
          <Button variant="outline" size="sm" onClick={() => onNavigate('settings')}>
            前往
          </Button>
        </div>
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
        录音采样率固定为 16 kHz。识别与粘贴均在本地完成，转写内容不会上传到除所选 API 提供商之外的任何服务器。
      </p>
    </div>
  )
}
