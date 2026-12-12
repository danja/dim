import { Parser } from 'n3'

/**
 * Bookmarks from an old Delicious export in Turtle: one triple per line,
 *   <url> a rss:item ; dc:title ; rdfs:comment ; dc:date ;
 *   tag:taggedWithTag [ tag:tagName "…" ] .
 * Each line is parsed on its own (with the file's prefixes), so a broken
 * line (a URL with spaces) is skipped rather than stopping the import.
 * → { marks: [{ url, title, description, tags, date }], skipped: lines }
 */

const DC = 'http://purl.org/dc/elements/1.1/'
const RDFS = 'http://www.w3.org/2000/01/rdf-schema#'
const TAG = 'http://www.holygoat.co.uk/owl/redwood/0.1/tags/'
const RSS_ITEM = 'http://purl.org/rss/1.0/item'
const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type'

export function parseDeliciousTurtle (text) {
  const lines = String(text).split('\n')
  const prefixes = lines.filter(l => /^@prefix\s/.test(l)).join('\n')
  const byUrl = new Map()
  const entry = url => {
    if (!byUrl.has(url)) byUrl.set(url, { url, title: null, description: null, tags: [], date: null, item: false })
    return byUrl.get(url)
  }
  let skipped = 0
  for (const line of lines) {
    if (!line.trim() || /^@prefix\s|^#/.test(line)) continue
    let quads
    try {
      quads = new Parser().parse(`${prefixes}\n${line}`)
    } catch {
      skipped++
      continue
    }
    const names = new Map(quads.filter(q => q.predicate.value === TAG + 'tagName').map(q => [q.subject.value, q.object.value]))
    for (const q of quads) {
      if (q.subject.termType !== 'NamedNode') continue
      const e = entry(q.subject.value)
      const p = q.predicate.value
      if (p === RDF_TYPE && q.object.value === RSS_ITEM) e.item = true
      else if (p === DC + 'title') e.title = q.object.value.trim() || null
      else if (p === RDFS + 'comment') e.description = q.object.value.trim() || null
      else if (p === DC + 'date') e.date = q.object.value
      else if (p === TAG + 'taggedWithTag' && names.has(q.object.value)) e.tags.push(names.get(q.object.value))
    }
  }
  const marks = [...byUrl.values()]
    .filter(e => e.item && /^https?:\/\//i.test(e.url) && !/^https?:\/\/example\.(org|com)\//i.test(e.url))
    .map(({ item, ...e }) => ({ ...e, tags: [...new Set(e.tags.map(t => t.trim().toLowerCase()).filter(Boolean))] }))
  return { marks, skipped }
}

export default parseDeliciousTurtle
