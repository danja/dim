/**
 * Utility: how much a thing helps, in the end, the goals at the top. Pure.
 *
 * The top goals are worth 1. Everything else gets its worth from what it
 * helps: along one edge, the edge's weight × the worth of its target. Several
 * routes add up as chances do, 1 − (1 − a)(1 − b), so a second route always
 * counts for something and the total never passes 1. Loops settle.
 */

const SETTLED = 1e-6
const MAX_ROUNDS = 200

/** edges: [{ from, to, weight }]. → Map iri → 0…1 (0 for what leads nowhere). */
export function utilities (edges, roots) {
  const out = new Map()
  for (const e of edges) {
    if (!out.has(e.from)) out.set(e.from, [])
    out.get(e.from).push(e)
  }
  const top = new Set(roots)
  const worth = new Map([...top].map(r => [r, 1]))
  for (let round = 0; round < MAX_ROUNDS; round++) {
    let moved = 0
    for (const [from, list] of out) {
      if (top.has(from)) continue
      const next = 1 - list.reduce((rest, e) => rest * (1 - e.weight * (worth.get(e.to) ?? 0)), 1)
      moved = Math.max(moved, Math.abs(next - (worth.get(from) ?? 0)))
      worth.set(from, next)
    }
    if (moved < SETTLED) break
  }
  return worth
}

/** The strongest route from a thing to a top goal: [iri, …], without the thing itself; [] when there is none. */
export function strongestRoute (start, edges, roots) {
  const top = new Set(roots)
  const out = new Map()
  for (const e of edges) out.set(e.from, [...(out.get(e.from) ?? []), e])
  // Best product of weights first (Dijkstra: weights are at most 1).
  const best = new Map([[start, { value: 1, before: null }]])
  const done = new Set()
  while (true) {
    let at = null
    for (const [iri, { value }] of best) if (!done.has(iri) && (at === null || value > best.get(at).value)) at = iri
    if (at === null) return []
    if (top.has(at)) {
      const route = []
      for (let i = at; i !== start; i = best.get(i).before) route.unshift(i)
      return route
    }
    done.add(at)
    for (const e of out.get(at) ?? []) {
      const value = best.get(at).value * e.weight
      if (value > (best.get(e.to)?.value ?? 0)) best.set(e.to, { value, before: at })
    }
  }
}
