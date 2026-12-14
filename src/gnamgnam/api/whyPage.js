import { esc } from '../../common/http/respond.js'
import { renderPage } from '../../common/ui/layout.js'
import { formFields } from '../../common/http/write.js'
import { BASE_PATH, bookmarkSlug } from './bookmarkData.js'

/**
 * "Why did I save this?" (docs/intent.md): the queue of suggested reasons
 * to accept or reject, and the section on a bookmark's own page.
 * labels: Map IRI → { label, href } for bookmarks, projects and evidence.
 */

export const WHY_PATH = `${BASE_PATH}/why`
export const KIND_LABELS = {
  forProject: 'for a project',
  toLearn: 'to learn',
  toTry: 'to try',
  toEvaluate: 'to evaluate',
  reference: 'reference',
  toCite: 'to cite',
  inspiration: 'inspiration',
  readLater: 'read later',
  personal: 'personal',
  record: 'a record',
  explain: 'to explain',
  thinkAloud: 'thinking aloud',
  announce: 'to announce',
  argue: 'to argue'
}

const linkTo = (iri, labels) => {
  const l = labels.get(iri)
  return l?.href ? `<a href="${esc(l.href)}">${esc(l.label)}</a>` : esc(l?.label ?? iri)
}

function source (i) {
  if (i.by.startsWith('rules')) return 'from the outline or tags'
  if (i.by.startsWith('writing:')) return `read from the post by a model (${esc(i.by.replace(/^writing:/, ''))})`
  return `suggested by a model (${esc(i.by.replace(/^model:/, ''))})`
}

/** One suggestion: the kind, project, reason and evidence, and its buttons. */
function suggestion (i, { labels, session, returnPath, showItem }) {
  const towards = i.towards ? ` → ${linkTo(i.towards, labels)}` : ''
  const evidence = [...i.evidence.map(e => linkTo(e, labels)), ...i.evidenceText.map(esc)].join('; ')
  const decided = i.status === 'proposed' ? '' : ` <span class="badge badge-${i.status === 'accepted' ? 'ok' : 'dead'}">${esc(i.status)}</span>`
  const button = (status, text) => `<button name="status" value="${status}">${text}</button>`
  const buttons = !session?.user
    ? ''
    : `<form class="inline-buttons" method="post" action="${WHY_PATH}">${formFields(session, returnPath)}<input type="hidden" name="interest" value="${esc(i.iri)}">${i.status === 'proposed' ? `${button('accepted', 'Right')}${button('rejected', 'Wrong')}` : button('proposed', 'Undo')}</form>`
  return `<li class="why">
${showItem ? `<p><strong>${linkTo(i.subject, labels)}</strong></p>` : ''}
<p><strong>${esc(KIND_LABELS[i.purpose] ?? i.purpose)}</strong>${towards}${decided} <small class="meta">${source(i)}, ${Math.round(i.confidence * 100)}%</small></p>
${i.reason ? `<p>${esc(i.reason)}</p>` : ''}
${evidence ? `<p class="meta">Based on: ${evidence}</p>` : ''}
${buttons}
</li>`
}

/** The section on a bookmark's page; '' when there's nothing. */
export function renderWhySection (interests, { labels, session, doc }) {
  if (!interests?.length) return ''
  const returnPath = `${BASE_PATH}/bookmark/${bookmarkSlug(doc.iri)}`
  return `<section aria-labelledby="why-h">
<h2 id="why-h">Why saved</h2>
<ul class="whys">${interests.map(i => suggestion(i, { labels, session, returnPath, showItem: false })).join('')}</ul>
</section>`
}

export function renderWhyQueue ({ queue, counts, labels, session, tabs, from, purpose, page, pageSize }) {
  const params = (over = {}) => {
    const p = new URLSearchParams(Object.entries({ from, purpose, page, ...over }).filter(([, v]) => v))
    return p.toString() ? `?${p}` : ''
  }
  const returnPath = `${WHY_PATH}${params()}`
  const choice = (name, value, text, current) => value === current
    ? `<strong aria-current="true">${esc(text)}</strong>`
    : `<a href="${WHY_PATH}${params({ [name]: value, page: null })}">${esc(text)}</a>`
  const pages = Math.max(1, Math.ceil(queue.total / pageSize))
  const nav = pages > 1
    ? `<p class="meta">Page ${page} of ${pages}${page > 1 ? ` · <a href="${WHY_PATH}${params({ page: page - 1 })}">previous</a>` : ''}${page < pages ? ` · <a href="${WHY_PATH}${params({ page: page + 1 })}">next</a>` : ''}</p>`
    : ''
  const all = session?.user && queue.items.length
    ? `<form method="post" action="${WHY_PATH}">${formFields(session, returnPath)}<input type="hidden" name="interests" value="${esc(queue.items.map(i => i.iri).join(' '))}"><button name="status" value="accepted">All ${queue.items.length} on this page are right</button></form>`
    : ''
  const body = `<p class="meta"><a href="${BASE_PATH}/">← Bookmarks</a></p>
<h1>Why did I save this?</h1>
<p>Reasons DIM worked out for ${counts.items.toLocaleString('en-GB')} bookmarks and posts: from the outline a bookmark was filed in, its tags, or a model reading its summary; and for your own posts, from the sentences in them that say why. Mark each right or wrong; what's right is kept as a fact about the bookmark, and used by Ask. ${counts.accepted} right, ${counts.rejected} wrong, ${queue.total.toLocaleString('en-GB')} to go${from || purpose ? ' in this view' : ''}.</p>
<p class="meta">From: ${choice('from', null, 'all', from)} · ${choice('from', 'rules', 'outline and tags', from)} · ${choice('from', 'model', 'model', from)} · ${choice('from', 'writing', 'your posts', from)}</p>
<p class="meta">Kind: ${choice('purpose', null, 'any', purpose)} · ${Object.entries(KIND_LABELS).map(([k, t]) => choice('purpose', k, t, purpose)).join(' · ')}</p>
${queue.items.length ? `<ol class="whys">${queue.items.map(i => suggestion(i, { labels, session, returnPath, showItem: true })).join('')}</ol>` : '<p class="muted">Nothing left to review here.</p>'}
${all}
${nav}`
  return renderPage({ title: 'Why did I save this?', tabs, active: 'gnamgnam', body, session })
}
