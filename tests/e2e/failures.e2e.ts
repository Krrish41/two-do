import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { admin, find, paragraph, Person, sleep, useBrowser } from './people'

useBrowser()

const TITLES = ['Healthy one', 'Damaged one', 'Healthy two', 'Nameless one', 'Broken inside']

/** The app starts again with a server that behaves in another way, as if nothing had been kept on this device. */
async function restart({ page }: Person, changeServer: () => void) {
  await page.evaluateOnNewDocument(changeServer)
  await page.evaluate(() => void indexedDB.deleteDatabase('two-do'))
  await page.reload()
  await page.waitForSelector('aside')
}

/** Refuses to send the folders, with a server that is well otherwise. */
function refuseFolders() {
  const send = window.fetch
  window.fetch = async (input, init) => {
    if (!String(input).includes('/rest/v1/folders?')) return send(input, init)
    return new Response('{"message":"refused"}', { status: 403, headers: { 'content-type': 'application/json' } })
  }
}

/** The notes, which can be many, take some seconds. */
function delayNotes() {
  const send = window.fetch
  window.fetch = async (input, init) => {
    if (String(input).includes('/rest/v1/notes?')) await new Promise((resolve) => setTimeout(resolve, 4000))
    return send(input, init)
  }
}

/** Refuses to send the lists until `isWellAgain` is set. */
function refuseLists() {
  const send = window.fetch
  window.fetch = async (input, init) => {
    const isRefused = !('isWellAgain' in window) && /\/rest\/v1\/(tasks|notes)\?/.test(String(input))
    if (!isRefused) return send(input, init)
    return new Response('{"message":"refused"}', { status: 403, headers: { 'content-type': 'application/json' } })
  }
}

/** Sends a title and a description that are no text, and a title that is missing. */
function damageRows() {
  const send = window.fetch
  window.fetch = async (input, init) => {
    const answer = await send(input, init)
    if (!/\/rest\/v1\/(tasks|notes)\?/.test(String(input))) return answer
    const text = (await answer.text())
      .replace('"Damaged one"', '42')
      .replace('"Description to break"', '42')
      .replace('"Nameless one"', 'null')
    return new Response(text || null, { status: answer.status, headers: answer.headers })
  }
}

