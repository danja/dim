import { createHash } from 'node:crypto'

/**
 * Interests from rules (docs/intent.md, first pass): what the outline
 * headings above a bookmark and its own tags say about why it was saved.
 * No model; each interest names its evidence. Pure: the store reads and
 * writes are in bin/intent.js.
 *
 * bookmarks: [{ iri, nodes: [outline node IRIs], contexts: [string], tags: [string] }]
 *            contexts ("A / B / C") are read only when no node gives a path.
 * outline:   Map node IRI → { title, parent }
 * projects:  [{ iri, title, nodes: [outline node IRIs] }]
 * config:    INTENT_CONFIG
 *
 * → [{ subject, purpose, towards, reason, evidence: [IRI], evidenceText: [string], confidence }]
 */

const clean = title => String(title).replace(/\*\*/g, '').trim()
const re = pattern => new RegExp(pattern, 'i')

export const interestId = ({ subject, purpose, towards }) =>
  createHash('sha256').update(`${subject}|${purpose}|${towards ?? ''}`).digest('hex').slice(0, 16)

/** The headings above a node, root first: [{ iri, title }]. */
export function headingsAbove (node, outline) {
  const out = []
  const seen = new Set([node])
  let at = outline.get(node)?.parent
  while (at && outline.has(at) && !seen.has(at)) {
    seen.add(at)
    out.unshift({ iri: at, title: clean(outline.get(at).title) })
    at = outline.get(at).parent
  }
  return out
}

export function inferByRules ({ bookmarks, outline, projects, config }) {
  const projectHeadings = config.projectHeadings.map(re)
  const headingRules = config.headings.map(r => ({ ...r, re: re(r.match) }))
  const tagRules = new Map(config.tags.map(r => [r.tag.toLowerCase(), r]))
  const byTitle = new Map(projects.map(p => [clean(p.title).toLowerCase(), p.iri]))
  const byNode = new Map()
  for (const p of projects) for (const n of p.nodes) byNode.set(n, p.iri)
  const projectNamed = name => (name && byTitle.get(name.toLowerCase())) ?? null

  const results = []
  for (const b of bookmarks) {
    const found = new Map()
    const add = i => {
      const key = `${i.purpose}|${i.towards ?? ''}`
      const had = found.get(key)
      if (!had) return found.set(key, { subject: b.iri, ...i })
      had.confidence = Math.max(had.confidence, i.confidence)
      had.evidence = [...new Set([...had.evidence, ...i.evidence])]
      had.evidenceText = [...new Set([...had.evidenceText, ...i.evidenceText])]
    }

    const paths = b.nodes.map(node => headingsAbove(node, outline)).filter(p => p.length)
    if (!paths.length) {
      for (const c of b.contexts ?? []) paths.push(String(c).split(' / ').map(t => ({ iri: null, title: clean(t), text: c })))
    }
    for (const path of paths) {
      const where = `Filed under ${path.map(h => h.title).join(' / ')}`.slice(0, 199)
      // What it was for: a Farelo project linked to a heading, else the heading under a projects heading.
      const linked = path.find(h => byNode.has(h.iri)) // the outermost: inner ones are often sub-items imported as projects
      const projectHeading = path.length > 1 && projectHeadings.some(r => r.test(path[0].title)) ? path[1] : null
      const towards = linked ? byNode.get(linked.iri) : projectHeading?.iri ?? projectNamed(projectHeading?.title) ?? null
      // A heading from context text has no IRI: the text is the evidence.
      const cite = h => h.iri ? { evidence: [h.iri], evidenceText: [] } : { evidence: [], evidenceText: [`outline: ${h.text}`] }
      const rule = [...path].reverse().map(h => ({ h, r: headingRules.find(r => r.re.test(h.title)) })).find(x => x.r)
      if (rule) {
        add({
          purpose: rule.r.purpose,
          towards: projectNamed(rule.r.project) ?? towards,
          reason: `${where}.`,
          ...cite(rule.h),
          confidence: rule.r.confidence
        })
      } else if (towards) {
        add({
          purpose: 'forProject',
          towards,
          reason: `${where}.`,
          ...cite(linked ?? projectHeading),
          confidence: linked ? 0.9 : config.projectConfidence
        })
      }
    }

    for (const tag of b.tags) {
      const rule = tagRules.get(String(tag).toLowerCase())
      if (!rule) continue
      add({
        purpose: rule.purpose,
        towards: projectNamed(rule.project),
        reason: `Tagged ${rule.tag}.`,
        evidence: [],
        evidenceText: [`tag: ${rule.tag}`],
        confidence: rule.confidence
      })
    }
    results.push(...found.values())
  }
  return results
}
