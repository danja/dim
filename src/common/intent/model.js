/**
 * Interests from a model (docs/intent.md, second pass): for a bookmark the
 * rules said nothing about, a local model chooses a kind of reason from a
 * closed list and, only if one clearly fits, a project from a closed list.
 * Anything off the lists is dropped; confidence is capped, since a model
 * will find a plausible motive for anything. Pure apart from `ask`.
 */

export const KINDS = {
  forProject: 'material for one of the projects listed',
  toLearn: 'to understand a subject: a tutorial, an explainer, background',
  toTry: 'a tool, library, service or technique to try out',
  toEvaluate: 'a candidate to compare with others like it',
  reference: 'to look up again: a spec, a standard, documentation, a datasheet',
  toCite: 'evidence or an argument to point to in writing',
  inspiration: 'an idea, a design or a project to make something like',
  readLater: 'an article or paper to read, no other purpose apparent',
  personal: 'life rather than work: music, hobbies, home, the dog'
}
const READ = ['title', 'address', 'summary', 'tags', 'heading']
export const MODEL_CAP = 0.7

export function intentMessages (item, candidates) {
  const system = [
    'You suggest why Danny Ayers (a developer and writer: semantic web, RDF, AI agents, music, electronics) saved a bookmark.',
    'Choose one purpose:',
    ...Object.entries(KINDS).map(([k, d]) => `- ${k}: ${d}`),
    'Choose a project only if the bookmark clearly belongs to it; otherwise null. Projects:',
    ...candidates.map(c => `- ${c.id}: ${c.title}${c.note ? ` (${c.note})` : ''}`),
    'Reply with one JSON object and nothing else: start your reply with { and do not explain first.',
    '{"purpose": "...", "project": "p1" or null, "reason": "one short sentence", "read": ["summary", ...], "confidence": 0.0 to 1.0}',
    `"read" lists what you based it on, from: ${READ.join(', ')}. Don't guess beyond what's given; when unsure, use readLater and a low confidence.`
  ].join('\n')
  const user = [
    `Title: ${item.label}`,
    `Address: ${item.url}`,
    item.summary ? `Summary: ${String(item.summary).slice(0, 700)}` : null,
    item.tags?.length ? `Tags: ${item.tags.join(', ')}` : null,
    item.context ? `Saved under: ${item.context}` : null
  ].filter(Boolean).join('\n')
  return [{ role: 'system', content: system }, { role: 'user', content: user }]
}

/** The model's reply as an interest, or null if it isn't usable. */
export function parseIntent (text, item, candidates, { method }) {
  const m = String(text).match(/\{[\s\S]*\}/)
  if (!m) return null
  let r
  try { r = JSON.parse(m[0]) } catch { return null }
  if (!Object.hasOwn(KINDS, r.purpose)) return null
  const project = candidates.find(c => c.id === r.project) ?? null
  if (r.purpose === 'forProject' && !project) return null
  const read = (Array.isArray(r.read) ? r.read : []).filter(x => READ.includes(x))
  const confidence = Math.min(MODEL_CAP, Math.max(0, Number(r.confidence) || 0))
  return {
    subject: item.iri,
    purpose: r.purpose,
    towards: project?.iri ?? null,
    reason: String(r.reason ?? '').trim().slice(0, 200) || null,
    evidence: [],
    evidenceText: [`${method} read: ${(read.length ? read : ['title', 'summary']).join(', ')}`],
    confidence: Math.round(confidence * 100) / 100
  }
}
