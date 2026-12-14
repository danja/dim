import { describe, it, expect } from 'vitest'
import { motives, sentences } from '../../../src/common/intent/motives.js'
import { postMessages, parsePostIntent } from '../../../src/common/intent/postModel.js'

const TEXT = `# Postcraft

Postcraft is a static site builder. I need it to publish the Transmissions docs, so that I can stop editing HTML by hand.

\`\`\`sh
# I want this ignored, it's code
\`\`\`

See [the repo](https://github.com/danja/postcraft). The weather was fine. This is why I started #:farelo, prompted by a pile of tasks.`

describe('motive sentences', () => {
  it('splits Markdown into plain sentences, without code, headings, link addresses or short bits', () => {
    expect(sentences(TEXT)).toEqual([
      'Postcraft is a static site builder.',
      'I need it to publish the Transmissions docs, so that I can stop editing HTML by hand.',
      'This is why I started #:farelo, prompted by a pile of tasks.'
    ]) // "See the repo." and "The weather was fine." are under 25 characters
  })

  it('keeps the ones that give a reason', () => {
    expect(motives(TEXT)).toEqual([
      'I need it to publish the Transmissions docs, so that I can stop editing HTML by hand.',
      'This is why I started #:farelo, prompted by a pile of tasks.'
    ])
    expect(motives('Nothing here says why at all, it is just a description.')).toEqual([])
  })
})

describe('why a post was written', () => {
  const post = { iri: 'http://danny.ayers.name/entries/x', title: 'Postcraft', date: '2024-12-20', text: TEXT, motives: motives(TEXT) }
  const candidates = [{ id: 'p1', iri: 'http://danny.ayers.name/entries/2024-12-20_postcraft', title: 'Postcraft' }]

  it('shows the model the reasons and the start of the post', () => {
    const [system, user] = postMessages(post, candidates)
    expect(system.content).toContain('- thinkAloud:')
    expect(user.content).toContain('Sentences that give reasons:\n- I need it to publish')
  })

  it('reads a reply, keeping the first reason as the quote', () => {
    expect(parsePostIntent('{"kind": "record", "project": "p1", "reason": "He needed a way to publish the docs.", "confidence": 0.9}', post, candidates, { method: 'writing:x' })).toEqual({
      subject: post.iri,
      purpose: 'record',
      towards: candidates[0].iri,
      reason: 'He needed a way to publish the docs.',
      evidence: [],
      evidenceText: ['quote: I need it to publish the Transmissions docs, so that I can stop editing HTML by hand.'],
      confidence: 0.7
    })
    expect(parsePostIntent('{"kind": "toTry", "reason": "x"}', post, candidates, { method: 'writing:x' })).toBe(null)
    expect(parsePostIntent('{"kind": "record", "reason": ""}', post, candidates, { method: 'writing:x' })).toBe(null)
  })
})
