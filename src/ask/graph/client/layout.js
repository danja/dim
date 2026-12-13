/* eslint-env browser */
// The graph view: a small force layout drawn on a canvas, with pan, zoom
// (wheel, pinch, buttons), node dragging and tap to select. No library.

import { attachPointers } from './pointers.js'

const REPEL = 2400
const SPRING = 0.04
const LENGTH = 90
const GRAVITY = 0.012
const DAMPING = 0.6

export function createView (canvas, { onSelect }) {
  const ctx = canvas.getContext('2d')
  const nodes = new Map()
  const edges = []
  const kinds = new Set(['link', 'similar', 'topic'])
  const view = { scale: 1, x: 0, y: 0 }
  let selected = null
  let alpha = 1
  let running = false
  let colours = {}
  const collections = new Map() // collection id → palette index

  const css = name => getComputedStyle(canvas).getPropertyValue(name).trim()
  const readColours = () => {
    colours = { text: css('--text'), muted: css('--muted'), accent: css('--accent'), bg: css('--bg'), palette: [0, 1, 2, 3, 4, 5, 6, 7].map(i => css(`--c${i}`)) }
  }
  const colourOf = n => {
    const id = n.collection?.id ?? ''
    if (!collections.has(id)) collections.set(id, collections.size % 8)
    return colours.palette[collections.get(id)]
  }
  const visible = e => kinds.has(e.kind) && nodes.has(e.from) && nodes.has(e.to)

  function resize () {
    const ratio = window.devicePixelRatio || 1
    const { width, height } = canvas.getBoundingClientRect()
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    draw()
  }

  function tick () {
    const list = [...nodes.values()]
    for (let i = 0; i < list.length; i++) {
      const a = list[i]
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j]
        let dx = a.x - b.x
        let dy = a.y - b.y
        const d2 = Math.max(dx * dx + dy * dy, 25)
        const f = REPEL / d2 * alpha
        const d = Math.sqrt(d2)
        dx /= d; dy /= d
        a.vx += dx * f; a.vy += dy * f
        b.vx -= dx * f; b.vy -= dy * f
      }
    }
    for (const e of edges) {
      if (!visible(e)) continue
      const a = nodes.get(e.from)
      const b = nodes.get(e.to)
      const dx = b.x - a.x
      const dy = b.y - a.y
      const d = Math.sqrt(dx * dx + dy * dy) || 1
      const f = (d - LENGTH) * SPRING * alpha
      a.vx += dx / d * f; a.vy += dy / d * f
      b.vx -= dx / d * f; b.vy -= dy / d * f
    }
    for (const n of list) {
      if (n.fixed) { n.vx = n.vy = 0; continue }
      n.vx = (n.vx - n.x * GRAVITY * alpha) * DAMPING
      n.vy = (n.vy - n.y * GRAVITY * alpha) * DAMPING
      n.x += n.vx; n.y += n.vy
    }
    alpha *= 0.985
  }

  function loop () {
    tick()
    draw()
    if (alpha > 0.02) requestAnimationFrame(loop)
    else running = false
  }
  function heat (to = 1) {
    alpha = Math.max(alpha, to)
    if (!running) { running = true; requestAnimationFrame(loop) }
  }

  const toScreen = n => ({ x: n.x * view.scale + view.x + canvas.clientWidth / 2, y: n.y * view.scale + view.y + canvas.clientHeight / 2 })
  const toWorld = (sx, sy) => ({ x: (sx - canvas.clientWidth / 2 - view.x) / view.scale, y: (sy - canvas.clientHeight / 2 - view.y) / view.scale })
  const radius = n => (n.seed ? 9 : 7) + Math.min(n.degree ?? 0, 8)

  function draw () {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    ctx.clearRect(0, 0, w, h)
    for (const e of edges) {
      if (!visible(e)) continue
      const a = toScreen(nodes.get(e.from))
      const b = toScreen(nodes.get(e.to))
      ctx.beginPath()
      ctx.setLineDash(e.kind === 'similar' ? [6, 4] : e.kind === 'topic' ? [2, 4] : [])
      ctx.strokeStyle = e.kind === 'link' ? colours.accent : colours.muted
      ctx.lineWidth = e.kind === 'link' ? 1.6 : 1
      ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke()
    }
    ctx.setLineDash([])
    ctx.font = '13px system-ui, sans-serif'
    for (const n of nodes.values()) {
      const p = toScreen(n)
      const r = radius(n) * Math.min(Math.max(view.scale, 0.6), 1.6)
      ctx.beginPath()
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2)
      ctx.fillStyle = colourOf(n)
      ctx.fill()
      ctx.lineWidth = n === selected ? 3 : 1
      ctx.strokeStyle = n === selected ? colours.text : colours.bg
      ctx.stroke()
      if (n.cited) {
        // Cited by the answer: a ring around it.
        ctx.beginPath()
        ctx.arc(p.x, p.y, r + 4, 0, Math.PI * 2)
        ctx.lineWidth = 2
        ctx.strokeStyle = colours.accent
        ctx.stroke()
      }
      if (n === selected || n.seed || n.cited || n.expanded || view.scale > 1.3) {
        const label = n.title.length > 40 ? `${n.title.slice(0, 38)}…` : n.title
        ctx.fillStyle = colours.text
        ctx.strokeStyle = colours.bg
        ctx.lineWidth = 3
        ctx.strokeText(label, p.x + r + 4, p.y + 4)
        ctx.fillText(label, p.x + r + 4, p.y + 4)
      }
    }
  }

  function hit (sx, sy) {
    let best = null
    for (const n of nodes.values()) {
      const p = toScreen(n)
      const d = Math.hypot(p.x - sx, p.y - sy)
      if (d <= Math.max(radius(n) * view.scale, 14) && (!best || d < best.d)) best = { n, d }
    }
    return best?.n ?? null
  }

  attachPointers(canvas, {
    hit,
    toWorld,
    zoomTo,
    scale: () => view.scale,
    pan (dx, dy) { view.x += dx; view.y += dy; draw() },
    moveNode (n, w) { n.x = w.x; n.y = w.y; heat(0.3) },
    tap: n => select(n.iri, true)
  })

  function zoomTo (scale) {
    view.scale = Math.min(Math.max(scale, 0.25), 4)
    draw()
  }

  function fit () {
    if (!nodes.size) return
    const xs = [...nodes.values()].map(n => n.x)
    const ys = [...nodes.values()].map(n => n.y)
    const w = Math.max(...xs) - Math.min(...xs) + 160
    const h = Math.max(...ys) - Math.min(...ys) + 80
    view.scale = Math.min(Math.max(Math.min(canvas.clientWidth / w, canvas.clientHeight / h), 0.25), 2)
    view.x = -(Math.max(...xs) + Math.min(...xs)) / 2 * view.scale
    view.y = -(Math.max(...ys) + Math.min(...ys)) / 2 * view.scale
    draw()
  }

  /** Add nodes and edges; new nodes start near `near` (an iri), or on a ring. */
  function add (list, links, near = null) {
    const origin = near && nodes.get(near)
    list.forEach((n, i) => {
      if (nodes.has(n.iri)) { Object.assign(nodes.get(n.iri), { seed: nodes.get(n.iri).seed || n.seed }); return }
      const angle = i / Math.max(list.length, 1) * Math.PI * 2
      const spread = origin ? 60 : 160
      nodes.set(n.iri, { ...n, x: (origin?.x ?? 0) + Math.cos(angle) * spread + Math.random() * 10, y: (origin?.y ?? 0) + Math.sin(angle) * spread + Math.random() * 10, vx: 0, vy: 0, degree: 0 })
    })
    for (const e of links) {
      if (edges.some(x => (x.from === e.from && x.to === e.to) || (x.from === e.to && x.to === e.from))) continue
      edges.push(e)
      for (const end of [e.from, e.to]) if (nodes.has(end)) nodes.get(end).degree++
    }
    heat(1)
  }

  function select (iri, fromTap = false) {
    selected = nodes.get(iri) ?? null
    draw()
    if (selected) onSelect(selected, fromTap)
  }

  readColours()
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { readColours(); draw() })
  new ResizeObserver(resize).observe(canvas)
  return {
    add,
    select,
    fit,
    has: iri => nodes.has(iri),
    mark (iris) { for (const iri of iris) if (nodes.has(iri)) nodes.get(iri).cited = true; draw() },
    get: iri => nodes.get(iri),
    zoom: f => zoomTo(view.scale * f),
    setKind (kind, on) { if (on) kinds.add(kind); else kinds.delete(kind); heat(0.3) }
  }
}
