import { useEffect, useState } from 'react'
import type { AppConfig, PermissionsStatus } from '../../../shared/ipc'
import { Card, CardTitle, CardDescription } from '../components/ui/card'
import { Badge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { SecretInput } from '../components/ui/secret-input'
import { EmailVerifyPanel } from '../components/EmailVerifyPanel'
import { FastMark } from '../components/FastMark'
import logoUrl from '../assets/logo-home.png'

type Step = 1 | 2 | 3 | 4

function StepDots({ step }: { step: Step }): React.JSX.Element {
  return (
    <div className="flex gap-1.5">
      {([1, 2, 3, 4] as Step[]).map((s) => (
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
      步骤 {step} / 4 · {title}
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
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loggedInEmail, setLoggedInEmail] = useState<string | null>(null)
  // 注册成功但邮箱未验证：展示验证码面板（此时已经登录，只是补验证）
  const [verifyPending, setVerifyPending] = useState(false)
  const [authError, setAuthError] = useState<string | null>(null)
  const [authLoading, setAuthLoading] = useState(false)
  const [permissions, setPermissions] = useState<PermissionsStatus | null>(null)

  function checkPerms(): void {
    window.scribeBridge.checkPermissions().then(setPermissions)
  }

  // 两项权限齐全、且不需要重启，才算真正可用。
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

  async function handleAuth(mode: 'signIn' | 'signUp'): Promise<void> {
    setAuthLoading(true)
    setAuthError(null)
    const result =
      mode === 'signIn'
        ? await window.scribeBridge.signIn(email.trim(), password)
        : await window.scribeBridge.signUp(email.trim(), password)
    setAuthLoading(false)
    if (result.ok) {
      const signedInEmail = result.status.email ?? email.trim()
      setLoggedInEmail(signedInEmail)
      // 注册即发验证码（服务端 sendVerificationOnSignUp）；老用户登录时不强制补验
      setVerifyPending(mode === 'signUp' && result.status.emailVerified !== true)
    } else {
      setAuthError(result.message)
    }
  }

  async function handleFinish(): Promise<void> {
    const saved = await window.scribeBridge.setConfig({
      // 登录了就用快速模式；跳过则保持现状，之后在设置里切换。
      streaming: loggedInEmail ? { ...config.streaming, enabled: true } : config.streaming,
      onboarded: true,
    })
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
              按住快捷键说话，松开后自动识别并粘贴到光标处。全程本地触发，无需切换窗口。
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
              开始设置（1 分钟）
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
                // 权限没给齐就放行，用户会在第 4 步"试试看"时发现热键没反应却不知
                // 道原因；needsRestart 同理，必须先重启。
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
          <StepLabel step={3} title="登录账号" />
          <Card className="flex flex-col items-center gap-4 px-7 py-8 text-center">
            <StepDots step={3} />
            <div className="flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-[26px]">
              👤
            </div>
            <CardTitle className="relative inline-block text-[19px] font-bold">
              登录账号
              {/* 标题 19px，角标跟着放大一档才压得住。 */}
              <FastMark className="-top-1 -right-5 text-[17px]" />
            </CardTitle>
            <CardDescription className="max-w-[380px] text-[13px] leading-relaxed">
              登录后即可使用快速识别。没有账号也可以先跳过，稍后在设置里注册，或把转录模式切到「普通」。
            </CardDescription>

            {verifyPending ? (
              <EmailVerifyPanel
                email={email.trim()}
                onVerified={() => setVerifyPending(false)}
                onSkip={() => setVerifyPending(false)}
              />
            ) : loggedInEmail ? (
              <div className="flex w-full max-w-[380px] items-center justify-center gap-1 text-[13px] font-semibold text-success">
                ✓ 已登录 {loggedInEmail}
              </div>
            ) : (
              <>
                <div className="flex w-full max-w-[380px] flex-col gap-2 text-left">
                  <Input
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="邮箱"
                    spellCheck={false}
                    autoComplete="off"
                  />
                  <SecretInput
                    value={password}
                    placeholder="密码"
                    invalid={Boolean(authError)}
                    onValueChange={setPassword}
                  />
                  {authError && <div className="text-[11px] text-destructive">{authError}</div>}
                </div>
                <div className="flex w-full max-w-[380px] gap-2">
                  <Button
                    className="flex-1"
                    disabled={authLoading || !email.trim() || !password}
                    onClick={() => handleAuth('signIn')}
                  >
                    {authLoading ? '请稍候...' : '登录'}
                  </Button>
                  <Button
                    variant="outline"
                    className="flex-1"
                    disabled={authLoading || !email.trim() || !password}
                    onClick={() => handleAuth('signUp')}
                  >
                    注册新账号
                  </Button>
                </div>
              </>
            )}

            <div className="flex w-full max-w-[380px] gap-2">
              <Button variant="secondary" className="flex-1" onClick={() => setStep(2)}>
                上一步
              </Button>
              <Button className="flex-1" onClick={() => setStep(4)}>
                下一步
              </Button>
            </div>
            <Button
              variant="link"
              className="text-muted-foreground"
              onClick={() => setStep(4)}
            >
              暂时跳过，稍后在设置中配置
            </Button>
          </Card>
        </>
      )}

      {step === 4 && (
        <>
          <StepLabel step={4} title="完成" />
          <Card className="flex flex-col items-center gap-4 px-7 py-8 text-center">
            <StepDots step={4} />
            <div className="text-[34px]">✅</div>
            <CardTitle className="text-[19px] font-bold">设置完成，试试看</CardTitle>
            <CardDescription className="max-w-[380px] text-[13px] leading-relaxed">
              在任意输入框中按住 ⌃ + /，说一句话，松开即可看到粘贴结果。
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
