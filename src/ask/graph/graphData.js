import { searchEverything } from '../../common/search/everything.js'
import { publicFilter, publicLink } from '../publicVoice.js'
import { createCorpus } from './corpus.js'

/**
 * The public graph's data: nodes are items of the public Archive
 * collections, edges what connects them. Every node passes the public
 * filter, both ends of every edge too: nothing private is returned, named
 * or counted.
 *
 * Edge kinds:
 *   link     one links to the other, either way (their texts, via corpus.js),
 *            or the links graph says so
 *   similar  nearest by meaning (the related index)
 *   topic    both have a small topic or tag (label: the topic, or #tag)
 *
 * sites: as publicSites gives them ([{ id, label, site, wayback }]).
 */

const DATE = /(\d{4})[/-](\d{2})[/-](\d{2})/

export function createGraphData ({ registry, related = null, links = null, topics = null, sites, limits }) {
  const allow = publicFilter(sites.map(s => s.site))
  const bare = u => String(u).replace(/^https?:\/\//, '')
  const collectionOf = iri => sites.find(s => bare(iri).startsWith(bare(s.site))) ?? null
  const corpus = createCorpus(async () => (await registry.documentsOf?.('archive') ?? []).filter(d => allow(d.iri)))

  /** A public node, or null. */
  async function node (iri) {
    if (!allow(iri)) return null
    const [info, passage] = await Promise.all([registry.lookup(iri), registry.passage(iri)])
    if (!info?.label) return null
    const c = collectionOf(iri)
    const text = (passage?.text ?? '').replace(/^[^\n]*\n+/, '') // the passage starts with the title
    const date = iri.match(DATE)
    return {
      iri,
      title: info.label,
      collection: c ? { id: c.id, label: c.label } : null,
      date: date ? `${date[1]}-${date[2]}-${date[3]}` : null,
      url: publicLink(iri, sites),
      snippet: text.replace(/[#*_`>[\]]/g, '').replace(/\(https?:[^)]*\)/g, '').replace(/\s+/g, ' ').trim().slice(0, limits.snippet)
    }
  }

  /** What the item links to and what links to it (public items only), and the links graph. */
  async function linked (iri) {
    const out = new Set([...await corpus.outbound(iri), ...await corpus.inbound(iri)])
    if (links) {
      const found = await links.linksOfMany([iri]).catch(() => new Map())
      for (const l of found.get(iri) ?? []) if (allow(l.iri)) out.add(l.iri)
    }
    return [...out].slice(0, limits.links)
  }

  async function similar (iri, text) {
    if (!related || !text) return []
    try {
      const near = await related.related(iri, text, { k: limits.similar * 3, minScore: limits.minScore, waitMs: limits.waitMs })
      return near.filter(n => allow(n.iri)).slice(0, limits.similar)
    } catch {
      return []
    }
  }

  /** Items sharing a small topic or tag: the rarest groups first (they say the most), taking turns. */
  async function topical (iri) {
    const groups = [
      ...((await topics?.topicsOf(iri).catch(() => [])) ?? []).map(t => ({ label: t.label, members: t.members })),
      ...(await corpus.tagsOf(iri)).map(t => ({ label: `#${t.tag}`, members: t.members }))
    ].filter(g => g.members.length > 1 && g.members.length <= limits.topicMembers)
      .sort((a, b) => a.members.length - b.members.length)
    // In turns, one member from each group, so one tag can't take every place.
    const out = []
    const seen = new Set([iri])
    const queues = groups.map(g => ({ label: g.label, members: g.members.filter(m => allow(m)) }))
    while (out.length < limits.topic && queues.some(q => q.members.length)) {
      for (const q of queues) {
        while (q.members.length && seen.has(q.members[0])) q.members.shift()
        const m = q.members.shift()
        if (!m || out.length >= limits.topic) continue
        seen.add(m)
        out.push({ iri: m, label: q.label })
      }
    }
    return out
  }

  /** One node and its neighbours. → { node, edges: [{ from, to, kind, label? }], nodes: [...] } | null */
  async function expand (iri, { similarOnly = false } = {}) {
    const self = await node(iri)
    if (!self) return null
    const text = (await registry.passage(iri))?.text ?? ''
    const wanted = new Map() // neighbour iri → edge
    if (!similarOnly) for (const to of await linked(iri)) wanted.set(to, { kind: 'link' })
    for (const n of await similar(iri, text)) if (!wanted.has(n.iri)) wanted.set(n.iri, { kind: 'similar', score: Math.round(n.score * 100) / 100 })
    if (!similarOnly) for (const t of await topical(iri)) if (!wanted.has(t.iri)) wanted.set(t.iri, { kind: 'topic', label: t.label })
    const nodes = []
    const edges = []
    for (const [to, edge] of wanted) {
      const n = await node(to)
      if (!n) continue
      nodes.push(n)
      edges.push({ from: iri, to, ...edge })
    }
    return { node: self, nodes, edges }
  }

  /** A starting graph: the best public hits for q (or for each hub), with a few neighbours each. */
  async function start (q, hubs) {
    const queries = q ? [q] : hubs
    const seeds = []
    for (const query of queries) {
      const { results } = await searchEverything(query, { registry, related, facet: 'archive', limit: limits.seeds * 3 })
      const hits = results.filter(r => allow(r.iri) && !seeds.includes(r.iri)).slice(0, q ? limits.seeds : 1)
      seeds.push(...hits.map(r => r.iri))
    }
    const nodes = new Map()
    const edges = []
    for (const iri of seeds) {
      const part = await expand(iri, { similarOnly: true })
      if (!part) continue
      nodes.set(iri, { ...part.node, seed: true })
      for (const n of part.nodes.slice(0, limits.perSeed)) if (!nodes.has(n.iri)) nodes.set(n.iri, n)
      edges.push(...part.edges.filter(e => nodes.has(e.to)))
    }
    return { query: q ?? null, nodes: [...nodes.values()], edges }
  }

  return { node, expand, start, corpus }
}

export default createGraphData
