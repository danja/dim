import { describe, it, expect } from 'vitest'
import fs from 'fs'
import Poller from '../../src/news/Poller.js'
import { NEWS_CONFIG } from '../../config/preferences.js'
import { memoryNews, fakeFetch, NEWS_NOW } from './memoryNews.js'

const rss = fs.readFileSync(new URL('./fixtures/rss2.xml', import.meta.url), 'utf8')
const NOW = NEWS_NOW
const config = { ...NEWS_CONFIG, perHostIntervalMs: 0 }

async function setup (table) {
  const { store } = await memoryNews({ now: () => NOW })
  const { impl, calls } = fakeFetch(table)
  const poller = new Poller({ store, config, fetchImpl: impl, now: () => NOW, sleep: async () => {} })
  return { store, poller, calls }
}

describe('Poller', () => {
  it('stores new items, learns the title, then polls conditionally', async () => {
    let etagSeen = null
    const { store, poller, calls } = await setup({
      'https://example.org/feed/': init => {
        etagSeen = init.headers['If-None-Match'] ?? null
        return etagSeen === '"v1"' ? { status: 304 } : { body: rss, headers: { etag: '"v1"', 'content-type': 'application/rss+xml' } }
      }
    })
    const feed = await store.addFeed({ url: 'https://example.org/feed/', title: 'https://example.org/feed/' }, 'test')
    expect(await poller.pollFeed(feed)).toEqual({ status: 'ok', fresh: 3 })
    expect(feed).toMatchObject({ title: 'Synth & Wood', siteUrl: 'https://example.org/', format: 'rss', etag: '"v1"', failures: 0, status: 'ok' })
    // Undated items count as new; the dated one (4 days old) too: within 14 days.
    expect((await store.itemList()).items).toHaveLength(3)

    expect(await poller.pollFeed(feed)).toEqual({ status: 'not-modified', fresh: 0 })
    expect(etagSeen).toBe('"v1"')
    expect(calls[1].headers['User-Agent']).toMatch(/^dim-news/)
  })

  it('fills in dates earlier polls could not read, on a refetch that skips the conditional GET', async () => {
    const bst = rss.replace('Tue, 22 Sep 2026 10:00:00 +0000', 'Tue, 22 Sep 2026 11:00:00 BST')
    let version = 'old'
    const sent = []
    const { store, poller } = await setup({
      'https://e.org/f': init => {
        sent.push(init.headers['If-None-Match'] ?? null)
        return init.headers['If-None-Match'] === '"v1"' ? { status: 304 } : { body: version === 'old' ? rss.replace(/<pubDate>.*<\/pubDate>/, '') : bst, headers: { etag: '"v1"' } }
      }
    })
    const feed = await store.addFeed({ url: 'https://e.org/f', title: 'E' }, 'test')
    await poller.pollFeed(feed)
    const vco = () => store.itemList({ view: 'all' }).then(r => r.items.find(i => i.guid === 'post-123'))
    expect((await vco()).published).toBeNull()
    version = 'new'
    expect(await poller.pollFeed(feed)).toMatchObject({ status: 'not-modified' })
    expect(await poller.pollDue({ force: true, refetch: true })).toMatchObject({ ok: 1, fresh: 0 })
    expect(sent).toEqual([null, '"v1"', null])
    expect((await vco()).published).toBe('2026-09-22T10:00:00.000Z') // BST is +0100
  })

  const undated = stamp => rss.replace(/<pubDate>.*<\/pubDate>/g, '').replace(/<lastBuildDate>.*<\/lastBuildDate>/g, '').replace('<channel>', `<channel><lastBuildDate>${stamp}</lastBuildDate>`)
  const dates = async store => (await store.itemList({ view: 'all' })).items.map(i => i.published)

  it("dates a new feed's undated posts by the feed itself, unless that is only the time of asking", async () => {
    const { store, poller } = await setup({
      'https://e.org/old': { body: undated('Sat, 19 Mar 2005 14:01:43 GMT') },
      'https://e.org/now': { body: undated('Sat, 26 Sep 2026 11:59:00 GMT') }
    })
    await poller.pollFeed(await store.addFeed({ url: 'https://e.org/old', title: 'Old' }, 'test'))
    expect((await dates(store)).filter(d => d === '2005-03-19T14:01:43.000Z').length).toBeGreaterThan(1)
    expect((await store.itemList()).items).toEqual([]) // so old that they start as read
    await poller.pollFeed(await store.addFeed({ url: 'https://e.org/now', title: 'Now' }, 'test'))
    expect((await dates(store)).filter(d => d === null).length).toBeGreaterThan(1)
  })

  it('keeps a post that turns up later as new, even if the feed never updates its own date', async () => {
    const body = undated('Sat, 19 Mar 2005 14:01:43 GMT')
    let version = body.replace('post-123', 'post-first')
    const { store, poller } = await setup({ 'https://e.org/f': () => ({ body: version }) })
    const feed = await store.addFeed({ url: 'https://e.org/f', title: 'E' }, 'test')
    await poller.pollFeed(feed)
    version = body
    expect(await poller.pollFeed(feed)).toMatchObject({ fresh: 1 })
    expect((await store.itemList()).items).toMatchObject([{ guid: 'post-123', published: null }])
  })

  it('treats a date more than a day ahead as no date', async () => {
    const future = rss.replace('Tue, 22 Sep 2026 10:00:00 +0000', 'Tue, 22 Sep 2027 10:00:00 +0000')
    const { store, poller } = await setup({ 'https://e.org/f': { body: future } })
    await poller.pollFeed(await store.addFeed({ url: 'https://e.org/f', title: 'E' }, 'test'))
    expect((await store.itemList({ view: 'all' })).items.find(i => i.guid === 'post-123').published).toBeNull()
  })

  it('starts old items as read on the first poll', async () => {
    const old = rss.replace('Tue, 22 Sep 2026', 'Tue, 01 Sep 2026')
    const { store, poller } = await setup({ 'https://e.org/f': { body: old } })
    const feed = await store.addFeed({ url: 'https://e.org/f', title: 'E' }, 'test')
    await poller.pollFeed(feed)
    const { items } = await store.itemList({ view: 'unread' })
    expect(items.map(i => i.title)).not.toContain('Building a VCO')
    expect(items).toHaveLength(2)
  })

  it('backs off after failures, stops on 410, records refusals', async () => {
    const { store, poller } = await setup({
      'https://a.org/404': { status: 404 },
      'https://a.org/gone': { status: 410 },
      'https://a.org/html': { body: '<html><body>hi</body></html>' },
      'https://a.org/busy': { status: 503, headers: { 'retry-after': '86400' } }
    })
    const add = url => store.addFeed({ url, title: url }, 'test')
    const refused = await add('https://a.org/404')
    expect(await poller.pollFeed(refused)).toMatchObject({ status: 'refused', error: 'HTTP 404' })
    await poller.pollFeed(refused)
    expect(refused.failures).toBe(2)
    expect(refused.nextPoll).toBe(new Date(NOW.getTime() + 4 * 3600000).toISOString())

    const gone = await add('https://a.org/gone')
    await poller.pollFeed(gone)
    expect(gone).toMatchObject({ status: 'gone', nextPoll: null })
    expect(poller.isDue(gone)).toBe(false)

    expect(await poller.pollFeed(await add('https://a.org/html'))).toMatchObject({ status: 'error', error: 'An HTML page, not a feed' })
    const busy = await add('https://a.org/busy')
    await poller.pollFeed(busy)
    expect(busy.nextPoll).toBe(new Date(NOW.getTime() + 86400000).toISOString())
    expect(await poller.pollFeed(await add('https://nowhere.example/feed'))).toMatchObject({ status: 'error', error: 'request failed: ENOTFOUND' })
  })

  it('polls only due feeds, one run at a time', async () => {
    const { store, poller } = await setup({ 'https://a.org/1': { body: rss }, 'https://b.org/2': { body: rss } })
    await store.addFeed({ url: 'https://a.org/1', title: 'A' }, 'test')
    await store.addFeed({ url: 'https://b.org/2', title: 'B' }, 'test')
    const first = poller.pollDue()
    expect(poller.pollDue()).toBe(first)
    expect(await first).toMatchObject({ polled: 2, ok: 2, fresh: 6 })
    expect(await poller.pollDue()).toMatchObject({ polled: 0 })
    expect(await poller.pollDue({ force: true })).toMatchObject({ polled: 2, fresh: 0 })
  })

  it('records a failure to store items, so the feed backs off', async () => {
    const { store, poller } = await setup({ 'https://e.org/f': { body: rss } })
    const feed = await store.addFeed({ url: 'https://e.org/f', title: 'E' }, 'test')
    store.addItems = async () => { throw new Error('store down') }
    expect(await poller.pollFeed(feed)).toMatchObject({ status: 'error', error: 'storing items failed: store down' })
    expect(feed.failures).toBe(1)
    expect(poller.isDue(feed)).toBe(false)
  })

  it('sets failing feeds aside, skips them even on --all, and returns one that works when tried', async () => {
    let up = false
    const { store, poller } = await setup({
      'https://a.org/flaky': () => up ? { body: rss } : { status: 500 },
      'https://a.org/404': { status: 404 },
      'https://a.org/ok': { body: rss }
    })
    const flaky = await store.addFeed({ url: 'https://a.org/flaky', title: 'Flaky' }, 'test')
    const refused = await store.addFeed({ url: 'https://a.org/404', title: 'Refused' }, 'test')
    const ok = await store.addFeed({ url: 'https://a.org/ok', title: 'OK' }, 'test')
    expect(await poller.pollFeed(refused)).toMatchObject({ status: 'refused', parked: true }) // at once
    expect(await poller.pollFeed(flaky)).not.toHaveProperty('parked')
    await poller.pollFeed(flaky)
    expect(await poller.pollFeed(flaky)).toMatchObject({ status: 'error', parked: true }) // the third in a row
    expect([flaky.parked, refused.parked, ok.parked]).toEqual([true, true, false])

    const polled = []
    await poller.pollDue({ force: true, onResult: f => polled.push(f.title) })
    expect(polled).toEqual(['OK'])
    polled.length = 0
    await poller.pollDue({ feeds: [flaky, refused], onResult: f => polled.push(f.title) }) // named: tried
    expect(polled.sort()).toEqual(['Flaky', 'Refused'])
    expect(flaky.parked).toBe(true)

    up = true
    expect(await poller.pollFeed(flaky)).toMatchObject({ status: 'ok' })
    expect(flaky).toMatchObject({ parked: false, failures: 0 })

    // Set aside by hand: stays aside if a retry fails; returning it starts afresh.
    await store.setParked(ok, true)
    expect(poller.isDue(ok)).toBe(false)
    await store.setParked(refused, false)
    expect(refused).toMatchObject({ parked: false, failures: 0, nextPoll: null })
    expect(poller.isDue(refused)).toBe(true)
  })

  it('leaves nothing behind for a feed unsubscribed from while it is being read', async () => {
    const table = { 'https://b.org/f': { body: rss } }
    const { store, ...made } = await setup(table)
    const feed = await store.addFeed({ url: 'https://a.org/f', title: 'A' }, 'test')
    table[feed.url] = () => { store.feeds.delete(feed.slug); return { body: rss } } // unsubscribed while the request is out
    expect(await made.poller.pollFeed(feed)).toEqual({ status: 'removed', fresh: 0 })
    const b = await store.addFeed({ url: 'https://b.org/f', title: 'B' }, 'test')
    await store.deleteFeed(b, 'test')
    made.calls.length = 0
    expect(await made.poller.pollDue({ feeds: [b] })).toMatchObject({ polled: 0 }) // still queued from before
    expect(made.calls).toEqual([])
    expect((await store.itemList({ view: 'all' })).items).toEqual([])
  })

  it('stores a few old posts of a new feed, never again once pruned, and asks a quiet feed daily', async () => {
    const posts = years => `<rss version="2.0"><channel><title>Q</title>${years.map(y => `<item><title>In ${y}</title><link>https://q.org/${y}</link><pubDate>Tue, 01 Jan ${y} 10:00:00 +0000</pubDate></item>`).join('')}</channel></rss>`
    const { store, poller } = await setup({ 'https://q.org/f': { body: posts([2010, 2011, 2012, 2013, 2014, 2015, 2016]) } })
    const feed = await store.addFeed({ url: 'https://q.org/f', title: 'Q' }, 'test')
    expect(await poller.pollFeed(feed)).toEqual({ status: 'ok', fresh: 5 })
    const { items } = await store.itemList({ view: 'all' })
    expect(items.map(i => i.title)).toEqual(['In 2016', 'In 2015', 'In 2014', 'In 2013', 'In 2012'])
    expect(items.every(i => i.read)).toBe(true)
    expect(feed.nextPoll).toBe(new Date(NOW.getTime() + 24 * 3600000).toISOString())
    store.items.clear() // pruned after retentionDays
    expect(await poller.pollFeed(feed)).toEqual({ status: 'ok', fresh: 0 })
  })
})
