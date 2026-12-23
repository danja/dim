import { describe, it, expect, afterEach } from 'vitest'
import { createServer } from '../../src/server.js'
import Auth from '../../src/common/http/auth.js'
import ShapeValidator from '../../src/common/store/ShapeValidator.js'
import { createGnamgnamFacet } from '../../src/gnamgnam/index.js'
import { createFareloFacet } from '../../src/farelo/index.js'
import { dependencyMessages, parseSuggestions } from '../../src/farelo/suggest/model.js'
import { suggestionIri, suggestionTriples } from '../../src/farelo/suggest/rdf.js'
import SuggestionStore from '../../src/farelo/suggest/SuggestionStore.js'
import GoalStore from '../../src/common/goals/GoalStore.js'

const D = 'http://purl.org/stuff/dim/'
const T = `${D}task/`
const TOKEN = 'test-token-0123456789abcdef'
const task = (id, extra = {}) => ({ id, iri: T + id, title: `Task ${id}`, status: 'todo', priority: 3, created: '2026-12-01T00:00:00Z', position: 1, dependsOn: [], tags: [], ...extra })
const items = [task('ta'), task('tb'), task('tc')]
const say = rows => JSON.stringify(rows)

describe('a model\'s suggestions', () => {
  it('numbers the tasks and never shows it an IRI', () => {
    const [, user] = dependencyMessages({ title: 'Synth' }, [task('ta', { note: 'two\nlines' }), task('tb')])
    expect(user.content).toBe('Project: Synth\nTasks:\na1. Task ta | two lines\na2. Task tb')
  })

  it('keeps only links between listed things, surest first, with capped confidence', () => {
    const got = parseSuggestions(`Here: ${say([
      { task: 'a1', waitsOn: 'a2', reason: 'needs it', confidence: 0.4 },
      { task: 'a3', waitsOn: 'a1', confidence: 1 },
      { task: 'a9', waitsOn: 'a1', confidence: 1 },
      { task: 'a1', waitsOn: 'a1', confidence: 1 },
      null
    ])}`, items, { kind: 'dependsOn' })
    expect(got).toEqual([
      { from: T + 'tc', to: T + 'ta', kind: 'dependsOn', reason: null, confidence: 0.9 },
      { from: T + 'ta', to: T + 'tb', kind: 'dependsOn', reason: 'needs it', confidence: 0.4 }
    ])
  })

  it('drops what is already there and what would close a loop, keeping the surer side', () => {
    const rows = [{ task: 'a1', waitsOn: 'a2', confidence: 0.8 }, { task: 'a2', waitsOn: 'a1', confidence: 0.6 }, { task: 'a2', waitsOn: 'a3', confidence: 0.5 }]
    expect(parseSuggestions(say(rows), items, { kind: 'dependsOn', existing: [{ from: T + 'tb', to: T + 'tc' }] }).map(s => [s.from, s.to])).toEqual([[T + 'ta', T + 'tb']])
  })

  it('tells an unusable answer from an empty one', () => {
    expect(parseSuggestions('I am not sure.', items, { kind: 'helps' })).toBeNull()
    expect(parseSuggestions('[oops', items, { kind: 'helps' })).toBeNull()
    expect(parseSuggestions('[]', items, { kind: 'helps' })).toEqual([])
  })

  it('writes triples the shapes accept', async () => {
    const triples = suggestionTriples({ kind: 'helps', from: T + 'ta', to: T + 'tb', reason: 'its "format"', confidence: 0.75 }, { scope: `${D}outline/goals`, method: 'model:x' })
    const report = await (await ShapeValidator.load()).validateTriples(triples)
    expect(report.results?.map(r => r.message) ?? []).toEqual([])
    expect(report.conforms).toBe(true)
  })
})

function setup () {
  const tasks = [task('p1', { isProject: true, title: 'Synth [v2]' }), task('p2', { isProject: true, title: 'Band' }), task('ta', { project: T + 'p1' }), task('tb', { project: T + 'p1' }), task('tc', { project: T + 'p1', dependsOn: [T + 'ta'] }), task('td', { status: 'done' })]
  const rows = [['dependsOn', 'ta', 'tb', 0.9], ['dependsOn', 'ta', 'tc', 0.8], ['dependsOn', 'tb', 'tc', 0.6], ['dependsOn', 'ta', 'td', 0.5], ['helps', 'p1', 'p2', 0.7]]
    .map(([kind, a, b, confidence]) => ({ suggestion: suggestionIri({ kind, from: T + a, to: T + b }), kind, from: T + a, to: T + b, reason: 'because', confidence: String(confidence), by: 'model:x' }))
  const decisions = new Map()
  const store = {
    async graph () { return 'graph:facet/farelo' },
    async list () { return tasks },
    async get (id) { return tasks.find(t => t.id === id) ?? null },
    async history () { return [] },
    async update (t, fields) { return Object.assign(t, fields) }
  }
  const iri = `${D}outline/goals`
  const outline = { iri, slug: 'goals', nodes: new Map([['n1', { id: 'n1', iri: `${D}node/n1`, parent: iri, title: 'Fun', position: 1 }], ['n2', { id: 'n2', iri: `${D}node/n2`, parent: `${D}node/n1`, title: '[Band](/farelo/task/p2)', position: 1 }]]) }
  const added = []
  const outlines = { async outline () { return outline }, async createNode (o, n) { added.push(n); o.nodes.set('n3', { id: 'n3', iri: `${D}node/n3`, position: 1, ...n }); return n } }
  const client = { async select (q) { return q.includes('suggestionStatus') ? [...decisions].map(([suggestion, status]) => ({ suggestion, status })) : rows }, async update () {} }
  const goals = new GoalStore({ client, registry: { async isRegistered () { return true } }, outlines })
  goals.facets = { iriFromPath: p => T + p.slice(13) }
  const repository = {
    registry: {},
    async replace ({ subject, triples }) {
      const status = triples[0]?.match(/"(\w+)"/)[1]
      if (status) decisions.set(subject, status)
      else decisions.delete(subject)
    }
  }
  const projects = { async inactive () { return new Set() } }
  const suggestions = new SuggestionStore({ client, repository, tasks: store, projects, goals })
  return { tasks, store, suggestions, goals, projects, added, decisions, id: i => rows[i].suggestion }
}
const by = (tasks, id) => tasks.find(t => t.id === id)

