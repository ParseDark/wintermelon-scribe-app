import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, RefreshCw } from 'lucide-react'
import { DEFAULT_LLM_PROMPT, type AppConfig, type AuthStatus, type QuotaInfo } from '../../../shared/ipc'
import { HotkeyRecorder } from '../components/HotkeyRecorder'
import { QuotaGauge } from '../components/QuotaGauge'
import { EmailVerifyPanel } from '../components/EmailVerifyPanel'
import { ActivationCelebration } from '../components/ActivationCelebration'
import { Button } from '../components/ui/button'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../components/ui/card'
import { Field, Row } from '../components/ui/field'
import { Input, Textarea } from '../components/ui/input'
import { SecretInput } from '../components/ui/secret-input'
import { Segmented } from '../components/ui/segmented'
import { Select } from '../components/ui/select'
import { Switch } from '../components/ui/switch'
import { Tabs, TabsList, TabsTrigger } from '../components/ui/tabs'

type BatchProvider = AppConfig['transcriptionProvider']
type Category = 'transcription' | 'llm' | 'hotkey' | 'notification' | 'about'

// 快速 = 流式（边说边出字），普通 = 整段上传后一次性转写。
// 对应 config.streaming.enabled，只是不再把「实时/备用」这套内部概念暴露给用户。
type TranscriptionMode = 'fast' | 'standard'

const CATEGORIES: { value: Category; label: string; icon: string }[] = [
  { value: 'transcription', label: '转录', icon: '🎙️' },
  { value: 'llm', label: 'AI 润色', icon: '🤖' },
  { value: 'hotkey', label: '快捷键', icon: '⌨️' },
  { value: 'notification', label: '通知', icon: '🔔' },
  { value: 'about', label: '关于', icon: 'ℹ️' },
]

