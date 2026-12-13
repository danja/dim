import { decodeEntities, htmlToMarkdown } from '../htmlToMarkdown.js'

/**
 * A blog hosted on WordPress.com, read from its public REST API
 * (public-api.wordpress.com/rest/v1.1/sites/<host>/posts): posts and
 * pages with their dates, categories and tags, no scraping. Only for
 * public blogs; the API needs no key for them.
 */

const API = 'https://public-api.wordpress.com/rest/v1.1/sites/'
const FIELDS = 'ID,title,date,modified,URL,content,categories,tags,type,status'

// Same form as the HTML loader's (wordpress.js): https, no trailing slash.
const bare = url => String(url).replace(/^https?:\/\//, 'https://').replace(/[?#].*$/, '').replace(/\/+$/, '')
const names = group => Object.values(group ?? {}).map(g => decodeEntities(String(g.name ?? ''))).filter(n => n && !/^uncategori[sz]ed$/i.test(n))

/** One API post → an Archive post, or null for a draft or an empty one. */
export function fromApiPost (p) {
  if (p.status && p.status !== 'publish') return null
  const title = decodeEntities(String(p.title ?? '')).trim() || '(untitled)'
  let body = htmlToMarkdown(String(p.content ?? '')).trim()
  if (!body) return null
  const categories = names(p.categories)
  const tags = names(p.tags)
  const meta = [categories.length && `Categories: ${categories.join(', ')}`, tags.length && `Tags: ${tags.join(', ')}`].filter(Boolean)
  if (meta.length) body += `\n\n*${meta.join('. ')}*`
  const iso = d => d && !Number.isNaN(Date.parse(d)) ? new Date(d).toISOString() : null
  return { iri: bare(p.URL), title, created: iso(p.date), modified: iso(p.modified), body }
}

/** Every published post and page of a WordPress.com blog, newest first. */
export async function wordpressComPosts (host, { fetch: fetchFn = fetch, log = () => {} } = {}) {
  const posts = []
  for (const type of ['post', 'page']) {
    const before = posts.length
    for (let page = 1; page < 100; page++) {
      const url = `${API}${encodeURIComponent(host)}/posts/?type=${type}&number=100&page=${page}&fields=${FIELDS}`
      const response = await fetchFn(url, { headers: { Accept: 'application/json' } })
      if (!response.ok) throw new Error(`${host}: HTTP ${response.status} from the WordPress.com API`)
      const data = await response.json()
      const batch = data.posts ?? []
      posts.push(...batch.map(fromApiPost).filter(Boolean))
      log(`${type}s: ${posts.length - before} of ${data.found ?? '?'}`)
      if (batch.length < 100) break
    }
  }
  return posts.sort((a, b) => (b.created ?? '').localeCompare(a.created ?? ''))
}

export default wordpressComPosts
