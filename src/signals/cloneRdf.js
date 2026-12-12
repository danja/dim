import { NAMESPACES } from '../common/rdf/NamespaceManager.js'
import { iri, literal, typedLiteral } from '../common/store/SPARQLHelper.js'

/** Clone records as triples (graph:source/clones). */

const { dim, rdf, rdfs } = NAMESPACES

export const cloneIri = name => `${dim}clone/${String(name).toLowerCase().replace(/[^a-z0-9._-]+/g, '-')}`

export function cloneTriples (c, scannedAt) {
  const s = iri(cloneIri(c.name))
  const add = (p, o) => `${s} ${iri(dim + p)} ${o} .`
  const triples = [
    `${s} ${iri(rdf + 'type')} ${iri(dim + 'Clone')} .`,
    `${s} ${iri(rdfs + 'label')} ${literal(c.name)} .`,
    add('clonePath', literal(c.path)),
    add('uncommitted', typedLiteral(c.uncommitted)),
    add('scannedAt', typedLiteral(new Date(scannedAt)))
  ]
  if (c.repository) triples.push(add('repository', iri(c.repository)))
  if (c.branch) triples.push(add('branch', literal(c.branch)))
  if (c.ahead != null) triples.push(add('ahead', typedLiteral(c.ahead)))
  if (c.behind != null) triples.push(add('behind', typedLiteral(c.behind)))
  if (c.lastCommitAt) triples.push(add('lastCommitAt', typedLiteral(new Date(c.lastCommitAt))))
  if (c.lastCommitMessage) triples.push(add('lastCommitMessage', literal(c.lastCommitMessage)))
  for (const item of c.todo ?? []) triples.push(add('todoItem', literal(item)))
  for (const item of c.inbox ?? []) triples.push(add('inboxItem', literal(item)))
  return triples
}
