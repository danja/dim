import { iri, literal, typedLiteral, dropGraphQuery } from '../common/store/SPARQLHelper.js'
import GraphWriter from '../common/store/GraphWriter.js'
import GraphRegistry from '../common/store/GraphRegistry.js'

/**
 * Writes an old blog's posts into graph:source/<id> in DIM's store, in the
 * shape transmissions gives danny.ayers.name (schema:Article with headline,
 * dateCreated and a Markdown articleBody), so the Archive reads every
 * collection with one query (sparql/queries/archive/blog-posts.sparql).
 * Each load replaces the whole graph: it is rebuilt from the source file.
 */

const SCHEMA = 'http://schema.org/'
const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type'

export function postTriples (p) {
  const s = iri(p.iri)
  const t = [
    `${s} ${iri(RDF_TYPE)} ${iri(SCHEMA + 'Article')} .`,
    `${s} ${iri(SCHEMA + 'headline')} ${literal(p.title)} .`,
    `${s} ${iri(SCHEMA + 'articleBody')} ${literal(p.body)} .`
  ]
  if (p.created) t.push(`${s} ${iri(SCHEMA + 'dateCreated')} ${typedLiteral(new Date(p.created))} .`)
  if (p.modified) t.push(`${s} ${iri(SCHEMA + 'dateModified')} ${typedLiteral(new Date(p.modified))} .`)
  return t
}

export class ArchiveLoader {
  constructor ({ client, registry = new GraphRegistry(client) }) {
    if (!client) throw new Error('ArchiveLoader needs a SPARQL client')
    Object.assign(this, { client, registry })
  }

  /** id: the collection (graph:source/<id>). source: where the posts came from (a file: URL). → triples written */
  async replace (id, posts, { source, comment }) {
    const graph = GraphRegistry.graphIri('source', id)
    if (!(await this.registry.isRegistered('source', id))) {
      await this.registry.register({ kind: 'source', id, licence: 'personal-data', derivedFrom: source, comment })
    }
    await this.client.update(dropGraphQuery(graph))
    return new GraphWriter(this.client, { registry: this.registry }).writeGrouped(graph, posts.map(postTriples))
  }
}

export default ArchiveLoader
