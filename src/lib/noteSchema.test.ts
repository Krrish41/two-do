import { describe, expect, it } from 'vitest'
import type { Json } from './database.types'
import { normalizeText } from './noteSchema'

const paragraph = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] })
const EMPTY = { type: 'doc', content: [{ type: 'paragraph' }] }

describe('normalizeText', () => {
  it('leaves a note as it is', () => {
    const note = { type: 'doc', content: [paragraph('One'), { type: 'bulletList', content: [{ type: 'listItem', content: [paragraph('Two')] }] }] }
    expect(normalizeText(note)).toEqual(note)
  })

  it.each<Json>([null, {}, '', [], { type: 'doc' }, { type: 'doc', content: [] }, { type: 'doc', content: [null] }])(
    'takes %j for an empty note',
    (content) => expect(normalizeText(content)).toEqual(EMPTY)
  )

  it('keeps the text of parts that it does not know', () => {
    const table = { type: 'fancyTable', content: [{ type: 'cell', content: [{ type: 'text', text: 'Cell' }] }] }
    expect(normalizeText({ type: 'doc', content: [paragraph('Before'), table, paragraph('After')] })).toEqual({
      type: 'doc',
      content: [paragraph('Before'), paragraph('Cell'), paragraph('After')],
    })
  })
})
