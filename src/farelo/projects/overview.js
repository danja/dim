import { PROJECT_CONFIG } from '../../../config/preferences.js'
import { cloneFor, isOwnClone, lastActivity, reviewStatus, stateOfProject, unclaimedClones, PROJECT_STATES } from './rules.js'

/**
 * Everything the projects pages show, assembled once, pure: each project
 * with its details, clone, review status, progress and last activity; the
 * queue of reviews; and the clones no project claims.
 */

const DAY = 86400000

export function projectEntry ({ project, details }, { tasks, clones, now = new Date(), config = PROJECT_CONFIG }) {
  const clone = cloneFor(details, clones)
  const children = tasks.filter(t => t.project === project.iri)
  const last = lastActivity({ project, tasks, details, clone })
  const idleDays = last ? Math.max(0, Math.floor((now - Date.parse(last)) / DAY)) : null // a clock ahead is today
  const state = stateOfProject(details)
  return {
    project,
    details,
    state,
    clone,
    review: reviewStatus(details, now, config),
    total: children.length,
    done: children.filter(t => t.status === 'done').length,
    lastActivity: last,
    idleDays,
    quiet: state === 'active' && idleDays != null && idleDays >= config.quietDays
  }
}

/**
 * → { groups: [[state, entries]], due: entries (oldest review first),
 *     unclaimed: own clones no project claims, others: other people's }
 */
export function projectOverview ({ projects, tasks, clones = [], now = new Date(), config = PROJECT_CONFIG }) {
  const entries = projects.map(p => projectEntry(p, { tasks, clones, now, config }))
  const recent = (a, b) => (b.lastActivity ?? '').localeCompare(a.lastActivity ?? '') || a.project.title.localeCompare(b.project.title)
  const groups = PROJECT_STATES.map(state => [state, entries.filter(e => e.state === state).sort(recent)]).filter(([, list]) => list.length)
  const due = entries.filter(e => e.review.due)
    .sort((a, b) => (a.details.reviewedAt ?? '').localeCompare(b.details.reviewedAt ?? '') || a.project.title.localeCompare(b.project.title))
  const free = unclaimedClones(clones, projects.map(p => p.details))
  return { groups, due, unclaimed: free.filter(c => isOwnClone(c, config.owners)), others: free.filter(c => !isOwnClone(c, config.owners)) }
}
