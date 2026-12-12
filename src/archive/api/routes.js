import { send, sendHtml, sendText } from '../../common/http/respond.js'
import { negotiate } from '../../common/http/negotiate.js'
import { relatedFor } from '../../common/related/relatedFor.js'
import { renderIndex, renderPost } from './pages.js'

/** Archive routes, mounted at /archive: read only, public like other reads. */

const brief = ({ body, ...p }) => p

export function registerRoutes (router, { blog, tabs, services, registry }) {
  const about = { label: blog.label, site: blog.site }

  router.get(/^\/archive\/?(\.json)?$/, async ({ request, response, match, session }) => {
    const posts = await blog.posts()
    if (negotiate(match[1], request.headers.accept) !== 'html') return send(response, 200, { ...about, error: blog.error, posts: posts.map(brief) })
    return sendHtml(response, 200, renderIndex({ posts, ...about, error: blog.error, tabs, session }))
  })

  router.get(/^\/archive\/blog\/([A-Za-z0-9._~%/-]+?)(\.json|\.md)?$/, async ({ request, response, match, session }) => {
    let path
    try { path = decodeURIComponent(match[1]) } catch { return send(response, 400, { error: 'Bad path' }) }
    const post = await blog.byPath(path)
    if (!post) return send(response, 404, { error: 'No such post', path })
    if (match[2] === '.md') return sendText(response, 200, post.body, 'text/markdown; charset=utf-8')
    if (negotiate(match[2], request.headers.accept) !== 'html') return send(response, 200, post)
    const related = await relatedFor({ services, registry }, post.iri, `${post.title}\n\n${post.body}`)
    return sendHtml(response, 200, renderPost({ post, ...about, related, tabs, session }))
  })
}
