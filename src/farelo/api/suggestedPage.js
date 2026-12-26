import { esc } from '../../common/http/respond.js'
import { formFields } from '../../common/http/write.js'
import { page, taskPath, titleHtml } from './common.js'

/** Suggested links, to mark right, back to front, or wrong (docs/goals.md). */

export const SUGGESTED_PATH = '/farelo/suggested'
const VERBS = { dependsOn: 'waits on', helps: 'helps' }

function item (s, { session, projects }) {
  const project = projects.get(s.from.project)
  const button = (decision, text) => `<button name="decision" value="${decision}">${text}</button>`
  const buttons = !session?.user
    ? ''
    : `<form class="inline-buttons" method="post" action="${SUGGESTED_PATH}">${formFields(session, '')}<input type="hidden" name="suggestion" value="${esc(s.iri)}">${s.status === 'proposed' ? `${button('accepted', 'Right')}${button('reversed', 'Other way round')}${button('rejected', 'Wrong')}` : button('proposed', 'Undo')}</form>`
  return `<li class="why">
<p><a href="${taskPath(s.from)}">${titleHtml(s.from)}</a> <strong>${VERBS[s.kind]}</strong> <a href="${taskPath(s.to)}">${titleHtml(s.to)}</a></p>
${s.reason ? `<p>${esc(s.reason)}</p>` : ''}
<p class="meta">${project ? `${esc(project.title)} · ` : ''}${Math.round(s.confidence * 100)}% sure</p>
${buttons}
</li>`
}

export function renderSuggested ({ suggestions, tasks, todo = false, tabs, session }) {
  const projects = new Map(tasks.filter(t => t.isProject).map(t => [t.iri, t]))
  const open = suggestions.filter(s => s.status === 'proposed')
  const wrong = suggestions.filter(s => s.status === 'rejected')
  const list = items => `<ol class="whys">${items.map(s => item(s, { session, projects })).join('')}</ol>`
  const body = `<nav class="crumbs" aria-label="Breadcrumbs"><a href="/farelo/">Tasks</a> › <a href="/farelo/next">What next?</a></nav>
<h1>Suggested links</h1>
<p>What a local model thinks waits on, or helps, what. Nothing counts until you say it’s right: then a task waits on the other, or a project is added under the one it helps in <a href="/trestle/outline/goals">Goals</a>.</p>
${todo ? '<p><a href="/farelo/suggested/tasks">Tasks from TODO files</a></p>' : ''}
${open.length ? list(open) : '<p class="muted">Nothing to look at. <code>bin/suggest-links.js</code> looks for more.</p>'}
${wrong.length ? `<details><summary>Marked wrong (${wrong.length})</summary>${list(wrong)}</details>` : ''}`
  return page({ title: 'Suggested links', body, tabs, session })
}
