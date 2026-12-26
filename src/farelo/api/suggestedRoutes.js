import { send, sendHtml } from '../../common/http/respond.js'
import { writeRoute } from '../../common/http/write.js'
import { SUGGESTED_PATH, renderSuggested } from './suggestedPage.js'
import { TODO_PATH, renderTodo } from './todoPage.js'

/**
 * /farelo/suggested: links a model suggested, to accept or reject.
 * /farelo/suggested/tasks: TODO.md items to add as tasks.
 * suggestions: a SuggestionStore. todo: a TodoSuggestions, optional.
 */
export function registerSuggestedRoutes (router, { store, suggestions, todo = null, tabs }) {
  router.get(new RegExp(`^${SUGGESTED_PATH}(\\.json)?$`), async ({ response, match, session }) => {
    const all = await suggestions.list()
    if (match[1]) {
      const brief = t => ({ id: t.id, title: t.title })
      return send(response, 200, { suggestions: all.map(s => ({ ...s, from: brief(s.from), to: brief(s.to) })) })
    }
    return sendHtml(response, 200, renderSuggested({ suggestions: all, tasks: await store.list(), todo: Boolean(todo), tabs, session }))
  })

  router.add(['POST'], SUGGESTED_PATH, writeRoute(async ({ body, identity }) => {
    const s = await suggestions.decide(String(body.suggestion ?? ''), String(body.decision ?? ''), { actor: identity.user })
    return { redirect: SUGGESTED_PATH, json: { ok: true, suggestion: s.iri, status: s.status } }
  }))

  if (!todo) return
  router.get(new RegExp(`^${TODO_PATH}(\\.json)?$`), async ({ response, match, session }) => {
    const groups = await todo.list()
    if (match[1]) return send(response, 200, { projects: groups.map(g => ({ id: g.project.id, title: g.project.title, items: g.items })) })
    return sendHtml(response, 200, renderTodo({ groups, tabs, session }))
  })

  router.add(['POST'], TODO_PATH, writeRoute(async ({ body, identity }) => {
    const { status, task } = await todo.decide(String(body.suggestion ?? ''), String(body.decision ?? ''), { actor: identity.user })
    return { redirect: TODO_PATH, json: { ok: true, status, task } }
  }))
}

export default registerSuggestedRoutes
