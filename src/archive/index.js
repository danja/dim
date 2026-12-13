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

const STOP = new Set(('a an and are as at be but by can could did do does for from had has have how i if in is it its me my of on or so than that the their them then there these they this to was we were what when where which who why will with would you your about any some tell know whats write wrote written writing blog blogged blogs post posts posted say said talk talked mention mentioned anything something thing things ever').split(' '))

/** The words that carry the query, or all of them if every one is common. */
export function contentWords (words) {
  const kept = words.filter(w => !STOP.has(w))
  return kept.length ? kept : words
}

/**
 * Matching is by substring, so "synth" finds "synths" but not the reverse:
 * a plural also matches its singular, but only as a fallback that ranks
 * lower ("transmissions" is a different project from "transmission").
 */
export const singular = w => w.length > 4 && /[^s]s$/.test(w) ? w.slice(0, -1) : w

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

    /**
     * Most query words in the title or text (all, for one or two): all in the
     * title first, then by words matched, words in the title, newest.
     * Question words ("what", "did", "you") are dropped first, unless that
     * leaves nothing: a question asked in a sentence would otherwise match
     * only long pages that happen to hold all of them (Ask sends sentences).
     */
    async find (q, { limit = 10 } = {}) {
      const words = contentWords(tokenise(q))
      if (!words.length) return []
      // Most of the words must be there (all of one or two); more is better.
      const need = words.length <= 2 ? words.length : Math.ceil(words.length * 0.6)
      const hits = []
      for (const p of await all()) {
        const title = p.title.toLowerCase()
        const body = p.body.toLowerCase()
        const has = w => title.includes(w) || body.includes(w)
        const exact = words.filter(has).length
        const matched = words.filter(w => has(w) || has(singular(w))).length
        const titled = words.filter(w => title.includes(w)).length // exact only: a singular in the title mustn't outrank the word itself
        if (matched >= need) hits.push({ p, inTitle: titled === words.length, matched, exact, titled })
      }
      hits.sort((x, y) => (y.inTitle - x.inTitle) || (y.matched - x.matched) || (y.exact - x.exact) || (y.titled - x.titled) || (y.p.date ?? '').localeCompare(x.p.date ?? ''))
      return hits.slice(0, limit).map(({ p }) => ({ ...entry(p), snippet: snippet(p.body, words) }))
    }
  }
}

export default createArchiveFacet
