import { describe, it, expect, afterEach } from 'vitest'
import { createServer } from '../../src/server.js'
import Auth from '../../src/common/http/auth.js'
import { createAskFacet } from '../../src/ask/index.js'
import { createGraphData } from '../../src/ask/graph/graphData.js'
import { questionFor, renderGraphPage } from '../../src/ask/graph/page.js'

const DIM = 'http://purl.org/stuff/dim/'
const A = 'http://danny.ayers.name/entries/2024-12-20_postcraft'
const B = 'http://danny.ayers.name/entries/2025-08-09_watch'
const C = 'http://dannyayers.com/2004/03/23/banksys-site'
const SECRET = `${DIM}page/secret`
const SITES = [{ id: 'blog', label: 'danny.ayers.name', site: 'http://danny.ayers.name/', wayback: null }, { id: 'dannyayers', label: 'dannyayers.com', site: 'http://dannyayers.com/', wayback: '2010' }]
const LIMITS = { seeds: 8, perSeed: 4, links: 12, similar: 6, topic: 6, topicMembers: 30, minScore: 0.5, snippet: 100, waitMs: 100 }

const posts = {
  [A]: { label: 'Postcraft', text: `Postcraft\n\nMy site builder. See [Watch](https://danny.ayers.name/entries/2025-08-09_watch/) and [notes](${SECRET}).` },
  [B]: { label: 'Watch', text: 'Watch\n\nFile watching for **Postcraft**. #:graffiti' },
  [C]: { label: 'Banksy’s site', text: 'Banksy’s site\n\nOld post, before [Postcraft](/entries/2024-12-20_postcraft.html). #:graffiti' },
  [SECRET]: { label: 'Secret plans', text: 'Secret plans\n\nPRIVATE.' }
}
const registry = {
  async lookup (iri) { return posts[iri] ? { label: posts[iri].label, href: '/x', facet: iri === SECRET ? 'notes' : 'archive', facetLabel: 'Archive' } : null },
  async passage (iri) { return posts[iri] ? { text: posts[iri].text } : null },
  async documentsOf (id) { return id === 'archive' ? Object.entries(posts).filter(([iri]) => iri !== SECRET).map(([iri, p]) => ({ iri, text: p.text })) : [] },
  iriFromUrl (url) { const bare = url.replace(/^https?:/, 'http:').replace(/\/$/, ''); return posts[bare] ? bare : null },
  async find () { return [{ facet: 'archive', label: 'Archive', results: [{ iri: A, label: 'Postcraft', href: '/x' }, { iri: SECRET, label: 'Secret plans', href: '/s' }] }] }
}
// Everything is "similar" to everything, the secret included: the filter must drop it.
const related = {
  async related (iri) { return [A, B, C, SECRET].filter(x => x !== iri).map(x => ({ iri: x, score: 0.8 })) },
  async search () { return [] }
}
const topics = { async topicsOf (iri) { return iri === B ? [{ label: 'Publishing', members: [B, C, SECRET] }] : [] } }
const links = { async linksOfMany ([iri]) { return new Map([[iri, iri === A ? [{ iri: SECRET, kind: 'related' }] : []]]) } }

describe('public graph data', () => {
  const data = createGraphData({ registry, related, links, topics, sites: SITES, limits: LIMITS })

  it('opens a node with its links, similar items and topics, all public', async () => {
    const out = await data.expand(A)
    expect(out.node).toMatchObject({ iri: A, title: 'Postcraft', collection: { id: 'blog' }, date: '2024-12-20', url: 'https://danny.ayers.name/entries/2024-12-20_postcraft' })
    expect(out.node.snippet).toBe('My site builder. See Watch and notes.')
    expect(out.edges).toContainEqual({ from: A, to: B, kind: 'link' })
    expect(out.edges.find(e => e.to === C)).toMatchObject({ kind: 'similar' })
    const all = JSON.stringify(out)
    expect(all).not.toContain('Secret')
    expect(all).not.toContain(SECRET)
  })

  it('names the topic, and links a gone site to its archived copy', async () => {
    const out = await data.expand(B)
    expect(out.edges.find(e => e.to === C)).toMatchObject({ kind: 'similar' })
    const old = out.nodes.find(n => n.iri === C)
    expect(old.url).toBe('https://web.archive.org/web/2010/http://dannyayers.com/2004/03/23/banksys-site')
    expect(JSON.stringify(out)).not.toContain('PRIVATE')
  })

  it('finds links both ways, and shared tags', async () => {
    const watch = await data.expand(B)
    expect(watch.edges).toContainEqual({ from: B, to: A, kind: 'link' }) // A links to B: an inbound link
    const old = await createGraphData({ registry, sites: SITES, limits: LIMITS }).expand(C)
    // C's link is relative to dannyayers.com, so it isn't A; its tag is shared with B.
    expect(old.edges.find(e => e.to === B)).toMatchObject({ kind: 'topic', label: '#graffiti' })
  })

  it('refuses a private item outright', async () => {
    expect(await data.expand(SECRET)).toBeNull()
    expect(await data.node(SECRET)).toBeNull()
  })

  it('starts from search hits, public ones only', async () => {
    const graph = await data.start('postcraft', [])
    expect(graph.nodes.filter(n => n.seed).map(n => n.iri)).toEqual([A])
    expect(graph.nodes.length).toBeGreaterThan(1)
    expect(JSON.stringify(graph)).not.toContain('Secret')
  })
})

