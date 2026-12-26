import { describe, it, expect, afterEach } from 'vitest'
import { feedsOnPage } from '../../src/news/feedsOnPage.js'
import FeedInbox from '../../src/news/FeedInbox.js'
import { scanBookmarks, scanPlan } from '../../src/news/scanBookmarks.js'
import { Enricher } from '../../src/gnamgnam/enrich/Enricher.js'
import { createServer } from '../../src/server.js'
import Auth from '../../src/common/http/auth.js'
import { createNewsFacet } from '../../src/news/index.js'
import Poller from '../../src/news/Poller.js'
import { NEWS_CONFIG } from '../../config/preferences.js'
import { checkSuggestions } from '../../src/news/checkSuggestions.js'
import { inboxSection } from '../../src/news/api/inboxSection.js'
import ShapeValidator from '../../src/common/store/ShapeValidator.js'
import { memoryNews, fakeFetch, NEWS_NOW } from './memoryNews.js'

const B = 'http://purl.org/stuff/dim/bookmark/'
const page = links => `<!doctype html><html><head><title>A blog</title>${links}</head><body><p>Hello</p></body></html>`
const alt = (href, title = null, type = 'application/rss+xml') => `<link rel="alternate" type="${type}" href="${href}"${title ? ` title="${title}"` : ''}>`

describe('feeds on a page', () => {
  it('keeps the page\'s own feeds, not comment feeds, and skips GitHub', () => {
    const html = page(alt('/feed/', 'Synth Blog') + alt('/comments/feed/', 'Synth Blog » Comments Feed') + alt('/atom.xml', 'Atom', 'application/atom+xml'))
    expect(feedsOnPage(html, 'https://synth.example/2026/vco')).toEqual([
      { url: 'https://synth.example/feed/', title: 'Synth Blog' },
      { url: 'https://synth.example/atom.xml', title: 'Atom' }
    ])
    expect(feedsOnPage(page(alt('/me/repo/commits/main.atom', 'Recent Commits')), 'https://github.com/me/repo')).toEqual([])
    expect(feedsOnPage('<a href="/rss.xml">RSS</a>', 'https://plain.example/')).toEqual([{ url: 'https://plain.example/rss.xml', title: null }])
    expect(feedsOnPage(page(''), 'https://none.example/')).toEqual([])
  })

  it('sees through what WordPress puts on every post', () => {
    const json = 'application/json'
    const html = page(alt('/feed/', 'Synth &raquo; Feed') + alt('/feed/atom/', 'Atom', 'application/atom+xml') + alt('/2026/vco/feed/', 'VCO Kommentar-Feed') +
      alt('/wp-json/oembed/1.0/embed?url=x', 'oEmbed (JSON)', json) + alt('/wp-json/wp/v2/posts/9', 'JSON', json) + alt('/index.php?rest_route=/wp/v2/posts/9', 'JSON', json) +
      alt('https://public-api.wordpress.com/oembed/?format=json', null, json))
    expect(feedsOnPage(html, 'https://synth.example/2026/vco/')).toEqual([{ url: 'https://synth.example/feed/', title: 'Synth » Feed' }])
    expect(feedsOnPage(page(alt('/blog/feed/', 'Blog')), 'https://synth.example/blog')).toHaveLength(1)
    expect(feedsOnPage(page(alt('/feed.json', 'JSON Feed', json)), 'https://synth.example/')).toHaveLength(1)
  })
})

async function inboxOver () {
  const news = await memoryNews()
  const inbox = new FeedInbox({ client: news.client, news: news.store, now: () => new Date('2026-09-28T10:00:00Z') })
  return { ...news, inbox }
}

