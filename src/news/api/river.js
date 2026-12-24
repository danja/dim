import { esc } from '../../common/http/respond.js'
import { formFields } from '../../common/http/write.js'
import { renderLinksPanel } from '../../common/ui/linksPanel.js'
import { newsPage, itemRow, flagForms, when, itemPath, feedPath } from './common.js'
import { renderRelated } from '../../common/ui/relatedPanel.js'

/** The river of items (with filters and paging) and one item's page. */

const VIEWS = [['unread', 'Unread'], ['foryou', 'For you'], ['starred', 'Starred'], ['all', 'All']]

export function riverQuery ({ view, feed, tag, before }) {
  const params = new URLSearchParams()
  if (view && view !== 'unread') params.set('view', view)
  if (feed) params.set('feed', feed)
  if (tag) params.set('tag', tag)
  if (before) params.set('before', before)
  const s = params.toString()
  return s ? `?${s}` : ''
}

function filters ({ query, feedList, tags, unread, forYou }) {
  const views = VIEWS.filter(([v]) => v !== 'foryou' || forYou).map(([v, label]) => {
    const current = (query.view ?? 'unread') === v ? ' aria-current="page"' : ''
    const count = v === 'unread' ? ` <span class="count">${unread}</span>` : ''
    return `<a href="/news/${riverQuery({ ...query, view: v, before: null })}"${current}>${label}${count}</a>`
  }).join('')
  const feedOptions = feedList.map(f => `<option value="${esc(f.slug)}"${query.feed === f.slug ? ' selected' : ''}>${esc(f.title)}</option>`).join('')
  const tagOptions = tags.map(t => `<option value="${esc(t)}"${query.tag === t ? ' selected' : ''}>${esc(t)}</option>`).join('')
  return `<nav class="views" aria-label="Which items">${views}</nav>
<form class="news-filter" method="get" action="/news/">
${query.view && query.view !== 'unread' ? `<input type="hidden" name="view" value="${esc(query.view)}">` : ''}
<label>Feed <select name="feed"><option value="">all feeds</option>${feedOptions}</select></label>
${tags.length ? `<label>Tag <select name="tag"><option value="">any</option>${tagOptions}</select></label>` : ''}
<button>Show</button>
</form>`
}

/** The list itself, shared by the river and a feed's page. */
export function renderItemList ({ items, more, feeds, query, session, returnPath, basePath = '/news/', bookmarked = null, counts = null }) {
  if (!items.length) {
    return `<p class="muted">${(query.view ?? 'unread') === 'unread' ? 'Nothing unread.' : 'No items.'}${feeds.size ? '' : ' Add feeds on the <a href="/news/admin">Manage feeds</a> page.'}</p>`
  }
  const markAll = session?.user && (query.view ?? 'unread') === 'unread'
    ? `<form class="mark-all" method="post" action="/news/items/flags">${formFields(session, returnPath)}<input type="hidden" name="ids" value="${esc(items.map(i => i.id).join(','))}"><input type="hidden" name="read" value="true"><button class="secondary">Mark these ${items.length} read</button></form>`
    : ''
  const last = items.at(-1)
  const older = more ? `<p><a class="button" href="${basePath}${riverQuery({ ...query, before: last.published ?? last.firstSeen })}">Older →</a></p>` : ''
  return `<ol class="river">${items.map(i => itemRow(i, { feeds, session, returnPath, bookmarked, counts })).join('\n')}</ol>
${markAll}
${older}`
}

/** After unsubscribing without the script: say so, and offer to go back. */
function undoNotice ({ title, url }, session) {
  if (session?.role !== 'owner') return ''
  return `<div class="undo" role="status"><p>Unsubscribed from ${esc(title || url)}.</p><form method="post" action="/news/feeds">${formFields(session, '/news/')}<input type="hidden" name="url" value="${esc(url)}"><button class="secondary">Undo</button></form></div>`
}

export function renderRiver ({ items, more, forYou = false, feeds, feedList, tags, unread, counts, found = 0, unsubscribed = null, query, polling, tabs, session, returnPath, bookmarked = null }) {
  const failing = feedList.filter(f => f.parked).length
  const totals = [String(feedList.length), failing ? `${failing} failing` : '', found ? `${found} found` : ''].filter(Boolean).join(', ')
  const body = `<div class="news-head"><h1>News</h1><a href="/news/admin">Manage feeds (${totals})</a></div>
${unsubscribed ? undoNotice(unsubscribed, session) : ''}
${polling ? '<p class="meta" role="status">Polling feeds in the background; reload in a minute.</p>' : ''}
${filters({ query, feedList, tags, unread, forYou })}
${query.view === 'foryou' ? '<p class="meta">Unread items closest to your own bookmarks, pages and tasks first (new items are scored as the related index syncs).</p>' : ''}
${renderItemList({ items, more, feeds, query, session, returnPath, bookmarked, counts })}`
  return newsPage({ title: 'News', body, tabs, session })
}

function saveForms ({ item, session, bookmark }) {
  const already = bookmark ? `<p class="meta">Already bookmarked: <a href="${esc(bookmark.href)}">${esc(bookmark.label)}</a></p>` : ''
  if (!session?.user) return already
  const path = itemPath(item)
  return `${already}<div class="item-actions save">
${item.link && !bookmark ? `<form method="post" action="${path}/bookmark">${formFields(session, path)}<button class="secondary">Save as bookmark</button></form>` : ''}
<form method="post" action="${path}/task">${formFields(session, '')}<button class="secondary">Make a task</button></form>
</div>`
}

function paragraphs (text) {
  return String(text ?? '').split(/\n{2,}/).map(p => p.trim()).filter(Boolean).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('\n')
}

export function renderItemPage ({ item, feed, text, links, related = null, bookmark = null, tabs, session }) {
  const path = itemPath(item)
  const linksHtml = renderLinksPanel(links, { subject: item.iri, session, returnPath: path })
  const body = `<nav class="crumbs" aria-label="Breadcrumbs"><a href="/news/">News</a>${feed ? ` <span aria-hidden="true">›</span> <a href="${feedPath(feed)}">${esc(feed.title)}</a>` : ''}</nav>
<h1>${esc(item.title)}</h1>
<p class="meta">${[when(item.published ?? item.firstSeen), item.author ? esc(item.author) : '', item.categories.length ? esc(item.categories.join(', ')) : ''].filter(Boolean).join(' · ')}</p>
${item.link ? `<p><a class="button" href="${esc(item.link)}" rel="noopener noreferrer" data-read-id="${esc(item.id)}">Read the original</a></p>` : ''}
${flagForms(item, { session, returnPath: path })}
<div class="item-text">${paragraphs(text ?? item.snippet) || '<p class="muted">The feed gave no text for this item.</p>'}</div>
${saveForms({ item, session, bookmark })}
${renderRelated(related)}
${linksHtml}
<p class="foot meta">first seen ${when(item.firstSeen)} · <a href="${path}.json">JSON</a></p>`
  return newsPage({ title: item.title, body, tabs, session })
}
