import { EditorState, TextSelection } from '@tiptap/pm/state'
import { getSchema } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { describe, expect, it } from 'vitest'
import { buildSyncTransaction } from './editorSync'
import { getTagCounts, getTagsByNote, matchesNoteSearch, sortByLastChange } from './noteQueries'
import { extractHashtags, getNoteText } from './noteText'
import { makeNote } from './testData'

const paragraph = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] })
const doc = (...content: object[]) => ({ type: 'doc', content }) as never

describe('extractHashtags', () => {
  it('finds each tag once, in lower case', () => {
    expect(extractHashtags('#Travel plans #travel (#food) #日本')).toEqual(['travel', 'food', '日本'])
  })

  it('ignores a # inside a word or a link', () => {
    expect(extractHashtags('C# and https://example.com/#top')).toEqual([])
  })
})

describe('note search', () => {
  const tags = [
    { id: 't1', name: 'travel', color: '#fff' },
    { id: 't2', name: 'food', color: '#fff' },
  ]
  const note = makeNote({ id: 'n', title: 'Summer', content: doc(paragraph('Book the ferry')) })

  it('reads the visible text only', () => {
    expect(getNoteText(note.content)).toBe('Book the ferry')
    expect(matchesNoteSearch(note, [], 'paragraph')).toBe(false)
  })

  it('gives each entry of a list its own line and leaves a half bold word in one piece', () => {
    const entry = (text: string) => ({ type: 'taskItem', attrs: { checked: false }, content: [paragraph(text)] })
    const pieces = [{ type: 'text', text: 'moun' }, { type: 'text', text: 'tains', marks: [{ type: 'bold' }] }]
    const content = doc({ type: 'paragraph', content: pieces }, { type: 'taskList', content: [entry('Boots'), entry('Map')] })
    expect(getNoteText(content)).toBe('mountains\nBoots\nMap')
  })

  it('needs every word, in the title, the text or a tag', () => {
    expect(matchesNoteSearch(note, [tags[0]], 'FERRY summer')).toBe(true)
    expect(matchesNoteSearch(note, [tags[0]], 'ferry winter')).toBe(false)
    expect(matchesNoteSearch(note, [tags[0]], '#tra')).toBe(true)
    expect(matchesNoteSearch(note, [tags[0]], '#food')).toBe(false)
    expect(matchesNoteSearch(note, [], '  ')).toBe(true)
  })

  it('counts tags without notes in the bin', () => {
    const notes = [note, makeNote({ id: 'binned', deleted_at: '2026-03-01T00:00:00Z' })]
    const links = [
      { note_id: 'n', tag_id: 't1' },
      { note_id: 'binned', tag_id: 't1' },
    ]
    expect(getTagCounts(notes, links).get('t1')).toBe(1)
    expect(getTagsByNote(tags, links).get('n')).toEqual([tags[0]])
  })
})

describe('order of the notes', () => {
  const names = (...times: string[]) =>
    sortByLastChange(times.map((updated_at, i) => makeNote({ id: `${i}`, updated_at }))).map((n) => n.id).join('')

  it('starts with the last change, however the time is written', () => {
    expect(names('2026-03-01T10:00:00Z', '2026-03-01T10:00:00.5+00:00', '2026-03-01T15:00:00+05:30')).toBe('102')
  })

  it('is the same every time when two changed in the same moment', () => {
    const [a, b] = [makeNote({ id: 'a' }), makeNote({ id: 'b' })]
    expect(sortByLastChange([b, a])).toEqual(sortByLastChange([a, b]))
  })
})

describe('buildSyncTransaction', () => {
  const schema = getSchema([StarterKit])
  const node = (...content: object[]) => schema.nodeFromJSON(doc(...content))
  const heading = (text: string) => ({ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text }] })

  it('returns null when nothing differs', () => {
    const state = EditorState.create({ doc: node(paragraph('Same')) })
    expect(buildSyncTransaction(state, node(paragraph('Same')))).toBeNull()
  })

  it.each([
    ['text added in the middle', [paragraph('ab')], [paragraph('axb')]],
    ['repeated letters added', [paragraph('aaa')], [paragraph('aaaaa')]],
    ['repeated letters removed', [paragraph('aaaaa')], [paragraph('aa')]],
    ['a new paragraph', [paragraph('One')], [paragraph('One'), paragraph('Two')]],
    ['a paragraph removed', [paragraph('One'), paragraph('Two')], [paragraph('Two')]],
    ['another block type', [paragraph('Title')], [heading('Title')]],
    ['everything replaced', [heading('A'), paragraph('b')], [paragraph('c'), heading('d'), paragraph('e')]],
  ])('%s', (_name, before, after) => {
    const state = EditorState.create({ doc: node(...before) })
    const next = state.apply(buildSyncTransaction(state, node(...after))!)
    expect(next.doc.toJSON()).toEqual(node(...after).toJSON())
  })

  it('leaves the cursor behind the same letter', () => {
    const start = EditorState.create({ doc: node(paragraph('First'), paragraph('Second')) })
    const state = start.apply(start.tr.setSelection(TextSelection.create(start.doc, 11))) // Sec|ond
    const next = state.apply(buildSyncTransaction(state, node(paragraph('First, longer'), paragraph('Second')))!)
    expect(next.doc.textBetween(0, next.selection.from, '|')).toBe('First, longer|Sec')
  })
})
