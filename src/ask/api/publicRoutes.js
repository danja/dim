import fs from 'fs'
import { send, sendHtml, sendText, redirect } from '../../common/http/respond.js'
import { wantsJson, readBody } from '../../common/http/body.js'
import { retrieve } from '../../common/rag/retrieve.js'
import { ASK_CONFIG, RAG_CONFIG } from '../../../config/preferences.js'
import { answer } from '../answer.js'
import { PUBLIC_VOICE, publicFilter } from '../publicVoice.js'
import { renderPublicAsk, publicSources } from '../publicPage.js'

/**
 * The public Ask, at /ask/public/: no login. It searches only the Archive
 * collections named in ASK_CONFIG.public (material that is public already),
 * answers in Danny's voice with the local models only (a visitor's question
 * goes nowhere else), keeps no history and stores nothing. One question is
 * answered at a time (the model is one CPU); a few wait, the rest are told
 * it's busy. Meant to sit behind another site's proxy, which should also
 * rate-limit (docs/public-ask.md).
 */

const PUBLIC = ASK_CONFIG.public
const CONFIG = {
  ...RAG_CONFIG,
  ...PUBLIC.retrieval,
  similarity: { ...RAG_CONFIG.similarity, enabled: false },
  communities: { ...RAG_CONFIG.communities, enabled: false }
}
const CSS = fs.readFileSync(new URL('../public.css', import.meta.url), 'utf8')

/** Run one job at a time; refuse when more than `max` are waiting. */
export function oneAtATime (max) {
  let tail = Promise.resolve()
  let waiting = 0
  return job => {
    if (waiting >= max) return null
    waiting++
    const run = tail.then(() => { waiting--; return job() })
    tail = run.catch(() => {})
    return run
  }
}

export function registerPublicRoutes (router, { services, registry, providers, sites }) {
  const local = providers.filter(p => !p.remote)
  const allow = publicFilter(sites.map(s => s.site))
  const queue = oneAtATime(PUBLIC.maxWaiting)
  const state = new Map()

  async function ask (question) {
    if (!local.length) return { error: 'No model is running here at the moment, sorry.', sources: [] }
    const retrieval = await retrieve(question, { registry, related: services.related, links: services.links, topics: services.topics, hashtags: services.hashtags, config: CONFIG, facet: 'archive', allow })
    const sources = publicSources(retrieval.items, sites)
    if (!sources.length) return { answer: 'I don\'t think I\'ve written about that, or at least nothing I can find.', sources, by: null }
    const reply = await answer({ providers: local, state, question, retrieval, system: PUBLIC_VOICE })
    if (reply.error) {
      console.error(`public ask: ${reply.error}`)
      return { error: 'The model didn\'t answer. Try again in a minute.', sources: [] }
    }
    return { answer: reply.text, sources, by: reply.by }
  }

  router.get('/ask/public/style.css', ({ response }) => sendText(response, 200, CSS, 'text/css; charset=utf-8', { 'Cache-Control': 'public, max-age=3600' }, { cors: false }))

  router.get('/ask/public', ({ response, url }) => {
    // Relative links (style.css, the form's ./) need the trailing slash.
    if (!url.pathname.endsWith('/')) return redirect(response, 301, `${url.pathname}/${url.search}`)
    // ?q= fills the box (the graph's "Ask about this" links, without JS).
    const q = String(url.searchParams.get('q') ?? '').slice(0, PUBLIC.maxQuestion)
    return sendHtml(response, 200, renderPublicAsk({ maxQuestion: PUBLIC.maxQuestion, prefill: q }))
  })

  router.add(['POST'], '/ask/public', async ({ request, response }) => {
    const json = wantsJson(request)
    const body = await readBody(request)
    const question = String(body.q ?? '').trim().slice(0, PUBLIC.maxQuestion)
    if (!question) return json ? send(response, 400, { error: 'Ask a question' }) : sendHtml(response, 400, renderPublicAsk({ result: { question, error: 'Ask a question.' }, maxQuestion: PUBLIC.maxQuestion }))
    const pending = queue(() => ask(question))
    const result = pending ? { question, ...(await pending) } : { question, error: 'Busy answering other questions. Try again in a minute.', sources: [] }
    const status = pending ? 200 : 503
    if (json) return send(response, status, { answer: result.answer ?? null, sources: result.sources, by: result.by ?? null, error: result.error ?? null })
    return sendHtml(response, status, renderPublicAsk({ result, maxQuestion: PUBLIC.maxQuestion }))
  })
}

export default registerPublicRoutes
