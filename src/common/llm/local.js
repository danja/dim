/**
 * The model servers that run on your own machine: Ollama (OLLAMA_URL) and
 * llama.cpp's llama-server (LLAMACPP_URL). One place knows their variables;
 * embeddings, Ask, bookmark summaries and community summaries all use it,
 * and each picks its server separately (docs/llamacpp.md).
 */

export const LOCAL_SERVERS = Object.freeze({
  ollama: { urlVar: 'OLLAMA_URL', kind: 'ollama' },
  llamacpp: { urlVar: 'LLAMACPP_URL', kind: 'openai', keyVar: 'LLAMACPP_API_KEY' }
})

export class LocalServerError extends Error {
  constructor (message) {
    super(message)
    this.name = 'LocalServerError'
  }
}

/** → { kind, baseUrl, apiKey }. For llamacpp, baseUrl ends in /v1 whether or not the variable does. */
export function localServer (name, env = process.env) {
  const server = LOCAL_SERVERS[name]
  if (!server) throw new LocalServerError(`Unknown local model server "${name}". Known: ${Object.keys(LOCAL_SERVERS).join(', ')}`)
  if (!env[server.urlVar]) throw new LocalServerError(`${name} needs ${server.urlVar} (see .env.example)`)
  const root = env[server.urlVar].replace(/\/+$/, '')
  return {
    kind: server.kind,
    baseUrl: name === 'llamacpp' ? `${root.replace(/\/v1$/, '')}/v1` : root,
    apiKey: env[server.keyVar] || null
  }
}

/** A chat provider for chat.js. LLAMACPP_MODEL overrides `model` for llama.cpp. */
export function localChatProvider (name, { model, maxTokens, timeoutMs }, env = process.env) {
  const chosen = name === 'llamacpp' ? env.LLAMACPP_MODEL || model : model
  return { name, ...localServer(name, env), model: chosen, maxTokens, remote: false, timeoutMs }
}
