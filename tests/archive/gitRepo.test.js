import { describe, it, expect } from 'vitest'
import { fromMarkdownFiles, absoluteLink } from '../../src/archive/sources/gitDocs.js'
import { pythonOutline, historyPost } from '../../src/archive/sources/gitRepoMap.js'
import { renderPost } from '../../src/archive/api/pages.js'

const SITE = 'https://github.com/danja/elfquake/'
const opts = { site: SITE, branch: 'main' }

describe('repository docs', () => {
  it('makes relative links absolute, and leaves the rest', () => {
    expect(absoluteLink('findings-log.md#112', 'docs/next-actions.md', opts)).toBe(`${SITE}blob/main/docs/findings-log.md#112`)
    expect(absoluteLink('../README.md', 'docs/a.md', opts)).toBe(`${SITE}blob/main/README.md`)
    expect(absoluteLink('images/map.png', 'docs/a.md', opts)).toBe(`${SITE}blob/main/docs/images/map.png`)
    expect(absoluteLink('/scripts/run.sh', 'docs/a.md', opts)).toBe(`${SITE}blob/main/scripts/run.sh`)
    for (const keep of ['https://x.org/a', '#section', 'mailto:a@b.c', '../../outside.md']) expect(absoluteLink(keep, 'docs/a.md', opts)).toBe(keep)
  })

  it('takes the title from the first heading, the date from front matter, the file name or git', () => {
    const posts = fromMarkdownFiles([
      { path: 'docs/next-actions.md', text: '# Next Actions\n\nSee [the log](findings-log.md).', created: '2026-03-01T10:00:00.000Z', modified: '2026-08-27T10:00:00.000Z' },
      { path: 'docs/blog/posts/2026-08-22-astro.md', text: '---\ndate: 2026-08-21\ncategories:\n  - Data\n---\n\n# The astronomical channel\n\nText.', created: '2026-09-01T00:00:00.000Z' },
      { path: 'docs/2026-07-15_progress.md', text: 'No heading here.' },
      { path: 'docs/empty.md', text: '  ' }
    ], opts)
    expect(posts.map(p => [p.title, p.created?.slice(0, 10)])).toEqual([
      ['The astronomical channel', '2026-08-21'],
      ['2026 07 15 progress', '2026-07-15'],
      ['Next Actions', '2026-03-01']
    ])
    expect(posts[2].body).toBe(`See [the log](${SITE}blob/main/docs/findings-log.md).`)
    expect(posts[2].modified).toBe('2026-08-27T10:00:00.000Z')
  })
})

describe('repository map', () => {
  it('outlines a Python file by its docstrings, public names only', () => {
    const outline = pythonOutline('"""Sandpile simulation."""\n\nimport numpy\n\n\ndef relax(grid):\n    """Topple until stable.\n\n    More."""\n\n\nclass Pile:\n    pass\n\n\ndef _private():\n    """Hidden."""\n')
    expect(outline).toEqual({ doc: 'Sandpile simulation.', items: [{ kind: 'function', name: 'relax', doc: 'Topple until stable.' }, { kind: 'class', name: 'Pile', doc: null }] })
  })

  it('groups the history by month, newest first', () => {
    const p = historyPost([{ date: '2026-10-07', subject: 'today' }, { date: '2026-08-22', subject: 'fix *stars*' }, { date: '2026-08-20', subject: 'space weather' }], { iri: `${SITE}commits/main`, title: 'History' })
    expect(p.body).toBe('## 2026-10 (1)\n\n- 2026-10-07 today\n\n## 2026-08 (2)\n\n- 2026-08-22 fix \\*stars\\*\n- 2026-08-20 space weather')
    expect([p.created, p.modified]).toEqual(['2026-08-20T00:00:00.000Z', '2026-10-07T00:00:00.000Z'])
  })
})

