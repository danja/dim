import { describe, it, expect } from 'vitest'
import { createCorpus, targets, tagsIn, urlKey } from '../../src/ask/graph/corpus.js'

describe('graph corpus', () => {
  it('finds link targets, relative ones resolved against the item', () => {
    const base = 'http://danny.ayers.name/entries/2024-12-20_postcraft'
    expect(targets('See [x](/entries/a.html), [y](../journal/b "t"), https://github.com/danja/transmissions. And [z](mailto:me@x.org).', base)).toEqual([
      'http://danny.ayers.name/entries/a.html',
      'http://danny.ayers.name/journal/b',
      'https://github.com/danja/transmissions'
    ])
  })

  it('matches addresses loosely', () => {
    expect(urlKey('https://www.Danny.ayers.name/entries/a.html#top')).toBe(urlKey('http://danny.ayers.name/entries/a/'))
  })

  it('reads #:hashtags and the WordPress line', () => {
    expect(tagsIn('#:postcraft is an application of #:transmissions (#:Farelo). Not #heading or a#:b.')).toEqual(['postcraft', 'transmissions', 'farelo'])
    expect(tagsIn('Body.\n\n*Categories: Hardware. Tags: Design, Seismometer*')).toEqual(['hardware', 'design', 'seismometer'])
    expect(tagsIn('Ends *in italics*')).toEqual([])
  })

  it('indexes links both ways and tag members, and rebuilds when stale', async () => {
    let t = 0
    let calls = 0
    const docs = [
      { iri: 'http://s/a', text: 'To [b](/b/) #:xy' },
      { iri: 'http://s/b', text: 'Nothing #:xy' }
    ]
    const corpus = createCorpus(async () => { calls++; return docs }, { ttlMs: 10, now: () => t })
    expect(await corpus.outbound('http://s/a')).toEqual(['http://s/b'])
    expect(await corpus.inbound('http://s/b')).toEqual(['http://s/a'])
    expect(await corpus.tagsOf('http://s/b')).toEqual([{ tag: 'xy', members: ['http://s/a', 'http://s/b'] }])
    expect(calls).toBe(1)
    t = 20
    await corpus.inbound('http://s/b')
    expect(calls).toBe(2)
  })
})
