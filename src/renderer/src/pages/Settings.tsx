import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, RefreshCw, SlidersHorizontal, Sparkles } from 'lucide-react'
import { DEFAULT_LLM_PROMPT, type AppConfig, type TinyAsrStatus } from '../../../shared/ipc'
import { HotkeyRecorder } from '../components/HotkeyRecorder'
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

  // 在「通用」页打开期间轮询 TinyASR 状态，避免长期停留在「启动中...」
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
        setModelsError('获取模型列表失败，请检查网络或配置')
      }
    } finally {
      if (mountedRef.current) setModelsLoading(false)
    }
  }, [config.llm.apiBase, config.llm.apiKey])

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
              通用
            </TabsTrigger>
            <TabsTrigger value="llm" className="gap-1.5 rounded-lg px-3.5 text-[12.5px] font-medium">
              <Sparkles className="size-3.5" />
              AI 润色
            </TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="flex h-6 items-center text-[12px] text-muted-foreground">
          {saveState === 'saved' && (
            <span className="flex items-center gap-1 rounded-full bg-success/10 px-2.5 py-0.5 text-[11.5px] font-medium text-success">
              <Check size={12} /> 已自动保存
            </span>
          )}
          {saveState === 'saving' && '保存中...'}
          {saveState === 'error' && (
            <span className="rounded-full bg-destructive/10 px-2.5 py-0.5 text-[11.5px] font-medium text-destructive">
              保存失败，请重试
            </span>
          )}
        </div>
      </div>

      {category === 'general' && (
        <>
          <Card>
            <CardHeader>
              <div>
                <CardTitle>触发热键</CardTitle>
                <CardDescription>
                  按住开始录音，松开自动转写并粘贴；处理中按 Esc 可取消。
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="pt-0">
              <HotkeyRecorder value={config.hotkey} onChange={(hotkey) => patch({ hotkey })} />
            </CardContent>
          </Card>

          <Card>
            <CardContent className="flex flex-col gap-4 py-4">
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

          <div className="flex items-center justify-between px-1 pt-1 text-[11.5px] text-muted-foreground">
            <div className="flex items-center gap-2">
              <span>飞鸟速记 v{appVersion ?? '...'}</span>
              <span>·</span>
              <span>TinyASR 本地离线引擎</span>
              {asrStatus?.state === 'ready' ? (
                <Badge variant="success">已就绪</Badge>
              ) : asrStatus?.state === 'error' ? (
                <Badge variant="destructive">异常</Badge>
              ) : (
                <Badge variant="secondary">启动中...</Badge>
              )}
            </div>
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 hover:bg-muted hover:text-foreground"
              title="刷新引擎状态"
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
              <CardTitle>AI 润色</CardTitle>
              <CardDescription>
                转写完成后交给兼容 OpenAI 协议的模型整理再粘贴，仅发送识别文本。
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
                  <Field label="API Base URL" hint="兼容 OpenAI 协议的服务均可">
                    <Input
                      value={config.llm.apiBase}
                      spellCheck={false}
                      onChange={(e) => patch({ llm: { ...config.llm, apiBase: e.target.value } })}
                    />
                  </Field>
                </div>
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
                <Field
                  label="模型"
                  hint="从上方服务拉取，点右侧按钮刷新"
                  error={modelsError ?? undefined}
                >
                  <div className="flex gap-2">
                    <Select
                      value={config.llm.model}
                      onValueChange={(model) => patch({ llm: { ...config.llm, model } })}
                      options={models.length > 0 ? models : [config.llm.model].filter(Boolean)}
                      placeholder="请先获取模型列表"
                      disabled={modelsLoading}
                    />
                    <Button
                      variant="outline"
                      size="icon"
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
              <Field label="提示词" hint="留空时将使用默认提示词">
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
                        恢复默认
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
