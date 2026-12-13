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
import { readRepoDocs } from '../src/archive/sources/gitDocs.js'
import { readRepoMap } from '../src/archive/sources/gitRepoMap.js'
import { waybackPages } from '../src/archive/sources/wayback.js'
import { fromWordpressPages } from '../src/archive/sources/wordpress.js'
import { wordpressComPosts } from '../src/archive/sources/wordpressApi.js'
import { readPostcraftSite } from '../src/archive/sources/postcraft.js'
import { readPluginCatalogue } from '../src/archive/sources/pluginProfiles.js'

/**
 * Load an old blog into the Archive (graph:source/<collection>), replacing
 * what was loaded before. The collection must be in config.json
 * archive.collections, which gives its site (the posts' address prefix).
 *
 *   node bin/archive-load.js dannyayers --knobot main_backup-cleaner.zip   (or the .n3)
 *   node bin/archive-load.js hyperdata-blog --makesite makesite/content/blog
 *   node bin/archive-load.js elfquake --git-repo ~/github/elfquake [--docs README.md,docs] [--package src/elfquake] [--scripts scripts]
 *     a repository: its Markdown docs, a map of its Python package, its scripts and its commit history
 *     [--profiles plugins]: a catalogue page from each plugins/<name>/profile.ttl (downspout)
 *   node bin/archive-load.js elfquake-blog --wordpress-com elfquake.wordpress.com
 *     a blog still on WordPress.com, from its public API (posts and pages)
 *   node bin/archive-load.js elfquake-blog --wayback elfquake.wordpress.com
 *     a lost WordPress blog from the Wayback Machine (pages kept in data/cache/wayback/<host>/)
 *   node bin/archive-load.js repos --git-repos ~/github/a,~/github/b
 *     several repositories in one collection whose site is the owner's (https://github.com/danja/):
 *     each one's README and docs/, and its history, at <site><repo>/…
 *   node bin/archive-load.js elfquake-org --postcraft ~/github/elfquake-2024/elfquake.org
 *     a Postcraft site's source folder (articles/, entries/, todo/)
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
const gitRepo = option('--git-repo')
const gitRepos = option('--git-repos')
const wayback = option('--wayback')
const wordpressCom = option('--wordpress-com')
const postcraft = option('--postcraft')
const dryRun = args.includes('--dry-run')
if (!id || id.startsWith('--') || [knobot, makesite, gitRepo, gitRepos, wayback, wordpressCom, postcraft].filter(Boolean).length !== 1) {
  console.error('Usage: node bin/archive-load.js <collection> (--knobot <dump.zip|dump.n3> | --makesite <content/blog folder> | --git-repo <clone> | --git-repos <clone,clone,…> | --wayback <host> | --wordpress-com <host> | --postcraft <site folder>) [--dry-run]')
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
} else if (gitRepo) {
  source = home(gitRepo)
  const opts = { site: collection.site, branch: option('--branch') ?? 'main' }
  posts = [
    ...readRepoDocs(source, { ...opts, include: (option('--docs') ?? 'README.md,docs').split(',') }),
    ...readRepoMap(source, { ...opts, name: collection.label, pkg: option('--package'), scripts: option('--scripts') })
  ]
  if (option('--profiles')) posts.push(await readPluginCatalogue(source, { ...opts, folder: option('--profiles'), name: path.basename(source) }))
} else if (gitRepos) {
  const clones = gitRepos.split(',').map(home)
  source = clones.join(', ')
  posts = clones.flatMap(dir => {
    const opts = { site: `${collection.site}${path.basename(dir)}/`, branch: option('--branch') ?? 'main' }
    return [
      ...readRepoDocs(dir, { ...opts, include: (option('--docs') ?? 'README.md,docs').split(',') }),
      ...readRepoMap(dir, { ...opts, name: path.basename(dir) })
    ]
  })
} else if (postcraft) {
  source = home(postcraft)
  posts = readPostcraftSite(source, { site: collection.site })
} else if (wordpressCom) {
  source = `https://${wordpressCom}/`
  posts = (await wordpressComPosts(wordpressCom, { log: line => console.log(`  ${line}`) })).filter(p => p.iri.startsWith(collection.site.replace(/\/+$/, '')))
} else if (wayback) {
  const cacheDir = path.join(Config.projectRoot, 'data/cache/wayback', wayback.replace(/[^a-z0-9.-]/gi, '_'))
  source = `https://web.archive.org/web/*/${wayback}/*`
  const pages = await waybackPages(wayback, { cacheDir, log: line => console.log(`  ${line}`) })
  posts = fromWordpressPages(pages).filter(p => p.iri.startsWith(collection.site))
} else {
  source = home(makesite)
  const names = fs.readdirSync(source).filter(n => n.endsWith('.md'))
  posts = fromFiles(names.map(name => ({ name, text: fs.readFileSync(path.join(source, name), 'utf8') })), { site: collection.site })
}
const years = {}
for (const p of posts) years[p.created?.slice(0, 4) ?? 'undated'] = (years[p.created?.slice(0, 4) ?? 'undated'] ?? 0) + 1
console.log(`${posts.length} posts from ${source}: ${Object.entries(years).map(([y, n]) => `${y} ${n}`).join(', ')}`)
if (!posts.length && !dryRun) {
  // Replacing would empty the collection: a failed fetch must not do that.
  console.error(`No posts from ${source}: nothing written, graph:source/${id} left as it was.`)
  process.exit(1)
}
if (dryRun) {
  for (const p of posts) console.log(`  ${p.created?.slice(0, 10) ?? '          '}  ${p.title}  <${p.iri}>`)
  process.exit(0)
}

const client = new SPARQLClient(config.get('storage.endpoint'))
if (!(await client.isReachable())) {
  console.error(`SPARQL endpoint ${config.get('storage.endpoint.query')} is not reachable.`)
  process.exit(1)
}
const written = await new ArchiveLoader({ client }).replace(id, posts, { source: source.startsWith('http') ? source : `file://${source.split(', ')[0]}`, comment: `${collection.label}: old blog posts (bin/archive-load.js)` })
console.log(`${written} triples written to graph:source/${id}. Restart the server to see them in the Archive.`)