describe('the feed inbox', () => {
  it('suggests each feed once, with every bookmark it was on, never one already read or dismissed', async () => {
    const { inbox, store, updates } = await inboxOver()
    await store.addFeed({ url: 'https://read.example/feed', title: 'Read already' }, 'test')

    const first = await inbox.addFromPage({ html: page(alt('/feed/', 'Synth Blog') + alt('https://read.example/feed')), pageUrl: 'https://synth.example/a', source: `${B}a` })
    expect(first.found).toBe(2)
    expect(first.added.map(s => s.url)).toEqual(['https://synth.example/feed/'])
    expect(updates.at(-1)).toContain('<http://purl.org/stuff/dim/FeedSuggestion>')

    const again = await inbox.addFromPage({ html: page(alt('/feed/')), pageUrl: 'https://synth.example/b', source: `${B}b` })
    expect(again.added).toEqual([])
    const [s] = await inbox.list()
    expect(s).toMatchObject({ title: 'Synth Blog', foundOn: 'https://synth.example/a', sources: [`${B}a`, `${B}b`], status: 'new' })
    expect([...await inbox.knownHosts()].sort()).toEqual(['read.example', 'synth.example'])

    await inbox.dismiss([s])
    expect(await inbox.list()).toEqual([])
    expect((await inbox.addFromPage({ html: page(alt('/feed/')), pageUrl: 'https://synth.example/c' })).added).toEqual([])
    expect(await inbox.list({ status: 'dismissed' })).toHaveLength(1)
  })

  it('gives up on a bookmark whose fetch never settles, and carries on', async () => {
    const enricher = new Enricher({
      fetchers: [{ canHandle: () => true, fetch: url => url.includes('stuck') ? new Promise(() => {}) : Promise.resolve({ url, body: 'Plenty of words about synths here.', contentType: 'text/plain', httpStatus: 200 }) }],
      extractors: [{ canHandle: () => true, extract: async f => ({ text: f.body }) }],
      summarisers: [{ id: 'fake', summarise: async () => ({ summary: 'Synths.', model: 'fake' }) }],
      deadlineMs: 50
    })
    expect(await enricher.run({ iri: `${B}s`, graph: 'g', url: 'https://stuck.example/' })).toEqual({ status: 'failed', iri: `${B}s`, url: 'https://stuck.example/', error: 'timed out after 0s' })
    expect((await enricher.run({ iri: `${B}f`, graph: 'g', url: 'https://fine.example/' })).status).toBe('enriched')
  })

  it('is shown every page the enricher fetches', async () => {
    const seen = []
    const enricher = new Enricher({
      fetchers: [{ canHandle: () => true, fetch: async url => ({ url, body: page(alt('/feed/')), contentType: 'text/html', httpStatus: 200 }) }],
      extractors: [{ canHandle: () => true, extract: async () => ({ text: 'Hello there, a page about synths.', title: 'A blog' }) }],
      summarisers: [{ id: 'fake', summarise: async () => ({ summary: 'Synths.', model: 'fake' }) }],
      observers: [{ observe: async o => seen.push(o) }, { observe: async () => { throw new Error('boom') } }]
    })
    expect((await enricher.run({ iri: `${B}a`, graph: 'graph:facet/gnamgnam', url: 'https://synth.example/a' })).status).toBe('enriched')
    expect(seen).toHaveLength(1)
    expect(seen[0]).toMatchObject({ bookmarkIri: `${B}a`, url: 'https://synth.example/a', fetched: { contentType: 'text/html' } })

    const { inbox } = await inboxOver()
    await inbox.observer().observe(seen[0])
    await inbox.observer().observe({ ...seen[0], fetched: { ...seen[0].fetched, contentType: 'application/pdf' } })
    expect((await inbox.list()).map(s => s.url)).toEqual(['https://synth.example/feed/'])
  })
})

describe('scanning bookmarks for feeds', () => {
  const docs = [
    ...[1, 2, 3, 4].map(n => ({ iri: `${B}s${n}`, url: `https://synth.example/${n}`, contentType: 'text/html', linkStatus: 'ok' })),
    { iri: `${B}r1`, url: 'https://read.example/x', contentType: 'text/html', linkStatus: 'ok' },
    { iri: `${B}pdf`, url: 'https://papers.example/a.pdf', contentType: 'application/pdf', linkStatus: 'ok' },
    { iri: `${B}dead`, url: 'https://gone.example/', contentType: null, linkStatus: 'dead' },
    { iri: `${B}gh`, url: 'https://github.com/me/repo', contentType: 'text/html', linkStatus: 'ok' },
    { iri: `${B}q1`, url: 'https://quiet.example/1', contentType: null, linkStatus: 'unchecked' }
  ]
  const config = { ...NEWS_CONFIG, perHostIntervalMs: 0, scanPagesPerHost: 3 }

  it('plans a few pages per site, skipping known sites, non-pages and dead links', () => {
    const plan = scanPlan(docs, { state: new Map(), knownHosts: new Set(['read.example']), config })
    expect(plan.map(p => [p.host, p.docs.length])).toEqual([['synth.example', 3], ['quiet.example', 1]])
    const later = scanPlan(docs, { state: new Map([[`${B}s1`, { found: 0 }], [`${B}s2`, { found: 0 }]]), knownHosts: new Set(), config })
    expect(later.find(p => p.host === 'synth.example').docs.map(d => d.iri)).toEqual([`${B}s3`]) // one page left for this site
  })

  it('stops at a site\'s first page with a feed, remembers what it saw, and carries on later', async () => {
    const { inbox, store } = await inboxOver()
    await store.addFeed({ url: 'https://read.example/feed', title: 'Read', siteUrl: 'https://read.example/' }, 'test')
    const { impl, calls } = fakeFetch({
      'https://synth.example/1': { body: page(''), headers: { 'content-type': 'text/html' } },
      'https://synth.example/2': { body: page(alt('/feed/', 'Synth Blog')), headers: { 'content-type': 'text/html; charset=utf-8' } },
      'https://quiet.example/1': { status: 404 }
    })
    const state = new Map()
    const totals = await scanBookmarks({ docs, inbox, state, fetchImpl: impl, config, sleep: async () => {} })
    expect(totals).toEqual({ pages: 3, withFeeds: 1, added: 1, errors: 0 })
    expect(calls.map(c => c.url).sort()).toEqual(['https://quiet.example/1', 'https://synth.example/1', 'https://synth.example/2'])
    expect(state.get(`${B}s2`)).toMatchObject({ found: 1 })
    expect((await inbox.list())[0]).toMatchObject({ url: 'https://synth.example/feed/', sources: [`${B}s2`] })

    calls.length = 0
    expect(await scanBookmarks({ docs, inbox, state, fetchImpl: impl, config, sleep: async () => {} })).toMatchObject({ pages: 0 })
    expect(calls).toEqual([])
  })
})

