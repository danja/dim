import { addDays } from './EventStore.js'
import { dayLabel, eventPath } from './render.js'

/**
 * Appointments for a question to Ask, straight from the event store (kept
 * in memory and updated on every save, so a new appointment counts at
 * once; no index to rebuild). Only for the owner: the Ask route asks for
 * these only when the owner is asking (FacetRegistry.ownerContext).
 *
 * An appointment counts if the question names its day ("tomorrow", "next
 * week", "on Friday", "in March", "2026-12-24", "24 December"), or shares a
 * word with its title, place or notes; or, for a question about the
 * calendar in general ("what's coming up?"), if it is in the next two weeks.
 */

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
const GENERAL = /\b(calendar|appointments?|diary|schedule|coming up|upcoming|plans?|busy|free|booked|engagements?|what'?s on|anything on)\b/i
const STOP = new Set(['the', 'and', 'for', 'with', 'what', 'when', 'where', 'which', 'who', 'have', 'has', 'had', 'was', 'were', 'are', 'is', 'am', 'any', 'anything', 'there', 'this', 'that', 'next', 'last', 'week', 'weekend', 'month', 'year', 'day', 'days', 'today', 'tonight', 'tomorrow', 'yesterday', 'time', 'my', 'me', 'do', 'does', 'did', 'got', 'get', 'about', 'from', 'into', 'on', 'at', 'in', 'of', 'to', 'a', 'an', 'i', 'it', 'is', 'be', 'going', 'coming', 'up', 'should', 'need', 'calendar', 'appointment', 'appointments', 'diary', 'schedule', 'plans', 'plan', 'free', 'busy', ...WEEKDAYS, ...MONTHS])

const weekday = date => { const [y, m, d] = date.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)).getUTCDay() }

/** The days a question names: [[from, to]], both included. */
export function daysNamed (question, today) {
  const q = question.toLowerCase()
  const spans = []
  const add = (from, to = from) => spans.push([from, to])
  const mon = d => addDays(d, -((weekday(d) + 6) % 7)) // the Monday of d's week
  if (/\b(today|tonight|this (morning|afternoon|evening))\b/.test(q)) add(today)
  if (/\btomorrow\b/.test(q)) add(addDays(today, 1))
  if (/\byesterday\b/.test(q)) add(addDays(today, -1))
  if (/\bthis week\b/.test(q)) add(today, addDays(mon(today), 6))
  if (/\bnext week\b/.test(q)) add(addDays(mon(today), 7), addDays(mon(today), 13))
  if (/\blast week\b/.test(q)) add(addDays(mon(today), -7), addDays(mon(today), -1))
  if (/\b(this |the )?weekend\b/.test(q)) { const sat = addDays(today, (6 - weekday(today) + 7) % 7); add(weekday(today) === 0 ? today : sat, weekday(today) === 0 ? today : addDays(sat, 1)) }
  WEEKDAYS.forEach((name, n) => {
    if (!new RegExp(`\\b${name}s?\\b`).test(q)) return
    const ahead = (n - weekday(today) + 7) % 7 // 0 if it's today
    if (/\blast\b/.test(q)) add(addDays(today, ahead === 0 ? -7 : ahead - 7))
    else add(addDays(today, ahead === 0 && /\bnext\b/.test(q) ? 7 : ahead))
  })
  const year = Number(today.slice(0, 4))
  const monthSpan = (m, y) => [`${y}-${String(m + 1).padStart(2, '0')}-01`, addDays(`${m === 11 ? y + 1 : y}-${String(m === 11 ? 1 : m + 2).padStart(2, '0')}-01`, -1)]
  if (/\bthis month\b/.test(q)) add(...monthSpan(Number(today.slice(5, 7)) - 1, year))
  if (/\bnext month\b/.test(q)) { const m = Number(today.slice(5, 7)) % 12; add(...monthSpan(m, m === 0 ? year + 1 : year)) }
  for (const m of q.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) add(`${m[1]}-${m[2]}-${m[3]}`)
  MONTHS.forEach((name, m) => {
    const re = new RegExp(`\\b(?:(\\d{1,2})(?:st|nd|rd|th)? ${name}|${name} (\\d{1,2})(?:st|nd|rd|th)?\\b|${name}\\b)`, 'g')
    for (const hit of q.matchAll(re)) {
      const day = Number(hit[1] ?? hit[2])
      // The month this year, or next year if it's already past.
      const y = `${year}-${String(m + 1).padStart(2, '0')}` < today.slice(0, 7) ? year + 1 : year
      if (day) add(`${y}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`)
      else add(...monthSpan(m, y))
    }
  })
  return spans
}

/** Words in the question that could name an appointment. */
export function askWords (question) {
  return [...new Set(question.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])].filter(w => w.length >= 3 && !STOP.has(w) && !/^\d+$/.test(w))
}

/** "Tomorrow, Wed 16 Dec 2026", "in 5 days, …", "3 days ago, …" */
function when (date, today) {
  const days = Math.round((Date.parse(date) - Date.parse(today)) / 86400000)
  const rel = days === 0 ? 'today' : days === 1 ? 'tomorrow' : days === -1 ? 'yesterday' : days > 0 ? `in ${days} days` : `${-days} days ago`
  return `${dayLabel(date)} (${rel})`
}

/**
 * events: all appointments; → items for Ask's sources, soonest-relevant first:
 * [{ iri, label, href, facet, facetLabel, text, score, hops, seed, via }]
 */
export function askMatches (question, events, { today, limit = 8 } = {}) {
  const spans = daysNamed(question, today)
  const general = GENERAL.test(question) && !spans.length
  if (general) spans.push([today, addDays(today, 14)])
  const words = askWords(question)
  const hits = []
  for (const e of events) {
    const inSpan = spans.some(([from, to]) => e.date >= from && e.date <= to)
    const text = `${e.title} ${e.location ?? ''} ${e.notes ?? ''}`.toLowerCase()
    const shared = words.filter(w => text.includes(w)).length
    if (!inSpan && !shared) continue
    hits.push({ e, score: (inSpan ? 2 : 0) + shared, distance: Math.abs(Date.parse(e.date) - Date.parse(today)) })
  }
  hits.sort((a, b) => b.score - a.score || a.distance - b.distance)
  return hits.slice(0, limit).map(({ e, score }) => ({
    iri: e.iri,
    label: e.title,
    href: `${eventPath(e)}/edit`,
    facet: 'calendar',
    facetLabel: 'Calendar',
    text: [`Appointment: ${e.title}`, `When: ${when(e.date, today)}${e.time ? `, ${e.time}` : ', all day'}`, e.location ? `Where: ${e.location}` : null, e.notes ? `Notes: ${e.notes.slice(0, 600)}` : null].filter(Boolean).join('\n'),
    score,
    hops: 0,
    seed: true,
    via: []
  }))
}
