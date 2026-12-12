import fs from 'fs'
import path from 'path'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { parseStatus, parseLastCommit, todoItems, inboxItems } from './cloneParse.js'
import { webUrl } from '../common/links/repoUrl.js'

/**
 * The git repositories directly under a folder (~/github/*), as they stand:
 * branch, changed files, commits not pushed, the last commit, and the open
 * items in TODO.md and INBOX.md. Read only: git runs with
 * --no-optional-locks, so even status doesn't refresh the index.
 */

const run = promisify(execFile)
const TIMEOUT_MS = 15000

export async function runGit (dir, args) {
  const { stdout } = await run('git', ['--no-optional-locks', '-C', dir, ...args], { timeout: TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024 })
  return stdout
}

const readIf = file => fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''

/** One repository → a clone record. */
export async function scanClone (dir, { git = runGit } = {}) {
  const status = parseStatus(await git(dir, ['status', '--porcelain=v1', '--branch']))
  const last = parseLastCommit(await git(dir, ['log', '-1', '--format=%cI%x09%s']).catch(() => ''))
  const remote = await git(dir, ['remote', 'get-url', 'origin']).catch(() => '')
  return {
    name: path.basename(dir),
    path: dir,
    repository: webUrl(remote.trim()),
    ...status,
    lastCommitAt: last?.at ?? null,
    lastCommitMessage: last?.message ?? null,
    todo: todoItems(readIf(path.join(dir, 'TODO.md'))),
    inbox: inboxItems(readIf(path.join(dir, 'INBOX.md')))
  }
}

/** → { clones, failed: [{ path, error }] }, clones in name order. */
export async function scanClones (root, { git = runGit } = {}) {
  const base = path.resolve(root)
  if (!fs.statSync(base, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`${base} is not a folder`)
  const dirs = fs.readdirSync(base, { withFileTypes: true })
    .filter(e => e.isDirectory() && fs.existsSync(path.join(base, e.name, '.git')))
    .map(e => path.join(base, e.name))
    .sort()
  const clones = []
  const failed = []
  for (const dir of dirs) {
    try {
      clones.push(await scanClone(dir, { git }))
    } catch (error) {
      failed.push({ path: dir, error: String(error.stderr || error.message).trim().split('\n')[0] })
    }
  }
  return { clones, failed }
}
