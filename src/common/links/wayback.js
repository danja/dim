/**
 * Links to sites that are gone. A domain that lapsed may now belong to
 * someone else (dannyayers.com redirects to an unrelated site), so a link to
 * it should go to the Internet Archive's copy instead. An Archive collection
 * marks its site gone with `wayback`: the date (YYYY, YYYY-MM or YYYY-MM-DD)
 * whose copy to show when a link has no date of its own. Pick one from
 * before the domain lapsed: the newest copy may be the new owner's page.
 */

const hostOf = url => {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return null
  }
}

/** The Wayback Machine's copy of url nearest stamp. */
export function waybackUrl (url, stamp) {
  return `https://web.archive.org/web/${String(stamp).replace(/\D/g, '')}/${url}`
}

/**
 * Where to send a link to url: unchanged, unless it's on a gone site (one
 * of `gone`: [{ site, wayback }]), then the archived copy, nearest `date`
 * if given (the post's own date), else the site's `wayback` date.
 */
export function linkFor (url, gone, date = null) {
  const host = hostOf(url)
  if (!host) return url
  const site = gone.find(g => g.wayback && hostOf(g.site) === host)
  return site ? waybackUrl(url, date || site.wayback) : url
}
