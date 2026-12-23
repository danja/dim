/**
 * Suggested links between tasks and projects, from a local model
 * (bin/suggest-links.js, docs/goals.md). It chooses only from numbered lists
 * it is given; anything off them, already there, or that would close a loop
 * is dropped. What's left is proposed, never applied. Pure.
 */

export const KINDS = Object.freeze(['dependsOn', 'helps'])
export const MODEL_CAP = 0.9
const NOTE = 400
const oneLine = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max)

const REPLY = 'Reply with one JSON array and nothing else; [] if there are none.'

/** Which tasks of one project must wait for which others. */
export function dependencyMessages (project, tasks) {
  return [
    {
      role: 'system',
      content: [
        'You find dependencies between the tasks of one project.',
        'Task A waits on task B only if A cannot sensibly be done until B is finished: B makes, installs, fixes, deploys or decides something that A uses, or the text of A or B says one comes before the other.',
        'Not dependencies: tasks on the same subject, tasks that are merely more urgent, separate checks of separate things, or an order that would only be tidy.',
        'Most tasks wait on nothing. A short list that is right is better than a long one.',
        REPLY,
        '[{"task": "a3", "waitsOn": "a1", "reason": "at most 20 words, what B gives A", "confidence": 0.0 to 1.0}]'
      ].join('\n')
    },
    {
      role: 'user',
      content: [`Project: ${oneLine(project.title, 200)}`, 'Tasks:', ...tasks.map((t, i) => `a${i + 1}. ${oneLine(t.title, 200)}${t.note ? ` | ${oneLine(t.note, NOTE)}` : ''}`)].join('\n')
    }
  ]
}

/** Which projects help which others. projects: [{ title, about }] */
export function helpMessages (projects) {
  return [
    {
      role: 'system',
      content: [
        'You find which of one person\'s projects help which others.',
        'A helps B only if B uses what A makes: its code, format, data, documents or output. Being on the same subject, or the same kind of thing, is not helping.',
        'Give the direct link only: if A helps B and B helps C, do not add A helps C.',
        REPLY,
        '[{"from": "a1", "helps": "a2", "reason": "at most 20 words, what B uses from A", "confidence": 0.0 to 1.0}]'
      ].join('\n')
    },
    { role: 'user', content: ['Projects:', ...projects.map((p, i) => `a${i + 1}. ${oneLine(p.title, 100)}: ${oneLine(p.about, 900) || '(no description)'}`)].join('\n') }
  ]
}

/** Is there a way from one to the other along these edges? */
export function reaches (from, to, edges) {
  const seen = new Set()
  const stack = [from]
  while (stack.length) {
    const at = stack.pop()
    if (at === to) return true
    if (seen.has(at)) continue
    seen.add(at)
    for (const e of edges) if (e.from === at) stack.push(e.to)
  }
  return false
}

/**
 * The reply → [{ from, to, kind, reason, confidence }], surest first, or null
 * when it isn't a JSON array. items: what was numbered, in order. existing:
 * [{ from, to }] edges of this kind already there.
 */
export function parseSuggestions (text, items, { kind, existing = [] }) {
  const m = String(text).match(/\[[\s\S]*\]/)
  if (!m) return null
  let rows
  try { rows = JSON.parse(m[0]) } catch { return null }
  if (!Array.isArray(rows)) return null
  const at = ref => items[Number(String(ref).match(/^a(\d+)$/)?.[1]) - 1]?.iri
  const [a, b] = kind === 'dependsOn' ? ['task', 'waitsOn'] : ['from', 'helps']
  const edges = [...existing]
  const out = []
  const clean = rows.filter(r => r && typeof r === 'object')
    .map(r => ({ from: at(r[a]), to: at(r[b]), kind, reason: oneLine(r.reason, 200) || null, confidence: Math.round(Math.min(MODEL_CAP, Math.max(0, Number(r.confidence) || 0)) * 100) / 100 }))
    .sort((x, y) => y.confidence - x.confidence)
  for (const s of clean) {
    if (!s.from || !s.to || s.from === s.to || reaches(s.to, s.from, edges)) continue
    if (edges.some(e => e.from === s.from && e.to === s.to)) continue
    edges.push(s)
    out.push(s)
  }
  return out
}
