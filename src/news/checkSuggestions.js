import { NEWS_CONFIG } from '../../config/preferences.js'
import { readCapped } from '../common/http/fetch.js'
import { hostOf } from '../common/links/urls.js'
import { parseFeed } from './formats/feed.js'

/**
 * Read each feed waiting in the inbox once, to learn whether it works and
 * when it last had a post (bin/feed-check.js), so the live ones can be
 * listed first. Nothing is subscribed to, dismissed or kept of the posts.
 * Politely: sites in parallel, one request at a time per site with a pause.
 */

const ACCEPT = 'application/rss+xml, application/atom+xml, application/feed+json, application/xml;q=0.9, text/xml;q=0.9, */*;q=0.5'
const DAY = 86400000

/** Which list a suggestion belongs in: 'active', 'unchecked', 'quiet', 'undated' or 'failed'. */
export function suggestionState (s, { now, config = NEWS_CONFIG }) {
  if (!s.checked) return 'unchecked'
  if (s.error) return 'failed'
  if (!s.latest) return 'undated'
  return now.getTime() - Date.parse(s.latest) <= config.suggestActiveDays * DAY ? 'active' : 'quiet'
}

/** The newest post's date. Dates in the future (a day's grace for clocks) are mistakes or events, not posts. */
export function latestPost (items, now) {
  const limit = new Date(now.getTime() + DAY).toISOString()
  return items.map(i => i.published).filter(d => d && d <= limit).sort().at(-1) ?? null
}

async function checkFeed (url, { fetchImpl, config, now }) {
  try {
    const response = await fetchImpl(url, { headers: { 'User-Agent': config.userAgent, Accept: ACCEPT }, redirect: 'follow', signal: AbortSignal.timeout(config.requestTimeoutMs) })
    if (!response.ok) {
      await response.body?.cancel?.().catch(() => {})
      return { error: `HTTP ${response.status}` }
    }
    const { text } = await readCapped(response, config.maxBytes)
    return { latest: latestPost(parseFeed(text, { url: response.url || url }).items, now) }
  } catch (error) {
    return { error: String(error.cause?.code ?? error.message) }
  }
}

/** → totals by state. Feeds checked before are left out unless `recheck`. */
export async function checkSuggestions ({ inbox, fetchImpl = fetch, config = NEWS_CONFIG, limit = Infinity, recheck = false, sleep = ms => new Promise(resolve => setTimeout(resolve, ms)), now = () => new Date(), onPlan = null, onResult = null }) {
  const todo = (await inbox.list()).filter(s => recheck || !s.checked).slice(0, limit)
  const byHost = Map.groupBy(todo, s => hostOf(s.url))
  onPlan?.({ feeds: todo.length, sites: byHost.size })
  const queue = [...byHost.values()]
  const totals = { checked: 0, active: 0, quiet: 0, undated: 0, failed: 0 }
  const worker = async () => {
    for (let site = queue.shift(); site; site = queue.shift()) {
      for (const [i, s] of site.entries()) {
        if (i > 0) await sleep(config.perHostIntervalMs)
        await inbox.recordCheck(s, await checkFeed(s.url, { fetchImpl, config, now: now() }))
        const state = suggestionState(s, { now: now(), config })
        totals.checked++
        totals[state]++
        onResult?.(s, state, totals)
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(config.concurrency, queue.length) }, worker))
  return totals
}

export default checkSuggestions
