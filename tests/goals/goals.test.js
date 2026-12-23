import { describe, it, expect } from 'vitest'
import { outlineGoals, strengthOf } from '../../src/common/goals/outlineGoals.js'
import { utilities, strongestRoute } from '../../src/common/goals/utility.js'
import { GoalStore } from '../../src/common/goals/GoalStore.js'
import { inactiveTasks } from '../../src/farelo/projects/rules.js'
import { rank } from '../../src/advisor/score.js'
import { explainPrompt } from '../../src/advisor/explain.js'
import { renderTaskPage } from '../../src/farelo/api/taskPage.js'

const D = 'http://purl.org/stuff/dim/'
const T = `${D}task/`
const N = `${D}node/`
const registry = { iriFromPath: path => path.startsWith('/farelo/task/') ? T + path.slice(13) : null, resolveTitle: async t => t === 'Synth' ? T + 'synth' : null, href: iri => `/r/${iri.slice(D.length)}` }

/** rows: [id, parent id or null, title] */
function outline (rows) {
  const iri = `${D}outline/goals`
  return { iri, slug: 'goals', nodes: new Map(rows.map(([id, parent, title], i) => [id, { id, iri: N + id, parent: parent ? N + parent : iri, title, position: i }])) }
}

const ROWS = [
  ['well', null, 'Being well'],
  ['rest', 'well', 'Rest'],
  ['fun', 'well', 'Fun'],
  ['music', 'fun', 'Music'],
  ['code', 'fun', 'Code'],
  ['a', 'music', '[Synth](/farelo/task/synth)'],
  ['b', 'code', '[Synth](/farelo/task/synth) (busy) #slightly'],
  ['c', 'code', '[Parser](/farelo/task/parser)']
]
const task = (id, extra = {}) => ({ id, iri: T + id, title: id, status: 'todo', priority: 3, created: '2026-12-20T00:00:00Z', dependsOn: [], tags: [], ...extra })
const NOW = new Date('2026-12-23T12:00:00Z')

describe('an outline read as goals', () => {
  it('makes each item help the one above, and a linked item stand for its target', async () => {
    const g = await outlineGoals(outline(ROWS), { registry })
    expect(g.roots).toEqual([N + 'well'])
    expect(g.edges.filter(e => e.from === T + 'synth')).toEqual([
      { from: T + 'synth', to: N + 'music', strength: 'normally' },
      { from: T + 'synth', to: N + 'code', strength: 'slightly' }
    ])
    expect(g.labels.get(T + 'synth')).toBe('Synth')
    expect(g.goals.has(T + 'synth')).toBe(false)
    expect(g.empty.map(e => e.label)).toEqual(['Rest'])
  })

  it('resolves [[references]] by type and by title', async () => {
    const g = await outlineGoals(outline([['r', null, 'Top'], ['x', 'r', '[[task/parser]]'], ['y', 'r', '[[Synth]] #greatly'], ['z', 'r', '[[Nobody]]']]), { registry })
    expect(g.edges.map(e => [e.from, e.strength])).toEqual([[T + 'parser', 'normally'], [T + 'synth', 'greatly'], [N + 'z', 'normally']])
  })

  it('reads the strength only from a whole hashtag', () => {
    expect(strengthOf('x #greatly')).toBe('greatly')
    expect(strengthOf('x #Slightly')).toBe('slightly')
    expect(strengthOf('x #slightly-odd')).toBe('normally')
  })
})

describe('utility', () => {
  const edge = (from, to, weight = 0.5) => ({ from, to, weight })
  it('fades with distance and adds up over routes', () => {
    const u = utilities([edge('a', 'top'), edge('b', 'a'), edge('two', 'a'), edge('two', 'top')], ['top'])
    expect(u.get('a')).toBeCloseTo(0.5)
    expect(u.get('b')).toBeCloseTo(0.25)
    expect(u.get('two')).toBeCloseTo(1 - 0.75 * 0.5)
  })
  it('settles on loops, and gives nothing to what leads nowhere', () => {
    const u = utilities([edge('a', 'b', 1), edge('b', 'a', 1), edge('c', 'd'), edge('d', 'c'), edge('d', 'top')], ['top'])
    expect(u.get('a')).toBe(0)
    expect(u.get('d')).toBeGreaterThanOrEqual(0.5)
    expect(u.get('d')).toBeLessThanOrEqual(1)
    expect(strongestRoute('a', [edge('a', 'b'), edge('b', 'a')], ['top'])).toEqual([])
  })
  it('names the strongest route', () => {
    expect(strongestRoute('t', [edge('t', 'x', 0.9), edge('x', 'top', 0.9), edge('t', 'top', 0.5)], ['top'])).toEqual(['x', 'top'])
  })
})

