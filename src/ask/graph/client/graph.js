/* eslint-env browser */
// The public graph page: draws the embedded start graph, opens a node on
// click (node.json: its neighbours), shows it in the panel, and asks the
// public Ask about it. Without this script the page is a plain list.

import { createView } from './layout.js'

const box = document.querySelector('#graph')
const panel = document.querySelector('#panel')
const list = document.querySelector('#list')
const raw = document.querySelector('#graph-data')

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children.filter(c => c != null))
  return node
}

function start () {
  const graph = JSON.parse(raw.textContent)
  if (!graph.nodes.length) return
  box.hidden = false
  const view = createView(document.querySelector('#canvas'), { onSelect: show })
  const inList = new Set()

  // The list stays the keyboard and screen-reader way in: each item can open its node.
  const listItem = n => {
    if (inList.has(n.iri)) return
    inList.add(n.iri)
    let li = [...list.children].find(x => x.dataset.iri === n.iri)
    if (!li) {
      li = el('li', {}, el('a', { href: n.url, textContent: n.title }), ' ', el('span', { className: 'meta', textContent: [n.collection?.label, n.date].filter(Boolean).join(' · ') }))
      li.dataset.iri = n.iri
      list.append(li)
    }
    li.append(' ', el('button', { type: 'button', className: 'open', textContent: 'Open in graph', onclick: () => view.select(n.iri) }))
  }

  async function expand (n) {
    if (n.expanded || n.loading) return
    n.loading = true
    try {
      const response = await fetch(`node.json?iri=${encodeURIComponent(n.iri)}`, { headers: { Accept: 'application/json' } })
      if (!response.ok) throw new Error(response.status === 429 ? 'Slow down a little: too many clicks a minute.' : `HTTP ${response.status}`)
      const part = await response.json()
      view.add(part.nodes, part.edges, n.iri)
      n.expanded = true
      for (const m of part.nodes) listItem(m)
      if (n === current) panel.querySelector('.finding')?.remove()
    } catch (error) {
      note(error.message)
    } finally {
      n.loading = false
    }
  }

  let current = null
  function note (text) {
    panel.querySelector('.problem')?.remove()
    panel.append(el('p', { className: 'problem', role: 'alert', textContent: text }))
  }

  function show (n, fromTap = false) {
    current = n
    panel.hidden = false
    const meta = [n.collection?.label, n.date].filter(Boolean).join(' · ')
    const answer = el('div', { className: 'answer' })
    const askButton = el('button', { type: 'button', textContent: 'Ask about this' })
    askButton.onclick = () => ask(n, answer, askButton)
    panel.replaceChildren(
      el('h2', { textContent: n.title }),
      meta ? el('p', { className: 'meta', textContent: meta }) : null,
      n.snippet ? el('p', { className: 'snippet', textContent: `${n.snippet}…` }) : null,
      el('p', { className: 'actions' }, el('a', { href: n.url, textContent: 'Read it' }), ' ', askButton, ' ', el('button', { type: 'button', className: 'quiet', textContent: 'Close', onclick: () => { panel.hidden = true } })),
      n.expanded ? null : el('p', { className: 'meta finding', textContent: 'Finding its neighbours…' }),
      answer
    )
    // On a phone the panel is below the graph: bring it into view after a tap.
    if (fromTap && window.innerWidth < 700) panel.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    expand(n)
  }

  async function ask (n, out, button) {
    button.disabled = true
    out.replaceChildren(el('p', { className: 'meta', textContent: 'Thinking… (up to a minute or two)' }))
    try {
      const response = await fetch('../', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ q: `Tell me about "${n.title}"` })
      })
      const type = response.headers.get('content-type') ?? ''
      if (!type.includes('json')) throw new Error(response.status === 429 ? 'Too many questions a minute: try again shortly.' : 'The answering machine is asleep at the moment.')
      const result = await response.json()
      if (result.error) throw new Error(result.error)
      // Plain text, paragraph by paragraph: never the answer as HTML.
      out.replaceChildren(...result.answer.split(/\n{2,}/).map(p => el('p', { textContent: p.replace(/[*_#`]/g, '') })))
      if (result.sources.length) {
        out.append(el('p', { className: 'meta', textContent: 'From:' }), el('ol', {}, ...result.sources.map(s => el('li', {}, el('a', { href: s.url, textContent: s.title })))))
      }
    } catch (error) {
      out.replaceChildren(el('p', { className: 'problem', textContent: error.message }))
    } finally {
      button.disabled = false
    }
  }

  view.add(graph.nodes, graph.edges)
  for (const n of graph.nodes.filter(x => x.seed)) listItem(n)
  setTimeout(() => view.fit(), 1500)

  for (const input of box.querySelectorAll('input[name="kind"]')) input.addEventListener('change', () => view.setKind(input.value, input.checked))
  for (const button of box.querySelectorAll('[data-zoom]')) {
    button.addEventListener('click', () => {
      const z = button.dataset.zoom
      if (z === 'fit') view.fit()
      else view.zoom(z === 'in' ? 1.25 : 0.8)
    })
  }
}

if (box && raw) start()
