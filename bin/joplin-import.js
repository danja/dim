#!/usr/bin/env node
import fs from 'fs'
import path from 'path'
import os from 'os'
import logger from 'loglevel'
import Config from '../src/common/Config.js'
import SPARQLClient from '../src/common/store/SPARQLClient.js'
import GraphRegistry from '../src/common/store/GraphRegistry.js'
import ShapeValidator from '../src/common/store/ShapeValidator.js'
import ChangeLog from '../src/common/store/ChangeLog.js'
import Repository from '../src/common/store/Repository.js'
import LinkStore from '../src/common/links/LinkStore.js'
import WikiStore from '../src/wiki/WikiStore.js'
import { mentionSync } from '../src/wiki/mentionSync.js'
import { fromJoplin } from '../src/wiki/joplin.js'
import { savePages } from '../src/wiki/savePages.js'
import { saveBookmark } from '../src/gnamgnam/saveBookmark.js'

/**
 * Import a Joplin sync folder (the .md files Joplin keeps on a WebDAV or
 * file sync target): notes become wiki pages, notes that are only a link
 * become bookmarks, plus an index page "Joplin notes". What is kept and how
 * is in src/wiki/joplin.js; docs/commands-wiki.md, "Joplin".
 *
 *   node bin/joplin-import.js --dir ~/github/hyperdata-static/webdav/joplin [--dry-run]
 *
 * Safe to run again: pages are matched by title (a changed one gets a new
 * revision) and a URL already bookmarked is left alone. Afterwards, fetch
 * and summarise the new bookmarks (node bin/enrich.js) and restart the server.
 */

logger.setLevel('warn')

const args = process.argv.slice(2)
const at = args.indexOf('--dir')
if (at === -1 || !args[at + 1]) {
  console.error('Usage: node bin/joplin-import.js --dir <Joplin sync folder> [--dry-run]')
  process.exit(2)
}
const dir = path.resolve(args[at + 1].replace(/^~(?=\/|$)/, os.homedir()))
const dryRun = args.includes('--dry-run')

const names = (await fs.promises.readdir(dir)).filter(n => n.endsWith('.md'))
const { pages, bookmarks, skipped } = fromJoplin(await Promise.all(names.map(async name => ({ name, text: await fs.promises.readFile(path.join(dir, name), 'utf8') }))))
if (!pages.length && !bookmarks.length) {
  console.error(`No Joplin notes found in ${dir}.`)
  process.exit(1)
}
console.log(`${names.length} items in ${dir}: ${pages.length} pages and ${bookmarks.length} bookmarks to import; left out ${skipped.tutorial} tutorial notes and ${skipped.conflict} conflict copies; ${skipped.empty} title-only notes listed on one page.`)

if (dryRun) {
  for (const p of pages) console.log(`  page      ${p.title}  [${p.tags.join(', ')}]`)
  for (const b of bookmarks) console.log(`  bookmark  ${b.url}${b.title ? `  (${b.title})` : ''}`)
  console.log('--dry-run: nothing written')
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
const links = new LinkStore({ client, repository })
const store = new WikiStore({ client, repository, links })

const { counts, saved } = await savePages({
  store,
  pages,
  log: (status, title, error) => { if (error) console.error(`  failed    ${title}: ${error.message}${error.violations ? ` (${error.violations.join('; ')})` : ''}`) }
})
let mentioned = 0
const mentions = mentionSync({ store, links })
for (const page of saved) mentioned += (await mentions.sync(page, 'import')).length

const marks = { created: 0, existing: 0, failed: 0 }
for (const b of bookmarks) {
  try {
    const { created } = await saveBookmark({ url: b.url, title: b.title, tags: b.tags, client, repository, actor: 'import' })
    marks[created ? 'created' : 'existing']++
  } catch (error) {
    marks.failed++
    console.error(`  failed    bookmark ${b.url}: ${error.message}`)
  }
}

console.log(`Pages: ${JSON.stringify(counts)}, ${mentioned} mentions linked. Bookmarks: ${JSON.stringify(marks)}.`)
console.log('Next: node bin/enrich.js (fetch and summarise the new bookmarks), then restart the server.')
if (counts.failed || marks.failed) process.exit(1)
