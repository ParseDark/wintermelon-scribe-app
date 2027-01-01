import { useEffect, useState } from 'react'
import { Accessibility, CheckCircle2, Mic, ShieldCheck } from 'lucide-react'
import { formatHotkey } from '../../../shared/hotkey'
import type { AppConfig, PermissionsStatus } from '../../../shared/ipc'
import { Card, CardTitle, CardDescription } from '../components/ui/card'
import { Badge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { RestartBanner } from '../components/RestartBanner'
import logoUrl from '../assets/logo-home.png'

type Step = 1 | 2 | 3

function StepDots({ step }: { step: Step }): React.JSX.Element {
  return (
    <div className="flex gap-1.5">
      {([1, 2, 3] as Step[]).map((s) => (
        <span
          key={s}
          className={`h-1.5 rounded-full transition-all ${s === step ? 'w-5 bg-primary' : 'w-1.5 bg-border'}`}
        />
      ))}
    </div>
  )
}

function StepLabel({ step, title }: { step: Step; title: string }): React.JSX.Element {
  return (
    <div className="text-center text-[11px] font-semibold tracking-widest text-muted-foreground uppercase">
      步骤 {step} / 3 · {title}
    </div>
  )
}

export function Onboarding({
  config,
  onComplete,
  initialStep = 1,
}: {
  config: AppConfig
  onComplete: (next: AppConfig) => void
  initialStep?: Step
}): React.JSX.Element {
  const [step, setStep] = useState<Step>(initialStep)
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
    if (step !== 2) return
    checkPerms()
    const onFocus = (): void => checkPerms()
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [step])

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
    <div className="mx-auto flex max-w-[580px] flex-col gap-6 px-5 py-10">
      {step === 1 && (
        <>
          <StepLabel step={1} title="欢迎" />
          <Card className="flex flex-col items-center gap-5 px-8 py-9 text-center">
            <StepDots step={1} />
            <img src={logoUrl} alt="" className="size-16 shrink-0 drop-shadow-md" />
            <div>
              <CardTitle className="text-[21px] font-bold tracking-tight">冬瓜速记</CardTitle>
              <CardDescription className="mt-1.5 max-w-[380px] text-[13px] leading-relaxed">
                按住快捷键说话，内置 TinyASR 本地离线识别并自动粘贴到光标处。无需登录，无需 API Key。
              </CardDescription>
            </div>
            <div className="flex items-center gap-2 rounded-2xl border border-border bg-muted/60 px-5 py-3 text-[13px] font-medium">
              <span>按住</span>
              <span className="kbd-cap">{hotkeyLabel}</span>
              <span className="text-muted-foreground">→</span>
              <span>说话</span>
              <span className="text-muted-foreground">→</span>
              <span>松开自动粘贴</span>
            </div>
            <Button className="w-full max-w-[340px]" size="lg" onClick={() => setStep(2)}>
              开始设置
            </Button>
          </Card>
        </>
      )}

      {step === 2 && (
        <>
          <StepLabel step={2} title="系统权限" />
          <Card className="flex flex-col items-center gap-5 px-8 py-9 text-center">
            <StepDots step={2} />
            <div className="flex size-13 items-center justify-center rounded-2xl border border-primary/20 bg-primary/10 text-primary">
              <ShieldCheck className="size-6" />
            </div>
            <div>
              <CardTitle className="text-[19px] font-bold">授予两项权限</CardTitle>
              <CardDescription className="mt-1 max-w-[380px] text-[13px] leading-relaxed">
                用于本地录音和把识别结果自动粘贴到你正在使用的应用中。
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

            <div className="mt-1 flex w-full max-w-[400px] gap-2.5">
              <Button variant="secondary" className="flex-1" onClick={() => setStep(1)}>
                上一步
              </Button>
              <Button className="flex-1" disabled={!permissionsReady} onClick={() => setStep(3)}>
                下一步
              </Button>
            </div>
          </Card>
        </>
      )}

      {step === 3 && (
        <>
          <StepLabel step={3} title="完成" />
          <Card className="flex flex-col items-center gap-5 px-8 py-9 text-center">
            <StepDots step={3} />
            <div className="flex size-14 items-center justify-center rounded-2xl border border-success/25 bg-success/12 text-success">
              <CheckCircle2 className="size-7" />
            </div>
            <div>
              <CardTitle className="text-[19px] font-bold">设置完成，试试看</CardTitle>
              <CardDescription className="mt-1.5 max-w-[360px] text-[13px] leading-relaxed">
                在任意输入框按住 <span className="kbd-cap mx-0.5 h-5 text-[11px]">{hotkeyLabel}</span>{' '}
                说一句话，松开即可看到本地识别并粘贴的结果。
              </CardDescription>
            </div>
            {actionError && <p className="max-w-[360px] text-[11px] text-destructive">{actionError}</p>}
            <Button className="w-full max-w-[340px]" size="lg" onClick={handleFinish}>
              进入冬瓜速记
            </Button>
          </Card>
        </>
      )}
    </div>
  )
}
