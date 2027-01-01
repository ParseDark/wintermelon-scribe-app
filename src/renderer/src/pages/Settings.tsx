import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, RefreshCw, SlidersHorizontal, Sparkles } from 'lucide-react'
import { DEFAULT_LLM_PROMPT, type AppConfig, type TinyAsrStatus } from '../../../shared/ipc'
import { useI18n } from '../lib/i18n'
import { HotkeyRecorder } from '../components/HotkeyRecorder'
import { UpdateRow } from '../components/UpdateRow'
import { Badge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../components/ui/card'
import { Field, Row } from '../components/ui/field'
import { Input, Textarea } from '../components/ui/input'
import { SecretInput } from '../components/ui/secret-input'
import { Select } from '../components/ui/select'
import { Switch } from '../components/ui/switch'
import { Tabs, TabsList, TabsTrigger } from '../components/ui/tabs'

type Category = 'general' | 'llm'

export function Settings({
  config,
  onConfigChange,
}: {
  config: AppConfig
  onConfigChange: (next: AppConfig) => void
}): React.JSX.Element {
  const { locale, setLocale, t } = useI18n()
  const [category, setCategory] = useState<Category>('general')
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const latestConfigRef = useRef<AppConfig>(config)
  const mountedRef = useRef(true)
  const [models, setModels] = useState<string[]>([])
  const [modelsLoading, setModelsLoading] = useState(false)
  const [modelsError, setModelsError] = useState<string | null>(null)
  const [asrStatus, setAsrStatus] = useState<TinyAsrStatus | null>(null)
  const [appVersion, setAppVersion] = useState<string | null>(null)

  useEffect(() => {
    latestConfigRef.current = config
  }, [config])

  useEffect(() => {
    mountedRef.current = true
    window.scribeBridge
      .getAppVersion()
      .then((version) => {
        if (mountedRef.current) setAppVersion(version)
      })
      .catch((err) => console.error('获取版本号失败:', err))
    window.scribeBridge
      .getTinyAsrStatus()
      .then((status) => {
        if (mountedRef.current) setAsrStatus(status)
      })
      .catch((err) => console.error('获取引擎状态失败:', err))
    return () => {
      mountedRef.current = false
      if (saveTimer.current) clearTimeout(saveTimer.current)
      if (resetTimer.current) clearTimeout(resetTimer.current)
    }
  }, [])

  useEffect(() => {
    if (category !== 'general') return
    let active = true
    const refresh = (): void => {
      window.scribeBridge
        .getTinyAsrStatus()
        .then((next) => {
          if (active) setAsrStatus(next)
        })
        .catch((err) => console.error('轮询引擎状态失败:', err))
    }
    refresh()
    const timer = setInterval(refresh, 1500)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [category])

  const loadModels = useCallback(async (): Promise<void> => {
    setModelsLoading(true)
    setModelsError(null)
    try {
      const result = await window.scribeBridge.listLlmModels(config.llm.apiBase, config.llm.apiKey)
      if (!mountedRef.current) return
      if (result.ok) setModels(result.models)
      else {
        setModels([])
        setModelsError(result.message)
      }
    } catch (err) {
      console.error('获取模型列表失败:', err)
      if (mountedRef.current) {
        setModels([])
        setModelsError(t('获取模型列表失败，请检查网络或配置', 'Failed to fetch models. Check network/API settings.'))
      }
    } finally {
      if (mountedRef.current) setModelsLoading(false)
    }
  }, [config.llm.apiBase, config.llm.apiKey, t])

  const llmReady = Boolean(config.llm.apiKey && config.llm.apiBase)
  useEffect(() => {
    if (category !== 'llm' || !llmReady) return
    if (models.length > 0 || modelsLoading) return
    void loadModels()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category, llmReady])

  function patch(partial: Partial<AppConfig>): void {
    const next = { ...latestConfigRef.current, ...partial }
    latestConfigRef.current = next
    onConfigChange(next)

    if (saveTimer.current) clearTimeout(saveTimer.current)
    if (resetTimer.current) clearTimeout(resetTimer.current)
    setSaveState('saving')
    saveTimer.current = setTimeout(() => {
      const snapshot = latestConfigRef.current
      void window.scribeBridge
        .setConfig(snapshot)
        .then((saved) => {
          if (!mountedRef.current) return
          if (latestConfigRef.current === snapshot) {
            latestConfigRef.current = saved
            onConfigChange(saved)
            setSaveState('saved')
            if (resetTimer.current) clearTimeout(resetTimer.current)
            resetTimer.current = setTimeout(() => {
              if (mountedRef.current) setSaveState('idle')
            }, 1200)
          }
        })
        .catch((err) => {
          console.error('保存配置失败:', err)
          if (mountedRef.current) setSaveState('error')
        })
    }, 500)
  }

  return (
    <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-6 py-5">
      <div className="flex items-center justify-between gap-3">
        <Tabs value={category} onValueChange={(next) => setCategory(next as Category)}>
          <TabsList className="h-9 rounded-xl border border-border bg-muted/70 p-1">
            <TabsTrigger value="general" className="gap-1.5 rounded-lg px-3.5 text-[12.5px] font-medium">
              <SlidersHorizontal className="size-3.5" />
              {t('通用', 'General')}
            </TabsTrigger>
            <TabsTrigger value="llm" className="gap-1.5 rounded-lg px-3.5 text-[12.5px] font-medium">
              <Sparkles className="size-3.5" />
              {t('AI 润色', 'AI Polish')}
            </TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="flex h-6 items-center text-[12px] text-muted-foreground">
          {saveState === 'saved' && (
            <span className="flex items-center gap-1 rounded-full bg-success/10 px-2.5 py-0.5 text-[11.5px] font-medium text-success">
              <Check size={12} /> {t('已自动保存', 'Saved')}
            </span>
          )}
          {saveState === 'saving' && t('保存中...', 'Saving...')}
          {saveState === 'error' && (
            <span className="rounded-full bg-destructive/10 px-2.5 py-0.5 text-[11.5px] font-medium text-destructive">
              {t('保存失败，请重试', 'Save failed')}
            </span>
          )}
        </div>
      </div>

      {category === 'general' && (
        <>
          <Card>
            <CardHeader>
              <div>
                <CardTitle>{t('触发热键', 'Global Hotkey')}</CardTitle>
                <CardDescription>
                  {t(
                    '按住开始录音，松开自动转写并粘贴；处理中按 Esc 可取消。',
                    'Hold to record, release to transcribe & paste. Press Esc to cancel.',
                  )}
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="pt-0">
              <HotkeyRecorder value={config.hotkey} onChange={(hotkey) => patch({ hotkey })} />
            </CardContent>
          </Card>

          <Card>
            <CardContent className="flex flex-col gap-4 py-4">
              <Row label={t('界面语言', 'Language')} hint={t('即时生效', 'Applies immediately')}>
                <div className="flex rounded-lg border border-border bg-muted/60 p-0.5">
                  <button
                    type="button"
                    onClick={() => setLocale('zh')}
                    className={`rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors ${
                      locale === 'zh'
                        ? 'bg-card text-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    中文
                  </button>
                  <button
                    type="button"
                    onClick={() => setLocale('en')}
                    className={`rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors ${
                      locale === 'en'
                        ? 'bg-card text-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    English
                  </button>
                </div>
              </Row>
              <Row
                label={t('系统通知', 'Notifications')}
                hint={t('转写完成或出错时提示', 'Notify on completion or error')}
              >
                <Switch
                  checked={config.notification.enabled}
                  onCheckedChange={(enabled) =>
                    patch({ notification: { ...config.notification, enabled } })
                  }
                />
              </Row>
              <Row
                label={t('提示音', 'Sound Cues')}
                hint={t('按下/松开热键、系统通知均带提示音', 'Play cue on hotkey press/release')}
              >
                <Switch
                  checked={config.notification.soundEnabled}
                  onCheckedChange={(soundEnabled) =>
                    patch({ notification: { ...config.notification, soundEnabled } })
                  }
                />
              </Row>
              <UpdateRow appVersion={appVersion} />
            </CardContent>
          </Card>

          <div className="flex items-center justify-between px-1 pt-1 text-[11.5px] text-muted-foreground">
            <div className="flex items-center gap-2">
              <span>
                {t('飞鸟速记', 'Feiniao Scribe')} v{appVersion ?? '...'}
              </span>
              <span>·</span>
              <span>{t('TinyASR 本地离线引擎', 'TinyASR Offline Engine')}</span>
              {asrStatus?.state === 'ready' ? (
                <Badge variant="success">{t('已就绪', 'Ready')}</Badge>
              ) : asrStatus?.state === 'error' ? (
                <Badge variant="destructive">{t('异常', 'Error')}</Badge>
              ) : (
                <Badge variant="secondary">{t('启动中...', 'Starting...')}</Badge>
              )}
            </div>
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 hover:bg-muted hover:text-foreground"
              title={t('刷新引擎状态', 'Refresh engine status')}
              onClick={() =>
                void window.scribeBridge
                  .getTinyAsrStatus()
                  .then(setAsrStatus)
                  .catch((err) => console.error('刷新引擎状态失败:', err))
              }
            >
              <RefreshCw size={12} />
            </button>
          </div>
          {asrStatus?.state === 'error' && asrStatus.error && (
            <div className="px-1 text-[11.5px] text-destructive">{asrStatus.error}</div>
          )}
        </>
      )}

      {category === 'llm' && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>{t('AI 润色', 'AI Polish')}</CardTitle>
              <CardDescription>
                {t(
                  '转写完成后交给兼容 OpenAI 协议的模型整理再粘贴，仅发送识别文本。',
                  'Optionally refine transcribed text via any OpenAI-compatible LLM. Only text is sent.',
                )}
              </CardDescription>
            </div>
            <Switch
              checked={config.llm.enabled}
              onCheckedChange={(enabled) => patch({ llm: { ...config.llm, enabled } })}
            />
          </CardHeader>
          {config.llm.enabled && (
            <CardContent className="flex flex-col gap-3.5 border-t border-border pt-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2">
                  <Field
                    label="API Base URL"
                    hint={t('兼容 OpenAI 协议的服务均可', 'Any OpenAI-compatible endpoint')}
                  >
                    <Input
                      value={config.llm.apiBase}
                      spellCheck={false}
                      onChange={(e) => patch({ llm: { ...config.llm, apiBase: e.target.value } })}
                    />
                  </Field>
                </div>
                <Field
                  label="API Key"
                  error={
                    !config.llm.apiKey
                      ? t('未配置密钥，润色会被跳过（不影响粘贴）', 'Missing key; polish will be skipped')
                      : undefined
                  }
                >
                  <SecretInput
                    value={config.llm.apiKey}
                    invalid={!config.llm.apiKey}
                    placeholder="sk-..."
                    onValueChange={(apiKey) => patch({ llm: { ...config.llm, apiKey } })}
                  />
                </Field>
                <Field
                  label={t('模型', 'Model')}
                  hint={t('从上方服务拉取，点右侧按钮刷新', 'Fetch from the endpoint above')}
                  error={modelsError ?? undefined}
                >
                  <div className="flex gap-2">
                    <Select
                      value={config.llm.model}
                      onValueChange={(model) => patch({ llm: { ...config.llm, model } })}
                      options={models.length > 0 ? models : [config.llm.model].filter(Boolean)}
                      placeholder={t('请先获取模型列表', 'Fetch model list first')}
                      disabled={modelsLoading}
                    />
                    <Button
                      variant="outline"
                      size="icon"
                      className="size-9 shrink-0"
                      disabled={modelsLoading}
                      onClick={loadModels}
                      title={t('获取模型列表', 'Fetch models')}
                    >
                      <RefreshCw size={13} className={modelsLoading ? 'animate-spin' : undefined} />
                    </Button>
                  </div>
                </Field>
              </div>
              <Field
                label={t('提示词', 'System Prompt')}
                hint={t('留空时将使用默认提示词', 'Leave empty to use the default prompt')}
              >
                <div className="flex flex-col gap-2">
                  <Textarea
                    rows={3}
                    value={config.llm.customPrompt}
                    placeholder={DEFAULT_LLM_PROMPT}
                    onChange={(e) =>
                      patch({ llm: { ...config.llm, customPrompt: e.target.value } })
                    }
                  />
                  {config.llm.customPrompt && (
                    <div className="flex justify-end">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-[11.5px] text-muted-foreground hover:text-foreground"
                        onClick={() => patch({ llm: { ...config.llm, customPrompt: '' } })}
                      >
                        {t('恢复默认', 'Reset Default')}
                      </Button>
                    </div>
                  )}
                </div>
              </Field>
            </CardContent>
          )}
        </Card>
      )}
    </div>
  )
}
