import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, RefreshCw } from 'lucide-react'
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

type Category = 'transcription' | 'llm' | 'hotkey' | 'notification' | 'about'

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
  const [asrStatus, setAsrStatus] = useState<TinyAsrStatus | null>(null)
  const [appVersion, setAppVersion] = useState<string | null>(null)

  useEffect(() => {
    void window.scribeBridge.getAppVersion().then(setAppVersion)
    void window.scribeBridge.getTinyAsrStatus().then(setAsrStatus)
  }, [])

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

  const llmReady = Boolean(config.llm.apiKey && config.llm.apiBase)
  useEffect(() => {
    if (category !== 'llm' || !llmReady) return
    if (models.length > 0 || modelsLoading) return
    void loadModels()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category, llmReady])

  function patch(partial: Partial<AppConfig>): void {
    const next = { ...config, ...partial }
    onConfigChange(next)

    if (saveTimer.current) clearTimeout(saveTimer.current)
    setSaveState('saving')
    saveTimer.current = setTimeout(async () => {
      const saved = await window.scribeBridge.setConfig(next)
      onConfigChange(saved)
      setSaveState('saved')
      setTimeout(() => setSaveState('idle'), 1200)
    }, 500)
  }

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
        <Card>
          <CardHeader>
            <div>
              <CardTitle>内置本地语音识别（TinyASR）</CardTitle>
              <CardDescription>
                使用内置量化 TinyASR 模型与 Silero VAD 在本地离线完成识别，无需账号或 API Key，也无需上传录音。
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              {asrStatus?.state === 'ready' ? (
                <Badge variant="success">已就绪</Badge>
              ) : asrStatus?.state === 'error' ? (
                <Badge variant="destructive">启动失败</Badge>
              ) : (
                <Badge variant="secondary">启动中...</Badge>
              )}
              <Button
                variant="outline"
                size="icon"
                className="size-8 shrink-0"
                title="刷新引擎状态"
                onClick={() => void window.scribeBridge.getTinyAsrStatus().then(setAsrStatus)}
              >
                <RefreshCw size={13} />
              </Button>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 pt-0 text-[12px] text-muted-foreground">
            <div>采样格式：16 kHz / 单声道 / PCM16 LE（零网络上传）</div>
            <div>语言支持：中文（自动繁转简）</div>
            {asrStatus?.port && <div>本地回环端口：127.0.0.1:{asrStatus.port}</div>}
            {asrStatus?.state === 'error' && asrStatus.error && (
              <div className="text-destructive">{asrStatus.error}</div>
            )}
          </CardContent>
        </Card>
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
            <div className="text-[12px] text-muted-foreground">
              版本 {appVersion === null ? '加载中...' : appVersion}
            </div>
            <p className="text-[11.5px] text-muted-foreground">
              语音识别由内置 TinyASR 引擎在本地离线完成，录音不会离开本机。仅在开启 AI 润色时才会将识别文本发送至你配置的模型服务。
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
