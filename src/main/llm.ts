import { config } from './config'
import { DEFAULT_LLM_PROMPT } from '../shared/ipc'

export interface LlmResult {
  text: string
  processTime: number
}

export function isLlmConfigured(): boolean {
  return config.llm.enabled && Boolean(config.llm.apiKey)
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

  // 容忍用户把 base 写成带尾斜杠的形式
  const base = apiBase.trim().replace(/\/+$/, '')
  if (!base) throw new Error('请先填写 API Base URL')

  const response = await fetch(`${base}/models`, {
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(15_000),
  })

  if (!response.ok) {
    throw new Error(`获取模型列表失败 (${response.status})`)
  }

  const body = (await response.json()) as { data?: { id?: string }[] }
  const models = (body.data ?? [])
    .map((item) => item.id)
    .filter((id): id is string => Boolean(id))
    .sort((a, b) => a.localeCompare(b))

  if (models.length === 0) throw new Error('该服务未返回任何模型')
  return models
}

export async function processWithLlm(text: string): Promise<LlmResult> {
  if (!config.llm.apiKey) throw new Error('OpenAI API 未配置，请设置 OPENAI_API_KEY')

  const start = Date.now()

  const messages: { role: string; content: string }[] = [
    { role: 'system', content: config.llm.customPrompt || DEFAULT_LLM_PROMPT },
    { role: 'user', content: text },
  ]

  const response = await fetch(`${config.llm.apiBase}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.llm.apiKey}`,
      'Content-Type': 'application/json',
    },
    // 不传 temperature / max_tokens：润色是"照原意整理一遍"，采样温度和长度上限
    // 交给服务端默认值即可；显式传值反而会在部分模型上被拒绝（只接受默认温度、
    // 或改用 max_completion_tokens）。
    body: JSON.stringify({
      model: config.llm.model,
      messages,
    }),
  })

  const processTime = (Date.now() - start) / 1000

  if (!response.ok) {
    const errorBody = await response.text()
    throw new Error(`LLM API 请求失败 (${response.status}): ${errorBody}`)
  }

  const result = (await response.json()) as {
    choices?: { message?: { content?: string } }[]
  }
  return { text: result.choices?.[0]?.message?.content ?? '', processTime }
}
