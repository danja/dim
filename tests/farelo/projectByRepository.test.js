import { describe, it, expect, afterEach } from 'vitest'
import { createServer } from '../../src/server.js'
import Auth from '../../src/common/http/auth.js'
import { createGnamgnamFacet } from '../../src/gnamgnam/index.js'
import { createFareloFacet } from '../../src/farelo/index.js'
import ProjectStore from '../../src/farelo/projects/ProjectStore.js'
import { callTool } from '../../src/mcp/tools.js'

const TOKEN = 'test-token-0123456789abcdef'
const P = 'http://purl.org/stuff/dim/task/'
const task = (id, extra = {}) => ({ id, iri: P + id, title: `Task ${id}`, status: 'todo', priority: 3, created: '2026-12-01T00:00:00Z', position: 1, dependsOn: [], tags: [], ...extra })
const inAlpha = (id, extra) => task(id, { project: `${P}ta1`, ...extra })

const TASKS = [
  task('ta1', { isProject: true, title: 'Alpha' }),
  task('tb2', { isProject: true, title: 'Beta' }),
  task('tc3', { isProject: true, title: 'gamma' }),
  inAlpha('t01', { status: 'backlog' }),
  inAlpha('t02', { priority: 2, due: '2027-01-05' }),
  inAlpha('t03', { priority: 1 }),
  inAlpha('t04', { status: 'done' }),
  inAlpha('t05', { status: 'doing', note: 'A long private note' }),
  task('t06', { project: `${P}tb2` }),
  task('t07')
]
const DETAILS = [
  { project: `${P}ta1`, repository: 'https://github.com/o/alpha', goal: 'Ship v1' },
  { project: `${P}tb2`, clonePath: '/home/u/beta', state: 'paused' }
]
const CLONES = [{ name: 'beta', path: '/home/u/beta', repository: 'https://github.com/o/beta', scannedAt: '2026-12-12T07:00:00Z', todo: [], inbox: [] }]

let server
afterEach(() => new Promise(resolve => server.close(resolve)))
async function listen () {
  const store = { async graph () { return 'graph:facet/farelo' }, async list () { return TASKS }, async get (id) { return TASKS.find(t => t.id === id) ?? null } }
  const projects = new ProjectStore({ client: { async select () { return DETAILS } }, repository: {}, tasks: store })
  const search = { documents: new Map(), index: { size: 0 }, async facets () { return {} } }
  const facets = [createGnamgnamFacet({ search }), createFareloFacet({ store, projects, clones: { async list () { return CLONES } } })]
  server = createServer({ facets, defaultFacet: 'farelo', services: { auth: new Auth({ token: TOKEN }), links: null } })
  await new Promise(resolve => server.listen(0, resolve))
  return `http://localhost:${server.address().port}`
}
const json = async (base, repository) => {
  const res = await fetch(`${base}/farelo/projects.json?repository=${encodeURIComponent(repository)}`)
  return { status: res.status, body: await res.json() }
}

describe('a project by its repository', () => {
  it('gives open tasks only, what is under way first, whatever form the URL takes', async () => {
    const base = await listen()
    for (const url of ['https://github.com/o/alpha', 'https://github.com/O/Alpha.git', 'git@github.com:o/alpha.git']) {
      const { status, body } = await json(base, url)
      expect(status).toBe(200)
      expect(body.projects.map(p => p.title)).toEqual(['Alpha'])
      expect(body.projects[0].tasks.map(t => t.id)).toEqual(['t05', 't03', 't02', 't01'])
    }
    expect((await json(base, 'https://github.com/o/beta')).body.projects[0]).toMatchObject({ title: 'Beta', state: 'paused' })
  })

  it('is short Markdown through dim_get, and the project page in a browser', async () => {
    const base = await listen()
    const path = '/farelo/projects?repository=https://github.com/o/alpha'
    const got = await callTool({ fetch, base, authorization: `Bearer ${TOKEN}` }, 'dim_get', { path })
    expect(got.content[0].text).toBe(`# Alpha (active)
/farelo/task/ta1
Goal: Ship v1

## Doing

- Task t05 (priority 3) /farelo/task/t05

## To do

- Task t03 (priority 1) /farelo/task/t03
- Task t02 (priority 2, due 2027-01-05) /farelo/task/t02

## Backlog

- Task t01 (priority 3) /farelo/task/t01`)
    const page = await fetch(base + path, { redirect: 'manual', headers: { accept: 'text/html' } })
    expect([page.status, page.headers.get('location')]).toEqual([303, '/farelo/task/ta1'])
  })

  it('never matches on a name: it says what to do, and suggests', async () => {
    const base = await listen()
    const { status, body } = await json(base, 'https://github.com/o/gamma')
    expect(status).toBe(404)
    expect(body.error).toContain('Set the repository on its project page')
    expect(body.sameName).toEqual([{ title: 'gamma', href: '/farelo/task/tc3' }])
    expect((await json(base, 'https://github.com/o/other')).body.sameName).toBeUndefined()
    expect((await json(base, 'nonsense')).status).toBe(400)
  })
})
