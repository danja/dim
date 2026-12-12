import { describe, it, expect } from 'vitest'
import { parseDeliciousTurtle } from '../../src/gnamgnam/harvest/DeliciousTurtle.js'

const TTL = `@prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix dc: <http://purl.org/dc/elements/1.1/> .
@prefix rss: <http://purl.org/rss/1.0/> .
@prefix tag: <http://www.holygoat.co.uk/owl/redwood/0.1/tags/> .
<http://www.amptone.com/#amptone> a rss:item .
<http://www.amptone.com/#amptone> dc:title "Guitar Amp Tone" .
<http://example.org/this uri has spaces/x> a rss:item .
<http://example.org/this uri has spaces/x> dc:title "uri test - ignore" .
<http://www.youtube.com/watch?v=GG&feature=related> a rss:item .
<http://www.youtube.com/watch?v=GG&feature=related> dc:title "Jake Rothman" .
<http://www.youtube.com/watch?v=GG&feature=related> rdfs:comment "hee hee" .
<http://www.youtube.com/watch?v=GG&feature=related> dc:date "2010-12-15T00:04:32" .
<http://www.youtube.com/watch?v=GG&feature=related> tag:taggedWithTag [ tag:tagName "Theremin"] .
<http://www.youtube.com/watch?v=GG&feature=related> tag:taggedWithTag [ tag:tagName "jake"] .
<http://example.org/fine> a rss:item .
<http://titled.only/> dc:title "Not an item" .
`

describe('Delicious export', () => {
  it('reads each bookmark, skips broken lines, keeps tags, notes and dates', () => {
    const { marks, skipped } = parseDeliciousTurtle(TTL)
    expect(skipped).toBe(2)
    expect(marks).toEqual([
      { url: 'http://www.amptone.com/#amptone', title: 'Guitar Amp Tone', description: null, tags: [], date: null },
      { url: 'http://www.youtube.com/watch?v=GG&feature=related', title: 'Jake Rothman', description: 'hee hee', tags: ['theremin', 'jake'], date: '2010-12-15T00:04:32' }
    ])
  })
})

describe('a JSON list of bookmarks', () => {
  it('keeps http(s) entries with their fields, and says what it skipped', async () => {
    const { parseJsonBookmarks } = await import('../../src/gnamgnam/harvest/JsonBookmarks.js')
    const { marks, skipped } = parseJsonBookmarks(JSON.stringify([
      { url: 'https://www.vlf.it/', title: ' vlf.it ', context: 'Cited in ELFQuake: README', tags: ['ELFQuake', 'elfquake', 'vlf', ''] },
      { url: 'ftp://old.example/x' },
      { title: 'no url' }
    ]))
    expect(marks).toEqual([{ url: 'https://www.vlf.it/', title: 'vlf.it', description: null, context: 'Cited in ELFQuake: README', tags: ['elfquake', 'vlf'] }])
    expect(skipped).toEqual(['entry 2: no http(s) url', 'entry 3: no http(s) url'])
    expect(() => parseJsonBookmarks('{"url": "x"}')).toThrow('JSON list')
    expect(() => parseJsonBookmarks('nope')).toThrow('Not JSON')
  })
})
