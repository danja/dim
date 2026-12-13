import { ASK_CONFIG } from '../../config/preferences.js'
import { chat } from '../common/llm/chat.js'

/**
 * The answer step of Ask: the retrieved passages go to a chat
 * model with the question and a few earlier turns. DIM's own retrieval
 * (src/common/rag) does the finding; the model only phrases and cites.
 */

/**
 * What an answer may draw on. notes: the owner's material only (the
 * default). mixed: the material first, cited, then the model's own
 * knowledge, marked as such. general: no retrieval, a plain chat.
 */
export const MODES = ['notes', 'mixed', 'general']
export const modeOf = value => MODES.includes(value) ? value : 'notes'

const SYSTEMS = {
  notes: 'You answer questions from the owner\'s own notes, bookmarks, tasks, wiki pages and posts, given as numbered sources. Use only the sources. Cite them like [1] or [2][3] after the claims they support. If the sources do not contain the answer, say so plainly and mention what they do cover. Be concise.',
  mixed: 'You answer questions for the owner, who keeps notes, bookmarks, tasks, wiki pages and posts; the relevant ones are given as numbered sources. Start from the sources and cite them like [1] or [2][3] after the claims they support. Then add what you know yourself where it helps, in its own paragraph beginning "Beyond your notes:", without citations. Never present your own knowledge as coming from the sources. Be concise.',
  general: 'You are a helpful, knowledgeable assistant. Answer directly and concisely; say so when you are unsure.'
}

/** The user message: sources, themes, then the question (the question alone in general mode). */
export function userMessage (question, retrieval, mode = 'notes') {
  if (mode === 'general') return question
  const sources = retrieval.items.map((item, i) => `[${i + 1}] ${item.label} (${item.facetLabel})\n${item.text}`).join('\n\n')
  const themes = retrieval.communities?.length ? `Themes in the owner's material:\n${retrieval.communities.map(c => `- ${c.summary}`).join('\n')}\n\n` : ''
  return `${sources ? `Sources:\n\n${sources}` : 'No sources were found.'}\n\n${themes}Question: ${question}`
}

/** Earlier turns, newest last, trimmed: [{ q, a }] → chat messages. */
export function historyMessages (history, { turns = ASK_CONFIG.historyTurns, chars = ASK_CONFIG.historyChars } = {}) {
  return (Array.isArray(history) ? history : []).slice(-turns).flatMap(h => [
    { role: 'user', content: String(h?.q ?? '').slice(0, ASK_CONFIG.maxQuestion) },
    { role: 'assistant', content: String(h?.a ?? '').slice(0, chars) }
  ]).filter(m => m.content)
}

/**
 * Answer with the first provider that works: one that is rate-limited or
 * failing is skipped for a while (Retry-After, else ASK_CONFIG.coolOffMs) and
 * the next is asked; one refused with 401/402/403 is dropped until restart.
 * `state` (a Map kept by the caller) carries that between questions.
 * → { text, by: 'name/model' } or { error }
 */
export async function answer ({ providers = [], state = new Map(), question, retrieval, history = [], mode = 'notes', system = null, fetchFn = fetch, now = () => Date.now() }) {
  if (!providers.length) return { error: 'No model is configured: set OLLAMA_URL or LLAMACPP_URL, or ASK_PROVIDERS with a key (see .env.example).' }
  const m = modeOf(mode)
  const messages = [{ role: 'system', content: system ?? SYSTEMS[m] }, ...historyMessages(history), { role: 'user', content: userMessage(question, retrieval, m) }]
  const tried = []
  const usable = () => providers.filter(p => !state.get(p.name)?.dropped)
  let candidates = usable().filter(p => (state.get(p.name)?.coolUntil ?? 0) <= now())
  // Everyone is cooling down: better to try the one that comes back first than to refuse.
  if (!candidates.length && usable().length) candidates = [usable().sort((a, b) => (state.get(a.name)?.coolUntil ?? 0) - (state.get(b.name)?.coolUntil ?? 0))[0]]
  for (const provider of candidates) {
    const result = await chat(provider, messages, fetchFn)
    if (result.ok) {
      state.delete(provider.name)
      return { text: result.text, by: `${provider.name}/${provider.model}` }
    }
    tried.push(`${provider.name}: ${result.message}`)
    if (result.kind === 'fatal') state.set(provider.name, { dropped: true })
    else state.set(provider.name, { coolUntil: now() + (result.retryAfterMs ?? ASK_CONFIG.coolOffMs) })
  }
  const dropped = providers.filter(p => state.get(p.name)?.dropped && !tried.some(t => t.startsWith(`${p.name}:`)))
  return { error: `No model could answer. ${[...tried, ...dropped.map(p => `${p.name}: refused earlier`)].join('; ') || 'All are cooling down.'}` }
}

export default answer
