import { config } from './config'
import { describeHttpFailure } from './api-error'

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
    // 上游返回体会带上服务商名字、接口地址，偶尔还会回显 key 的片段，而这条消息
    // 会直接显示在悬浮字幕里。给用户看归类后的说法，原始内容只留在控制台。
    const errorBody = await response.text()
    console.error(`[transcription] 转录请求失败 (${response.status})`, errorBody)
    throw new Error(describeHttpFailure(response.status, '转录'))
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
    if (!config.groq.apiKey) throw new Error('普通模式 API Key 未设置，请在设置里填写')
    return callTranscriptionApi(config.groq.apiUrl, config.groq.apiKey, config.groq.model, audio, {
      temperature: '0',
      response_format: 'verbose_json',
    })
  }

  if (!config.siliconflow.apiKey) throw new Error('普通模式 API Key 未设置，请在设置里填写')
  return callTranscriptionApi(
    config.siliconflow.apiUrl,
    config.siliconflow.apiKey,
    config.siliconflow.model,
    audio,
  )
}
