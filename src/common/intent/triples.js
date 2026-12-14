import { NAMESPACES } from '../rdf/NamespaceManager.js'
import { iri, literal } from '../store/SPARQLHelper.js'
import { interestId } from './rules.js'

/** Interests as triple groups, one group per interest (graph:alignment/intent). */

const { dim, rdf, dcterms } = NAMESPACES
export const INTENT_SCHEME = `${dim}intent-kinds`
export const interestIri = i => `${dim}interest/${interestId(i)}`

export function interestTriples (interests, { method, status = 'proposed' }) {
  const decimal = n => literal(Number(n).toFixed(2), { datatype: 'http://www.w3.org/2001/XMLSchema#decimal' })
  return interests.map(i => {
    const s = iri(interestIri(i))
    const p = name => iri(dim + name)
    const g = [
      `${s} ${iri(rdf + 'type')} ${p('Interest')} .`,
      `${s} ${p('interestIn')} ${iri(i.subject)} .`,
      `${s} ${p('purpose')} ${iri(`${dim}intent-${i.purpose}`)} .`,
      `${s} ${p('confidence')} ${decimal(i.confidence)} .`,
      `${s} ${p('inferredBy')} ${literal(method)} .`,
      `${s} ${p('interestStatus')} ${literal(status)} .`
    ]
    if (i.towards) g.push(`${s} ${p('towards')} ${iri(i.towards)} .`)
    // When the interest held, if known: for a post, its date.
    if (i.date) g.push(`${s} ${iri(dcterms + 'date')} ${literal(i.date, { datatype: 'http://www.w3.org/2001/XMLSchema#date' })} .`)
    if (i.reason) g.push(`${s} ${p('reason')} ${literal(i.reason.slice(0, 200))} .`)
    for (const e of i.evidence) g.push(`${s} ${p('evidence')} ${iri(e)} .`)
    for (const t of i.evidenceText) g.push(`${s} ${p('evidenceText')} ${literal(t.slice(0, 200))} .`)
    return g
  })
}
