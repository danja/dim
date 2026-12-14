#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { stdout } from 'node:process'
import logger from 'loglevel'
import Config from '../src/common/Config.js'
import GraphRegistry from '../src/common/store/GraphRegistry.js'
import GraphWriter from '../src/common/store/GraphWriter.js'
import QueryService from '../src/common/store/QueryService.js'
import ShapeValidator from '../src/common/store/ShapeValidator.js'
import { buildApp } from '../src/app.js'
import { chat } from '../src/common/llm/chat.js'
import { localChatProvider } from '../src/common/llm/local.js'
import { ASK_CONFIG, INTENT_CONFIG } from '../config/preferences.js'
import { motives } from '../src/common/intent/motives.js'
import { postMessages, parsePostIntent } from '../src/common/intent/postModel.js'
import { loadCandidates } from '../src/common/intent/candidates.js'
import { interestTriples, INTENT_SCHEME } from '../src/common/intent/triples.js'

/**
 * Intent, third pass: why Danny wrote his posts. Posts on his own sites
 * (INTENT_CONFIG.writingSites) with a sentence that states a reason
 * (motives.js) go to a local model, which picks a kind of writing and a
 * project and says why, from those sentences.
 *
 *   node bin/intent-posts.js --dry-run      how many, and a few sentences
 *   node bin/intent-posts.js --all          → data/intent-posts.jsonl (resumes)
 *   node bin/intent-posts.js --write        → graph:alignment/intent-posts
 *   options: --server llamacpp|ollama --model <name>, --sample N (with --all: only N)
 */

logger.setLevel('warn')
const args = process.argv.slice(2)
const opt = (name, fallback) => { const i = args.indexOf(name); return i === -1 ? fallback : args[i + 1] }
const server = opt('--server', process.env.LLAMACPP_URL ? 'llamacpp' : 'ollama')
const model = opt('--model', server === 'llamacpp' ? process.env.LLAMACPP_MODEL : ASK_CONFIG.model)
const method = `writing:${model}`
const LOG = path.join(Config.projectRoot, 'data', 'intent-posts.jsonl')
const readLog = () => fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : []

const app = await buildApp({ config: Config.load(), projectRoot: Config.projectRoot })
const { client } = app

if (args.includes('--write')) {
  const dated = i => { const d = i.subject.match(/(\d{4})[/-](\d{2})[/-](\d{2})/); return d ? { ...i, date: `${d[1]}-${d[2]}-${d[3]}` } : i }
  const groups = interestTriples(readLog().filter(r => r.interest).map(r => dated(r.interest)), { method })
  const report = await (await ShapeValidator.load()).validateTriples(groups.flat())
  if (!report.conforms) { console.error(`The interests do not conform: ${report.results[0].message}`); process.exit(1) }
  const registry = new GraphRegistry(client)
  await registry.drop('alignment', 'intent-posts')
  const graph = await registry.register({ kind: 'alignment', id: 'intent-posts', licence: 'personal-data', derivedFrom: INTENT_SCHEME, comment: `Why Danny wrote his posts, as a local model (${method}) read the sentences in them that give reasons (bin/intent-posts.js, docs/intent.md). Proposed, not asserted.` })
  const written = await new GraphWriter(client, { registry }).writeGrouped(graph, groups)
  stdout.write(`Wrote ${groups.length} interests (${written} triples) to ${graph}.\n`)
  process.exit(0)
}

const host = iri => iri.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]
const archive = app.facets.find(f => f.id === 'archive')
const posts = (await archive.documents())
  .filter(d => INTENT_CONFIG.writingSites.includes(host(d.iri)))
  .map(d => {
    const [title, ...rest] = d.text.split('\n\n')
    const date = d.iri.match(/(\d{4})[/-](\d{2})[/-](\d{2})/)
    return { iri: d.iri, title, text: rest.join('\n\n'), date: date ? `${date[1]}-${date[2]}-${date[3]}` : null, motives: motives(d.text) }
  })
  .filter(p => p.motives.length)
  .sort((a, b) => a.iri.localeCompare(b.iri))
stdout.write(`${posts.length} posts state a reason\n`)
if (args.includes('--dry-run')) {
  for (const p of posts.filter((_, k) => k % Math.ceil(posts.length / 10) === 0)) stdout.write(`  ${p.title}\n    ${p.motives[0]}\n`)
  process.exit(0)
}

const provider = localChatProvider(server, { model, maxTokens: 400, timeoutMs: ASK_CONFIG.timeoutMs })
const candidates = await loadCandidates(client, new QueryService())
const done = new Set(readLog().map(r => r.iri))
const todo = posts.filter(p => !done.has(p.iri)).slice(0, Number(opt('--sample', Infinity)))
stdout.write(`${done.size} done before; asking about ${todo.length} (${method})\n`)
const started = Date.now()
let n = 0
for (const post of todo) {
  const reply = await chat(provider, postMessages(post, candidates))
  if (!reply.ok && reply.kind !== 'failed') { stdout.write(`Stopping: ${reply.message}. Run again to resume.\n`); process.exit(1) }
  const interest = reply.ok ? parsePostIntent(reply.text, post, candidates, { method }) : null
  fs.appendFileSync(LOG, JSON.stringify({ iri: post.iri, interest }) + '\n')
  if (++n % 50 === 0 || args.includes('--sample')) stdout.write(`${n}/${todo.length} (${Math.round((Date.now() - started) / 1000)}s)${args.includes('--sample') && interest ? ` ${interest.purpose}: ${interest.reason}` : ''}\n`)
}
stdout.write(`Done: ${readLog().filter(r => r.interest).length} usable of ${readLog().length}. Next: node bin/intent-posts.js --write\n`)
process.exit(0)
