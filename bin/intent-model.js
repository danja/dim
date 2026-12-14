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
import SPARQLClient from '../src/common/store/SPARQLClient.js'
import { iri } from '../src/common/store/SPARQLHelper.js'
import { chat } from '../src/common/llm/chat.js'
import { localChatProvider } from '../src/common/llm/local.js'
import { ASK_CONFIG } from '../config/preferences.js'
import { intentMessages, parseIntent } from '../src/common/intent/model.js'
import { loadCandidates } from '../src/common/intent/candidates.js'
import { interestTriples, INTENT_SCHEME } from '../src/common/intent/triples.js'

/**
 * Intent, second pass: a local model suggests why bookmarks were saved,
 * for those the rules (bin/intent.js, run first) found nothing for and
 * that have a summary to read. Local models only: private bookmarks.
 *
 *   node bin/intent-model.js --sample 50   a trial → data/intent-review.md, nothing stored
 *   node bin/intent-model.js --all         all of them → data/intent-model.jsonl
 *                                          (resumes: what's there is skipped)
 *   node bin/intent-model.js --write       data/intent-model.jsonl → graph:alignment/intent-model
 *   options: --server llamacpp|ollama --model <name>
 *            (default: llama.cpp with LLAMACPP_MODEL if LLAMACPP_URL is set, else Ollama with ASK_CONFIG.model)
 */

logger.setLevel('warn')
const args = process.argv.slice(2)
const opt = (name, fallback) => { const i = args.indexOf(name); return i === -1 ? fallback : args[i + 1] }
const server = opt('--server', process.env.LLAMACPP_URL ? 'llamacpp' : 'ollama')
const model = opt('--model', server === 'llamacpp' ? process.env.LLAMACPP_MODEL : ASK_CONFIG.model)
const method = `model:${model}`
const DATA = path.join(Config.projectRoot, 'data')
const LOG = path.join(DATA, 'intent-model.jsonl')

const client = new SPARQLClient(Config.load().get('storage.endpoint'))
const queries = new QueryService()

if (args.includes('--write')) {
  const groups = interestTriples(readLog().filter(r => r.interest).map(r => r.interest), { method })
  const report = await (await ShapeValidator.load()).validateTriples(groups.flat())
  if (!report.conforms) { console.error(`The interests do not conform: ${report.results[0].message}`); process.exit(1) }
  const registry = new GraphRegistry(client)
  await registry.drop('alignment', 'intent-model')
  const graph = await registry.register({ kind: 'alignment', id: 'intent-model', licence: 'personal-data', derivedFrom: INTENT_SCHEME, comment: `Why bookmarks were saved, as a local model (${method}) suggested from their summaries (bin/intent-model.js, docs/intent.md). Proposed, not asserted.` })
  const written = await new GraphWriter(client, { registry }).writeGrouped(graph, groups)
  stdout.write(`Wrote ${groups.length} interests (${written} triples) to ${graph}.\n`)
  process.exit(0)
}

const provider = localChatProvider(server, { model, maxTokens: 700, timeoutMs: ASK_CONFIG.timeoutMs })
const candidates = await loadCandidates(client, queries)
const covered = new Set((await client.select(queries.get('intent/covered', {}))).map(r => r.bookmark))
const todo = (await client.select(queries.get('intent/summarised', {}))).map(r => r.bookmark).filter(b => !covered.has(b)).sort()
const all = args.includes('--all')
const done = all ? new Set(readLog().map(r => r.iri)) : new Set()
const sample = Number(opt('--sample', 50))
const step = Math.max(1, Math.floor(todo.length / sample))
const chosen = all ? todo.filter(b => !done.has(b)) : todo.filter((_, k) => k % step === 0).slice(0, sample)
stdout.write(`${candidates.length} candidate projects; ${todo.length} summarised bookmarks without a rule interest; ${done.size} done before; asking about ${chosen.length} (${method})\n`)

const results = []
const started = Date.now()
for (let k = 0; k < chosen.length; k += 50) {
  for (const item of await details(chosen.slice(k, k + 50))) {
    const reply = await chat(provider, intentMessages(item, candidates))
    if (!reply.ok && reply.kind !== 'failed') { stdout.write(`Stopping: ${reply.message}. Run again to resume.\n`); process.exit(1) }
    const interest = reply.ok ? parseIntent(reply.text, item, candidates, { method }) : null
    results.push({ item, interest, raw: reply.ok ? reply.text : reply.message })
    if (all) fs.appendFileSync(LOG, JSON.stringify({ iri: item.iri, interest }) + '\n')
    if (results.length % (all ? 100 : 1) === 0) stdout.write(`${results.length}/${chosen.length} (${Math.round((Date.now() - started) / 1000)}s)\n`)
  }
}
if (all) {
  stdout.write(`Done: ${readLog().filter(r => r.interest).length} usable of ${readLog().length}. Next: node bin/intent-model.js --write\n`)
  process.exit(0)
}
writeReview(results)
process.exit(0)

function readLog () {
  if (!fs.existsSync(LOG)) return []
  return fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l))
}

async function details (bookmarks) {
  const byIri = new Map()
  for (const r of await client.select(queries.get('intent/details', { bookmarks: bookmarks.map(b => iri(b)).join(' ') }))) {
    if (!byIri.has(r.bookmark)) byIri.set(r.bookmark, { iri: r.bookmark, label: r.label, url: r.url, summary: r.summary, context: r.context, tags: [] })
    if (r.tag && !byIri.get(r.bookmark).tags.includes(r.tag)) byIri.get(r.bookmark).tags.push(r.tag)
  }
  return bookmarks.map(b => byIri.get(b)).filter(Boolean)
}

function writeReview (results) {
  const title = t => candidates.find(c => c.iri === t)?.title
  const md = [
    `# Why did I save these? (${method}, ${new Date().toISOString().slice(0, 10)})`, '',
    'A trial of the model pass (docs/intent.md). Mark each: [x] right, [~] right kind but wrong',
    'project or reason, [-] wrong. Nothing has been written to DIM.', '',
    ...results.flatMap(({ item, interest, raw }, k) => [
      `${k + 1}. [ ] **${item.label}** <${item.url}>`,
      interest
        ? `   ${interest.purpose}${interest.towards ? ` → ${title(interest.towards)}` : ''} (${interest.confidence}): ${interest.reason ?? ''}`
        : `   (unusable reply: ${String(raw).replace(/\s+/g, ' ').slice(0, 120)})`,
      ''
    ])
  ].join('\n')
  fs.writeFileSync(path.join(DATA, 'intent-review.md'), md)
  stdout.write(`${results.filter(r => r.interest).length}/${results.length} usable. Review: data/intent-review.md\n`)
}
