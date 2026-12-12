import fs from 'fs'
import os from 'os'
import path from 'path'
import { describe, it, expect, afterAll } from 'vitest'
import Auth from '../../../src/common/http/auth.js'
import { parseAccounts, writeRefusal, mayRead } from '../../../src/common/http/access.js'
import { writeRoute } from '../../../src/common/http/write.js'
import { send } from '../../../src/common/http/respond.js'
import { createServer } from '../../../src/server.js'

const OWNER = 'owner-token-0123456789abcdef'
const CLAUDE = 'claude-token-0123456789abcdef'
const GUEST = 'guest-token-0123456789abcdef'
const ENV = { DIM_WRITE_TOKEN: OWNER, DIM_ACCOUNTS: 'claude:editor, guest:reader', DIM_TOKEN_CLAUDE: CLAUDE, DIM_TOKEN_GUEST: GUEST }
const req = (headers = {}, url = '/') => ({ headers, url })
const bearer = token => ({ authorization: `Bearer ${token}` })

describe('accounts', () => {
  it('reads DIM_ACCOUNTS, and refuses anything doubtful rather than skip it', () => {
    expect(parseAccounts(ENV)).toEqual([{ id: 'claude', role: 'editor', token: CLAUDE }, { id: 'guest', role: 'reader', token: GUEST }])
    expect(parseAccounts({})).toEqual([])
    expect(parseAccounts({ DIM_ACCOUNTS: 'my-bot:reader', DIM_TOKEN_MY_BOT: GUEST })[0].id).toBe('my-bot')
    expect(() => parseAccounts({ DIM_ACCOUNTS: 'claude:editor' })).toThrow('set DIM_TOKEN_CLAUDE')
    expect(() => parseAccounts({ ...ENV, DIM_ACCOUNTS: 'claude:admin' })).toThrow('editor or reader')
    expect(() => parseAccounts({ ...ENV, DIM_ACCOUNTS: 'owner:editor' })).toThrow('DIM_WRITE_TOKEN')
    expect(() => parseAccounts({ ...ENV, DIM_ACCOUNTS: 'claude:editor,claude:reader' })).toThrow('twice')
    expect(() => parseAccounts({ ...ENV, DIM_ACCOUNTS: 'Claude:editor' })).toThrow("isn't id:role")
    expect(() => Auth.fromEnv({ ...ENV, DIM_TOKEN_GUEST: CLAUDE })).toThrow("already another account's")
    expect(() => Auth.fromEnv({ ...ENV, DIM_TOKEN_GUEST: 'short' })).toThrow('at least 16')
    expect(() => Auth.fromEnv({ ...ENV, DIM_WRITE_TOKEN: '' })).toThrow('needs DIM_WRITE_TOKEN')
  })

  it('knows each token as its account', () => {
    const auth = Auth.fromEnv(ENV)
    expect(auth.identify(req(bearer(OWNER)))).toMatchObject({ user: 'owner', role: 'owner' })
    expect(auth.identify(req(bearer(CLAUDE)))).toMatchObject({ user: 'claude', role: 'editor', via: 'bearer' })
    const basic = `Basic ${Buffer.from(`x:${GUEST}`).toString('base64')}`
    expect(auth.identify(req({ authorization: basic }))).toMatchObject({ user: 'guest', role: 'reader', via: 'basic' })
    expect(auth.identify(req(bearer('nobody-0123456789abcdef'))).user).toBeNull()
  })

  it('gives each role its writes and reads', () => {
    const editor = { user: 'claude', role: 'editor' }
    const reader = { user: 'guest', role: 'reader' }
    expect(writeRefusal(editor, '/wiki/page/x')).toBeNull()
    expect(writeRefusal(editor, '/farelo/task/t1/archive')).toBeNull()
    expect(writeRefusal(editor, '/wiki/page/x/delete')).toMatch('Only the owner may delete')
    expect(writeRefusal(editor, '/links/delete')).toMatch('Only the owner')
    expect(writeRefusal(editor, '/news/admin')).toMatch('Only the owner')
    expect(writeRefusal(editor, '/calendar/events')).toMatch("owner's only")
    expect(writeRefusal(reader, '/wiki/page/x')).toMatch('may read but not change')
    expect(writeRefusal(reader, '/ask')).toBeNull()
    expect(writeRefusal({ user: 'owner', role: 'owner' }, '/calendar/event/x/delete')).toBeNull()
    for (const p of ['/calendar', '/calendar/event/x.json', '/day', '/week/2026-12-07']) expect(mayRead(editor, p)).toBe(false)
    expect(mayRead(editor, '/daybook')).toBe(true)
    expect(mayRead(reader, '/wiki/')).toBe(true)
    expect(mayRead({ user: null }, '/calendar')).toBe(true) // the route asks for a login
  })

  it("ties a session to its account's token, and keeps the owner's sessions from before accounts", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dim-accounts-'))
    const sessionFile = path.join(dir, 'sessions.json')
    const auth = Auth.fromEnv(ENV, { sessionFile })
    const cookie = auth.login(auth.verify(CLAUDE)).split(';')[0]
    expect(auth.identify(req({ cookie }))).toMatchObject({ user: 'claude', role: 'editor', via: 'session' })
    expect(Auth.fromEnv(ENV, { sessionFile }).identify(req({ cookie })).user).toBe('claude')
    expect(Auth.fromEnv({ ...ENV, DIM_TOKEN_CLAUDE: 'claude-token-changed-0123456' }, { sessionFile }).identify(req({ cookie })).user).toBeNull()

    // A session saved before accounts existed: no user, so the owner's.
    const old = Auth.fromEnv(ENV, { sessionFile }).login().split(';')[0]
    const saved = JSON.parse(fs.readFileSync(sessionFile, 'utf8'))
    for (const s of Object.values(saved.sessions)) { delete s.user; delete s.key }
    fs.writeFileSync(sessionFile, JSON.stringify(saved))
    expect(Auth.fromEnv(ENV, { sessionFile }).identify(req({ cookie: old })).user).toBe('owner')
    fs.rmSync(dir, { recursive: true })
  })
})

