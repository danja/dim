import { slugForTitle } from './rdf.js'

/**
 * Save imported pages (bin/wiki-import.js, bin/joplin-import.js). A page
 * whose title matches an existing page becomes a new revision of it, only if
 * its text or tags differ, so re-running an import is safe and web edits stay
 * in the history. log(status, title, error?) reports each page.
 * → { counts: { created, revised, unchanged, failed }, saved: [page] }
 */
export async function savePages ({ store, pages, dryRun = false, actor = 'import', log = () => {} }) {
  const counts = { created: 0, revised: 0, unchanged: 0, failed: 0 }
  const saved = []
  for (const page of pages) {
    const current = await store.byTitle(page.title)
    const same = current && current.content === page.content && (!page.tags.length || [...current.tags].sort().join() === [...page.tags].map(t => t.toLowerCase()).sort().join())
    const status = !current ? 'created' : same ? 'unchanged' : 'revised'
    if (dryRun || status === 'unchanged') {
      counts[status]++
      log(status, page.title)
      continue
    }
    try {
      saved.push(await store.save({
        slug: current?.slug ?? slugForTitle(page.title),
        title: page.title,
        content: page.content,
        tags: page.tags.length ? page.tags : undefined,
        baseRevision: current?.revision ?? 0,
        created: page.created,
        actor
      }))
      counts[status]++
      log(status, page.title)
    } catch (error) {
      counts.failed++
      log('failed', page.title, error)
    }
  }
  return { counts, saved }
}

export default savePages
