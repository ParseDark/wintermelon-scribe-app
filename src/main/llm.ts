import { config } from './config'

export interface LlmResult {
  text: string
  processTime: number
}

export function isLlmConfigured(): boolean {
  return config.llm.enabled && Boolean(config.llm.apiKey)
}

export async function processWithLlm(text: string): Promise<LlmResult> {
  if (!config.llm.apiKey) throw new Error('OpenAI API 未配置，请设置 OPENAI_API_KEY')

  const start = Date.now()

  const messages: { role: string; content: string }[] = []
  if (config.llm.customPrompt) {
    messages.push({ role: 'system', content: config.llm.customPrompt })
  }
  messages.push({ role: 'user', content: text })

  const response = await fetch(`${config.llm.apiBase}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.llm.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: config.llm.model,
      messages,
      max_tokens: config.llm.maxTokens,
      temperature: config.llm.temperature,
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
