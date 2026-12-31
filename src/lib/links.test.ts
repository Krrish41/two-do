import { createDocument, getSchema } from '@tiptap/react'
import { EditorState } from '@tiptap/pm/state'
import { describe, expect, it } from 'vitest'
import { findLinks, getLinkName } from './links'
import { createLinkPlugin } from './noteLinks'
import { NOTE_EXTENSIONS } from './noteSchema'

const hrefs = (text: string) => findLinks(text).map((link) => link.href)

describe('findLinks', () => {
  it.each([
    ['See https://example.com/a?b=1#c for more', ['https://example.com/a?b=1#c']],
    ['www.example.com and HTTP://Example.com', ['https://www.example.com', 'HTTP://Example.com']],
    ['Look (https://example.com/a), or https://example.com/b_(c).', ['https://example.com/a', 'https://example.com/b_(c)']],
    ['"https://example.com"!', ['https://example.com']],
    ['javascript:alert(1) data:text/html,x mailto:a@b.co file:///c:/x', []],
    ['http:// https://nothing www. e.g. 3.5 example.com', []],
    ['line one\nhttps://example.com\nline two', ['https://example.com']],
  ])('%j', (text, expected) => {
    expect(hrefs(text)).toEqual(expected)
  })

  it('says where the address is', () => {
    const [link] = findLinks('Go to www.example.com.')
    expect('Go to www.example.com.'.slice(link.start, link.end)).toBe('www.example.com')
  })

  it('names an address without the parts that are always the same', () => {
    expect(getLinkName('https://www.example.com/trip/')).toBe('example.com/trip')
  })
})

describe('links in a note', () => {
  const schema = getSchema(NOTE_EXTENSIONS)
  const plugin = createLinkPlugin(() => undefined)
  const open = (...blocks: object[]) =>
    EditorState.create({ doc: createDocument({ type: 'doc', content: blocks }, schema), plugins: [plugin] })
  const block = (type: string, ...content: object[]) => ({ type, content })
  const text = (value: string, ...marks: string[]) => ({ type: 'text', text: value, marks: marks.map((type) => ({ type })) })
  /** The marked places as text */
  const links = (state: EditorState) =>
    plugin
      .getState(state)!
      .find()
      .sort((a, b) => a.from - b.from)
      .map(({ from, to }) => state.doc.textBetween(from, to))

  it('finds them after line breaks and across bold parts, but not in code', () => {
    const state = open(
      block('paragraph', text('One'), { type: 'hardBreak' }, text('https://exa'), text('mple.com/a', 'bold'), text(' two')),
      block('codeBlock', text('https://example.com/code'))
    )
    expect(links(state)).toEqual(['https://example.com/a'])
  })

  it('follows every change', () => {
    let state = open(block('paragraph', text('Hi')), block('paragraph', text('https://example.com/a')))
    const change = (edit: (tr: EditorState['tr']) => EditorState['tr']) => (state = state.apply(edit(state.tr)))

    change((tr) => tr.insertText('https://example.com/new ', 1))
    expect(links(state)).toEqual(['https://example.com/new', 'https://example.com/a'])
    // Longer, then interrupted by a space
    change((tr) => tr.insertText('er', 24))
    expect(links(state)).toEqual(['https://example.com/newer', 'https://example.com/a'])
    change((tr) => tr.insertText(' ', 21))
    expect(links(state)).toEqual(['https://example.com/', 'https://example.com/a'])
    // A paragraph turns into code and back
    change((tr) => tr.setNodeMarkup(0, schema.nodes.codeBlock))
    expect(links(state)).toEqual(['https://example.com/a'])
    change((tr) => tr.setNodeMarkup(0, schema.nodes.paragraph))
    expect(links(state)).toHaveLength(2)
    change((tr) => tr.delete(0, tr.doc.child(0).nodeSize))
    expect(links(state)).toEqual(['https://example.com/a'])
    change((tr) => tr.replaceWith(0, tr.doc.content.size, schema.nodes.paragraph.create(null, schema.text('gone'))))
    expect(links(state)).toEqual([])
  })
})
