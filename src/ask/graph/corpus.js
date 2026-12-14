/**
 * What the public graph needs to know about the whole public Archive, built
 * once from its documents and kept a while: links between items in both
 * directions, and tags.
 *
 * Links: Markdown link targets and bare URLs in an item's text, resolved
 * against the item's own address (so "/entries/x" and "../x" work), matched
 * to other public items ignoring http/https, "www.", ".html", a trailing
 * slash, query and fragment.
 *
 * Tags: Danny's hashtags ("#:postcraft") and the "Categories: … Tags: …"
 * line the WordPress loader appends, lower-cased.
 */

const MD_LINK = /\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g
const BARE_URL = /(?<![(\w])https?:\/\/[^\s)\]>"'<]+/g
const HASHTAG = /(?:^|[\s(])#:([a-z][a-z0-9-]{1,40})/gi
const WP_TAGS = /\*(?:Categories: ([^*.]+))?\.?\s*(?:Tags: ([^*]+))?\*\s*$/

export const urlKey = url => String(url)
  .replace(/^https?:\/\/(www\.)?/, '')
  .replace(/[?#].*$/, '')
  .replace(/\/index\.html?$/, '')
  .replace(/\.html?$/, '')
  .replace(/\/+$/, '')
  .toLowerCase()

/** Link targets in text, resolved against base. */
export function targets (text, base) {
  const out = new Set()
  const add = raw => {
    try {
      const url = new URL(raw.replace(/[.,;:]+$/, ''), base)
      if (/^https?:$/.test(url.protocol)) out.add(url.href)
    } catch { /* not a URL */ }
  }
  for (const m of String(text).matchAll(MD_LINK)) add(m[1])
  for (const m of String(text).matchAll(BARE_URL)) add(m[0])
  return [...out]
}

/** Tags in text: #:hashtags, and a WordPress categories/tags line at the end. */
export function tagsIn (text) {
  const tags = new Set()
  for (const m of String(text).matchAll(HASHTAG)) tags.add(m[1].toLowerCase())
  const wp = String(text).trim().match(WP_TAGS)
  if (wp) for (const t of `${wp[1] ?? ''},${wp[2] ?? ''}`.split(',')) if (t.trim()) tags.add(t.trim().toLowerCase())
  return [...tags]
}

/** documents: async () → [{ iri, text }] (already public only). */
export function createCorpus (documents, { ttlMs = 30 * 60000, now = () => Date.now() } = {}) {
  let built = null

  async function build () {
    const docs = await documents()
    const byKey = new Map(docs.map(d => [urlKey(d.iri), d.iri]))
    const outbound = new Map()
    const inbound = new Map()
    const tags = new Map()
    const tagged = new Map()
    for (const { iri, text } of docs) {
      const out = new Set()
      for (const url of targets(text, iri)) {
        const to = byKey.get(urlKey(url))
        if (to && to !== iri) out.add(to)
      }
      outbound.set(iri, [...out])
      for (const to of out) {
        if (!inbound.has(to)) inbound.set(to, [])
        inbound.get(to).push(iri)
      }
      const own = tagsIn(text)
      tags.set(iri, own)
      for (const t of own) {
        if (!tagged.has(t)) tagged.set(t, [])
        tagged.get(t).push(iri)
      }
    }
    return { at: now(), outbound, inbound, tags, tagged, size: docs.length }
  }

  async function ready () {
    if (!built || now() - built.at > ttlMs) built = await build()
    return built
  }

  return {
    ready,
    async outbound (iri) { return (await ready()).outbound.get(iri) ?? [] },
    async inbound (iri) { return (await ready()).inbound.get(iri) ?? [] },
    /** The item's tags with their members: [{ tag, members }]. */
    async tagsOf (iri) {
      const c = await ready()
      return (c.tags.get(iri) ?? []).map(tag => ({ tag, members: c.tagged.get(tag) ?? [] }))
    }
  }
}

export default createCorpus
