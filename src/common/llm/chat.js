const DEFAULT_TIMEOUT_MS = 120000

/**
 * One chat request to one provider, Ollama's API or any OpenAI-compatible one.
 * provider: { kind: 'ollama'|'openai', baseUrl, apiKey, model, maxTokens, timeoutMs } →
 *   { ok: true, text }
 *   { ok: false, kind: 'transient', message, retryAfterMs }  429, 5xx, network, timeout: try later or elsewhere
 *   { ok: false, kind: 'fatal', message }                    401/402/403: unusable for now
 *   { ok: false, kind: 'failed', message }                   anything else, or an empty reply
 */
export async function chat (provider, messages, fetchFn = fetch) {
  const target = provider.kind === 'ollama'
    ? { url: `${provider.baseUrl.replace(/\/$/, '')}/api/chat`, headers: {}, body: { model: provider.model, messages, stream: false, options: { num_predict: provider.maxTokens } } }
    : { url: `${provider.baseUrl.replace(/\/$/, '')}/chat/completions`, headers: provider.apiKey ? { Authorization: `Bearer ${provider.apiKey}` } : {}, body: { model: provider.model, messages, max_tokens: provider.maxTokens, temperature: 0.2, stream: false } }
  let response
  try {
    response = await fetchFn(target.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...target.headers },
      body: JSON.stringify(target.body),
      signal: AbortSignal.timeout(provider.timeoutMs ?? DEFAULT_TIMEOUT_MS)
    })
  } catch (error) {
    return { ok: false, kind: 'transient', message: error.name === 'TimeoutError' ? 'timed out' : error.message }
  }
  if (!response.ok) {
    const status = response.status
    const message = `HTTP ${status}${status === 404 ? ` (is ${provider.model} available?)` : ''}`
    if ([401, 402, 403].includes(status)) return { ok: false, kind: 'fatal', message }
    if (status === 429 || status >= 500) {
      const seconds = Number(response.headers?.get?.('retry-after'))
      return { ok: false, kind: 'transient', message, retryAfterMs: Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds * 1000, 300000) : undefined }
    }
    return { ok: false, kind: 'failed', message }
  }
  const data = await response.json()
  const text = String(data.message?.content ?? data.choices?.[0]?.message?.content ?? '').trim()
  return text ? { ok: true, text } : { ok: false, kind: 'failed', message: 'empty answer' }
}

export default chat
