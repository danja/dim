import { ENRICH_CONFIG } from '../../../../config/preferences.js'
import logger from 'loglevel'
import { localChatProvider, llamacppModelReady } from '../../../common/llm/local.js'
import { RemoteSummariser } from './RemoteSummariser.js'

/**
 * Local LLM via llama.cpp's llama-server (LLAMACPP_URL, LLAMACPP_MODEL). The
 * same API as the remote providers, but nothing leaves the machine, so: no
 * key needed, no pacing between requests, and a longer timeout for a CPU.
 *
 * Asks first whether the model is loaded (llamacppModelReady). If it isn't,
 * summarise() returns null at once and the offline summarisers answer: a
 * request would make llama.cpp's router load the model back onto a GPU that
 * was freed on purpose, and wait minutes if that fails.
 */
export class LlamaCppSummariser extends RemoteSummariser {
  static fromEnv (env = process.env, options = {}) {
    const { baseUrl, apiKey, model } = localChatProvider('llamacpp', { model: ENRICH_CONFIG.model }, env)
    return new LlamaCppSummariser({
      name: 'llamacpp',
      baseUrl,
      apiKey,
      model,
      keyRequired: false,
      timeoutMs: ENRICH_CONFIG.llamacppTimeoutMs,
      requestIntervalMs: 0,
      maxRetries: ENRICH_CONFIG.llamacppMaxRetries,
      readyTimeoutMs: ENRICH_CONFIG.llamacppReadyTimeoutMs,
      readyCacheMs: ENRICH_CONFIG.llamacppReadyCacheMs,
      ...options
    })
  }

  constructor ({ readyTimeoutMs, readyCacheMs, now = () => Date.now(), ...rest } = {}) {
    super(rest)
    Object.assign(this, { readyTimeoutMs, readyCacheMs, now })
    this.readiness = null // { ready, reason, at }
  }

  async ready () {
    if (this.readiness && this.now() - this.readiness.at < this.readyCacheMs) return this.readiness
    const { ready, reason } = await llamacppModelReady({ baseUrl: this.baseUrl, apiKey: this.apiKey, model: this.model, fetchImpl: this.fetchImpl, timeoutMs: this.readyTimeoutMs })
    if (this.readiness?.ready !== ready) logger.info(`[enrich] ${this.id}: ${ready ? 'model available' : `skipped, ${reason}`}`)
    this.readiness = { ready, reason, at: this.now() }
    return this.readiness
  }

  async summarise (text, ctx = {}) {
    if (!text || !text.trim()) return null
    if (!(await this.ready()).ready) return null
    return super.summarise(text, ctx)
  }

  get id () { return `llamacpp/${this.model}-${this.promptVersion}` }
}

export default LlamaCppSummariser
