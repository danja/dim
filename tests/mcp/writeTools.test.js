import { describe, it, expect, afterEach } from 'vitest'
import { createServer } from '../../src/server.js'
import Auth from '../../src/common/http/auth.js'
import { createGnamgnamFacet } from '../../src/gnamgnam/index.js'
import { createFareloFacet } from '../../src/farelo/index.js'
import { createWikiFacet } from '../../src/wiki/index.js'
import { TaskStore } from '../../src/farelo/TaskStore.js'
import { memoryWiki } from '../wiki/memoryWiki.js'

const TOKENS = { owner: 'owner-token-0123456789abcdef', ed: 'editor-token-0123456789abcdef', rita: 'reader-token-0123456789abcdef' }

let server
afterEach(() => new Promise(resolve => server.close(resolve)))

/** The real routes and stores, over a store that starts empty and records its writes. */
async function listen () {
  const wiki = memoryWiki()
  const writes = []
  const record = async change => { writes.push(change) }
  const tasks = new TaskStore({
    client: { async select () { return [] } },
    repository: { async facetGraph () { return 'http://purl.org/stuff/dim/graph/facet/farelo' }, add: record, replace: record, registry: { async isRegistered () { return true } } }
  })
  const links = { async syncMentions () {}, async syncHashtags () {}, async linksOf () { return [] } }
  const search = { documents: new Map(), index: { size: 0 }, async facets () { return {} } }
  const auth = new Auth({ token: TOKENS.owner, accounts: [{ id: 'ed', role: 'editor', token: TOKENS.ed }, { id: 'rita', role: 'reader', token: TOKENS.rita }] })
  server = createServer({ facets: [createGnamgnamFacet({ search }), createFareloFacet({ store: tasks }), createWikiFacet({ store: wiki.store })], defaultFacet: 'wiki', services: { auth, links } })
  await new Promise(resolve => server.listen(0, resolve))
  const base = `http://localhost:${server.address().port}`
  const rpc = async (who, method, params) => (await (await fetch(`${base}/mcp`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKENS[who]}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
  })).json()).result
  const call = async (name, args, who = 'ed') => {
    const r = await rpc(who, 'tools/call', { name, arguments: args })
    return { error: r.isError === true, text: r.content[0].text }
  }
  return { rpc, call, tasks, wiki, writes }
}

describe('task tools', () => {
  it('adds a task to a project, moves it, and it reads back', async () => {
    const { call, tasks, writes } = await listen()
    const project = await tasks.create({ title: 'Alpha', isProject: true }, 'owner')
    const added = await call('dim_add_task', { title: 'Check the log', note: 'Line one', project: `/farelo/task/${project.id}`, priority: 2, due: '2027-01-05', tags: 'a, b' })
    expect(added).toMatchObject({ error: false, text: expect.stringMatching(/^Added: Check the log \/farelo\/task\/t[a-f0-9]+$/) })
    const href = added.text.split(' ').at(-1)
    const saved = async () => JSON.parse((await call('dim_get', { path: `${href}.json` })).text)
    expect(await saved()).toMatchObject({ title: 'Check the log', note: 'Line one', project: project.iri, priority: 2, due: '2027-01-05', tags: ['a', 'b'], status: 'todo' })

    expect((await call('dim_move_task', { task: href, status: 'done' })).text).toBe(`Now done: Check the log ${href}`)
    expect((await saved()).doneAt).toBeTruthy()
    expect(writes.at(-1).actor).toBe('ed')
  })

  it('passes on only what it names, and says what is wrong', async () => {
    const { call, tasks } = await listen()
    await call('dim_add_task', { title: 'Plain', isProject: true, status: 'done' })
    const [plain] = await tasks.list()
    expect(plain).toMatchObject({ title: 'Plain', status: 'todo' })
    expect(plain.isProject).toBeFalsy()
    for (const args of [{}, { title: ' ' }, { title: 'x', project: '../login' }, { title: 'x', project: 'tabc' }, { title: 'x', priority: 9 }]) {
      expect((await call('dim_add_task', args)).error, JSON.stringify(args)).toBe(true)
    }
    const { id } = (await tasks.list())[0]
    expect(await call('dim_move_task', { task: id, status: 'later' })).toMatchObject({ error: true, text: expect.stringContaining('Unknown state') })
    expect((await call('dim_move_task', { task: 'tabc', status: 'done' })).text).toMatch(/^HTTP 404/)
    expect(await tasks.list()).toHaveLength(1)
  })
})

