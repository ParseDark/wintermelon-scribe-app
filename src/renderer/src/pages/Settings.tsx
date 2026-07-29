import { useEffect, useRef, useState } from 'react'
import { Check } from 'lucide-react'
import type { AppConfig } from '../../../shared/ipc'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../components/ui/card'
import { Field, Row } from '../components/ui/field'
import { Input, Textarea } from '../components/ui/input'
import { SecretInput } from '../components/ui/secret-input'
import { Segmented } from '../components/ui/segmented'
import { Switch } from '../components/ui/switch'
import { Tabs, TabsList, TabsTrigger } from '../components/ui/tabs'

type BatchProvider = AppConfig['transcriptionProvider']
type Category = 'streaming' | 'batch' | 'llm' | 'hotkey' | 'notification' | 'about'

const CATEGORIES: { value: Category; label: string; icon: string }[] = [
  { value: 'streaming', label: '实时转录', icon: '🎙️' },
  { value: 'batch', label: '备用转录', icon: '📦' },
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
  const [category, setCategory] = useState<Category>('streaming')
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle')
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // 卸载时不清理挂起的保存计时器：切换 tab 只是换一个 view，Settings 组件会
  // 卸载，但用户仍然期待刚才的修改被保存下来，所以让计时器继续跑到完成。
  useEffect(() => {
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current)
    }
  }, [])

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

  const streaming = config.streaming
  const streamingKeyMissing = streaming.enabled && !streaming.dashscopeApiKey
  const batchKey =
    config.transcriptionProvider === 'siliconflow' ? config.siliconflow.apiKey : config.groq.apiKey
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

      {category === 'streaming' && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>启用实时转录</CardTitle>
              <CardDescription>边说边出字，松开热键即可粘贴。这是默认使用的转录方式。</CardDescription>
            </div>
            <Switch
              checked={streaming.enabled}
              onCheckedChange={(checked) => patch({ streaming: { ...streaming, enabled: checked } })}
            />
          </CardHeader>
          {streaming.enabled && (
            <CardContent className="grid grid-cols-2 gap-5 pt-0">
              <Field
                label="DashScope API Key"
                error={streamingKeyMissing ? '未配置密钥，实时转录将回退到备用引擎' : undefined}
              >
                <SecretInput
                  value={streaming.dashscopeApiKey}
                  invalid={streamingKeyMissing}
                  placeholder="sk-..."
                  onValueChange={(dashscopeApiKey) =>
                    patch({ streaming: { ...streaming, dashscopeApiKey } })
                  }
                />
              </Field>
              <Field label="模型" hint="默认 paraformer-realtime-v2">
                <Input
                  value={streaming.paraformerModel}
                  spellCheck={false}
                  onChange={(e) =>
                    patch({ streaming: { ...streaming, paraformerModel: e.target.value } })
                  }
                />
              </Field>
            </CardContent>
          )}
        </Card>
      )}

      {category === 'batch' && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>备用转录</CardTitle>
              <CardDescription>
                {streaming.enabled
                  ? '仅在实时转录不可用或失败时启用，整段录音上传后一次性转写。'
                  : '实时转录已关闭，当前由它承担全部转录工作。'}
              </CardDescription>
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
          <CardContent className="flex items-end gap-4 pt-0">
            {config.transcriptionProvider === 'siliconflow' ? (
              <>
                <Field
                  label="SiliconFlow API Key"
                  error={
                    batchKeyMissing
                      ? streaming.enabled
                        ? '未配置密钥，实时转录失败时将无法兜底'
                        : '未配置密钥，当前无法转录'
                      : undefined
                  }
                >
                  <SecretInput
                    value={config.siliconflow.apiKey}
                    invalid={batchKeyMissing}
                    placeholder="sk-..."
                    onValueChange={(apiKey) =>
                      patch({ siliconflow: { ...config.siliconflow, apiKey } })
                    }
                  />
                </Field>
                <Field label="模型">
                  <Input
                    value={config.siliconflow.model}
                    spellCheck={false}
                    onChange={(e) =>
                      patch({ siliconflow: { ...config.siliconflow, model: e.target.value } })
                    }
                  />
                </Field>
              </>
            ) : (
              <>
                <Field
                  label="Groq API Key"
                  error={
                    batchKeyMissing
                      ? streaming.enabled
                        ? '未配置密钥，实时转录失败时将无法兜底'
                        : '未配置密钥，当前无法转录'
                      : undefined
                  }
                >
                  <SecretInput
                    value={config.groq.apiKey}
                    invalid={batchKeyMissing}
                    placeholder="gsk_..."
                    onValueChange={(apiKey) => patch({ groq: { ...config.groq, apiKey } })}
                  />
                </Field>
                <Field label="模型">
                  <Input
                    value={config.groq.model}
                    spellCheck={false}
                    onChange={(e) => patch({ groq: { ...config.groq, model: e.target.value } })}
                  />
                </Field>
              </>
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
                <Field label="模型" hint="需与上方 API Base 对应，可自由填写">
                  <Input
                    value={config.llm.model}
                    spellCheck={false}
                    onChange={(e) => patch({ llm: { ...config.llm, model: e.target.value } })}
                  />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Temperature" hint="0 最稳定，1 最发散">
                    <Input
                      type="number"
                      min={0}
                      max={1}
                      step={0.1}
                      value={config.llm.temperature}
                      onChange={(e) =>
                        patch({ llm: { ...config.llm, temperature: Number(e.target.value) } })
                      }
                    />
                  </Field>
                  <Field label="最大 Token 数">
                    <Input
                      type="number"
                      min={1}
                      value={config.llm.maxTokens}
                      onChange={(e) =>
                        patch({ llm: { ...config.llm, maxTokens: Number(e.target.value) } })
                      }
                    />
                  </Field>
                </div>
              </div>
              <Field label="自定义提示词" hint="留空则使用默认的润色提示">
                <Textarea
                  rows={3}
                  value={config.llm.customPrompt}
                  placeholder="请优化以下文本的表达，使其更加清晰和专业："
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
              <CardDescription>按住即可开始录音，松开自动转写并粘贴。</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 pt-0">
            <div className="flex items-center gap-2 rounded-lg bg-muted px-4 py-3 font-mono text-[14px] font-semibold w-fit">
              ⌃ + /
            </div>
            <p className="text-[11.5px] text-muted-foreground">暂不支持自定义快捷键，敬请期待。</p>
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
            <Row label="提示音">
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
              录音采样率固定为 16 kHz —— 实时识别引擎与录音管线均按此校准，改动会导致识别异常。
            </p>
            <p className="text-[11.5px] text-muted-foreground">
              识别与粘贴均在本地完成，转写内容不会上传到除所选 API 提供商之外的任何服务器。
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
