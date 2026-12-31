import { describe, expect, it } from 'vitest'
import { matchesNoteSearch } from './noteQueries'
import { sortTasks } from './taskQueries'
import { makeNote, makeTask } from './testData'
import { orUntitled, sortByName } from './utils'

const NONE = null as never

describe('a row without a title or a name', () => {
  it('is shown as "Untitled"', () => {
    expect(['', '   ', NONE, undefined, ' Milk '].map(orUntitled)).toEqual([
      'Untitled',
      'Untitled',
      'Untitled',
      'Untitled',
      'Milk',
    ])
  })

  it('stands in the lists where that word belongs', () => {
    const names = ['Zoo', '', 'Apples', NONE]
    const ids = (rows: { id: string }[]) => rows.map((row) => row.id).join('')
    expect(ids(sortByName(names.map((name, i) => ({ id: `${i}`, name }))))).toBe('2130')
    expect(ids(sortTasks(names.map((title, i) => makeTask({ id: `${i}`, title })), 'title', 'asc'))).toBe('2130')
  })

  it('is found by what the list shows', () => {
    for (const title of ['', NONE]) expect(matchesNoteSearch(makeNote({ id: 'n', title }), [], 'untitled')).toBe(true)
    expect(matchesNoteSearch(makeNote({ id: 'n', title: 'Trip' }), [{ id: 't', name: NONE, color: '#fff' }], 'trip')).toBe(true)
  })
})