describe('accounts at the server', () => {
  const written = []
  const facet = {
    id: 'wiki',
    label: 'Wiki',
    routes (router) {
      const save = writeRoute(async ({ identity, match }) => { written.push([identity.user, match[0]]); return { json: { by: identity.user } } })
      router.add(['POST'], /^\/wiki\/page\/x(\/delete)?$/, save)
      router.get(/^\/calendar$/, ({ response, session }) => send(response, session.user ? 200 : 401, { mine: true }))
    }
  }
  const server = createServer({ facets: [facet], defaultFacet: 'wiki', services: { auth: Auth.fromEnv(ENV) } })
  const ready = new Promise(resolve => server.listen(0, resolve))
  afterAll(() => server.close())
  const call = async (token, method, p) => {
    await ready
    const res = await fetch(`http://localhost:${server.address().port}${p}`, { method, headers: { ...bearer(token), 'content-type': 'application/json', accept: 'application/json' }, body: method === 'POST' ? '{}' : undefined })
    return { status: res.status, body: await res.json() }
  }

  it('records the account as the actor, and refuses what its role may not do', async () => {
    expect(await call(CLAUDE, 'POST', '/wiki/page/x')).toEqual({ status: 200, body: { by: 'claude' } })
    expect((await call(CLAUDE, 'POST', '/wiki/page/x/delete')).status).toBe(403)
    expect((await call(GUEST, 'POST', '/wiki/page/x')).status).toBe(403)
    expect(await call(OWNER, 'POST', '/wiki/page/x/delete')).toEqual({ status: 200, body: { by: 'owner' } })
    expect(written).toEqual([['claude', '/wiki/page/x'], ['owner', '/wiki/page/x/delete']])
    expect(await call(CLAUDE, 'GET', '/calendar')).toEqual({ status: 403, body: { error: "The owner's only (signed in as claude)" } })
    expect((await call(OWNER, 'GET', '/calendar')).status).toBe(200)
  })
})
