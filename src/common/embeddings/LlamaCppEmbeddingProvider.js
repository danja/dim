import { EMBEDDING_CONFIG } from '../../../config/preferences.js'
import { EmbeddingError } from './EmbeddingError.js'

/**
 * Embeddings from llama.cpp's llama-server (OpenAI-compatible /v1/embeddings).
 *
 * Unlike Ollama, llama-server refuses a text longer than the model's batch or
 * context instead of cutting it. Such a text is cut here and tried again, a
 * quarter shorter each time, until it fits.
 */
const TOO_LONG = /too large to process|exceed_context_size|exceeds? the (available |model'?s? )?(maximum )?context/i
const KEEP = 0.75
const SHORTEST = 200

class TooLongError extends EmbeddingError {}

export class LlamaCppEmbeddingProvider {
  constructor ({ baseUrl, apiKey = null, model, dimension }) {
    for (const [key, value] of Object.entries({ baseUrl, model, dimension })) {
      if (!value) throw new EmbeddingError(`LlamaCppEmbeddingProvider needs ${key}`)
    }
    this.baseUrl = baseUrl.replace(/\/$/, '')
    this.headers = apiKey ? { Authorization: `Bearer ${apiKey}` } : {}
    this.model = model
    this.dimension = dimension
  }

  async #request (texts) {
    const response = await fetch(`${this.baseUrl}/embeddings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...this.headers },
      body: JSON.stringify({ model: this.model, input: texts, encoding_format: 'float' }),
      signal: AbortSignal.timeout(EMBEDDING_CONFIG.requestTimeoutMs * texts.length)
    })
    if (!response.ok) {
      const detail = await response.text()
      const Kind = TOO_LONG.test(detail) ? TooLongError : EmbeddingError
      throw new Kind(`llama.cpp returned HTTP ${response.status}: ${detail}`)
    }
    const { data } = await response.json()
    if (!Array.isArray(data) || data.length !== texts.length || !data.every(d => Array.isArray(d.embedding))) {
      throw new EmbeddingError('llama.cpp response did not hold one embedding per text')
    }
    return [...data].sort((a, b) => a.index - b.index).map(d => d.embedding)
  }

  async embed (text) {
    let input = text
    for (;;) {
      try {
        return (await this.#request([input]))[0]
      } catch (error) {
        if (!(error instanceof TooLongError) || input.length <= SHORTEST) throw error
        input = input.slice(0, Math.floor(input.length * KEEP))
      }
    }
  }

  /** Several texts in one request → vectors, in order. One text too long fails the lot, so then each goes alone. */
  async embedBatch (texts) {
    try {
      return await this.#request(texts)
    } catch (error) {
      if (!(error instanceof TooLongError)) throw error
      const vectors = []
      for (const text of texts) vectors.push(await this.embed(text))
      return vectors
    }
  }

  /** Whether the server knows the model, by name or alias. A router lists models it has yet to load. */
  async isAvailable () {
    try {
      const response = await fetch(`${this.baseUrl}/models`, { headers: this.headers, signal: AbortSignal.timeout(5000) })
      if (!response.ok) return false
      const { data } = await response.json()
      return data.some(m => m.id === this.model || m.aliases?.includes(this.model))
    } catch {
      return false
    }
  }
}

export default LlamaCppEmbeddingProvider
