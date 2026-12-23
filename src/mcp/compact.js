/**
 * Short text forms of the search and context answers, for agents with a small
 * context (`format: "text"`). Kept: what an item is called, where it is, and
 * what it says. Left out: IRIs, scores, edges and settings, which the JSON has.
 */

const oneLine = (s) => String(s ?? '').replace(/\s+/g, ' ').trim()

/** Said in words, because fewer or worse results otherwise look like all there is. */
const wordsOnly = (error) => error ? [`(Searched by words only: ${oneLine(error)})`] : []

/** `/find.json?ranked=1` → one entry per result: label, facet, href, snippet. */
export function searchText ({ results, facets, semanticError }, { facet = null } = {}) {
  const notes = wordsOnly(semanticError)
  if (!results.length) return [...notes, 'Nothing found.'].join('\n')
  const total = facets.filter(f => !facet || f.facet === facet).reduce((sum, f) => sum + f.count, 0)
  if (total > results.length) notes.push(`(best ${results.length} of ${total} found)`)
  return [...notes, ...results.map(r => {
    const label = oneLine(r.label)
    const snippet = oneLine(r.snippet)
    // A bookmark with no title is labelled by its URL, and its snippet is the host.
    return [`${label} [${r.facet}]`, r.href, ...(snippet && !label.includes(snippet) ? [snippet] : [])].join('\n')
  })].join('\n\n')
}

/** `/context.json` → cluster summaries if any, then label, facet, href and passage per item. */
export function contextText ({ items, communities, semanticError, omitted = 0 }) {
  const notes = wordsOnly(semanticError)
  if (omitted) notes.push(`(best ${items.length} of ${items.length + omitted} passages)`)
  if (!items.length && !communities.length) return [...notes, 'Nothing found.'].join('\n')
  return [
    ...notes,
    ...communities.map(c => `Cluster summary: ${oneLine(c.summary)}`),
    ...items.map(i => {
      const label = oneLine(i.label)
      const passage = String(i.text).trim()
      const [first, ...rest] = passage.split('\n')
      // Most passages open with their own title.
      const body = oneLine(first) === label ? rest.join('\n').trim() : passage
      return [`${label} [${i.facet}]`, i.href, ...(body ? [body] : [])].join('\n')
    })
  ].join('\n\n')
}
