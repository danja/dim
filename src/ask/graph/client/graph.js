/* eslint-env browser */
// The public graph page: draws the embedded start graph, opens a node on
// click (node.json: its neighbours), shows it in the panel, and asks the
// public Ask about it. Without this script the page is a plain list.

import { createView } from './layout.js'
import { el, answerInto } from './answer.js'

const box = document.querySelector('#graph')
const panel = document.querySelector('#panel')
const list = document.querySelector('#list')
const raw = document.querySelector('#graph-data')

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
    const result = await answerInto(out, `Tell me about "${n.title}"`)
    button.disabled = false
    if (result) cite(result.sources, n.iri)
  }

  // An answer's sources: marked in the graph, and added to it (near `near`) if they aren't there yet.
  async function cite (sources, near = null) {
    const iris = sources.map(s => s.iri).filter(Boolean)
    for (const iri of iris.filter(i => !view.has(i))) {
      const response = await fetch(`node.json?iri=${encodeURIComponent(iri)}`, { headers: { Accept: 'application/json' } }).catch(() => null)
      if (!response?.ok) continue
      const part = await response.json()
      view.add([part.node], part.edges.filter(e => view.has(e.to)), near)
      listItem(part.node)
    }
    view.mark(iris)
  }

  view.add(graph.nodes, graph.edges)
  for (const n of graph.nodes.filter(x => x.seed)) listItem(n)
  setTimeout(() => view.fit(), 1500)

  // A search gets a written answer first, above the graph.
  const answer = document.querySelector('#answer')
  if (answer?.dataset.question) {
    const out = answer.querySelector('.answer')
    answerInto(out, answer.dataset.question).then(result => result && cite(result.sources))
  }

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
