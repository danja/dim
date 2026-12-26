import { iri, literal, insertDataQuery } from '../../common/store/SPARQLHelper.js'
import QueryService from '../../common/store/QueryService.js'
import GraphRegistry from '../../common/store/GraphRegistry.js'
import { TaskError } from '../tasks.js'
import { reaches } from './model.js'
import { STATUS, suggestionTriples } from './rdf.js'

/**
 * Links a model suggested (bin/suggest-links.js), and the decisions on them.
 * Suggestions are derived (graph:alignment/suggested-links, read fresh, so a
 * run shows without a restart). Decisions are the user's (graph:facet/farelo),
 * keyed by the suggestion's IRI, so a rerun doesn't ask again. Accepting one
 * makes the link where such links live: "waits on" on the task, "helps" as an
 * item in the Goals outline.
 */

const ID = 'suggested-links'
export const DECISIONS = Object.freeze(['accepted', 'reversed', 'rejected', 'proposed'])

export class SuggestionStore {
  /** tasks: TaskStore. projects: ProjectStore. goals: GoalStore. */
  constructor ({ client, repository, tasks, projects, goals, queries = new QueryService() }) {
    if (!client || !repository || !tasks || !projects || !goals) throw new Error('SuggestionStore needs a client, a Repository, and the task, project and goal stores')
    Object.assign(this, { client, repository, tasks, projects, goals, queries })
    this.graph = GraphRegistry.graphIri('alignment', ID)
  }

  /** Replace what was suggested in one scope. → how many */
  async replaceScope (scope, suggestions, { method }) {
    const registry = this.repository.registry
    if (!(await registry.isRegistered('alignment', ID))) {
      await registry.register({ kind: 'alignment', id: ID, licence: 'personal-data', derivedFrom: 'graph:facet/farelo', comment: 'Links between tasks and projects suggested by a local model (bin/suggest-links.js). Proposed, not asserted.' })
    }
    const triples = suggestions.flatMap(s => suggestionTriples(s, { scope, method }))
    await this.client.update([
      this.queries.get('farelo/suggestions-clear', { graph: iri(this.graph), scope: iri(scope) }),
      ...(triples.length ? [insertDataQuery(this.graph, triples)] : [])
    ].join(' ;\n'))
    return suggestions.length
  }

  async #edges (kind) {
    if (kind === 'helps') return (await this.goals.current()).edges
    return (await this.tasks.list()).flatMap(t => (t.dependsOn ?? []).map(to => ({ from: t.iri, to })))
  }

  /**
   * → [{ iri, kind, from: task, to: task, reason, confidence, by, status }],
   * surest first. Left out: links that exist by now, either way round, and
   * any with a task that is done, gone or in a project that isn't active.
   */
  async list () {
    const [rows, decided, tasks, inactive, waits, helps] = await Promise.all([
      this.client.select(this.queries.get('farelo/suggestions', { graph: iri(this.graph) })),
      this.client.select(this.queries.get('farelo/suggestion-decisions', { graph: iri(await this.tasks.graph()) })),
      this.tasks.list(), this.projects.inactive(), this.#edges('dependsOn'), this.#edges('helps')
    ])
    const status = new Map(decided.map(r => [r.suggestion, r.status]))
    const byIri = new Map(tasks.filter(t => t.status !== 'done' && !inactive.has(t.iri)).map(t => [t.iri, t]))
    const linked = (a, b, edges) => edges.some(e => (e.from === a && e.to === b) || (e.from === b && e.to === a))
    return rows
      .filter(r => byIri.has(r.from) && byIri.has(r.to) && !linked(r.from, r.to, r.kind === 'helps' ? helps : waits))
      .map(r => ({ iri: r.suggestion, kind: r.kind, from: byIri.get(r.from), to: byIri.get(r.to), reason: r.reason ?? null, confidence: Number(r.confidence), by: r.by, status: status.get(r.suggestion) ?? 'proposed' }))
      .sort((a, b) => b.confidence - a.confidence || a.iri.localeCompare(b.iri))
  }

  /** Those still to decide. */
  async pending () {
    return (await this.list()).filter(s => s.status === 'proposed')
  }

  async #link (kind, from, to, actor) {
    if (reaches(to.iri, from.iri, await this.#edges(kind))) throw new TaskError(`That would go round in a circle: "${to.title}" already leads to "${from.title}"`, 409)
    if (kind === 'helps') return this.goals.addHelp({ from, to, actor })
    return this.tasks.update(from, { dependsOn: [...from.dependsOn, to.iri] }, actor)
  }

  /** accepted, reversed (the other way round), rejected, or proposed (undo a rejection). */
  async decide (suggestionIri, decision, { actor }) {
    if (!DECISIONS.includes(decision)) throw new TaskError(`A decision is ${DECISIONS.join(', ')}`)
    const s = (await this.list()).find(x => x.iri === suggestionIri)
    if (!s) throw new TaskError('No such suggestion, or it no longer applies', 404)
    // The link first: if it's refused, the suggestion stays open.
    if (decision === 'accepted') await this.#link(s.kind, s.from, s.to, actor)
    if (decision === 'reversed') await this.#link(s.kind, s.to, s.from, actor)
    await this.repository.replace({
      graph: await this.tasks.graph(),
      subject: s.iri,
      predicates: [STATUS],
      triples: decision === 'proposed' ? [] : [`${iri(s.iri)} ${iri(STATUS)} ${literal(decision)} .`],
      actor,
      summary: `${decision} suggested link: ${s.kind}`
    })
    return { ...s, status: decision }
  }
}

export default SuggestionStore