describe('a post page', () => {
  it('sends links to other posts of the collection to their pages here', () => {
    const post = { iri: `${SITE}blob/main/docs/a.md`, title: 'A', body: `[log](${SITE}blob/main/docs/findings-log.md#112) and [elsewhere](https://x.org/)`, date: '2026-08-01', collection: 'elfquake', path: 'blob/main/docs/a.md' }
    const here = new Map([[`${SITE}blob/main/docs/findings-log.md`, '/archive/elfquake/blob/main/docs/findings-log.md']])
    const html = renderPost({ post, collection: { id: 'elfquake', label: 'ELFQuake', site: SITE }, related: null, here, tabs: [], session: {} })
    expect(html).toMatch('href="/archive/elfquake/blob/main/docs/findings-log.md">log</a>')
    expect(html).toMatch('href="https://x.org/">elsewhere</a>')
  })
})

describe('a post whose path ends in .md', () => {
  it('is served as its page; .md.md is its Markdown', async () => {
    const { createServer } = await import('../../src/server.js')
    const { default: Auth } = await import('../../src/common/http/auth.js')
    const { default: BlogArchive } = await import('../../src/archive/BlogArchive.js')
    const { createArchiveFacet } = await import('../../src/archive/index.js')
    const rows = [{ post: `${SITE}blob/main/docs/next-actions.md`, headline: 'Next Actions', created: '2026-03-01T00:00:00Z', body: 'What *next*.' }]
    const eq = new BlogArchive({ id: 'elfquake', client: { async select () { return rows } }, graph: 'graph:source/elfquake', site: SITE, label: 'ELFQuake', cacheMinutes: 10 })
    const server = createServer({ facets: [createArchiveFacet({ collections: [eq] })], defaultFacet: 'archive', services: { auth: new Auth({ token: 'test-token-0123456789abcdef' }) } })
    await new Promise(resolve => server.listen(0, resolve))
    const base = `http://localhost:${server.address().port}/archive/elfquake/blob/main/docs/next-actions`
    try {
      const page = await fetch(`${base}.md`)
      expect(page.status).toBe(200)
      expect(await page.text()).toMatch('<h1>Next Actions</h1>')
      expect(await (await fetch(`${base}.md.md`)).text()).toBe('What *next*.')
      expect((await (await fetch(`${base}.md.json`)).json()).title).toBe('Next Actions')
    } finally { server.close() }
  })
})

describe('a Postcraft site', async () => {
  const { postcraftIri } = await import('../../src/archive/sources/postcraft.js')
  const { fromMarkdownFiles } = await import('../../src/archive/sources/gitDocs.js')
  const site = 'https://elfquake.org/'
  const published = new Set(['sandquake'])
  const iriOf = p => postcraftIri(p, { site, published })

  it('keeps a built page\'s published address, else its source path', () => {
    expect(iriOf('articles/sandquake.md')).toBe('https://elfquake.org/home/entries/sandquake.html')
    expect(iriOf('todo/next-steps.md')).toBe('https://elfquake.org/todo/next-steps')
  })

  it('addresses pages and their links the same way', () => {
    const [post] = fromMarkdownFiles([{ path: 'todo/next-steps.md', text: '# Next\n\nSee [the model](../articles/sandquake.md).' }], { site, iriOf })
    expect(post.iri).toBe('https://elfquake.org/todo/next-steps')
    expect(post.body).toBe('See [the model](https://elfquake.org/home/entries/sandquake.html).')
  })
})

describe('awkward file names', async () => {
  const { fromMarkdownFiles } = await import('../../src/archive/sources/gitDocs.js')
  it('percent-encodes a path once, in the address and in links', () => {
    const [post] = fromMarkdownFiles([{ path: 'docs/handover-doc (1).md', text: '# H\n\nSee [x](other%20doc.md) and [y](my notes.md).' }], { site: 'https://github.com/danja/t/' })
    expect(post.iri).toBe('https://github.com/danja/t/blob/main/docs/handover-doc%20(1).md')
    expect(post.body).toContain('(https://github.com/danja/t/blob/main/docs/other%20doc.md)')
  })
})
