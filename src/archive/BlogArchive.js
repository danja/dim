import { iri } from '../common/store/SPARQLHelper.js'
import QueryService from '../common/store/QueryService.js'

/**
 * The posts of an outside blog, read from its own SPARQL dataset (for
 * danny.ayers.name: the dataset transmissions' md-to-sparqlstore fills from
 * the Markdown in that repo). Read only: DIM never writes there. The posts
 * are held in memory and read again after `cacheMinutes`; a store that can't
 * be reached gives no posts and an `error`, never a failed page.
 */

const ISO = /^\d{4}-\d{2}-\d{2}T/
const isoOr = v => (typeof v === 'string' && ISO.test(v) && !Number.isNaN(Date.parse(v))) ? new Date(v).toISOString() : null
// Characters a URL path may hold (no spaces, quotes or angle brackets).
const SAFE_PATH = /^[A-Za-z0-9._~%*'(),!@+=:/-]+$/

/**
 * The date a post's file name starts with (2024-05-30_fuseki-time), if any.
 * It wins over the stored date: older loads of the blog stored the files'
 * times, which a fresh clone sets to the day of the clone.
 */
export function dateOf (slug) {
  const m = String(slug ?? '').match(/^(\d{4}-\d{2}-\d{2})/)
  return m && !Number.isNaN(Date.parse(m[1])) ? m[1] : null
}

/**
 * Query rows → one post per IRI. md-to-sparqlstore inserts without deleting,
 * so a post loaded twice has two dates and two bodies with no way to tell
 * which belong together: keep the earliest created, the latest modified and
 * the longest body.
 */
export function postsFromRows (rows, { site, collection = null }) {
  const byIri = new Map()
  for (const r of rows) {
    const p = byIri.get(r.post) ?? { iri: r.post, title: r.headline.trim(), created: null, modified: null, slug: null, folder: null, body: '' }
    const created = isoOr(r.created)
    const modified = isoOr(r.modified)
    if (created && (!p.created || created < p.created)) p.created = created
    if (modified && (!p.modified || modified > p.modified)) p.modified = modified
    if (r.slug) p.slug = r.slug
    if (r.relative != null) p.folder = r.relative.replace(/^\/+|\/+$/g, '')
    if ((r.body ?? '').trim().length > p.body.length) p.body = r.body.trim()
    byIri.set(r.post, p)
  }
  const out = []
  for (const p of byIri.values()) {
    // The page path inside DIM: the post's IRI after the site root.
    const rest = p.iri.startsWith(site) ? p.iri.slice(site.length).replace(/^\/+/, '') : null
    if (!rest || !SAFE_PATH.test(rest) || rest.includes('..')) continue
    // The day: from the file name if it has one, else the stored created date.
    out.push({ ...p, collection, path: rest, date: dateOf(p.slug) ?? p.created?.slice(0, 10) ?? null })
  }
  return out.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || a.title.localeCompare(b.title))
}

export class BlogArchive {
  /**
   * id: the collection, in its pages' paths (/archive/<id>/…). client: a
   * SPARQLClient for the dataset it's in. graph: the graph its posts are in.
   * site: the IRI prefix of its posts (http://danny.ayers.name/).
   * wayback: set when the site is gone: links to it go to the Internet
   * Archive's copy nearest this date (src/common/links/wayback.js).
   */
  constructor ({ id, client, graph, site, label, cacheMinutes, wayback = null, queries = new QueryService(), now = () => Date.now() }) {
    for (const [k, v] of Object.entries({ id, client, graph, site, label, cacheMinutes })) {
      if (v == null || v === '') throw new Error(`BlogArchive needs ${k}`)
    }
    Object.assign(this, { id, client, graph, site, label, wayback, cacheMs: cacheMinutes * 60000, queries, now })
    this.cache = null
    this.error = null
  }

  /** → posts, newest first; [] when the store can't be read (see `error`). */
  async posts () {
    if (this.cache && this.now() - this.cache.at < this.cacheMs) return this.cache.posts
    let posts = []
    try {
      const rows = await this.client.select(this.queries.get('archive/blog-posts', { graph: iri(this.graph) }))
      posts = postsFromRows(rows, { site: this.site, collection: this.id })
      this.error = null
    } catch (error) {
      this.error = error.message
    }
    this.cache = { at: this.now(), posts }
    return posts
  }

  /**
   * The posts last read, at once ([] before the first read). When they are
   * stale a fresh read starts in the background. For synchronous hooks
   * (lookupUrl).
   */
  cachedPosts () {
    if (!this.cache || this.now() - this.cache.at >= this.cacheMs) {
      if (!this.refreshing) this.refreshing = this.posts().finally(() => { this.refreshing = null })
    }
    return this.cache?.posts ?? []
  }

  async byIri (postIri) {
    return (await this.posts()).find(p => p.iri === postIri) ?? null
  }

  async byPath (path) {
    return (await this.posts()).find(p => p.path === path) ?? null
  }
}

export default BlogArchive
