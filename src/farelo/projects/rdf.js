import { NAMESPACES } from '../../common/rdf/NamespaceManager.js'
import { iri, literal, typedLiteral } from '../../common/store/SPARQLHelper.js'

/**
 * Project details (Phase 15): triples on the dim:Project resource itself,
 * beside the task triples. ProjectStore owns these predicates and TaskStore
 * owns the task's, so neither write disturbs the other.
 */

const { dim } = NAMESPACES

export const PP = Object.freeze({
  kind: dim + 'projectKind',
  state: dim + 'projectStatus',
  goal: dim + 'goal',
  why: dim + 'why',
  reviewEvery: dim + 'reviewEvery',
  reviewedAt: dim + 'reviewedAt',
  repository: dim + 'repository',
  clonePath: dim + 'clonePath'
})

export const PROJECT_PREDICATES = Object.freeze(Object.values(PP))

/** details: { kind, state, goal, why, reviewEvery, reviewedAt, repository, clonePath }, nulls left out. */
export function projectTriples (subject, d) {
  const s = iri(subject)
  const add = (p, o) => `${s} ${iri(p)} ${o} .`
  const triples = []
  for (const key of ['kind', 'state', 'goal', 'why', 'clonePath']) if (d[key]) triples.push(add(PP[key], literal(d[key])))
  if (d.reviewEvery != null) triples.push(add(PP.reviewEvery, typedLiteral(d.reviewEvery)))
  if (d.reviewedAt) triples.push(add(PP.reviewedAt, typedLiteral(new Date(d.reviewedAt))))
  if (d.repository) triples.push(add(PP.repository, iri(d.repository)))
  return triples
}
