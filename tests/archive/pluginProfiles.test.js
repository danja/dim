import { describe, it, expect } from 'vitest'
import { parseTurtle } from '../../src/common/rdf/TurtleReader.js'
import { profileOf, catalogue } from '../../src/archive/sources/pluginProfiles.js'

const SITE = 'https://github.com/danja/downspout/'
const ttl = `@prefix trn: <http://purl.org/stuff/transmissions/> .
@prefix dsp: <http://purl.org/stuff/transmissions/plugins/downspout/> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix foaf: <http://xmlns.com/foaf/0.1/> .
dsp:ambo a trn:PluginProfile ;
    rdfs:label "Ambo" ;
    rdfs:comment """Stereo ambient
      processor.""" ;
    trn:bundleName "ambo.vst3" ;
    foaf:homepage <https://danja.github.io/downspout/plugins/ambo/> ;
    trn:role trn:AudioEffectPlugin, trn:Controller ;
    trn:accepts trn:Audio ;
    trn:produces trn:Audio ;
    trn:caution "Gets dense." ;
    trn:parameter [ trn:symbol "mix" ], [ trn:symbol "time" ] .`

describe('plugin profiles', () => {
  it('reads a profile, its comment on one line', async () => {
    const p = profileOf(await parseTurtle(ttl), 'ambo')
    expect(p).toMatchObject({ folder: 'ambo', label: 'Ambo', comment: 'Stereo ambient processor.', roles: ['AudioEffectPlugin', 'Controller'], caution: 'Gets dense.', parameters: 2 })
  })

  it('groups the catalogue by main role, merging spellings, linking READMEs', async () => {
    const ambo = profileOf(await parseTurtle(ttl), 'ambo')
    const synth = { folder: 'sy', label: 'Sy', comment: 'A synth.', roles: ['Instrument'], accepts: [], produces: [], caution: null, requires: [], homepage: null, parameters: 0 }
    const post = catalogue([ambo, synth], { site: SITE, name: 'downspout', created: '2026-12-08T00:00:00.000Z' })
    expect(post.iri).toBe(`${SITE}tree/main/plugins`)
    expect(post.title).toBe('downspout: the plugins')
    expect(post.body).toContain('## Audio effects (1)')
    expect(post.body).toContain(`**[Ambo](${SITE}blob/main/plugins/ambo/README.md)**: Stereo ambient processor. *audio → audio* (also controllers · 2 parameters`)
    expect(post.body).toContain('## Instruments (1)')
  })
})
