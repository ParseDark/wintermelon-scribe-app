import { useEffect, useRef, useState } from 'react'
import { Button } from './ui/button'
import { Input } from './ui/input'

/** 与 better-auth email-otp 默认限流对齐：60 秒 3 次，UI 直接锁 60 秒 */
const RESEND_COOLDOWN_SECONDS = 60

/**
 * 邮箱验证码面板。入口：
 *   - 注册成功后（服务端 sendVerificationOnSignUp 已自动发出第一封，进来不用再请求）
 *   - 设置页对未验证账号的补验/重发
 */
export function EmailVerifyPanel({
  email,
  onVerified,
  onSkip,
}: {
  email: string
  onVerified: () => void
  onSkip?: () => void
}): React.JSX.Element {
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [verifying, setVerifying] = useState(false)
  const [resending, setResending] = useState(false)
  const [countdown, setCountdown] = useState(RESEND_COOLDOWN_SECONDS)
  // state 更新是异步的，连点"验证/重发"会在同一毫秒内发出两个请求：
  // 第一个成功后验证码被服务端消费，第二个必然报"验证码错误"。
  // 用 ref 做同步锁，杜绝并发提交。
  const inFlightRef = useRef(false)

  // 重发倒计时：用 setTimeout 链而不是 setInterval，避免后台标签页节流后跳秒
  useEffect(() => {
    if (countdown <= 0) return
    const timer = setTimeout(() => setCountdown((c) => c - 1), 1000)
    return () => clearTimeout(timer)
  }, [countdown])

  async function handleVerify(): Promise<void> {
    if (inFlightRef.current || code.trim().length !== 6) return
    inFlightRef.current = true
    setVerifying(true)
    setError(null)
    try {
      const result = await window.scribeBridge.verifyEmailCode(email, code.trim())
      if (result.ok) {
        onVerified()
        return // 组件即将卸载，不再复位状态
      }
      setError(result.message)
    } finally {
      inFlightRef.current = false
      setVerifying(false)
    }
  }

  async function handleResend(): Promise<void> {
    if (inFlightRef.current || countdown > 0) return
    inFlightRef.current = true
    setResending(true)
    setError(null)
    try {
      const result = await window.scribeBridge.requestEmailCode(email)
      if (result.ok) {
        // 新码会作废旧码：清空输入，避免用户顺手提交旧码
        setCode('')
        setCountdown(RESEND_COOLDOWN_SECONDS)
      } else {
        setError(result.message)
      }
    } finally {
      inFlightRef.current = false
      setResending(false)
    }
  }

  return (
    <div className="flex w-full flex-col gap-2.5 rounded-lg border border-primary/35 bg-primary/10 px-3.5 py-3 text-left">
      <div className="text-[12.5px] font-semibold">验证你的邮箱</div>
      <div className="text-[11px] leading-relaxed text-muted-foreground">
        验证码已发送至 <span className="font-medium text-foreground">{email}</span>
        ，10 分钟内有效。若收到多封邮件，请以最新一封为准；未收到可 60 秒后重发。
      </div>
      <div className="flex gap-2">
        <Input
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          placeholder="6 位验证码"
          inputMode="numeric"
          autoComplete="one-time-code"
          spellCheck={false}
          className="tracking-[0.3em]"
        />
        <Button className="shrink-0" disabled={code.trim().length !== 6 || verifying} onClick={handleVerify}>
          {verifying ? '请稍候...' : '验证'}
        </Button>
      </div>
      {error && <div className="text-[11px] text-destructive">{error}</div>}
      <div className="flex items-center justify-between">
        <Button
          variant="ghost"
          size="sm"
          className="h-auto px-1"
          disabled={countdown > 0 || resending}
          onClick={handleResend}
        >
          {countdown > 0 ? `${countdown} 秒后可重发` : resending ? '发送中...' : '重新发送验证码'}
        </Button>
        {onSkip && (
          <Button variant="ghost" size="sm" className="h-auto px-1" onClick={onSkip}>
            稍后验证
          </Button>
        )}
      </div>
    </div>
  )
}
