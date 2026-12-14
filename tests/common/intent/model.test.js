import { describe, it, expect } from 'vitest'
import { intentMessages, parseIntent, MODEL_CAP } from '../../../src/common/intent/model.js'

const item = { iri: 'http://purl.org/stuff/dim/bookmark/b', label: 'LV2', url: 'https://lv2plug.in/', summary: 'Audio plugin standard.', tags: ['audio'], context: 'Inbox' }
const candidates = [{ id: 'p1', iri: 'https://github.com/danja/transmission/blob/main/README.md', title: 'Transmission', note: 'audio workstation' }]
const parse = text => parseIntent(text, item, candidates, { method: 'model:x' })

describe('intent model pass', () => {
  it('shows the closed lists and the item', () => {
    const [system, user] = intentMessages(item, candidates)
    expect(system.content).toContain('- p1: Transmission (audio workstation)')
    expect(system.content).toContain('- readLater:')
    expect(user.content).toBe('Title: LV2\nAddress: https://lv2plug.in/\nSummary: Audio plugin standard.\nTags: audio\nSaved under: Inbox')
  })

  it('reads a reply, even with chatter around it, capping confidence', () => {
    expect(parse('Sure! {"purpose": "reference", "project": "p1", "reason": "The plugin standard.", "read": ["summary", "guess"], "confidence": 0.95} hope that helps')).toEqual({
      subject: item.iri,
      purpose: 'reference',
      towards: candidates[0].iri,
      reason: 'The plugin standard.',
      evidence: [],
      evidenceText: ['model:x read: summary'],
      confidence: MODEL_CAP
    })
  })

  it('drops what is off the lists', () => {
    expect(parse('{"purpose": "fun", "project": null}')).toBe(null)
    expect(parse('{"purpose": "forProject", "project": "p9"}')).toBe(null) // a project it made up
    expect(parse('{"purpose": "toTry", "project": "p9", "confidence": "high"}')).toMatchObject({ towards: null, confidence: 0 })
    expect(parse('Looking at this bookmark, I need to')).toBe(null)
  })
})
