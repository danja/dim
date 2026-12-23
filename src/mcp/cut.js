/**
 * Fitting an answer into the size an agent asks for (`maxChars`), at a break a
 * reader would choose, and saying so: an agent that can't tell it has half a
 * page will answer as if it had all of it. The note counts towards the size.
 */

export const MIN_CHARS = 200

const BREAKS = ['\n#', '\n\n', '\n', ' '] // a heading, a paragraph, a line, a word
const KEEP = 0.75 // a break earlier than this wastes too much of what was asked for

/** Whether a text is, or holds, an answer that cutText cut short. */
export const wasCut = text => /\(cut: characters \d+ to \d+ of \d+/.test(text)

export function sizeOf (maxChars) {
  if (maxChars === undefined || maxChars === null) return Infinity
  if (!Number.isInteger(maxChars) || maxChars < MIN_CHARS) throw new Error(`maxChars must be a whole number, ${MIN_CHARS} or more`)
  return maxChars
}

export function startOf (from) {
  if (from === undefined || from === null) return 0
  if (!Number.isInteger(from) || from < 0) throw new Error('from must be a whole number, 0 or more')
  return from
}

/**
 * A text from `from` on, cut at the best break that fits. `canContinue`: whether
 * the caller has a `from` to give, so that the note only offers what works.
 */
export function cutText (text, max, { from = 0, canContinue = false } = {}) {
  if (from > 0 && from >= text.length) throw new Error(`from is past the end: there are ${text.length} characters`)
  const rest = text.slice(from)
  if (rest.length <= max) return rest
  const note = (end) => `\n\n(cut: characters ${from} to ${end} of ${text.length}${canContinue ? `; read on with from ${end}` : ''})`
  const room = max - note(text.length).length
  const head = rest.slice(0, room + 1)
  const at = BREAKS.map(b => head.lastIndexOf(b)).find(i => i >= room * KEEP) ?? room
  return rest.slice(0, at).trimEnd() + note(from + at)
}

/**
 * Drop items from the end until the rendered answer fits. `render(items, omitted)`.
 * At least one is kept, so what comes back may still be too long.
 */
export function fitItems (items, max, render) {
  let count = items.length
  let out = render(items, 0)
  while (out.length > max && count > 1) {
    count--
    out = render(items.slice(0, count), items.length - count)
  }
  return out
}
