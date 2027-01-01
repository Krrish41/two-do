import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { admin, e2e, find, paragraph, Person, sleep, useBrowser } from './people'

useBrowser()

const storedText = async (id: string) => JSON.stringify((await find('notes', { id }))[0].content)

describe('deleted by the other person', () => {
  const addNote = async (title: string) =>
    (await admin.from('notes').insert({ title, content: paragraph('Start') }).select().single().throwOnError()).data
  const kept = async (text: string) =>
    (await find('notes', { title: 'Kept from a deleted note' })).filter((note) => JSON.stringify(note.content).includes(text))

  it('text for a note that is gone for good is kept in a new one, also after a restart', async () => {
    const note = await addNote('Doomed')
    const a = await Person.signedIn('a', '#/notes')
    await a.openNote('Doomed')
    await a.page.setOfflineMode(true)
    await a.writeInNote(' my precious words')
    await a.closeWindow()
    await a.closeApp()
    await admin.from('notes').delete().eq('id', note.id).throwOnError()
    await a.page.setOfflineMode(false)
    await a.page.goto(e2e.siteUrl)
    await a.page.waitForSelector('aside')
    await a.isToldThat(/kept in a new one/)
    await expect.poll(() => kept('my precious words')).toHaveLength(1)
    await a.click('Open')
    await expect.poll(a.noteText).toContain('Start my precious words')
    await a.leave()
  })

  it('the same while the note is open, and nothing is made without own words', async () => {
    const [note, untouched] = [await addNote('Fading'), await addNote('Untouched')]
    const a = await Person.signedIn('a', '#/notes')
    await a.openNote('Fading')
    await a.writeInNote(' half a thought')
    await admin.from('notes').delete().eq('id', note.id).throwOnError()
    await a.page.waitForSelector('[role=dialog]', { hidden: true })
    await expect.poll(() => kept('half a thought')).toHaveLength(1)

    await a.openNote('Untouched')
    await admin.from('notes').delete().eq('id', untouched.id).throwOnError()
    await a.isToldThat(/note was just deleted for good/)
    await sleep(800)
    expect((await kept('Start')).filter(({ content }) => !JSON.stringify(content).includes('Start '))).toEqual([])
    await a.leave()
  })

  it('a window that closes because of the other person says why, and can bring it back', async () => {
    const note = await addNote('Vanishing')
    const { data: task } = await admin.from('tasks').insert({ title: 'Vanishing task', position: -7000 }).select().single().throwOnError()
    const deleted_at = new Date().toISOString()
    const a = await Person.signedIn('a', '#/notes')
    await a.openNote('Vanishing')
    await admin.from('notes').update({ deleted_at }).eq('id', note.id).throwOnError()
    await a.isToldThat(/note was just moved to the Recycle Bin/)
    await a.goTo('#/tasks')
    await a.clickTask('Vanishing task')
    await admin.from('tasks').update({ deleted_at }).eq('id', task.id).throwOnError()
    await a.isToldThat(/task was just moved to the Recycle Bin/)
    await a.click('Restore')
    await expect.poll(() => find('tasks', { id: task.id })).toMatchObject([{ deleted_at: null }])
    await a.sees('Vanishing task')
    await a.leave()
  })
})

