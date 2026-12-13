import http from 'http'
import { describe, it, expect, afterEach } from 'vitest'
import { createServer } from '../../src/server.js'
import Auth from '../../src/common/http/auth.js'
import { createAskFacet } from '../../src/ask/index.js'
import { oneAtATime } from '../../src/ask/api/publicRoutes.js'
import { publicFilter, publicSites, publicLink, PUBLIC_VOICE } from '../../src/ask/publicVoice.js'
import { renderPublicAsk } from '../../src/ask/publicPage.js'

const TOKEN = 'test-token-0123456789abcdef'
const DIM = 'http://purl.org/stuff/dim/'
const POST = 'http://danny.ayers.name/entries/2024-12-20_postcraft'

// The Archive holds a public post; the notes facet a private page that matches too.
const archive = {
  id: 'archive',
  label: 'Archive',
  types: {},
  routes () {},
  async find () { return [{ iri: POST, label: 'Postcraft', href: '/archive/blog/entries/2024-12-20_postcraft' }] },
  async lookup (iri) { return iri === POST ? { label: 'Postcraft', href: '/archive/blog/x', type: 'post' } : null },
  async passage (iri) { return iri === POST ? { text: 'Postcraft is a static site builder made with Transmissions.' } : null }
}
const notes = {
  id: 'notes',
  label: 'Notes',
  types: { page: '/notes/' },
  routes () {},
  async find () { return [{ iri: `${DIM}page/secret`, label: 'Secret plans', href: '/notes/secret' }] },
  async lookup (iri) { return iri.endsWith('/secret') ? { label: 'Secret plans', href: '/notes/secret', type: 'page' } : null },
  async passage (iri) { return iri.endsWith('/secret') ? { text: 'PRIVATE: the bank details are 1234.' } : null }
}

const servers = []
afterEach(() => { for (const s of servers.splice(0)) s.close() })
const listen = async server => {
  servers.push(server)
  await new Promise(resolve => server.listen(0, resolve))
  return server.address().port
}

async function app ({ remote = false, privateReads = true } = {}) {
  const seen = []
  const model = http.createServer((req, res) => {
    let raw = ''
    req.on('data', c => { raw += c })
    req.on('end', () => {
      seen.push(JSON.parse(raw))
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify({ message: { content: 'Ok, Postcraft builds this blog [1]. See [the code](/archive/blog/x).' } }))
    })
  })
  const port = await listen(model)
  const provider = { name: 'ollama', kind: 'ollama', baseUrl: `http://localhost:${port}`, model: 'qwen', maxTokens: 100, remote }
  const facets = [notes, archive, createAskFacet({ providers: [provider], publicSites: [{ site: 'http://danny.ayers.name/', wayback: null }] })]
  const base = `http://localhost:${await listen(createServer({ facets, defaultFacet: 'notes', services: { auth: new Auth({ token: TOKEN, privateReads }) } }))}`
  return { base, seen }
}

const ask = (base, q, accept = 'application/json') => fetch(`${base}/ask/public/`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: accept }, body: JSON.stringify({ q }) })

