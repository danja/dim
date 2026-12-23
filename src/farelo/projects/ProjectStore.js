import { iri } from '../../common/store/SPARQLHelper.js'
import QueryService from '../../common/store/QueryService.js'
import { PROJECT_PREDICATES, projectTriples } from './rdf.js'
import { EMPTY, applyDetails, inactiveTasks, ProjectError } from './rules.js'

/**
 * Project details (Phase 15) for the TaskStore's projects: kind, status,
 * goal, why, review cadence and last review, repository and clone. Held in
 * memory (loaded once) and written through the Repository, on the project's
 * own resource in graph:facet/farelo.
 */
export class ProjectStore {
  constructor ({ client, repository, tasks, queries = new QueryService(), now = () => new Date() }) {
    if (!client || !repository || !tasks) throw new Error('ProjectStore needs a client, a Repository and the TaskStore')
    Object.assign(this, { client, repository, tasks, queries, now })
    this.details = null
  }

  async #all () {
    if (this.details) return this.details
    const rows = await this.client.select(this.queries.get('farelo/projects', { graph: iri(await this.tasks.graph()) }))
    this.details = new Map(rows.map(r => [r.project, {
      kind: r.kind ?? null,
      state: r.state ?? null,
      goal: r.goal ?? null,
      why: r.why ?? null,
      reviewEvery: r.reviewEvery != null ? Number(r.reviewEvery) : null,
      reviewedAt: r.reviewedAt ?? null,
      repository: r.repository ?? null,
      clonePath: r.clonePath ?? null
    }]))
    return this.details
  }

  /** Live projects, each as { project (the task), details }. */
  async list () {
    const all = await this.#all()
    return (await this.tasks.list()).filter(t => t.isProject)
      .map(project => ({ project, details: all.get(project.iri) ?? { ...EMPTY } }))
  }

  /** iris of the tasks in projects that aren't active: not for "What next?" or the dice. */
  async inactive () {
    return inactiveTasks(await this.tasks.list(), await this.#all())
  }

  async get (project) {
    return (await this.#all()).get(project.iri) ?? { ...EMPTY }
  }

  /** Change some details. → the new details. */
  async update (project, fields, actor, { summary = null } = {}) {
    return this.#save(project, applyDetails(await this.get(project), fields), actor, summary ?? `project ${Object.keys(fields).join(', ')}`)
  }

  /** Record a review, with any details changed during it. */
  async reviewed (project, fields, actor) {
    const next = { ...applyDetails(await this.get(project), fields), reviewedAt: this.now().toISOString() }
    return this.#save(project, next, actor, `reviewed project: ${project.title.slice(0, 60)}`)
  }

  async #save (project, next, actor, summary) {
    if (!project.isProject) throw new ProjectError('Only a project has project details; mark the task as a project first')
    await this.repository.replace({ graph: await this.tasks.graph(), subject: project.iri, predicates: PROJECT_PREDICATES, triples: projectTriples(project.iri, next), actor, summary })
    ;(await this.#all()).set(project.iri, next)
    return next
  }

  /** A new project: the task (marked as a project), then its details. → { project, details } */
  async create ({ title, ...fields }, actor) {
    const project = await this.tasks.create({ title, isProject: true }, actor)
    const wanted = Object.fromEntries(Object.entries(fields).filter(([, v]) => v != null && v !== ''))
    const details = Object.keys(wanted).length ? await this.update(project, wanted, actor) : { ...EMPTY }
    return { project, details }
  }
}

export default ProjectStore
