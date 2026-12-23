import { describe, it, expect, afterEach } from 'vitest'
import { createServer } from '../../src/server.js'
import Auth from '../../src/common/http/auth.js'
import { createGnamgnamFacet } from '../../src/gnamgnam/index.js'
import { createFareloFacet } from '../../src/farelo/index.js'
import ProjectStore from '../../src/farelo/projects/ProjectStore.js'

const TOKEN = 'test-token-0123456789abcdef'
const P = 'http://purl.org/stuff/dim/task/'
const task = (id, extra = {}) => ({ id, iri: P + id, title: `Task ${id}`, status: 'todo', priority: 3, created: '2026-12-01T00:00:00Z', position: 1, dependsOn: [], tags: [], ...extra })
const clone = (name, extra = {}) => ({ name, path: `/home/u/github/${name}`, repository: `https://github.com/u/${name}`, branch: 'main', uncommitted: 0, ahead: 0, behind: 0, lastCommitAt: '2026-12-10T09:00:00Z', lastCommitMessage: 'Work', scannedAt: '2026-12-12T07:00:00Z', todo: [], inbox: [], ...extra })

// Reviews fall due with time, so the pages and the store share a fixed clock.
const now = () => new Date('2026-12-12T08:00:00Z')

function stores ({ tasks, details = [], clones = [] }) {
  const store = {
    async graph () { return 'graph:facet/farelo' },
    async list () { return tasks.filter(t => !t.archivedAt) },
    async get (id) { return tasks.find(t => t.id === id) ?? null },
    async history () { return [] },
    async create (fields) { const t = task(`t${(tasks.length + 10).toString(16)}`, { title: fields.title, isProject: fields.isProject }); tasks.push(t); return t }
  }
  const writes = []
  const projects = new ProjectStore({
    client: { async select () { return details } },
    repository: { async replace (w) { writes.push(w) } },
    tasks: store,
    now
  })
  return { store, projects, writes, clones: { async list () { return clones } } }
}

let servers = []
async function listen (setup) {
  const search = { documents: new Map(), index: { size: 0 }, async facets () { return {} } }
  const services = { auth: new Auth({ token: TOKEN }), links: null }
  const facets = [createGnamgnamFacet({ search }), createFareloFacet({ store: setup.store, projects: setup.projects, clones: setup.clones, now })]
  const server = createServer({ facets, defaultFacet: 'farelo', services })
  servers.push(server)
  await new Promise(resolve => server.listen(0, resolve))
  return `http://localhost:${server.address().port}`
}
afterEach(async () => {
  for (const s of servers) await new Promise(resolve => s.close(resolve))
  servers = []
})
const post = (base, path, body) => fetch(`${base}${path}`, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

describe('projects pages', () => {
  const tasks = () => [task('ta1', { isProject: true, title: 'Alpha' }), task('tb2', { isProject: true, title: 'Beta' }), task('tc3', { project: P + 'ta1', status: 'done' })]
  const details = [
    { project: P + 'ta1', kind: 'software', goal: 'Ship v1', clonePath: '/home/u/github/alpha', reviewedAt: '2026-12-11T00:00:00Z' },
    { project: P + 'tb2', state: 'someday' }
  ]

  it('lists projects by status, with clone state, reviews due and unclaimed clones', async () => {
    const base = await listen(stores({ tasks: tasks(), details, clones: [clone('alpha', { ahead: 3, todo: ['x'] }), clone('valis', { repository: 'https://github.com/danja/valis' }), clone('juce')] }))
    const html = await (await fetch(`${base}/farelo/projects`)).text()
    expect(html).toMatch('<h2>Active (1)</h2>')
    expect(html).toMatch('<h2>Someday (1)</h2>')
    expect(html).toMatch('Ship v1')
    expect(html).toMatch('1 of 1 tasks done')
    expect(html).toMatch('3 commits not pushed · 1 in TODO.md')
    expect(html).toMatch('Review 1 project due')
    expect(html).toMatch('Clones with no project')
    expect(html).toMatch('<h2>valis</h2>')
    expect(html).toMatch("Other people's code (1)")
    expect(html.indexOf('<h2>juce</h2>')).toBeGreaterThan(html.indexOf('id="others"'))
    expect(html).not.toMatch('Make a project') // not logged in
    const json = await (await fetch(`${base}/farelo/projects.json`)).json()
    expect(json.due).toEqual(['tb2'])
    expect(json.unclaimed.map(c => c.name)).toEqual(['valis'])
    expect(json.others.map(c => c.name)).toEqual(['juce'])
  })

  it('reviews one project at a time, and skips', async () => {
    const base = await listen(stores({ tasks: tasks(), details }))
    expect(await (await fetch(`${base}/farelo/projects/review`)).text()).toMatch('Review: <a href="/farelo/task/tb2">Beta</a>')
    expect(await (await fetch(`${base}/farelo/projects/review?skip=tb2`)).text()).toMatch('the ones you skipped wait')
  })

  it('marks a review, saving changes in the same write', async () => {
    const s = stores({ tasks: tasks(), details })
    const base = await listen(s)
    const res = await post(base, '/farelo/task/tb2/reviewed', { state: 'paused', goal: 'Decide' })
    expect(res.status).toBe(200)
    expect((await res.json()).details).toMatchObject({ state: 'paused', goal: 'Decide', reviewedAt: '2026-12-12T08:00:00.000Z' })
    expect(s.writes).toHaveLength(1)
    expect(await (await fetch(`${base}/farelo/projects/review`)).text()).toMatch('Nothing is due a review')
  })

  it('makes a project from a clone', async () => {
    const s = stores({ tasks: tasks(), details })
    const base = await listen(s)
    const res = await post(base, '/farelo/projects', { title: 'juce', kind: 'software', clonePath: '/home/u/github/juce', repository: 'https://github.com/u/juce' })
    const { project, details: d } = await res.json()
    expect(project).toMatchObject({ title: 'juce', isProject: true })
    expect(d).toMatchObject({ kind: 'software', clonePath: '/home/u/github/juce' })
  })

  it('refuses bad details with a 400 and the reason', async () => {
    const base = await listen(stores({ tasks: tasks(), details }))
    const res = await post(base, '/farelo/task/ta1/project', { kind: 'hobby' })
    expect(res.status).toBe(400)
    expect(JSON.stringify(await res.json())).toMatch('software or real-world')
    expect((await post(base, '/farelo/task/tc3/project', { goal: 'x' })).status).toBe(400)
  })

  it('shows the details and clone on the project page', async () => {
    const base = await listen(stores({ tasks: tasks(), details, clones: [clone('alpha', { uncommitted: 2, todo: ['write docs'] })] }))
    const html = await (await fetch(`${base}/farelo/task/ta1`)).text()
    expect(html).toMatch('<dt>Goal</dt><dd>Ship v1</dd>')
    expect(html).toMatch('2 files changed')
    expect(html).toMatch('<li>write docs</li>')
    expect(html).toMatch('href="/farelo/projects"')
  })
})