describe('public Ask', () => {
  it('answers without a login, even when reads are private, from public material only', async () => {
    const { base, seen } = await app()
    const res = await ask(base, 'What is Postcraft?')
    expect(res.status).toBe(200)
    const out = await res.json()
    expect(out.answer).toContain('Postcraft builds this blog')
    expect(out.sources).toEqual([{ n: 1, title: 'Postcraft', url: 'https://danny.ayers.name/entries/2024-12-20_postcraft', iri: 'http://danny.ayers.name/entries/2024-12-20_postcraft' }])
    const sent = JSON.stringify(seen[0])
    expect(sent).toContain('static site builder')
    expect(sent).not.toContain('PRIVATE')
    expect(sent).not.toContain('Secret plans')
    expect(seen[0].messages[0].content).toBe(PUBLIC_VOICE)
    expect(seen[0].messages).toHaveLength(2) // no history
    // The owner's Ask is still closed.
    expect((await fetch(`${base}/ask`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: '{"q":"x"}' })).status).toBe(401)
  })

  it('serves a standalone page that works without JS', async () => {
    const { base } = await app()
    const moved = await fetch(`${base}/ask/public`, { redirect: 'manual' })
    expect(moved.status).toBe(301)
    expect(moved.headers.get('location')).toBe('/ask/public/')
    const page = await (await fetch(`${base}/ask/public/`)).text()
    expect(page).toContain('<form method="post" action="./">')
    expect(page).toContain('href="style.css"')
    expect(page).not.toContain('/login')
    expect(page).toContain('<a href="https://github.com/danja/dim">DIM</a>')
    const css = await fetch(`${base}/ask/public/style.css`)
    expect(css.headers.get('content-type')).toContain('text/css')

    const html = await (await fetch(`${base}/ask/public/`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'q=What+is+Postcraft%3F' })).text()
    expect(html).toContain('<a class="cite" href="#src-1-1">[1]</a>')
    expect(html).toContain('href="https://danny.ayers.name/entries/2024-12-20_postcraft"')
    // DIM's own paths are unlinked: they mean nothing on another site.
    expect(html).not.toContain('href="/archive')
    expect(html).toContain('What is Postcraft?')
  })

  it('never sends a visitor\'s question to a hosted model', async () => {
    const { base, seen } = await app({ remote: true })
    const out = await (await ask(base, 'What is Postcraft?')).json()
    expect(out.error).toMatch(/No model/)
    expect(seen).toHaveLength(0)
  })

  it('refuses an empty question', async () => {
    const { base } = await app()
    expect((await ask(base, '  ')).status).toBe(400)
  })
})

describe('public scope', () => {
  it('matches the public sites by prefix, http or https', () => {
    const allow = publicFilter(['http://danny.ayers.name/', 'https://github.com/danja/elfquake/'])
    expect(allow('https://danny.ayers.name/entries/x')).toBe(true)
    expect(allow('http://github.com/danja/elfquake/blob/main/README.md')).toBe(true)
    expect(allow('https://github.com/danja/journal/README.md')).toBe(false)
    expect(allow(`${DIM}bookmark/x`)).toBe(false)
    expect(allow('https://github.com/danja/elfquake/blob/main/docs/danify.md')).toBe(false) // excluded: a style guide
    expect(publicLink('http://danny.ayers.name/a')).toBe('https://danny.ayers.name/a')
    expect(publicLink('http://dannyayers.com/2004/x', [{ site: 'http://dannyayers.com/', wayback: '2010' }])).toBe('https://web.archive.org/web/2010/http://dannyayers.com/2004/x')
  })

  it('takes the sites from the Archive config, and refuses an unknown collection', () => {
    expect(publicSites([{ id: 'blog', site: 'http://danny.ayers.name/' }, { id: 'old', site: 'http://dannyayers.com/', wayback: '2010' }], ['blog', 'old'])).toEqual([{ id: 'blog', label: 'blog', site: 'http://danny.ayers.name/', wayback: null }, { id: 'old', label: 'old', site: 'http://dannyayers.com/', wayback: '2010' }])
    expect(() => publicSites([], ['blog'])).toThrow(/blog/)
  })

  it('runs one question at a time, and turns away the overflow', async () => {
    const queue = oneAtATime(1)
    let release
    const first = queue(() => new Promise(resolve => { release = resolve }))
    await Promise.resolve()
    const second = queue(async () => 'second')
    expect(queue(async () => 'third')).toBeNull()
    release('first')
    expect(await first).toBe('first')
    expect(await second).toBe('second')
  })

  it('renders an error without the answer block', () => {
    const html = renderPublicAsk({ result: { question: 'q?', error: 'Busy.' } })
    expect(html).toContain('role="alert"')
    expect(html).toContain('>q?</textarea>')
  })
})
