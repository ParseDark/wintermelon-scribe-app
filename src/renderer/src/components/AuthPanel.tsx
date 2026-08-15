import { useState } from 'react'
import { EmailVerifyPanel } from './EmailVerifyPanel'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { SecretInput } from './ui/secret-input'
import { Segmented } from './ui/segmented'

type AuthMode = 'signIn' | 'signUp'

/**
 * 登录/注册面板（Onboarding 与设置页共用）。
 * - 分段切换两种模式，同一时间只展示一种表单，避免"登录/注册"并排导致的误操作
 * - 注册模式多一个「确认密码」，两次输入需一致（服务端要求 ≥10 位）
 * - 注册成功后强制走邮箱验证码，验证完成才算登录（onSignedIn 才会触发）
 * - 登录成功直接触发 onSignedIn
 */
export function AuthPanel({
  onSignedIn,
  onSkip,
}: {
  /** 登录/注册完成（含邮箱验证）后回调，参数为账号邮箱 */
  onSignedIn: (email: string) => void
  /** 传入则渲染「暂时跳过」链接（Onboarding 用） */
  onSkip?: () => void
}): React.JSX.Element {
  const [mode, setMode] = useState<AuthMode>('signIn')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  // 注册后强制验证：验证码面板阶段
  const [verifyPending, setVerifyPending] = useState(false)
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null)

  function switchMode(next: AuthMode): void {
    setMode(next)
    setError(null)
    setPassword('')
    setConfirm('')
  }

  async function handleSubmit(): Promise<void> {
    const em = email.trim()
    setError(null)
    if (!em || !password) return
    if (mode === 'signUp') {
      if (password.length < 10) {
        setError('密码至少需要 10 位')
        return
      }
      if (password !== confirm) {
        setError('两次输入的密码不一致')
        return
      }
    }
    setLoading(true)
    const result =
      mode === 'signIn'
        ? await window.scribeBridge.signIn(em, password)
        : await window.scribeBridge.signUp(em, password)
    setLoading(false)
    if (result.ok) {
      const account = result.status.email ?? em
      if (mode === 'signUp' && result.status.emailVerified !== true) {
        // 注册：必须先过邮箱验证码才算完成（服务端已自动发出第一封）
        setVerifyPending(true)
        return
      }
      setSignedInEmail(account)
      onSignedIn(account)
    } else {
      setError(result.message)
    }
  }

  if (signedInEmail) {
    return (
      <div className="flex w-full max-w-[380px] items-center justify-center gap-1 text-[13px] font-semibold text-success">
        ✓ 已登录 {signedInEmail}
      </div>
    )
  }

  if (verifyPending) {
    // 强制验证：不给「稍后验证」入口
    return (
      <EmailVerifyPanel
        email={email.trim()}
        onVerified={() => {
          setVerifyPending(false)
          setSignedInEmail(email.trim())
          onSignedIn(email.trim())
        }}
      />
    )
  }

  return (
    <div className="flex w-full max-w-[380px] flex-col gap-2 text-left">
      <Segmented<AuthMode>
        value={mode}
        onChange={switchMode}
        options={[
          { value: 'signIn', label: '登录' },
          { value: 'signUp', label: '注册' },
        ]}
      />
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
        invalid={Boolean(error)}
        onValueChange={setPassword}
      />
      {mode === 'signUp' && (
        <SecretInput
          value={confirm}
          placeholder="确认密码"
          invalid={Boolean(error)}
          onValueChange={setConfirm}
        />
      )}
      {error && <div className="text-[11px] text-destructive">{error}</div>}
      <Button
        className="mt-1"
        disabled={
          loading ||
          !email.trim() ||
          !password ||
          (mode === 'signUp' && !confirm)
        }
        onClick={handleSubmit}
      >
        {loading ? '请稍候...' : mode === 'signIn' ? '登录' : '注册'}
      </Button>
      <div className="text-center text-[11px] text-muted-foreground">
        {mode === 'signIn' ? (
          <>
            没有账号？
            <button
              type="button"
              className="text-primary underline-offset-4 hover:underline"
              onClick={() => switchMode('signUp')}
            >
              去注册
            </button>
          </>
        ) : (
          <>
            已有账号？
            <button
              type="button"
              className="text-primary underline-offset-4 hover:underline"
              onClick={() => switchMode('signIn')}
            >
              去登录
            </button>
          </>
        )}
      </div>
      {onSkip && (
        <Button variant="link" className="text-muted-foreground" onClick={onSkip}>
          暂时跳过，稍后在设置中配置
        </Button>
      )}
    </div>
  )
}
