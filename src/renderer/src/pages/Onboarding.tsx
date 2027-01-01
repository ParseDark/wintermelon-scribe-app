import { useEffect, useState } from 'react'
import { Accessibility, Mic } from 'lucide-react'
import { formatHotkey } from '../../../shared/hotkey'
import type { AppConfig, PermissionsStatus } from '../../../shared/ipc'
import { Card, CardTitle, CardDescription } from '../components/ui/card'
import { Badge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { RestartBanner } from '../components/RestartBanner'
import logoUrl from '../assets/logo-home.png'

export function Onboarding({
  config,
  onComplete,
}: {
  config: AppConfig
  onComplete: (next: AppConfig) => void
}): React.JSX.Element {
  const [permissions, setPermissions] = useState<PermissionsStatus | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const hotkeyLabel = formatHotkey(config.hotkey)

  function checkPerms(): void {
    window.scribeBridge
      .checkPermissions()
      .then((next) => {
        setPermissions(next)
        setActionError(null)
      })
      .catch((err) => {
        console.error('检查权限失败:', err)
        setActionError('权限状态检测失败，请重试。')
      })
  }

  const permissionsReady =
    permissions !== null &&
    permissions.microphone === 'granted' &&
    permissions.accessibility &&
    !permissions.needsRestart

  useEffect(() => {
    checkPerms()
    const onFocus = (): void => checkPerms()
    window.addEventListener('focus', onFocus)
    // macOS 原生权限弹窗授权后不一定触发 WebView focus 事件，短周期轮询兜底。
    const timer = setInterval(checkPerms, 800)
    return () => {
      window.removeEventListener('focus', onFocus)
      clearInterval(timer)
    }
  }, [])

  async function handleFinish(): Promise<void> {
    try {
      const saved = await window.scribeBridge.setConfig({ onboarded: true })
      onComplete(saved)
    } catch (err) {
      console.error('保存引导状态失败:', err)
      setActionError('保存设置失败，请重试。')
    }
  }

  return (
    <div className="mx-auto flex h-full max-w-[540px] flex-col justify-center px-5 py-8">
      <Card className="flex flex-col items-center gap-5 px-8 py-8 text-center">
        <img src={logoUrl} alt="" className="size-15 shrink-0 drop-shadow-md" />
        <div>
          <CardTitle className="text-[20px] font-bold tracking-tight">飞鸟速记</CardTitle>
          <CardDescription className="mt-1.5 max-w-[380px] text-[12.5px] leading-relaxed">
            按住 <span className="kbd-cap mx-0.5 h-5 text-[11px]">{hotkeyLabel}</span> 说话，松开自动离线识别并粘贴到光标处。
          </CardDescription>
        </div>

        <div className="flex w-full max-w-[400px] flex-col gap-2.5 text-left">
          <div className="flex items-center justify-between rounded-xl border border-border bg-muted/50 px-4 py-3">
            <div className="flex items-center gap-3">
              <div className="flex size-8 items-center justify-center rounded-lg bg-card text-muted-foreground shadow-xs">
                <Mic className="size-4" />
              </div>
              <div>
                <div className="text-[13px] font-semibold">麦克风</div>
                <div className="text-[11px] text-muted-foreground">录制按住热键时说的话</div>
              </div>
            </div>
            {permissions?.microphone === 'granted' ? (
              <Badge variant="success">已授权</Badge>
            ) : permissions ? (
              <Button
                size="sm"
                onClick={async () => {
                  try {
                    setActionError(null)
                    setPermissions(await window.scribeBridge.requestMicrophoneAccess())
                  } catch (err) {
                    console.error('请求麦克风权限失败:', err)
                    setActionError('请求麦克风权限失败，请在系统设置中手动授权。')
                  }
                }}
              >
                去授权
              </Button>
            ) : (
              <Badge variant="outline">检测中...</Badge>
            )}
          </div>

          <div className="flex items-center justify-between rounded-xl border border-border bg-muted/50 px-4 py-3">
            <div className="flex items-center gap-3">
              <div className="flex size-8 items-center justify-center rounded-lg bg-card text-muted-foreground shadow-xs">
                <Accessibility className="size-4" />
              </div>
              <div>
                <div className="text-[13px] font-semibold">辅助功能</div>
                <div className="text-[11px] text-muted-foreground">把文字自动粘贴到光标处</div>
              </div>
            </div>
            {permissions?.accessibility ? (
              <Badge variant="success">已授权</Badge>
            ) : permissions ? (
              <Button
                size="sm"
                onClick={async () => {
                  try {
                    setActionError(null)
                    await window.scribeBridge.requestAccessibilityAccess()
                    checkPerms()
                  } catch (err) {
                    console.error('请求辅助功能权限失败:', err)
                    setActionError('请求辅助功能权限失败，请在系统设置中手动授权。')
                  }
                }}
              >
                去授权
              </Button>
            ) : (
              <Badge variant="outline">检测中...</Badge>
            )}
          </div>
        </div>

        {actionError && <p className="max-w-[380px] text-[11px] text-destructive">{actionError}</p>}

        {permissions &&
          (permissions.microphone === 'denied' || permissions.microphone === 'restricted') && (
            <p className="max-w-[380px] text-[11px] text-muted-foreground">
              麦克风权限已被拒绝，请前往系统设置 → 隐私与安全性 → 麦克风，手动开启本应用。
            </p>
          )}

        {permissions && !permissions.accessibility && (
          <p className="max-w-[380px] text-[11px] text-muted-foreground">
            如未看到系统弹窗，请前往系统设置 → 隐私与安全性 → 辅助功能，手动开启本应用。
          </p>
        )}

        {permissions?.needsRestart && (
          <RestartBanner
            compact
            title="需要重启应用"
            description="辅助功能权限已授予，重启后热键生效。"
          />
        )}

        <Button className="w-full max-w-[400px]" size="lg" disabled={!permissionsReady} onClick={handleFinish}>
          开始使用
        </Button>
      </Card>
    </div>
  )
}
