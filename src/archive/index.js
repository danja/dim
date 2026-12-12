import { registerRoutes } from './api/routes.js'
import { postPath, snippet } from './api/pages.js'
import { tokenise } from '../common/search/LexicalIndex.js'

/**
 * Archive — writing that lives outside DIM, read only, in collections: the
 * posts of danny.ayers.name (from that blog's own dataset) and old blogs
 * loaded into graph:source/* (bin/archive-load.js). They join search
 * (find), Related (documents), Ask (passage), the day view and link
 * lookups; each post has a page here that links to where it was published.
 */

const FORGES = new Set(['github.com', 'gitlab.com', 'codeberg.org', 'bitbucket.org'])
const hostOf = s => { try { return new URL(s).host } catch { return null } }

export function createArchiveFacet ({ collections }) {
  if (!collections?.length) throw new Error('The archive needs at least one collection (a BlogArchive)')
  const entry = p => ({ iri: p.iri, label: p.title, href: postPath(p) })
  const all = async () => (await Promise.all(collections.map(c => c.posts()))).flat()
  const byIri = async postIri => {
    for (const c of collections) {
      const p = await c.byIri(postIri)
      if (p) return p
    }
    return null
  }
  const labelOf = p => collections.find(c => c.id === p.collection)?.label ?? ''

  return {
    id: 'archive',
    label: 'Archive',
    description: `Archive: writing kept outside DIM, read only (${collections.map(c => c.label).join(', ')}).`,

    routes (router, ctx) {
      registerRoutes(router, { collections, ...ctx })
    },

    // A collection's store being unreachable is shown, not counted: a 503
    // would have Docker call all of DIM unhealthy for want of optional data.
    async health () {
      const out = { status: 'ok', posts: 0, collections: {} }
      for (const c of collections) {
        const n = (await c.posts()).length
        out.posts += n
        out.collections[c.id] = { posts: n, ...(c.error ? { error: c.error } : {}) }
      }
      return out
    },

    async documents () {
      return (await all()).filter(p => p.body).map(p => ({ iri: p.iri, text: `${p.title}\n\n${p.body}` }))
    },

    async passage (postIri) {
      const p = await byIri(postIri)
      return p ? { text: `${p.title}\n\n${p.body}` } : null
    },

    async lookup (postIri) {
      const p = await byIri(postIri)
      return p ? { ...entry(p), type: 'post' } : null
    },

    /**
     * A post's own URL (http or https, with or without a trailing slash or
     * .html) → its IRI. Synchronous, as the registry expects: from the posts
     * last read (a collection not read yet answers null).
     */
    lookupUrl (url) {
      const bare = s => String(s).replace(/^https:/, 'http:').replace(/(\.html|\/)$/, '')
      const wanted = bare(url)
      for (const c of collections) {
        const found = c.cachedPosts().find(p => bare(p.iri) === wanted)
        if (found) return found.iri
      }
      return null
    },

    async aboutDomain (host) {
      const out = []
      for (const c of collections) {
        // A repository's docs (github.com/danja/x/) don't speak for the whole forge.
        if (host !== hostOf(c.site) || FORGES.has(host)) continue
        const n = (await c.posts()).length
        if (n) out.push({ label: `${n} posts in the archive (${c.label})`, href: `/archive/${c.id}/`, kind: 'archive' })
      }
      return out
    },

    async day ({ from, to }) {
      const a = from.toISOString().slice(0, 10)
      const b = to.toISOString().slice(0, 10)
      return (await all()).filter(p => p.date && p.date >= a && p.date < b)
        .map(p => ({ label: `Wrote “${p.title}” (${labelOf(p)})`, href: postPath(p) }))
    },

    /** Every query word in the title or text; title matches first, then newest. */
    async find (q, { limit = 10 } = {}) {
      const words = tokenise(q)
      if (!words.length) return []
      const hits = []
      for (const p of await all()) {
        const title = p.title.toLowerCase()
        if (!words.every(w => title.includes(w))) {
          const body = p.body.toLowerCase()
          if (!words.every(w => title.includes(w) || body.includes(w))) continue
          hits.push({ p, inTitle: false })
        } else hits.push({ p, inTitle: true })
      }
      hits.sort((x, y) => (y.inTitle - x.inTitle) || (y.p.date ?? '').localeCompare(x.p.date ?? ''))
      return hits.slice(0, limit).map(({ p }) => ({ ...entry(p), snippet: snippet(p.body, words) }))
    }
  }
}

export default createArchiveFacet
