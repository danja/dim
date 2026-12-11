import { chat } from '../llm/chat.js'

/**
 * One community's summary from its members' passages: a few sentences from
 * a local chat model (see llm/local.js), or null when it can't answer (the
 * caller falls back to a plain list of titles).
 */
export async function summariseCommunity (passages, provider, fetchFn = fetch) {
  const body = passages.map((p, i) => `${i + 1}. ${p.replace(/\s+/g, ' ').slice(0, 300)}`).join('\n')
  const prompt = `These items belong together in one person's notes, bookmarks and tasks. In two or three plain sentences, say what they are about and name the main subjects. No preamble.\n\n${body}`
  try {
    const result = await chat(provider, [{ role: 'user', content: prompt }], fetchFn)
    return result.ok ? result.text : null
  } catch {
    return null
  }
}

export default summariseCommunity
