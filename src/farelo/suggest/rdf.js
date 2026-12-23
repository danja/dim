import { createHash } from 'crypto'
import { NAMESPACES } from '../../common/rdf/NamespaceManager.js'
import { iri, literal } from '../../common/store/SPARQLHelper.js'

/** Suggestions as triples (graph:alignment/suggested-links). */

const { dim, rdf, xsd } = NAMESPACES
export const STATUS = `${dim}suggestionStatus`

/** The same suggestion has the same IRI on every run, so a decision on it holds. */
export const suggestionIri = ({ kind, from, to }) => `${dim}suggestion/${createHash('sha1').update(`${kind} ${from} ${to}`).digest('hex').slice(0, 16)}`

/** scope: what was asked about (a project, or the Goals outline), so one can be redone alone. */
export function suggestionTriples (s, { scope, method }) {
  const subject = iri(suggestionIri(s))
  const add = (p, o) => `${subject} ${iri(p)} ${o} .`
  return [
    add(`${rdf}type`, iri(`${dim}Suggestion`)),
    add(`${dim}suggestedKind`, literal(s.kind)),
    add(`${dim}suggestedFrom`, iri(s.from)),
    add(`${dim}suggestedTo`, iri(s.to)),
    add(`${dim}suggestedIn`, iri(scope)),
    add(`${dim}confidence`, literal(String(s.confidence), { datatype: `${xsd}decimal` })),
    add(`${dim}inferredBy`, literal(method)),
    ...(s.reason ? [add(`${dim}reason`, literal(s.reason))] : [])
  ]
}
