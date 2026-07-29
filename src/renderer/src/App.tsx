import { useEffect, useState } from 'react'
import { Check, Bell, Layers } from 'lucide-react'
import type { AppConfig } from '../../shared/ipc'
import { Card, CardHeader, CardBody, Row, Field } from './components/ui/card'
import { Input, Textarea } from './components/ui/input'
import { SecretInput } from './components/ui/secret-input'
import { Segmented } from './components/ui/segmented'
import { Switch } from './components/ui/switch'
import { Button } from './components/ui/button'
import './App.css'

type BatchProvider = AppConfig['transcriptionProvider']

function SectionIcon({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <span className="flex size-5 items-center justify-center rounded-md bg-muted text-muted-foreground">
      {children}
    </span>
  )
}

function App(): React.JSX.Element {
  const [config, setConfig] = useState<AppConfig | null>(null)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle')

  useEffect(() => {
    window.scribeBridge.getConfig().then(setConfig)
  }, [])

  if (!config) {
    return (
      <div className="flex h-full items-center justify-center text-[13px] text-muted-foreground">
        加载中...
      </div>
    )
  }

  function patch(partial: Partial<AppConfig>): void {
    setConfig((prev) => (prev ? { ...prev, ...partial } : prev))
  }

  async function handleSave(): Promise<void> {
    if (!config) return
    setSaveState('saving')
    const saved = await window.scribeBridge.setConfig(config)
    setConfig(saved)
    setSaveState('saved')
    setTimeout(() => setSaveState('idle'), 2000)
  }

  const streaming = config.streaming

  // 实时引擎的密钥只在「启用了流式识别」时才是必需的
  const streamingKeyMissing = streaming.enabled && !streaming.dashscopeApiKey

  // 备用引擎的密钥只在它真的可能被用到时才提示。流式关闭时它是唯一转录途径，
  // 缺失即致命；流式开启时它只是兜底，缺失仅提示降级能力受限。
  const batchKey =
    config.transcriptionProvider === 'siliconflow' ? config.siliconflow.apiKey : config.groq.apiKey
  const batchKeyMissing = !batchKey
  const noTranscriptionAtAll = streamingKeyMissing && batchKeyMissing

  return (
    <div className="mx-auto flex h-full max-w-[560px] flex-col">
      <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-border bg-background/85 px-5 py-3 backdrop-blur-xl">
        <div>
          <h1 className="text-[15px] leading-tight font-semibold">冬瓜速记</h1>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            按住 Ctrl + / 说话，松开后自动转写并粘贴到光标处
          </p>
        </div>
        <Button onClick={handleSave} disabled={saveState === 'saving'}>
          {saveState === 'saved' ? (
            <>
              <Check size={13} /> 已保存
            </>
          ) : saveState === 'saving' ? (
            '保存中...'
          ) : (
            '保存'
          )}
        </Button>
      </header>

      <div className="flex flex-col gap-3 overflow-y-auto px-5 py-4">
        {noTranscriptionAtAll && (
          <div className="rounded-app border border-destructive/35 bg-destructive/10 px-3.5 py-2.5 text-[12px] text-destructive">
            实时引擎与备用引擎都没有配置密钥，当前无法完成任何转录。
          </div>
        )}

        {/* ── 主转录路径 ─────────────────────────────── */}
        <Card>
          <CardHeader
            title="实时转录"
            description="边说边出字，松开热键即可粘贴。这是默认使用的转录方式。"
            action={
              <Switch
                checked={streaming.enabled}
                onCheckedChange={(checked) => patch({ streaming: { ...streaming, enabled: checked } })}
              />
            }
          />
          {streaming.enabled && (
            <CardBody>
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
            </CardBody>
          )}
        </Card>

        {/* ── 兜底转录路径 ───────────────────────────── */}
        <Card>
          <CardHeader
            title="备用转录"
            description={
              streaming.enabled
                ? '仅在实时转录不可用或失败时启用，整段录音上传后一次性转写。'
                : '实时转录已关闭，当前由它承担全部转录工作。'
            }
            action={
              <SectionIcon>
                <Layers size={12} />
              </SectionIcon>
            }
          />
          <CardBody>
            <Segmented<BatchProvider>
              value={config.transcriptionProvider}
              onChange={(transcriptionProvider) => patch({ transcriptionProvider })}
              options={[
                { value: 'siliconflow', label: 'SiliconFlow', hint: '免费' },
                { value: 'groq', label: 'Groq', hint: 'Whisper' },
              ]}
            />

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
          </CardBody>
        </Card>

        {/* ── 后处理 ─────────────────────────────────── */}
        <Card>
          <CardHeader
            title="AI 润色"
            description="转写完成后先交给大模型整理，再粘贴。会增加一次请求的等待时间。"
            action={
              <Switch
                checked={config.llm.enabled}
                onCheckedChange={(enabled) => patch({ llm: { ...config.llm, enabled } })}
              />
            }
          />
          {config.llm.enabled && (
            <CardBody>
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
              <Field label="自定义提示词" hint="留空则使用默认的润色提示">
                <Textarea
                  rows={3}
                  value={config.llm.customPrompt}
                  placeholder="请优化以下文本的表达，使其更加清晰和专业："
                  onChange={(e) => patch({ llm: { ...config.llm, customPrompt: e.target.value } })}
                />
              </Field>
            </CardBody>
          )}
        </Card>

        {/* ── 通知 ───────────────────────────────────── */}
        <Card>
          <CardHeader
            title="通知"
            action={
              <SectionIcon>
                <Bell size={12} />
              </SectionIcon>
            }
          />
          <CardBody>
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
          </CardBody>
        </Card>

        <p className="px-1 pb-2 text-[11px] leading-relaxed text-muted-foreground">
          录音采样率固定为 16 kHz —— 实时识别引擎与录音管线均按此校准，改动会导致识别异常。
        </p>
      </div>
    </div>
  )
}

export default App
