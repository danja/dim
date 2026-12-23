import { describe, it, expect } from 'vitest'
import TaskStore from '../../src/farelo/TaskStore.js'

const P = 'http://purl.org/stuff/dim/task/'
const task = (id, extra = {}) => ({ id, iri: P + id, title: id, status: 'backlog', priority: 3, created: '2026-12-01T00:00:00Z', position: 1, dependsOn: [], tags: [], ...extra })

function setup () {
  const store = new TaskStore({ client: {}, repository: { async replace () {}, async facetGraph () { return 'graph:facet/farelo' }, async deleteResources () {} } })
  store.tasks = new Map([task('p', { isProject: true }), task('old', { project: P + 'p' }), task('live', { project: P + 'p', dependsOn: [P + 'p'] })].map(t => [t.id, t]))
  return store
}

describe('archiving a project', () => {
  it('lets live tasks go, but keeps the link of tasks archived before it', async () => {
    const store = setup()
    await store.archive(await store.get('old'), 'owner')
    await store.archive(await store.get('p'), 'owner')
    expect(await store.get('live')).toMatchObject({ project: null, dependsOn: [] })
    await store.restore(await store.get('p'), 'owner')
    await store.restore(await store.get('old'), 'owner')
    expect((await store.get('old')).project).toBe(P + 'p')
  })

  it('drops every reference when it is deleted', async () => {
    const store = setup()
    await store.archive(await store.get('old'), 'owner')
    await store.delete(await store.get('p'), 'owner')
    expect((await store.get('old')).project).toBeNull()
  })
})
