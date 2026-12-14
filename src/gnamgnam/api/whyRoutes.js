import { send, sendHtml } from '../../common/http/respond.js'
import { writeRoute } from '../../common/http/write.js'
import { WHY_PATH, KIND_LABELS, renderWhyQueue } from './whyPage.js'
import { SOURCES } from '../../common/intent/IntentStore.js'
import { bookmarkSlug } from './bookmarkData.js'

/** The "Why did I save this?" queue (docs/intent.md). intent: an IntentStore. */

const PAGE_SIZE = 10

/** Labels for the IRIs an interest mentions: bookmarks from search, the rest via the registry. */
export async function intentLabels (interests, { search, registry }) {
  const labels = new Map()
  const iris = new Set(interests.flatMap(i => [i.subject, i.towards, ...i.evidence].filter(Boolean)))
  for (const iri of iris) {
    const doc = search.documents.get(iri)
    if (doc) { labels.set(iri, { label: doc.name, href: `/gnamgnam/bookmark/${bookmarkSlug(iri)}` }); continue }
    const found = await registry.lookup(iri).catch(() => null)
    labels.set(iri, { label: found?.label ?? iri, href: found?.href ?? null })
  }
  return labels
}

export function registerWhyRoutes (router, { intent, search, registry, tabs }) {
  router.get(new RegExp(`^${WHY_PATH}(\\.json)?$`), async ({ response, url, match, session }) => {
    const from = Object.hasOwn(SOURCES, url.searchParams.get('from') ?? '') ? url.searchParams.get('from') : null
    const purpose = Object.hasOwn(KIND_LABELS, url.searchParams.get('purpose') ?? '') ? url.searchParams.get('purpose') : null
    const page = Math.max(1, Number.parseInt(url.searchParams.get('page') ?? '1', 10) || 1)
    const queue = await intent.queue({ from, purpose, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE })
    const counts = await intent.counts()
    if (match[1]) return send(response, 200, { counts, total: queue.total, items: queue.items })
    const labels = await intentLabels(queue.items, { search, registry })
    return sendHtml(response, 200, renderWhyQueue({ queue, counts, labels, session, tabs, from, purpose, page, pageSize: PAGE_SIZE }))
  })

  // One decision (interest), or "all on this page are right" (interests, space-separated).
  router.add(['POST'], new RegExp(`^${WHY_PATH}$`), writeRoute(async ({ body, identity }) => {
    const iris = body.interests ? String(body.interests).split(/\s+/).filter(Boolean).slice(0, 50) : [body.interest]
    const decided = []
    for (const iri of iris) decided.push(await intent.decide(String(iri), String(body.status), { actor: identity.user }))
    return { redirect: WHY_PATH, json: { ok: true, decided: decided.map(i => ({ iri: i.iri, status: i.status })) } }
  }))
}
