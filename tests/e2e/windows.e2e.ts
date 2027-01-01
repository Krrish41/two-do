import type { HTTPRequest } from 'puppeteer'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { admin, find, paragraph, Person, sleep, useBrowser } from './people'

useBrowser()

const addTask = async (title: string, position = -40_000) =>
  (await admin.from('tasks').insert({ title, position }).select().single().throwOnError()).data
const valueOf = ({ page }: Person, selector: string) => page.$eval(selector, (field) => (field as HTMLInputElement).value)

describe('windows and lists', () => {
  let a: Person
  beforeAll(async () => {
    await addTask('Window test')
    a = await Person.signedIn('a')
  })
  afterAll(() => a.leave())

  it('the page can be used the moment a window closes', async () => {
    await a.clickTask('Window test')
    await sleep(500)
    // What lies under the middle of the page after Escape, picture by picture, until it is the page again
    const waited = await a.page.evaluate(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      const start = performance.now()
      const isPage = () => document.querySelector('main')!.contains(document.elementFromPoint(innerWidth / 2, innerHeight / 2))
      while (!isPage() && performance.now() - start < 3000) await new Promise(requestAnimationFrame)
      return performance.now() - start
    })
    expect(waited).toBeLessThan(250)
  })

  it('a click beside an open list closes the list and not the window', async () => {
    await a.clickTask('Window test')
    await sleep(500)
    await a.click('No Folder')
    await sleep(300)
    await a.page.mouse.click(300, 400)
    await sleep(500)
    expect(await a.page.$$eval('[role=dialog]', (windows) => windows.length)).toBe(1)
    expect(await a.page.$('[role=dialog] [aria-expanded=true]')).toBeNull()
    await a.page.mouse.click(300, 400)
    await a.page.waitForSelector('[role=dialog]', { hidden: true })
  })

  it('Escape in a list gives the focus back to its button', async () => {
    await a.clickTask('Window test')
    await sleep(500)
    await a.page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('[role=dialog] button')].find((b) => b.innerText.trim() === 'No Folder')!.focus()
    )
    await a.press('Enter')
    await sleep(300)
    await a.press('Tab')
    await a.press('Escape')
    await sleep(700)
    // The button itself. The entry in the list, which is gone by now, has the same text.
    const focused = () =>
      a.page.evaluate(() => [document.activeElement!.ariaExpanded, (document.activeElement as HTMLElement).innerText.trim()])
    expect(await focused()).toEqual(['false', 'No Folder'])
    await a.closeWindow()
  })

  it('a subtask that was typed and not added is added when the window closes', async () => {
    await a.clickTask('Window test')
    await a.page.type('[placeholder="Add a subtask..."]', 'Almost forgotten')
    await a.closeWindow()
    await expect.poll(() => find('tasks', { title: 'Almost forgotten' })).toHaveLength(1)
  })

  it('a folder without a name is not made, and the field says why until there is one', async () => {
    const name = '[placeholder^="e.g. Travel"]'
    const right = { says: null, isInvalid: false, hasFocus: true, isRequired: true, hasBubble: false }
    const wrong = { ...right, says: 'Please give the folder a name.', isInvalid: true }
    await a.click('New folder')
    await a.page.waitForSelector(name)
    await sleep(500)
    await a.type(' ')
    expect(await a.field(name)).toEqual(right)

    await a.page.click('[role=dialog] [type=submit]')
    await expect.poll(() => a.field(name)).toEqual(wrong)
    await a.type(' ')
    expect(await a.field(name)).toEqual(wrong)
    await a.type('Named at last')
    expect(await a.field(name)).toEqual(right)
    await a.press('Enter')
    await a.page.waitForSelector('[role=dialog]', { hidden: true })
    await expect.poll(() => find('folders', { name: 'Named at last' })).toHaveLength(1)
  })

  it('a double click makes one folder and one note', async () => {
    await a.click('New folder')
    await sleep(500)
    await a.type('Made once')
    await a.doubleClick('Create Folder')
    await sleep(1200)
    expect(await find('folders', { name: 'Made once' })).toHaveLength(1)

    await a.goTo('#/notes')
    // Counted here and not in the database, because the other tests make notes at the same time
    let created = 0
    const count = (request: HTTPRequest) => void (request.method() === 'POST' && /\/rest\/v1\/notes\b/.test(request.url()) && created++)
    a.page.on('request', count)
    await a.doubleClick('New Note')
    await sleep(1500)
    a.page.off('request', count)
    expect(created).toBe(1)
    await a.closeWindow()
    await a.goTo('#/tasks')
  })

  it('a double click on the bin of a note leaves the next note alone, which comes up in its place', async () => {
    await admin.from('notes').insert([0, 1, 2].map((i) => ({ title: `Twice ${i}`, content: paragraph('Text') }))).throwOnError()
    await a.goTo('#/notes')
    await a.sees('Twice 2')
    await a.press('/')
    await a.type('Twice')
    const shown = () => a.page.$$eval('main h4', (titles) => titles.map((title) => title.textContent))
    await expect.poll(shown).toHaveLength(3)
    const [first, ...others] = await shown()
    await a.doubleClick(`Move ${first} to the Recycle Bin`)
    await expect.poll(shown).toEqual(others)
    await sleep(800) // the time a second one would need
    expect(await shown()).toEqual(others)
    const { data } = await admin.from('notes').select('title').like('title', 'Twice %').not('deleted_at', 'is', null).throwOnError()
    expect(data).toEqual([{ title: first }])
    await a.goTo('#/tasks')
  })

  it('a name that another tag has is refused with a message, and what was typed stays', async () => {
    await admin.from('tags').insert([{ name: 'occupied', color: '#8B5CF6' }, { name: 'spare', color: '#8B5CF6' }]).throwOnError()
    await a.sees('#spare')
    await a.click('New tag')
    await a.page.type('[aria-label="Name of the new tag"]', 'Occupied')
    await a.click('Save')
    await a.isToldThat(/#occupied already exists/)
    expect(await valueOf(a, '[role=dialog] input')).toBe('Occupied')
    await a.closeWindow()

    await a.click('Manage tags')
    await sleep(400)
    await a.click('Edit tag spare')
    await a.page.$eval('[aria-label="Tag name"]', (field) => (field as HTMLInputElement).select())
    await a.type('occupied')
    await a.click('Save')
    await sleep(300)
    expect(await valueOf(a, '[aria-label="Tag name"]')).toBe('occupied')
    await a.closeWindow()
    expect(await find('tags', { name: 'spare' })).toHaveLength(1)
  })

  it('the filter button shows that the tasks are sorted in another way', async () => {
    const look = () =>
      a.page.evaluate(() => [...document.querySelectorAll('main button')].find((b) => b.textContent === 'Sort & FilterFilter')!.className)
    const before = await look()
    await a.click('Sort & FilterFilter')
    await sleep(300)
    await a.click('Title')
    await a.closeWindow()
    expect(await look()).not.toBe(before)
    await a.click('Sort & FilterFilter')
    await sleep(300)
    await a.click('Reset All')
    await a.closeWindow()
    expect(await look()).toBe(before)
  })
})

