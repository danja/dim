import { describe, it, expect } from 'vitest'
import { callTool } from '../../src/mcp/tools.js'
import { cutText } from '../../src/mcp/cut.js'
import { contextText, searchText } from '../../src/mcp/compact.js'

describe('compact answers', () => {
  const result = (label, snippet) => ({ iri: 'http://x/1', label, href: '/wiki/page/a', facet: 'wiki', facetLabel: 'Wiki', snippet, score: 1 })
  const facets = [{ facet: 'wiki', label: 'Wiki', count: 4 }, { facet: 'news', label: 'News', count: 3 }]

  it('says how many matched, in the facet asked for', () => {
    const found = { results: [result('A', 'some\n words')], facets, semanticError: null }
    expect(searchText(found)).toBe('(best 1 of 7 found)\n\nA [wiki]\n/wiki/page/a\nsome words')
    expect(searchText(found, { facet: 'wiki' })).toContain('(best 1 of 4 found)')
  })

  it('drops a snippet the label already holds, and a passage\'s repeated title', () => {
    expect(searchText({ results: [result('https://a.example/b', 'a.example')], facets: [], semanticError: null })).toBe('https://a.example/b [wiki]\n/wiki/page/a')
    const item = { ...result('A'), text: 'A\n\nBody\n\nMore' }
    expect(contextText({ items: [item], communities: [], semanticError: null })).toBe('A [wiki]\n/wiki/page/a\nBody\n\nMore')
  })

  it('says so when search by meaning was down, or nothing matched', () => {
    expect(searchText({ results: [], facets: [], semanticError: 'no model' })).toBe('(Searched by words only: no model)\nNothing found.')
    expect(contextText({ items: [], communities: [], semanticError: null })).toBe('Nothing found.')
    expect(contextText({ items: [], communities: [{ summary: 'Owls.' }], semanticError: null })).toBe('Cluster summary: Owls.')
  })
})

describe('maxChars', () => {
  const answering = (body, status = 200) => async () => new Response(typeof body === 'string' ? body : JSON.stringify(body, null, 2), { status, headers: { 'content-type': 'text/plain' } })
  const ask = async (name, args, body, status) => {
    const r = await callTool({ fetch: answering(body, status), base: 'http://dim', authorization: 'x' }, name, args)
    return { isError: r.isError, text: r.content[0].text }
  }
  const items = Array.from({ length: 10 }, (_, i) => ({ iri: `http://x/${i}`, label: `Item ${i}`, href: `/wiki/page/${i}`, facet: 'wiki', snippet: 'words '.repeat(10), text: 'words '.repeat(10), score: 1 }))
  const search = { query: 'q', results: items, facets: [{ facet: 'wiki', label: 'Wiki', count: 12 }], semanticError: null }
  const context = { query: 'q', items, edges: [{ from: 'http://x/0', to: 'http://x/1' }, { from: 'http://x/0', to: 'http://x/9' }], communities: [], semanticError: null }

  it('stops at a heading, paragraph, line or word, says so, and never exceeds the size', () => {
    const end = (text) => cutText(text, 300).split('\n\n(cut: ')[0].slice(-9)
    const a = 'a'.repeat(220)
    expect(end(`${a} HEAD\n# next\n\n${'b '.repeat(200)}`)).toBe('aaaa HEAD')
    expect(end(`${a} PARA\n\n${'b'.repeat(400)}`)).toBe('aaaa PARA')
    expect(end(`${a} LINE\n${'b'.repeat(400)}`)).toBe('aaaa LINE')
    expect(end(`${a} WORD ${'b'.repeat(400)}`)).toBe('aaaa WORD')
    for (const text of ['x'.repeat(5000), 'word '.repeat(900), 'line\n'.repeat(900)]) {
      const out = cutText(text, 300)
      expect(out.length).toBeLessThanOrEqual(300)
      expect(out.length).toBeGreaterThan(200)
      expect(out).toMatch(new RegExp(`characters 0 to \\d+ of ${text.length}\\)$`))
    }
    expect(cutText('short', 300)).toBe('short')
  })

  it('reads on from a cut to the end, missing and repeating nothing', async () => {
    const page = Array.from({ length: 60 }, (_, i) => `# Part ${i}\n\nLine ${i} of the page.\n${'word '.repeat(i)}`).join('\n\n')
    const parts = []
    let from
    do {
      const { text } = await ask('dim_get', { path: '/x', maxChars: 900, ...(from === undefined ? {} : { from }) }, page)
      expect(text.length).toBeLessThanOrEqual(900)
      const next = text.match(/\n\n\(cut: .*read on with from (\d+)\)$/)
      parts.push(next ? text.slice(0, next.index) : text)
      from = next ? Number(next[1]) : undefined
    } while (from !== undefined && parts.length < 100)
    const words = (s) => s.split(/\s+/).filter(Boolean)
    expect(parts.length).toBeGreaterThan(5)
    expect(words(parts.join('\n'))).toEqual(words(page))
  })

  it('offers from only where it works, and refuses one that makes no sense', async () => {
    expect((await ask('dim_get', { path: '/x', from: 6 }, 'hello world')).text).toBe('world')
    expect((await ask('dim_get', { path: '/x', from: 0 }, '')).isError).toBeUndefined()
    for (const from of [11, -1, 1.5, '6']) expect((await ask('dim_get', { path: '/x', from }, 'hello world')).isError).toBe(true)
    const listed = (await ask('dim_endpoints', { maxChars: 300 }, '')).text
    expect(listed).toContain('(cut: ')
    expect(listed).not.toContain('read on')
  })

  it('keeps whole results in search and context, in either format', async () => {
    const text = (await ask('dim_search', { q: 'q', format: 'text', maxChars: 400 }, search)).text
    expect(text.length).toBeLessThanOrEqual(400)
    const kept = text.match(/\[wiki\]/g).length
    expect(kept).toBeGreaterThan(1)
    expect(text).toContain(`(best ${kept} of 12 found)`)
    expect(text.endsWith('words')).toBe(true)

    const json = (await ask('dim_context', { q: 'q', maxChars: 1500 }, context)).text
    expect(json.length).toBeLessThanOrEqual(1500)
    const parsed = JSON.parse(json)
    expect(parsed.items.length + parsed.omitted).toBe(10)
    expect(parsed.edges).toEqual([{ from: 'http://x/0', to: 'http://x/1' }])
    expect((await ask('dim_context', { q: 'q', format: 'text', maxChars: 400 }, context)).text).toMatch(/^\(best \d of 10 passages\)/)
  })

  it('refuses JSON that cannot fit, and a size that makes no sense', async () => {
    const tight = await ask('dim_search', { q: 'q', maxChars: 200 }, search)
    expect(tight).toMatchObject({ isError: true, text: expect.stringContaining('format text') })
    for (const maxChars of [0, 199, 300.5, '300']) expect((await ask('dim_get', { path: '/x', maxChars }, 'x')).isError).toBe(true)
  })

  it('cuts dim_get, leaves errors whole, and has no say over a write', async () => {
    const long = 'word '.repeat(400)
    expect((await ask('dim_get', { path: '/x', maxChars: 500 }, long)).text.length).toBeLessThanOrEqual(500)
    expect((await ask('dim_get', { path: '/x' }, long)).text).toBe(long)
    expect((await ask('dim_get', { path: '/x', maxChars: 500 }, long, 404)).text).toContain(long)
    expect((await ask('dim_write', { path: '/x', maxChars: 1 }, 'saved')).isError).toBeUndefined()
  })
})