describe('checking suggested feeds', () => {
  const rss = (...dates) => `<rss version="2.0"><channel><title>T</title>${dates.map((d, i) => `<item><title>Post ${i}</title><link>https://x.example/${i}</link>${d ? `<pubDate>${new Date(d).toUTCString()}</pubDate>` : ''}</item>`).join('')}</channel></rss>`

  it('notes the newest post or the error, sorts feeds into lists, and does each once', async () => {
    const { inbox, updates } = await inboxOver()
    for (const host of ['live', 'old', 'bare', 'html', 'gone', 'lost']) await inbox.addFromPage({ html: page(alt('/feed', `The ${host} one`)), pageUrl: `https://${host}.example/` })
    const { impl, calls } = fakeFetch({
      'https://live.example/feed': { body: rss('2020-01-01', '2026-09-01', '2031-01-01') }, // a date in the future is not a post
      'https://old.example/feed': { body: rss('2019-05-01') },
      'https://bare.example/feed': { body: rss(null) },
      'https://html.example/feed': { body: '<html><body>Parked domain</body></html>' },
      'https://gone.example/feed': { status: 404 }
    })
    const options = { inbox, fetchImpl: impl, sleep: async () => {}, now: () => NEWS_NOW }
    expect(await checkSuggestions(options)).toEqual({ checked: 6, active: 1, quiet: 1, undated: 1, failed: 3 })
    const byHost = Object.fromEntries((await inbox.list()).map(s => [new URL(s.url).hostname.split('.')[0], s]))
    expect(byHost.live).toMatchObject({ latest: '2026-09-01T00:00:00.000Z', error: null, status: 'new' })
    expect(byHost.gone.error).toBe('HTTP 404')
    expect(byHost.lost.error).toBe('ENOTFOUND')
    expect(updates.some(u => u.includes('latestPost') && u.includes('2026-09-01'))).toBe(true)
    calls.length = 0
    expect(await checkSuggestions(options)).toMatchObject({ checked: 0 })
    expect(calls).toEqual([])

    await inbox.addFromPage({ html: page(alt('/feed', 'New one')), pageUrl: 'https://new.example/' })
    const html = inboxSection(await inbox.list(), { canEdit: true, now: NEWS_NOW })
    const order = ['Posted in the last year (1)', 'The live one', 'Not checked yet (1)', 'Nothing for over a year (1)', 'No dates to go by (1)', 'Could not be read (3)'].map(t => html.indexOf(t))
    expect(order.every((n, i) => n > (order[i - 1] ?? -1))).toBe(true)
  })

  it('has shapes that accept both kinds of suggestion', async () => {
    const validator = await ShapeValidator.load()
    const date = d => `"${d}"^^<http://www.w3.org/2001/XMLSchema#dateTime>`
    const dim = 'http://purl.org/stuff/dim/'
    const feed = `<${dim}feed-suggestion/1>`
    const report = await validator.validateTriples([
      `${feed} <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> <${dim}FeedSuggestion> .`,
      `${feed} <${dim}suggestedFeed> <https://a.example/feed> .`,
      `${feed} <${dim}suggestionStatus> "new" .`,
      `${feed} <${dim}feedChecked> ${date('2026-09-26T12:00:00Z')} .`,
      `${feed} <${dim}latestPost> ${date('2026-09-01T00:00:00Z')} .`,
      `<${dim}suggestion/1> <${dim}linkDecision> "accepted" .`
    ])
    expect(report.conforms).toBe(true)
  })
})

const TOKEN = 'test-token-0123456789abcdef'
let servers = []
afterEach(async () => {
  for (const s of servers) await new Promise(resolve => s.close(resolve))
  servers = []
})

