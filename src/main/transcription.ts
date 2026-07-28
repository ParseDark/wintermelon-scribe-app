import { config } from './config'

export interface TranscriptionResult {
  text: string
  inferenceTime: number
}

async function callTranscriptionApi(
  apiUrl: string,
  apiKey: string,
  model: string,
  audio: Buffer,
  extraFields?: Record<string, string>,
): Promise<TranscriptionResult> {
  const start = Date.now()

  const form = new FormData()
  form.append('file', new Blob([new Uint8Array(audio)]), 'recording.webm')
  form.append('model', model)
  for (const [key, value] of Object.entries(extraFields ?? {})) {
    form.append(key, value)
  }

  const response = await fetch(apiUrl, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
  })

  const inferenceTime = (Date.now() - start) / 1000

  if (!response.ok) {
    const errorBody = await response.text()
    throw new Error(`转录 API 请求失败 (${response.status}): ${errorBody}`)
  }

  const result = (await response.json()) as { text?: string }
  return { text: result.text ?? '', inferenceTime }
}

export function isTranscriptionConfigured(): boolean {
  return config.transcriptionProvider === 'groq'
    ? Boolean(config.groq.apiKey)
    : Boolean(config.siliconflow.apiKey)
}

export async function transcribe(audio: Buffer): Promise<TranscriptionResult> {
  if (config.transcriptionProvider === 'groq') {
    if (!config.groq.apiKey) throw new Error('Groq API 未配置，请设置 GROQ_API_KEY')
    return callTranscriptionApi(config.groq.apiUrl, config.groq.apiKey, config.groq.model, audio, {
      temperature: '0',
      response_format: 'verbose_json',
    })
  }

  if (!config.siliconflow.apiKey) throw new Error('SiliconFlow API 未配置，请设置 SILICONFLOW_API_KEY')
  return callTranscriptionApi(
    config.siliconflow.apiUrl,
    config.siliconflow.apiKey,
    config.siliconflow.model,
    audio,
  )
}
