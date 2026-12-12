import { describe, it, expect } from 'vitest'
import { applyDetails, reviewStatus, reviewCadence, lastActivity, cloneFor, unclaimedClones, EMPTY } from '../../src/farelo/projects/rules.js'
import { projectOverview } from '../../src/farelo/projects/overview.js'
import { projectTriples, PROJECT_PREDICATES } from '../../src/farelo/projects/rdf.js'
import { taskTriples } from '../../src/farelo/rdf.js'
import ProjectStore from '../../src/farelo/projects/ProjectStore.js'
import ShapeValidator from '../../src/common/store/ShapeValidator.js'

const CONFIG = { reviewEvery: { active: 7, paused: 30, someday: 90 }, quietDays: 14, owners: ['U'] }
const NOW = new Date('2026-12-12T12:00:00Z')
const P = 'http://purl.org/stuff/dim/task/'
const task = (id, extra = {}) => ({ id, iri: P + id, title: `Task ${id}`, status: 'todo', priority: 3, position: 1, created: '2026-11-01T00:00:00Z', dependsOn: [], tags: [], ...extra })
const clone = (name, extra = {}) => ({ name, path: `/home/u/github/${name}`, repository: `https://github.com/u/${name}`, uncommitted: 0, ahead: 0, behind: 0, lastCommitAt: '2026-12-10T09:00:00Z', todo: [], inbox: [], ...extra })

describe('project details', () => {
  it('normalises the fields given and leaves the rest', () => {
    const d = applyDetails({ ...EMPTY, goal: 'old' }, { kind: 'software', repository: 'git@github.com:u/dim.git', clonePath: '/home/u/github/dim/', reviewEvery: '10' })
    expect(d).toEqual({ ...EMPTY, goal: 'old', kind: 'software', repository: 'https://github.com/u/dim', clonePath: '/home/u/github/dim', reviewEvery: 10 })
    expect(applyDetails(d, { goal: '  ', reviewEvery: '' })).toMatchObject({ goal: null, reviewEvery: null, kind: 'software' })
  })

  it('refuses what the shapes would', () => {
    expect(() => applyDetails(EMPTY, { kind: 'hobby' })).toThrow(/software or real-world/)
    expect(() => applyDetails(EMPTY, { state: 'stalled' })).toThrow(/active, paused/)
    expect(() => applyDetails(EMPTY, { reviewEvery: '0' })).toThrow(/1–365/)
    expect(() => applyDetails(EMPTY, { clonePath: 'github/dim' })).toThrow(/absolute/)
    expect(() => applyDetails(EMPTY, { repository: 'not a url' })).toThrow(/web or git URL/)
    expect(() => applyDetails(EMPTY, { goal: 'x'.repeat(501) })).toThrow(/500/)
  })

  it('is due a review by its own cadence or its status default; never when done', () => {
    expect(reviewCadence(EMPTY, CONFIG)).toBe(7)
    expect(reviewCadence({ ...EMPTY, state: 'someday' }, CONFIG)).toBe(90)
    expect(reviewCadence({ ...EMPTY, state: 'paused', reviewEvery: 3 }, CONFIG)).toBe(3)
    expect(reviewStatus({ ...EMPTY, state: 'done' }, NOW, CONFIG)).toEqual({ due: false, dueOn: null })
    expect(reviewStatus(EMPTY, NOW, CONFIG)).toEqual({ due: true, dueOn: '2026-12-12' })
    expect(reviewStatus({ ...EMPTY, reviewedAt: '2026-12-08T12:00:00Z' }, NOW, CONFIG)).toEqual({ due: false, dueOn: '2026-12-15' })
    expect(reviewStatus({ ...EMPTY, reviewedAt: '2026-12-05T12:00:00Z' }, NOW, CONFIG).due).toBe(true)
  })

  it('takes the latest activity from tasks, the review and the clone', () => {
    const project = task('ta1', { isProject: true })
    const tasks = [project, task('tb2', { project: P + 'ta1', modified: '2026-12-01T00:00:00Z' })]
    expect(lastActivity({ project, tasks })).toBe('2026-12-01T00:00:00Z')
    expect(lastActivity({ project, tasks, clone: clone('x') })).toBe('2026-12-10T09:00:00Z')
  })

  it('matches clones by path, then repository, and lists the rest', () => {
    const clones = [clone('dim'), clone('valis'), clone('juce')]
    expect(cloneFor({ ...EMPTY, clonePath: '/home/u/github/valis' }, clones).name).toBe('valis')
    expect(cloneFor({ ...EMPTY, repository: 'https://github.com/u/dim' }, clones).name).toBe('dim')
    expect(cloneFor(EMPTY, clones)).toBeNull()
    expect(unclaimedClones(clones, [{ ...EMPTY, clonePath: '/home/u/github/valis' }, { ...EMPTY, repository: 'https://github.com/u/dim' }]).map(c => c.name)).toEqual(['juce'])
  })
})

