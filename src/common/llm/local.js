/**
 * The model servers that run on your own machine: Ollama (OLLAMA_URL) and
 * llama.cpp's llama-server (LLAMACPP_URL). One place knows their variables;
 * embeddings, Ask, bookmark summaries and community summaries all use it,
 * and each picks its server separately (docs/llamacpp.md).
 */

export const LOCAL_SERVERS = Object.freeze({
  ollama: { urlVar: 'OLLAMA_URL', kind: 'ollama' },
  llamacpp: { urlVar: 'LLAMACPP_URL', kind: 'openai', keyVar: 'LLAMACPP_API_KEY', modelVar: 'LLAMACPP_MODEL' },
  basalt: { urlVar: 'BASALT_URL', kind: 'openai', keyVar: 'BASALT_API_KEY', modelVar: 'BASALT_MODEL' }
})

export class LocalServerError extends Error {
  constructor (message) {
    super(message)
    this.name = 'LocalServerError'
  }
}

/** → { kind, baseUrl, apiKey }. OpenAI-compatible base URLs end in /v1. */
export function localServer (name, env = process.env) {
  const server = LOCAL_SERVERS[name]
  if (!server) throw new LocalServerError(`Unknown local model server "${name}". Known: ${Object.keys(LOCAL_SERVERS).join(', ')}`)
  if (!env[server.urlVar]) throw new LocalServerError(`${name} needs ${server.urlVar} (see .env.example)`)
  const root = env[server.urlVar].replace(/\/+$/, '')
  return {
    kind: server.kind,
    baseUrl: server.kind === 'openai' ? `${root.replace(/\/v1$/, '')}/v1` : root,
    apiKey: env[server.keyVar] || null
  }
}

/** A chat provider for chat.js, with an optional server-specific model override. */
export function localChatProvider (name, { model, maxTokens, timeoutMs }, env = process.env) {
  const server = localServer(name, env)
  const { modelVar } = LOCAL_SERVERS[name]
  const chosen = (modelVar && env[modelVar]) || model
  return { name, ...server, model: chosen, maxTokens, remote: false, timeoutMs }
}

/**
 * Is `model` loaded on a llama.cpp server? Asks GET <baseUrl>/models, where a
 * server in router mode gives each model's status. → { ready, reason }
 *
 * Not ready: the server can't be reached, or it lists the model as anything but
 * loaded (unloaded by bin/qwen.sh stop, say). A request for it would make the
 * router load it back onto the GPU and wait for that, or fail slowly.
 * Ready: loaded, or a server that doesn't say (no status, not listed, or no
 * model list at all), where the request itself is the only test.
 */
export async function llamacppModelReady ({ baseUrl, apiKey = null, model, fetchImpl = fetch, timeoutMs }) {
  let response
  try {
    response = await fetchImpl(`${baseUrl}/models`, {
      headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
      signal: AbortSignal.timeout(timeoutMs)
    })
  } catch (error) {
    return { ready: false, reason: `llama.cpp not reachable: ${error.message}` }
  }
  if (!response.ok) return { ready: true, reason: `no model list (HTTP ${response.status})` }
  const listed = (await response.json().catch(() => null))?.data
  const entry = Array.isArray(listed) ? listed.find(m => m?.id === model) : null
  const state = entry?.status?.value
  if (!state) return { ready: true, reason: 'the server does not report model status' }
  return state === 'loaded' ? { ready: true, reason: 'loaded' } : { ready: false, reason: `${model} is ${state}` }
}
