import { useEffect, useState } from 'react'
import type { AppConfig } from '../../shared/ipc'
import './App.css'

const LLM_MODELS = ['gpt-3.5-turbo', 'gpt-4', 'gpt-4-turbo', 'gpt-4o']

function App() {
  const [config, setConfig] = useState<AppConfig | null>(null)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle')

  useEffect(() => {
    window.scribeBridge.getConfig().then(setConfig)
  }, [])

  if (!config) {
    return (
      <div className="settings">
        <p>加载中...</p>
      </div>
    )
  }

  const providerKeyMissing =
    config.transcriptionProvider === 'siliconflow'
      ? !config.siliconflow.apiKey
      : !config.groq.apiKey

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

  return (
    <div className="settings">
      <div className="settings-header">
        <h1>冬瓜速记设置</h1>
        <button className="save-button" onClick={handleSave} disabled={saveState === 'saving'}>
          {saveState === 'saved' ? '已保存' : saveState === 'saving' ? '保存中...' : '保存'}
        </button>
      </div>

      <section className="section">
        <h2>转录服务商</h2>
        <div className="radio-group">
          <label>
            <input
              type="radio"
              checked={config.transcriptionProvider === 'siliconflow'}
              onChange={() => patch({ transcriptionProvider: 'siliconflow' })}
            />
            SiliconFlow（推荐，免费）
          </label>
          <label>
            <input
              type="radio"
              checked={config.transcriptionProvider === 'groq'}
              onChange={() => patch({ transcriptionProvider: 'groq' })}
            />
            Groq
          </label>
        </div>
        {providerKeyMissing && (
          <p className="field-error">当前选中的服务商未配置 API Key，转录将无法使用</p>
        )}
      </section>

      <section className="section">
        <h2>SiliconFlow</h2>
        <div className="field">
          <label>API Key</label>
          <input
            type="password"
            className={
              config.transcriptionProvider === 'siliconflow' && !config.siliconflow.apiKey
                ? 'invalid'
                : ''
            }
            value={config.siliconflow.apiKey}
            onChange={(e) =>
              patch({ siliconflow: { ...config.siliconflow, apiKey: e.target.value } })
            }
          />
        </div>
        <div className="field">
          <label>Model</label>
          <input
            type="text"
            value={config.siliconflow.model}
            onChange={(e) =>
              patch({ siliconflow: { ...config.siliconflow, model: e.target.value } })
            }
          />
        </div>
      </section>

      <section className="section">
        <h2>Groq</h2>
        <div className="field">
          <label>API Key</label>
          <input
            type="password"
            className={
              config.transcriptionProvider === 'groq' && !config.groq.apiKey ? 'invalid' : ''
            }
            value={config.groq.apiKey}
            onChange={(e) => patch({ groq: { ...config.groq, apiKey: e.target.value } })}
          />
        </div>
        <div className="field">
          <label>Model</label>
          <input
            type="text"
            value={config.groq.model}
            onChange={(e) => patch({ groq: { ...config.groq, model: e.target.value } })}
          />
        </div>
      </section>

      <section className="section">
        <h2>音频</h2>
        <div className="field">
          <label>采样率 (Hz)</label>
          <input
            type="number"
            value={config.audio.sampleRate}
            onChange={(e) => patch({ audio: { sampleRate: Number(e.target.value) } })}
          />
        </div>
      </section>

      <section className="section">
        <h2>流式识别</h2>
        <div className="field-row">
          <label>启用流式识别</label>
          <input
            type="checkbox"
            checked={config.streaming.enabled}
            onChange={(e) =>
              patch({ streaming: { ...config.streaming, enabled: e.target.checked } })
            }
          />
        </div>
        <div className="field">
          <label>识别引擎</label>
          <select
            value={config.streaming.provider}
            onChange={(e) =>
              patch({
                streaming: {
                  ...config.streaming,
                  provider: e.target.value as AppConfig['streaming']['provider'],
                },
              })
            }
          >
            <option value="paraformer">阿里云 Paraformer（中文延迟更低）</option>
            <option value="deepgram">Deepgram Flux（英文）</option>
          </select>
        </div>

        {config.streaming.provider === 'paraformer' ? (
          <>
            <div className="field">
              <label>DashScope API Key</label>
              <input
                type="password"
                className={
                  config.streaming.enabled && !config.streaming.dashscopeApiKey ? 'invalid' : ''
                }
                value={config.streaming.dashscopeApiKey}
                onChange={(e) =>
                  patch({ streaming: { ...config.streaming, dashscopeApiKey: e.target.value } })
                }
              />
              {config.streaming.enabled && !config.streaming.dashscopeApiKey && (
                <span className="field-error">启用流式识别需要配置 DashScope API Key</span>
              )}
            </div>
            <div className="field">
              <label>模型</label>
              <input
                type="text"
                value={config.streaming.paraformerModel}
                onChange={(e) =>
                  patch({ streaming: { ...config.streaming, paraformerModel: e.target.value } })
                }
              />
            </div>
          </>
        ) : (
          <div className="field">
            <label>Deepgram API Key</label>
            <input
              type="password"
              className={
                config.streaming.enabled && !config.streaming.deepgramApiKey ? 'invalid' : ''
              }
              value={config.streaming.deepgramApiKey}
              onChange={(e) =>
                patch({ streaming: { ...config.streaming, deepgramApiKey: e.target.value } })
              }
            />
            {config.streaming.enabled && !config.streaming.deepgramApiKey && (
              <span className="field-error">启用流式识别需要配置 Deepgram API Key</span>
            )}
          </div>
        )}
      </section>

      <section className="section">
        <h2>LLM 后处理</h2>
        <div className="field-row">
          <label>启用 LLM 处理</label>
          <input
            type="checkbox"
            checked={config.llm.enabled}
            onChange={(e) => patch({ llm: { ...config.llm, enabled: e.target.checked } })}
          />
        </div>
        <div className="field">
          <label>OpenAI API Key</label>
          <input
            type="password"
            className={config.llm.enabled && !config.llm.apiKey ? 'invalid' : ''}
            value={config.llm.apiKey}
            onChange={(e) => patch({ llm: { ...config.llm, apiKey: e.target.value } })}
          />
        </div>
        <div className="field">
          <label>API Base URL（可选）</label>
          <input
            type="text"
            value={config.llm.apiBase}
            onChange={(e) => patch({ llm: { ...config.llm, apiBase: e.target.value } })}
          />
        </div>
        <div className="field">
          <label>Model</label>
          <select
            value={config.llm.model}
            onChange={(e) => patch({ llm: { ...config.llm, model: e.target.value } })}
          >
            {LLM_MODELS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>Temperature（0-1）</label>
          <input
            type="number"
            min={0}
            max={1}
            step={0.1}
            value={config.llm.temperature}
            onChange={(e) => patch({ llm: { ...config.llm, temperature: Number(e.target.value) } })}
          />
        </div>
        <div className="field">
          <label>最大 Token 数</label>
          <input
            type="number"
            value={config.llm.maxTokens}
            onChange={(e) => patch({ llm: { ...config.llm, maxTokens: Number(e.target.value) } })}
          />
        </div>
        <div className="field">
          <label>自定义系统提示（可选）</label>
          <textarea
            rows={3}
            value={config.llm.customPrompt}
            onChange={(e) => patch({ llm: { ...config.llm, customPrompt: e.target.value } })}
          />
        </div>
      </section>

      <section className="section">
        <h2>通知</h2>
        <div className="field-row">
          <label>启用系统通知</label>
          <input
            type="checkbox"
            checked={config.notification.enabled}
            onChange={(e) =>
              patch({ notification: { ...config.notification, enabled: e.target.checked } })
            }
          />
        </div>
        <div className="field-row">
          <label>启用提示音</label>
          <input
            type="checkbox"
            checked={config.notification.soundEnabled}
            onChange={(e) =>
              patch({ notification: { ...config.notification, soundEnabled: e.target.checked } })
            }
          />
        </div>
      </section>
    </div>
  )
}

export default App
