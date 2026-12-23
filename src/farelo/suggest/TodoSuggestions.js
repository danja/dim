import { iri, literal } from '../../common/store/SPARQLHelper.js'
import QueryService from '../../common/store/QueryService.js'
import { TaskError } from '../tasks.js'
import { STATUS } from './rdf.js'
import { todoSuggestions } from './todoItems.js'

/**
 * Tasks from the TODO.md files of active projects' clones, as last scanned
 * (bin/clones.js). Nothing is copied until the user adds one; the decision is
 * kept with those on suggested links, in graph:facet/farelo.
 */
export class TodoSuggestions {
  constructor ({ client, repository, tasks, projects, clones, queries = new QueryService() }) {
    if (!client || !repository || !tasks || !projects || !clones) throw new Error('TodoSuggestions needs a client, a Repository, and the task, project and clone stores')
    Object.assign(this, { client, repository, tasks, projects, clones, queries })
  }

  /** → [{ project, clone, items: [{ iri, title, text, status }] }] */
  async list () {
    const [entries, inactive, clones, tasks, rows] = await Promise.all([
      this.projects.list(), this.projects.inactive(), this.clones.list(), this.tasks.list(),
      this.client.select(this.queries.get('farelo/suggestion-decisions', { graph: iri(await this.tasks.graph()) }))
    ])
    return todoSuggestions({
      entries: entries.filter(({ project }) => project.status !== 'done' && !inactive.has(project.iri)),
      clones,
      tasks,
      decided: new Map(rows.map(r => [r.suggestion, r.status]))
    })
  }

  /** accepted (→ a new task), rejected, or proposed (undo a rejection). → { status, task } */
  async decide (suggestionIri, decision, { actor }) {
    if (!['accepted', 'rejected', 'proposed'].includes(decision)) throw new TaskError('A decision is accepted, rejected or proposed')
    const found = (await this.list()).flatMap(g => g.items.map(item => ({ ...g, item }))).find(x => x.item.iri === suggestionIri)
    if (!found) throw new TaskError('No such TODO item, or it is a task already', 404)
    const { project, clone, item } = found
    const task = decision !== 'accepted'
      ? null
      : await this.tasks.create({ title: item.title, note: `${item.text === item.title ? '' : `${item.text}\n\n`}From TODO.md in ${clone.name}.`, project: project.id }, actor)
    await this.repository.replace({
      graph: await this.tasks.graph(),
      subject: item.iri,
      predicates: [STATUS],
      triples: decision === 'proposed' ? [] : [`${iri(item.iri)} ${iri(STATUS)} ${literal(decision)} .`],
      actor,
      summary: `${decision} TODO item: ${item.title.slice(0, 60)}`
    })
    return { status: decision, task }
  }
}

export default TodoSuggestions