describe('notes, seen by two people at once', () => {
  let a: Person
  let b: Person
  let tripId: string
  beforeAll(async () => {
    ;[a, b] = await Promise.all([Person.signedIn('a', '#/notes'), Person.signedIn('b', '#/notes')])
  })
  afterAll(() => Promise.all([a.leave(), b.leave()]))

  it('a new note reaches the other person, its #hashtag becomes one tag', async () => {
    await a.click('New Note')
    await a.page.waitForSelector('[role=dialog] .tiptap')
    await a.page.focus('[role=dialog] [aria-label="Note title"]')
    await a.type('Trip')
    await a.writeInNote('Pack for #travel')
    await b.sees('Pack for #travel')
    await a.closeWindow()

    tripId = (await find('notes', { title: 'Trip' }))[0].id
    await expect.poll(() => find('note_tags', { note_id: tripId })).toHaveLength(1)
    // Not "#t", "#tr" and so on. Other test files make tags of their own at the same time.
    expect((await find('tags', {})).map((tag) => tag.name).filter((name) => name.startsWith('t'))).toEqual(['travel'])
  })

  it('both see what the other one types in the same open note', async () => {
    await Promise.all([a.openNote('Trip'), b.openNote('Trip')])
    await a.writeInNote(' and tickets')
    await expect.poll(b.noteText).toContain('and tickets')
    await b.writeInNote(' plus maps')
    await expect.poll(a.noteText).toContain('and tickets plus maps')

    // The two windows must not answer each other's changes for ever
    await sleep(800)
    const [before] = await find('notes', { id: tripId })
    await sleep(2000)
    expect((await find('notes', { id: tripId }))[0].updated_at).toBe(before.updated_at)
    expect([...a.errors, ...b.errors]).toEqual([])
    await b.closeWindow()
  })

  it('text typed right before the page is left is saved', async () => {
    await a.writeInNote(' last words')
    await a.page.reload()
    await expect.poll(() => storedText(tripId)).toContain('last words')
  })

  it('a note closed without a connection is sent when it is back', async () => {
    await a.openNote('Trip')
    await a.page.setOfflineMode(true)
    await a.writeInNote(' written offline')
    await a.closeWindow()
    await a.sees('Your changes are kept')

    await a.page.setOfflineMode(false)
    await expect.poll(() => storedText(tripId)).toContain('written offline')
    await b.sees('written offline')
  })

  it('and also if the connection breaks while an earlier save waits for its answer', async () => {
    await a.openNote('Trip')
    await a.page.evaluate(() => {
      const send = window.fetch
      window.fetch = async (input, init) => {
        const answer = await send(input, init)
        if (init?.method !== 'PATCH') return answer
        window.fetch = send
        document.body.dataset.answer = 'lost'
        return new Promise((_, reject) => init.signal?.addEventListener('abort', () => reject(init.signal?.reason)))
      }
    })
    await a.writeInNote(' first part')
    await a.page.waitForSelector('[data-answer=lost]')
    await a.page.setOfflineMode(true)
    await a.writeInNote(' second part')
    await a.closeWindow()
    await a.sees('Your changes are kept')
    await a.sees('first part second part')

    await a.page.setOfflineMode(false)
    await expect.poll(() => storedText(tripId)).toContain('first part second part')
  })

  it('a long note keeps its text when only the title changes', async () => {
    // Postgres leaves large unchanged columns out of the live message
    const words = Array.from({ length: 4000 }, (_, i) => `w${(i * 7919) % 99991}`).join(' ')
    const { data: note } = await admin
      .from('notes')
      .insert({ title: 'Long one', content: paragraph(`${words} THE END`) })
      .select()
      .single()
      .throwOnError()
    await b.sees('Long one')
    await admin.from('notes').update({ title: 'Long renamed' }).eq('id', note.id)

    await b.openNote('Long renamed')
    expect(await b.noteText()).toContain('THE END')
    await b.closeWindow()
    await sleep(700)
    expect(await storedText(note.id)).toContain('THE END')
  })

  it('a web address in a note opens with a click and is saved as plain text', async () => {
    const address = `${e2e.siteUrl}?from-a-note`
    const { data: note } = await admin
      .from('notes')
      .insert({ title: 'Links', content: paragraph(`Look at ${address} soon`) })
      .select()
      .single()
      .throwOnError()
    await a.openNote('Links')
    await a.writeInNote(' or later')
    await a.page.click('[role=dialog] .note-link')
    const opened = await a.page.browserContext().waitForTarget((target) => target.url().startsWith(address))
    await (await opened.page())?.close()
    await a.closeWindow()
    const saved = async () => (await find('notes', { id: note.id }))[0].content
    await expect.poll(saved).toEqual(paragraph(`Look at ${address} soon or later`))
  })

  it('a checklist can be ticked with the keyboard, and the box that is reached is marked', async () => {
    const items = ['Tent', 'Stove'].map((text) => ({ type: 'taskItem', attrs: { checked: false }, content: paragraph(text).content }))
    const content = { type: 'doc', content: [...paragraph('Camping').content, { type: 'taskList', content: items }] }
    const { data: note } = await admin.from('notes').insert({ title: 'Camping list', content }).select().single().throwOnError()
    await a.openNote('Camping list')
    await a.page.focus('[role=dialog] .tiptap')
    await a.press('Tab')
    const getFocused = () =>
      a.page.evaluate(() => {
        const box = document.activeElement as HTMLInputElement
        return [box.type, box.closest('li')?.innerText.trim(), getComputedStyle(box).outlineStyle]
      })
    expect(await getFocused()).toEqual(['checkbox', 'Tent', 'solid'])
    await a.press('Space')
    await expect.poll(() => storedText(note.id)).toContain('"checked":true')
    await a.closeWindow()
  })

  it('the same new tag from both at the same moment is linked for both', async () => {
    await admin.from('notes').insert(['Left', 'Right'].map((title) => ({ title, content: paragraph('Text') })))
    await Promise.all([a.openNote('Left'), b.openNote('Right')])
    await Promise.all([a.writeInNote(' #together'), b.writeInNote(' #together')])
    await sleep(900)
    await Promise.all([a.closeWindow(), b.closeWindow()])

    await expect.poll(() => find('tags', { name: 'together' })).toHaveLength(1)
    const [tag] = await find('tags', { name: 'together' })
    await expect.poll(() => find('note_tags', { tag_id: tag.id })).toHaveLength(2)
  })
})
