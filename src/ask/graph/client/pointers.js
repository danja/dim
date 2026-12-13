/* eslint-env browser */
// Pointer handling for the graph canvas: drag a node, pan the background,
// pinch or wheel to zoom, tap a node to select it.

export function attachPointers (canvas, { hit, toWorld, pan, zoomTo, scale, moveNode, tap }) {
  const pointers = new Map()
  let drag = null
  let pinch = null
  const at = e => {
    const r = canvas.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  canvas.addEventListener('pointerdown', e => {
    canvas.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, at(e))
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()]
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), scale: scale() }
      drag = null
      return
    }
    const p = at(e)
    const node = hit(p.x, p.y)
    drag = { start: p, last: p, node, moved: false }
    if (node) node.fixed = true
  })

  canvas.addEventListener('pointermove', e => {
    if (!pointers.has(e.pointerId)) return
    pointers.set(e.pointerId, at(e))
    if (pinch && pointers.size === 2) {
      const [a, b] = [...pointers.values()]
      zoomTo(pinch.scale * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d)
      return
    }
    if (!drag) return
    const p = at(e)
    if (Math.hypot(p.x - drag.start.x, p.y - drag.start.y) > 6) drag.moved = true
    if (drag.node) moveNode(drag.node, toWorld(p.x, p.y))
    else pan(p.x - drag.last.x, p.y - drag.last.y)
    drag.last = p
  })

  const release = e => {
    pointers.delete(e.pointerId)
    if (pointers.size < 2) pinch = null
    if (!drag) return
    if (drag.node) drag.node.fixed = false
    if (!drag.moved && drag.node) tap(drag.node)
    drag = null
  }
  canvas.addEventListener('pointerup', release)
  canvas.addEventListener('pointercancel', release)
  canvas.addEventListener('wheel', e => {
    e.preventDefault()
    zoomTo(scale() * (e.deltaY < 0 ? 1.15 : 1 / 1.15))
  }, { passive: false })
}
