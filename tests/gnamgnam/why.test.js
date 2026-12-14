import { describe, it, expect, afterEach } from 'vitest'
import { createServer } from '../../src/server.js'
import { createFacets } from '../../src/facets.js'
import { Auth } from '../../src/common/http/auth.js'
import { IntentStore } from '../../src/common/intent/IntentStore.js'

const D = 'http://purl.org/stuff/dim/'
const TOKEN = 'test-token-0123456789abcdef'
const B1 = `${D}bookmark/lv2-11111111`
const B2 = `${D}bookmark/meteor-22222222`
const I1 = `${D}interest/aaaa`
const I2 = `${D}interest/bbbb`
const I3 = `${D}interest/cccc`
const PROJECT = `${D}project/seki`
const I4 = `${D}interest/dddd`
const POST = 'http://danny.ayers.name/entries/paths'

const ROWS = [
  { interest: I1, in: B1, purpose: `${D}intent-reference`, towards: PROJECT, reason: 'The plugin standard.', confidence: '0.70', by: 'model:qwen4', evidenceText: 'model:qwen4 read: summary' },
  { interest: I2, in: B2, purpose: `${D}intent-toTry`, towards: PROJECT, reason: 'Filed under Software Projects / Seki / TODO.', confidence: '0.70', by: 'rules-v1', evidence: `${D}node/todo` },
  { interest: I3, in: B2, purpose: `${D}intent-forProject`, towards: PROJECT, reason: 'Filed under Software Projects / Seki.', confidence: '0.90', by: 'rules-v1', evidence: `${D}node/seki` },
  { interest: I4, in: POST, purpose: `${D}intent-thinkAloud`, reason: 'He wanted to work out how paths resolve.', confidence: '0.60', by: 'writing:qwen4', evidenceText: 'quote: I want to know.' }
]

function stubs ({ decisions = [] } = {}) {
  const calls = []
  const client = {
    async select (q) { return q.includes('interestStatus ?status') ? decisions : ROWS }
  }
  const repository = {
    facetGraph: async id => `graph:facet/${id}`,
    replace: async args => { calls.push(['replace', args]); return args },
    add: async args => { calls.push(['add', args]); return args },
    remove: async args => { calls.push(['remove', args]); return args }
  }
  return { calls, intent: new IntentStore({ client, repository }), repository }
}

const docs = [
  { iri: B1, url: 'https://lv2plug.in/', name: 'LV2', summary: 'Audio plugins.', tags: [] },
  { iri: B2, url: 'https://meteor.com/', name: 'Meteor', summary: 'A JS framework.', tags: [] }
]
const search = {
  documents: new Map(docs.map(d => [d.iri, d])),
  index: { size: 0 },
  async search () { return { results: docs, total: 2, signals: {} } },
  async browse () { return { results: docs, total: 2 } },
  async facets () { return {} }
}

describe('intent store', () => {
  it('queues undecided ones, most confident first, by source and kind', async () => {
    const { intent } = stubs({ decisions: [{ interest: I3, status: 'accepted' }] })
    expect((await intent.queue()).items.map(i => i.iri)).toEqual([I1, I2, I4])
    expect((await intent.queue({ from: 'writing' })).items.map(i => i.iri)).toEqual([I4])
    expect((await intent.queue({ from: 'rules' })).items.map(i => i.iri)).toEqual([I2])
    expect((await intent.queue({ purpose: 'reference' })).total).toBe(1)
    expect(await intent.counts()).toEqual({ proposed: 3, accepted: 1, rejected: 0, items: 3 })
  })

  it('accepting writes the decision and the plain statements; undo keeps what another still says', async () => {
    const { intent, calls } = stubs({ decisions: [{ interest: I3, status: 'accepted' }] })
    await intent.decide(I2, 'accepted', { actor: 'owner' })
    expect(calls[0][1]).toMatchObject({ graph: 'graph:facet/gnamgnam', subject: I2, triples: [`<${I2}> <${D}interestStatus> "accepted" .`] })
    expect(calls[1]).toEqual(['add', expect.objectContaining({ subject: B2, triples: [`<${B2}> <${D}savedFor> <${D}intent-toTry> .`, `<${B2}> <${D}servesProject> <${PROJECT}> .`] })])
    await intent.decide(I2, 'proposed', { actor: 'owner' })
    expect(calls[2][1].triples).toEqual([])
    // I3, still accepted, says the same project: only the kind goes.
    expect(calls[3]).toEqual(['remove', expect.objectContaining({ triples: [`<${B2}> <${D}savedFor> <${D}intent-toTry> .`] })])
    await expect(intent.decide(I2, 'maybe', { actor: 'owner' })).rejects.toThrow(/accepted, rejected, proposed/)
    await intent.decide(I4, 'accepted', { actor: 'owner' })
    expect(calls.at(-1)[1].triples).toEqual([`<${POST}> <${D}writtenFor> <${D}intent-thinkAloud> .`])
  })
})

