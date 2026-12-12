import fs from 'fs'
import path from 'path'
import { execFileSync } from 'child_process'

/**
 * A git repository's Markdown documentation as Archive posts: README,
 * docs/**, and the like. Each file's address is its page on the forge
 * (<site>blob/<branch>/<path>); links between the files are made absolute
 * the same way, so the Archive can send them to its own pages. A file's
 * date is the one its name starts with (2026-07-30-japan.md), else the
 * commit that added it; modified is its last commit.
 *
 * fromMarkdownFiles([{ path, text, created, modified }], { site, branch }) is
 * the pure part; readRepoDocs(dir, …) reads the files and asks git.
 */

const DATED = /^(\d{4}-\d{2}-\d{2})[-_]/

// A path as an IRI: spaces and the like percent-encoded, once (a link in
// the Markdown may be encoded already).
export function encodePath (p) {
  let plain = p
  try { plain = decodeURI(p) } catch {}
  return encodeURI(plain)
}
const forgeIri = ({ site, branch }) => p => `${site}blob/${branch}/${encodePath(p)}`

/**
 * A relative link in a file → the target's address (iriOf its path; by
 * default the forge URL); absolute links and anchors are left alone.
 */
export function absoluteLink (href, fromPath, { site, branch, iriOf = forgeIri({ site, branch }) }) {
  if (/^([a-z][a-z0-9+.-]*:|#|\/\/)/i.test(href)) return href
  const [target, anchor] = href.split('#')
  if (!target) return href
  const resolved = target.startsWith('/') ? target.slice(1) : path.posix.normalize(path.posix.join(path.posix.dirname(fromPath), target))
  if (resolved.startsWith('..')) return href
  return `${iriOf(resolved)}${anchor ? `#${anchor}` : ''}`
}

function rewriteLinks (text, fromPath, opts) {
  // [text](href "title") and ![alt](src): only the href is touched.
  return text.replace(/(!?\[[^\]]*\]\()\s*<?([^)\s>]+)>?((?:\s+"[^"]*")?\))/g, (all, open, href, close) => `${open}${absoluteLink(href, fromPath, opts)}${close}`)
}

/** iriOf(path) → a file's address; by default its page on the forge. */
export function fromMarkdownFiles (files, { site, branch = 'main', iriOf = forgeIri({ site, branch }) }) {
  const out = []
  for (const f of files) {
    let text = String(f.text ?? '').replace(/\r\n/g, '\n').trim()
    // YAML front matter (MkDocs blog posts): dropped, but its date kept.
    const front = text.match(/^---\n([\s\S]*?)\n---\n/)
    const frontDate = front?.[1].match(/^date:\s*['"]?(\d{4}-\d{2}-\d{2})/m)?.[1]
    if (front) text = text.slice(front[0].length).trim()
    if (!text) continue
    // A leading H1 is the title; else the file name.
    const h1 = text.match(/^#\s+(.+)\n?/)
    const title = h1 ? h1[1].replace(/[*_`]/g, '').trim() : path.posix.basename(f.path, '.md').replace(/[-_]/g, ' ')
    if (h1) text = text.slice(h1[0].length).trim()
    const named = frontDate ?? path.posix.basename(f.path).match(DATED)?.[1]
    out.push({
      iri: iriOf(f.path),
      title,
      created: named ? `${named}T00:00:00.000Z` : f.created ?? null,
      modified: f.modified ?? null,
      body: rewriteLinks(text, f.path, { site, branch, iriOf }) || '(empty)'
    })
  }
  return out.sort((a, b) => (b.created ?? '').localeCompare(a.created ?? ''))
}

/** First and last commit dates of a path, as ISO strings (the history needs no file contents). */
export function gitDates (dir, file) {
  const out = execFileSync('git', ['-C', dir, 'log', '--no-renames', '--format=%aI', '--', file], { encoding: 'utf8' }).trim().split('\n').filter(Boolean)
  const iso = s => s ? new Date(s).toISOString() : null
  return { created: iso(out.at(-1)), modified: iso(out[0]) }
}

/** Every *.md under the given paths (files or folders), relative to dir, sorted. */
export function markdownPaths (dir, include) {
  const found = []
  const walk = rel => {
    const full = path.join(dir, rel)
    if (!fs.existsSync(full)) return
    if (fs.statSync(full).isDirectory()) {
      for (const name of fs.readdirSync(full)) if (!name.startsWith('.')) walk(path.posix.join(rel, name))
    } else if (rel.endsWith('.md')) found.push(rel)
  }
  for (const rel of include) walk(rel)
  return [...new Set(found)].sort()
}

export function readRepoDocs (dir, { site, branch = 'main', include = ['README.md', 'docs'] }) {
  const files = markdownPaths(dir, include).map(p => ({ path: p, text: fs.readFileSync(path.join(dir, p), 'utf8'), ...gitDates(dir, p) }))
  return fromMarkdownFiles(files, { site, branch })
}

export default readRepoDocs
