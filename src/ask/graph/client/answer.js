/* eslint-env browser */
// Asking the public Ask from the graph page: the answer to a search, above
// the graph, and "Ask about this" in a node's panel. Both post to ../ (the
// public Ask, with its own strict rate limit) and show the answer as text.

export const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children.filter(c => c != null))
  return node
}

/** → { answer, sources: [{ n, title, url, iri }] }; throws with a readable message. */
export async function askPublic (question) {
  const response = await fetch('../', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ q: question })
  })
  const type = response.headers.get('content-type') ?? ''
  if (!type.includes('json')) throw new Error(response.status === 429 ? 'Too many questions a minute: try again shortly.' : 'The answering machine is asleep at the moment.')
  const result = await response.json()
  if (result.error) throw new Error(result.error)
  return result
}

/** Ask, showing progress, then the answer, in `out`. → the result, or null on failure. */
export async function answerInto (out, question) {
  out.replaceChildren(el('p', { className: 'meta', textContent: 'Thinking… (up to a minute or two)' }))
  try {
    const result = await askPublic(question)
    // Plain text, paragraph by paragraph: never the answer as HTML.
    out.replaceChildren(...result.answer.split(/\n{2,}/).map(p => el('p', { textContent: p.replace(/[*_#`]/g, '') })))
    if (result.sources.length) {
      out.append(el('p', { className: 'meta', textContent: 'From (marked in the graph):' }), el('ol', {}, ...result.sources.map(s => el('li', {}, el('a', { href: s.url, textContent: s.title })))))
    }
    return result
  } catch (error) {
    out.replaceChildren(el('p', { className: 'problem', textContent: error.message }))
    return null
  }
}
