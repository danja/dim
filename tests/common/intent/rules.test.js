import { describe, it, expect } from 'vitest'
import { inferByRules, headingsAbove } from '../../../src/common/intent/rules.js'
import { interestTriples, interestIri } from '../../../src/common/intent/triples.js'
import { INTENT_CONFIG } from '../../../config/preferences.js'
import ShapeValidator from '../../../src/common/store/ShapeValidator.js'

const D = 'http://purl.org/stuff/dim/'
const n = slug => `${D}node/${slug}`
const outline = new Map([
  [n('sp'), { title: 'Software Projects', parent: `${D}outline/o` }],
  [n('seki'), { title: 'Seki', parent: n('sp') }],
  [n('todo'), { title: 'TODO 2013-11-27', parent: n('seki') }],
  [n('pan'), { title: 'panopticlick auth check?', parent: n('todo') }],
  [n('link1'), { title: 'meteor.com', parent: n('pan') }],
  [n('wp'), { title: 'Writing Projects', parent: `${D}outline/o` }],
  [n('book'), { title: '**The Web Platform book**', parent: n('wp') }],
  [n('ch'), { title: 'Data on the Web', parent: n('book') }],
  [n('link2'), { title: 'a link', parent: n('ch') }],
  [n('inbox'), { title: 'Inbox', parent: `${D}outline/o` }],
  [n('link3'), { title: 'x', parent: n('inbox') }]
])
const projects = [
  { iri: `${D}project/seki`, title: 'Seki', nodes: [n('seki')] },
  { iri: `${D}project/pan`, title: 'panopticlick auth check?', nodes: [n('pan')] },
  { iri: `${D}project/elf`, title: 'ELFQuake', nodes: [] }
]
const run = bookmarks => inferByRules({ bookmarks, outline, projects, config: INTENT_CONFIG })

describe('intent rules', () => {
  it('walks the headings above a node, root first, without the node', () => {
    expect(headingsAbove(n('link2'), outline).map(h => h.title)).toEqual(['Writing Projects', 'The Web Platform book', 'Data on the Web'])
  })

  it('takes the kind of reason from the deepest heading, and the outermost linked project', () => {
    const [i] = run([{ iri: `${D}bookmark/meteor`, nodes: [n('link1')], tags: [] }])
    expect(i).toMatchObject({ purpose: 'toTry', towards: `${D}project/seki`, evidence: [n('todo')], confidence: 0.7 })
    expect(i.reason).toBe('Filed under Software Projects / Seki / TODO 2013-11-27 / panopticlick auth check?.')
  })

  it('a heading under a projects heading is what it was for', () => {
    expect(run([{ iri: `${D}bookmark/b`, nodes: [n('link2')], tags: [] }])).toEqual([expect.objectContaining({
      purpose: 'forProject', towards: n('book'), evidence: [n('book')], confidence: INTENT_CONFIG.projectConfidence
    })])
  })

  it('says nothing for an Inbox link with no telling tags', () => {
    expect(run([{ iri: `${D}bookmark/c`, nodes: [n('link3')], tags: ['javascript'] }])).toEqual([])
  })

  it('reads tags, and context text when there is no node, naming projects by title', () => {
    const found = run([{ iri: `${D}bookmark/d`, nodes: [], contexts: ['Cited in ELFQuake: How you can help'], tags: ['elfquake', 'to-learn'] }])
    expect(found.map(i => [i.purpose, i.towards])).toEqual([
      ['toCite', `${D}project/elf`], ['forProject', `${D}project/elf`], ['toLearn', null]
    ])
    expect(found[0].evidenceText).toEqual(['outline: Cited in ELFQuake: How you can help'])
    expect(found[1].evidenceText).toEqual(['tag: elfquake'])
  })

  it('merges the same purpose and project from two signals', () => {
    const found = run([{ iri: `${D}bookmark/e`, nodes: [n('link1'), n('link1')], tags: [] }])
    expect(found).toHaveLength(1)
  })

  it('makes triples that conform, with stable IRIs', async () => {
    const found = run([
      { iri: `${D}bookmark/meteor`, nodes: [n('link1')], tags: ['fork'] },
      { iri: `${D}bookmark/d`, nodes: [], contexts: ['Cited in ELFQuake: x'], tags: [] }
    ])
    const groups = interestTriples(found, { method: 'rules-v1' })
    const report = await (await ShapeValidator.load()).validateTriples(groups.flat())
    expect(report.conforms).toBe(true)
    expect(groups[0].join('\n')).toContain('"0.70"^^<http://www.w3.org/2001/XMLSchema#decimal>')
    expect(interestIri(found[0])).toBe(interestIri({ ...found[0] }))
    expect(interestIri(found[0])).not.toBe(interestIri(found[1]))
  })

  it('dates an interest when it knows when it held', async () => {
    const [g] = interestTriples([{ subject: `${D}bookmark/f`, purpose: 'record', towards: null, reason: 'x', evidence: [], evidenceText: ['quote: y'], confidence: 0.5, date: '2017-01-12' }], { method: 'writing:x' })
    expect(g).toContain(`<${D}interest/${interestIri({ subject: `${D}bookmark/f`, purpose: 'record', towards: null }).split('/').pop()}> <http://purl.org/dc/terms/date> "2017-01-12"^^<http://www.w3.org/2001/XMLSchema#date> .`)
    expect((await (await ShapeValidator.load()).validateTriples(g)).conforms).toBe(true)
  })

  it('refuses an interest without evidence', async () => {
    const groups = interestTriples([{ subject: `${D}bookmark/f`, purpose: 'toTry', towards: null, reason: 'x', evidence: [], evidenceText: [], confidence: 0.5 }], { method: 'rules-v1' })
    expect((await (await ShapeValidator.load()).validateTriples(groups.flat())).conforms).toBe(false)
  })
})
