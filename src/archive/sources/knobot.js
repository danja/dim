import { StreamParser } from 'n3'
import { htmlToMarkdown, fixMojibake } from '../htmlToMarkdown.js'

/**
 * Posts from a Knobot (wymiwyg) store dump in N3, as the old dannyayers.com
 * blog left it: each post an rss:item at <site>YYYY/MM/DD/slug with an
 * rss:title, a dc:date and its HTML in planetrdf's ns:content. Comments
 * (…/comment-on-…, mostly spam) and everything else are left out; a post
 * recorded with and without a trailing slash is kept once.
 *
 * readPosts(stream, { site }) → [{ iri, title, created, body }] with the
 * body as Markdown, oldest first.
 */

const RSS = 'http://purl.org/rss/1.0/'
const DC = 'http://purl.org/dc/elements/1.1/'
const CONTENT = 'http://planetrdf.com/ns/content'
const TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type'

export function isPostIri (value, site) {
  if (!value.startsWith(site)) return false
  const rest = value.slice(site.length)
  return /^\d{4}\/\d{2}\/\d{2}\/[^/]+\/?$/.test(rest) && !/comment-on-/.test(rest)
}

/** Knobot stored HTML as an XMLLiteral, sometimes with a stray @en inside. */
function cleanHtml (html) {
  return String(html).replace(/@en\s*(<\/div>)?\s*$/, '$1')
}

/**
 * The post's address has its day (…/2003/01/15/…); the stored dc:date is
 * empty or 1970 for many early posts. The stored time is kept when it falls
 * on that day (within a day either way, for time zones).
 */
function createdOf (p) {
  const m = p.iri.match(/\/(\d{4})\/(\d{2})\/(\d{2})\/[^/]+$/)
  const day = m ? `${m[1]}-${m[2]}-${m[3]}T00:00:00.000Z` : null
  if (!day || Number.isNaN(Date.parse(day))) return p.created ?? null
  return p.created && Math.abs(Date.parse(p.created) - Date.parse(day)) < 2 * 86400000 ? p.created : day
}

export function postsFromQuads (quads, { site }) {
  const found = new Map()
  for (const q of quads) {
    const s = q.subject.value
    if (q.subject.termType !== 'NamedNode' || !isPostIri(s, site)) continue
    const key = s.replace(/\/$/, '')
    if (!found.has(key)) found.set(key, { iri: key, item: false })
    const p = found.get(key)
    const v = q.object.value
    if (q.predicate.value === TYPE && v === RSS + 'item') p.item = true
    else if (q.predicate.value === RSS + 'title' && v.trim()) p.title = v.trim()
    else if (q.predicate.value === DC + 'date' && !Number.isNaN(Date.parse(v))) p.created = new Date(v).toISOString()
    else if (q.predicate.value === CONTENT && v.length > (p.html?.length ?? 0)) p.html = v
  }
  return [...found.values()]
    .filter(p => p.item && p.title && p.html)
    .map(p => ({ iri: p.iri, title: fixMojibake(p.title), created: createdOf(p), body: htmlToMarkdown(cleanHtml(p.html)) }))
    .filter(p => p.body)
    .sort((a, b) => (a.created ?? '').localeCompare(b.created ?? ''))
}

/** The whole dump streamed, only the posts' triples kept. */
export function readPosts (stream, { site }) {
  return new Promise((resolve, reject) => {
    const quads = []
    const parser = new StreamParser()
    parser.on('data', q => { if (q.subject.termType === 'NamedNode' && isPostIri(q.subject.value, site)) quads.push(q) })
    parser.on('error', reject)
    parser.on('end', () => resolve(postsFromQuads(quads, { site })))
    stream.on('error', reject)
    stream.pipe(parser)
  })
}

export default readPosts
