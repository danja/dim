import { redirect, send, sendHtml, sendText } from '../../common/http/respond.js'
import { negotiate, prefersMarkdown } from '../../common/http/negotiate.js'
import { writeRoute } from '../../common/http/write.js'
import { projectOverview } from '../projects/overview.js'
import { noProject, projectsMarkdown, projectsOf } from '../projects/byRepository.js'
import { renderProjects, renderReview } from './projectsPage.js'
import { taskPath } from './common.js'

/**
 * Projects (Phase 15): the projects page, reviews one at a time, a new
 * project (from scratch or from a clone), and project details on a project.
 * clones: a CloneStore, or null; a failing one shows no clones.
 */

const ID = '(t[a-f0-9]+)'
const FIELDS = ['kind', 'state', 'goal', 'why', 'reviewEvery', 'repository', 'clonePath']
const pick = body => Object.fromEntries(FIELDS.filter(k => k in body).map(k => [k, body[k]]))
const notFound = () => Object.assign(new Error('No such task'), { status: 404 })

export function registerProjectRoutes (router, { store, projects, clones = null, now = () => new Date(), tabs }) {
  const find = async id => (await store.get(id)) ?? Promise.reject(notFound())
  const gather = async () => {
    const [list, tasks, scan] = await Promise.all([projects.list(), store.list(), clones ? clones.list().catch(() => []) : []])
    const scanned = scan.map(c => c.scannedAt).sort().at(-1) ?? null
    return { overview: projectOverview({ projects: list, tasks, clones: scan, now: now() }), tasks, scanned }
  }

  router.get(/^\/farelo\/projects(\.json)?\/?$/, async ({ request, response, url, match, session }) => {
    const { overview, tasks, scanned } = await gather()
    if (url.searchParams.has('repository')) {
      const entries = overview.groups.flatMap(([, list]) => list)
      const found = projectsOf(url.searchParams.get('repository'), { entries, tasks })
      if (!found.projects.length) return send(response, 404, noProject(found, entries))
      if (!match[1] && prefersMarkdown(request.headers.accept)) return sendText(response, 200, projectsMarkdown(found), 'text/markdown; charset=utf-8')
      return negotiate(match[1], request.headers.accept) === 'html' ? redirect(response, 303, found.projects[0].href) : send(response, 200, found)
    }
    if (negotiate(match[1], request.headers.accept) !== 'html') {
      const brief = e => ({ id: e.project.id, title: e.project.title, state: e.state, details: e.details, reviewDue: e.review.due, lastActivity: e.lastActivity, clone: e.clone })
      return send(response, 200, { projects: overview.groups.flatMap(([, list]) => list.map(brief)), due: overview.due.map(e => e.project.id), unclaimed: overview.unclaimed, others: overview.others, scanned })
    }
    return sendHtml(response, 200, renderProjects({ overview, scanned, tabs, session }))
  })

  router.get('/farelo/projects/review', async ({ response, url, session }) => {
    const skipped = String(url.searchParams.get('skip') ?? '').split(',').filter(Boolean)
    const { overview } = await gather()
    const due = overview.due.filter(e => !skipped.includes(e.project.id))
    return sendHtml(response, 200, renderReview({ entry: due[0] ?? null, remaining: due.length, skipped, tabs, session }))
  })

  router.add(['POST'], '/farelo/projects', writeRoute(async ({ body, identity }) => {
    const { project, details } = await projects.create({ title: body.title, ...pick(body) }, identity.user)
    return { redirect: taskPath(project), json: { ok: true, project, details } }
  }))

  router.add(['POST'], new RegExp(`^/farelo/task/${ID}/project$`), writeRoute(async ({ match, body, identity }) => {
    const project = await find(match[1])
    const details = await projects.update(project, pick(body), identity.user)
    return { redirect: taskPath(project), json: { ok: true, details } }
  }))

  router.add(['POST'], new RegExp(`^/farelo/task/${ID}/reviewed$`), writeRoute(async ({ match, body, identity }) => {
    const project = await find(match[1])
    const details = await projects.reviewed(project, pick(body), identity.user)
    return { redirect: '/farelo/projects/review', json: { ok: true, details } }
  }))
}

export default registerProjectRoutes
