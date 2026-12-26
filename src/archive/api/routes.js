import { send, sendHtml, sendText } from '../../common/http/respond.js'
import { negotiate, prefersMarkdown } from '../../common/http/negotiate.js'
import { relatedFor } from '../../common/related/relatedFor.js'
import { renderIndex, renderCollection, renderPost, yearsOf, postPath } from './pages.js'

/**
 * Archive routes, mounted at /archive: read only, public like other reads.
 *   /archive/                       the collections
 *   /archive/<id>/?year=YYYY        one collection, a year at a time
 *   /archive/<id>/<path>            one post (.json, .md; Markdown with its title
 *                                   and date if Accept names Markdown first)
 */

/** A post to read on its own: the body, under the title and date that the body leaves out. */
const asMarkdown = ({ title, date, body }) => [`# ${title}`, ...(date ? [`Date: ${date}`] : []), body].join('\n\n')

const brief = ({ body, ...p }) => p
const ID = '([a-z0-9][a-z0-9-]*)'

export function registerRoutes (router, { collections, tabs, services, registry }) {
  const about = c => ({ id: c.id, label: c.label, site: c.site, wayback: c.wayback ?? null, error: c.error })
  const found = id => {
    const c = collections.find(x => x.id === id)
    if (!c) throw Object.assign(new Error('No such collection'), { status: 404 })
    return c
  }

  router.get(/^\/archive\/?(\.json)?$/, async ({ request, response, match, session }) => {
    const list = []
    for (const c of collections) {
      const posts = await c.posts()
      list.push({ ...about(c), posts: posts.length, years: yearsOf(posts).map(([y, n]) => ({ year: y, posts: n.length })), latest: posts.slice(0, 5).map(brief) })
    }
    if (negotiate(match[1], request.headers.accept) !== 'html') return send(response, 200, { collections: list })
    return sendHtml(response, 200, renderIndex({ collections: list, tabs, session }))
  })

  router.get(new RegExp(`^/archive/${ID}/?(\\.json)?$`), async ({ request, response, match, url, session }) => {
    const c = found(match[1])
    const posts = await c.posts()
    const years = yearsOf(posts)
    const asked = url.searchParams.get('year')
    const year = years.some(([y]) => y === asked) ? asked : years[0]?.[0] ?? null
    const shown = years.find(([y]) => y === year)?.[1] ?? []
    if (negotiate(match[2], request.headers.accept) !== 'html') return send(response, 200, { ...about(c), year, posts: shown.map(brief) })
    return sendHtml(response, 200, renderCollection({ collection: about(c), total: posts.length, years, year, posts: shown, tabs, session }))
  })

  router.get(new RegExp(`^/archive/${ID}/([A-Za-z0-9._~%*'(),!@+=:/-]+?)(\\.json|\\.md)?$`), async ({ request, response, match, session }) => {
    const c = found(match[1])
    let path
    try { path = decodeURIComponent(match[2]) } catch { return send(response, 400, { error: 'Bad path' }) }
    // A post whose own path ends in .md or .json (a repository's docs/x.md) is
    // that post as a page; otherwise the suffix asks for a format.
    const whole = match[3] ? await c.byPath(path + match[3]) : null
    const format = whole ? null : match[3]
    const post = whole ?? await c.byPath(path)
    if (!post) return send(response, 404, { error: 'No such post', path })
    if (format === '.md') return sendText(response, 200, post.body, 'text/markdown; charset=utf-8')
    if (format !== '.json' && prefersMarkdown(request.headers.accept)) return sendText(response, 200, asMarkdown(post), 'text/markdown; charset=utf-8')
    if (negotiate(format, request.headers.accept) !== 'html') return send(response, 200, post)
    const related = await relatedFor({ services, registry }, post.iri, `${post.title}\n\n${post.body}`)
    // Links to other posts of the collection open here, not on the site.
    const here = new Map((await c.posts()).map(p => [p.iri, postPath(p)]))
    return sendHtml(response, 200, renderPost({ post, collection: about(c), related, here, tabs, session }))
  })
}
