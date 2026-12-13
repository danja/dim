import fs from 'fs'
import { send, sendHtml, sendText, redirect } from '../../common/http/respond.js'
import { ASK_CONFIG } from '../../../config/preferences.js'
import { createGraphData } from '../graph/graphData.js'
import { renderGraphPage } from '../graph/page.js'

/**
 * The public graph, at /ask/public/graph/: no login, public material only
 * (src/ask/graph/graphData.js). The page lists a starting graph (works
 * without JS); graph.js draws it and asks node.json for more on click.
 * No model is used here, only the indexes; "Ask about this" goes to the
 * public Ask.
 */

const GRAPH = ASK_CONFIG.public.graph
const asset = name => fs.readFileSync(new URL(`../graph/client/${name}`, import.meta.url), 'utf8')
const ASSETS = {
  'graph.js': ['text/javascript; charset=utf-8', asset('graph.js')],
  'layout.js': ['text/javascript; charset=utf-8', asset('layout.js')],
  'pointers.js': ['text/javascript; charset=utf-8', asset('pointers.js')],
  'answer.js': ['text/javascript; charset=utf-8', asset('answer.js')],
  'graph.css': ['text/css; charset=utf-8', asset('graph.css')]
}
const HUBS_FOR_MS = 10 * 60000

export function registerGraphRoutes (router, { services, registry, sites }) {
  const data = createGraphData({ registry, related: services.related, links: services.links, topics: services.topics, sites, limits: GRAPH.limits })
  let hubs = null // the start graph without a search, kept a while: it's the landing view

  async function start (raw) {
    const q = String(raw ?? '').trim().slice(0, 200) || null
    if (q) return data.start(q, GRAPH.hubs)
    if (!hubs || Date.now() - hubs.at > HUBS_FOR_MS || !hubs.graph.nodes.length) hubs = { at: Date.now(), graph: await data.start(null, GRAPH.hubs) }
    return hubs.graph
  }

  for (const [name, [type, body]] of Object.entries(ASSETS)) {
    router.get(`/ask/public/graph/${name}`, ({ response }) => sendText(response, 200, body, type, { 'Cache-Control': 'public, max-age=3600' }, { cors: false }))
  }

  router.get('/ask/public/graph', async ({ response, url }) => {
    if (!url.pathname.endsWith('/')) return redirect(response, 301, `${url.pathname}/${url.search}`)
    try {
      return sendHtml(response, 200, renderGraphPage({ graph: await start(url.searchParams.get('q')) }))
    } catch (error) {
      console.error(`public graph: ${error.message}`)
      return sendHtml(response, 503, renderGraphPage({ graph: { query: url.searchParams.get('q'), nodes: [], edges: [] }, error: 'The graph can\'t be read at the moment. Try again in a minute.' }))
    }
  })

  router.get('/ask/public/graph/graph.json', async ({ response, url }) => send(response, 200, await start(url.searchParams.get('q'))))

  router.get('/ask/public/graph/node.json', async ({ response, url }) => {
    const found = await data.expand(String(url.searchParams.get('iri') ?? ''))
    return found ? send(response, 200, found) : send(response, 404, { error: 'No such public item' })
  })
}

export default registerGraphRoutes
