import { describe, expect, it } from 'vitest'
import { admin, asUser, e2e, find, paragraph, Person, sleep, useBrowser } from './people'

useBrowser()

const addTask = async (fields: { title: string; [field: string]: unknown }) =>
  (await admin.from('tasks').insert({ position: -3000, ...fields }).select().single().throwOnError()).data
const addNote = async (title: string, text: string) =>
  (await admin.from('notes').insert({ title, content: paragraph(text) }).select().single().throwOnError()).data
const storedText = async (id: string) => JSON.stringify((await find('notes', { id }))[0].content)

const DONE = '[aria-label="Mark as complete"]'

describe('without a connection', () => {
  it('the app opens with everything that was there before', async () => {
    await addTask({ title: 'Known task' })
    await addNote('Known note', 'Known text')
    const a = await Person.signedIn('a')
    await a.sees('Known task')
    const address = a.page.url()
    await a.closeApp()
    await a.page.setOfflineMode(true)
    await a.page.goto(address)
    await a.sees('Known task')
    await a.sees('Offline')
    await a.goTo('#/notes')
    await a.openNote('Known note')
    expect(await a.noteText()).toContain('Known text')
    await a.leave()
  })

  it('changes stay and are sent when it is back', async () => {
    const [ticked, renamed, removed] = await Promise.all(
      ['Tick me', 'Rename me', 'Remove me'].map((title) => addTask({ title }))
    )
    const [a, b] = await Promise.all([Person.signedIn('a'), asUser('b')])
    await a.sees('Remove me')
    await a.page.setOfflineMode(true)

    await a.addTask('Added offline')
    await a.clickTask('Tick me', DONE)
    await a.clickTask('Rename me')
    await a.focusEnd('[role=dialog] [aria-label="Task title"]')
    await a.type(' now')
    await a.page.focus('[role=dialog] [placeholder^="Add a subtask"]')
    await a.type('First step')
    await a.press('Enter')
    await a.closeWindow()
    await a.clickTask('Remove me')
    await sleep(400)
    await a.click('Delete Task')
    await sleep(400)
    await a.click('Move to Bin')
    // The other person changes something else in the same task meanwhile
    await b.from('tasks').update({ priority: 3 }).eq('id', renamed.id).throwOnError()

    await sleep(4000)
    const open = await a.tasks()
    expect(open).toEqual(expect.arrayContaining(['Added offline', 'Rename me now']))
    expect(open).not.toContain('Remove me')
    expect(open).not.toContain('Tick me')

    await a.page.setOfflineMode(false)
    await expect.poll(() => find('tasks', { title: 'Added offline' }), { timeout: 15_000 }).toHaveLength(1)
    await expect.poll(async () => (await find('tasks', { id: ticked.id }))[0].is_completed).toBe(true)
    await expect.poll(async () => (await find('tasks', { id: removed.id }))[0].deleted_at).not.toBeNull()
    await expect.poll(async () => (await find('tasks', { id: renamed.id }))[0]).toMatchObject({ title: 'Rename me now', priority: 3 })
    await expect.poll(() => find('tasks', { parent_task_id: renamed.id })).toMatchObject([{ title: 'First step' }])
    await a.clickTask('Rename me now')
    await expect
      .poll(() => a.page.$$eval('[role=dialog] button', (all) => all.find((x) => x.textContent === 'Urgent')?.ariaPressed))
      .toBe('true')
    await a.leave()
  })

  it('changes are not lost when the app is closed before they could be sent', async () => {
    const [task, note] = [await addTask({ title: 'Closed too early' }), await addNote('Diary', 'Monday')]
    const a = await Person.signedIn('a')
    await a.sees('Closed too early')
    const address = a.page.url()
    await sleep(1500)
    await a.page.setOfflineMode(true)
    await a.addTask('Typed on the train')
    await a.sees('Typed on the train')
    await a.clickTask('Closed too early', DONE)
    await a.goTo('#/notes')
    await a.openNote('Diary')
    await a.writeInNote(' and Tuesday')
    await a.closeWindow()
    await a.click('New Note')
    await a.page.waitForSelector('[role=dialog] .tiptap')
    await a.page.focus('[role=dialog] [aria-label="Note title"]')
    await a.type('Train idea')
    await a.writeInNote('Sell umbrellas')
    await sleep(600)
    await a.closeApp()
    await a.page.setOfflineMode(true)

    await a.page.goto(address)
    await a.sees('Typed on the train')
    await expect.poll(() => a.tasks()).not.toContain('Closed too early')
    await admin.from('notes').update({ content: paragraph('Sunday, Monday') }).eq('id', note.id).throwOnError()
    await a.closeApp()

    await a.page.setOfflineMode(false)
    await a.page.goto(address)
    await expect.poll(() => find('tasks', { title: 'Typed on the train' })).toHaveLength(1)
    await expect.poll(async () => (await find('tasks', { id: task.id }))[0].is_completed).toBe(true)
    await expect.poll(() => storedText(note.id)).toContain('Sunday, Monday and Tuesday')
    await expect.poll(() => find('notes', { title: 'Train idea' })).toHaveLength(1)
    const [idea] = await find('notes', { title: 'Train idea' })
    await expect.poll(() => storedText(idea.id)).toContain('Sell umbrellas')
    await sleep(1000)
    expect(await find('tasks', { title: 'Typed on the train' })).toHaveLength(1)
    await a.leave()
  })

  it('new tasks and notes outlive a folder and a tag that the other person deletes meanwhile', async () => {
    const { data: folder } = await admin.from('folders').insert({ name: 'Wine cellar' }).select().single().throwOnError()
    const { data: tag } = await admin.from('tags').insert({ name: 'wine', color: '#EC4899' }).select().single().throwOnError()
    const daily = await addTask({ title: 'Check the door', folder_id: folder.id, recurrence_rule: 'DAILY' })
    const a = await Person.signedIn('a', `#/folder/${folder.id}`)
    await a.sees('Check the door')
    await a.page.setOfflineMode(true)
    await a.addTask('Buy a shelf')
    await a.sees('Buy a shelf')
    await a.clickTask('Check the door', DONE)
    await a.goTo('#/notes')
    await a.click('Wine cellar')
    await a.click('New Note')
    await a.page.waitForSelector('[role=dialog] .tiptap')
    await a.page.focus('[role=dialog] [aria-label="Note title"]')
    await a.type('Stock')
    await a.writeInNote('Twelve bottles #wine')
    await a.closeWindow()
    await sleep(1500)

    await Promise.all([
      admin.from('folders').delete().eq('id', folder.id).throwOnError(),
      admin.from('tags').delete().eq('id', tag.id).throwOnError(),
    ])
    await a.page.setOfflineMode(false)
    await expect.poll(() => find('tasks', { title: 'Buy a shelf' }), { timeout: 15_000 }).toMatchObject([{ folder_id: null }])
    await expect.poll(() => find('notes', { title: 'Stock' })).toMatchObject([{ folder_id: null }])
    const [stock] = await find('notes', { title: 'Stock' })
    await expect.poll(() => storedText(stock.id)).toContain('Twelve bottles')
    await expect.poll(() => find('tasks', { title: 'Check the door', is_completed: false })).toHaveLength(1)
    expect((await find('tasks', { id: daily.id }))[0].is_completed).toBe(true)
    await a.sees('Stock')
    expect(await a.text()).not.toContain("Couldn't")
    await a.leave()
  })

  it('a new tag stays on its note when the other person made the same one and the app is closed in between', async () => {
    const note = await addNote('Ideas', 'For later')
    const a = await Person.signedIn('a', '#/notes')
    await a.openNote('Ideas')
    await a.page.setOfflineMode(true)
    await a.writeInNote(' #balcony')
    await a.sees('#balcony')
    await a.closeWindow()
    const { data: theirs } = await admin.from('tags').insert({ name: 'balcony', color: '#EC4899' }).select().single().throwOnError()
    await a.closeApp()

    // The app is closed again right after the tag was sent, and before its link to the note was
    await a.page.evaluateOnNewDocument(() => {
      const send = window.fetch
      window.fetch = (input, init) =>
        /note_tags/.test(String(input)) && init?.method === 'POST' && !sessionStorage.getItem('second start')
          ? Promise.reject(new TypeError('Failed to fetch'))
          : send(input, init)
    })
    await a.page.setOfflineMode(false)
    await a.page.goto(e2e.siteUrl)
    await sleep(2500)
    await a.closeApp()
    expect(await find('note_tags', { note_id: note.id })).toEqual([])

    await a.page.goto(e2e.siteUrl)
    await a.page.evaluate(() => sessionStorage.setItem('second start', 'yes'))
    await a.page.reload()
    await expect.poll(() => find('note_tags', { note_id: note.id })).toMatchObject([{ tag_id: theirs.id }])
    await a.goTo('#/notes')
    await a.sees('#balcony')
    expect(await a.text()).not.toContain("Couldn't")
    await a.leave()
  })

  it('changes of a tab that was closed too early are sent by another open one', async () => {
    await addTask({ title: 'In both tabs' })
    const a = await Person.signedIn('a')
    await a.sees('In both tabs')
    const address = a.page.url()
    await sleep(1500)
    await a.page.setOfflineMode(true)
    await a.addTask('From the first tab')
    await a.sees('From the first tab')

    const second = await a.page.browserContext().newPage()
    await second.goto(address)
    await second.waitForSelector('[data-task-item]')
    await sleep(500)
    expect(await find('tasks', { title: 'From the first tab' })).toEqual([])
    await a.closeApp()
    await expect.poll(() => find('tasks', { title: 'From the first tab' })).toHaveLength(1)
    await a.leave()
  })

  it('a repeating task gets one new copy, also when the answer of the server is lost', async () => {
    const task = await addTask({ title: 'Clean filter', recurrence_rule: 'DAILY' })
    const a = await Person.signedIn('a')
    await a.sees('Clean filter')
    await a.page.evaluate(() => {
      const realFetch = window.fetch
      let left = 1
      window.fetch = async (input, init) => {
        const answer = await realFetch(input, init)
        if (init?.method === 'PATCH' && left-- > 0) throw new TypeError('Failed to fetch')
        return answer
      }
    })
    await a.clickTask('Clean filter', DONE)
    await expect.poll(async () => (await find('tasks', { id: task.id }))[0].is_completed).toBe(true)
    await sleep(6000)
    const open = await find('tasks', { title: 'Clean filter', is_completed: false })
    expect(open).toMatchObject([{ recurrence_rule: 'DAILY' }])
    expect((await a.tasks()).filter((title) => title === 'Clean filter')).toHaveLength(1)
    await a.leave()
  })

  it('unticking a repeating task spares a next one that the other person has worked on', async () => {
    // Both are there from the start. While another test adds a thousand tasks, live news can take longer than a test waits.
    const online = await addTask({ title: 'Shop online', recurrence_rule: 'WEEKLY' })
    const offline = await addTask({ title: 'Shop offline', recurrence_rule: 'WEEKLY' })
    const [a, b] = await Promise.all([Person.signedIn('a'), asUser('b')])
    for (const [task, isOffline] of [[online, false], [offline, true]] as const) {
      const { title } = task
      await a.clickTask(title, DONE)
      await expect.poll(async () => (await find('tasks', { id: task.id }))[0].is_completed).toBe(true)
      const [next] = await find('tasks', { title, is_completed: false })
      await sleep(500)
      await a.page.setOfflineMode(isOffline)
      await b.from('tasks').insert({ title: `Cinnamon for ${title}`, parent_task_id: next.id }).throwOnError()
      await sleep(1000)
      await a.clickTask(title, '[aria-label="Mark as incomplete"]')
      const getShown = async () => (await a.tasks()).filter((shown) => shown === title)
      if (isOffline) {
        await sleep(1000)
        expect(await getShown()).toHaveLength(1)
        await a.page.setOfflineMode(false)
        await a.isToldThat(/changed in the meantime/)
      }
      await expect.poll(async () => (await find('tasks', { id: task.id }))[0]).toMatchObject({ is_completed: false, recurrence_rule: null })
      await expect.poll(getShown).toHaveLength(2)
      expect(await find('tasks', { id: next.id })).toMatchObject([{ recurrence_rule: 'WEEKLY' }])
      expect(await find('tasks', { title: `Cinnamon for ${title}` })).toHaveLength(1)
    }
    await a.leave()
  })

  it('both finish a repeating task, and what one of them has added to the next one meanwhile is not lost', async () => {
    const task = await addTask({ title: 'Clean the car', recurrence_rule: 'WEEKLY' })
    const [a, b] = await Promise.all([Person.signedIn('a'), asUser('b')])
    await a.sees('Clean the car')
    await a.page.setOfflineMode(true)
    await a.clickTask('Clean the car', DONE)
    await sleep(1000) // the ticked one has left the open tasks, so the next one comes first
    await a.clickTask('Clean the car')
    await a.page.focus('[role=dialog] [placeholder^="Add a subtask"]')
    await a.type('Buy wax')
    await a.press('Enter')
    await a.closeWindow()
    await b.from('tasks').insert({ title: 'Clean the car', recurrence_rule: 'WEEKLY' }).throwOnError()
    await b.from('tasks').update({ is_completed: true, completed_at: new Date().toISOString(), recurrence_rule: null }).eq('id', task.id).throwOnError()

    await a.page.setOfflineMode(false)
    await a.isToldThat(/You both finished "Clean the car"/)
    const getUnsent = () => a.page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('two_do_unsent:')))
    await expect.poll(getUnsent, { timeout: 15_000 }).toEqual([])
    expect(await find('tasks', { title: 'Buy wax' })).toHaveLength(1)
    expect(await find('tasks', { title: 'Clean the car', is_completed: false })).toHaveLength(2)
    await a.leave()
  })
})