let servers = []
async function listen (intent, repository) {
  const server = createServer({ facets: createFacets({ search, intent }), defaultFacet: 'gnamgnam', services: { auth: new Auth({ token: TOKEN }), repository } })
  servers.push(server)
  await new Promise(resolve => server.listen(0, resolve))
  return `http://localhost:${server.address().port}`
}
afterEach(async () => {
  for (const s of servers) await new Promise(resolve => s.close(resolve))
  servers = []
})

describe('why routes', () => {
  it('shows the queue and the section on a bookmark page', async () => {
    const { intent, repository } = stubs()
    const base = await listen(intent, repository)
    const html = await (await fetch(`${base}/gnamgnam/why`)).text()
    expect(html).toContain('<h1>Why did I save this?</h1>')
    expect(html).toContain('<a href="/gnamgnam/bookmark/lv2-11111111">LV2</a>')
    expect(html).toContain('suggested by a model (qwen4), 70%')
    expect(html).toContain('4 to go')
    expect(html).toContain('read from the post by a model (qwen4), 60%')
    const json = await (await fetch(`${base}/gnamgnam/why.json?from=rules`)).json()
    expect(json.items.map(i => i.iri)).toEqual([I3, I2])
    const page = await (await fetch(`${base}/gnamgnam/bookmark/meteor-22222222`)).text()
    expect(page).toContain('<h2 id="why-h">Why saved</h2>')
    expect(page).toContain('Filed under Software Projects / Seki / TODO.')
  })

  it('takes a decision, or all on a page, from the owner', async () => {
    const { intent, repository, calls } = stubs()
    const base = await listen(intent, repository)
    const post = body => fetch(`${base}/gnamgnam/why`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}` }, body: JSON.stringify(body) })
    expect((await (await post({ interest: I1, status: 'rejected' })).json()).decided).toEqual([{ iri: I1, status: 'rejected' }])
    expect((await (await post({ interests: `${I2} ${I3}`, status: 'accepted' })).json()).decided.map(d => d.status)).toEqual(['accepted', 'accepted'])
    expect(calls.filter(c => c[0] === 'add')).toHaveLength(2)
    expect((await post({ interest: `${D}interest/none`, status: 'accepted' })).status).toBe(404)
  })

  it('gives Ask the reasons it may use: accepted ones and the rules, not unconfirmed guesses', async () => {
    const { intent } = stubs()
    const facet = createFacets({ search, intent }).find(f => f.id === 'gnamgnam')
    expect((await facet.passage(B1)).text).not.toContain('Why Danny saved it')
    expect((await facet.passage(B2)).text).toContain('Why Danny saved it: Filed under Software Projects / Seki. Filed under Software Projects / Seki / TODO.')
    await intent.decide(I1, 'accepted', { actor: 'owner' })
    expect((await facet.passage(B1)).text).toContain('Why Danny saved it: The plugin standard.')
  })
})