describe('the inbox on Manage feeds', () => {
  it('lists suggestions, subscribes to ticked ones (and reads them), and dismisses others', async () => {
    const { inbox, store } = await inboxOver()
    const { impl } = fakeFetch({})
    const poller = new Poller({ store, config: { ...NEWS_CONFIG, perHostIntervalMs: 0 }, fetchImpl: impl, now: () => NEWS_NOW, sleep: async () => {} })
    const server = createServer({ facets: [createNewsFacet({ store, poller, inbox })], defaultFacet: 'news', services: { auth: new Auth({ token: TOKEN }), repository: store.repository } })
    servers.push(server)
    await new Promise(resolve => server.listen(0, resolve))
    const base = `http://localhost:${server.address().port}`
    await inbox.addFromPage({ html: page(alt('/feed/', 'Synth Blog')), pageUrl: 'https://synth.example/a' })
    await inbox.addFromPage({ html: page(alt('/rss')), pageUrl: 'https://wood.example/b' })
    const [synth, wood] = [...await inbox.list()].sort((x, y) => x.url.localeCompare(y.url))

    const html = await (await fetch(`${base}/news/admin`, { headers: { Authorization: `Bearer ${TOKEN}` } })).text()
    expect(html).toContain('Found on your bookmarks (2)')
    expect(html).toContain(`name="suggestions" value="${synth.id}"`)
    expect(await (await fetch(`${base}/news/`)).text()).toContain('Manage feeds (0, 2 found)')

    const post = body => fetch(`${base}/news/admin`, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) }).then(r => r.json())
    expect((await post({ action: 'subscribe', suggestions: [synth.id] })).notice).toBe('Subscribed to 1 feed; reading them in the background.')
    expect((await store.feedList()).map(f => [f.url, f.title, f.siteUrl])).toEqual([['https://synth.example/feed/', 'Synth Blog', 'https://synth.example/']])
    expect((await post({ action: 'dismiss', suggestions: wood.id })).notice).toBe('Dismissed 1 suggestion.')
    expect(await inbox.list()).toEqual([])
    await poller.running
  })

  it('unsubscribes from the river, offers to undo, and does not suggest the feed again', async () => {
    const { inbox, store } = await inboxOver()
    const rss = '<rss version="2.0"><channel><title>Synth</title><item><title>A VCO</title><link>https://synth.example/vco</link><pubDate>Fri, 25 Sep 2026 10:00:00 +0000</pubDate></item></channel></rss>'
    const { impl } = fakeFetch({ 'https://synth.example/feed': { body: rss } })
    const poller = new Poller({ store, config: { ...NEWS_CONFIG, perHostIntervalMs: 0 }, fetchImpl: impl, now: () => NEWS_NOW, sleep: async () => {} })
    const auth = new Auth({ token: TOKEN, accounts: [{ id: 'helper', role: 'editor', token: 'helper-token-0123456789' }] })
    const server = createServer({ facets: [createNewsFacet({ store, poller, inbox, fetchImpl: impl })], defaultFacet: 'news', services: { auth, repository: store.repository } })
    servers.push(server)
    await new Promise(resolve => server.listen(0, resolve))
    const base = `http://localhost:${server.address().port}`
    const as = (token, accept = 'text/html') => ({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: accept })
    const river = (token = TOKEN, path = '/news/') => fetch(base + path, { headers: as(token) }).then(r => r.text())
    const post = (path, body, accept) => fetch(base + path, { method: 'POST', redirect: 'manual', headers: as(TOKEN, accept), body: JSON.stringify(body) })

    await post('/news/feeds', { url: 'https://synth.example/feed' }, 'application/json')
    const [feed] = await store.feedList()
    expect(await river()).toContain(`action="/news/feed/${feed.slug}/delete"`)
    expect(await river()).not.toContain('data-confirm="Unsubscribe from')
    expect(await river('helper-token-0123456789')).not.toContain('class="unsubscribe"')
    expect(await (await fetch(`${base}/news/`)).text()).not.toContain('class="unsubscribe"')
    await store.setFlags((await store.itemList()).items, { starred: true })
    expect(await river()).toContain('1 of them starred?')

    expect(await (await post(`/news/feed/${feed.slug}/delete`, {}, 'application/json')).json()).toEqual({ ok: true, deleted: 1, title: 'Synth', url: 'https://synth.example/feed', unread: 0 })
    expect((await inbox.addFromPage({ html: page(alt('/feed')), pageUrl: 'https://synth.example/vco' })).added).toEqual([])
    const [gone] = await inbox.list({ status: 'dismissed' })
    const back = await river(TOKEN, `/news/?unsubscribed=${gone.id}`)
    expect(back).toContain('Unsubscribed from Synth.')
    expect(back).toContain('name="url" value="https://synth.example/feed"')

    await post('/news/feeds', { url: gone.url }, 'application/json') // Undo
    expect(await store.feedList()).toHaveLength(1)
    expect(await inbox.list({ status: 'dismissed' })).toEqual([])
  })
})
