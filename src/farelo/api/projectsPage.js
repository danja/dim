import { esc } from '../../common/http/respond.js'
import { formFields } from '../../common/http/write.js'
import { PROJECT_STATE_LABELS, KINDS } from '../projects/rules.js'
import { page, taskPath, titleHtml } from './common.js'
import { ago, cloneFlags, renderClone, renderDetails, detailsForm } from './projectParts.js'

/** /farelo/projects (every project by status) and /farelo/projects/review (one at a time). */

function card (e) {
  const flags = cloneFlags(e.clone)
  const facts = [
    e.details.kind,
    e.total ? `${e.done} of ${e.total} tasks done` : 'no tasks',
    `last activity ${ago(e.idleDays)}`
  ].filter(Boolean)
  const marks = [
    e.review.due ? '<span class="badge badge-blocked">review due</span>' : '',
    e.quiet ? '<span class="badge">quiet</span>' : ''
  ].join(' ')
  return `<li class="card">
<h2><a href="${taskPath(e.project)}">${titleHtml(e.project)}</a> ${marks}</h2>
${e.details.goal ? `<p>${esc(e.details.goal)}</p>` : ''}
<p class="meta">${esc(facts.join(' · '))}</p>
${flags.length ? `<p class="meta">${esc(flags.join(' · '))}</p>` : ''}
</li>`
}

function cloneItem (c, session) {
  return `<li class="card">
<h2>${esc(c.name)}</h2>
<p class="meta">${esc([c.lastCommitAt ? `last commit ${c.lastCommitAt.slice(0, 10)}` : 'no commits', ...cloneFlags(c)].join(' · '))}</p>
${session?.user
    ? `<form class="inline-buttons" method="post" action="/farelo/projects">${formFields(session, '')}
<input type="hidden" name="title" value="${esc(c.name)}"><input type="hidden" name="kind" value="software">
<input type="hidden" name="clonePath" value="${esc(c.path)}">${c.repository ? `<input type="hidden" name="repository" value="${esc(c.repository)}">` : ''}
<button>Make a project</button></form>`
    : ''}
</li>`
}

function unclaimedList (clones, others, session) {
  const mine = clones.length
    ? `<h2 id="unclaimed">Clones with no project</h2>
<p class="muted">Found by <code>bin/clones.js</code>. Make one a project to see it here and in reviews.</p>
<ul class="results">${clones.map(c => cloneItem(c, session)).join('')}</ul>`
    : ''
  const theirs = others.length
    ? `<details id="others"><summary>Other people's code (${others.length})</summary>
<p class="muted">Clones whose repository owner isn't one of yours (<code>PROJECT_CONFIG.owners</code>).</p>
<ul class="results">${others.map(c => cloneItem(c, session)).join('')}</ul></details>`
    : ''
  return mine + theirs
}

function newProjectForm (session) {
  if (!session?.user) return ''
  return `<details><summary>New project</summary>
<form class="edit" method="post" action="/farelo/projects">${formFields(session, '')}
<label for="np-title">Title</label><input type="text" id="np-title" name="title" required>
<label for="np-kind">Kind</label><select id="np-kind" name="kind">${KINDS.map(k => `<option value="${k}">${k}</option>`).join('')}</select>
<label for="np-goal">Current goal or milestone</label><input type="text" id="np-goal" name="goal" maxlength="500">
<button>Create</button>
</form></details>`
}

export function renderProjects ({ overview, scanned, tabs, session }) {
  const { groups, due, unclaimed, others } = overview
  const body = `<nav class="crumbs" aria-label="Breadcrumbs"><a href="/farelo/">Tasks</a></nav>
<h1>Projects</h1>
<p>${due.length ? `<a href="/farelo/projects/review">Review ${due.length} project${due.length === 1 ? '' : 's'} due</a>` : 'No reviews due.'}${scanned ? ` <span class="meta">· clones scanned ${esc(scanned.slice(0, 16).replace('T', ' '))}</span>` : ''}</p>
${newProjectForm(session)}
${groups.length
    ? groups.map(([state, entries]) => `<h2>${esc(PROJECT_STATE_LABELS[state])} (${entries.length})</h2><ul class="results">${entries.map(card).join('')}</ul>`).join('\n')
    : '<p class="muted">No projects yet. Mark a task as a project, make one above, or from a clone below.</p>'}
${unclaimedList(unclaimed, others, session)}`
  return page({ title: 'Projects', body, tabs, session })
}

export function renderReview ({ entry, remaining, skipped, tabs, session }) {
  if (!entry) {
    const body = `<nav class="crumbs" aria-label="Breadcrumbs"><a href="/farelo/projects">Projects</a></nav>
<h1>Review</h1><p>${skipped.length ? 'Nothing else is due; the ones you skipped wait for next time.' : 'Nothing is due a review.'}</p>`
    return page({ title: 'Review', body, tabs, session })
  }
  const { project, details } = entry
  const skipHref = `/farelo/projects/review?skip=${encodeURIComponent([...skipped, project.id].join(','))}`
  const body = `<nav class="crumbs" aria-label="Breadcrumbs"><a href="/farelo/projects">Projects</a></nav>
<h1>Review: <a href="${taskPath(project)}">${titleHtml(project)}</a></h1>
<p class="meta">${remaining} due, this one included · ${entry.total ? `${entry.done} of ${entry.total} tasks done` : 'no tasks'} · last activity ${ago(entry.idleDays)}</p>
<p class="muted">Still worth doing? Is the goal right? Anything stuck, or waiting on someone? Change what needs changing, then mark it reviewed.</p>
${renderDetails(entry)}
${renderClone(entry.clone)}
${detailsForm(project, details, { session, action: `${taskPath(project)}/reviewed`, button: 'Reviewed', returnPath: '', id: 'rv' })}
<p><a href="${esc(skipHref)}">Skip for now</a></p>`
  return page({ title: `Review: ${project.title}`, body, tabs, session })
}
