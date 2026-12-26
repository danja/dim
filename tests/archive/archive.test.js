import { describe, it, expect, afterEach } from 'vitest'
import { BlogArchive, postsFromRows } from '../../src/archive/BlogArchive.js'
import { createArchiveFacet, contentWords, singular } from '../../src/archive/index.js'
import { createGnamgnamFacet } from '../../src/gnamgnam/index.js'
import { createServer } from '../../src/server.js'
import Auth from '../../src/common/http/auth.js'
import { callTool } from '../../src/mcp/tools.js'
import QueryService from '../../src/common/store/QueryService.js'

const SITE = 'http://danny.ayers.name/'
const row = (slug, extra = {}) => ({ post: `${SITE}journal/${slug}`, headline: `Post ${slug}`, created: `${slug}T10:00:00.000Z`, modified: `${slug}T11:00:00.000Z`, slug, relative: 'journal', body: `Text of ${slug} about Fuseki.`, ...extra })

function archive (rows, { fail = null, clock = { t: 0 }, id = 'blog', site = SITE, label = 'danny.ayers.name' } = {}) {
  const calls = []
  const client = { async select (q) { calls.push(q); if (fail) throw new Error(fail); return rows } }
  const blog = new BlogArchive({ id, client, graph: 'http://danny.ayers.name', site, label, cacheMinutes: 10, now: () => clock.t })
  return { blog, calls, clock }
}

describe('blog archive', () => {
  it('reads one post per IRI, newest first, from the query rows', () => {
    const posts = postsFromRows([
      row('2024-05-30'),
      row('2024-07-01'),
      // Loaded twice: the earliest created, latest modified and longest body win.
      row('2024-05-30', { created: '2024-05-31T00:00:00Z', modified: '2024-06-02T00:00:00Z', body: 'Longer text of the same post about Fuseki.' }),
      row('bad', { created: 'undefined', modified: '' }),
      { post: `${SITE}2005/07/22/cats-don%e2%80%99t-link`, headline: 'Cats', created: '2005-07-22T10:00:00Z' },
      { post: `${SITE}x/has space`, headline: 'Bad path' },
      { post: 'http://elsewhere.org/x', headline: 'Not ours' }
    ], { site: SITE })
    expect(posts.map(p => p.path)).toEqual(['journal/2024-07-01', 'journal/2024-05-30', '2005/07/22/cats-don%e2%80%99t-link', 'journal/bad'])
    expect(posts[1]).toMatchObject({ created: '2024-05-30T10:00:00.000Z', modified: '2024-06-02T00:00:00.000Z', body: 'Longer text of the same post about Fuseki.', date: '2024-05-30', folder: 'journal' })
    expect(posts[3].date).toBeNull()
    // The date comes from the file name, not the file's time (a fresh clone's).
    expect(postsFromRows([row('2024-05-30_fuseki-time', { created: '2026-12-12T09:00:00Z' }), row('adhd', { created: '2025-03-01T09:00:00Z' })], { site: SITE }).map(p => p.date)).toEqual(['2025-03-01', '2024-05-30'])
  })

  it('uses a query from sparql/queries with the graph filled in', () => {
    expect(new QueryService().get('archive/blog-posts', { graph: '<http://danny.ayers.name>' })).toMatch('GRAPH <http://danny.ayers.name>')
  })

  it('holds the posts for cacheMinutes, and survives a store it cannot reach', async () => {
    const { blog, calls, clock } = archive([row('2024-05-30')])
    await blog.posts()
    await blog.posts()
    expect(calls.length).toBe(1)
    clock.t = 11 * 60000
    await blog.posts()
    expect(calls.length).toBe(2)
    const down = archive([], { fail: 'HTTP 404' }).blog
    expect(await down.posts()).toEqual([])
    expect(down.error).toBe('HTTP 404')
    expect(await createArchiveFacet({ collections: [down] }).health()).toEqual({ status: 'ok', posts: 0, collections: { blog: { posts: 0, error: 'HTTP 404' } } })
  })
})

