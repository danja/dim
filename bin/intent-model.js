#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { stdout } from 'node:process'
import logger from 'loglevel'
import Config from '../src/common/Config.js'
import QueryService from '../src/common/store/QueryService.js'
import SPARQLClient from '../src/common/store/SPARQLClient.js'
import { iri } from '../src/common/store/SPARQLHelper.js'
import { chat } from '../src/common/llm/chat.js'
import { localChatProvider } from '../src/common/llm/local.js'
import { ASK_CONFIG, INTENT_CONFIG } from '../config/preferences.js'
import { intentMessages, parseIntent } from '../src/common/intent/model.js'

/**
 * Intent, second pass, as a trial: a local model suggests why a sample of
 * bookmarks were saved, those the rules (bin/intent.js, run first) found
 * nothing for. Nothing is written to the store: it writes a review file
 * for Danny to mark, to see how often it's right before going further.
 * Local models only: these are private bookmarks.
 *
 *   node bin/intent-model.js --sample 50        → data/intent-review.md
 *   options: --server ollama|llamacpp --model qwen2.5:3b
 */

logger.setLevel('warn')
const args = process.argv.slice(2)
const opt = (name, fallback) => { const i = args.indexOf(name); return i === -1 ? fallback : args[i + 1] }
const sample = Number(opt('--sample', 50))
const method = `model:${opt('--model', ASK_CONFIG.model)}`
const provider = localChatProvider(opt('--server', 'ollama'), { model: opt('--model', ASK_CONFIG.model), maxTokens: 700, timeoutMs: ASK_CONFIG.timeoutMs })

const config = Config.load()
const client = new SPARQLClient(config.get('storage.endpoint'))
const queries = new QueryService()

// The candidates: projects that aren't "someday", headings the rules sent five or more
// bookmarks to, and INTENT_CONFIG.modelProjects; never INTENT_CONFIG.notCandidates.
const not = INTENT_CONFIG.notCandidates.map(p => new RegExp(p, 'i'))
const found = new Map()
for (const r of await client.select(queries.get('intent/candidates', {}))) {
  const title = r.title.replace(/\*\*/g, '').trim()
  if (!found.has(r.target) && !not.some(p => p.test(title))) found.set(r.target, { iri: r.target, title, note: r.note ? r.note.slice(0, 80) : null })
}
for (const c of INTENT_CONFIG.modelProjects) found.set(c.iri, c)
const candidates = [...found.values()].map((c, k) => ({ id: `p${k + 1}`, ...c }))
const covered = new Set((await client.select(queries.get('intent/covered', {}))).map(r => r.bookmark))
const all = (await client.select(queries.get('intent/summarised', {}))).map(r => r.bookmark).filter(b => !covered.has(b)).sort()
const step = Math.max(1, Math.floor(all.length / sample))
const chosen = all.filter((_, k) => k % step === 0).slice(0, sample)
stdout.write(`${candidates.length} candidate projects; ${all.length} summarised bookmarks without a rule interest; asking about ${chosen.length}\n`)

const details = new Map()
for (const r of await client.select(queries.get('intent/details', { bookmarks: chosen.map(b => iri(b)).join(' ') }))) {
  if (!details.has(r.bookmark)) details.set(r.bookmark, { iri: r.bookmark, label: r.label, url: r.url, summary: r.summary, context: r.context, tags: [] })
  if (r.tag && !details.get(r.bookmark).tags.includes(r.tag)) details.get(r.bookmark).tags.push(r.tag)
}

const results = []
for (const b of chosen) {
  const item = details.get(b)
  if (!item) continue
  const started = Date.now()
  const reply = await chat(provider, intentMessages(item, candidates))
  const interest = reply.ok ? parseIntent(reply.text, item, candidates, { method }) : null
  results.push({ item, interest, raw: reply.ok ? reply.text : reply.message })
  stdout.write(`${results.length}. ${interest ? interest.purpose : 'unusable'} (${Math.round((Date.now() - started) / 1000)}s) ${item.label.slice(0, 60)}\n`)
}

const title = t => candidates.find(c => c.iri === t)?.title
const md = [
  `# Why did I save these? (${method}, ${new Date().toISOString().slice(0, 10)})`,
  '',
  'A trial of the model pass (docs/intent.md). Mark each: [x] right, [~] right kind but wrong',
  'project or reason, [-] wrong. Nothing has been written to DIM.',
  '',
  ...results.flatMap(({ item, interest, raw }, k) => [
    `${k + 1}. [ ] **${item.label}** <${item.url}>`,
    interest
      ? `   ${interest.purpose}${interest.towards ? ` → ${title(interest.towards)}` : ''} (${interest.confidence}): ${interest.reason ?? ''}`
      : `   (unusable reply: ${String(raw).replace(/\s+/g, ' ').slice(0, 120)})`,
    ''
  ])
].join('\n')
const out = path.join(Config.projectRoot, 'data', 'intent-review.md')
fs.writeFileSync(out, md)
fs.writeFileSync(out.replace(/\.md$/, '.json'), JSON.stringify(results, null, 2))
const usable = results.filter(r => r.interest).length
stdout.write(`${usable}/${results.length} usable. Review: ${out}\n`)
process.exit(0)
