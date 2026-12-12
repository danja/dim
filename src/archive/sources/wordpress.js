import { decodeEntities, htmlToMarkdown } from '../htmlToMarkdown.js'

/**
 * Posts from saved WordPress pages (a theme with the usual hentry markup:
 * <article class="… type-post …">, .entry-title, time.entry-date,
 * .entry-content), as the Wayback Machine keeps a lost wordpress.com blog.
 *
 * Every <article> on every page counts: month archives and "page 2"
 * listings often hold posts that were never captured on their own. A post's
 * IRI is its permalink (the title's link on a listing, the page's own URL
 * otherwise). Where a post appears more than once, the copy with the
 * longer body wins, so a single-post page beats an excerpt.
 *
 * fromWordpressPages([{ url, html }]) → [{ iri, title, created, modified, body }]
 */

const ARTICLE = /<article\b([^>]*)>([\s\S]*?)<\/article>/gi
// Where .entry-content's own text ends: the sharing and "like" blocks
// Jetpack appends inside it, or the closing comment the theme writes.
const CONTENT_END = /<div[^>]+(?:id="jp-post-flair"|class="sharedaddy)|<div[^>]+class="jp-relatedposts|<!-- \.entry-content -->|<footer\b/i

const attr = (tag, name) => tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i'))?.slice(1).find(v => v !== undefined) ?? null
const text = html => decodeEntities(String(html).replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim()
// Without the permalink's trailing slash, so the DIM page path is clean;
// lookupUrl ignores the slash, and WordPress redirects to it.
const bare = url => String(url).replace(/^https?:\/\//, 'https://').replace(/[?#].*$/, '').replace(/\/+$/, '')

/** One <article>'s inner HTML → its parts, or null when it isn't a post or page. */
export function parseArticle (classes, inner, pageUrl) {
  if (!/\btype-(post|page)\b/.test(classes)) return null
  const heading = inner.match(/<h[1-3][^>]*class="[^"]*entry-title[^"]*"[^>]*>([\s\S]*?)<\/h[1-3]>/i)
  if (!heading) return null
  const link = heading[1].match(/<a\b[^>]*>/i)
  const iri = bare(link ? attr(link[0], 'href') : pageUrl)
  const time = cls => {
    const tag = inner.match(new RegExp(`<time[^>]*class="[^"]*\\b${cls}\\b[^"]*"[^>]*>`, 'i'))
    const value = tag && attr(tag[0], 'datetime')
    return value && !Number.isNaN(Date.parse(value)) ? new Date(value).toISOString() : null
  }
  const start = inner.search(/<div[^>]+class="[^"]*\bentry-(content|summary)\b[^"]*"[^>]*>/i)
  let body = ''
  if (start !== -1) {
    const from = inner.indexOf('>', start) + 1
    const rest = inner.slice(from)
    const end = rest.search(CONTENT_END)
    body = htmlToMarkdown(end === -1 ? rest : rest.slice(0, end)).trim()
  }
  const categories = [...classes.matchAll(/\bcategory-([a-z0-9-]+)/g)].map(m => m[1]).filter(c => c !== 'uncategorized')
  if (body && categories.length) body += `\n\n*Categories: ${categories.join(', ')}*`
  return { iri, title: text(heading[1]), created: time('published') ?? time('entry-date'), modified: time('updated'), body }
}

export function fromWordpressPages (pages) {
  const best = new Map()
  for (const { url, html } of pages) {
    for (const m of String(html).matchAll(ARTICLE)) {
      const post = parseArticle(m[1], m[2], url)
      if (!post?.body) continue
      const had = best.get(post.iri)
      if (!had || post.body.length > had.body.length) {
        best.set(post.iri, { ...post, created: post.created ?? had?.created ?? null, modified: post.modified ?? had?.modified ?? null })
      }
    }
  }
  return [...best.values()].sort((a, b) => String(a.created).localeCompare(String(b.created)))
}

export default fromWordpressPages
