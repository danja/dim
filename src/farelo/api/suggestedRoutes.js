import { send, sendHtml } from '../../common/http/respond.js'
import { writeRoute } from '../../common/http/write.js'
import { SUGGESTED_PATH, renderSuggested } from './suggestedPage.js'

/** /farelo/suggested: links a model suggested, to accept or reject. suggestions: a SuggestionStore. */
export function registerSuggestedRoutes (router, { store, suggestions, tabs }) {
  router.get(new RegExp(`^${SUGGESTED_PATH}(\\.json)?$`), async ({ response, match, session }) => {
    const all = await suggestions.list()
    if (match[1]) {
      const brief = t => ({ id: t.id, title: t.title })
      return send(response, 200, { suggestions: all.map(s => ({ ...s, from: brief(s.from), to: brief(s.to) })) })
    }
    return sendHtml(response, 200, renderSuggested({ suggestions: all, tasks: await store.list(), tabs, session }))
  })

  router.add(['POST'], SUGGESTED_PATH, writeRoute(async ({ body, identity }) => {
    const s = await suggestions.decide(String(body.suggestion ?? ''), String(body.decision ?? ''), { actor: identity.user })
    return { redirect: SUGGESTED_PATH, json: { ok: true, suggestion: s.iri, status: s.status } }
  }))
}

export default registerSuggestedRoutes
