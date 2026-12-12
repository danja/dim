/** Repository URLs, as projects and clone scans both record them. */

/**
 * A repository as a web URL: git@github.com:o/n.git and
 * https://github.com/o/n.git → https://github.com/o/n. Any user name or
 * token in the URL (https://user:token@…) is dropped.
 */
export function webUrl (remote) {
  const s = String(remote ?? '').trim()
  if (!s) return null
  const scp = s.match(/^[\w.-]+@([\w.-]+):(.+?)(?:\.git)?\/?$/)
  if (scp) return `https://${scp[1]}/${scp[2]}`
  const url = s.match(/^(?:https?|ssh|git):\/\/(?:[^@/]+@)?([\w.-]+)(?::\d+)?\/(.+?)(?:\.git)?\/?$/)
  return url ? `https://${url[1]}/${url[2]}` : null
}

/** The owner (user or organisation) in a repository web URL: https://github.com/o/n → o. */
export function repoOwner (url) {
  const m = String(url ?? '').match(/^https?:\/\/[^/]+\/([^/]+)\//)
  return m ? m[1].toLowerCase() : null
}
