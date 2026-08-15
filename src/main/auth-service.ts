import { app } from 'electron'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { config } from './config'
import type { ActivateResult, AuthResult, AuthStatus, EmailCodeResult, QuotaInfo } from '../shared/ipc'

/**
 * 语音转录服务的账号态。
 *
 * 会话 token 持久化到 userData/auth.json，重启后保持登录。
 * 给网关用的 JWT 短命（默认 15 分钟），只在建连时校验一次，所以这里
 * 带 60s 余量缓存、过期再换，不需要在建连中途续期。
 */

interface StoredAuth {
  sessionToken: string
  email: string
  userId: string
  emailVerified: boolean
}

let stored: StoredAuth | null | undefined
let cachedJwt: { token: string; expiresAt: number } | null = null

const authFilePath = join(app.getPath('userData'), 'auth.json')

function loadStored(): StoredAuth | null {
  if (stored !== undefined) return stored
  let loaded: StoredAuth | null = null
  if (existsSync(authFilePath)) {
    try {
      const parsed = JSON.parse(readFileSync(authFilePath, 'utf-8')) as Partial<StoredAuth>
      // 旧版本 auth.json 没有 emailVerified 字段：视为未验证，走重新发码即可补上
      loaded =
        typeof parsed.sessionToken === 'string' &&
        typeof parsed.email === 'string' &&
        typeof parsed.userId === 'string'
          ? {
              sessionToken: parsed.sessionToken,
              email: parsed.email,
              userId: parsed.userId,
              emailVerified: parsed.emailVerified === true,
            }
          : null
    } catch {
      loaded = null
    }
  }
  stored = loaded
  return loaded
}

function saveStored(value: StoredAuth | null): void {
  stored = value
  cachedJwt = null // 账号变化后旧的访问令牌作废
  if (value === null) {
    if (existsSync(authFilePath)) rmSync(authFilePath)
  } else {
    writeFileSync(authFilePath, JSON.stringify(value, null, 2), 'utf-8')
  }
}

export function getAuthStatus(): AuthStatus {
  const s = loadStored()
  return s
    ? { loggedIn: true, email: s.email, userId: s.userId, emailVerified: s.emailVerified }
    : { loggedIn: false }
}

export function isLoggedIn(): boolean {
  return loadStored() !== null
}

/** 把 Better Auth 返回的错误归类成一句能直接给用户看的话 */
function friendlyAuthError(status: number, body: string): string {
  try {
    const parsed = JSON.parse(body) as { message?: string; code?: string; error?: string }
    const msg = parsed.message ?? parsed.error
    if (msg) {
      const known: Record<string, string> = {
        'OTP expired': '验证码已过期，请重新获取',
        'Invalid OTP': '验证码错误',
        'Too many attempts': '错误次数过多，请重新获取验证码',
      }
      return known[msg] ?? msg
    }
  } catch {
    /* ignore */
  }
  if (status === 429) return '操作太频繁，请 60 秒后再试'
  if (status === 401 || status === 403) return '邮箱或密码不正确'
  if (status === 422 || status === 400) return '邮箱或密码格式不正确'
  return `服务返回错误（HTTP ${status}）`
}

