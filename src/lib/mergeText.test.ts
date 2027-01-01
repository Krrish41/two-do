import { getSchema } from '@tiptap/react'
import { describe, expect, it } from 'vitest'
import { mergeText, type TextNode } from './mergeText'
import { NOTE_EXTENSIONS } from './noteSchema'

const text = (value: string, ...marks: string[]): TextNode =>
  marks.length > 0 ? { type: 'text', marks: marks.map((type) => ({ type })), text: value } : { type: 'text', text: value }
const p = (value: string): TextNode => (value ? { type: 'paragraph', content: [text(value)] } : { type: 'paragraph' })
const item = (value: string, checked = false): TextNode => ({ type: 'taskItem', attrs: { checked }, content: [p(value)] })
const list = (...items: TextNode[]): TextNode => ({ type: 'taskList', content: items })
const doc = (...content: TextNode[]): TextNode => ({ type: 'doc', content })

const read = (node: TextNode): string => node.text ?? (node.content ?? []).map(read).join(node.type === 'paragraph' ? '' : '|')
const merged = (base: TextNode, mine: TextNode, theirs: TextNode) => read(mergeText(base, mine, theirs))

describe('mergeText', () => {
  it('takes the other version when nothing was written here, and the own one when nothing changed there', () => {
    const [base, changed] = [doc(p('One')), doc(p('One'), p('Two'))]
    expect(mergeText(base, base, changed)).toEqual(changed)
    expect(mergeText(base, changed, base)).toEqual(changed)
    expect(mergeText(base, changed, changed)).toEqual(changed)
  })

  it.each([
    ['different paragraphs', ['Top', 'End'], ['Top a', 'End'], ['Top', 'End b'], 'Top a|End b'],
    ['different places in one paragraph', ['Buy milk today'], ['Buy fresh milk today'], ['Buy milk today at noon'], 'Buy fresh milk today at noon'],
    ['the same place', ['Top'], ['Top a'], ['Top b'], 'Top a b'],
    ['a new line each', ['Milk'], ['Milk', 'Bread'], ['Milk', 'Eggs'], 'Milk|Bread|Eggs'],
    ['a line above and a change below', ['Milk'], ['Bread', 'Milk'], ['Milk 2l'], 'Bread|Milk 2l'],
    ['a paragraph divided while the other one adds to it', ['abc def'], ['abc', 'def'], ['abc def ghi'], 'abc|def ghi'],
    ['one side deletes, the other one changes', ['Old', 'Keep'], ['Keep'], ['Old but useful', 'Keep'], 'Old but useful|Keep'],
    ['both delete different lines', ['A', 'B', 'C'], ['B', 'C'], ['A', 'B'], 'B'],
    ['both add lines above, below and between', ['First', 'Second'], ['m', 'First m', 'Second m'], ['First', 't', 'Second'], 'm|First m|t|Second m'],
    ['both start in an empty note', [''], ['Mine'], ['Theirs'], 'Mine|Theirs'],
    ['one side deletes everything', ['A'], [''], ['A'], ''],
  ])('%s', (_name, base, mine, theirs, expected) => {
    expect(merged(doc(...base.map(p)), doc(...mine.map(p)), doc(...theirs.map(p)))).toBe(expected)
  })

  it('does not double text that the other version already contains', () => {
    // The own save arrived, but its answer got lost
    expect(merged(doc(p('Top')), doc(p('Top one two')), doc(p('Top one')))).toBe('Top one two')
    expect(merged(doc(p('Top')), doc(p('Top'), p('x')), doc(p('Top'), p('x'), p('y')))).toBe('Top|x|y')
  })

  it('keeps two words apart that are written in the same place', () => {
    expect(merged(doc(p('Top ')), doc(p('Top one')), doc(p('Top two')))).toBe('Top one two')
    // Here only the space before the next word has been typed so far
    expect(merged(doc(p('Top')), doc(p('Top ')), doc(p('Top two')))).toBe('Top  two')
    expect(merged(doc(p('Top')), doc(p('Top one')), doc(p('Top ')))).toBe('Top one')
  })

  it('merges inside lists: ticks, new entries and changed entries', () => {
    const base = doc(list(item('Milk'), item('Bread')))
    const mine = doc(list(item('Milk', true), item('Bread'), item('Eggs')))
    const theirs = doc(list(item('Milk'), item('Dark bread'), item('Tea')))
    expect(mergeText(base, mine, theirs)).toEqual(
      doc(list(item('Milk', true), item('Dark bread'), item('Tea'), item('Eggs')))
    )
  })

  it('keeps styles, also when the other side writes next to them', () => {
    const base = doc(p('one two'))
    const bold = doc({ type: 'paragraph', content: [text('one '), text('two', 'bold')] })
    expect(mergeText(base, bold, doc(p('one two three')))).toEqual(
      doc({ type: 'paragraph', content: [text('one '), text('two', 'bold'), text(' three')] })
    )
    const heading: TextNode = { type: 'heading', attrs: { level: 1 }, content: [text('one two')] }
    expect(mergeText(base, doc(heading), doc(p('one two three')))).toEqual(
      doc({ ...heading, content: [text('one two three')] })
    )
  })

  it('does not read every text once per pair in a very long note', () => {
    let reads = 0
    const line = (value: string): TextNode => ({
      type: 'paragraph',
      content: [{ type: 'text', get text() { reads++; return value } }],
    })
    const lines = Array.from({ length: 2100 }, (_, i) => line(`${i} words`))
    const mine = doc(line('0 words, mine'), ...lines.slice(1, -1), line('2099 words, mine'))
    const theirs = doc(...lines.slice(0, 1000), line('1000 words, theirs'), ...lines.slice(1001))
    const result = mergeText(doc(...lines), mine, theirs)
    expect(reads / lines.length).toBeLessThan(20)
    expect(read(result).match(/\d+ words, \w+/g)).toEqual(['0 words, mine', '1000 words, theirs', '2099 words, mine'])
  })

  it('always gives a valid note, also with lists inside lists', () => {
    const schema = getSchema(NOTE_EXTENSIONS)
    let seed = 11
    const random = (below: number) => (seed = (seed * 48271) % 2147483647) % below
    const name = () => ['Milk', 'Bread', 'Tea', 'Old tent', 'New lamp', ''][random(6)]
    const block = (depth: number): TextNode => {
      const kind = random(depth > 2 ? 2 : 5)
      if (kind === 0) return { type: 'heading', attrs: { level: 1 + random(2) }, content: [text(`H ${name()}`)] }
      if (kind < 3) return p(name())
      const entries = Array.from({ length: 1 + random(3) }, () => {
        const content = [p(name()), ...(random(3) === 0 ? [block(depth + 1)] : [])]
        return kind === 3 ? { type: 'listItem', content } : { type: 'taskItem', attrs: { checked: random(2) === 0 }, content }
      })
      return { type: kind === 3 ? 'bulletList' : 'taskList', content: entries }
    }
    const change = (node: TextNode): TextNode => {
      const content = (node.content ?? []).flatMap((child) => {
        const action = random(8)
        if (action === 0) return [block(1), child]
        if (action === 1) return []
        return [child.type.endsWith('List') ? { ...child, content: (child.content ?? []).filter((_, i) => i === 0 || random(3) > 0).map((entry) => ({ ...entry, content: [p(name()), ...(entry.content ?? []).slice(1)] })) } : action === 2 ? block(1) : child]
      })
      return doc(...(content.length > 0 ? content : [p('')]))
    }
    for (let round = 0; round < 500; round++) {
      const base = doc(block(0), block(0), block(0))
      const result = mergeText(base, change(base), change(base))
      expect(() => schema.nodeFromJSON(result).check(), JSON.stringify(result)).not.toThrow()
    }
  })

  it('never loses a word, whatever both sides do', () => {
    let seed = 7
    const random = (below: number) => (seed = (seed * 48271) % 2147483647) % below
    let count = 0
    const change = (node: TextNode, name: string, words: string[]): TextNode => {
      const lines = (node.content ?? []).map((block) => read(block))
      for (let n = 0; n < 3; n++) {
        const word = ` ${name}${count++} `
        words.push(word.trim())
        const line = random(lines.length)
        const action = random(3)
        if (action === 0) lines.splice(line, 0, word)
        else if (action === 1) lines[line] += word
        else {
          const at = random(lines[line].length + 1)
          lines[line] = lines[line].slice(0, at) + word + lines[line].slice(at)
        }
      }
      return doc(...lines.map(p))
    }
    for (let round = 0; round < 300; round++) {
      const base = doc(p('The first line'), p('Another one'), p('Last line here'))
      const words: string[] = []
      const [mine, theirs] = [change(base, 'm', words), change(base, 't', words)]
      const result = merged(base, mine, theirs)
      // Two words can land in the same gap or inside each other's line, but every letter has to be there
      for (const word of words) {
        const isWhole = [mine, theirs].some((version) => read(version).includes(word))
        if (isWhole) expect(result, `${read(mine)} + ${read(theirs)}`).toContain(word)
      }
    }
  })
})
