#!/usr/bin/env node
import logger from 'loglevel'
import Config from '../src/common/Config.js'
import GraphRegistry from '../src/common/store/GraphRegistry.js'
import GraphWriter from '../src/common/store/GraphWriter.js'
import QueryService from '../src/common/store/QueryService.js'
import ShapeValidator from '../src/common/store/ShapeValidator.js'
import SPARQLClient from '../src/common/store/SPARQLClient.js'
import { INTENT_CONFIG } from '../config/preferences.js'
import { inferByRules } from '../src/common/intent/rules.js'
import { interestTriples, INTENT_SCHEME } from '../src/common/intent/triples.js'

/**
 * Intent, first pass: why bookmarks were saved, from the outline headings
 * above them and their tags (rules in INTENT_CONFIG; docs/intent.md).
 * Replaces graph:alignment/intent with dim:Interest resources, all
 * "proposed". Private data: never in the public Ask.
 *
 *   node bin/intent.js --dry-run            counts and a sample
 *   node bin/intent.js --dry-run --sample 50
 *   node bin/intent.js                      write them
 */

logger.setLevel('warn')
const args = process.argv.slice(2)
const sampleAt = args.indexOf('--sample')
const sample = sampleAt === -1 ? 12 : Number(args[sampleAt + 1])

const config = Config.load()
const client = new SPARQLClient(config.get('storage.endpoint'))
const queries = new QueryService()

const outline = new Map()
for (const r of await client.select(queries.get('intent/outline', {}))) outline.set(r.node, { title: r.title, parent: r.parent })
const projects = new Map()
for (const r of await client.select(queries.get('intent/projects', {}))) {
  if (!projects.has(r.project)) projects.set(r.project, { iri: r.project, title: r.title, state: r.state, nodes: [] })
  if (r.node) projects.get(r.project).nodes.push(r.node)
}
const bookmarks = new Map()
for (const r of await client.select(queries.get('intent/bookmarks', {}))) {
  if (!bookmarks.has(r.bookmark)) bookmarks.set(r.bookmark, { iri: r.bookmark, nodes: new Set(), contexts: new Set(), tags: new Set() })
  if (r.node) bookmarks.get(r.bookmark).nodes.add(r.node)
  if (r.context) bookmarks.get(r.bookmark).contexts.add(r.context)
  if (r.tag) bookmarks.get(r.bookmark).tags.add(r.tag)
}
const input = [...bookmarks.values()].map(b => ({ iri: b.iri, nodes: [...b.nodes], contexts: [...b.contexts], tags: [...b.tags] }))
const interests = inferByRules({ bookmarks: input, outline, projects: [...projects.values()], config: INTENT_CONFIG })

const title = iri => outline.get(iri)?.title?.replace(/\*\*/g, '') ?? projects.get(iri)?.title ?? iri
const count = f => {
  const m = new Map()
  for (const i of interests) { const k = f(i); if (k) m.set(k, (m.get(k) ?? 0) + 1) }
  return [...m].sort((a, b) => b[1] - a[1])
}
const covered = new Set(interests.map(i => i.subject)).size
console.log(`${input.length} bookmarks → ${interests.length} interests on ${covered} (${Math.round(100 * covered / Math.max(1, input.length))}%)`)
console.log('By purpose:', count(i => i.purpose).map(([k, n]) => `${k} ${n}`).join(', '))
console.log('Towards (top 15):')
for (const [k, n] of count(i => i.towards).slice(0, 15)) console.log(`  ${String(n).padStart(4)}  ${title(k)}`)
if (args.includes('--dry-run')) {
  console.log(`Sample of ${sample}:`)
  const step = Math.max(1, Math.floor(interests.length / sample))
  for (let k = 0; k < interests.length && k / step < sample; k += step) {
    const i = interests[k]
    console.log(`  ${i.purpose}${i.towards ? ` → ${title(i.towards)}` : ''} (${i.confidence})  ${i.subject}\n      ${i.reason}`)
  }
  process.exit(0)
}

const groups = interestTriples(interests, { method: INTENT_CONFIG.method })
const report = await (await ShapeValidator.load()).validateTriples(groups.flat())
if (!report.conforms) {
  console.error(`The interests do not conform: ${report.results[0].message}`)
  process.exit(1)
}
const registry = new GraphRegistry(client)
await registry.drop('alignment', 'intent')
const graph = await registry.register({ kind: 'alignment', id: 'intent', licence: 'personal-data', derivedFrom: INTENT_SCHEME, comment: 'Why bookmarks were saved: dim:Interest resources inferred from outline headings and tags (bin/intent.js, docs/intent.md). Proposed, not asserted.' })
const written = await new GraphWriter(client, { registry }).writeGrouped(graph, groups)
console.log(`Wrote ${written} triples to ${graph}.`)
process.exit(0)
