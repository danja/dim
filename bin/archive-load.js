#!/usr/bin/env node
import fs from 'fs'
import path from 'path'
import os from 'os'
import { spawn } from 'child_process'
import Config from '../src/common/Config.js'
import SPARQLClient from '../src/common/store/SPARQLClient.js'
import ArchiveLoader from '../src/archive/ArchiveLoader.js'
import { readPosts } from '../src/archive/sources/knobot.js'
import { fromFiles } from '../src/archive/sources/makesite.js'

/**
 * Load an old blog into the Archive (graph:source/<collection>), replacing
 * what was loaded before. The collection must be in config.json
 * archive.collections, which gives its site (the posts' address prefix).
 *
 *   node bin/archive-load.js dannyayers --knobot main_backup-cleaner.zip   (or the .n3)
 *   node bin/archive-load.js hyperdata-blog --makesite makesite/content/blog
 *   add --dry-run to list the posts without writing
 *
 * docs/commands-archive.md. Restart the server afterwards, or wait for the
 * Archive's cache (ARCHIVE_CONFIG.cacheMinutes).
 */

const args = process.argv.slice(2)
const option = name => { const i = args.indexOf(name); return i === -1 ? null : args[i + 1] }
const id = args[0]
const knobot = option('--knobot')
const makesite = option('--makesite')
const dryRun = args.includes('--dry-run')
if (!id || id.startsWith('--') || !knobot === !makesite) {
  console.error('Usage: node bin/archive-load.js <collection> (--knobot <dump.zip|dump.n3> | --makesite <content/blog folder>) [--dry-run]')
  process.exit(2)
}
const home = p => path.resolve(p.replace(/^~(?=\/|$)/, os.homedir()))

const config = Config.load()
const collection = config.get('archive.collections').find(c => c.id === id)
if (!collection) {
  console.error(`No collection "${id}" in config.json archive.collections.`)
  process.exit(2)
}
if (collection.graph !== `graph:source/${id}`) {
  console.error(`Collection "${id}" reads ${collection.graph}; bin/archive-load.js writes graph:source/${id}.`)
  process.exit(2)
}

let posts
let source
if (knobot) {
  source = home(knobot)
  const stream = source.endsWith('.zip') ? spawn('unzip', ['-p', source]).stdout : fs.createReadStream(source)
  posts = await readPosts(stream, { site: collection.site })
} else {
  source = home(makesite)
  const names = fs.readdirSync(source).filter(n => n.endsWith('.md'))
  posts = fromFiles(names.map(name => ({ name, text: fs.readFileSync(path.join(source, name), 'utf8') })), { site: collection.site })
}
const years = {}
for (const p of posts) years[p.created?.slice(0, 4) ?? 'undated'] = (years[p.created?.slice(0, 4) ?? 'undated'] ?? 0) + 1
console.log(`${posts.length} posts from ${source}: ${Object.entries(years).map(([y, n]) => `${y} ${n}`).join(', ')}`)
if (dryRun) {
  for (const p of posts) console.log(`  ${p.created?.slice(0, 10) ?? '          '}  ${p.title}  <${p.iri}>`)
  process.exit(0)
}

const client = new SPARQLClient(config.get('storage.endpoint'))
if (!(await client.isReachable())) {
  console.error(`SPARQL endpoint ${config.get('storage.endpoint.query')} is not reachable.`)
  process.exit(1)
}
const written = await new ArchiveLoader({ client }).replace(id, posts, { source: `file://${source}`, comment: `${collection.label}: old blog posts (bin/archive-load.js)` })
console.log(`${written} triples written to graph:source/${id}. Restart the server to see them in the Archive.`)