export function Settings({
  config,
  onConfigChange,
}: {
  config: AppConfig
  onConfigChange: (next: AppConfig) => void
}): React.JSX.Element {
  const [category, setCategory] = useState<Category>('transcription')
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle')
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [models, setModels] = useState<string[]>([])
  const [modelsLoading, setModelsLoading] = useState(false)
  const [modelsError, setModelsError] = useState<string | null>(null)
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null)
  const [quota, setQuota] = useState<QuotaInfo | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [authError, setAuthError] = useState<string | null>(null)
  const [authLoading, setAuthLoading] = useState(false)
  // 激活码兑换
  const [activateInput, setActivateInput] = useState('')
  const [activating, setActivating] = useState(false)
  const [activateMsg, setActivateMsg] = useState<{ ok: boolean; text: string } | null>(null)
  // 兑换成功的撒花页
  const [celebration, setCelebration] = useState<QuotaInfo | null>(null)

  // 卸载时不清理挂起的保存计时器：切换 tab 只是换一个 view，Settings 组件会
  // 卸载，但用户仍然期待刚才的修改被保存下来，所以让计时器继续跑到完成。
  useEffect(() => {
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current)
    }
  }, [])

  const loadModels = useCallback(async (): Promise<void> => {
    setModelsLoading(true)
    setModelsError(null)
    const result = await window.scribeBridge.listLlmModels(config.llm.apiBase, config.llm.apiKey)
    if (result.ok) setModels(result.models)
    else {
      setModels([])
      setModelsError(result.message)
    }
    setModelsLoading(false)
  }, [config.llm.apiBase, config.llm.apiKey])

  // 打开「AI 润色」页时自动拉一次；key/base 是用户边打字边改的，不能每次变更都
  // 请求，所以之后只由刷新按钮触发。
  const llmReady = Boolean(config.llm.apiKey && config.llm.apiBase)
  useEffect(() => {
    if (category !== 'llm' || !llmReady) return
    if (models.length > 0 || modelsLoading) return
    void loadModels()
    // loadModels 依赖 key/base，放进依赖会让用户每敲一个字符就重新请求一次。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category, llmReady])

  function patch(partial: Partial<AppConfig>): void {
    const next = { ...config, ...partial }
    onConfigChange(next)

    // 防抖：文本框每敲一个字符都会触发 patch，没必要每次都整份写盘。
    if (saveTimer.current) clearTimeout(saveTimer.current)
    setSaveState('saving')
    saveTimer.current = setTimeout(async () => {
      const saved = await window.scribeBridge.setConfig(next)
      onConfigChange(saved)
      setSaveState('saved')
      setTimeout(() => setSaveState('idle'), 1200)
    }, 500)
  }

  // 账号状态只挂载时拉一次；登录/退出后本地 state 直接更新。
  useEffect(() => {
    void window.scribeBridge.getAuthStatus().then((status) => {
      setAuthStatus(status)
      if (status.loggedIn) void window.scribeBridge.getQuota().then(setQuota)
    })
  }, [])

  const refreshQuota = useCallback(() => {
    void window.scribeBridge.getQuota().then(setQuota)
  }, [])

  // 额度只在转录结束时才变化：订阅 pipeline 事件，转录一结束就刷新，
  // 否则停留在挂载/登录时拉到的旧值（会看到"消耗为 0"）。
  useEffect(() => {
    const offResult = window.scribeBridge.onPipelineResult(refreshQuota)
    const offError = window.scribeBridge.onPipelineError(refreshQuota)
    return () => {
      offResult()
      offError()
    }
  }, [refreshQuota])

  async function handleAuth(mode: 'signIn' | 'signUp'): Promise<void> {
    setAuthLoading(true)
    setAuthError(null)
    const result =
      mode === 'signIn'
        ? await window.scribeBridge.signIn(email.trim(), password)
        : await window.scribeBridge.signUp(email.trim(), password)
    setAuthLoading(false)
    if (result.ok) {
      setAuthStatus(result.status)
      setEmail('')
      setPassword('')
      void window.scribeBridge.getQuota().then(setQuota)
    } else {
      setAuthError(result.message)
    }
  }

  async function handleSignOut(): Promise<void> {
    await window.scribeBridge.signOut()
    setAuthStatus({ loggedIn: false })
    setQuota(null)
    setEmail('')
    setPassword('')
    setAuthError(null)
  }

  async function handleEmailVerified(): Promise<void> {
    const status = await window.scribeBridge.getAuthStatus()
    setAuthStatus(status)
    if (status.loggedIn) void window.scribeBridge.getQuota().then(setQuota)
  }

  async function handleActivate(): Promise<void> {
    const raw = activateInput.trim()
    if (!raw || activating) return
    setActivating(true)
    setActivateMsg(null)
    const result = await window.scribeBridge.activateCode(raw)
    setActivating(false)
    if (result.ok) {
      setQuota(result.quota)
      setActivateInput('')
      setActivateMsg({ ok: true, text: '激活成功，额度已更新' })
      setCelebration(result.quota)
    } else {
      setActivateMsg({ ok: false, text: result.message })
    }
  }

  const streaming = config.streaming
  const mode: TranscriptionMode = streaming.enabled ? 'fast' : 'standard'
  const isSiliconflow = config.transcriptionProvider === 'siliconflow'
  const batchKey = isSiliconflow ? config.siliconflow.apiKey : config.groq.apiKey
  const batchKeyMissing = !batchKey

  return (
    <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-6 py-5">
      <Tabs value={category} onValueChange={(next) => setCategory(next as Category)}>
        <TabsList className="flex w-full flex-wrap gap-1">
          {CATEGORIES.map((item) => (
            <TabsTrigger key={item.value} value={item.value} className="gap-1.5">
              <span>{item.icon}</span>
              {item.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <div className="flex items-baseline justify-between">
        <div className="text-[17px] font-bold tracking-tight">
          {CATEGORIES.find((c) => c.value === category)?.label}
        </div>
        <div className="flex h-7 items-center text-[12px] text-muted-foreground">
          {saveState === 'saved' && (
            <span className="flex items-center gap-1 text-success">
              <Check size={13} /> 已自动保存
            </span>
          )}
          {saveState === 'saving' && '保存中...'}
        </div>
      </div>

      {category === 'transcription' && (
        <>
          <Card>
            <CardHeader>
              <div>
                <CardTitle>转录模式</CardTitle>
                <CardDescription>
                  {mode === 'fast'
                    ? '快速：边说边出字，松开热键立即粘贴，延迟最低。'
                    : '普通：录完整段后一次性转写，速度稍慢但对长句更稳。'}
                </CardDescription>
              </div>
              <Segmented<TranscriptionMode>
                value={mode}
                onChange={(next) =>
                  patch({ streaming: { ...streaming, enabled: next === 'fast' } })
                }
                options={[
                  { value: 'fast', label: '快速', mark: true },
                  { value: 'standard', label: '普通' },
                ]}
              />
            </CardHeader>
            {mode === 'fast' && (
              <CardContent className="flex flex-col gap-4 pt-0">
                {authStatus === null ? (
                  <div className="text-[12px] text-muted-foreground">加载账号状态...</div>
                ) : authStatus.loggedIn ? (
                  <>
                    <Field label="已登录账号">
                      <div className="flex items-center justify-between gap-2 rounded-md bg-muted px-3 py-2">
                        <span className="truncate text-[13px] font-medium">{authStatus.email}</span>
                        <Button variant="outline" size="sm" onClick={handleSignOut}>
                          退出登录
                        </Button>
                      </div>
                    </Field>
                    {authStatus.emailVerified !== true && authStatus.email && (
                      <EmailVerifyPanel email={authStatus.email} onVerified={handleEmailVerified} />
                    )}
                    {quota !== null && (
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[11.5px] font-medium text-muted-foreground">
                            剩余额度
                          </span>
                          <button
                            type="button"
                            onClick={refreshQuota}
                            title="刷新额度"
                            className="flex size-5 items-center justify-center rounded text-muted-foreground transition-colors hover:text-foreground"
                          >
                            <RefreshCw size={12} />
                          </button>
                        </div>
                        <QuotaGauge quota={quota} />
                        <span className="text-[11px] text-muted-foreground">
                          用完会在服务端周期重置或充值
                        </span>
                      </div>
                    )}
                    <div className="flex flex-col gap-1.5">
                      <div className="flex gap-2">
                        <Input
                          value={activateInput}
                          onChange={(e) => setActivateInput(e.target.value)}
                          placeholder="激活码（XXXX-XXXX-XXXX-XXXX）"
                          spellCheck={false}
                          autoComplete="off"
                        />
                        <Button
                          className="shrink-0"
                          disabled={activating || !activateInput.trim()}
                          onClick={handleActivate}
                        >
                          {activating ? '兑换中...' : '兑换'}
                        </Button>
                      </div>
                      {activateMsg && (
                        <span
                          className={`text-[11px] ${activateMsg.ok ? 'text-success' : 'text-destructive'}`}
                        >
                          {activateMsg.text}
                        </span>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <Field label="邮箱" hint="登录或注册语音转录服务账号">
                      <Input
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        spellCheck={false}
                        autoComplete="off"
                      />
                    </Field>
                    <Field label="密码" error={authError ?? undefined}>
                      <SecretInput
                        value={password}
                        placeholder="••••••••"
                        invalid={Boolean(authError)}
                        onValueChange={setPassword}
                      />
                    </Field>
                    <div className="flex gap-2">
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
              </CardContent>
            )}
          </Card>

          {mode === 'standard' && (
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>转录引擎</CardTitle>
                  <CardDescription>当前由它承担全部转录工作。</CardDescription>
                </div>
                <Segmented<BatchProvider>
                  value={config.transcriptionProvider}
                  onChange={(transcriptionProvider) => patch({ transcriptionProvider })}
                  options={[
                    { value: 'siliconflow', label: 'SiliconFlow' },
                    { value: 'groq', label: 'Groq' },
                  ]}
                />
              </CardHeader>
              {/* 两个 provider 只差 key 字段和 placeholder，模型固定不可改，
                  所以合成一份表单，不再按 provider 分支复制整块 JSX。 */}
              <CardContent className="flex flex-col gap-4 pt-0">
                <Field
                  label={isSiliconflow ? 'SiliconFlow API Key' : 'Groq API Key'}
                  error={batchKeyMissing ? '未配置密钥，当前无法转录' : undefined}
                >
                  <SecretInput
                    value={batchKey}
                    invalid={batchKeyMissing}
                    placeholder={isSiliconflow ? 'sk-...' : 'gsk_...'}
                    onValueChange={(apiKey) =>
                      isSiliconflow
                        ? patch({ siliconflow: { ...config.siliconflow, apiKey } })
                        : patch({ groq: { ...config.groq, apiKey } })
                    }
                  />
                </Field>
              </CardContent>
            </Card>
          )}
        </>
      )}

      {category === 'llm' && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>AI 润色</CardTitle>
              <CardDescription>转写完成后先交给大模型整理，再粘贴。会增加一次请求的等待时间。</CardDescription>
            </div>
            <Switch
              checked={config.llm.enabled}
              onCheckedChange={(enabled) => patch({ llm: { ...config.llm, enabled } })}
            />
          </CardHeader>
          {config.llm.enabled && (
            <CardContent className="flex flex-col gap-3 pt-0">
              <div className="grid grid-cols-2 gap-5">
                <Field
                  label="API Key"
                  error={!config.llm.apiKey ? '未配置密钥，润色会被跳过（不影响粘贴）' : undefined}
                >
                  <SecretInput
                    value={config.llm.apiKey}
                    invalid={!config.llm.apiKey}
                    placeholder="sk-..."
                    onValueChange={(apiKey) => patch({ llm: { ...config.llm, apiKey } })}
                  />
                </Field>
                <Field label="API Base URL" hint="兼容 OpenAI 协议的服务均可">
                  <Input
                    value={config.llm.apiBase}
                    spellCheck={false}
                    onChange={(e) => patch({ llm: { ...config.llm, apiBase: e.target.value } })}
                  />
                </Field>
                <Field
                  label="模型"
                  hint="从上方服务拉取，点右侧按钮刷新"
                  error={modelsError ?? undefined}
                >
                  <div className="flex gap-2">
                    <Select
                      value={config.llm.model}
                      onValueChange={(model) => patch({ llm: { ...config.llm, model } })}
                      // 还没拉取过时至少把当前已保存的模型列出来，否则下拉框会是空的、
                      // 显示不出用户正在用的模型。
                      options={models.length > 0 ? models : [config.llm.model].filter(Boolean)}
                      placeholder="请先获取模型列表"
                      disabled={modelsLoading}
                    />
                    <Button
                      variant="outline"
                      size="icon"
                      // Select 是 h-9，icon 变体默认 size-8，这里对齐高度免得错位
                      className="size-9 shrink-0"
                      disabled={modelsLoading}
                      onClick={loadModels}
                      title="获取模型列表"
                    >
                      <RefreshCw size={13} className={modelsLoading ? 'animate-spin' : undefined} />
                    </Button>
                  </div>
                </Field>
              </div>
              <Field label="提示词" hint="直接编辑即可自定义，清空则恢复默认">
                <Textarea
                  rows={3}
                  value={config.llm.customPrompt || DEFAULT_LLM_PROMPT}
                  onChange={(e) => patch({ llm: { ...config.llm, customPrompt: e.target.value } })}
                />
              </Field>
            </CardContent>
          )}
        </Card>
      )}

      {category === 'hotkey' && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>触发热键</CardTitle>
              <CardDescription>
                按住即可开始录音，松开自动转写并粘贴。处理过程中按 Esc 可随时终止本轮，不会粘贴。
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 pt-0">
            <HotkeyRecorder
              value={config.hotkey}
              onChange={(hotkey) => patch({ hotkey })}
            />
          </CardContent>
        </Card>
      )}

      {category === 'notification' && (
        <Card>
          <CardContent className="flex flex-col gap-3 py-5">
            <Row label="系统通知" hint="转写完成或出错时提示">
              <Switch
                checked={config.notification.enabled}
                onCheckedChange={(enabled) =>
                  patch({ notification: { ...config.notification, enabled } })
                }
              />
            </Row>
            <Row label="提示音" hint="按下/松开热键、系统通知均带提示音">
              <Switch
                checked={config.notification.soundEnabled}
                onCheckedChange={(soundEnabled) =>
                  patch({ notification: { ...config.notification, soundEnabled } })
                }
              />
            </Row>
          </CardContent>
        </Card>
      )}

      {category === 'about' && (
        <Card>
          <CardContent className="flex flex-col gap-1 py-5">
            <div className="text-[14px] font-semibold">冬瓜速记</div>
            <p className="text-[11.5px] text-muted-foreground">
              识别与粘贴均在本地完成，转写内容不会上传到除所选 API 提供商之外的任何服务器。
            </p>
          </CardContent>
        </Card>
      )}

      {celebration && (
        <ActivationCelebration quota={celebration} onClose={() => setCelebration(null)} />
      )}
    </div>
  )
}
