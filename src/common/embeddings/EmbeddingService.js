import { createHash } from 'crypto'
import logger from 'loglevel'
import { EMBEDDING_CONFIG } from '../../../config/preferences.js'
import VectorOperations from '../vectors/VectorOperations.js'
import { localServer } from '../llm/local.js'
import { EmbeddingError } from './EmbeddingError.js'
import { OllamaEmbeddingProvider } from './OllamaEmbeddingProvider.js'
import { LlamaCppEmbeddingProvider } from './LlamaCppEmbeddingProvider.js'

export { EmbeddingError, OllamaEmbeddingProvider, LlamaCppEmbeddingProvider }

/**
 * Embedding generation. Adapted from plugin-universe EmbeddingService.
 * Facet-agnostic: callers compose the text (e.g. gnamgnam/BookmarkText.js)
 * and pass it to embed() or embedText().
 */

export function textHash (text) {
  return createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 16)
}

const PROVIDERS = { ollama: OllamaEmbeddingProvider, llamacpp: LlamaCppEmbeddingProvider }

export class EmbeddingService {
  constructor ({ provider, baseUrl, apiKey = null, model, dimension }) {
    const Provider = Object.hasOwn(PROVIDERS, provider) ? PROVIDERS[provider] : null
    if (!Provider) throw new EmbeddingError(`Unsupported embedding provider "${provider}". Known: ${Object.keys(PROVIDERS).join(', ')}.`)
    this.providerName = provider
    this.model = model
    this.dimension = dimension
    this.provider = new Provider({ baseUrl, apiKey, model, dimension })
  }

  /** EMBEDDING_PROVIDER (ollama | llamacpp) overrides embedding.provider; the server's URL is OLLAMA_URL or LLAMACPP_URL. */
  static fromConfig (config, env = process.env) {
    const { provider: configured, model, dimension } = config.get('embedding')
    const provider = env.EMBEDDING_PROVIDER || configured
    if (!Object.hasOwn(PROVIDERS, provider)) throw new EmbeddingError(`EMBEDDING_PROVIDER must be ${Object.keys(PROVIDERS).join(' | ')}, got ${JSON.stringify(provider)}`)
    const { baseUrl, apiKey } = localServer(provider, env)
    return new EmbeddingService({ provider, baseUrl, apiKey, model, dimension })
  }

  /** What to check when isAvailable() is false, for the tools' messages. */
  get unavailableHint () {
    return this.providerName === 'llamacpp'
      ? `llama.cpp is not reachable (LLAMACPP_URL), or serves no model or alias named ${this.model} (docs/llamacpp.md).`
      : `Ollama is not reachable (OLLAMA_URL), or ${this.model} is not pulled.`
  }

  async embed (text) {
    if (typeof text !== 'string' || text.trim() === '') {
      throw new EmbeddingError('Cannot embed empty text')
    }
    let lastError = null
    for (let attempt = 1; attempt <= EMBEDDING_CONFIG.maxRetries; attempt++) {
      try {
        const vector = await this.provider.embed(text)
        VectorOperations.validate(vector, this.dimension)
        return vector
      } catch (error) {
        lastError = error
        if (error.type === 'DIMENSION_ERROR') throw error
        logger.warn(`[embedding] attempt ${attempt} failed: ${error.message}`)
        if (attempt < EMBEDDING_CONFIG.maxRetries) {
          await new Promise(resolve => setTimeout(resolve, EMBEDDING_CONFIG.retryBackoffMs * attempt))
        }
      }
    }
    throw new EmbeddingError(
      `Embedding failed after ${EMBEDDING_CONFIG.maxRetries} attempts: ${lastError?.message}`,
      { cause: lastError }
    )
  }

  /**
   * Embed several texts at once; falls back to one at a time if the batch
   * endpoint fails (older Ollama). → vectors, in order
   */
  async embedBatch (texts) {
    if (!this.batchUnsupported) {
      try {
        const vectors = await this.provider.embedBatch(texts)
        for (const v of vectors) VectorOperations.validate(v, this.dimension)
        return vectors
      } catch (error) {
        if (error.type === 'DIMENSION_ERROR') throw error
        logger.warn(`[embedding] batch failed (${error.message}); embedding one at a time`)
        if (/HTTP 404/.test(error.message)) this.batchUnsupported = true
      }
    }
    const vectors = []
    for (const text of texts) vectors.push(await this.embed(text))
    return vectors
  }

  /** Embed composed text and return the vector with its bookkeeping. */
  async embedText (text) {
    const vector = await this.embed(text)
    return {
      vector,
      text,
      hash: textHash(text),
      model: this.model,
      dimension: this.dimension,
      embeddedAt: new Date().toISOString()
    }
  }

  async isAvailable () {
    return this.provider.isAvailable()
  }
}

export default EmbeddingService
