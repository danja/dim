import { slugForTitle } from './rdf.js'

/**
 * A Joplin sync folder (one .md per item: the text, a blank line, then
 * `key: value` metadata ending in `type_`) → wiki pages and bookmarks.
 *
 * - Notes (type 1) become pages, tagged `joplin`, their notebook and their
 *   Joplin tags, with a footer saying where and when they were written.
 * - A note that is only a link (a URL as its title, or a title and one URL)
 *   becomes a bookmark instead.
 * - Notes with a title and no text are listed on one page, by notebook.
 * - Notebooks named "Welcome!…" (Joplin's own tutorial) and conflict copies
 *   are left out; revisions (type 13) are history, not notes.
 * - A title used more than once gets its notebook, then its date, added.
 * - Links to other notes become [[Title]]; attachments weren't synced
 *   here, so a link to one keeps only its text.
 *
 * Pure: give it [{ name, text }], get { pages, bookmarks, skipped }.
 */

const TYPE = { note: '1', notebook: '2', tag: '5', noteTag: '6' }
const URL = /^https?:\/\/\S+$/
export const INDEX_TITLE = 'Joplin notes'
export const EMPTY_TITLE = 'Joplin: notes with only a title'

/** One item file → { body, meta } or null when it isn't a Joplin item. */
export function parseItem (text) {
  const s = String(text)
  const at = s.lastIndexOf('\n\nid: ')
  if (at === -1 && !s.startsWith('id: ')) return null
  const body = at === -1 ? '' : s.slice(0, at)
  const meta = {}
  for (const line of (at === -1 ? s : s.slice(at + 2)).split('\n')) {
    const i = line.indexOf(': ')
    if (i > 0) meta[line.slice(0, i)] = line.slice(i + 2)
    else if (line.endsWith(':')) meta[line.slice(0, -1)] = ''
  }
  return meta.type_ ? { body, meta } : null
}

const tagOf = name => String(name).toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '')
const day = iso => String(iso ?? '').slice(0, 10)

