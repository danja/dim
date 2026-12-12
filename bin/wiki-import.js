#!/usr/bin/env node
import fs from 'fs'
import path from 'path'
import logger from 'loglevel'
import Config from '../src/common/Config.js'
import SPARQLClient from '../src/common/store/SPARQLClient.js'
import GraphRegistry from '../src/common/store/GraphRegistry.js'
import ShapeValidator from '../src/common/store/ShapeValidator.js'
import ChangeLog from '../src/common/store/ChangeLog.js'
import Repository from '../src/common/store/Repository.js'
import LinkStore from '../src/common/links/LinkStore.js'
import { parseTurtleFile } from '../src/common/rdf/TurtleReader.js'
import WikiStore from '../src/wiki/WikiStore.js'
import { mentionSync } from '../src/wiki/mentionSync.js'
import { pagesFromDataset, pagesFromMarkdownFiles } from '../src/wiki/importPages.js'
import { savePages } from '../src/wiki/savePages.js'

/**
 * Import wiki pages.
 *
 *   node bin/wiki-import.js --turtle foowiki-dump.ttl   a foowiki store dump
 *   node bin/wiki-import.js --dir notes/                every *.md file in a folder
 *   add --dry-run to list what would change without writing
 *
 * A page whose title matches an existing page becomes a new revision of it
 * (only if the text differs), so re-running an import is safe and web
 * edits stay in the history. Links between imported pages become
 * [[Title]] links and mentions. Restart the server afterwards: it caches
 * pages in memory.
 */

logger.setLevel('warn')

const args = process.argv.slice(2)
const option = name => {
  const i = args.indexOf(name)
  return i === -1 ? null : args[i + 1]
}
const turtle = option('--turtle')
const dir = option('--dir')
const dryRun = args.includes('--dry-run')
if (!turtle === !dir) {
  console.error('Usage: node bin/wiki-import.js (--turtle <file.ttl> | --dir <folder>) [--dry-run]')
  process.exit(1)
}

let pages
if (turtle) {
  pages = pagesFromDataset(await parseTurtleFile(turtle))
} else {
  const names = (await fs.promises.readdir(dir)).filter(n => n.toLowerCase().endsWith('.md')).sort()
  pages = pagesFromMarkdownFiles(await Promise.all(names.map(async name => ({ name, text: await fs.promises.readFile(path.join(dir, name), 'utf8') }))))
}
if (!pages.length) {
  console.error(`No pages found in ${turtle ?? dir}.`)
  process.exit(1)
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
const mentions = mentionSync({ store, links })

const { counts, saved } = await savePages({
  store,
  pages,
  dryRun,
  log: (status, title, error) => error
    ? console.error(`  failed    ${title}: ${error.message}${error.violations ? ` (${error.violations.join('; ')})` : ''}`)
    : console.log(`  ${status.padEnd(9)} ${title}`)
})

let mentioned = 0
for (const page of saved) mentioned += (await mentions.sync(page, 'import')).length

console.log(`${dryRun ? 'Would import' : 'Imported'} ${pages.length} pages from ${turtle ?? dir}: ${JSON.stringify(counts)}`)
if (!dryRun) console.log(`  ${mentioned} mentions linked. Restart the server to see them at /wiki/`)
