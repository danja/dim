import { CATALOG } from './catalog.js'
import { MCP_CONFIG } from '../../config/preferences.js'
import { dim, MARKDOWN_FIRST } from './request.js'
import { WRITE_TOOLS } from './writeTools.js'
import { contextText, searchText } from './compact.js'
import { cutText, fitItems, MIN_CHARS, sizeOf, startOf } from './cut.js'

/**
 * The tools an agent gets. Each one makes the request a person's browser
 * would, to this same server over loopback with the agent's own credentials,
 * so the agent sees and may do exactly what the web app allows the owner:
 * same validation, same change log, no second code path to keep in step.
 */

export const MAX_TEXT = 60000
const BLOCKED = /^\/(login|logout|mcp)(\/|$|\?)/

const text = (t, isError = false) => ({ content: [{ type: 'text', text: t.length > MAX_TEXT ? `${t.slice(0, MAX_TEXT)}\n… (cut at ${MAX_TEXT} characters)` : t }], ...(isError ? { isError: true } : {}) })

function localPath (path) {
  if (typeof path !== 'string' || !/^\/(?!\/)[^\s\\]*$/.test(path)) throw new Error('path must be a local path starting with /, e.g. /wiki/page/home.md')
  if (BLOCKED.test(path)) throw new Error(`${path.split(/[/?]/)[1]} is not available through MCP`)
  return path
}

const show = ({ status, body }) => text(status < 400 ? (body || '(empty)') : `HTTP ${status}\n${body}`, status >= 400)

const format = { type: 'string', enum: ['json', 'text'], description: 'Default json. text is much shorter, without IRIs' }

const maxChars = { type: 'integer', minimum: MIN_CHARS, description: 'Cut to this size' }

/**
 * An answer that is a list under `key`, as JSON or text, with as many whole
 * items as fit. Half a JSON document is no use, so one that can't fit is an error.
 */
async function listed (answer, { key, toText, asked, maxChars }) {
  if (asked !== undefined && !format.enum.includes(asked)) throw new Error('format must be json or text')
  const max = sizeOf(maxChars)
  const res = await answer()
  if (res.status >= 400 || (asked !== 'text' && res.body.length <= max)) return res
  const data = JSON.parse(res.body)
  const render = (items, omitted) => {
    const part = { ...data, [key]: items, ...(omitted ? { omitted } : {}) }
    if (omitted && data.edges) {
      const kept = new Set(items.map(i => i.iri))
      part.edges = data.edges.filter(e => kept.has(e.from) && kept.has(e.to))
    }
    return asked === 'text' ? toText(part) : JSON.stringify(part, null, 2)
  }
  const body = fitItems(data[key], max, render)
  if (asked !== 'text' && body.length > max) throw new Error(`One result as JSON is over ${max} characters: ask for format text, or a larger maxChars`)
  return { ...res, body }
}

const read = { readOnlyHint: true, openWorldHint: false }

export const TOOLS = [
  {
    name: 'dim_search',
    description: 'Search everything in DIM by words and meaning. Returns one ranked list with links.',
    inputSchema: { type: 'object', properties: { q: { type: 'string' }, facet: { type: 'string', description: 'Only gnamgnam (bookmarks), trestle (outlines), farelo (tasks), wiki, news, blog or archive' }, limit: { type: 'integer', minimum: 1, maximum: 100, description: `Default ${MCP_CONFIG.searchLimit}` }, format, maxChars }, required: ['q'] },
    annotations: read,
    run: (ctx, { q, facet, limit, format: asked, maxChars }) => {
      const query = new URLSearchParams({ q: String(q ?? ''), ranked: '1', limit: String(limit || MCP_CONFIG.searchLimit), ...(facet ? { facet } : {}) })
      return listed(() => dim(ctx, 'GET', `/find.json?${query}`), { key: 'results', toText: found => searchText(found, { facet }), asked, maxChars })
    }
  },
  {
    name: 'dim_context',
    description: 'Gather what DIM holds on a question or topic: the best search hits plus what they link to (links, shared topics, outline parents), as cited passages with the links between them. Use it to answer from the owner\'s own material; use dim_search for a plain list.',
    inputSchema: { type: 'object', properties: { q: { type: 'string', description: 'The question or topic' }, options: { type: 'object', description: 'Optional tuning, e.g. { hops: 1, similar: true, communities: true, fanout: 6 }; names are in docs/rag.md' }, format, maxChars }, required: ['q'] },
    annotations: read,
    run: (ctx, { q, options, format: asked, maxChars }) => listed(() => dim(ctx, 'GET', `/context.json?${new URLSearchParams({ q: String(q ?? ''), ...Object.fromEntries(Object.entries(options ?? {}).map(([k, v]) => [k, v === true ? '1' : v === false ? '0' : String(v)])) })}`), { key: 'items', toText: contextText, asked, maxChars })
  },
  {
    name: 'dim_get',
    description: 'Read a page of DIM by its path, as Markdown or text where it can be. Add .json for the data, where dim_endpoints lists it.',
    inputSchema: { type: 'object', properties: { path: { type: 'string', description: 'e.g. /wiki/page/home' }, maxChars, from: { type: 'integer', minimum: 0, description: 'Where to read on from a cut' } }, required: ['path'] },
    annotations: read,
    run: (ctx, { path }) => dim(ctx, 'GET', localPath(path), { accept: MARKDOWN_FIRST })
  },
  {
    name: 'dim_write',
    description: 'Change anything in DIM: the POST endpoint behind any form (annotate a bookmark, capture, link, subscribe, publish, delete…). dim_endpoints lists the paths and body fields. For tasks and wiki pages, use the tools for those.',
    inputSchema: { type: 'object', properties: { path: { type: 'string', description: 'e.g. /farelo/tasks' }, body: { type: 'object', description: 'JSON fields for the endpoint' } }, required: ['path'] },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    run: (ctx, { path, body }) => dim(ctx, 'POST', localPath(path), { body: body ?? {} })
  },
  ...WRITE_TOOLS,
  {
    name: 'dim_endpoints',
    description: 'List what DIM offers: read paths and write endpoints with their body fields. Start here to learn the paths.',
    inputSchema: { type: 'object', properties: { method: { type: 'string', enum: ['GET', 'POST'] }, filter: { type: 'string', description: 'Only paths or descriptions containing this (e.g. farelo)' }, maxChars } },
    annotations: read,
    run: async (ctx, { method, filter }) => {
      const f = String(filter ?? '').toLowerCase()
      const rows = CATALOG.filter(e => (!method || e.method === method) && (!f || `${e.path} ${e.does}`.toLowerCase().includes(f)))
      return { status: 200, type: 'text/plain', body: rows.map(e => `${e.method} ${e.path} — ${e.does}${e.body ? `\n    body: ${e.body}` : ''}`).join('\n') || 'Nothing matches.' }
    }
  }
]

export const toolList = () => TOOLS.map(({ run, ...tool }) => tool)

export async function callTool (ctx, name, args) {
  const tool = TOOLS.find(t => t.name === name)
  if (!tool) return null
  try {
    // A write takes no size: after it, an error here would look like it had failed.
    const takes = tool.inputSchema.properties
    const max = takes.maxChars ? sizeOf(args?.maxChars) : Infinity
    const from = takes.from ? startOf(args?.from) : 0
    const answer = await tool.run(ctx, args ?? {})
    return show(answer.status < 400 ? { ...answer, body: cutText(answer.body, Math.min(max, MAX_TEXT), { from, canContinue: Boolean(takes.from) }) } : answer)
  } catch (error) {
    return text(error.message, true)
  }
}
