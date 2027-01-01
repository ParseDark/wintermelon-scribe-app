import { useI18n } from '../lib/i18n'
import { Button } from './ui/button'
import { Card, CardDescription, CardHeader, CardTitle } from './ui/card'

export function RestartBanner({
  title,
  description,
  compact = false,
  onRestart,
}: {
  title?: string
  description?: string
  compact?: boolean
  onRestart?: () => void
}): React.JSX.Element {
  const { t } = useI18n()
  const resolvedTitle = title ?? t('需要重启后热键才生效', 'Restart required for hotkey')
  const resolvedDesc =
    description ??
    t(
      '辅助功能权限是本次运行期间才授予的，重启应用后键盘监听才会接管。',
      'Accessibility permission was granted during this session. Restart the app to enable global hotkeys.',
    )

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
          <div className="text-[12.5px] font-semibold">{resolvedTitle}</div>
          <div className="mt-0.5 text-[11px] text-muted-foreground">{resolvedDesc}</div>
        </div>
        <Button size="sm" onClick={handleRestart}>
          {t('立即重启', 'Restart Now')}
        </Button>
      </div>
    )
  }

  return (
    <Card className="border-primary/30 bg-primary/10">
      <CardHeader>
        <div>
          <CardTitle className="text-[14px]">{resolvedTitle}</CardTitle>
          <CardDescription>{resolvedDesc}</CardDescription>
        </div>
        <Button size="sm" onClick={handleRestart}>
          {t('立即重启', 'Restart Now')}
        </Button>
      </CardHeader>
    </Card>
  )
}
