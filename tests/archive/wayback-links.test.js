import { describe, it, expect } from 'vitest'
import { renderPost, renderCollection } from '../../src/archive/api/pages.js'
import { linkFor, waybackUrl } from '../../src/common/links/wayback.js'

const GONE = { id: 'dannyayers', label: 'dannyayers.com', site: 'http://dannyayers.com/', wayback: '2010' }
const post = {
  iri: 'http://dannyayers.com/2004/08/01/elephants',
  title: 'Elephants',
  date: '2004-08-01',
  path: '2004/08/01/elephants',
  body: 'See [an older post](http://dannyayers.com/2003/01/02/old#c1), [the loaded one](http://dannyayers.com/2004/07/01/here), [W3C](https://www.w3.org/) and [home](/).'
}

describe('links to gone sites', () => {
  it('go to the Internet Archive copy nearest the given date', () => {
    const gone = [GONE]
    expect(waybackUrl('http://x.org/a', '2004-08-01')).toBe('https://web.archive.org/web/20040801/http://x.org/a')
    expect(linkFor('https://www.dannyayers.com/a', gone)).toBe('https://web.archive.org/web/2010/https://www.dannyayers.com/a')
    expect(linkFor('http://dannyayers.com/a', gone, '2005-02-03')).toBe('https://web.archive.org/web/20050203/http://dannyayers.com/a')
    expect(linkFor('https://www.w3.org/', gone)).toBe('https://www.w3.org/')
    expect(linkFor('/local', gone)).toBe('/local')
    expect(linkFor('http://danny.ayers.name/a', [{ site: 'http://danny.ayers.name/', wayback: null }])).toBe('http://danny.ayers.name/a')
  })

  it('are rewritten on an Archive post page, as of the post\'s date', () => {
    const here = new Map([['http://dannyayers.com/2004/07/01/here', '/archive/dannyayers/2004/07/01/here']])
    const html = renderPost({ post, collection: GONE, related: null, here, tabs: [], session: {} })
    expect(html).toContain('href="https://web.archive.org/web/20040801/http://dannyayers.com/2004/08/01/elephants">Where it was published (Internet Archive copy: the site is gone)')
    expect(html).toContain('href="https://web.archive.org/web/20040801/http://dannyayers.com/2003/01/02/old#c1"')
    expect(html).toContain('href="/archive/dannyayers/2004/07/01/here"') // loaded posts still open in DIM
    expect(html).toContain('href="https://www.w3.org/"')
    expect(html).toContain('href="https://web.archive.org/web/20040801/http://dannyayers.com/"') // a local link, on the gone site
    expect(html).not.toMatch(/href="http:\/\/dannyayers\.com/)
  })

  it('leave a live site alone, and mark a gone one on the collection page', () => {
    const live = renderPost({ post: { ...post, iri: 'http://danny.ayers.name/x', body: '' }, collection: { id: 'blog', label: 'Blog', site: 'http://danny.ayers.name/', wayback: null }, related: null, tabs: [], session: {} })
    expect(live).toContain('href="http://danny.ayers.name/x">Where it was published</a>')
    const page = renderCollection({ collection: GONE, total: 1, years: [], year: null, posts: [], tabs: [], session: {} })
    expect(page).toContain('href="https://web.archive.org/web/2010/http://dannyayers.com/">http://dannyayers.com/</a> (gone: Internet Archive copy)')
  })
})
