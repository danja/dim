import { NAMESPACES } from '../rdf/NamespaceManager.js'
import { iri } from '../store/SPARQLHelper.js'

/**
 * The goals as triples for graph:alignment/goals: prj:helps for every edge,
 * and its strength as dim:helpsGreatly / dim:helpsSlightly beside it (both
 * subproperties of prj:helps; both are written, as the store doesn't infer).
 */

const { prj, dim, rdf } = NAMESPACES
const STRENGTH = { greatly: `${dim}helpsGreatly`, slightly: `${dim}helpsSlightly` }

/** → one group of triples per subject, in a fixed order. */
export function goalTriples ({ edges, goals }) {
  const groups = new Map()
  const add = (s, p, o) => groups.set(s, [...(groups.get(s) ?? []), `${iri(s)} ${iri(p)} ${iri(o)} .`])
  for (const g of goals) add(g, `${rdf}type`, `${prj}Goal`)
  for (const { from, to, strength } of edges) {
    add(from, `${prj}helps`, to)
    if (STRENGTH[strength]) add(from, STRENGTH[strength], to)
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([, triples]) => triples.sort())
}
