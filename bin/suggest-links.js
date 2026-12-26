#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { stdout } from 'node:process'
import logger from 'loglevel'
import Config from '../src/common/Config.js'
import SPARQLClient from '../src/common/store/SPARQLClient.js'
import GraphRegistry from '../src/common/store/GraphRegistry.js'
import ShapeValidator from '../src/common/store/ShapeValidator.js'
import ChangeLog from '../src/common/store/ChangeLog.js'
import Repository from '../src/common/store/Repository.js'
import OutlineStore from '../src/trestle/OutlineStore.js'
import GoalStore from '../src/common/goals/GoalStore.js'
import TaskStore from '../src/farelo/TaskStore.js'
import ProjectStore from '../src/farelo/projects/ProjectStore.js'
import { cloneFor } from '../src/farelo/projects/rules.js'
import CloneStore from '../src/signals/CloneStore.js'
import SuggestionStore from '../src/farelo/suggest/SuggestionStore.js'
import { dependencyMessages, helpMessages, parseSuggestions } from '../src/farelo/suggest/model.js'
import { suggestionTriples } from '../src/farelo/suggest/rdf.js'
import { chat } from '../src/common/llm/chat.js'
import { localChatProvider, llamacppModelReady } from '../src/common/llm/local.js'
import { SUGGEST_CONFIG } from '../config/preferences.js'

/**
 * Ask a local model which tasks wait on which, within each active project,
 * and which projects help which (from their goals and READMEs). The answers
 * go to graph:alignment/suggested-links for /farelo/suggested, where they are
 * accepted or rejected; nothing is linked here. Local models only: the tasks
 * are private. A minute or three per project. docs/goals.md.
 *
 *   node --env-file=.env bin/suggest-links.js [--dry-run] [--project <title>] [--server basalt|llamacpp|ollama]
 *
 * --dry-run prints what it found and writes nothing. --project does one
 * project's tasks and leaves the other suggestions alone.
 */

logger.setLevel('warn')
const args = process.argv.slice(2)
const opt = name => { const i = args.indexOf(name); return i === -1 ? null : args[i + 1] }
const dryRun = args.includes('--dry-run')
const server = opt('--server') ?? SUGGEST_CONFIG.server
const fail = message => { console.error(message); process.exit(1) }

const provider = localChatProvider(server, SUGGEST_CONFIG)
if (provider.kind === 'openai') {
  const { ready, reason } = await llamacppModelReady({ ...provider, timeoutMs: 5000 })
  if (!ready) fail(`${server} isn't ready (${reason}); not loading it.`)
}
const client = new SPARQLClient(Config.load().get('storage.endpoint'))
const registry = new GraphRegistry(client)
const validator = await ShapeValidator.load()
const repository = new Repository({ client, validator, changeLog: new ChangeLog({ client, registry }), registry })
const tasks = new TaskStore({ client, repository })
const projects = new ProjectStore({ client, repository, tasks })
const goals = new GoalStore({ client, registry, outlines: new OutlineStore({ client, repository }) })
const store = new SuggestionStore({ client, repository, tasks, projects, goals })
const clones = await new CloneStore({ client, registry }).list()
const method = `model:${provider.model}`

const live = await tasks.list()
const inactive = await projects.inactive()
const active = (await projects.list()).filter(({ project }) => !inactive.has(project.iri) && project.status !== 'done')
const only = opt('--project')
const chosen = only ? active.filter(({ project }) => project.title === only) : active
if (!chosen.length) fail(only ? `No active project is called ${only}` : 'No active projects')

for (const { project } of chosen) {
  const items = live.filter(t => t.project === project.iri && t.status !== 'done' && !t.isProject)
  if (items.length < 2) continue
  const existing = items.flatMap(t => t.dependsOn.map(to => ({ from: t.iri, to })))
  await ask(project.title, project.iri, dependencyMessages(project, items), items, { kind: 'dependsOn', existing })
}
if (!only && active.length > 1) {
  const items = active.map(({ project, details }) => ({ iri: project.iri, title: project.title, about: [details.goal, readme(details)].filter(Boolean).join(' ') }))
  await ask('Between projects', 'http://purl.org/stuff/dim/outline/goals', helpMessages(items), items, { kind: 'helps', existing: [] })
}
process.exit(0)

function readme (details) {
  const clone = cloneFor(details, clones)
  const file = clone && path.join(clone.path, 'README.md')
  if (!file || !fs.existsSync(file)) return ''
  // Badges, images and tags say nothing about the project.
  return fs.readFileSync(file, 'utf8').replace(/\[?!\[[^\]]*\]\([^)]*\)(\]\([^)]*\))?|<[^>]+>/g, ' ').slice(0, 2000)
}

async function ask (name, scope, messages, items, rules) {
  const reply = await chat(provider, messages)
  if (!reply.ok && reply.kind === 'fatal') fail(`${server}: ${reply.message}`)
  const found = reply.ok ? parseSuggestions(reply.text, items, rules) : null
  // An unusable answer leaves that scope's earlier suggestions as they were.
  if (!found) return stdout.write(`${name}: no usable answer (${reply.ok ? 'not a JSON list' : reply.message}); left as it was\n`)
  const title = iri => items.find(i => i.iri === iri).title
  stdout.write(`${name}: ${found.length} from ${items.length}\n${found.map(s => `  ${s.confidence}  ${title(s.from)}\n        ${s.kind === 'helps' ? 'helps' : 'waits on'} ${title(s.to)} (${s.reason})\n`).join('')}`)
  if (dryRun) return
  const report = await validator.validateTriples(found.flatMap(s => suggestionTriples(s, { scope, method })))
  if (!report.conforms) fail(`The suggestions do not conform: ${report.results[0].message}`)
  await store.replaceScope(scope, found, { method })
}
