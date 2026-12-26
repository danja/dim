import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { execFileSync } from 'child_process'
import { parseStatus, parseLastCommit, todoItems, inboxItems } from '../../src/signals/cloneParse.js'
import { scanClones } from '../../src/signals/scanClones.js'
import { cloneTriples, cloneIri } from '../../src/signals/cloneRdf.js'
import CloneStore from '../../src/signals/CloneStore.js'
import { webUrl, repoOwner } from '../../src/common/links/repoUrl.js'

describe('reading git status', () => {
  it('reads the branch line and counts changed files', () => {
    expect(parseStatus('## main...origin/main [ahead 2, behind 1]\n M a.js\n?? b.js\n')).toEqual({ branch: 'main', upstream: 'origin/main', ahead: 2, behind: 1, uncommitted: 2 })
    expect(parseStatus('## main...origin/main\n')).toEqual({ branch: 'main', upstream: 'origin/main', ahead: 0, behind: 0, uncommitted: 0 })
    expect(parseStatus('## work\n')).toEqual({ branch: 'work', upstream: null, ahead: null, behind: null, uncommitted: 0 })
    expect(parseStatus('## main...origin/main [gone]\n')).toMatchObject({ branch: 'main', upstream: null, ahead: null })
    expect(parseStatus('## No commits yet on main\n?? x\n')).toMatchObject({ branch: 'main', uncommitted: 1 })
    expect(parseStatus('## HEAD (no branch)\n')).toMatchObject({ branch: null, uncommitted: 0 })
  })

  it('reads the last commit', () => {
    expect(parseLastCommit('2026-12-12T08:00:00+01:00\tFix the thing\n')).toEqual({ at: '2026-12-12T08:00:00+01:00', message: 'Fix the thing' })
    expect(parseLastCommit('')).toBeNull()
  })

  it('takes open TODO items and unticked INBOX items', () => {
    expect(todoItems('# TODO\n- [ ] one\n- [x] done\n  * [ ] nested\nplain\n')).toEqual(['one', 'nested'])
    expect(todoItems('- [ ] a long\n      item, wrapped\n  - a sub-point\n    of its own\n- [ ] next\n\nprose\n  indented\n')).toEqual(['a long item, wrapped', 'next'])
    expect(todoItems('## Definition of done\n- [ ] tests pass\n## Work\n- [ ] real\n')).toEqual(['real'])
    expect(todoItems(`- [ ] ${'x'.repeat(400)}`)[0]).toHaveLength(300)
    expect(inboxItems('* idea\n- [x] filed\n- [ ] maybe\ntext\n')).toEqual(['idea', 'maybe'])
  })

  it('turns remotes into web URLs and drops credentials', () => {
    expect(webUrl('git@github.com:u/dim.git')).toBe('https://github.com/u/dim')
    expect(webUrl('https://u:ghp_secret@github.com/u/dim.git')).toBe('https://github.com/u/dim')
    expect(webUrl('')).toBeNull()
    expect(repoOwner('https://github.com/Juce-Framework/JUCE')).toBe('juce-framework')
    expect(repoOwner(null)).toBeNull()
  })
})

describe('scanning a folder of clones', () => {
  let root
  const git = (dir, ...args) => execFileSync('git', ['-C', dir, ...args], { stdio: 'pipe', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.org', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.org' } })

  beforeAll(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'dim-clones-'))
    const upstream = path.join(root, '..', `${path.basename(root)}-upstream.git`)
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', upstream])
    const a = path.join(root, 'alpha')
    fs.mkdirSync(a)
    git(a, 'init', '-q', '-b', 'main')
    git(a, 'remote', 'add', 'origin', upstream)
    fs.writeFileSync(path.join(a, 'TODO.md'), '- [ ] write tests\n- [x] begin\n')
    git(a, 'add', '.')
    git(a, 'commit', '-q', '-m', 'First')
    git(a, 'push', '-q', '-u', 'origin', 'main')
    fs.writeFileSync(path.join(a, 'b.txt'), 'b')
    git(a, 'add', '.')
    git(a, 'commit', '-q', '-m', 'Second, not pushed')
    fs.writeFileSync(path.join(a, 'c.txt'), 'c')
    fs.mkdirSync(path.join(root, 'not-a-repo'))
  })
  afterAll(() => {
    fs.rmSync(root, { recursive: true, force: true })
    fs.rmSync(path.join(root, '..', `${path.basename(root)}-upstream.git`), { recursive: true, force: true })
  })

  it('finds the repositories and their state', async () => {
    const { clones, failed } = await scanClones(root)
    expect(failed).toEqual([])
    expect(clones).toHaveLength(1)
    expect(clones[0]).toMatchObject({ name: 'alpha', branch: 'main', upstream: 'origin/main', ahead: 1, behind: 0, uncommitted: 1, lastCommitMessage: 'Second, not pushed', todo: ['write tests'], inbox: [] })
    expect(clones[0].repository).toBeNull() // a local path, not a web URL
  })

  it('refuses a folder that is not there', async () => {
    await expect(scanClones(path.join(root, 'missing'))).rejects.toThrow(/is not a folder/)
  })
})

describe('CloneStore', () => {
  const c = { name: 'Alpha', path: '/home/u/github/Alpha', repository: 'https://github.com/u/alpha', branch: 'main', uncommitted: 1, ahead: null, behind: null, lastCommitAt: '2026-12-12T08:00:00+01:00', lastCommitMessage: 'x', todo: ['a "quoted" item'], inbox: [] }

  it('writes a clone as triples, leaving out what is unknown', () => {
    const triples = cloneTriples(c, '2026-12-12T09:00:00Z').join('\n')
    expect(cloneIri('Alpha')).toBe('http://purl.org/stuff/dim/clone/alpha')
    expect(triples).toMatch('<http://purl.org/stuff/dim/todoItem> "a \\"quoted\\" item"')
    expect(triples).not.toMatch('/ahead>')
  })

  it('replaces the whole graph on each scan, registering it once', async () => {
    const updates = []
    const registered = []
    const registry = { async isRegistered () { return registered.length > 0 }, async register (r) { registered.push(r) } }
    const store = new CloneStore({ client: { async update (q) { updates.push(q) } }, registry })
    await store.replaceAll([c], { root: '/home/u/github' })
    await store.replaceAll([c], { root: '/home/u/github' })
    expect(registered).toHaveLength(1)
    expect(registered[0]).toMatchObject({ kind: 'source', id: 'clones', derivedFrom: 'file:///home/u/github' })
    expect(updates.filter(q => q.startsWith('DROP SILENT GRAPH <graph:source/clones>'))).toHaveLength(2)
  })

  it('reads clones back, items split and sorted', async () => {
    const rows = [{ clone: cloneIri('Alpha'), name: 'Alpha', path: c.path, uncommitted: '1', ahead: '0', scannedAt: '2026-12-12T09:00:00Z', todos: 'b\na', inboxes: '' }]
    const store = new CloneStore({ client: { async select () { return rows } }, registry: {} })
    expect((await store.list())[0]).toMatchObject({ name: 'Alpha', uncommitted: 1, ahead: 0, behind: null, todo: ['a', 'b'], inbox: [], repository: null })
  })
})