describe('archive facet', () => {
  const { blog } = archive([row('2024-05-30'), row('2024-07-01', { headline: 'Fuseki time', body: 'Setting up the store.' })])
  const old = archive([{ post: 'http://dannyayers.com/2004/08/01/elephants', headline: 'Elephants', created: '2004-08-01T19:36:21Z', body: 'On Fuseki-like stores, 2004.' }], { id: 'dannyayers', site: 'http://dannyayers.com/', label: 'dannyayers.com' }).blog
  const facet = createArchiveFacet({ collections: [blog, old] })

  it('finds posts, title matches first', async () => {
    const hits = await facet.find('fuseki')
    expect(hits.map(h => h.label)).toEqual(['Fuseki time', 'Post 2024-05-30', 'Elephants'])
    expect(hits[2].href).toBe('/archive/dannyayers/2004/08/01/elephants')
    expect(hits[0].href).toBe('/archive/blog/journal/2024-07-01')
  })

  it('reads a question by its content words', async () => {
    expect((await facet.find('What do you know about the elephants?')).map(h => h.label)).toEqual(['Elephants'])
    expect(contentWords(['why', 'did', 'you', 'build', 'postcraft'])).toEqual(['build', 'postcraft'])
    expect(contentWords(['have', 'you', 'written', 'about', 'modular', 'synths', 'class'])).toEqual(['modular', 'synths', 'class'])
    expect(singular('synths')).toBe('synth')
    expect(singular('class')).toBe('class')
    // Three content words: two are enough (no post says trying); more in the title ranks first.
    expect((await facet.find('fuseki store trying'))[0].label).toBe('Fuseki time')
  })

  it('ranks the exact word above its singular', async () => {
    const pair = archive([
      { post: `${SITE}one`, headline: 'Transmission', created: '2026-01-02T00:00:00Z', body: 'A transmission workstation.' },
      { post: `${SITE}two`, headline: 'Pipelines', created: '2025-01-01T00:00:00Z', body: 'Transmissions runs pipelines.' }
    ]).blog
    const hits = await createArchiveFacet({ collections: [pair] }).find('What is Transmissions?')
    expect(hits.map(h => h.label)).toEqual(['Pipelines', 'Transmission'])
    expect((await createArchiveFacet({ collections: [pair] }).find('workstations')).map(h => h.label)).toEqual(['Transmission'])
  })

  it('offers documents, passages, lookups and the day', async () => {
    expect((await facet.documents()).length).toBe(3)
    expect(await facet.lookup('http://dannyayers.com/2004/08/01/elephants')).toMatchObject({ href: '/archive/dannyayers/2004/08/01/elephants' })
    expect((await facet.passage(`${SITE}journal/2024-05-30`)).text).toMatch('Post 2024-05-30')
    expect(await facet.lookup(`${SITE}journal/2024-05-30`)).toMatchObject({ label: 'Post 2024-05-30', href: '/archive/blog/journal/2024-05-30' })
    // Synchronous, as the registry expects; an unknown URL is null, not a Promise.
    expect(facet.lookupUrl('https://danny.ayers.name/journal/2024-05-30.html')).toBe(`${SITE}journal/2024-05-30`)
    expect(facet.lookupUrl('https://elsewhere.org/x')).toBeNull()
    expect(await facet.aboutDomain('danny.ayers.name')).toEqual([{ label: '2 posts in the archive (danny.ayers.name)', href: '/archive/blog/', kind: 'archive' }])
    const day = await facet.day({ from: new Date('2024-07-01T00:00:00Z'), to: new Date('2024-07-02T00:00:00Z') })
    expect(day.map(d => d.label)).toEqual(['Wrote “Fuseki time” (danny.ayers.name)'])
  })
})

