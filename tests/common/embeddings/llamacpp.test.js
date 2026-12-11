import http from 'http'
import { describe, it, expect, afterEach } from 'vitest'
import { EmbeddingService } from '../../../src/common/embeddings/EmbeddingService.js'

const config = { get: () => ({ provider: 'ollama', model: 'nomic-embed-text:v1.5', dimension: 2 }) }
const LIMIT = 1000
let server

/** A stand-in llama-server: refuses texts over LIMIT characters, in the real server's words. */
async function start ({ models = [{ id: 'nomic-embed', aliases: ['nomic-embed-text:v1.5'] }] } = {}) {
  const calls = []
  server = http.createServer(async (req, res) => {
    let raw = ''
    for await (const chunk of req) raw += chunk
    const json = (code, body) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)) }
    if (req.url === '/v1/models') return json(200, { data: models })
    if (req.url !== '/v1/embeddings') return json(404, {})
    const { model, input } = JSON.parse(raw)
    calls.push({ model, lengths: input.map(t => t.length), auth: req.headers.authorization })
    if (input.some(t => t.length > LIMIT)) return json(500, { error: { code: 500, message: 'input (5002 tokens) is too large to process. increase the physical batch size (current batch size: 2048)', type: 'server_error' } })
    // Out of order, to check that index is respected.
    return json(200, { data: input.map((t, index) => ({ index, embedding: [t.length, 1] })).reverse() })
  })
  await new Promise(resolve => server.listen(0, resolve))
  const env = { EMBEDDING_PROVIDER: 'llamacpp', LLAMACPP_URL: `http://127.0.0.1:${server.address().port}` }
  return { calls, env, service: EmbeddingService.fromConfig(config, env) }
}

afterEach(() => { server?.close(); server = null })

describe('embeddings from llama.cpp', () => {
  it('embeds one text and several, in order, without a key', async () => {
    const { service, calls } = await start()
    expect(await service.embed('abc')).toEqual([3, 1])
    expect(await service.embedBatch(['a', 'bb', 'ccc'])).toEqual([[1, 1], [2, 1], [3, 1]])
    expect(calls.map(c => c.lengths)).toEqual([[3], [1, 2, 3]])
    expect(calls[0]).toMatchObject({ model: 'nomic-embed-text:v1.5', auth: undefined })
  })

  it('sends LLAMACPP_API_KEY when set', async () => {
    const { env, calls } = await start()
    await EmbeddingService.fromConfig(config, { ...env, LLAMACPP_API_KEY: 'k' }).embed('abc')
    expect(calls[0].auth).toBe('Bearer k')
  })

  it('cuts a text the server finds too long, leaving the others in the batch whole', async () => {
    const { service, calls } = await start()
    expect(await service.embed('x'.repeat(1500))).toEqual([843, 1])
    expect(calls.map(c => c.lengths[0])).toEqual([1500, 1125, 843])
    expect(await service.embedBatch(['ok', 'x'.repeat(1200)])).toEqual([[2, 1], [900, 1]])
  })

  it('is available when the model is served by name or alias', async () => {
    expect(await (await start()).service.isAvailable()).toBe(true)
    server.close()
    expect(await (await start({ models: [{ id: 'other' }] })).service.isAvailable()).toBe(false)
  })
})

describe('choosing the embedding server', () => {
  it('uses the configured one unless EMBEDDING_PROVIDER says otherwise, and needs only its URL', () => {
    expect(EmbeddingService.fromConfig(config, { OLLAMA_URL: 'http://o' }).providerName).toBe('ollama')
    expect(EmbeddingService.fromConfig(config, { EMBEDDING_PROVIDER: 'llamacpp', LLAMACPP_URL: 'http://l' }).providerName).toBe('llamacpp')
    expect(() => EmbeddingService.fromConfig(config, {})).toThrow(/OLLAMA_URL/)
    expect(() => EmbeddingService.fromConfig(config, { EMBEDDING_PROVIDER: 'llamacpp', OLLAMA_URL: 'http://o' })).toThrow(/LLAMACPP_URL/)
    expect(() => EmbeddingService.fromConfig(config, { EMBEDDING_PROVIDER: 'nope' })).toThrow(/ollama \| llamacpp/)
  })
})
