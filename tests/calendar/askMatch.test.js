import http from 'http'
import { describe, it, expect, afterEach } from 'vitest'
import { daysNamed, askWords, askMatches } from '../../src/calendar/askMatch.js'
import { createCalendarFacet } from '../../src/calendar/index.js'
import { createAskFacet } from '../../src/ask/index.js'
import { createServer } from '../../src/server.js'
import Auth from '../../src/common/http/auth.js'
import { memoryEvents } from './memoryEvents.js'

const TODAY = '2026-12-15' // a Tuesday

describe('days a question names', () => {
  const days = q => daysNamed(q, TODAY)
  it('reads relative days and weeks', () => {
    expect(days("What's on tomorrow?")).toEqual([['2026-12-16', '2026-12-16']])
    expect(days('anything today')).toEqual([[TODAY, TODAY]])
    expect(days('this week')).toEqual([[TODAY, '2026-12-20']])
    expect(days('next week')).toEqual([['2026-12-21', '2026-12-27']])
    expect(days('the weekend')).toEqual([['2026-12-19', '2026-12-20']])
  })

  it('reads weekdays: the next one, today counting unless "next"; "last" is past', () => {
    expect(days('on Friday')).toEqual([['2026-12-18', '2026-12-18']])
    expect(days('on Tuesday')).toEqual([[TODAY, TODAY]])
    expect(days('next Tuesday')).toEqual([['2026-12-22', '2026-12-22']])
    expect(days('last Friday')).toEqual([['2026-12-11', '2026-12-11']])
  })

  it('reads dates and months, a past month meaning next year', () => {
    expect(days('on 2026-12-24')).toEqual([['2026-12-24', '2026-12-24']])
    expect(days('24th December')).toEqual([['2026-12-24', '2026-12-24']])
    expect(days('January 3')).toEqual([['2027-01-03', '2027-01-03']])
    expect(days('in March')).toEqual([['2027-03-01', '2027-03-31']])
    expect(days('next month')).toEqual([['2027-01-01', '2027-01-31']])
    expect(days('How does the dentist work?')).toEqual([])
  })

  it('keeps the words that could name an appointment', () => {
    expect(askWords('When is my dentist appointment next week?')).toEqual(['dentist'])
  })
})

describe('appointments for a question', () => {
  const events = [
    { iri: 'e:dentist', slug: 'dentist', title: 'Dentist', date: '2027-01-05', time: '09:30', location: 'Main St', notes: null },
    { iri: 'e:choir', slug: 'choir', title: 'Choir concert', date: '2026-12-16', time: null, location: null, notes: 'Bring the music' },
    { iri: 'e:old', slug: 'old', title: 'Vet', date: '2026-10-01', time: null, location: null, notes: null }
  ]
  const ids = q => askMatches(q, events, { today: TODAY }).map(i => i.iri)

  it('matches by day, by word, and by "coming up"', () => {
    expect(ids('What am I doing tomorrow?')).toEqual(['e:choir'])
    expect(ids('When is the dentist?')).toEqual(['e:dentist'])
    expect(ids("What's coming up?")).toEqual(['e:choir'])
    expect(ids('Tell me about modular synths')).toEqual([])
  })

  it('gives the model the day, relative to today', () => {
    const [item] = askMatches('dentist', events, { today: TODAY })
    expect(item).toMatchObject({ label: 'Dentist', href: '/calendar/event/dentist/edit', facet: 'calendar', facetLabel: 'Calendar' })
    expect(item.text).toBe('Appointment: Dentist\nWhen: Tue 5 Jan 2027 (in 21 days), 09:30\nWhere: Main St')
  })
})

let servers = []
afterEach(async () => {
  for (const s of servers) await new Promise(resolve => s.close(resolve))
  servers = []
})
const listen = async server => { servers.push(server); await new Promise(resolve => server.listen(0, resolve)); return server.address().port }

describe('Ask sees appointments at once, and only for the owner', () => {
  it('a new appointment is a source in the next answer', async () => {
    const seen = []
    const model = http.createServer((req, res) => {
      let raw = ''
      req.on('data', c => { raw += c })
      req.on('end', () => { seen.push(JSON.parse(raw)); res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ message: { content: 'The choir concert [1].' } })) })
    })
    const modelPort = await listen(model)
    const { store } = memoryEvents({ now: new Date(2026, 11, 15, 12, 0) })
    const facets = [createCalendarFacet({ store }), createAskFacet({ providers: [{ name: 'ollama', kind: 'ollama', baseUrl: `http://localhost:${modelPort}`, model: 'qwen', maxTokens: 100, remote: false }] })]
    const owner = 'owner-token-0123456789abcdef'
    const guest = 'guest-token-0123456789abcdef'
    const port = await listen(createServer({ facets, defaultFacet: 'calendar', services: { auth: new Auth({ token: owner, accounts: [{ id: 'danbri', role: 'editor', token: guest }] }) } }))
    const ask = token => fetch(`http://localhost:${port}/ask`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ q: 'What am I doing tomorrow?' }) })

    await store.create({ title: 'Choir concert', date: '2026-12-16', time: '19:00' }, 'owner')
    const out = await (await ask(owner)).json()
    expect(out.html).toContain('Choir concert')
    expect(seen[0].messages.at(-1).content).toContain('[1] Choir concert (Calendar)\nAppointment: Choir concert\nWhen: Wed 16 Dec 2026 (tomorrow), 19:00')

    const theirs = await (await ask(guest)).json()
    expect(theirs.html).not.toContain('Choir concert')
    expect(seen[1].messages.at(-1).content).not.toContain('Choir')
  })
})
