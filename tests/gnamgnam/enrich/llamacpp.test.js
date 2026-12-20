import { describe, it, expect } from 'vitest'
import { LlamaCppSummariser } from '../../../src/gnamgnam/enrich/summarise/LlamaCppSummariser.js'
import { defaultSummarisers } from '../../../src/gnamgnam/enrich/registry.js'

const ENV = { LLAMACPP_URL: 'http://localhost:8080' }

describe('LlamaCppSummariser', () => {
  it('summarises through llama-server with no key and no pacing', async () => {
    const calls = []
    const sleeps = []
    const fetchImpl = async (url, init) => {
      calls.push({ url, init })
      return new Response(JSON.stringify({ choices: [{ message: { content: 'SUMMARY: A drum tool.\nKEY TERMS: drums' } }] }))
    }
    const s = LlamaCppSummariser.fromEnv(ENV, { fetchImpl, sleep: async ms => { sleeps.push(ms) } })
    const out = await s.summarise('A tool for drums.', { url: 'https://x.example/', linkText: 'X' })
    await s.summarise('Another tool for drums.')
    const chat = calls.filter(c => c.url.endsWith('/chat/completions'))
    expect(calls[0].url).toBe('http://localhost:8080/v1/models')
    expect(chat[0].url).toBe('http://localhost:8080/v1/chat/completions')
    expect(chat[0].init.headers.Authorization).toBeUndefined()
    expect(sleeps).toEqual([])
    expect(out).toMatchObject({ summary: 'A drum tool.', model: 'llamacpp/qwen2.5:3b-summary-v1' })
  })

  it('is a choice of summariser, and needs LLAMACPP_URL', () => {
    expect(defaultSummarisers('llamacpp', { env: ENV }).map(s => s.id)[0]).toBe('llamacpp/qwen2.5:3b-summary-v1')
    expect(defaultSummarisers('llamacpp', { env: { ...ENV, LLAMACPP_MODEL: 'gemma' }, llmOnly: true }).map(s => s.id)).toEqual(['llamacpp/gemma-summary-v1'])
    expect(() => defaultSummarisers('llamacpp', { env: {} })).toThrow(/LLAMACPP_URL/)
  })

  describe('only when the model is loaded', () => {
    const REPLY = { choices: [{ message: { content: 'SUMMARY: A drum tool.\nKEY TERMS: drums' } }] }
    const server = (state, calls) => async (url) => {
      calls.push(url)
      if (url.endsWith('/models')) {
        if (state === 'down') throw new TypeError('fetch failed')
        return new Response(JSON.stringify({ data: [{ id: 'qwen4', status: { value: state } }] }))
      }
      return new Response(JSON.stringify(REPLY))
    }
    const make = (state, calls, now = () => 0) =>
      LlamaCppSummariser.fromEnv({ ...ENV, LLAMACPP_MODEL: 'qwen4' }, { fetchImpl: server(state, calls), sleep: async () => {}, now })

    it('summarises when the router lists the model as loaded', async () => {
      const calls = []
      expect((await make('loaded', calls).summarise('A tool for drums.'))?.summary).toBe('A drum tool.')
      expect(calls).toEqual(['http://localhost:8080/v1/models', 'http://localhost:8080/v1/chat/completions'])
    })

    it('skips at once, sending no request that would load it, when it is unloaded', async () => {
      const calls = []
      const s = make('unloaded', calls)
      expect(await s.summarise('A tool for drums.')).toBeNull()
      expect(await s.summarise('Another tool.')).toBeNull()
      expect(calls).toEqual(['http://localhost:8080/v1/models'], 'asked once, within the cache time')
    })

    it('skips when the server cannot be reached', async () => {
      const calls = []
      expect(await make('down', calls).summarise('A tool for drums.')).toBeNull()
      expect(calls.filter(u => u.endsWith('/chat/completions'))).toEqual([])
    })

    it('asks again once the cached answer is old', async () => {
      const calls = []
      let t = 0
      const s = make('unloaded', calls, () => t)
      await s.summarise('A tool for drums.')
      t = 60000
      await s.summarise('A tool for drums.')
      expect(calls.filter(u => u.endsWith('/models'))).toHaveLength(2)
    })
  })
})