describe('dim_save_note', () => {
  it('creates a page, and changes it only from the revision that was read', async () => {
    const { call, wiki } = await listen()
    expect((await call('dim_save_note', { title: 'Rate limits', content: 'First.', tags: 'llm' })).text).toBe('Saved: Rate limits (revision 1) /wiki/page/rate-limits')
    expect((await call('dim_get', { path: '/wiki/page/rate-limits' })).text).toBe('Title: Rate limits\nRevision: 1\n\nFirst.')

    // The same title again is not a silent overwrite.
    expect((await call('dim_save_note', { title: 'Rate limits', content: 'Other.' })).text).toMatch(/^HTTP 409/)
    const change = { title: 'Rate limits', slug: 'rate-limits', content: 'Second.', revision: 1 }
    expect((await call('dim_save_note', change)).text).toContain('(revision 2)')
    expect((await call('dim_save_note', change)).text).toMatch(/^HTTP 409/)
    expect(await wiki.store.get('rate-limits')).toMatchObject({ content: 'Second.', revision: 2, tags: ['llm'] })
  })

  it('never blanks a page, and needs both halves of an edit', async () => {
    const { call, wiki } = await listen()
    await call('dim_save_note', { title: 'Home', content: 'Kept.' })
    for (const extra of [{ slug: 'home', revision: 1 }, { slug: 'home', content: 'x' }, { revision: 1, content: 'x' }, { slug: '../../login', revision: 1, content: 'x' }]) {
      expect((await call('dim_save_note', { title: 'Home', ...extra })).error, JSON.stringify(extra)).toBe(true)
    }
    expect((await wiki.store.get('home')).content).toBe('Kept.')
  })

  it('will not save back a page that was read only in part', async () => {
    const { call, wiki } = await listen()
    const content = 'A line of the page.\n\n'.repeat(40).trim()
    await call('dim_save_note', { title: 'Long', content })
    const { text } = await call('dim_get', { path: '/wiki/page/long', maxChars: 300 })
    expect((await call('dim_save_note', { title: 'Long', slug: 'long', revision: 1, content: text })).text).toContain('would lose the rest')
    expect(await wiki.store.get('long')).toMatchObject({ content, revision: 1 })
  })

  it('leaves the other forms of a page as they were', async () => {
    const { call } = await listen()
    await call('dim_save_note', { title: 'Home', content: 'Text.' })
    expect((await call('dim_get', { path: '/wiki/page/home.md' })).text).toBe('Text.')
    expect(JSON.parse((await call('dim_get', { path: '/wiki/page/home.json' })).text)).toMatchObject({ content: 'Text.', revision: 1 })
  })
})

describe('what each account is told and allowed', () => {
  it('names the account and its limits; only the owner acts as the owner', async () => {
    const { rpc } = await listen()
    const told = async who => (await rpc(who, 'initialize', {})).instructions
    expect(await told('owner')).toContain('You act as the owner')
    expect(await told('ed')).toMatch(/signed in as ed\. You may read and write/)
    expect(await told('rita')).toMatch(/signed in as rita\. You may read, but not change anything/)
    for (const who of ['ed', 'rita']) expect(await told(who)).not.toContain('act as the owner')
  })

  it('refuses a reader every write tool', async () => {
    const { call, tasks, wiki } = await listen()
    const { id } = await tasks.create({ title: 'Mine' }, 'owner')
    for (const [name, args] of [['dim_add_task', { title: 'x' }], ['dim_move_task', { task: id, status: 'done' }], ['dim_save_note', { title: 'x', content: 'y' }]]) {
      expect(await call(name, args, 'rita')).toMatchObject({ error: true, text: expect.stringMatching(/^HTTP 403[\s\S]*may read but not change/) })
    }
    expect(await tasks.list()).toHaveLength(1)
    expect(await wiki.store.list()).toHaveLength(0)
  })
})
