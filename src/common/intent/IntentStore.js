import { NAMESPACES } from '../rdf/NamespaceManager.js'
import { iri, literal } from '../store/SPARQLHelper.js'
import QueryService from '../store/QueryService.js'

/**
 * The derived interests (docs/intent.md) in memory, with Danny's decisions
 * on them. Decisions go in the bookmarks' own graph (graph:facet/gnamgnam),
 * keyed by the interest's IRI, which is stable across reruns of the passes.
 * Accepting one also writes the plain statements on the item:
 * dim:savedFor <kind> (dim:writtenFor for Danny's own posts) and, if it
 * has one, dim:servesProject <project>.
 * After bin/intent.js or bin/intent-model.js --write, restart the server.
 */

const { dim } = NAMESPACES
export const STATUSES = ['accepted', 'rejected', 'proposed']
export const SOURCES = { rules: 'rules', model: 'model:', writing: 'writing:' }
const WRITING = new Set(['record', 'explain', 'thinkAloud', 'announce', 'argue'])
/** May be relied on without asking: accepted, or from the rules (Danny's own filing), not rejected. */
export const usable = i => i.status === 'accepted' || (i.status === 'proposed' && i.by.startsWith('rules'))
const kindOf = purpose => String(purpose).replace(`${dim}intent-`, '')

export class IntentStore {
  constructor ({ client, repository, queries = new QueryService() }) {
    this.client = client
    this.repository = repository
    this.queries = queries
    this.byIri = new Map()
    this.bySubject = new Map()
    this.loaded = null
  }

  ready () {
    this.loaded ??= this.#load().catch(error => { this.loaded = null; throw error })
    return this.loaded
  }

  async #graph () { return this.repository.facetGraph('gnamgnam') }

  async #load () {
    const byIri = new Map()
    for (const r of await this.client.select(this.queries.get('intent/all', {}))) {
      let i = byIri.get(r.interest)
      if (!i) {
        i = { iri: r.interest, subject: r.in, purpose: kindOf(r.purpose), towards: r.towards ?? null, reason: r.reason ?? null, confidence: Number(r.confidence), by: r.by, evidence: [], evidenceText: [], status: 'proposed' }
        byIri.set(r.interest, i)
      }
      if (r.evidence && !i.evidence.includes(r.evidence)) i.evidence.push(r.evidence)
      if (r.evidenceText && !i.evidenceText.includes(r.evidenceText)) i.evidenceText.push(r.evidenceText)
    }
    const graph = await this.#graph()
    for (const r of await this.client.select(this.queries.get('intent/decisions', { graph: iri(graph) }))) {
      if (byIri.has(r.interest) && STATUSES.includes(r.status)) byIri.get(r.interest).status = r.status
    }
    const bySubject = new Map()
    for (const i of byIri.values()) {
      if (!bySubject.has(i.subject)) bySubject.set(i.subject, [])
      bySubject.get(i.subject).push(i)
    }
    for (const list of bySubject.values()) list.sort((a, b) => b.confidence - a.confidence)
    const byTowards = new Map()
    for (const i of byIri.values()) {
      if (!i.towards) continue
      if (!byTowards.has(i.towards)) byTowards.set(i.towards, [])
      byTowards.get(i.towards).push(i)
    }
    this.byIri = byIri
    this.bySubject = bySubject
    this.byTowards = byTowards
  }

  /** An item's interests, the most confident first, rejected ones last. */
  async of (subject) {
    await this.ready()
    return [...(this.bySubject.get(subject) ?? [])].sort((a, b) => (a.status === 'rejected') - (b.status === 'rejected'))
  }

  /**
   * What was saved or written for a project (or heading), that can be relied
   * on: accepted, or the rules' (Danny's own filing). Accepted first.
   */
  async towards (target, { purposes = null } = {}) {
    await this.ready()
    return (this.byTowards?.get(target) ?? [])
      .filter(i => usable(i) && (!purposes || purposes.includes(i.purpose)))
      .sort((a, b) => (b.status === 'accepted') - (a.status === 'accepted') || b.confidence - a.confidence)
  }

  async get (interestIri) { await this.ready(); return this.byIri.get(interestIri) ?? null }

  /** Undecided interests to review. from: a key of SOURCES, or null for all; the most confident first. */
  async queue ({ from = null, purpose = null, limit = 10, offset = 0 } = {}) {
    await this.ready()
    const fits = i => i.status === 'proposed' &&
      (!from || i.by.startsWith(SOURCES[from])) &&
      (!purpose || i.purpose === purpose)
    const all = [...this.byIri.values()].filter(fits).sort((a, b) => b.confidence - a.confidence || a.iri.localeCompare(b.iri))
    return { total: all.length, items: all.slice(offset, offset + limit) }
  }

  async counts () {
    await this.ready()
    const out = { proposed: 0, accepted: 0, rejected: 0, items: this.bySubject.size }
    for (const i of this.byIri.values()) out[i.status]++
    return out
  }

  /** Accept, reject, or undo (proposed) a decision. */
  async decide (interestIri, status, { actor }) {
    if (!STATUSES.includes(status)) throw Object.assign(new Error(`A decision is ${STATUSES.join(', ')}`), { status: 400 })
    const i = await this.get(interestIri)
    if (!i) throw Object.assign(new Error('No such interest'), { status: 404 })
    const graph = await this.#graph()
    const p = name => `${dim}${name}`
    await this.repository.replace({
      graph,
      subject: i.iri,
      predicates: [p('interestStatus')],
      triples: status === 'proposed' ? [] : [`${iri(i.iri)} ${iri(p('interestStatus'))} ${literal(status)} .`],
      actor,
      summary: `${status} why saved: ${i.purpose}`
    })
    const plain = [`${iri(i.subject)} ${iri(p(WRITING.has(i.purpose) ? 'writtenFor' : 'savedFor'))} ${iri(`${dim}intent-${i.purpose}`)} .`]
    if (i.towards) plain.push(`${iri(i.subject)} ${iri(p('servesProject'))} ${iri(i.towards)} .`)
    if (status === 'accepted' && i.status !== 'accepted') await this.repository.add({ graph, subject: i.subject, triples: plain, actor, summary: 'saved for' })
    if (status !== 'accepted' && i.status === 'accepted') {
      // Keep what another accepted interest in the same item still says.
      const others = (this.bySubject.get(i.subject) ?? []).filter(o => o !== i && o.status === 'accepted')
      const still = t => others.some(o => t.includes(`intent-${o.purpose}>`) || (o.towards && t.includes(`<${o.towards}>`)))
      const gone = plain.filter(t => !still(t))
      if (gone.length) await this.repository.remove({ graph, subject: i.subject, triples: gone, actor, summary: 'no longer saved for' })
    }
    i.status = status
    return i
  }
}

export default IntentStore
