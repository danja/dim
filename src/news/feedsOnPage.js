import { NEWS_CONFIG } from '../../config/preferences.js'
import { discoverFeeds } from './formats/discover.js'
import { decodeEntities } from '../common/text/html.js'
import { hostOf } from '../common/links/urls.js'

/**
 * The feeds a bookmarked page offers, worth suggesting: its own feeds, not
 * comment feeds or WordPress's API links (typed as JSON, but not feeds), and
 * none from hosts whose every page has one of no general
 * interest (GitHub's per-repository commit feeds). → [{ url, title }]
 */

const COMMENTS = /\bcomments?\b/i

function isCommentFeed ({ url, title }) {
  const { pathname, search } = new URL(url)
  return COMMENTS.test(title ?? '') || /\/comments?(\/|$)|[?&]comments?=/i.test(pathname + search)
}

/** oEmbed cards and the REST API's copy of the page itself. */
const isApiLink = ({ url }) => /\/oembed\/|\/wp-json\/|[?&]rest_route=/i.test(url)

/** One post's own feed holds its comments, whatever the language of its title. */
function isPostFeed ({ url }, pageUrl) {
  const post = new URL(pageUrl).pathname.replace(/\/+$/, '')
  return post !== '' && `${new URL(url).pathname}/`.startsWith(`${post}/feed/`)
}

/** WordPress offers each feed twice: /feed/ and the same as Atom, /feed/atom/. */
const isAtomTwin = ({ url }, feeds) => /\/feed\/atom\/?$/.test(url) && feeds.some(g => g.url.replace(/\/$/, '') === url.replace(/\/atom\/?$/, ''))

export function feedsOnPage (html, pageUrl, { skipHosts = NEWS_CONFIG.discoverSkipHosts, max = NEWS_CONFIG.discoverMaxPerPage } = {}) {
  const host = hostOf(pageUrl)
  if (!host || skipHosts.some(h => host === h || host.endsWith(`.${h}`))) return []
  const feeds = discoverFeeds(html, pageUrl).filter(f => !isCommentFeed(f) && !isApiLink(f))
  // Only where there is another: a section's page (/blog) may have just the one.
  const site = feeds.filter(f => !isPostFeed(f, pageUrl))
  return (site.length ? site : feeds)
    .filter((f, i, all) => !isAtomTwin(f, all))
    .slice(0, max)
    .map(f => ({ url: f.url, title: decodeEntities(f.title ?? '').trim() || null }))
}

/** Is this content type a web page? (Unknown counts: many servers don't say.) */
export function isHtml (contentType) {
  return !contentType || /html/i.test(contentType)
}

export default feedsOnPage
