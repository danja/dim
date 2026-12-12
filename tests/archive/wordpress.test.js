import { describe, it, expect } from 'vitest'
import { fromWordpressPages } from '../../src/archive/sources/wordpress.js'
import { politely, captures } from '../../src/archive/sources/wayback.js'

const SITE = 'https://elfquake.wordpress.com/'

const single = `<html><body>
<article id="post-623" class="post-623 post type-post status-publish hentry category-radio category-uncategorized">
<header><h1 class="entry-title">Reading online VLF</h1></header>
<div class="entry-content">
  <p>Take periodic <a href="https://en.wikipedia.org/wiki/VLF">VLF</a> spectrograms&#8230;</p>
  <pre>vtcat -E30 @vlf15</pre>
  </div><div id="jp-post-flair" class="sharedaddy"><p>Like this:</p></div>
</div><!-- .entry-content -->
<footer class="entry-footer"><time class="entry-date published" datetime="2017-07-01T16:13:47+00:00">July 1</time>
<time class="updated" datetime="2017-07-02T13:48:59+00:00">July 2</time></footer>
</article></body></html>`

const listing = `<html><body>
<article class="post type-post hentry"><h2 class="entry-title"><a href="https://elfquake.wordpress.com/2016/12/31/notch-filter-issues/" rel="bookmark">Notch filter issues</a></h2>
<div class="entry-content"><p>The hum filter rings.</p></div>
<footer><time class="entry-date published" datetime="2016-12-31T10:00:00+00:00">Dec 31</time></footer></article>
<article class="post type-post hentry"><h2 class="entry-title"><a href="https://elfquake.wordpress.com/2017/07/01/reading-online-vlf/">Reading online VLF</a></h2>
<div class="entry-summary"><p>Take periodic…</p></div></article>
<article class="widget"><h2 class="entry-title">Not a post</h2><div class="entry-content"><p>x</p></div></article>
</body></html>`

describe('fromWordpressPages', () => {
  const posts = fromWordpressPages([
    { url: `${SITE}2016/12/`, html: listing },
    { url: `${SITE}2017/07/01/reading-online-vlf/`, html: single }
  ])

  it('takes posts from single pages and from listings, once each', () => {
    expect(posts.map(p => p.iri)).toEqual([
      `${SITE}2016/12/31/notch-filter-issues`,
      `${SITE}2017/07/01/reading-online-vlf`
    ])
  })

  it('keeps the fuller copy, its dates, and Markdown of the body alone', () => {
    const vlf = posts[1]
    expect(vlf.title).toBe('Reading online VLF')
    expect(vlf.created).toBe('2017-07-01T16:13:47.000Z')
    expect(vlf.modified).toBe('2017-07-02T13:48:59.000Z')
    expect(vlf.body).toContain('[VLF](https://en.wikipedia.org/wiki/VLF)')
    expect(vlf.body).toContain('vtcat -E30 @vlf15')
    expect(vlf.body).not.toContain('Like this')
    expect(vlf.body).toMatch(/Categories: radio\*$/)
  })

  it('reads a listing post\'s permalink from its title link', () => {
    expect(posts[0].title).toBe('Notch filter issues')
    expect(posts[0].body).toContain('The hum filter rings.')
  })
})

describe('the Wayback Machine', () => {
  const reply = (status, headers = {}) => ({ status, ok: status === 200, headers: new Map(Object.entries(headers)) })

  it('waits while it is busy, honouring Retry-After', async () => {
    const replies = [reply(429, { 'retry-after': '7' }), reply(503), reply(200)]
    const waited = []
    const res = await politely(async () => replies.shift(), { waits: [10, 20, 30], wait: async ms => waited.push(ms) })
    expect(res.status).toBe(200)
    expect(waited).toEqual([7000, 20])
  })

  it('gives up after its waits', async () => {
    const res = await politely(async () => reply(429), { waits: [1], wait: async () => {} })
    expect(res.status).toBe(429)
  })

  it('keeps one capture per page, the newest', async () => {
    const rows = [['original', 'timestamp'],
      ['http://elfquake.wordpress.com/about/', '20190823000000'],
      ['https://elfquake.wordpress.com/about', '20201030000000'],
      ['https://elfquake.wordpress.com/', '20171004000000']]
    const list = await captures('elfquake.wordpress.com', { fetch: async () => ({ ok: true, json: async () => rows }) })
    expect(list).toEqual([
      { url: 'https://elfquake.wordpress.com/about', timestamp: '20201030000000' },
      { url: 'https://elfquake.wordpress.com/', timestamp: '20171004000000' }
    ])
  })
})
