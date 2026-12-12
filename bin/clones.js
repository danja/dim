#!/usr/bin/env node
import path from 'path'
import os from 'os'
import Config from '../src/common/Config.js'
import SPARQLClient from '../src/common/store/SPARQLClient.js'
import CloneStore from '../src/signals/CloneStore.js'
import { scanClones } from '../src/signals/scanClones.js'

/**
 * Scan the git clones directly under a folder into graph:source/clones
 * (replacing the last scan): branch, changed files, commits not pushed, the
 * last commit, open items in TODO.md and INBOX.md. Projects with a matching
 * clone path or repository show them; /farelo/projects lists the clones no
 * project claims yet. git only reads (docs/commands-farelo.md, "Projects").
 *
 *   node bin/clones.js --root ~/github [--dry-run]
 *   CLONES_ROOT=~/github node bin/clones.js
 *
 * --dry-run prints what it found and writes nothing (no store needed).
 */

const args = process.argv.slice(2)
const at = args.indexOf('--root')
const given = at === -1 ? process.env.CLONES_ROOT : args[at + 1]
if (!given) {
  console.error('Usage: node bin/clones.js --root <folder of clones> [--dry-run]   (or set CLONES_ROOT)')
  process.exit(2)
}
const root = path.resolve(given.replace(/^~(?=\/|$)/, os.homedir()))
const dryRun = args.includes('--dry-run')

try {
  const started = Date.now()
  const { clones, failed } = await scanClones(root)
  for (const c of clones) {
    const flags = [
      c.uncommitted ? `${c.uncommitted} changed` : '',
      c.ahead ? `${c.ahead} unpushed` : '',
      c.upstream ? '' : 'no upstream',
      c.todo.length ? `${c.todo.length} todo` : '',
      c.inbox.length ? `${c.inbox.length} inbox` : ''
    ].filter(Boolean).join(', ')
    console.log(`${c.name.padEnd(28)} ${(c.lastCommitAt ?? 'no commits').slice(0, 10)}  ${flags}`)
  }
  for (const f of failed) console.error(`  skipped ${f.path}: ${f.error}`)
  const summary = `${clones.length} clones under ${root} (${((Date.now() - started) / 1000).toFixed(1)}s)`
  if (dryRun) {
    console.log(`${summary}; --dry-run, nothing written`)
  } else {
    const store = new CloneStore({ client: new SPARQLClient(Config.load().get('storage.endpoint')) })
    const triples = await store.replaceAll(clones, { root })
    console.log(`${summary}; ${triples} triples written to ${store.graph}`)
  }
} catch (error) {
  console.error(`Clone scan failed: ${error.message}`)
  process.exit(1)
}
