#!/usr/bin/env node
import { readFile } from 'node:fs/promises'
import logger from 'loglevel'
import Config from '../src/common/Config.js'
import SPARQLClient from '../src/common/store/SPARQLClient.js'
import GraphRegistry from '../src/common/store/GraphRegistry.js'
import ShapeValidator from '../src/common/store/ShapeValidator.js'
import ChangeLog from '../src/common/store/ChangeLog.js'
import Repository from '../src/common/store/Repository.js'
import { parseBrowserBookmarks } from '../src/gnamgnam/harvest/BrowserBookmarks.js'
import { parseJsonBookmarks } from '../src/gnamgnam/harvest/JsonBookmarks.js'
import { parseDeliciousTurtle } from '../src/gnamgnam/harvest/DeliciousTurtle.js'
import { saveBookmark } from '../src/gnamgnam/saveBookmark.js'

/**
 * Import bookmarks from a browser's HTML export (Chrome, Edge, Firefox,
 * Safari: Bookmark manager → Export).
 *
 *   node bin/bookmarks-import.js <file.html> [--dry-run] [--no-folder-tags]
 *   node bin/bookmarks-import.js delicious.ttl [--dry-run]
 *   node bin/bookmarks-import.js links.json [--dry-run]
 *
 * A .ttl file is read as an old Delicious export (one triple per line; see
 * src/gnamgnam/harvest/DeliciousTurtle.js): its tags are kept and every
 * bookmark is also tagged `delicious`, its note becomes the description.
 * Old links are often dead: run `node bin/enrich.js --only-new --summariser
 * extractive` to fetch them (recording each status), then
 * `node bin/deadlinks.js --wayback` for archived copies.
 *
 * A .json file is a plain list: [{ url, title?, description?, context?, tags? }]
 * (src/gnamgnam/harvest/JsonBookmarks.js), its context saying why each was saved.
 *
 * Saved to graph:facet/gnamgnam like any bookmark made in DIM, so a later
 * `ingest` keeps them. Folders become tags. A URL already bookmarked is
 * skipped, so re-running only adds what is new. Restart the server afterwards
 * (bookmarks are cached in memory); `enrich` fills in the summaries.
 */

logger.setLevel('warn')
const args = process.argv.slice(2)
const file = args.find(a => !a.startsWith('--'))
const dryRun = args.includes('--dry-run')
const folderTags = !args.includes('--no-folder-tags')
if (!file) {
  console.error('Usage: node bin/bookmarks-import.js <file.html | delicious.ttl | links.json> [--dry-run] [--no-folder-tags]')
  process.exit(2)
}

const delicious = file.toLowerCase().endsWith('.ttl')
let marks
if (file.toLowerCase().endsWith('.json')) {
  const parsed = parseJsonBookmarks(await readFile(file, 'utf8'))
  marks = parsed.marks
  for (const reason of parsed.skipped) console.log(`Skipped ${reason}.`)
} else if (delicious) {
  const parsed = parseDeliciousTurtle(await readFile(file, 'utf8'))
  marks = parsed.marks.map(m => ({ ...m, tags: [...m.tags, 'delicious'] }))
  if (parsed.skipped) console.log(`${parsed.skipped} lines could not be read and were skipped.`)
} else {
  marks = parseBrowserBookmarks(await readFile(file, 'utf8'))
}
console.log(`${marks.length} bookmarks in ${file}.`)
if (dryRun) {
  for (const m of marks) console.log(`${m.tags.length ? `[${m.tags.join(', ')}] ` : ''}${m.title ?? ''} <${m.url}>`)
  process.exit(0)
}

const config = Config.load()
const client = new SPARQLClient(config.get('storage.endpoint'))
if (!(await client.isReachable())) {
  console.error(`SPARQL endpoint ${config.get('storage.endpoint.query')} is not reachable.`)
  process.exit(1)
}
const registry = new GraphRegistry(client)
const repository = new Repository({ client, validator: await ShapeValidator.load(), changeLog: new ChangeLog({ client, registry }), registry })

let added = 0
let skipped = 0
const failed = []
for (const m of marks) {
  const context = m.context ?? (delicious ? `Saved on Delicious${m.date ? ` ${m.date.slice(0, 10)}` : ''}` : 'Imported from a browser')
  try {
    const saved = await saveBookmark({ url: m.url, title: m.title, description: m.description ?? null, tags: folderTags || delicious ? m.tags : [], context, client, repository, actor: 'import' })
    if (saved.created) added++
    else skipped++
  } catch (error) {
    // One bad entry (a URL that isn't one) shouldn't stop the rest.
    failed.push(`${m.url}: ${error.message}`)
  }
  if ((added + skipped + failed.length) % 100 === 0) console.log(`  ${added + skipped + failed.length}/${marks.length}`)
}
for (const f of failed) console.error(`  not saved: ${f}`)
console.log(`Added ${added} bookmarks, skipped ${skipped} already saved${failed.length ? `, ${failed.length} not saved` : ''}. Restart the server to see them.`)