export function fromJoplin (files) {
  const items = files.map(f => parseItem(f.text)).filter(Boolean)
  const notebooks = new Map()
  const tags = new Map()
  const tagsOf = new Map()
  for (const { body, meta } of items) {
    if (meta.type_ === TYPE.notebook) notebooks.set(meta.id, { name: body.trim(), parent: meta.parent_id || null })
    if (meta.type_ === TYPE.tag) tags.set(meta.id, body.trim())
  }
  for (const { meta } of items) {
    if (meta.type_ !== TYPE.noteTag || !tags.has(meta.tag_id)) continue
    if (!tagsOf.has(meta.note_id)) tagsOf.set(meta.note_id, [])
    tagsOf.get(meta.note_id).push(tags.get(meta.tag_id))
  }
  const pathOf = id => {
    const names = []
    for (let n = notebooks.get(id), guard = 0; n && guard < 20; n = notebooks.get(n.parent), guard++) names.unshift(n.name)
    return names
  }

  const skipped = { tutorial: 0, conflict: 0 }
  const notes = []
  for (const { body, meta } of items) {
    if (meta.type_ !== TYPE.note) continue
    const path = pathOf(meta.parent_id)
    if (path.some(n => n.startsWith('Welcome!'))) { skipped.tutorial++; continue }
    if (meta.is_conflict === '1') { skipped.conflict++; continue }
    const [first, ...rest] = body.split('\n')
    notes.push({
      id: meta.id,
      title: first.trim() || 'Untitled',
      text: rest.join('\n').trim(),
      notebook: path.join(' / ') || 'No notebook',
      notebookTag: tagOf(path[path.length - 1] ?? ''),
      tags: tagsOf.get(meta.id) ?? [],
      created: meta.user_created_time || meta.created_time,
      updated: meta.user_updated_time || meta.updated_time,
      todo: meta.is_todo === '1' ? { done: meta.todo_completed && meta.todo_completed !== '0' } : null
    })
  }
  notes.sort((a, b) => a.created.localeCompare(b.created))

  const bookmarks = []
  const empty = []
  const kept = []
  for (const n of notes) {
    const tagsFor = ['joplin', n.notebookTag, ...n.tags.map(tagOf)].filter(Boolean)
    if (URL.test(n.title) && !n.text) bookmarks.push({ url: n.title, title: null, tags: tagsFor, note: n })
    else if (URL.test(n.text) && n.title.length <= 120) bookmarks.push({ url: n.text, title: URL.test(n.title) ? null : n.title, tags: tagsFor, note: n })
    else if (!n.text) empty.push(n)
    else kept.push({ ...n, tagList: tagsFor })
  }

  // Unique pages: the notebook, then the date, added to any title whose page
  // address (slug) another shares: "Mixing" twice, or "Rust" and "Rust_".
  const count = list => list.reduce((m, t) => m.set(slugForTitle(t), (m.get(slugForTitle(t)) ?? 0) + 1), new Map())
  const seen = count(kept.map(n => n.title))
  for (const n of kept) n.pageTitle = seen.get(slugForTitle(n.title)) > 1 ? `${n.title} (${n.notebook})` : n.title
  const again = count(kept.map(n => n.pageTitle))
  for (const n of kept) if (again.get(slugForTitle(n.pageTitle)) > 1) n.pageTitle = `${n.pageTitle} ${day(n.created)}`
  const titleById = new Map(kept.map(n => [n.id, n.pageTitle]))

  const linkNotes = text => text.replace(/(!?)\[([^\]\n]*)\]\(:\/([0-9a-f]{32})\)/g, (_, bang, label, id) =>
    titleById.has(id) ? `[[${titleById.get(id)}]]` : `${label || 'attachment'} *(attachment not kept)*`)
  const footer = n => {
    const when = day(n.updated) !== day(n.created) ? `${day(n.created)} (updated ${day(n.updated)})` : day(n.created)
    const todo = n.todo ? ` A to-do${n.todo.done ? ', done' : ''}.` : ''
    return `\n\n---\n*From Joplin, notebook “${n.notebook}”, written ${when}.${todo}*`
  }
  const pages = kept.map(n => ({ title: n.pageTitle, content: linkNotes(n.text) + footer(n), tags: n.todo ? [...n.tagList, 'todo'] : n.tagList, created: n.created }))

  const byNotebook = list => {
    const groups = new Map()
    for (const x of list) {
      if (!groups.has(x.notebook)) groups.set(x.notebook, [])
      groups.get(x.notebook).push(x)
    }
    return [...groups].sort((a, b) => a[0].localeCompare(b[0]))
  }
  if (empty.length) {
    pages.push({
      title: EMPTY_TITLE,
      content: `Notes that had a title and nothing else: ideas and reminders, by notebook.\n\n${byNotebook(empty).map(([nb, list]) => `## ${nb}\n\n${list.map(n => `- ${n.title} *(${day(n.created)})*`).join('\n')}`).join('\n\n')}`,
      tags: ['joplin'],
      created: empty[0].created
    })
  }
  pages.push({
    title: INDEX_TITLE,
    content: `Notes from Joplin (2022–2023), imported from the sync folder kept in hyperdata-static. ${bookmarks.length} notes that were only a link became bookmarks (tag *joplin*).\n\n${byNotebook(kept).map(([nb, list]) => `## ${nb}\n\n${list.map(n => `- [[${n.pageTitle}]]`).join('\n')}`).join('\n\n')}${empty.length ? `\n\nAnd [[${EMPTY_TITLE}]].` : ''}`,
    tags: ['joplin'],
    created: notes[0]?.created ?? null
  })
  return { pages, bookmarks, skipped: { ...skipped, empty: empty.length } }
}

export default fromJoplin