describe('project overview', () => {
  const a = task('ta1', { isProject: true, title: 'Alpha' })
  const b = task('tb2', { isProject: true, title: 'Beta' })
  const c = task('tc3', { isProject: true, title: 'Gamma' })
  const projects = [
    { project: a, details: { ...EMPTY, clonePath: '/home/u/github/dim', reviewedAt: '2026-12-11T00:00:00Z' } },
    { project: b, details: { ...EMPTY, state: 'paused' } },
    { project: c, details: { ...EMPTY, state: 'done' } }
  ]
  const tasks = [a, b, c, task('td4', { project: a.iri, status: 'done' }), task('te5', { project: a.iri })]

  it('groups by status, queues reviews and finds unclaimed clones', () => {
    const juce = clone('juce', { repository: 'https://github.com/juce-framework/JUCE' })
    const local = clone('scratch', { repository: null })
    const o = projectOverview({ projects, tasks, clones: [clone('dim', { ahead: 2 }), clone('valis'), juce, local], now: NOW, config: CONFIG })
    expect(o.groups.map(([s, list]) => [s, list.map(e => e.project.title)])).toEqual([['active', ['Alpha']], ['paused', ['Beta']], ['done', ['Gamma']]])
    const alpha = o.groups[0][1][0]
    expect(alpha).toMatchObject({ total: 2, done: 1, idleDays: 1, quiet: false, review: { due: false } })
    expect(alpha.clone.ahead).toBe(2)
    expect(o.due.map(e => e.project.title)).toEqual(['Beta'])
    expect(o.unclaimed.map(c => c.name)).toEqual(['valis', 'scratch'])
    expect(o.others.map(c => c.name)).toEqual(['juce'])
  })

  it('marks an active project quiet after quietDays', () => {
    const o = projectOverview({ projects: [{ project: a, details: EMPTY }], tasks: [a], now: NOW, config: CONFIG })
    expect(o.groups[0][1][0]).toMatchObject({ idleDays: 41, quiet: true })
  })
})

describe('project triples and the shapes', () => {
  const project = task('ta1', { isProject: true, title: 'Alpha' })
  const details = { ...EMPTY, kind: 'software', state: 'active', goal: 'Ship it', why: 'Because', reviewEvery: 7, reviewedAt: '2026-12-01T00:00:00Z', repository: 'https://github.com/u/a', clonePath: '/home/u/github/a' }

  it('a project with every detail conforms; a bad one does not', async () => {
    const validator = await ShapeValidator.load()
    const good = [...taskTriples(project), ...projectTriples(project.iri, details)]
    expect((await validator.validateTriples(good)).conforms).toBe(true)
    for (const bad of [{ kind: 'hobby' }, { state: 'stalled' }, { reviewEvery: 0 }, { clonePath: 'relative' }]) {
      const triples = [...taskTriples(project), ...projectTriples(project.iri, { ...details, ...bad })]
      expect((await validator.validateTriples(triples)).conforms, JSON.stringify(bad)).toBe(false)
    }
  })
})

describe('ProjectStore', () => {
  const setup = (rows = []) => {
    const project = task('ta1', { isProject: true, title: 'Alpha' })
    const plain = task('tb2')
    const writes = []
    const tasks = {
      async graph () { return 'graph:facet/farelo' },
      async list () { return [project, plain] },
      async create (fields) { return task('tn9', { title: fields.title, isProject: fields.isProject }) }
    }
    const client = { async select () { return rows } }
    const repository = { async replace (w) { writes.push(w) } }
    let clock = '2026-12-12T08:00:00.000Z'
    const store = new ProjectStore({ client, repository, tasks, now: () => new Date(clock) })
    return { store, project, plain, writes, tick: t => { clock = t } }
  }

  it('reads details and lists only projects', async () => {
    const { store } = setup([{ project: P + 'ta1', kind: 'software', reviewEvery: '5' }])
    const list = await store.list()
    expect(list.map(e => e.project.id)).toEqual(['ta1'])
    expect(list[0].details).toMatchObject({ kind: 'software', reviewEvery: 5, goal: null })
  })

  it('writes only the project predicates, and refuses a plain task', async () => {
    const { store, project, plain, writes } = setup()
    await store.update(project, { goal: 'Ship it', state: 'paused' }, 'owner')
    expect(writes).toHaveLength(1)
    expect(writes[0].predicates).toEqual(PROJECT_PREDICATES)
    expect(writes[0].triples.join('\n')).toMatch('"Ship it"')
    expect((await store.get(project)).state).toBe('paused')
    await expect(store.update(plain, { goal: 'x' }, 'owner')).rejects.toThrow(/mark the task as a project/)
  })

  it('stamps a review in the same write as any changes', async () => {
    const { store, project, writes } = setup()
    const d = await store.reviewed(project, { goal: 'Next' }, 'owner')
    expect(writes).toHaveLength(1)
    expect(d).toMatchObject({ goal: 'Next', reviewedAt: '2026-12-12T08:00:00.000Z' })
    expect(writes[0].summary).toBe('reviewed project: Alpha')
  })

  it('creates the project task, then its details', async () => {
    const { store, writes } = setup()
    const { project, details } = await store.create({ title: 'valis', kind: 'software', clonePath: '/home/u/github/valis', goal: '' }, 'owner')
    expect(project).toMatchObject({ title: 'valis', isProject: true })
    expect(details).toMatchObject({ kind: 'software', clonePath: '/home/u/github/valis', goal: null })
    expect(writes).toHaveLength(1)
  })
})