describe('archive pages', () => {
  let servers = []
  afterEach(async () => {
    for (const s of servers) await new Promise(resolve => s.close(resolve))
    servers = []
  })
  async function listen (blog) {
    const search = { documents: new Map(), index: { size: 0 }, async facets () { return {} } }
    const server = createServer({ facets: [createGnamgnamFacet({ search }), createArchiveFacet({ collections: [blog] })], defaultFacet: 'archive', services: { auth: new Auth({ token: 'test-token-0123456789abcdef' }), links: null } })
    servers.push(server)
    await new Promise(resolve => server.listen(0, resolve))
    return `http://localhost:${server.address().port}`
  }

  it('lists collections, a year of posts, and shows one, linking to the site', async () => {
    const base = await listen(archive([row('2024-05-30', { body: 'See [the about page](/about) and <b>raw</b>.' }), row('2023-01-02')]).blog)
    const index = await (await fetch(`${base}/archive/`)).text()
    expect(index).toMatch('<a href="/archive/blog/">danny.ayers.name</a>')
    expect(index).toMatch('2 posts · 2023–2024')
    const years = await (await fetch(`${base}/archive/blog/`)).text()
    expect(years).toMatch('<strong aria-current="page">2024 <small>(1)</small></strong>')
    expect(years).toMatch('href="/archive/blog/?year=2023"')
    expect(await (await fetch(`${base}/archive/blog/?year=2023`)).text()).toMatch('<h2>2023</h2>')
    const post = await (await fetch(`${base}/archive/blog/journal/2024-05-30`)).text()
    expect(post).toMatch('<h1>Post 2024-05-30</h1>')
    expect(post).toMatch('href="http://danny.ayers.name/about"')
    expect(post).toMatch('&lt;b&gt;raw')
    expect(post).toMatch(`href="${SITE}journal/2024-05-30">Where it was published`)
    expect(await (await fetch(`${base}/archive/blog/journal/2024-05-30.md`)).text()).toMatch('[the about page]')
    expect((await fetch(`${base}/archive/blog/journal/nope`)).status).toBe(404)
    const json = await (await fetch(`${base}/archive/blog/.json?year=2024`)).json()
    expect(json.posts.map(p => p.path)).toEqual(['journal/2024-05-30'])
    expect(json.posts[0].body).toBeUndefined()
    expect((await fetch(`${base}/archive/nope/`)).status).toBe(404)
  })

  it('reads as Markdown through dim_get, cut at a heading, and as JSON on request', async () => {
    const body = `First.\n\n${'word '.repeat(150)}\n\n## Later\n\n${'more '.repeat(200)}end`
    // A repository's page has a path that itself ends in .md.
    const base = await listen(archive([row('2024-05-30', { body }), row('2024-06-01.md', { headline: 'Notes', body: 'Text.' })]).blog)
    const get = async (args) => (await callTool({ fetch, base, authorization: 'Bearer test-token-0123456789abcdef' }, 'dim_get', args)).content[0].text
    const path = '/archive/blog/journal/2024-05-30'
    expect(await get({ path })).toBe(`# Post 2024-05-30\n\nDate: 2024-05-30\n\n${body}`)
    expect(await get({ path, maxChars: 950 })).toMatch(/word\n\n\(cut: /)
    expect(await get({ path: '/archive/blog/journal/2024-06-01.md' })).toMatch(/^# Notes\n\nDate: 2024-06-01\n\nText\.$/)
    expect(JSON.parse(await get({ path: `${path}.json` }))).toMatchObject({ iri: `${SITE}journal/2024-05-30`, body })
    expect(JSON.parse(await get({ path: '/archive/blog/.json' })).posts).toHaveLength(2)
    // Asked the way everything else asks, it is JSON as before.
    const json = await fetch(`${base}${path}`, { headers: { accept: 'application/json, text/markdown;q=0.9' } })
    expect(await json.json()).toMatchObject({ body })
  })

  it('says when the blog store cannot be read', async () => {
    const base = await listen(archive([], { fail: 'connect ECONNREFUSED' }).blog)
    expect(await (await fetch(`${base}/archive/`)).text()).toMatch("This collection's store can't be read: connect ECONNREFUSED")
  })
})

describe('lookupUrl before the first read', () => {
  it('answers null at once and reads in the background', async () => {
    const { blog } = archive([row('2024-05-30')])
    const facet = createArchiveFacet({ collections: [blog] })
    expect(facet.lookupUrl(`${SITE}journal/2024-05-30`)).toBeNull()
    await blog.refreshing
    expect(facet.lookupUrl(`${SITE}journal/2024-05-30`)).toBe(`${SITE}journal/2024-05-30`)
  })

  it('the registry takes only a string from a facet', async () => {
    const { default: FacetRegistry } = await import('../../src/common/facets/FacetRegistry.js')
    const registry = new FacetRegistry([
      { id: 'a', label: 'A', routes () {}, lookupUrl: async () => 'http://purl.org/stuff/dim/post/x' },
      { id: 'b', label: 'B', routes () {}, lookupUrl: url => url.endsWith('/b') ? 'http://purl.org/stuff/dim/post/b' : null }
    ])
    expect(registry.iriFromUrl('https://x.org/b')).toBe('http://purl.org/stuff/dim/post/b')
    expect(registry.iriFromUrl('https://x.org/other')).toBeNull()
  })
})
