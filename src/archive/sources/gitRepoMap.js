import fs from 'fs'
import path from 'path'
import { execFileSync } from 'child_process'

/**
 * What a repository's code and history say about it, as Archive posts:
 *
 *   - a code map: one post per Python package, each file with its module
 *     docstring and its functions and classes with their first docstring
 *     line, so a search for what something does finds where it is done;
 *   - the scripts folder, one line each;
 *   - the commit history, by month, newest first.
 *
 * pythonOutline(text) and historyPost(commits, …) are the pure parts.
 */

const firstLine = s => String(s ?? '').trim().split('\n')[0].trim()

/** A Python file → { doc, items: [{ kind, name, doc }] } (top level only). */
export function pythonOutline (text) {
  const src = String(text ?? '').replace(/\r\n/g, '\n')
  const doc = src.match(/^(?:#[^\n]*\n|\s*\n)*[rRuU]?("""|''')([\s\S]*?)\1/)?.[2] ?? null
  const items = []
  const re = /^(?:async\s+)?(def|class)\s+([A-Za-z_]\w*)[^\n]*\n((?:[ \t]*\n)*[ \t]+[rRuU]?("""|''')([\s\S]*?)\4)?/gm
  for (const m of src.matchAll(re)) {
    if (m[2].startsWith('_')) continue
    items.push({ kind: m[1] === 'def' ? 'function' : 'class', name: m[2], doc: m[5] ? firstLine(m[5]) : null })
  }
  return { doc: doc ? doc.trim() : null, items }
}

function packagePost ({ title, iri, files, modified }) {
  const parts = files.map(({ name, outline }) => {
    const lines = [`## \`${name}\``, '']
    if (outline.doc) lines.push(outline.doc, '')
    for (const i of outline.items) lines.push(`- \`${i.name}\` (${i.kind})${i.doc ? `: ${i.doc}` : ''}`)
    return lines.join('\n').trim()
  })
  return { iri, title, created: modified, modified, body: parts.join('\n\n') }
}

/** commits: [{ date: 'YYYY-MM-DD', subject }], newest first → one post. */
export function historyPost (commits, { iri, title }) {
  const months = new Map()
  for (const c of commits) {
    const m = c.date.slice(0, 7)
    if (!months.has(m)) months.set(m, [])
    months.get(m).push(c)
  }
  const body = [...months].map(([m, list]) => `## ${m} (${list.length})\n\n${list.map(c => `- ${c.date} ${c.subject.replace(/([\\`*_[\]])/g, '\\$1')}`).join('\n')}`).join('\n\n')
  return { iri, title, created: commits.at(-1) ? `${commits.at(-1).date}T00:00:00.000Z` : null, modified: commits[0] ? `${commits[0].date}T00:00:00.000Z` : null, body }
}

const git = (dir, args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' })
const lastCommit = (dir, rel) => { const d = git(dir, ['log', '-1', '--format=%aI', '--', rel]).trim(); return d ? new Date(d).toISOString() : null }

/**
 * dir: the clone. pkg: the Python package folder (src/elfquake). scripts: a
 * folder of shell scripts, or null. → posts
 */
export function readRepoMap (dir, { site, branch = 'main', name, pkg = null, scripts = null }) {
  const posts = []
  if (pkg) {
    const root = path.join(dir, pkg)
    const pyFiles = rel => fs.readdirSync(path.join(dir, rel)).filter(f => f.endsWith('.py')).sort()
      .map(f => ({ name: f, outline: pythonOutline(fs.readFileSync(path.join(dir, rel, f), 'utf8')) }))
      .filter(f => f.outline.doc || f.outline.items.length)
    const top = pyFiles(pkg)
    const dotted = pkg.split('/').at(-1)
    if (top.length) posts.push(packagePost({ title: `Code: ${dotted} (top level)`, iri: `${site}tree/${branch}/${pkg}`, files: top, modified: lastCommit(dir, pkg) }))
    for (const sub of fs.readdirSync(root).filter(d => fs.statSync(path.join(root, d)).isDirectory() && !d.startsWith('_')).sort()) {
      const rel = `${pkg}/${sub}`
      const files = pyFiles(rel)
      if (files.length) posts.push(packagePost({ title: `Code: ${dotted}.${sub}`, iri: `${site}tree/${branch}/${rel}`, files, modified: lastCommit(dir, rel) }))
    }
  }
  if (scripts) {
    const names = fs.readdirSync(path.join(dir, scripts)).filter(f => !f.startsWith('.')).sort()
    const body = names.map(f => `- [\`${f}\`](${site}blob/${branch}/${scripts}/${f})`).join('\n')
    const modified = lastCommit(dir, scripts)
    posts.push({ iri: `${site}tree/${branch}/${scripts}`, title: `Scripts (${names.length})`, created: modified, modified, body })
  }
  const log = git(dir, ['log', branch, '--format=%ad%x09%s', '--date=short']).trim().split('\n').filter(Boolean)
    .map(l => { const [date, ...s] = l.split('\t'); return { date, subject: s.join('\t') } })
  if (log.length) posts.push(historyPost(log, { iri: `${site}commits/${branch}`, title: `${name}: commit history (${log.length} commits)` }))
  return posts
}

export default readRepoMap
