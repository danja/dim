import { describe, it, expect } from 'vitest'
import { localServer, localChatProvider } from '../../../src/common/llm/local.js'
import { chat } from '../../../src/common/llm/chat.js'
import { summariseCommunity } from '../../../src/common/rag/summarise.js'

describe('localServer', () => {
  it('takes the llama.cpp URL with or without /v1, and an optional key', () => {
    for (const url of ['http://l:8080', 'http://l:8080/', 'http://l:8080/v1', 'http://l:8080/v1/']) {
      expect(localServer('llamacpp', { LLAMACPP_URL: url })).toEqual({ kind: 'openai', baseUrl: 'http://l:8080/v1', apiKey: null })
    }
    expect(localServer('llamacpp', { LLAMACPP_URL: 'http://l', LLAMACPP_API_KEY: 'k' }).apiKey).toBe('k')
    expect(localServer('ollama', { OLLAMA_URL: 'http://o:11434/' })).toEqual({ kind: 'ollama', baseUrl: 'http://o:11434', apiKey: null })
  })

  it('refuses an unknown server and a missing URL', () => {
    expect(() => localServer('nope', {})).toThrow(/Unknown/)
    expect(() => localServer('llamacpp', { OLLAMA_URL: 'http://o' })).toThrow(/LLAMACPP_URL/)
  })
})

describe('chat with a local provider', () => {
  const settings = { model: 'qwen2.5:3b', maxTokens: 50, timeoutMs: 1000 }

  it('asks llama.cpp without a key, with LLAMACPP_MODEL when set', async () => {
    let sent
    const fetchFn = async (url, init) => { sent = { url, init, body: JSON.parse(init.body) }; return { ok: true, json: async () => ({ choices: [{ message: { content: ' About synths. ' } }] }) } }
    const provider = localChatProvider('llamacpp', settings, { LLAMACPP_URL: 'http://l:8080', LLAMACPP_MODEL: 'gemma' })
    expect(provider).toMatchObject({ name: 'llamacpp', model: 'gemma', remote: false })
    expect(await summariseCommunity(['one', 'two'], provider, fetchFn)).toBe('About synths.')
    expect(sent.url).toBe('http://l:8080/v1/chat/completions')
    expect(sent.init.headers.Authorization).toBeUndefined()
    expect(sent.body).toMatchObject({ model: 'gemma', max_tokens: 50 })
    expect(sent.body.messages[0].content).toContain('1. one\n2. two')
  })

  it('sends the key when there is one, and gives null for a community when the model fails', async () => {
    let headers
    const fetchFn = async (url, init) => { headers = init.headers; return { ok: false, status: 500, headers: new Headers() } }
    const provider = localChatProvider('llamacpp', settings, { LLAMACPP_URL: 'http://l:8080', LLAMACPP_API_KEY: 'k' })
    expect((await chat(provider, [], fetchFn)).kind).toBe('transient')
    expect(headers.Authorization).toBe('Bearer k')
    expect(await summariseCommunity(['one'], provider, fetchFn)).toBeNull()
  })
})
