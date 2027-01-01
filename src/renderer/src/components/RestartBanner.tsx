import { Button } from './ui/button'
import { Card, CardDescription, CardHeader, CardTitle } from './ui/card'

export function RestartBanner({
  title = '需要重启后热键才生效',
  description = '辅助功能权限是本次运行期间才授予的，重启应用后键盘监听才会接管。',
  compact = false,
  onRestart,
}: {
  title?: string
  description?: string
  compact?: boolean
  onRestart?: () => void
}): React.JSX.Element {
  function handleRestart(): void {
    if (onRestart) {
      onRestart()
      return
    }
    void window.scribeBridge.relaunchApp().catch((err) => {
      console.error('重启应用失败:', err)
    })
  }

  if (compact) {
    return (
      <div className="flex w-full max-w-[400px] items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/10 px-4 py-3 text-left">
        <div>
          <div className="text-[12.5px] font-semibold">{title}</div>
          <div className="mt-0.5 text-[11px] text-muted-foreground">{description}</div>
        </div>
        <Button size="sm" onClick={handleRestart}>
          立即重启
        </Button>
      </div>
    )
  }

  return (
    <Card className="border-primary/30 bg-primary/10">
      <CardHeader>
        <div>
          <CardTitle className="text-[14px]">{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </div>
        <Button size="sm" onClick={handleRestart}>
          立即重启
        </Button>
      </CardHeader>
    </Card>
  )
}
