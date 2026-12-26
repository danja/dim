import { esc } from '../../common/http/respond.js'
import { suggestionState } from '../checkSuggestions.js'
import { when } from './common.js'

/**
 * The feed inbox on Manage feeds: feeds found on bookmarked pages, waiting
 * to be subscribed to or dismissed. Those with recent posts come first;
 * quiet, undated and failing ones are folded away below.
 */

const GROUPS = [
  { state: 'active', heading: 'Posted in the last year' },
  { state: 'unchecked', heading: 'Not checked yet' },
  { state: 'quiet', heading: 'Nothing for over a year', folded: true },
  { state: 'undated', heading: 'No dates to go by', folded: true },
  { state: 'failed', heading: 'Could not be read', folded: true }
]

function suggestionLine (s, { canEdit, group }) {
  const label = s.title || s.url
  const found = s.source
    ? `found on <a href="${esc(s.source.href)}">${esc(s.source.label)}</a>`
    : s.foundOn ? `found on <a href="${esc(s.foundOn)}" rel="noopener noreferrer">${esc(s.foundOn)}</a>` : ''
  const more = s.sources.length > 1 ? ` and ${s.sources.length - 1} more` : ''
  const news = s.error ? esc(s.error) : s.latest ? `last post ${when(s.latest)}` : ''
  const head = `${canEdit ? `<input type="checkbox" name="suggestions" value="${esc(s.id)}" data-group="${group}" aria-label="Tick ${esc(label)}"> ` : ''}<a href="${esc(s.url)}" rel="noopener noreferrer">${esc(label)}</a>`
  return `<li class="feed-row"><h4>${head}</h4><p class="meta">${[news, s.title ? esc(s.url) : '', found + more].filter(Boolean).join(' · ')}</p></li>`
}

function groupBlock ({ state, heading, folded = false }, suggestions, { canEdit }) {
  if (!suggestions.length) return ''
  const group = `inbox-${state}`
  const title = `${heading} (${suggestions.length})`
  const sorted = [...suggestions].sort((a, b) => String(b.latest ?? '').localeCompare(String(a.latest ?? '')))
  const selectAll = canEdit && suggestions.length > 1 ? `<label class="select-all" hidden><input type="checkbox" data-select-all="${group}"> Select all</label>` : ''
  const list = `${selectAll}<ul class="feeds">${sorted.map(s => suggestionLine(s, { canEdit, group })).join('')}</ul>`
  return folded
    ? `<details class="admin-add"><summary><h3>${title}</h3></summary>${list}</details>`
    : `<h3>${title}</h3>${list}`
}

export function inboxSection (suggestions, { canEdit, now }) {
  if (!suggestions?.length) return ''
  const byState = Map.groupBy(suggestions, s => suggestionState(s, { now }))
  const buttons = canEdit ? '<div class="item-actions"><button name="action" value="subscribe">Subscribe to ticked</button><button name="action" value="dismiss" class="secondary">Dismiss ticked</button></div>' : ''
  return `<section aria-labelledby="inbox-heading">
<h2 id="inbox-heading">Found on your bookmarks (${suggestions.length})</h2>
<p class="meta">Feeds offered by pages you bookmarked. Subscribing reads them straight away; a dismissed one isn't suggested again. The buttons act on every ticked feed, in all the lists below.</p>
${buttons}
${GROUPS.map(g => groupBlock(g, byState.get(g.state) ?? [], { canEdit })).join('\n')}
</section>`
}
