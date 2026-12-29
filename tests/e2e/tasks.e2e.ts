import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { admin, e2e, find, Person, sleep, useBrowser } from './people'

useBrowser()

const TITLE = '[role=dialog] [aria-label="Task title"]'
const DESCRIPTION = '[role=dialog] [aria-label="Description and notes"]'

describe('tasks, seen by two people at once', () => {
  let a: Person
  let b: Person
  beforeAll(async () => {
    ;[a, b] = await Promise.all([Person.signedIn('a'), Person.signedIn('b')])
  })
  afterAll(async () => {
    expect([...a.errors, ...b.errors]).toEqual([])
    await Promise.all([a.leave(), b.leave()])
  })

  it('a new task and its tick reach the other person', async () => {
    await a.addTask('Buy milk')
    await b.sees('Buy milk')
    expect(await find('tasks', { title: 'Buy milk' })).toMatchObject([{ created_by: e2e.userIds.a }])

    await b.clickTask('Buy milk', '[aria-label="Mark as complete"]')
    await expect.poll(() => a.tasks(true)).toContain('Buy milk')
    await b.clickTask('Buy milk', '[aria-label="Mark as incomplete"]')
    await expect.poll(() => a.tasks()).toContain('Buy milk')
  })

  it('both can work in the same open task without losing anything', async () => {
    await Promise.all([a.clickTask('Buy milk'), b.clickTask('Buy milk')])
    await a.focusEnd(TITLE)
    await a.type(' and bread')
    await expect.poll(() => b.page.$eval(TITLE, (e) => (e as HTMLTextAreaElement).value)).toBe('Buy milk and bread')

    await b.page.focus('[role=dialog] [placeholder^="Add a subtask"]')
    await b.type('Oat milk')
    await b.press('Enter')
    await expect
      .poll(() => a.page.$$eval('[aria-label="Subtask title"]', (all) => all.map((e) => (e as HTMLInputElement).value)))
      .toEqual(['Oat milk'])

    await a.focusEnd(TITLE)
    await b.page.focus(DESCRIPTION)
    await Promise.all([a.type(' today', 60), b.type('From the corner shop', 25)])
    await expect
      .poll(() => find('tasks', { title: 'Buy milk and bread today', notes: 'From the corner shop' }))
      .toHaveLength(1)
    await Promise.all([a.closeWindow(), b.closeWindow()])
  })

  it('a finished weekly task leaves one open copy, for both', async () => {
    const { data: task } = await admin
      .from('tasks')
      .insert({ title: 'Water plants', recurrence_rule: 'WEEKLY', due_date: '2026-12-28', position: -50 })
      .select()
      .single()
      .throwOnError()
    await admin.from('tasks').insert({ title: 'Balcony', parent_task_id: task.id, is_completed: true })
    await a.sees('Water plants')
    await sleep(300)
    await a.clickTask('Water plants', '[aria-label="Mark as complete"]')

    await expect.poll(() => find('tasks', { title: 'Water plants', is_completed: true })).toMatchObject([{ id: task.id }])
    const [next] = await find('tasks', { title: 'Water plants', is_completed: false })
    expect(next.recurrence_rule).toBe('WEEKLY')
    expect(next.due_date! > '2026-12-28').toBe(true)
    expect(await find('tasks', { parent_task_id: next.id })).toMatchObject([{ title: 'Balcony', is_completed: false }])

    await expect.poll(async () => (await b.tasks()).filter((t) => t === 'Water plants')).toHaveLength(1)
    await expect.poll(async () => (await b.tasks(true)).filter((t) => t === 'Water plants')).toHaveLength(1)
  })

  it('a new order reaches the other person and stays', async () => {
    const order = async (person: Person) => (await person.tasks()).filter((title) => title.startsWith('Order')).join()
    // In a folder, where no test that runs at the same time adds a row during the move
    const { data: folder } = await admin.from('folders').insert({ name: 'Ranking' }).select().single().throwOnError()
    const rows = [1, 2, 3].map((n) => ({ title: `Order ${n}`, folder_id: folder.id, position: -500 + n }))
    await admin.from('tasks').insert(rows).throwOnError()
    await Promise.all([a, b].map((person) => person.goTo(`#/folder/${folder.id}`)))
    await Promise.all([a.sees('Order 3'), b.sees('Order 3')])
    await sleep(300)

    await a.page.evaluate(() => {
      const row = [...document.querySelectorAll<HTMLElement>('[data-task-item]')].find((r) => r.innerText.includes('Order 1'))
      row?.querySelector<HTMLElement>('[aria-label="Drag task to reorder"]')?.focus()
    })
    for (const key of ['Space', 'ArrowDown', 'Space'] as const) {
      await a.press(key)
      await sleep(300)
    }
    await expect.poll(() => order(b)).toBe('Order 2,Order 1,Order 3')
    await b.page.reload()
    await expect.poll(() => order(b)).toBe('Order 2,Order 1,Order 3')
    await Promise.all([a, b].map((person) => person.goTo('#/tasks')))
  })

  it('deleting, undoing and deleting for good work for both, with subtasks', async () => {
    const moveToBin = async () => {
      await a.clickTask('Buy milk')
      await sleep(400)
      await a.click('Delete Task')
      await sleep(400)
      await a.click('Move to Bin')
      await a.sees('Moved to the Recycle Bin') // the message before this one has an Undo button, too
      await b.seesNo('Buy milk')
    }
    await moveToBin()
    await a.click('Undo')
    await b.sees('Buy milk and bread today')
    await expect.poll(() => find('tasks', { title: 'Oat milk' })).toMatchObject([{ deleted_at: null }])

    await sleep(600)
    await moveToBin()
    await b.goTo('#/recycle-bin')
    await b.page.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.innerText.startsWith('Tasks ('))?.click())
    await b.sees('Buy milk')
    await b.click('Delete Buy milk and bread today permanently')
    await sleep(400)
    await b.click('Delete Forever')
    await expect.poll(() => find('tasks', { title: 'Buy milk and bread today' })).toEqual([])
    expect(await find('tasks', { title: 'Oat milk' })).toEqual([])
  })
})