function store (rows = ROWS) {
  const updates = []
  const registered = []
  const o = rows ? outline(rows) : null
  const outlines = { async outline (slug) { return slug === 'goals' ? o : null } }
  const goals = new GoalStore({
    client: { async update (q) { updates.push(q) } },
    registry: { async isRegistered () { return registered.length > 0 }, async register (g) { registered.push(g) } },
    outlines
  })
  goals.facets = registry
  return { goals, outlines, updates, registered, o }
}

describe('GoalStore', () => {
  it('ranks by what tasks help, with the route as the reason', async () => {
    const { goals } = store()
    const tasks = [task('synth', { isProject: true }), task('parser', { isProject: true }), task('loose'), task('grammar', { project: T + 'parser' }), task('solder', { project: T + 'synth' })]
    const ranked = rank(tasks, { now: NOW, goals: await goals.forTasks(tasks) })
    expect(ranked.map(r => r.task.id)).toEqual(['solder', 'grammar', 'loose'])
    expect(ranked[0].reasons.map(r => r.text)).toContain('helps Synth → Music → Fun → Being well')
    expect(ranked[2].values.utility).toBe(0)
    const prompt = explainPrompt(ranked, {})
    expect(prompt).toContain('helps my goals')
    expect(prompt).not.toContain('Being well')
  })

  it('passes worth back to what a task waits on, but not from an inactive project', async () => {
    const { goals } = store()
    const tasks = [task('synth', { isProject: true }), task('solder', { project: T + 'synth', dependsOn: [T + 'iron'] }), task('iron')]
    expect((await goals.forTasks(tasks)).of(T + 'iron').value).toBeGreaterThan(0.5)
    const inactive = inactiveTasks(tasks, new Map([[T + 'synth', { state: 'paused' }]]))
    expect([...inactive]).toEqual([T + 'synth', T + 'solder'])
    expect((await goals.forTasks(tasks, { inactive })).of(T + 'iron').value).toBe(0)
    expect(rank(tasks, { now: NOW, exclude: inactive }).map(r => r.task.id)).toEqual(['iron'])
  })

  it('keeps the RDF copy in step, writing only changes to the goals outline', async () => {
    const { goals, outlines, updates, registered, o } = store()
    await goals.sync()
    expect(registered[0]).toMatchObject({ kind: 'alignment', id: 'goals', licence: 'personal-data' })
    expect(updates).toHaveLength(1)
    expect(updates[0]).toContain(`<${T}synth> <http://purl.org/stuff/project/helps> <${N}music> .`)
    expect(updates[0]).toContain(`<${T}synth> <${D}helpsSlightly> <${N}code> .`)
    await outlines.onChange(o)
    await outlines.onChange({ slug: 'other' })
    expect(updates).toHaveLength(1)
    o.nodes.delete('c')
    await outlines.onChange(o)
    expect(updates).toHaveLength(2)
    expect(updates[1]).not.toContain('task/parser')
  })

  it('a store failure is not the edit\'s failure, and is tried again', async () => {
    const { goals } = store()
    let calls = 0
    goals.client.update = async () => { if (++calls === 1) throw new Error('down') }
    await goals.sync()
    await goals.sync()
    expect(calls).toBe(2)
  })

  it('without the outline there are no goals and nothing is written', async () => {
    const { goals, updates, registered } = store(null)
    await goals.sync()
    expect(await goals.forTasks([task('x')])).toBeNull()
    expect(await goals.href()).toBeNull()
    expect([updates, registered]).toEqual([[], []])
  })
})

describe('the project page', () => {
  it('lists what a project helps', () => {
    const t = task('synth', { isProject: true })
    const html = renderTaskPage({ task: t, tasks: [t], links: [], helps: [{ iri: N + 'music', label: 'Music <3', strength: 'greatly', href: '/trestle/node/music' }], tabs: [] })
    expect(html).toContain('<h2>Helps</h2>')
    expect(html).toContain('<a href="/trestle/node/music">Music &lt;3</a> <span class="meta">greatly</span>')
  })
})
