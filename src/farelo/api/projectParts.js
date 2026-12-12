import { esc } from '../../common/http/respond.js'
import { formFields } from '../../common/http/write.js'
import { KINDS, PROJECT_STATES, PROJECT_STATE_LABELS, reviewCadence } from '../projects/rules.js'

/** Pieces of the projects pages and the project hub: details, clone state, forms. */

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
const opt = (value, label, selected) => `<option value="${esc(value)}"${selected ? ' selected' : ''}>${esc(label)}</option>`

export function ago (days) {
  if (days == null) return 'no activity yet'
  return days === 0 ? 'today' : `${plural(days, 'day')} ago`
}

/** The clone's state as short phrases, most pressing first. */
export function cloneFlags (clone) {
  if (!clone) return []
  const flags = []
  if (clone.ahead) flags.push(`${plural(clone.ahead, 'commit')} not pushed`)
  if (clone.uncommitted) flags.push(`${plural(clone.uncommitted, 'file')} changed`)
  if (clone.behind) flags.push(`${clone.behind} behind`)
  if (clone.ahead == null && clone.lastCommitAt) flags.push('no upstream')
  if (clone.todo.length) flags.push(`${clone.todo.length} in TODO.md`)
  if (clone.inbox.length) flags.push(`${clone.inbox.length} in INBOX.md`)
  return flags
}

/** The clone in full, for a project page or a review. */
export function renderClone (clone) {
  if (!clone) return ''
  const list = (title, items) => items.length ? `<h3>${title}</h3><ul>${items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>` : ''
  return `<h3>Local clone</h3>
<dl class="facts">
<dt>Folder</dt><dd><code>${esc(clone.path)}</code>${clone.branch ? ` on <code>${esc(clone.branch)}</code>` : ''}</dd>
${clone.lastCommitAt ? `<dt>Last commit</dt><dd>${esc(clone.lastCommitAt.slice(0, 10))}: ${esc(clone.lastCommitMessage ?? '')}</dd>` : ''}
<dt>State</dt><dd>${esc(cloneFlags(clone).join(' · ') || 'clean and pushed')}</dd>
<dt>Scanned</dt><dd>${esc(String(clone.scannedAt).slice(0, 16).replace('T', ' '))}</dd>
</dl>
${list('Open in TODO.md', clone.todo)}${list('In INBOX.md', clone.inbox)}`
}

/** Kind, status, goal, why, repository and the review rhythm. */
export function renderDetails (entry) {
  const { details: d, review } = entry
  const every = reviewCadence(d)
  const row = (label, html) => html ? `<dt>${label}</dt><dd>${html}</dd>` : ''
  return `<dl class="facts">
${row('Status', esc(PROJECT_STATE_LABELS[entry.state]))}
${row('Kind', esc(d.kind ?? ''))}
${row('Goal', esc(d.goal ?? ''))}
${row('Why', esc(d.why ?? ''))}
${row('Repository', d.repository ? `<a href="${esc(d.repository)}">${esc(d.repository.replace(/^https:\/\//, ''))}</a>` : '')}
${row('Review', every == null ? 'not reviewed while done' : `every ${plural(every, 'day')}${d.reviewEvery == null ? ' (the default)' : ''}; ${d.reviewedAt ? `last ${esc(d.reviewedAt.slice(0, 10))}, ` : 'never yet, '}${review.due ? '<strong>due now</strong>' : `next ${esc(review.dueOn)}`}`)}
</dl>`
}

/** The details form; action: where it posts, button: its label. */
export function detailsForm (project, details, { session, action, button, returnPath, id = 'p' }) {
  if (!session?.user) return ''
  return `<form class="edit" method="post" action="${esc(action)}">${formFields(session, returnPath)}
<label for="${id}-state">Status</label><select id="${id}-state" name="state">${PROJECT_STATES.map(s => opt(s, PROJECT_STATE_LABELS[s], (details.state ?? 'active') === s)).join('')}</select>
<label for="${id}-kind">Kind</label><select id="${id}-kind" name="kind">${opt('', '(not set)', !details.kind)}${KINDS.map(k => opt(k, k, details.kind === k)).join('')}</select>
<label for="${id}-goal">Current goal or milestone</label><input type="text" id="${id}-goal" name="goal" maxlength="500" value="${esc(details.goal ?? '')}">
<label for="${id}-why">Why it matters</label><textarea id="${id}-why" name="why" maxlength="2000">${esc(details.why ?? '')}</textarea>
<label for="${id}-every">Review every (days; empty for the default)</label><input type="number" id="${id}-every" name="reviewEvery" min="1" max="365" value="${esc(details.reviewEvery ?? '')}">
<label for="${id}-repo">Repository (software)</label><input type="url" id="${id}-repo" name="repository" value="${esc(details.repository ?? '')}" placeholder="https://github.com/owner/name">
<label for="${id}-clone">Local clone folder</label><input type="text" id="${id}-clone" name="clonePath" value="${esc(details.clonePath ?? '')}" placeholder="/home/you/github/name">
<button>${esc(button)}</button>
</form>`
}