const servers = []
afterEach(() => { for (const s of servers.splice(0)) s.close() })
const listen = async server => {
  servers.push(server)
  await new Promise(resolve => server.listen(0, resolve))
  return server.address().port
}

describe('the written answer before the graph', () => {
  it('asks a question as it is, and a few words as "what have I written about"', () => {
    expect(questionFor('How did the jam jar seismometer work')).toBe('How did the jam jar seismometer work')
    expect(questionFor('seismometer ')).toBe('What have I written about seismometer?')
    expect(questionFor('postcraft?')).toBe('postcraft?')
  })

  it('comes before the graph for a search with results, and not otherwise', () => {
    const node = { iri: A, title: 'Postcraft', url: 'https://danny.ayers.name/x', seed: true }
    const page = renderGraphPage({ graph: { query: 'postcraft', nodes: [node], edges: [] } })
    expect(page).toContain('data-question="What have I written about postcraft?"')
    expect(page.indexOf('id="answer"')).toBeLessThan(page.indexOf('id="graph"'))
    expect(page).toContain(`href="../?q=${encodeURIComponent('What have I written about postcraft?')}"`)
    expect(renderGraphPage({ graph: { query: null, nodes: [node], edges: [] } })).not.toContain('id="answer"')
    expect(renderGraphPage({ graph: { query: 'zzz', nodes: [], edges: [] } })).not.toContain('id="answer"')
  })
})

describe('public graph routes', () => {
  async function app () {
    const archive = { id: 'archive', label: 'Archive', types: {}, routes () {}, find: async () => [{ iri: A, label: 'Postcraft', href: '/a' }], lookup: registry.lookup, passage: registry.passage, lookupUrl: url => registry.iriFromUrl(url) }
    const facets = [archive, createAskFacet({ providers: [], publicSites: SITES })]
    const port = await listen(createServer({ facets, defaultFacet: 'archive', services: { auth: new Auth({ token: 'test-token-0123456789abcdef', privateReads: true }), related } }))
    return `http://localhost:${port}`
  }

  it('serves the page, its data and its files without a login, with reads private', async () => {
    const base = await app()
    const moved = await fetch(`${base}/ask/public/graph?q=postcraft`, { redirect: 'manual' })
    expect(moved.headers.get('location')).toBe('/ask/public/graph/?q=postcraft')
    const page = await (await fetch(`${base}/ask/public/graph/?q=postcraft`)).text()
    expect(page).toContain('<script type="module" src="graph.js"></script>')
    expect(page).toContain('<script type="application/json" id="graph-data">')
    expect(page).toContain('href="https://danny.ayers.name/entries/2024-12-20_postcraft">Postcraft</a>')
    expect(page).toContain(`href="../?q=${encodeURIComponent('Tell me about "Postcraft"')}"`)
    expect(page).not.toMatch(/<script>|\son[a-z]+="/) // the CSP allows no inline script
    const node = await (await fetch(`${base}/ask/public/graph/node.json?iri=${encodeURIComponent(A)}`)).json()
    expect(node.node.title).toBe('Postcraft')
    expect((await fetch(`${base}/ask/public/graph/node.json?iri=${encodeURIComponent(SECRET)}`)).status).toBe(404)
    for (const [file, type] of [['graph.js', 'javascript'], ['layout.js', 'javascript'], ['pointers.js', 'javascript'], ['answer.js', 'javascript'], ['graph.css', 'css']]) {
      expect((await fetch(`${base}/ask/public/graph/${file}`)).headers.get('content-type')).toContain(type)
    }
    expect((await (await fetch(`${base}/ask/public/graph/graph.json?q=postcraft`)).json()).nodes.length).toBeGreaterThan(0)
  })

  it('prefills the public Ask from ?q=', async () => {
    const base = await app()
    const html = await (await fetch(`${base}/ask/public/?q=${encodeURIComponent('Tell me about "Postcraft"')}`)).text()
    expect(html).toContain('>Tell me about &quot;Postcraft&quot;</textarea>')
    expect(html).toContain('<a href="graph/">See it as a graph</a>')
  })
})
