/**
 * A plain list of bookmarks as JSON, for anything that isn't a browser or
 * Delicious export (a script that gathers links, say):
 *
 *   [{ "url": "https://…", "title"?: "…", "description"?: "…",
 *      "context"?: "why it was saved", "tags"?: ["a", "b"] }]
 *
 * → { marks: [{ url, title, description, context, tags }], skipped: [reason] }
 * An entry without an http(s) url is skipped with its reason; a file that
 * isn't such a list is an error.
 */
export function parseJsonBookmarks (text) {
  let list
  try { list = JSON.parse(text) } catch (error) { throw new Error(`Not JSON: ${error.message}`) }
  if (!Array.isArray(list)) throw new Error('Expected a JSON list of bookmarks')
  const marks = []
  const skipped = []
  const str = v => typeof v === 'string' && v.trim() ? v.trim() : null
  list.forEach((m, i) => {
    const url = str(m?.url)
    if (!url || !/^https?:\/\//i.test(url)) return skipped.push(`entry ${i + 1}: no http(s) url`)
    const tags = Array.isArray(m.tags) ? [...new Set(m.tags.map(str).filter(Boolean).map(t => t.toLowerCase()))] : []
    marks.push({ url, title: str(m.title), description: str(m.description), context: str(m.context), tags })
  })
  return { marks, skipped }
}

export default parseJsonBookmarks
