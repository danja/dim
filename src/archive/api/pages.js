import { esc } from '../../common/http/respond.js'
import { renderPage } from '../../common/ui/layout.js'
import { renderMarkdown } from '../../common/ui/markdown.js'
import { renderRelated } from '../../common/ui/relatedPanel.js'
import { linkFor, waybackUrl } from '../../common/links/wayback.js'

/** Archive pages: the collections, one collection by year, and one post. */

export const postPath = p => `/archive/${p.collection}/${p.path.split('/').map(encodeURIComponent).join('/')}`

/** Plain text around the first query word: markdown marks dropped, ~140 characters. */
export function snippet (body, words = []) {
  const text = String(body ?? '').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`>#\\]/g, '').replace(/\s+/g, ' ').trim()
  const found = words.map(w => text.toLowerCase().indexOf(w)).filter(i => i >= 0)
  const at = found.length ? Math.max(0, Math.min(...found) - 40) : 0
  const part = text.slice(at, at + 140)
  return `${at ? '…' : ''}${part}${at + 140 < text.length ? '…' : ''}`
}

/** posts (newest first) → [[year, posts]], newest year first, undated last. */
export function yearsOf (posts) {
  const years = new Map()
  for (const p of posts) {
    const y = p.date?.slice(0, 4) ?? 'undated'
    if (!years.has(y)) years.set(y, [])
    years.get(y).push(p)
  }
  return [...years].sort((a, b) => (a[0] === 'undated') - (b[0] === 'undated') || b[0].localeCompare(a[0]))
}

// Posts look like DIM's own blog posts (blog.css: .post, .post-body).
const page = (title, body, { tabs, session }) => renderPage({ title, tabs, active: 'archive', session, body, head: '<link rel="stylesheet" href="/static/css/blog.css">' })
// A gone site's address goes to its archived copy, and says so.
const siteLink = c => c.wayback
  ? `<a href="${esc(waybackUrl(c.site, c.wayback))}">${esc(c.site)}</a> (gone: Internet Archive copy)`
  : `<a href="${esc(c.site)}">${esc(c.site)}</a>`
const notice = c => c.error ? `<p class="notice">This collection's store can't be read: ${esc(c.error)}</p>` : ''
const postItem = p => `<li><a href="${esc(postPath(p))}">${esc(p.title)}</a> <small class="meta">${esc(p.date ?? '')}${p.folder ? ` · ${esc(p.folder)}` : ''}</small></li>`

export function renderIndex ({ collections, tabs, session }) {
  const card = c => {
    const span = c.years.filter(y => y.year !== 'undated').map(y => y.year)
    return `<li class="card">
<h2><a href="/archive/${esc(c.id)}/">${esc(c.label)}</a></h2>
<p class="meta">${c.posts} posts${span.length ? ` · ${esc(span[span.length - 1])}–${esc(span[0])}` : ''} · ${siteLink(c)}</p>
${notice(c)}${c.latest.length ? `<ul>${c.latest.map(postItem).join('')}</ul>` : ''}
</li>`
  }
  const body = `<h1>Archive</h1>
<p>Writing kept outside DIM, read only. Search, Related and the day view include it.</p>
<ul class="results">${collections.map(card).join('')}</ul>`
  return page('Archive', body, { tabs, session })
}

export function renderCollection ({ collection, total, years, year, posts, tabs, session }) {
  const yearLinks = years.map(([y, list]) => y === year
    ? `<strong aria-current="page">${esc(y)} <small>(${list.length})</small></strong>`
    : `<a href="/archive/${esc(collection.id)}/?year=${encodeURIComponent(y)}">${esc(y)} <small>(${list.length})</small></a>`).join(' ')
  const body = `<nav class="crumbs" aria-label="Breadcrumbs"><a href="/archive/">Archive</a></nav>
<h1>${esc(collection.label)}</h1>
<p class="meta">${total} posts · ${siteLink(collection)}</p>
${notice(collection)}
${years.length
    ? `<nav class="archive-years" aria-label="Years"><p>${yearLinks}</p></nav>
<h2>${esc(year)}</h2>
<ul class="results">${posts.map(postItem).join('')}</ul>`
    : '<p class="muted">No posts loaded yet (docs/commands-archive.md).</p>'}`
  return page(collection.label, body, { tabs, session })
}

/** here: post IRI → its page in DIM; links to those (anchors dropped) are sent there. */
export function renderPost ({ post, collection, related, here = new Map(), tabs, session }) {
  const root = collection.site.replace(/^(https?:\/\/[^/]+).*$/, '$1')
  const gone = [collection]
  const html = renderMarkdown(post.body, { localHref: h => root + h })
    .replace(/href="([^"#]+)(#[^"]*)?"/g, (all, href, anchor) => {
      const local = here.get(href.replace(/&amp;/g, '&'))
      if (local) return `href="${local}"`
      // A link into a gone site goes to its archived copy, as of this post.
      const out = linkFor(href.replace(/&amp;/g, '&'), gone, post.date)
      return out === href.replace(/&amp;/g, '&') ? all : `href="${esc(out)}${anchor ?? ''}"`
    })
  const body = `<nav class="crumbs" aria-label="Breadcrumbs"><a href="/archive/">Archive</a> · <a href="/archive/${esc(collection.id)}/?year=${encodeURIComponent(post.date?.slice(0, 4) ?? 'undated')}">${esc(collection.label)}</a></nav>
<article class="post">
<h1>${esc(post.title)}</h1>
<p class="meta">${esc([post.date, post.folder].filter(Boolean).join(' · '))} · <a href="${esc(linkFor(post.iri, gone, post.date))}">${collection.wayback ? 'Where it was published (Internet Archive copy: the site is gone)' : 'Where it was published'}</a></p>
<div class="post-body">${html}</div>
</article>
${renderRelated(related)}`
  return page(post.title, body, { tabs, session })
}
