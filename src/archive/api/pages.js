import { esc } from '../../common/http/respond.js'
import { renderPage } from '../../common/ui/layout.js'
import { renderMarkdown } from '../../common/ui/markdown.js'
import { renderRelated } from '../../common/ui/relatedPanel.js'

/** Archive pages: the posts by year, and one post. */

export const postPath = p => `/archive/blog/${p.path.split('/').map(encodeURIComponent).join('/')}`

/** Plain text around the first query word: markdown marks dropped, ~140 characters. */
export function snippet (body, words = []) {
  const text = String(body ?? '').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`>#]/g, '').replace(/\s+/g, ' ').trim()
  const found = words.map(w => text.toLowerCase().indexOf(w)).filter(i => i >= 0)
  const at = found.length ? Math.max(0, Math.min(...found) - 40) : 0
  const part = text.slice(at, at + 140)
  return `${at ? '…' : ''}${part}${at + 140 < text.length ? '…' : ''}`
}

// Posts look like DIM's own blog posts (blog.css: .post, .post-body).
const page = (title, body, { tabs, session }) => renderPage({ title, tabs, active: 'archive', session, body, head: '<link rel="stylesheet" href="/static/css/blog.css">' })

export function renderIndex ({ posts, label, site, error, tabs, session }) {
  const years = new Map()
  for (const p of posts) {
    const y = p.date?.slice(0, 4) ?? 'Undated'
    if (!years.has(y)) years.set(y, [])
    years.get(y).push(p)
  }
  const li = p => `<li><a href="${esc(postPath(p))}">${esc(p.title)}</a> <small class="meta">${esc(p.date ?? '')}${p.folder ? ` · ${esc(p.folder)}` : ''}</small></li>`
  const groups = [...years].map(([y, list], i) => `<details${i === 0 ? ' open' : ''}><summary>${esc(y)} (${list.length})</summary>
<ul class="results">${list.map(li).join('')}</ul></details>`).join('\n')
  const body = `<h1>Archive</h1>
<p>Writing kept outside DIM, read only. Search, Related and the day view include it.</p>
<h2>${esc(label)}</h2>
<p class="meta">${posts.length} posts · <a href="${esc(site)}">${esc(site)}</a></p>
${error
    ? `<p class="notice">The blog's store can't be read: ${esc(error)}</p>`
    : posts.length ? groups : '<p class="muted">No posts in the blog\'s dataset yet. Run that repo\'s <code>build.sh</code> to load them.</p>'}`
  return page('Archive', body, { tabs, session })
}

export function renderPost ({ post, label, site, related, tabs, session }) {
  const html = renderMarkdown(post.body, { localHref: h => site.replace(/\/$/, '') + h })
  const body = `<nav class="crumbs" aria-label="Breadcrumbs"><a href="/archive/">Archive</a> · ${esc(label)}</nav>
<article class="post">
<h1>${esc(post.title)}</h1>
<p class="meta">${esc([post.date, post.folder].filter(Boolean).join(' · '))} · <a href="${esc(post.iri)}">On the site</a></p>
<div class="post-body">${html}</div>
</article>
${renderRelated(related)}`
  return page(post.title, body, { tabs, session })
}
