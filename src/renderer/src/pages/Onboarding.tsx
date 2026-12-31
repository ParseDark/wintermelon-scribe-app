import { useEffect, useState } from 'react'
import type { AppConfig, PermissionsStatus } from '../../../shared/ipc'
import { Card, CardTitle, CardDescription } from '../components/ui/card'
import { Badge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import logoUrl from '../assets/logo-home.png'

type Step = 1 | 2 | 3

function StepDots({ step }: { step: Step }): React.JSX.Element {
  return (
    <div className="flex gap-1.5">
      {([1, 2, 3] as Step[]).map((s) => (
        <span
          key={s}
          className={`h-1.5 rounded-full ${s === step ? 'w-4 bg-primary' : 'w-1.5 bg-border'}`}
        />
      ))}
    </div>
  )
}

function StepLabel({ step, title }: { step: Step; title: string }): React.JSX.Element {
  return (
    <div className="text-center text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
      步骤 {step} / 3 · {title}
    </div>
  )
}

export function Onboarding({
  onComplete,
  initialStep = 1,
}: {
  config: AppConfig
  onComplete: (next: AppConfig) => void
  initialStep?: Step
}): React.JSX.Element {
  const [step, setStep] = useState<Step>(initialStep)
  const [permissions, setPermissions] = useState<PermissionsStatus | null>(null)

  function checkPerms(): void {
    window.scribeBridge.checkPermissions().then(setPermissions)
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
    const saved = await window.scribeBridge.setConfig({ onboarded: true })
    onComplete(saved)
  }

  return (
    <div className="mx-auto flex max-w-[640px] flex-col gap-8 px-5 py-10">
      {step === 1 && (
        <>
          <StepLabel step={1} title="欢迎" />
          <Card className="flex flex-col items-center gap-4 px-7 py-8 text-center">
            <StepDots step={1} />
            <img src={logoUrl} alt="" className="size-16 shrink-0" />
            <CardTitle className="text-[19px] font-bold text-balance">冬瓜速记</CardTitle>
            <CardDescription className="max-w-[380px] text-[13px] leading-relaxed">
              按住快捷键说话，内置 TinyASR 离线识别并自动粘贴到光标处。无需登录，无需 API Key。
            </CardDescription>
            <div className="flex items-center gap-2 rounded-xl bg-muted px-5 py-3.5 font-mono text-[15px] font-semibold">
              <span>按住</span>
              <span className="rounded-md bg-card px-2 py-0.5 shadow-xs">⌃ + /</span>
              <span className="font-sans text-[12px] font-normal text-muted-foreground">→</span>
              <span>说话</span>
              <span className="font-sans text-[12px] font-normal text-muted-foreground">→</span>
              <span>松开自动粘贴</span>
            </div>
            <Button className="mt-1 w-full max-w-[380px]" size="lg" onClick={() => setStep(2)}>
              开始设置
            </Button>
          </Card>
        </>
      )}

      {step === 2 && (
        <>
          <StepLabel step={2} title="系统权限" />
          <Card className="flex flex-col items-center gap-4 px-7 py-8 text-center">
            <StepDots step={2} />
            <div className="flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-[26px]">
              🔐
            </div>
            <CardTitle className="text-[19px] font-bold">授予两项权限</CardTitle>
            <CardDescription className="max-w-[380px] text-[13px] leading-relaxed">
              用于录音和把识别结果粘贴到你正在使用的应用中。
            </CardDescription>

            <div className="flex w-full max-w-[380px] flex-col gap-2 text-left">
              <div className="flex items-center justify-between rounded-lg bg-muted px-3.5 py-2.5">
                <div>
                  <div className="text-[12.5px] font-semibold">麦克风</div>
                  <div className="text-[10.5px] text-muted-foreground">录制你按住热键时说的话</div>
                </div>
                {permissions?.microphone === 'granted' ? (
                  <Badge variant="success">已授权</Badge>
                ) : permissions ? (
                  <Button
                    size="sm"
                    onClick={async () => {
                      setPermissions(await window.scribeBridge.requestMicrophoneAccess())
                    }}
                  >
                    去授权
                  </Button>
                ) : (
                  <Badge variant="outline">检测中...</Badge>
                )}
              </div>
              <div className="flex items-center justify-between rounded-lg bg-muted px-3.5 py-2.5">
                <div>
                  <div className="text-[12.5px] font-semibold">辅助功能</div>
                  <div className="text-[10.5px] text-muted-foreground">用于把文字自动粘贴到光标处</div>
                </div>
                {permissions?.accessibility ? (
                  <Badge variant="success">已授权</Badge>
                ) : (
                  <Button
                    size="sm"
                    onClick={async () => {
                      await window.scribeBridge.requestAccessibilityAccess()
                      checkPerms()
                    }}
                  >
                    去授权
                  </Button>
                )}
              </div>
            </div>
            {!permissions?.accessibility && (
              <p className="max-w-[380px] text-[10.5px] text-muted-foreground">
                如未看到系统弹窗，请前往系统设置 → 隐私与安全性 → 辅助功能，手动开启本应用。
              </p>
            )}

            {permissions?.needsRestart && (
              <div className="flex w-full max-w-[380px] flex-col gap-2.5 rounded-lg border border-primary/35 bg-primary/10 px-3.5 py-3 text-left">
                <div>
                  <div className="text-[12.5px] font-semibold">需要重启应用</div>
                  <div className="mt-0.5 text-[10.5px] leading-relaxed text-muted-foreground">
                    辅助功能权限是刚刚授予的，键盘监听在启动时已经以无权限状态运行，
                    重启后热键才会生效。
                  </div>
                </div>
                <Button size="sm" onClick={() => window.scribeBridge.relaunchApp()}>
                  立即重启
                </Button>
              </div>
            )}

            <div className="mt-1 flex w-full max-w-[380px] gap-2">
              <Button variant="secondary" className="flex-1" onClick={() => setStep(1)}>
                上一步
              </Button>
              <Button
                className="flex-1"
                disabled={!permissionsReady}
                onClick={() => setStep(3)}
              >
                下一步
              </Button>
            </div>
          </Card>
        </>
      )}

      {step === 3 && (
        <>
          <StepLabel step={3} title="完成" />
          <Card className="flex flex-col items-center gap-4 px-7 py-8 text-center">
            <StepDots step={3} />
            <div className="text-[34px]">✅</div>
            <CardTitle className="text-[19px] font-bold">设置完成，试试看</CardTitle>
            <CardDescription className="max-w-[380px] text-[13px] leading-relaxed">
              在任意输入框中按住 ⌃ + /，说一句话，松开即可看到本地识别并粘贴的结果。
            </CardDescription>
            <Button className="w-full max-w-[380px]" size="lg" onClick={handleFinish}>
              进入冬瓜速记
            </Button>
          </Card>
        </>
      )}
    </div>
  )
}
