import logger from 'loglevel'
import { iri, dropGraphQuery, insertDataQuery } from '../store/SPARQLHelper.js'
import GraphRegistry from '../store/GraphRegistry.js'
import { GOALS_CONFIG } from '../../../config/preferences.js'
import { outlineGoals } from './outlineGoals.js'
import { goalTriples } from './goalRdf.js'
import { utilities, strongestRoute } from './utility.js'

/**
 * What everything is for. The goals are an outline (GOALS_CONFIG.outline),
 * edited in Trestle like any other; this reads it as a graph (outlineGoals)
 * and keeps a copy as RDF in graph:alignment/goals, replaced whenever the
 * outline changes. Reads always come from the outline, so they can't be stale.
 */

const ID = 'goals'
const EMPTY = Object.freeze({ edges: [], labels: new Map(), goals: new Set(), places: new Map(), roots: [], empty: [] })
// A task is worth what its project is.
const PART_OF = 1

export class GoalStore {
  /** outlines: an OutlineStore. registry: a GraphRegistry. */
  constructor ({ client, registry, outlines, config = GOALS_CONFIG, origin = null }) {
    if (!client || !registry || !outlines) throw new Error('GoalStore needs a client, a GraphRegistry and the OutlineStore')
    Object.assign(this, { client, registry, outlines, config, origin })
    this.graph = GraphRegistry.graphIri('alignment', ID)
    this.facets = null // FacetRegistry, set when routes mount: links in titles → resources
    this.written = null
    this.queue = Promise.resolve()
    outlines.onChange = outline => { if (outline.slug === config.outline) return this.sync() }
  }

  /** The goals as they stand in the outline; empty when there is no such outline. */
  async current () {
    const outline = await this.outlines.outline(this.config.outline)
    return outline ? outlineGoals(outline, { registry: this.facets, origin: this.origin }) : EMPTY
  }

  /** Where the goals are edited, or null when there is no such outline. */
  async href () {
    return (await this.outlines.outline(this.config.outline)) ? `/trestle/outline/${this.config.outline}` : null
  }

  /** Bring the RDF copy up to date. One at a time; a failure is logged and never fails the edit behind it. */
  sync () {
    this.queue = this.queue.then(() => this.#write()).catch(error => {
      this.written = null
      logger.warn('[goals] could not update graph:alignment/goals:', error.message)
    })
    return this.queue
  }

  async #write () {
    const triples = goalTriples(await this.current()).flat()
    const text = triples.join('\n')
    if (text === this.written) return
    if (!(await this.registry.isRegistered('alignment', ID))) {
      if (!triples.length) return
      await this.registry.register({ kind: 'alignment', id: ID, licence: 'personal-data', derivedFrom: 'graph:facet/trestle', comment: `What helps what (prj:helps), from the outline "${this.config.outline}"` })
    }
    // One request, so no reader sees the graph empty in between.
    await this.client.update([dropGraphQuery(this.graph), ...(triples.length ? [insertDataQuery(this.graph, triples)] : [])].join(' ;\n'))
    this.written = text
  }

  /** Say that one task or project helps another: an item under the other's in the outline. */
  async addHelp ({ from, to, actor }) {
    const outline = await this.outlines.outline(this.config.outline)
    const place = (await this.current()).places.get(to.iri)?.[0]
    if (!outline || !place) throw Object.assign(new Error(`"${to.title}" isn't in the Goals outline yet: add it there first`), { status: 409 })
    // Brackets would end the link early.
    const label = from.title.replace(/[[\]]/g, '')
    return this.outlines.createNode(outline, { parent: place, title: `[${label}](/farelo/task/${from.id})`, actor })
  }

  /** What one resource helps directly, for its page. → [{ iri, label, strength }] */
  async helpedBy (resourceIri) {
    const { edges, labels } = await this.current()
    return edges.filter(e => e.from === resourceIri).map(e => ({ iri: e.to, label: labels.get(e.to), strength: e.strength }))
  }

  /**
   * How much each task helps: the outline's edges, plus each task → its
   * project, plus each unfinished prerequisite → the tasks waiting on it.
   * tasks: live tasks; inactive: iris of those in paused, someday or done projects.
   * → { of (iri) → { value, route: [label] }, empty, roots }
   */
  async forTasks (tasks, { inactive = new Set() } = {}) {
    const { edges, labels, roots, empty } = await this.current()
    if (!roots.length) return null
    const { strengths, neededBy } = this.config
    const all = edges.map(e => ({ from: e.from, to: e.to, weight: strengths[e.strength] }))
    const names = new Map(labels)
    for (const t of tasks) {
      if (!names.has(t.iri)) names.set(t.iri, t.title)
      if (t.status === 'done' || inactive.has(t.iri)) continue
      if (t.project) all.push({ from: t.iri, to: t.project, weight: PART_OF })
      for (const dep of t.dependsOn ?? []) all.push({ from: dep, to: t.iri, weight: neededBy })
    }
    const worth = utilities(all, roots)
    return {
      empty,
      of: resource => {
        const value = worth.get(resource) ?? 0
        return { value, route: value ? strongestRoute(resource, all, roots).map(i => names.get(i) ?? iri(i)) : [] }
      }
    }
  }
}

export default GoalStore
