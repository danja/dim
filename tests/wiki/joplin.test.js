import { describe, it, expect } from 'vitest'
import { parseItem, fromJoplin, INDEX_TITLE, EMPTY_TITLE } from '../../src/wiki/joplin.js'

// Joplin writes id first; the reader finds the metadata by it.
const meta = ({ id, ...fields }) => Object.entries({ id, is_conflict: '0', is_todo: '0', todo_completed: '0', ...fields }).map(([k, v]) => `${k}: ${v}`).join('\n')
const note = (id, body, x = {}) => ({ name: `${id}.md`, text: `${body}\n\n${meta({ id, parent_id: 'nb1', created_time: '2023-02-13T18:58:06.267Z', updated_time: '2023-02-13T18:58:06.267Z', ...x, type_: '1' })}` })
const notebook = (id, name, parent = '') => ({ name: `${id}.md`, text: `${name}\n\n${meta({ id, parent_id: parent, type_: '2' })}` })
const id = n => n.toString(16).padStart(32, '0')

const files = [
  notebook('nb1', 'Music Room'),
  notebook('nb2', 'Synth', 'nb1'),
  notebook('nbw', 'Welcome! (Desktop)'),
  { name: 'tag.md', text: `synth\n\n${meta({ id: 'tg1', type_: '5' })}` },
  { name: 'nt.md', text: `id: nt1\nnote_id: ${id(1)}\ntag_id: tg1\ntype_: 6` },
  note(id(1), `Mixing\n\nLevels first. See [drones](:/${id(3)}) and ![scope](:/${id(99)}).`, { user_updated_time: '2023-04-04T23:49:37.175Z' }),
  note(id(2), 'Mixing\n\nOther notes on mixing.', { parent_id: 'nb2' }),
  note(id(3), 'Drones\n\nLong tones.', { is_todo: '1', todo_completed: '1680000000000' }),
  note(id(4), 'https://distrokid.com/'),
  note(id(5), 'DistroKid\n\nhttps://distrokid.com/pricing'),
  note(id(6), 'Clockwork vae - add attention?'),
  note(id(9), 'Rust\n\nOne.'),
  note(id(10), 'Rust_\n\nTwo.', { parent_id: 'nb2' }),
  note(id(7), '1. Welcome to Joplin!\n\nTutorial.', { parent_id: 'nbw' }),
  note(id(8), 'Mixing\n\nConflicted copy.', { is_conflict: '1' }),
  { name: 'rev.md', text: 'id: r1\ntype_: 13' },
  { name: 'README.md', text: 'not a Joplin item' }
]

describe('Joplin import', () => {
  it('reads an item: the text, then its metadata', () => {
    expect(parseItem(files[5].text)).toMatchObject({ body: expect.stringMatching(/^Mixing\n/), meta: { id: id(1), type_: '1', parent_id: 'nb1' } })
    expect(parseItem('not a Joplin item')).toBeNull()
  })

  it('turns notes into pages, links into bookmarks, and leaves out the tutorial and conflicts', () => {
    const { pages, bookmarks, skipped } = fromJoplin(files)
    expect(skipped).toEqual({ tutorial: 1, conflict: 1, empty: 1 })
    // Titles that would share a page address get their notebook added.
    expect(pages.map(p => p.title)).toEqual(['Mixing (Music Room)', 'Mixing (Music Room / Synth)', 'Drones', 'Rust (Music Room)', 'Rust_ (Music Room / Synth)', EMPTY_TITLE, INDEX_TITLE])
    expect(bookmarks.map(b => [b.url, b.title, b.tags])).toEqual([
      ['https://distrokid.com/', null, ['joplin', 'music-room']],
      ['https://distrokid.com/pricing', 'DistroKid', ['joplin', 'music-room']]
    ])
  })

  it('keeps links between notes, dates, tags and to-dos', () => {
    const { pages } = fromJoplin(files)
    const mixing = pages[0]
    expect(mixing.content).toMatch('See [[Drones]] and scope *(attachment not kept)*.')
    expect(mixing.content).toMatch('*From Joplin, notebook “Music Room”, written 2023-02-13 (updated 2023-04-04).*')
    expect(mixing.tags).toEqual(['joplin', 'music-room', 'synth'])
    expect(mixing.created).toBe('2023-02-13T18:58:06.267Z')
    expect(pages[1].tags).toEqual(['joplin', 'synth'])
    expect(pages[2]).toMatchObject({ tags: ['joplin', 'music-room', 'todo'], content: expect.stringMatching('A to-do, done.') })
    expect(pages[5].content).toMatch('## Music Room\n\n- Clockwork vae - add attention? *(2023-02-13)*')
    expect(pages[6].content).toMatch('## Music Room / Synth\n\n- [[Mixing (Music Room / Synth)]]')
  })
})
