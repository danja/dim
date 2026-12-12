import { iri, dropGraphQuery } from '../common/store/SPARQLHelper.js'
import QueryService from '../common/store/QueryService.js'
import GraphWriter from '../common/store/GraphWriter.js'
import GraphRegistry from '../common/store/GraphRegistry.js'
import { cloneTriples } from './cloneRdf.js'

/**
 * The local clones as last scanned, in graph:source/clones. bin/clones.js
 * replaces the whole graph on each run (it's rebuilt from the disk, never
 * edited); pages read it fresh, so a scan shows without a restart.
 */

const ID = 'clones'
const lines = s => s ? s.split('\n').filter(Boolean).sort() : []
const int = v => v != null ? Number(v) : null

export class CloneStore {
  constructor ({ client, registry = new GraphRegistry(client), queries = new QueryService() }) {
    if (!client) throw new Error('CloneStore needs a SPARQL client')
    Object.assign(this, { client, registry, queries })
    this.graph = GraphRegistry.graphIri('source', ID)
  }

  /** Replace every clone with this scan. → triples written */
  async replaceAll (clones, { root, now = new Date() }) {
    if (!(await this.registry.isRegistered('source', ID))) {
      await this.registry.register({ kind: 'source', id: ID, licence: 'personal-data', derivedFrom: `file://${root}`, comment: 'Local git clones, as last scanned by bin/clones.js' })
    }
    await this.client.update(dropGraphQuery(this.graph))
    return new GraphWriter(this.client, { registry: this.registry }).writeGrouped(this.graph, clones.map(c => cloneTriples(c, now)))
  }

  /** → clone records, by name; [] before the first scan. */
  async list () {
    const rows = await this.client.select(this.queries.get('signals/clones', { graph: iri(this.graph) }))
    return rows.map(r => ({
      iri: r.clone,
      name: r.name,
      path: r.path,
      repository: r.repository ?? null,
      branch: r.branch ?? null,
      uncommitted: Number(r.uncommitted),
      ahead: int(r.ahead),
      behind: int(r.behind),
      lastCommitAt: r.lastCommitAt ?? null,
      lastCommitMessage: r.lastCommitMessage ?? null,
      scannedAt: r.scannedAt,
      todo: lines(r.todos),
      inbox: lines(r.inboxes)
    }))
  }
}

export default CloneStore
