import { registerRoutes } from './api/routes.js'
import { postPath, snippet } from './api/pages.js'
import { tokenise } from '../common/search/LexicalIndex.js'

/**
 * Archive — writing that lives outside DIM, read only: for now the posts of
 * danny.ayers.name, from that blog's own dataset in DIM's Fuseki. They join
 * search (find), Related (documents), Ask (passage), the day view and link
 * lookups, and each has a page here that links to the post on the site.
 */

const hostOf = s => { try { return new URL(s).host } catch { return null } }

export function createArchiveFacet ({ blog }) {
  if (!blog) throw new Error('The archive needs a BlogArchive')
  const entry = p => ({ iri: p.iri, label: p.title, href: postPath(p) })
  return {
    id: 'archive',
    label: 'Archive',
    description: `Archive: writing kept outside DIM, read only (${blog.label}).`,

    routes (router, ctx) {
      registerRoutes(router, { blog, ...ctx })
    },

    // The blog's store being unreachable is shown, not counted: a 503 would
    // have Docker call all of DIM unhealthy for want of an optional dataset.
    async health () {
      const posts = await blog.posts()
      return { status: 'ok', posts: posts.length, ...(blog.error ? { error: blog.error } : {}) }
    },

    async documents () {
      return (await blog.posts()).filter(p => p.body).map(p => ({ iri: p.iri, text: `${p.title}\n\n${p.body}` }))
    },

    async passage (postIri) {
      const p = await blog.byIri(postIri)
      return p ? { text: `${p.title}\n\n${p.body}` } : null
    },

    async lookup (postIri) {
      const p = await blog.byIri(postIri)
      return p ? { ...entry(p), type: 'post' } : null
    },

    /** A post's own URL (http or https, with or without a trailing slash or .html) → its IRI. */
    async lookupUrl (url) {
      const bare = String(url).replace(/^https:/, 'http:').replace(/(\.html|\/)$/, '')
      return (await blog.posts()).find(p => p.iri.replace(/\/$/, '') === bare)?.iri ?? null
    },

    async aboutDomain (host) {
      if (host !== hostOf(blog.site)) return []
      const n = (await blog.posts()).length
      return n ? [{ label: `${n} posts in the archive`, href: '/archive/', kind: 'archive' }] : []
    },

    async day ({ from, to }) {
      const a = from.toISOString()
      const b = to.toISOString()
      // Dates only: a post's day is from its file name, with no time of day.
      return (await blog.posts()).filter(p => p.date && p.date >= a.slice(0, 10) && p.date < b.slice(0, 10))
        .map(p => ({ label: `Wrote “${p.title}” (${blog.label})`, href: postPath(p) }))
    },

    /** Every query word in the title or text; title matches first, then newest. */
    async find (q, { limit = 10 } = {}) {
      const words = tokenise(q)
      if (!words.length) return []
      const hits = []
      for (const p of await blog.posts()) {
        const title = p.title.toLowerCase()
        if (!words.every(w => title.includes(w) || p.body.toLowerCase().includes(w))) continue
        hits.push({ p, inTitle: words.every(w => title.includes(w)) })
      }
      hits.sort((x, y) => (y.inTitle - x.inTitle))
      return hits.slice(0, limit).map(({ p }) => ({ ...entry(p), snippet: snippet(p.body, words) }))
    }
  }
}

export default createArchiveFacet
