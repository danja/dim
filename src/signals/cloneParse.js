/**
 * Reading git's and the repository's own files, pure: the branch line of
 * `git status --porcelain=v1 --branch`, the last commit, and the open items
 * in TODO.md and INBOX.md.
 */

const MAX_ITEMS = 30
const MAX_ITEM_CHARS = 300

/**
 * `## main...origin/main [ahead 1, behind 2]` plus one line per changed
 * file → { branch, upstream, ahead, behind, uncommitted }. ahead and behind
 * are null without an upstream.
 */
export function parseStatus (output) {
  const lines = String(output ?? '').split('\n').filter(Boolean)
  const head = (lines[0] ?? '').startsWith('## ') ? lines.shift().slice(3) : ''
  const result = { branch: null, upstream: null, ahead: null, behind: null, uncommitted: lines.length }
  const fresh = head.match(/^No commits yet on (.+)$/)
  if (fresh) return { ...result, branch: fresh[1] }
  if (/^HEAD \(no branch\)/.test(head)) return result
  const m = head.match(/^(.+?)(?:\.\.\.(\S+))?(?: \[(.+)\])?$/)
  if (!m) return result
  result.branch = m[1]
  if (m[2] && !/\bgone\b/.test(m[3] ?? '')) {
    result.upstream = m[2]
    result.ahead = Number(m[3]?.match(/ahead (\d+)/)?.[1] ?? 0)
    result.behind = Number(m[3]?.match(/behind (\d+)/)?.[1] ?? 0)
  }
  return result
}

/** `<ISO date>\t<subject>` → { at, message } or null (no commits). */
export function parseLastCommit (output) {
  const line = String(output ?? '').split('\n')[0]
  const tab = line.indexOf('\t')
  if (tab < 1) return null
  return { at: line.slice(0, tab), message: line.slice(tab + 1).trim().slice(0, MAX_ITEM_CHARS) }
}

const clip = s => s.trim().slice(0, MAX_ITEM_CHARS)

/** Unticked checkboxes (`- [ ] …`) in a TODO.md. */
export function todoItems (markdown) {
  return [...String(markdown ?? '').matchAll(/^\s*[-*+]\s+\[ \]\s+(.+)$/gm)].map(m => clip(m[1])).filter(Boolean).slice(0, MAX_ITEMS)
}

/** List items in an INBOX.md that aren't ticked off. */
export function inboxItems (markdown) {
  return [...String(markdown ?? '').matchAll(/^\s*[-*+]\s+(?!\[[xX]\])(?:\[ \]\s+)?(.+)$/gm)].map(m => clip(m[1])).filter(Boolean).slice(0, MAX_ITEMS)
}
