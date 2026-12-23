import { createHash } from 'crypto'
import { NAMESPACES } from '../../common/rdf/NamespaceManager.js'
import { cloneFor } from '../projects/rules.js'

/**
 * Open TODO.md items in projects' clones that could be tasks here. Pure: a
 * short title from each, and which are neither tasks already nor decided on.
 */

const MAX_TITLE = 120
const plain = s => s.replace(/\*\*|`/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim()
const key = s => plain(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/** The item's bold lead if it has one, else its first sentence, cut at a word. */
export function todoTitle (item) {
  const lead = item.match(/^\*\*(.+?)\*\*/)?.[1]
  const text = plain(lead ?? item)
  const first = (lead ? text : text.split(/(?<=[^.\s]{2}[.?!])\s+(?=\p{Lu})/u)[0]).replace(/[.:,;]+$/, '')
  if (first.length <= MAX_TITLE) return first
  return `${first.slice(0, MAX_TITLE).replace(/\s+\S*$/, '').replace(/[.:,;(]+$/, '')}…`
}

/** Keyed by title, so rewording an item's details doesn't bring back a decided one. */
export const todoIri = (projectIri, title) => `${NAMESPACES.dim}suggestion/${createHash('sha1').update(`todo ${projectIri} ${key(title)}`).digest('hex').slice(0, 16)}`

/**
 * entries: [{ project, details }] (active ones), tasks: live tasks, decided:
 * Map iri → status. → [{ project, clone, items: [{ iri, title, text, status }] }]
 */
export function todoSuggestions ({ entries, clones, tasks, decided }) {
  return entries.flatMap(({ project, details }) => {
    const clone = cloneFor(details, clones)
    if (!clone?.todo.length) return []
    const have = new Set(tasks.filter(t => t.project === project.iri).map(t => key(t.title)))
    const seen = new Set()
    const items = clone.todo.map(text => {
      const title = todoTitle(text)
      return { iri: todoIri(project.iri, title), title, text: plain(text) }
    }).filter(i => i.title && !have.has(key(i.title)) && !seen.has(i.iri) && seen.add(i.iri))
      .map(i => ({ ...i, status: decided.get(i.iri) ?? 'proposed' }))
      .filter(i => i.status !== 'accepted')
    return items.length ? [{ project, clone, items }] : []
  })
}
