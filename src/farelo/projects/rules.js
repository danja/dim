import { PROJECT_CONFIG } from '../../../config/preferences.js'
import { webUrl, repoOwner } from '../../common/links/repoUrl.js'

/**
 * Projects, pure: their details checked and normalised, when each is due a
 * review, and how recently anything happened in it. A project is a task
 * marked as one; its details are optional, and a project without them is
 * active, of unknown kind.
 */

export const KINDS = Object.freeze(['software', 'real-world'])
export const PROJECT_STATES = Object.freeze(['active', 'paused', 'someday', 'done'])
export const PROJECT_STATE_LABELS = Object.freeze({ active: 'Active', paused: 'Paused', someday: 'Someday', done: 'Done' })
const DAY = 86400000

export class ProjectError extends Error {
  constructor (message, status = 400) {
    super(message)
    this.name = 'ProjectError'
    this.status = status
  }
}

export const EMPTY = Object.freeze({ kind: null, state: null, goal: null, why: null, reviewEvery: null, reviewedAt: null, repository: null, clonePath: null })

const text = (value, max, name) => {
  const s = String(value ?? '').replace(/\r\n/g, '\n').trim()
  if (s.length > max) throw new ProjectError(`${name} is at most ${max} characters`)
  return s || null
}

/** Form or JSON fields over current details → new details. Only the fields given change. */
export function applyDetails (current, fields) {
  const next = { ...EMPTY, ...current }
  if ('kind' in fields) {
    next.kind = fields.kind ? String(fields.kind) : null
    if (next.kind && !KINDS.includes(next.kind)) throw new ProjectError(`Kind must be ${KINDS.join(' or ')}`)
  }
  if ('state' in fields) {
    next.state = fields.state ? String(fields.state) : null
    if (next.state && !PROJECT_STATES.includes(next.state)) throw new ProjectError(`Status must be one of ${PROJECT_STATES.join(', ')}`)
  }
  if ('goal' in fields) next.goal = text(fields.goal, 500, 'The goal')
  if ('why' in fields) next.why = text(fields.why, 2000, 'Why it matters')
  if ('reviewEvery' in fields) {
    const raw = String(fields.reviewEvery ?? '').trim()
    const n = Number(raw)
    if (raw && (!Number.isInteger(n) || n < 1 || n > 365)) throw new ProjectError('Review every 1–365 days')
    next.reviewEvery = raw ? n : null
  }
  if ('repository' in fields) {
    const raw = String(fields.repository ?? '').trim()
    next.repository = raw ? webUrl(raw) : null
    if (raw && !next.repository) throw new ProjectError('The repository must be a web or git URL')
  }
  if ('clonePath' in fields) {
    next.clonePath = text(fields.clonePath, 1000, 'The clone path')?.replace(/\/+$/, '') || null
    if (next.clonePath && !next.clonePath.startsWith('/')) throw new ProjectError('The clone path must be absolute')
  }
  return next
}

export const stateOfProject = details => details?.state ?? 'active'

/**
 * The tasks not to suggest: those in a paused, someday or done project, at
 * any depth. states: Map project iri → its details. → Set of task iris
 */
export function inactiveTasks (tasks, states) {
  const byIri = new Map(tasks.map(t => [t.iri, t]))
  const inactive = task => {
    const seen = new Set()
    for (let t = task; t && !seen.has(t.iri); t = byIri.get(t.project)) {
      seen.add(t.iri)
      if (t.isProject && stateOfProject(states.get(t.iri)) !== 'active') return true
    }
    return false
  }
  return new Set(tasks.filter(inactive).map(t => t.iri))
}

/** Days between reviews: the project's own, else the default for its status; null when never due. */
export function reviewCadence (details, config = PROJECT_CONFIG) {
  const state = stateOfProject(details)
  if (state === 'done') return null
  return details?.reviewEvery ?? config.reviewEvery[state] ?? null
}

/** → { due: boolean, dueOn: 'YYYY-MM-DD' | null }. Never reviewed counts as due now. */
export function reviewStatus (details, now = new Date(), config = PROJECT_CONFIG) {
  const every = reviewCadence(details, config)
  if (every == null) return { due: false, dueOn: null }
  if (!details?.reviewedAt) return { due: true, dueOn: now.toISOString().slice(0, 10) }
  const dueAt = Date.parse(details.reviewedAt) + every * DAY
  return { due: dueAt <= now.getTime(), dueOn: new Date(dueAt).toISOString().slice(0, 10) }
}

/** The latest activity in a project: its own task, its tasks, its last review and its clone's last commit. */
export function lastActivity ({ project, tasks = [], details = null, clone = null }) {
  const stamps = [project, ...tasks.filter(t => t.project === project.iri)]
    .map(t => t.modified ?? t.doneAt ?? t.created)
  stamps.push(details?.reviewedAt, clone?.lastCommitAt)
  return stamps.filter(Boolean).sort((a, b) => Date.parse(a) - Date.parse(b)).at(-1) ?? null
}

/** The clone for a project: by clone path, else by repository URL. */
export function cloneFor (details, clones) {
  if (!details) return null
  return clones.find(c => details.clonePath && c.path === details.clonePath) ??
    clones.find(c => details.repository && c.repository === details.repository) ?? null
}

/** Whether a clone is the user's own: no remote, or a remote owned by one of config.owners. */
export function isOwnClone (clone, owners) {
  const owner = repoOwner(clone.repository)
  return owner == null || owners.some(o => o.toLowerCase() === owner)
}

/** Clones that no project claims, by path or repository. */
export function unclaimedClones (clones, detailsList) {
  return clones.filter(c => !detailsList.some(d => (d.clonePath && d.clonePath === c.path) || (d.repository && d.repository === c.repository)))
}
