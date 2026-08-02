/**
 * 把上游 API 的 HTTP 状态码翻译成能直接显示给用户的中文。
 *
 * 存在的理由是隐私和可读性各一半：上游的错误返回体里通常带着服务商名称、接口
 * 地址，有些实现还会回显 key 的前后几位，而这些消息最终会出现在悬浮字幕上。
 * 同时 `{"error":{"code":"invalid_api_key",...}}` 这种东西对用户也毫无意义。
 *
 * 原始返回体不要丢，调用方负责 console.error 出来，排查问题时仍然拿得到。
 *
 * @param scope 出问题的环节，用于拼前缀，比如「转录」「润色」。
 */
export function describeHttpFailure(status: number, scope: string): string {
  if (status === 401 || status === 403) return `${scope} API Key 无效，请在设置里检查`
  if (status === 429) return `${scope}请求过于频繁，请稍后再试`
  if (status === 402) return `${scope}服务额度不足，请检查账户余额`
  if (status >= 500) return `${scope}服务暂时不可用，请稍后再试`
  return `${scope}失败 (${status})`
}
