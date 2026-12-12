import fs from 'fs'
import path from 'path'
import { parseTurtleFile } from '../../common/rdf/TurtleReader.js'
import { gitDates } from './gitDocs.js'

/**
 * A plugin catalogue for a repository of plugins that describe themselves
 * in RDF (downspout: plugins/<name>/profile.ttl, a trn:PluginProfile with
 * label, comment, role, what it accepts and produces). One Archive page:
 * each plugin's one-liner, grouped by role, linked to its README (which the
 * Archive sends to its own page when the README is in the collection).
 *
 * catalogue(profiles, { site, branch, folder, name, created }) is the pure
 * part; readPluginCatalogue(dir, …) reads the profiles.
 */

const RDFS = 'http://www.w3.org/2000/01/rdf-schema#'
const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type'
const FOAF_HOMEPAGE = 'http://xmlns.com/foaf/0.1/homepage'
const local = iri => String(iri).replace(/^.*[/#]/, '')

// Roles as the profiles spell them → one heading each ("InstrumentPlugin"
// and "Instrument" are the same thing).
const ROLE = { AudioEffect: 'Audio effects', Instrument: 'Instruments', MidiGenerator: 'MIDI generators', MidiProcessor: 'MIDI processors', MidiEffect: 'MIDI processors', Controller: 'Controllers' }
const roleHeading = r => ROLE[r.replace(/Plugin$/, '')] ?? r.replace(/([a-z])([A-Z])/g, '$1 $2')
const words = list => list.map(t => local(t).replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()).join(', ')

/** A profile's dataset → { label, comment, roles, accepts, produces, caution, requires, homepage, parameters }, or null. */
export function profileOf (dataset, folder) {
  const quads = [...dataset]
  const values = (s, p) => quads.filter(q => q.subject.value === s && local(q.predicate.value) === p).map(q => q.object.value)
  const subject = quads.find(q => q.predicate.value === RDF_TYPE && local(q.object.value) === 'PluginProfile')?.subject.value ??
    quads.find(q => local(q.predicate.value) === 'bundleName')?.subject.value
  if (!subject) return null
  const one = p => values(subject, p)[0] ?? null
  return {
    folder,
    label: quads.find(q => q.subject.value === subject && q.predicate.value === `${RDFS}label`)?.object.value ?? folder,
    // On one line: a profile's comment may run over several, which would break the list.
    comment: quads.find(q => q.subject.value === subject && q.predicate.value === `${RDFS}comment`)?.object.value.replace(/\s+/g, ' ').trim() ?? null,
    roles: values(subject, 'role').map(local),
    accepts: values(subject, 'accepts'),
    produces: values(subject, 'produces'),
    caution: one('caution')?.replace(/\s+/g, ' ').trim() ?? null,
    requires: values(subject, 'requires').map(local),
    homepage: quads.find(q => q.subject.value === subject && q.predicate.value === FOAF_HOMEPAGE)?.object.value ?? null,
    parameters: values(subject, 'parameter').length
  }
}

export function catalogue (profiles, { site, branch = 'main', folder = 'plugins', name, created = null }) {
  const groups = new Map()
  for (const p of [...profiles].sort((a, b) => a.label.localeCompare(b.label))) {
    const heading = roleHeading(p.roles[0] ?? 'Other')
    if (!groups.has(heading)) groups.set(heading, [])
    groups.get(heading).push(p)
  }
  const lines = [`${profiles.length} plugins, from each one's \`profile.ttl\`, by its main role. Each name links to its README.`]
  for (const [heading, list] of [...groups].sort((a, b) => b[1].length - a[1].length)) {
    lines.push('', `## ${heading} (${list.length})`, '')
    for (const p of list) {
      const flow = p.accepts.length || p.produces.length ? ` *${words(p.accepts) || 'nothing'} → ${words(p.produces) || 'nothing'}*` : ''
      const extra = [
        p.roles.length > 1 ? `also ${p.roles.slice(1).map(r => roleHeading(r).toLowerCase()).join(', ')}` : null,
        p.parameters ? `${p.parameters} parameters` : null,
        p.requires.length ? `needs ${p.requires.join(', ')}` : null,
        p.homepage ? `[page](${p.homepage})` : null
      ].filter(Boolean).join(' · ')
      lines.push(`- **[${p.label}](${site}blob/${branch}/${folder}/${p.folder}/README.md)**: ${p.comment ?? ''}${flow}${extra ? ` (${extra})` : ''}${p.caution ? `\n  Caution: ${p.caution}` : ''}`)
    }
  }
  return { iri: `${site}tree/${branch}/${folder}`, title: `${name}: the plugins`, created, modified: created, body: lines.join('\n') }
}

export async function readPluginCatalogue (dir, { site, branch = 'main', folder = 'plugins', name }) {
  const root = path.join(dir, folder)
  const profiles = []
  for (const sub of fs.readdirSync(root).sort()) {
    const file = path.join(root, sub, 'profile.ttl')
    if (!fs.existsSync(file)) continue
    const profile = profileOf(await parseTurtleFile(file), sub)
    if (profile) profiles.push(profile)
  }
  const { modified } = gitDates(dir, folder)
  return catalogue(profiles, { site, branch, folder, name, created: modified })
}

export default readPluginCatalogue
