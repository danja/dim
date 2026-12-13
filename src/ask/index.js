import { registerRoutes } from './api/routes.js'
import { registerPublicRoutes } from './api/publicRoutes.js'
import { registerGraphRoutes } from './api/graphRoutes.js'

/**
 * Ask — a chat over graph retrieval (src/common/rag): each question finds
 * what DIM holds, then a chat model answers from it with citations.
 * No data of its own and no public hooks; the owner only. providers: the models
 * to answer with, in order (src/ask/providers.js); none means retrieval only.
 * publicSites: the sites of the Archive collections the public Ask
 * (/ask/public, no login) may search; none, and there is no public Ask.
 */

export function createAskFacet ({ providers = [], publicSites = [] } = {}) {
  return {
    id: 'ask',
    label: 'Ask',
    description: 'Ask questions answered from everything in DIM, by graph retrieval.',

    routes (router, ctx) {
      registerRoutes(router, { ...ctx, providers })
      if (publicSites.length) {
        registerPublicRoutes(router, { ...ctx, providers, sites: publicSites })
        registerGraphRoutes(router, { ...ctx, sites: publicSites })
      }
    },

    async health () {
      return { status: 'ok', models: providers.map(p => `${p.name}/${p.model}`) }
    }
  }
}

export default createAskFacet
