import { plainText } from '../outline/OutlineParser.js'
import { parseMentions, toIri, iriFor } from '../links/mentions.js'

/**
 * An outline read as a graph of goals: each item helps the item it sits
 * under, up to the outline's top items, which are ends in themselves.
 *
 * An item whose title starts with a link ([valis](/farelo/task/…), or
 * [[task/…]], or [[Title]]) stands for what it links to, so one project
 * listed in two places helps both. Any other item is a goal of its own. How
 * strongly it helps is a hashtag on the item: #greatly or #slightly.
 */

export const STRENGTHS = Object.freeze(['greatly', 'normally', 'slightly'])

const LINK = /^\s*\[([^\]]+)\]\(([^)\s]+)\)/
const REF = /^\s*\[\[([^\]\n]+)\]\]/
const STRENGTH_TAG = /(^|\s)#(greatly|slightly)(?![\p{L}\p{N}_/-])/giu

export function strengthOf (title) {
  const found = [...String(title ?? '').matchAll(STRENGTH_TAG)].at(-1)
  return found ? found[2].toLowerCase() : 'normally'
}

/** What an item stands for: → { iri, label, own } (own: the item itself, a goal). */
async function standsFor (node, { registry, origin }) {
  const text = node.title.replace(STRENGTH_TAG, ' ').trim()
  const link = text.match(LINK)
  if (link) {
    const target = toIri(link[2], { registry, origin })
    if (target && !/^https?:\/\//.test(link[2])) return { iri: target, label: link[1].trim(), own: false }
  }
  const ref = text.match(REF)
  if (ref) {
    const { refs, titles } = parseMentions(ref[0])
    const target = refs.length ? iriFor(refs[0].type, refs[0].slug) : await registry?.resolveTitle?.(titles[0])
    if (target) {
      const found = refs.length ? await registry?.lookup?.(target) : null
      return { iri: target, label: found?.label ?? ref[1].trim(), own: false }
    }
  }
  return { iri: node.iri, label: plainText(text) || 'Untitled', own: true }
}

/**
 * → { edges: [{ from, to, strength }], labels: Map iri → text,
 *     goals: Set of iris that are the outline's own items,
 *     places: Map iri → [the item IRIs that stand for it],
 *     roots: [iri], empty: [{ iri, label }] goals with nothing under them }
 */
export async function outlineGoals (outline, { registry = null, origin = null } = {}) {
  const nodes = [...outline.nodes.values()].filter(n => n.title.trim())
  const meaning = new Map()
  for (const node of nodes) meaning.set(node.iri, await standsFor(node, { registry, origin }))

  const labels = new Map()
  const goals = new Set()
  const places = new Map()
  const roots = new Set()
  const strongest = new Map()
  const parents = new Set()
  for (const node of nodes) {
    const me = meaning.get(node.iri)
    if (!labels.has(me.iri)) labels.set(me.iri, me.label)
    if (me.own) goals.add(me.iri)
    places.set(me.iri, [...(places.get(me.iri) ?? []), node.iri])
    if (node.parent === outline.iri) {
      roots.add(me.iri)
      continue
    }
    const parent = meaning.get(node.parent)
    if (!parent) continue
    parents.add(parent.iri)
    if (parent.iri === me.iri) continue
    const key = `${me.iri} ${parent.iri}`
    const edge = { from: me.iri, to: parent.iri, strength: strengthOf(node.title) }
    const before = strongest.get(key)
    if (!before || STRENGTHS.indexOf(edge.strength) < STRENGTHS.indexOf(before.strength)) strongest.set(key, edge)
  }
  const empty = [...goals].filter(g => !parents.has(g)).map(g => ({ iri: g, label: labels.get(g) }))
  return { edges: [...strongest.values()], labels, goals, places, roots: [...roots], empty }
}
