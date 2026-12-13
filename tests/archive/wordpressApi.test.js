import { describe, it, expect } from 'vitest'
import { fromApiPost, wordpressComPosts } from '../../src/archive/sources/wordpressApi.js'

const post = (n, extra = {}) => ({
  ID: n,
  title: `Post &amp; ${n}`,
  date: `2017-01-${String(n).padStart(2, '0')}T10:00:00+00:00`,
  modified: '2017-02-01T10:00:00+00:00',
  URL: `http://elfquake.wordpress.com/2017/01/${n}/post-${n}/`,
  content: `<p>Hello <strong>${n}</strong> <a href="https://x.org/">link</a></p>`,
  categories: { Hardware: { name: 'Hardware' }, Uncategorized: { name: 'Uncategorized' } },
  tags: { VLF: { name: 'VLF' } },
  type: 'post',
  status: 'publish',
  ...extra
})

describe('WordPress.com API posts', () => {
  it('turns a post into an Archive post', () => {
    expect(fromApiPost(post(3))).toEqual({
      iri: 'https://elfquake.wordpress.com/2017/01/3/post-3',
      title: 'Post & 3',
      created: '2017-01-03T10:00:00.000Z',
      modified: '2017-02-01T10:00:00.000Z',
      body: 'Hello **3** [link](https://x.org/)\n\n*Categories: Hardware. Tags: VLF*'
    })
    expect(fromApiPost(post(4, { status: 'draft' }))).toBeNull()
    expect(fromApiPost(post(5, { content: '' }))).toBeNull()
  })

  it('pages through posts, then pages, newest first', async () => {
    const asked = []
    const fetchFn = async url => {
      asked.push(url)
      const u = new URL(url)
      const type = u.searchParams.get('type')
      const page = Number(u.searchParams.get('page'))
      const posts = type === 'post'
        ? (page === 1 ? Array.from({ length: 100 }, (_, i) => post((i % 28) + 1, { ID: i })) : [post(29)])
        : [post(30, { type: 'page', URL: 'https://elfquake.wordpress.com/about/' })]
      return { ok: true, json: async () => ({ found: type === 'post' ? 101 : 1, posts }) }
    }
    const out = await wordpressComPosts('elfquake.wordpress.com', { fetch: fetchFn })
    expect(out).toHaveLength(102)
    expect(out[0].iri).toBe('https://elfquake.wordpress.com/about')
    expect(asked).toHaveLength(3)
    expect(asked[0]).toContain('/sites/elfquake.wordpress.com/posts/?type=post&number=100&page=1')
  })

  it('stops on an API error', async () => {
    await expect(wordpressComPosts('gone.wordpress.com', { fetch: async () => ({ ok: false, status: 404 }) })).rejects.toThrow(/HTTP 404/)
  })
})
