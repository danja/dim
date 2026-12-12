import path from 'path'

/**
 * Posts from a makesite blog folder (content/blog/YYYY-MM-DD-slug.md, the
 * title in <!-- title: … -->), as hyperdata.it/blog was built in 2023. A
 * post's address is <site><slug>/, as makesite published it. Files without
 * a date in their name, and the template and todo stubs, are left out.
 *
 * fromFiles([{ name, text }], { site }) → [{ iri, title, created, body }]
 */

const NAME = /^(\d{4}-\d{2}-\d{2})-(.+)\.md$/
const STUBS = new Set(['template', 'todo'])

export function fromFiles (files, { site }) {
  const out = []
  for (const { name, text } of files) {
    const m = path.basename(name).match(NAME)
    if (!m || STUBS.has(m[2]) || Number.isNaN(Date.parse(m[1]))) continue
    const titleMatch = String(text).match(/<!--\s*title:\s*([\s\S]*?)\s*-->/)
    const body = String(text).replace(/<!--\s*\w+:[\s\S]*?-->\s*/g, '').trim()
    if (!body) continue
    out.push({ iri: `${site}${m[2]}`, title: titleMatch?.[1].trim() || m[2].replace(/-/g, ' '), created: `${m[1]}T00:00:00.000Z`, body })
  }
  return out.sort((a, b) => a.created.localeCompare(b.created))
}

export default fromFiles
