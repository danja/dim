import { describe, it, expect, afterEach } from 'vitest'
import { createServer } from '../../src/server.js'
import Auth from '../../src/common/http/auth.js'
import { createGnamgnamFacet } from '../../src/gnamgnam/index.js'
import { createFareloFacet } from '../../src/farelo/index.js'
import { todoTitle, todoIri } from '../../src/farelo/suggest/todoItems.js'
import TodoSuggestions from '../../src/farelo/suggest/TodoSuggestions.js'

const T = 'http://purl.org/stuff/dim/task/'
const TOKEN = 'test-token-0123456789abcdef'

describe('a title from a TODO item', () => {
  it('takes the bold lead, else the first sentence, cut at a word', () => {
    expect(todoTitle('**Tune the `filter`.** It rings at high Q.')).toBe('Tune the filter')
    expect(todoTitle('Cut a new tag. Then check the release.')).toBe('Cut a new tag')
    expect(todoTitle('Read v1.2 of [the spec](https://example.org/a.b)')).toBe('Read v1.2 of the spec')
    const long = todoTitle('word '.repeat(60))
    expect(long.length).toBeLessThanOrEqual(121)
    expect(long).toMatch(/word…$/)
  })

  it('keeps an item\'s IRI when only its details change', () => {
    expect(todoIri(T + 'p', todoTitle('**Tune it.** One'))).toBe(todoIri(T + 'p', todoTitle('**Tune it.** Two')))
  })
})

function setup () {
  const project = { id: 'p', iri: T + 'p', title: 'Synth', status: 'todo', isProject: true, dependsOn: [], tags: [] }
  const paused = { ...project, id: 'q', iri: T + 'q', title: 'Asleep' }
  const tasks = [project, paused, { id: 'a', iri: T + 'a', title: 'Fix the clicks', status: 'todo', project: T + 'p', dependsOn: [], tags: [] }]
  const decided = new Map()
  const store = {
    async graph () { return 'graph:facet/farelo' },
    async list () { return tasks },
    async get (id) { return tasks.find(t => t.id === id) ?? null },
    async create (f) { const t = { id: 'n', iri: T + 'n', status: 'todo', dependsOn: [], tags: [], ...f, project: T + f.project }; tasks.push(t); return t }
  }
  const entries = [{ project, details: { repository: 'https://github.com/u/synth' } }, { project: paused, details: { repository: 'https://github.com/u/asleep' } }]
  const projects = { async list () { return entries }, async inactive () { return new Set([T + 'q']) } }
  const clone = name => ({ name, path: `/x/${name}`, repository: `https://github.com/u/${name}`, scannedAt: '2026-12-23T00:00:00Z', todo: ['**Fix the clicks.** At bar 3', '**Write the manual.** With pictures', 'Ship it'], inbox: [] })
  const repository = { async replace ({ subject, triples }) { triples.length ? decided.set(subject, triples[0].match(/"(\w+)"/)[1]) : decided.delete(subject) } }
  const client = { async select () { return [...decided].map(([suggestion, status]) => ({ suggestion, status })) } }
  const todo = new TodoSuggestions({ client, repository, tasks: store, projects, clones: { async list () { return [clone('synth'), clone('asleep')] } } })
  return { todo, store, projects, tasks }
}

describe('tasks from TODO files', () => {
  it('offers what is not a task yet, in active projects only', async () => {
    const groups = await setup().todo.list()
    expect(groups.map(g => [g.project.title, g.items.map(i => i.title)])).toEqual([['Synth', ['Write the manual', 'Ship it']]])
  })

  it('adds one with the whole item in its note, and hides or brings back another', async () => {
    const { todo, tasks } = setup()
    const [manual, ship] = (await todo.list())[0].items
    await todo.decide(manual.iri, 'accepted', { actor: 'owner' })
    expect(tasks.at(-1)).toMatchObject({ title: 'Write the manual', project: T + 'p', note: 'Write the manual. With pictures\n\nFrom TODO.md in synth.' })
    await expect(todo.decide(manual.iri, 'accepted', { actor: 'owner' })).rejects.toMatchObject({ status: 404 })
    await todo.decide(ship.iri, 'rejected', { actor: 'owner' })
    expect((await todo.list())[0].items).toMatchObject([{ title: 'Ship it', status: 'rejected' }])
    await todo.decide(ship.iri, 'proposed', { actor: 'owner' })
    expect((await todo.list())[0].items[0].status).toBe('proposed')
    expect(tasks).toHaveLength(4)
  })
})

let server
afterEach(() => new Promise(resolve => server ? server.close(resolve) : resolve()))

describe('/farelo/suggested/tasks', () => {
  it('is readable by all and changed only by who may write', async () => {
    const { todo, store, projects } = setup()
    const search = { documents: new Map(), index: { size: 0 }, async facets () { return {} } }
    const suggestions = { async list () { return [] } }
    server = createServer({ facets: [createGnamgnamFacet({ search }), createFareloFacet({ store, suggestions, todo, projects })], defaultFacet: 'farelo', services: { auth: new Auth({ token: TOKEN }) } })
    await new Promise(resolve => server.listen(0, resolve))
    const base = `http://localhost:${server.address().port}/farelo/suggested`
    expect(await (await fetch(base)).text()).toContain('/farelo/suggested/tasks')
    const html = await (await fetch(`${base}/tasks`)).text()
    expect(html).toContain('Write the manual')
    expect(html).not.toContain('Add as a task')
    const { projects: [{ items: [first] }] } = await (await fetch(`${base}/tasks.json`)).json()
    const post = headers => fetch(`${base}/tasks`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...headers }, body: JSON.stringify({ suggestion: first.iri, decision: 'accepted' }) })
    expect((await post({})).status).toBeGreaterThanOrEqual(401)
    expect(await (await post({ Authorization: `Bearer ${TOKEN}` })).json()).toMatchObject({ ok: true, task: { title: 'Write the manual' } })
  })
})