describe('what goes wrong stays in its place', () => {
  beforeAll(async () => {
    await admin
      .from('tasks')
      .insert(TITLES.map((title) => ({ title, notes: title === 'Broken inside' ? 'Description to break' : null })))
      .throwOnError()
    await admin
      .from('notes')
      .insert(TITLES.slice(0, 4).map((title) => ({ title, content: paragraph(`Text of ${title}`) })))
      .throwOnError()
  })
  afterAll(async () => {
    await admin.from('tasks').delete().in('title', [...TITLES, 'Live one', 'Named at last']).throwOnError()
    await admin.from('notes').delete().in('title', TITLES).throwOnError()
  })

  it('a list that could not be loaded does not look like an empty one, and can be loaded again', async () => {
    const a = await Person.signedIn('a')
    await restart(a, refuseLists)
    await a.sees("Couldn't load your tasks")
    await sleep(6500) // the message at the bottom is gone by then
    expect(await a.text()).toContain("Couldn't load your tasks")
    expect(await a.text()).not.toContain('Loading...')

    // A single task that comes in live does not look like the whole list
    await admin.from('tasks').insert({ title: 'Live one' }).throwOnError()
    await a.sees('Live one')
    expect(await a.text()).toContain("Couldn't load your tasks")

    await a.goTo('#/recycle-bin')
    expect(await a.text()).toContain("Couldn't load your notes")
    expect(await a.text()).not.toContain('No deleted notes')

    await a.page.evaluate(() => void Object.assign(window, { isWellAgain: true }))
    await a.click('Try again')
    await a.seesNo("Couldn't load your notes")
    await a.goTo('#/tasks')
    await a.sees('Healthy one')
    await a.leave()
  })

  it('the page of a folder shows its tasks, also when the folders could not be loaded', async () => {
    const { data: folder } = await admin.from('folders').insert({ name: 'Nameless' }).select().single().throwOnError()
    await admin.from('tasks').insert({ title: 'Live one', folder_id: folder.id }).throwOnError()
    const a = await Person.signedIn('a', `#/folder/${folder.id}`)
    await restart(a, refuseFolders)
    await a.isToldThat(/Couldn't load your notes/)
    expect(await a.tasks()).toEqual(['Live one'])
    expect(await a.text()).toContain('1 open, 0 completed')
    expect(await a.text()).not.toContain('Loading...')
    await a.leave()
  })

  describe('the Bucket List', () => {
    let bucketListId: string
    beforeAll(async () => {
      bucketListId = (await find('folders', { slug: 'bucket-list' }))[0].id
      await admin.from('tasks').insert({ title: 'See whales', folder_id: bucketListId }).throwOnError()
    })
    afterAll(async () => {
      await admin.from('tasks').delete().eq('title', 'See whales').throwOnError()
    })

    it('is complete at the first visit before the notes have arrived, and never mixed with other tasks', async () => {
      const a = await Person.signedIn('a')
      await restart(a, delayNotes)
      await a.sees('Healthy one')
      expect(await a.text()).not.toContain('See whales')
      await a.goTo('#/bucket-list')
      const dreams = await a.tasks()
      expect(dreams).toContain('See whales')
      expect(dreams).not.toContain('Healthy one')
      await a.leave()
    })

    it('does not look empty when the folders could not be loaded, and no task goes astray', async () => {
      const a = await Person.signedIn('a', '#/bucket-list')
      await restart(a, refuseFolders)
      await a.sees("Couldn't load your Bucket List")
      expect(await a.text()).not.toContain('No bucket list items yet')
      await a.press('n')
      await a.type('See dolphins')
      await a.press('Enter')
      await sleep(500)
      expect(await find('tasks', { title: 'See dolphins' })).toEqual([])
      expect(await a.page.$eval('[data-shortcut="new"]', (field) => (field as HTMLInputElement).value)).toBe('See dolphins')

      await a.goTo('#/tasks')
      await a.clickTask('See whales')
      await sleep(400)
      await a.page.$$eval('[role=dialog] button', (all) => all.find((b) => b.innerText.startsWith('Add to Bucket'))!.click())
      await sleep(500)
      expect(await find('tasks', { title: 'See whales' })).toMatchObject([{ folder_id: bucketListId }])
      await a.leave()
    })
  })

  it('a task or a note that cannot be drawn leaves the others alone', async () => {
    const a = await Person.signedIn('a')
    await restart(a, damageRows)
    await a.sees('Healthy one')
    await a.sees('Healthy two')
    await a.sees("This task couldn't be shown")

    await a.goTo('#/notes')
    await a.sees('Healthy one')
    await a.sees('Healthy two')
    await a.sees("This note couldn't be shown")
    await a.leave()
  })

  it('a task and a note whose title is missing can be opened and get one', async () => {
    const a = await Person.signedIn('a')
    await restart(a, damageRows)
    const titleIn = (window: 'Task title' | 'Note title') =>
      a.page.$eval(`[aria-label="${window}"]`, (field) => (field as HTMLTextAreaElement).value)
    await a.clickTask('Untitled')
    expect(await titleIn('Task title')).toBe('')
    await a.page.focus('[aria-label="Task title"]')
    await a.type('Named at last')
    await expect.poll(() => find('tasks', { title: 'Named at last' })).toHaveLength(1)
    await a.closeWindow()

    // Found by its text, because other tests make notes without a title at the same time
    await a.goTo('#/notes')
    await a.sees('Text of Nameless one')
    await a.page.$$eval('main p', (all) => all.find((p) => p.textContent === 'Text of Nameless one')!.click())
    await a.page.waitForSelector('[role=dialog] .tiptap')
    expect(await titleIn('Note title')).toBe('')
    await a.leave()
  })

  it('a window that cannot be drawn closes with a message, and the page can be used', async () => {
    const a = await Person.signedIn('a')
    await restart(a, damageRows)
    await a.sees('Broken inside')
    await a.page.evaluate(() => {
      const rows = [...document.querySelectorAll<HTMLElement>('[data-task-item]')]
      rows.find((row) => row.innerText.includes('Broken inside'))!.click()
    })
    await a.sees("This task couldn't be opened")
    expect(await a.page.$('[role=dialog]')).toBeNull()

    await a.clickTask('Healthy two')
    expect(await a.page.$eval('[role=dialog] textarea', (title) => (title as HTMLTextAreaElement).value)).toBe('Healthy two')
    await a.leave()
  })
})