async function postAuth(
  path: string,
  email: string,
  password: string,
  name?: string,
): Promise<StoredAuth> {
  const res = await fetch(`${config.service.apiUrl}${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      // Better Auth 的 CSRF 校验：非浏览器客户端必须带 Origin，且要落在
      // trustedOrigins（= 服务的 AUTH_BASE_URL）里，否则 403 "Missing or null Origin"。
      Origin: config.service.authOrigin,
    },
    body: JSON.stringify(name !== undefined ? { email, password, name } : { email, password }),
  })
  if (!res.ok) throw new Error(friendlyAuthError(res.status, await res.text()))
  const data = (await res.json()) as {
    token?: string
    user?: { id?: string; email?: string; emailVerified?: boolean }
  }
  if (!data.token || !data.user?.id || !data.user?.email) {
    throw new Error('登录响应缺少必要字段')
  }
  return {
    sessionToken: data.token,
    email: data.user.email,
    userId: data.user.id,
    emailVerified: data.user.emailVerified === true,
  }
}

export async function signIn(email: string, password: string): Promise<AuthResult> {
  try {
    const s = await postAuth('/api/auth/sign-in/email', email, password)
    saveStored(s)
    return { ok: true, status: getAuthStatus() }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) }
  }
}

export async function signUp(email: string, password: string): Promise<AuthResult> {
  try {
    const s = await postAuth('/api/auth/sign-up/email', email, password, '冬瓜速记用户')
    saveStored(s)
    return { ok: true, status: getAuthStatus() }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) }
  }
}

/** 请求发送邮箱验证码（注册时服务端已自动发过一次，这里用于重发） */
export async function requestEmailCode(email: string): Promise<EmailCodeResult> {
  try {
    const res = await fetch(
      `${config.service.apiUrl}/api/auth/email-otp/send-verification-otp`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', Origin: config.service.authOrigin },
        body: JSON.stringify({ email, type: 'email-verification' }),
      },
    )
    if (!res.ok) throw new Error(friendlyAuthError(res.status, await res.text()))
    return { ok: true }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) }
  }
}

/** 提交验证码；成功后服务端返回新会话，本地登录态同步刷新 */
export async function verifyEmailCode(email: string, code: string): Promise<AuthResult> {
  try {
    const res = await fetch(`${config.service.apiUrl}/api/auth/email-otp/verify-email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', Origin: config.service.authOrigin },
      body: JSON.stringify({ email, otp: code }),
    })
    if (!res.ok) throw new Error(friendlyAuthError(res.status, await res.text()))
    const data = (await res.json()) as {
      status?: boolean
      token?: string | null
      user?: { id?: string; email?: string }
    }
    if (!data.user?.id || !data.user?.email) {
      throw new Error('验证响应缺少必要字段')
    }
    // token 可能为 null（服务端未开启 autoSignInAfterVerification 时）：
    // 注册/登录时已有会话，沿用旧会话、只把 emailVerified 置真即可。
    const existing = loadStored()
    const sessionToken = data.token || existing?.sessionToken
    if (!sessionToken) throw new Error('验证成功但缺少会话，请重新登录')
    if (data.token && existing && existing.userId !== data.user.id) {
      // 理论不会发生（面板只验证当前账号），防御一下：换会话不覆盖他人状态
      throw new Error('验证账号与当前登录账号不一致')
    }
    saveStored({
      sessionToken,
      email: data.user.email,
      userId: data.user.id,
      emailVerified: true,
    })
    return { ok: true, status: getAuthStatus() }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) }
  }
}

export async function signOut(): Promise<void> {
  const s = loadStored()
  if (s) {
    // 尽力通知服务端吊销会话，失败不阻塞本地登出
    try {
      await fetch(`${config.service.apiUrl}/api/auth/sign-out`, {
        method: 'POST',
        headers: { authorization: `Bearer ${s.sessionToken}`, Origin: config.service.authOrigin },
      })
    } catch {
      /* ignore */
    }
  }
  saveStored(null)
}

/** 换取给网关用的短命 JWT。未登录或服务不可达时抛错。 */
export async function getAccessToken(): Promise<string> {
  const s = loadStored()
  if (!s) throw new Error('尚未登录，请在设置里登录账号')

  if (cachedJwt && cachedJwt.expiresAt - 60_000 > Date.now()) return cachedJwt.token

  const res = await fetch(`${config.service.apiUrl}/api/auth/token`, {
    headers: { authorization: `Bearer ${s.sessionToken}` },
  })
  if (!res.ok) throw new Error('换取访问令牌失败，请重新登录')
  const data = (await res.json()) as { token?: string }
  if (!data.token) throw new Error('换取访问令牌失败：响应缺少 token')

  const payload = JSON.parse(Buffer.from(data.token.split('.')[1] ?? '', 'base64url').toString())
  const exp = (payload.exp as number) ?? 0
  cachedJwt = { token: data.token, expiresAt: exp * 1000 }
  return data.token
}

/** 返回剩余额度；未登录返回 null。 */
export async function getQuota(): Promise<QuotaInfo | null> {
  const s = loadStored()
  if (!s) return null
  try {
    const res = await fetch(`${config.service.apiUrl}/v1/me/quota`, {
      headers: { authorization: `Bearer ${s.sessionToken}` },
    })
    if (!res.ok) return null
    return (await res.json()) as QuotaInfo
  } catch {
    return null
  }
}

/** 兑换激活码（闲鱼购买的套餐卡密），成功后带回最新额度 */
export async function activateCode(code: string): Promise<ActivateResult> {
  const s = loadStored()
  if (!s) return { ok: false, message: '尚未登录，请先登录账号' }
  try {
    const res = await fetch(`${config.service.apiUrl}/v1/me/activate`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${s.sessionToken}`,
      },
      body: JSON.stringify({ code }),
    })
    if (!res.ok) throw new Error(friendlyAuthError(res.status, await res.text()))
    const quota = (await res.json()) as QuotaInfo
    return { ok: true, quota }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) }
  }
}