describe('deciding', () => {
  it('offers only links that are new and between live tasks', async () => {
    const { suggestions, projects } = setup()
    const pairs = async () => (await suggestions.pending()).map(s => [s.from.id, s.to.id])
    expect(await pairs()).toEqual([['ta', 'tb'], ['p1', 'p2'], ['tb', 'tc']])
    projects.inactive = async () => new Set([T + 'p1', T + 'ta'])
    expect(await pairs()).toEqual([['tb', 'tc']])
  })

  it('accepts, turns round and rejects', async () => {
    const { suggestions, tasks, decisions, id } = setup()
    await suggestions.decide(id(0), 'reversed', { actor: 'owner' })
    expect(by(tasks, 'tb').dependsOn).toEqual([T + 'ta'])
    expect(decisions.get(id(0))).toBe('reversed')
    await suggestions.decide(id(2), 'rejected', { actor: 'owner' })
    expect((await suggestions.pending()).map(s => s.kind)).toEqual(['helps'])
    await suggestions.decide(id(2), 'proposed', { actor: 'owner' })
    await suggestions.decide(id(2), 'accepted', { actor: 'owner' })
    expect(by(tasks, 'tb').dependsOn).toEqual([T + 'ta', T + 'tc'])
  })

  it('refuses a circle and leaves the suggestion open', async () => {
    const { suggestions, tasks, decisions, id } = setup()
    by(tasks, 'tb').dependsOn = [T + 'tx']
    tasks.push(task('tx', { dependsOn: [T + 'ta'] }))
    await expect(suggestions.decide(id(0), 'accepted', { actor: 'owner' })).rejects.toMatchObject({ status: 409 })
    expect(decisions.size).toBe(0)
    await expect(suggestions.decide(id(0), 'maybe', { actor: 'owner' })).rejects.toMatchObject({ status: 400 })
    await expect(suggestions.decide('urn:x', 'accepted', { actor: 'owner' })).rejects.toMatchObject({ status: 404 })
  })

  it('adds a helping project to the Goals outline, or says what is missing', async () => {
    const { suggestions, goals, added, id } = setup()
    await expect(suggestions.decide(id(4), 'reversed', { actor: 'owner' })).rejects.toThrow(/isn't in the Goals outline/)
    await suggestions.decide(id(4), 'accepted', { actor: 'owner' })
    expect(added).toEqual([{ parent: `${D}node/n2`, title: '[Synth v2](/farelo/task/p1)', actor: 'owner' }])
    expect((await goals.helpedBy(T + 'p1')).map(h => h.label)).toEqual(['Band'])
  })
})

let server
afterEach(() => new Promise(resolve => server ? server.close(resolve) : resolve()))

describe('/farelo/suggested', () => {
  it('shows the queue to all, the buttons and decisions to who may write', async () => {
    const { store, suggestions, projects, tasks, id } = setup()
    const search = { documents: new Map(), index: { size: 0 }, async facets () { return {} } }
    server = createServer({ facets: [createGnamgnamFacet({ search }), createFareloFacet({ store, suggestions, projects: { ...projects, async list () { return [] } } })], defaultFacet: 'farelo', services: { auth: new Auth({ token: TOKEN }) } })
    await new Promise(resolve => server.listen(0, resolve))
    const url = `http://localhost:${server.address().port}/farelo/suggested`
    const html = await (await fetch(url)).text()
    expect(html).toContain('<strong>waits on</strong>')
    expect(html).not.toContain('Other way round')
    const post = headers => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...headers }, body: JSON.stringify({ suggestion: id(0), decision: 'accepted' }) })
    expect((await post({})).status).toBeGreaterThanOrEqual(401)
    expect(await (await post({ Authorization: `Bearer ${TOKEN}` })).json()).toEqual({ ok: true, suggestion: id(0), status: 'accepted' })
    expect(by(tasks, 'ta').dependsOn).toEqual([T + 'tb'])
    expect((await (await fetch(`${url}.json`)).json()).suggestions.map(s => s.from.id)).toEqual(['p1', 'tb'])
  })
})
