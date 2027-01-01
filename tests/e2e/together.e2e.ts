import { afterEach, describe, expect, it } from 'vitest'
import type { Json } from '../../src/lib/database.types'
import { admin, find, Person, sleep, useBrowser } from './people'

useBrowser()

const paragraph = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] })
const EDITOR = '[role=dialog] .tiptap'
const words = (name: string, count: number) => Array.from({ length: count }, (_, i) => `${name}${i}`)

/** Written so that a word inside another one does not count, and each word has to be there once. */
const countOf = (text: string, word: string) => text.split(/[^\w]+/).filter((w) => w === word).length

describe('both write in the same note', () => {
  let a: Person
  let b: Person
  let id: string

  const openTogether = async (title: string, ...content: object[]) => {
    const note = await admin
      .from('notes')
      .insert({ title, content: { type: 'doc', content } as unknown as Json })
      .select()
      .single()
      .throwOnError()
    id = note.data.id
    ;[a, b] = await Promise.all([Person.signedIn('a', '#/notes'), Person.signedIn('b', '#/notes')])
    await Promise.all([a.openNote(title), b.openNote(title)])
  }
  const goToFirstLineEnd = async (person: Person) => {
    await person.focusEnd(EDITOR, 'Home')
    await person.press('End')
    await person.letCursorSettle()
  }
  const savedText = async () => {
    const [note] = await find('notes', { id })
    return [...JSON.stringify(note.content).matchAll(/"text": ?"([^"]*)"/g)].map((m) => m[1]).join('\n')
  }
  /** Waits until both windows and the database have the same text with every word exactly once. */
  const expectAll = async (expected: string[]) => {
    const problems = async () => {
      const texts = await Promise.all([savedText(), a.noteText(), b.noteText()])
      // With the whole text, or nobody can tell a lost word from one that stuck to another
      return texts.flatMap((text) => {
        const wrong = expected.filter((word) => countOf(text, word) !== 1)
        return wrong.length > 0 ? [`${wrong.join(', ')} in: ${text}`] : []
      })
    }
    await expect.poll(problems, { timeout: 15_000 }).toEqual([])
    const [inA, inB] = await Promise.all([a.noteText(), b.noteText()])
    expect(inA).toBe(inB)
  }
  /** The server gets the request, but its answer needs longer, or never arrives. */
  const changeAnswers = (person: Person, delay: number, lost: number) =>
    person.page.evaluate(
      (ms, count) => {
        const realFetch = window.fetch
        let left = count
        window.fetch = async (input, init) => {
          const answer = await realFetch(input, init)
          if (init?.method !== 'PATCH') return answer
          await new Promise((resolve) => setTimeout(resolve, ms))
          if (left-- > 0) throw new TypeError('Failed to fetch')
          return answer
        }
      },
      delay,
      lost
    )

  afterEach(() => Promise.all([a.leave(), b.leave()]))

  it('at the same time in different lines', async () => {
    await openTogether('Two lines', paragraph('Top'), paragraph('Bottom'))
    await Promise.all([goToFirstLineEnd(a), b.focusEnd(EDITOR)])
    const [mine, theirs] = [words('a', 25), words('b', 25)]
    await Promise.all([a.type(` ${mine.join(' ')}`, 45), b.type(` ${theirs.join(' ')}`, 45)])
    await expectAll([...mine, ...theirs])
    const [top, bottom] = (await savedText()).split('\n')
    expect([top, bottom]).toEqual([`Top ${mine.join(' ')}`, `Bottom ${theirs.join(' ')}`])
    expect([...a.errors, ...b.errors]).toEqual([])
  })

  it('at the same time in the same place, without tearing words apart', async () => {
    await openTogether('One line', paragraph('Start'))
    await Promise.all([a.focusEnd(EDITOR), b.focusEnd(EDITOR)])
    const [mine, theirs] = [words('alpha', 15), words('beta', 15)]
    await Promise.all([a.type(` ${mine.join(' ')} `, 40), b.type(` ${theirs.join(' ')} `, 55)])
    await expectAll([...mine, ...theirs])
  })

  it('with slow answers from the server', async () => {
    await openTogether('Slow', paragraph('Top'), paragraph('Bottom'))
    await Promise.all([changeAnswers(a, 1200, 0), changeAnswers(b, 700, 0)])
    await Promise.all([goToFirstLineEnd(a), b.focusEnd(EDITOR)])
    const [mine, theirs] = [words('a', 12), words('b', 12)]
    // With pauses, so that several saves are on the way
    await Promise.all([a.type(` ${mine.join(' ')}`, 110), b.type(` ${theirs.join(' ')}`, 130)])
    await expectAll([...mine, ...theirs])
  })

  it('and an answer of the server gets lost', async () => {
    await openTogether('Lost answer', paragraph('Start'))
    await changeAnswers(a, 0, 1)
    await a.writeInNote(' first')
    await expect.poll(savedText).toContain('first')
    await b.writeInNote(' other')
    await a.writeInNote(' second')
    await expectAll(['Start', 'first', 'second', 'other'])
  })

  it('while one of them has no connection', async () => {
    await openTogether('Shopping', paragraph('Milk'))
    await a.page.setOfflineMode(true)
    await a.focusEnd(EDITOR)
    await a.press('Enter')
    await a.type('Bread')
    await b.focusEnd(EDITOR)
    await b.press('Enter')
    await b.type('Eggs')
    await expect.poll(savedText).toContain('Eggs')

    // Closed and opened again, the note still shows what was written
    await a.closeWindow()
    await a.sees('Your changes are kept')
    await a.openNote('Shopping')
    expect(await a.noteText()).toContain('Bread')
    await a.focusEnd(EDITOR)
    await a.type(' rolls')

    await a.page.setOfflineMode(false)
    await expectAll(['Milk', 'Bread', 'rolls', 'Eggs'])
  })

  it('and tick entries of a list that the other one adds to', async () => {
    const entry = (text: string) => ({ type: 'taskItem', attrs: { checked: false }, content: [paragraph(text)] })
    await openTogether('Packing', { type: 'taskList', content: [entry('Tent'), entry('Lamp')] })
    await b.focusEnd(EDITOR)
    await Promise.all([
      a.page.click(`${EDITOR} li:first-child input[type=checkbox]`),
      b.press('Enter').then(() => b.type('Rope', 60)),
    ])
    await expectAll(['Tent', 'Lamp', 'Rope'])
    const isTicked = (person: Person) => person.page.$$eval(`${EDITOR} li input`, (all) => all.map((i) => (i as HTMLInputElement).checked))
    await expect.poll(() => isTicked(a)).toEqual([true, false, false])
    await expect.poll(() => isTicked(b)).toEqual([true, false, false])

    // Nobody answers the other one's changes for ever
    await sleep(600)
    const [before] = await find('notes', { id })
    await sleep(1500)
    expect((await find('notes', { id }))[0].updated_at).toBe(before.updated_at)
  })
})
