import OpenAI from 'openai'
import { config } from './config'
import { describeHttpFailure } from './api-error'
import { DEFAULT_LLM_PROMPT } from '../shared/ipc'

export interface LlmResult {
  text: string
  processTime: number
}

export function isLlmConfigured(): boolean {
  return config.llm.enabled && Boolean(config.llm.apiKey)
}

/**
 * 用户打开了润色开关、却没填 Key。这跟"没开润色"是两回事：前者是配置没填完，
 * 用户期待被润色却拿到原文，必须提示；后者是用户的正常选择，什么都不该说。
 */
export function isLlmEnabledButUnconfigured(): boolean {
  return config.llm.enabled && !config.llm.apiKey
}

function createClient(apiBase: string, apiKey: string): OpenAI {
  // 容忍用户把 base 写成带尾斜杠的形式
  const baseURL = apiBase.trim().replace(/\/+$/, '')
  return new OpenAI({ baseURL, apiKey, timeout: 15_000 })
}

/**
 * 拉取当前 API Base 下可用的模型列表（OpenAI 兼容的 GET /models）。
 *
 * 放在主进程而不是渲染进程：API Key 只存在主进程侧，而且渲染进程直接请求第三方
 * 域名会被 CORS 拦掉。
 *
 * 失败时抛错，由调用方决定怎么提示——不静默返回空数组，否则用户分不清"这个服务
 * 没有模型"和"密钥填错了"。
 */
export async function listLlmModels(apiBase: string, apiKey: string): Promise<string[]> {
  if (!apiKey) throw new Error('请先填写 API Key')
  if (!apiBase.trim()) throw new Error('请先填写 API Base URL')

  const client = createClient(apiBase, apiKey)

  let models: string[]
  try {
    const page = await client.models.list()
    models = page.data.map((item) => item.id).filter(Boolean).sort((a, b) => a.localeCompare(b))
  } catch (error) {
    if (error instanceof OpenAI.APIError) {
      throw new Error(`获取模型列表失败 (${error.status})`)
    }
    throw error
  }

  if (models.length === 0) throw new Error('该服务未返回任何模型')
  return models
}

export async function processWithLlm(
  text: string,
  onDelta?: (accumulated: string) => void,
): Promise<LlmResult> {
  if (!config.llm.apiKey) throw new Error('润色 API Key 未设置，请在设置里填写')

  const start = Date.now()
  const client = createClient(config.llm.apiBase, config.llm.apiKey)

  let accumulated = ''
  try {
    // 不传 temperature / max_tokens：润色是"照原意整理一遍"，采样温度和长度上限
    // 交给服务端默认值即可；显式传值反而会在部分模型上被拒绝（只接受默认温度、
    // 或改用 max_completion_tokens）。
    // 关掉 thinking：这是格式整理任务，不需要推理链，开 thinking 只会增加延迟和 token 消耗。
    // thinking/reasoning_effort 是部分兼容服务（如 DeepSeek）的私有扩展字段，不在官方类型里，用
    // 类型断言透传（stream:true 分支下 @ts-expect-error 的报错行会漂移到整个 object literal，不稳定）。
    const stream = await client.chat.completions.create({
      model: config.llm.model,
      messages: [
        { role: 'system', content: config.llm.customPrompt || DEFAULT_LLM_PROMPT },
        { role: 'user', content: text },
      ],
      thinking: { type: 'disabled' },
      reasoning_effort: 'none',
      stream: true,
    } as OpenAI.Chat.Completions.ChatCompletionCreateParamsStreaming)

    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta?.content
      if (!delta) continue
      accumulated += delta
      onDelta?.(accumulated)
    }
  } catch (error) {
    if (error instanceof OpenAI.APIError) {
      // 同 transcription：详情留在控制台，用户只看到归类后的说法。
      console.error(`[llm] 润色请求失败 (${error.status})`, error.error ?? error.message)
      throw new Error(describeHttpFailure(error.status ?? 0, '润色'))
    }
    throw error
  }

  const processTime = (Date.now() - start) / 1000
  return { text: accumulated, processTime }
}