/** From now on the server refuses new tasks (POST) or changes to tasks (PATCH). */
const refuseTasks = ({ page }: Person, afterMs = 0, refused = 'POST') =>
  page.evaluate(
    (wait, method) => {
      const send = window.fetch
      window.fetch = async (input, init) => {
        if (init?.method !== method || !String(input).includes('/rest/v1/tasks')) return send(input, init)
        await new Promise((resolve) => setTimeout(resolve, wait))
        return new Response('{"message":"refused"}', { status: 403, headers: { 'content-type': 'application/json' } })
      }
    },
    afterMs,
    refused
  )

describe('what an open window says', () => {
  const windowText = ({ page }: Person) => page.$eval('[role=dialog]', (dialog) => (dialog as HTMLElement).innerText)

  it('a task is not called saved while its title is empty or refused', async () => {
    await addTask('Honest title')
    const a = await Person.signedIn('a')
    await a.clickTask('Honest title')
    await sleep(500)
    expect(await windowText(a)).toContain('Saved')

    await a.page.$eval('[aria-label="Task title"]', (field) => (field as HTMLTextAreaElement).select())
    await a.press('Backspace')
    await expect.poll(() => windowText(a)).toContain('Not saved')
    expect(await find('tasks', { title: 'Honest title' })).toHaveLength(1)

    await a.type('Honest again')
    await expect.poll(() => find('tasks', { title: 'Honest again' })).toHaveLength(1)
    await expect.poll(() => windowText(a)).toContain('Saved')

    await refuseTasks(a, 0, 'PATCH')
    await a.type(', refused')
    await a.isToldThat(/Couldn't save/)
    await expect.poll(() => windowText(a)).toContain('Not saved')
    expect(await valueOf(a, '[aria-label="Task title"]')).toBe('Honest again, refused')
    await a.leave()
  })

  it('a note that lies in the Bucket List says so in its folder field', async () => {
    const [bucketList] = await find('folders', { slug: 'bucket-list' })
    await admin
      .from('notes')
      .insert({ title: 'Dream in a note', folder_id: bucketList.id, content: paragraph('Northern lights') })
      .throwOnError()
    const a = await Person.signedIn('a', '#/notes')
    await a.openNote('Dream in a note')
    expect(await windowText(a)).toContain('Bucket List')
    expect(await windowText(a)).not.toContain('No Folder')
    await a.leave()
  })
})

describe('the field for new tasks', () => {
  const chosenPriority = ({ page }: Person) =>
    page.$$eval('main form [aria-label=Priority] button', (all) => all.findIndex((b) => b.ariaPressed === 'true'))

  it('keeps what was typed while another page is open', async () => {
    const a = await Person.signedIn('a')
    await a.press('n')
    await a.type('Half a task')
    await a.goTo('#/today')
    expect(await valueOf(a, '[data-shortcut="new"]')).toBe('')
    await a.goTo('#/tasks')
    expect(await valueOf(a, '[data-shortcut="new"]')).toBe('Half a task')
    await a.leave()
  })

  it('has the text and the priority again when the server refuses the task', async () => {
    const a = await Person.signedIn('a')
    await refuseTasks(a)
    await a.press('n')
    await a.type('Refused for good')
    await a.page.click('main form [title="Medium priority"]')
    await a.page.click('main form [type=submit]')
    await a.isToldThat(/Couldn't add/)
    expect(await valueOf(a, '[data-shortcut="new"]')).toBe('Refused for good')
    expect(await chosenPriority(a)).toBe(2)
    await a.leave()
  })

  it('has the date, the folder and the Bucket List again when the server refuses the task', async () => {
    await admin.from('folders').insert({ name: 'Chosen before' }).throwOnError()
    const a = await Person.signedIn('a')
    await a.sees('Chosen before')
    await refuseTasks(a)
    const options = () => a.page.$eval('main form', (form) => (form as HTMLElement).innerText)
    await a.click('Due Date')
    await a.click('Tomorrow')
    await a.click('Folder')
    await a.click('Chosen before')
    await sleep(500)
    const chosen = await options()
    expect(chosen).toContain('Chosen before')
    expect(chosen).not.toContain('Due Date')

    await a.press('n')
    await a.type('Refused with a date')
    await a.press('Enter')
    await a.isToldThat(/Couldn't add/)
    await expect.poll(options).toBe(chosen)

    const isForBucketList = () => a.page.$eval('main form [title*="Bucket List dream"]', (button) => button.ariaPressed)
    await a.page.click('main form [title*="Bucket List dream"]')
    expect(await isForBucketList()).toBe('true')
    await a.page.click('main form [type=submit]')
    await expect.poll(isForBucketList).toBe('true')
    expect(await valueOf(a, '[data-shortcut="new"]')).toBe('Refused with a date')
    await a.leave()
  })

  it('leaves the next task alone when the one before is refused late', async () => {
    const a = await Person.signedIn('a')
    await refuseTasks(a, 1500)
    await a.press('n')
    await a.type('Refused late')
    await a.page.click('main form [title="Low priority"]')
    await a.page.focus('[data-shortcut="new"]')
    await a.press('Enter')
    await a.type('The next one')
    await a.page.click('main form [title="Medium priority"]')
    await a.isToldThat(/Couldn't add/)
    await sleep(300)
    expect(await valueOf(a, '[data-shortcut="new"]')).toBe('The next one')
    expect(await chosenPriority(a)).toBe(2)
    await a.leave()
  })
})

describe('long lists', () => {
  it('are drawn as far as they are seen, and completely on the way down', async () => {
    // In a folder, or they would push the tasks of the other tests off the screen
    const { data: folder } = await admin.from('folders').insert({ name: 'Archive' }).select().single().throwOnError()
    const rows = Array.from({ length: 90 }, (_, i) => ({ title: `Long list ${i}`, folder_id: folder.id, position: 3000 + i }))
    await admin.from('tasks').insert(rows).throwOnError()
    const a = await Person.signedIn('a', `#/folder/${folder.id}`)
    await a.page.waitForSelector('main [data-task-item]')
    const drawn = () => a.page.$$eval('main [data-task-item]', (all) => all.length)
    expect(await drawn()).toBeLessThan(50)

    // Nothing empty comes into view while scrolling
    const empty = await a.page.evaluate(async () => {
      const places: number[] = []
      for (let y = 0; y < 6000; y += 300) {
        window.scrollTo(0, y)
        for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame)
        const last = [...document.querySelectorAll('main [data-task-item]')].at(-1)!.getBoundingClientRect().bottom
        if (last < innerHeight && y + innerHeight < document.documentElement.scrollHeight - 300) places.push(y)
      }
      return places
    })
    expect(empty).toEqual([])
    expect(await drawn()).toBeGreaterThanOrEqual(90)
    await admin.from('tasks').delete().eq('folder_id', folder.id).throwOnError()
    await a.leave()
  })
})
