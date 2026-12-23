import { esc } from '../../common/http/respond.js'
import { formFields } from '../../common/http/write.js'
import { page, taskPath, titleHtml } from './common.js'

/** Open TODO.md items of active projects, to add as tasks or wave away. */

export const TODO_PATH = '/farelo/suggested/tasks'

function item (i, session) {
  const button = (decision, text) => `<button name="decision" value="${decision}">${text}</button>`
  const form = session?.user
    ? `<form class="inline-buttons" method="post" action="${TODO_PATH}">${formFields(session, '')}<input type="hidden" name="suggestion" value="${esc(i.iri)}">${i.status === 'proposed' ? `${button('accepted', 'Add as a task')}${button('rejected', 'Not here')}` : button('proposed', 'Undo')}</form>`
    : ''
  return `<li class="why"><p><strong>${esc(i.title)}</strong></p>${i.text === i.title ? '' : `<p>${esc(i.text)}</p>`}${form}</li>`
}

export function renderTodo ({ groups, tabs, session }) {
  const list = items => `<ol class="whys">${items.map(i => item(i, session)).join('')}</ol>`
  const section = ({ project, clone, items }) => {
    const open = items.filter(i => i.status === 'proposed')
    const wrong = items.filter(i => i.status === 'rejected')
    return `<details><summary>${titleHtml(project)} (${open.length})</summary>
<p class="meta"><a href="${taskPath(project)}">The project</a> · scanned ${esc(String(clone.scannedAt).slice(0, 10))}</p>
${open.length ? list(open) : '<p class="muted">Nothing left to look at.</p>'}
${wrong.length ? `<details><summary>Not here (${wrong.length})</summary>${list(wrong)}</details>` : ''}
</details>`
  }
  const body = `<nav class="crumbs" aria-label="Breadcrumbs"><a href="/farelo/">Tasks</a> › <a href="/farelo/suggested">Suggested links</a></nav>
<h1>Tasks from TODO files</h1>
<p>Open items in the <code>TODO.md</code> of each active project’s clone, up to 30 from each. Add the ones worth weighing up in <a href="/farelo/next">What next?</a>; the rest stay in their files, which are never changed.</p>
${groups.length ? groups.map(section).join('\n') : '<p class="muted">Nothing to look at. <code>bin/clones.js</code> scans for more.</p>'}`
  return page({ title: 'Tasks from TODO files', body, tabs, session })
}
