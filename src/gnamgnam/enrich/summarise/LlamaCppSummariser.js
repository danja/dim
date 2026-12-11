import { ENRICH_CONFIG } from '../../../../config/preferences.js'
import { localChatProvider } from '../../../common/llm/local.js'
import { RemoteSummariser } from './RemoteSummariser.js'

/**
 * Local LLM via llama.cpp's llama-server (LLAMACPP_URL, LLAMACPP_MODEL). The
 * same API as the remote providers, but nothing leaves the machine, so: no
 * key needed, no pacing between requests, and a longer timeout for a CPU.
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
      ...options
    })
  }

  get id () { return `llamacpp/${this.model}-${this.promptVersion}` }
}

export default LlamaCppSummariser
