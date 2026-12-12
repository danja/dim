import fs from 'fs'
import path from 'path'
import crypto from 'crypto'

/**
 * A lost site's pages from the Wayback Machine, for the Archive: the HTML
 * pages it holds for a host (CDX API, status 200, newest capture of each
 * URL), each fetched as originally served (the `id_` form, without the
 * Wayback toolbar or rewritten links). Pages are kept in cacheDir, so a
 * re-run fetches only what it hasn't got.
 *
 * waybackPages(host, { cacheDir, fetch, skip, delayMs, log }) → [{ url, html }]
 */

const CDX = 'https://web.archive.org/cdx/search/cdx'
// Not worth fetching: logins, feeds, comment and share links, embeds, attachments.
const SKIP = /\/(tag|category|author)\/|\/(wp-login|wp-json|xmlrpc|feed|embed|trackback|comment-page-\d+)\b|[?&](replytocom|share|like_comment|preview)=|\/attachment\/|\.(jpe?g|png|gif|css|js|xml|pdf)$/i

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

/**
 * A request, again after a pause while the Wayback Machine says it's busy
 * (429, 503): its Retry-After, else 30 s, 60 s, 120 s. → the last response.
 */
export async function politely (request, { waits = [30000, 60000, 120000], log = () => {}, wait = sleep } = {}) {
  for (let i = 0; ; i++) {
    const res = await request()
    if (![429, 503].includes(res.status) || i >= waits.length) return res
    const after = Number(res.headers?.get?.('retry-after'))
    const ms = Number.isFinite(after) && after > 0 ? after * 1000 : waits[i]
    log(`busy (${res.status}), waiting ${Math.round(ms / 1000)} s`)
    await wait(ms)
  }
}

export async function captures (host, { fetch = globalThis.fetch, log = () => {} } = {}) {
  const query = new URLSearchParams({ url: `${host}/*`, output: 'json', fl: 'original,timestamp', collapse: 'urlkey' })
  query.append('filter', 'statuscode:200')
  query.append('filter', 'mimetype:text/html')
  const res = await politely(() => fetch(`${CDX}?${query}`), { log })
  if (!res.ok) throw new Error(`Wayback CDX ${res.status} for ${host}`)
  const rows = (await res.json()).slice(1)
  // collapse=urlkey keeps the first capture of each URL; http and https,
  // and with or without www, still count as different keys: keep one each.
  const byUrl = new Map()
  for (const [original, timestamp] of rows) {
    const key = original.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')
    if (!byUrl.has(key) || timestamp > byUrl.get(key).timestamp) byUrl.set(key, { url: original, timestamp })
  }
  return [...byUrl.values()]
}

export async function waybackPages (host, { cacheDir, fetch = globalThis.fetch, skip = SKIP, delayMs = 4000, log = () => {} } = {}) {
  if (!cacheDir) throw new Error('waybackPages needs cacheDir')
  fs.mkdirSync(cacheDir, { recursive: true })
  const wanted = (await captures(host, { fetch, log })).filter(c => !skip.test(c.url))
  const pages = []
  let fetched = 0
  for (const [i, { url, timestamp }] of wanted.entries()) {
    const file = path.join(cacheDir, crypto.createHash('sha1').update(url).digest('hex').slice(0, 16) + '.html')
    if (!fs.existsSync(file)) {
      if (fetched++) await sleep(delayMs)
      const res = await politely(() => fetch(`https://web.archive.org/web/${timestamp}id_/${url}`), { log })
      if (!res.ok) { log(`${i + 1}/${wanted.length} ${res.status} ${url}`); continue }
      fs.writeFileSync(file, await res.text())
      log(`${i + 1}/${wanted.length} ${url}`)
    }
    pages.push({ url, html: fs.readFileSync(file, 'utf8') })
  }
  return pages
}

export default waybackPages
