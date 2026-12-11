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
    expect(calls[0].url).toBe('http://localhost:8080/v1/chat/completions')
    expect(calls[0].init.headers.Authorization).toBeUndefined()
    expect(sleeps).toEqual([])
    expect(out).toMatchObject({ summary: 'A drum tool.', model: 'llamacpp/qwen2.5:3b-summary-v1' })
  })

  it('is a choice of summariser, and needs LLAMACPP_URL', () => {
    expect(defaultSummarisers('llamacpp', { env: ENV }).map(s => s.id)[0]).toBe('llamacpp/qwen2.5:3b-summary-v1')
    expect(defaultSummarisers('llamacpp', { env: { ...ENV, LLAMACPP_MODEL: 'gemma' }, llmOnly: true }).map(s => s.id)).toEqual(['llamacpp/gemma-summary-v1'])
    expect(() => defaultSummarisers('llamacpp', { env: {} })).toThrow(/LLAMACPP_URL/)
  })
})
