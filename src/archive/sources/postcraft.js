import fs from 'fs'
import path from 'path'
import { encodePath, fromMarkdownFiles, gitDates, markdownPaths } from './gitDocs.js'

/**
 * A Postcraft site's source folder (as elfquake.org was built in 2024): its
 * Markdown under articles/, entries/ and todo/ (layouts/ and public/ are
 * the theme and the build). A page Postcraft published keeps its published
 * address, <site>home/entries/<name>.html, where public/ holds one; others
 * get <site><path without .md>. Dates as for git docs: a date the name
 * starts with, else the commit that added it, when the folder is in git.
 *
 * readPostcraftSite(dir, { site }) → [{ iri, title, created, modified, body }]
 */

const SOURCES = ['articles', 'entries', 'todo']

export function postcraftIri (relPath, { site, published }) {
  const name = path.posix.basename(relPath, '.md')
  return published.has(name) ? `${site}home/entries/${name}.html` : `${site}${encodePath(relPath.replace(/\.md$/, ''))}`
}

function inGit (dir) {
  try { return gitDates(dir, '.').created !== null } catch { return false }
}

export function readPostcraftSite (dir, { site }) {
  const builtDir = path.join(dir, 'public/home/entries')
  const published = new Set(fs.existsSync(builtDir) ? fs.readdirSync(builtDir).filter(n => n.endsWith('.html')).map(n => n.slice(0, -5)) : [])
  const git = inGit(dir)
  const files = markdownPaths(dir, SOURCES).map(p => ({
    path: p,
    text: fs.readFileSync(path.join(dir, p), 'utf8'),
    ...(git ? gitDates(dir, p) : {})
  }))
  return fromMarkdownFiles(files, { site, iriOf: p => postcraftIri(p, { site, published }) })
}

export default readPostcraftSite
