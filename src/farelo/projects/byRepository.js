import { webUrl } from '../../common/links/repoUrl.js'
import { STATE_LABELS, comparePriority } from '../tasks.js'
import { ProjectError, stateOfProject } from './rules.js'

/**
 * The projects of one repository with their open tasks, pure: for an agent
 * working in a clone, which knows the remote and not DIM's ids. Matched on the
 * URL, because clone paths differ between machines. A project with only a clone
 * path matches through the clone scan.
 */

const OPEN = ['doing', 'todo', 'blocked', 'backlog'] // what matters now, first
const same = (a, b) => Boolean(a && b) && a.toLowerCase() === b.toLowerCase()

/** entries: from projectEntry. → { repository, projects: [{ id, title, state, goal, href, tasks }] } */
export function projectsOf (given, { entries, tasks }) {
  const repository = webUrl(given)
  if (!repository) throw new ProjectError('repository must be a web or git URL')
  const projects = entries
    .filter(e => same(e.details?.repository, repository) || same(e.clone?.repository, repository))
    .map(({ project, details }) => ({
      id: project.id,
      title: project.title,
      state: stateOfProject(details),
      goal: details?.goal ?? null,
      href: `/farelo/task/${project.id}`,
      tasks: tasks
        .filter(t => t.project === project.iri && OPEN.includes(t.status))
        .sort((a, b) => OPEN.indexOf(a.status) - OPEN.indexOf(b.status) || comparePriority(a, b))
        .map(t => ({ id: t.id, title: t.title, status: t.status, priority: t.priority, due: t.due ?? null, href: `/farelo/task/${t.id}` }))
    }))
  return { repository, projects }
}

/** What to do when nothing matched. A project of the same name is only suggested: names prove nothing. */
export function noProject ({ repository }, entries) {
  const name = repository.split('/').at(-1)
  const alike = entries.filter(e => same(e.project.title, name)).map(e => ({ title: e.project.title, href: `/farelo/task/${e.project.id}` }))
  return {
    error: `No project in DIM has the repository ${repository}. Set the repository on its project page, or add a project at /farelo/projects`,
    ...(alike.length ? { sameName: alike } : {})
  }
}

const oneLine = s => String(s).replace(/\s+/g, ' ').trim()

export function projectsMarkdown ({ projects }) {
  return projects.map(p => [
    `# ${oneLine(p.title)} (${p.state})`,
    p.href,
    ...(p.goal ? [`Goal: ${oneLine(p.goal)}`] : []),
    ...(p.tasks.length ? [] : ['', 'No open tasks.']),
    ...OPEN.filter(s => p.tasks.some(t => t.status === s)).flatMap(s => [
      '', `## ${STATE_LABELS[s]}`, '',
      ...p.tasks.filter(t => t.status === s).map(t => `- ${oneLine(t.title)} (priority ${t.priority}${t.due ? `, due ${t.due}` : ''}) ${t.href}`)
    ])
  ].join('\n')).join('\n\n')
}
