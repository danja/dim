/**
 * Why Danny wrote a post (docs/intent.md, pass 3): a local model reads the
 * sentences in it that state a reason (motives.js) and the start of the
 * post, and picks a kind of writing and, if one clearly fits, a project,
 * from closed lists. The reason must come from what the post says; the
 * first motive sentence is kept as the evidence.
 */

import { MODEL_CAP } from './model.js'

export const WRITING_KINDS = {
  record: 'a record of work done or found: a log, notes to self',
  explain: 'explaining how something works or how to do it',
  thinkAloud: 'working out an idea or a plan in writing',
  announce: 'telling people about something new: a release, an event, a project',
  argue: "making a case, or replying to someone else's"
}

export function postMessages (post, candidates) {
  const system = [
    'Danny Ayers wrote the blog post below. Say why he wrote it, using only what the post says.',
    'Choose one kind:',
    ...Object.entries(WRITING_KINDS).map(([k, d]) => `- ${k}: ${d}`),
    'Choose a project only if the post is clearly about one; otherwise null. Projects:',
    ...candidates.map(c => `- ${c.id}: ${c.title}${c.note ? ` (${c.note})` : ''}`),
    'The reason: one sentence, at most 25 words, saying what he wanted or needed, in the third person, faithful to the post.',
    'Reply with one JSON object and nothing else: start your reply with {.',
    '{"kind": "...", "project": "p1" or null, "reason": "...", "confidence": 0.0 to 1.0}'
  ].join('\n')
  const user = [
    `Title: ${post.title}`,
    post.date ? `Date: ${post.date}` : null,
    `Sentences that give reasons:\n${post.motives.map(m => `- ${m}`).join('\n')}`,
    `Start of the post: ${String(post.text).replace(/\s+/g, ' ').slice(0, 700)}`
  ].filter(Boolean).join('\n')
  return [{ role: 'system', content: system }, { role: 'user', content: user }]
}

export function parsePostIntent (text, post, candidates, { method }) {
  const m = String(text).match(/\{[\s\S]*\}/)
  if (!m) return null
  let r
  try { r = JSON.parse(m[0]) } catch { return null }
  if (!Object.hasOwn(WRITING_KINDS, r.kind)) return null
  const reason = String(r.reason ?? '').trim().slice(0, 200)
  if (!reason) return null
  const project = candidates.find(c => c.id === r.project) ?? null
  return {
    subject: post.iri,
    purpose: r.kind,
    towards: project?.iri ?? null,
    reason,
    evidence: [],
    evidenceText: [`quote: ${post.motives[0]}`.slice(0, 200)],
    confidence: Math.round(Math.min(MODEL_CAP, Math.max(0, Number(r.confidence) || 0)) * 100) / 100
  }
}
