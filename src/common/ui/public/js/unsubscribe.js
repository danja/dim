/* global location */
// The river's Unsubscribe buttons: the feed's items go from the page at once,
// and a note at the foot offers to undo. Without this script the same form
// posts, and the river comes back with the note at the top.

const token = document.querySelector('meta[name="csrf-token"]')?.content ?? ''

async function post (path, body) {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': token },
    body: JSON.stringify(body)
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}

// Always in the page, so screen readers hear what is put in it.
const live = document.createElement('div')
live.setAttribute('role', 'status')
document.querySelector('main')?.append(live)

function note (message, undo = null) {
  const box = document.createElement('div')
  box.className = 'undo floating'
  const text = document.createElement('p')
  text.textContent = message
  box.append(text)
  if (undo) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'secondary'
    button.textContent = 'Undo'
    button.addEventListener('click', () => {
      button.disabled = true
      undo()
    })
    box.append(button)
  }
  live.replaceChildren(box)
}

document.addEventListener('submit', async event => {
  const form = event.target
  if (!form.matches('form.unsubscribe') || event.defaultPrevented) return
  event.preventDefault()
  const row = form.closest('[data-feed]')
  const rows = [...document.querySelectorAll('.river [data-feed]')]
  const gone = rows.filter(r => r.dataset.feed === row.dataset.feed)
  const next = rows.slice(rows.indexOf(row) + 1).find(r => !gone.includes(r)) ?? rows.find(r => !gone.includes(r))
  for (const r of gone) r.hidden = true
  try {
    const feed = await post(form.getAttribute('action'), {})
    for (const r of gone) r.remove()
    const count = document.querySelector('.views .count')
    if (count) count.textContent = feed.unread
    if (!next) return location.reload()
    next.querySelector('.unsubscribe button')?.focus({ preventScroll: true })
    note(`Unsubscribed from ${feed.title}.`, async () => {
      try {
        await post('/news/feeds', { url: feed.url })
        location.reload()
      } catch {
        note(`Could not subscribe to ${feed.title} again. Its address is ${feed.url}`)
      }
    })
  } catch {
    for (const r of gone) r.hidden = false
    note('Could not unsubscribe. Is DIM running, and are you still logged in?')
  }
})
