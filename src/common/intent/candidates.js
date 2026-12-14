import { INTENT_CONFIG } from '../../../config/preferences.js'

/**
 * The projects a model may name (bin/intent-model.js): projects that aren't
 * "someday", headings the rules sent five or more bookmarks to, and
 * INTENT_CONFIG.modelProjects; never INTENT_CONFIG.notCandidates.
 * → [{ id: 'p1', iri, title, note }]
 */
export async function loadCandidates (client, queries, config = INTENT_CONFIG) {
  const not = config.notCandidates.map(p => new RegExp(p, 'i'))
  const found = new Map()
  for (const r of await client.select(queries.get('intent/candidates', {}))) {
    const title = r.title.replace(/\*\*/g, '').trim()
    if (!found.has(r.target) && !not.some(p => p.test(title))) found.set(r.target, { iri: r.target, title, note: r.note ? r.note.slice(0, 80) : null })
  }
  for (const c of config.modelProjects) found.set(c.iri, c)
  return [...found.values()].map((c, k) => ({ id: `p${k + 1}`, ...c }))
}
