import { describe, expect, it } from 'vitest'
import { admin, asUser, e2e, find, paragraph, Person, sleep, useBrowser } from './people'

useBrowser()

const MINUTE = 60_000

const addTask = async (fields: { title: string; [field: string]: unknown }) =>
  (await admin.from('tasks').insert({ position: -2000, ...fields }).select().single().throwOnError()).data
const addNote = async (title: string, content: object) =>
  (await admin.from('notes').insert({ title, content: content as never }).select().single().throwOnError()).data

describe('both at the same moment', () => {
  it('finishing the same repeating task makes one new copy, not two', async () => {
    const [a, b] = await Promise.all([Person.signedIn('a'), Person.signedIn('b')])
    await addTask({ title: 'Take out bins', recurrence_rule: 'DAILY' })
    await Promise.all([a.sees('Take out bins'), b.sees('Take out bins')])
    await sleep(400)
    const tick = '[aria-label="Mark as complete"]'
    await Promise.all([a.clickTask('Take out bins', tick), b.clickTask('Take out bins', tick)])
    await sleep(2500) // both have added a copy, and one of them takes it back
    await expect.poll(() => find('tasks', { title: 'Take out bins', is_completed: false })).toHaveLength(1)
    for (const person of [a, b]) {
      await expect.poll(async () => (await person.tasks()).filter((t) => t === 'Take out bins')).toHaveLength(1)
      expect(await person.text()).not.toContain("Couldn't")
    }
    await Promise.all([a.leave(), b.leave()])
  })

  it('ticking a repeating task twice by mistake changes nothing', async () => {
    const task = await addTask({ title: 'Feed the cat', recurrence_rule: 'WEEKLY', due_date: '2027-01-05' })
    await addTask({ title: 'Fresh water', parent_task_id: task.id })
    const a = await Person.signedIn('a')
    await a.clickTask('Feed the cat', '[aria-label="Mark as complete"]')
    await a.clickTask('Feed the cat', '[aria-label="Mark as incomplete"], [aria-label="Mark as complete"]')
    await sleep(2000)
    const saved = await find('tasks', { title: 'Feed the cat' })
    expect(saved).toMatchObject([{ id: task.id, is_completed: false, recurrence_rule: 'WEEKLY', due_date: '2027-01-05' }])
    expect(await find('tasks', { title: 'Fresh water' })).toHaveLength(1)

    // The same in the open window, once everything is saved
    await a.clickTask('Feed the cat')
    await a.page.click('[role=dialog] [aria-label="Mark as complete"]')
    await expect.poll(() => find('tasks', { title: 'Feed the cat' })).toHaveLength(2)
    await sleep(600)
    await a.page.click('[role=dialog] [aria-label="Mark as not complete"]')
    await expect.poll(() => find('tasks', { title: 'Feed the cat' })).toHaveLength(1)
    await expect.poll(async () => (await find('tasks', { id: task.id }))[0].recurrence_rule).toBe('WEEKLY')
    await a.leave()
  })

  it('one deletes a task for good while the other one is writing in it', async () => {
    const task = await addTask({ title: 'Short lived' })
    const a = await Person.signedIn('a')
    await a.clickTask('Short lived')
    await a.focusEnd('[role=dialog] [aria-label="Task title"]')
    await a.type(' but edited')
    await admin.from('tasks').delete().eq('id', task.id)
    await a.page.waitForSelector('[role=dialog]', { hidden: true })
    await a.seesNo('Short lived')
    await a.addTask('Still working')
    await a.sees('Still working')
    await a.leave()
  })
})

describe('unusual content', () => {
  const TITLES = [
    '<img src=x onerror="window.hacked=1"><script>window.hacked=1</script>',
    'مرحبا 👩‍👩‍👧 (a+b)* [c] \\ "q" 100%',
    `Long${'x'.repeat(400)}`,
  ]

  it('titles are shown as typed, can be searched and never widen the page', async () => {
    for (const title of TITLES) await addTask({ title })
    const { data: folder } = await admin.from('folders').insert({ name: `F${'y'.repeat(120)}` }).select().single().throwOnError()
    const { data: tag } = await admin.from('tags').insert({ name: `g${'z'.repeat(120)}` }).select().single().throwOnError()
    const note = await addNote(TITLES[2], paragraph(TITLES[2]))
    await admin.from('note_tags').insert({ note_id: note.id, tag_id: tag.id })
    await admin.from('tasks').update({ folder_id: folder.id, due_date: '2026-01-01' }).eq('title', TITLES[2])

    for (const isPhone of [false, true]) {
      const a = await Person.signedIn('a', '#/tasks', { isPhone })
      for (const title of TITLES) await a.sees(title)
      const tooWide: string[] = []
      const measure = async (name: string) => {
        const extra = await a.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
        if (extra > 1) tooWide.push(`${name} by ${extra}px`)
      }
      for (const hash of ['#/today', '#/tasks', '#/notes', '#/completed', '#/recycle-bin', '#/menu', `#/folder/${folder.id}`]) {
        await a.goTo(hash)
        await measure(hash)
      }
      await a.goTo('#/tasks')
      await a.clickTask(TITLES[2])
      await sleep(500)
      await measure('task sheet')
      await a.closeWindow()
      await a.goTo('#/notes')
      await a.openNote(TITLES[2])
      await measure('note')
      await a.closeWindow()
      expect(tooWide, isPhone ? 'phone' : 'pc').toEqual([])

      await a.goTo('#/tasks')
      await a.page.type('[data-shortcut="search"]', '(a+b)* [c] \\')
      await expect.poll(() => a.tasks()).toEqual([TITLES[1]])
      expect(await a.page.evaluate(() => 'hacked' in window)).toBe(false)
      expect(a.errors).toEqual([])
      await a.leave()
    }
    await admin.from('tasks').delete().eq('title', TITLES[2])
    await admin.from('notes').delete().eq('id', note.id)
    await admin.from('folders').delete().eq('id', folder.id)
    await admin.from('tags').delete().eq('id', tag.id)
  })

  it('a note with content this version does not know opens and is not damaged by looking at it', async () => {
    const odd = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Before' }] }, { type: 'fancyTable', attrs: { rows: 3 } }] }
    const notes = [await addNote('Odd note', odd), await addNote('Bare note', {})]
    const a = await Person.signedIn('a', '#/notes')
    for (const note of notes) {
      await a.openNote(note.title)
      await sleep(700)
      await a.closeWindow()
      await sleep(700)
      expect((await find('notes', { id: note.id }))[0]).toEqual(note)
    }
    // Writing in it keeps the text that was there
    await a.openNote('Odd note')
    await a.writeInNote(' and after')
    await expect.poll(async () => JSON.stringify((await find('notes', { id: notes[0].id }))[0].content)).toContain('and after')
    expect(JSON.stringify((await find('notes', { id: notes[0].id }))[0].content)).toContain('Before')
    await a.closeWindow()
    await a.openNote('Bare note')
    await a.writeInNote('Now with text')
    await expect.poll(async () => JSON.stringify((await find('notes', { id: notes[1].id }))[0].content)).toContain('Now with text')
    await a.leave()
  })

  it('pasted web content keeps its text and loses everything else', async () => {
    const note = await addNote('Paste here', paragraph('Start'))
    const a = await Person.signedIn('a', '#/notes')
    await a.openNote('Paste here')
    await a.focusEnd('[role=dialog] .tiptap')
    await a.page.evaluate(() => {
      const data = new DataTransfer()
      data.setData('text/html', '<h2>Head</h2><p>Body <a href="javascript:window.hacked=1">link</a><img src=x onerror="window.hacked=1"></p><script>window.hacked=1</script><table><tr><td>Cell</td></tr></table>')
      document.querySelector('[role=dialog] .tiptap')?.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
    })
    await expect.poll(a.noteText).toContain('Cell')
    expect(await a.page.$$eval('[role=dialog] .tiptap :is(img, a, script)', (all) => all.length)).toBe(0)
    expect(await a.page.evaluate(() => 'hacked' in window)).toBe(false)
    await expect.poll(async () => JSON.stringify((await find('notes', { id: note.id }))[0].content)).toContain('Head')
    await a.leave()
  })

  it('a very large note arrives complete, although live messages have a size limit', async () => {
    const b = await Person.signedIn('b', '#/notes')
    const words = Array.from({ length: 260_000 }, (_, i) => ((i * 7919) % 99991).toString(36)).join(' ')
    await addNote('Huge note', paragraph(`${words} THE END`))
    await b.openNote('Huge note')
    await expect.poll(async () => (await b.noteText()).trim().endsWith('THE END')).toBe(true)
    await b.closeWindow()
    await sleep(800)
    expect(JSON.stringify((await find('notes', { title: 'Huge note' }))[0].content)).toContain('THE END')
    expect(b.errors).toEqual([])
    await b.leave()
    await admin.from('notes').delete().eq('title', 'Huge note')
  })
})

describe('unusual circumstances', () => {
  it('no error is kept out of the console', async () => {
    // These words were once on a list of errors that the page swallowed, if they came from a script of its own
    const visitor = await Person.atLogin()
    await visitor.page.addScriptTag({
      content: `setTimeout(() => { throw new Error('startTime is missing') })
        Promise.reject(new Error('reportAllChanges is missing'))`,
    })
    await expect.poll(() => visitor.errors.join()).toContain('startTime')
    await expect.poll(() => visitor.errors.join()).toContain('reportAllChanges')
    await visitor.leave()
  })

  it('pressing Enter twice adds one task', async () => {
    const a = await Person.signedIn('a')
    await a.addTask('Only once')
    await a.press('Enter')
    await a.press('Enter')
    await sleep(1200)
    expect(await find('tasks', { title: 'Only once' })).toHaveLength(1)
    await a.leave()
  })

  it('ticking a task in the same moment as the other person does not untick it', async () => {
    const task = await addTask({ title: 'Both tick this' })
    const a = await Person.signedIn('a')
    await a.clickTask('Both tick this', '[aria-label="Mark as complete"]')
    const done = { is_completed: true, completed_at: new Date().toISOString() }
    await admin.from('tasks').update(done).eq('id', task.id).throwOnError()
    await sleep(1500)
    expect((await find('tasks', { id: task.id }))[0].is_completed).toBe(true)
    await a.leave()
  })

  it('a server that cannot be reached at the start is tried again', async () => {
    const a = await Person.signedIn('a')
    const cdp = await a.page.createCDPSession()
    await cdp.send('Network.enable')
    await cdp.send('Network.setBlockedURLs', { urls: ['*/rest/v1/*'] })
    // As if nothing had been kept on this device
    await a.page.evaluate(() => void indexedDB.deleteDatabase('two-do'))
    await a.page.reload()
    await a.sees("Couldn't load")
    await addTask({ title: 'Back again' })
    await cdp.send('Network.setBlockedURLs', { urls: [] })
    await expect.poll(a.text, { timeout: 40_000 }).toContain('Back again')
    await a.leave()
  })

  it('a new folder made inside a task holds that task', async () => {
    const task = await addTask({ title: 'Needs a home' })
    const a = await Person.signedIn('a')
    await a.clickTask('Needs a home')
    await sleep(500)
    await a.click('No Folder')
    await sleep(300)
    await a.click('New Folder')
    await a.page.waitForSelector('[placeholder^="e.g. Travel"]')
    await a.page.type('[placeholder^="e.g. Travel"]', 'Fresh folder')
    await a.press('Enter')
    await expect.poll(() => find('folders', { name: 'Fresh folder' })).toHaveLength(1)
    const [folder] = await find('folders', { name: 'Fresh folder' })
    await expect.poll(async () => (await find('tasks', { id: task.id }))[0].folder_id).toBe(folder.id)
    await a.leave()
    await admin.from('folders').delete().eq('id', folder.id)
  })

  it('signing out in one tab signs out the other tab', async () => {
    const a = await Person.signedIn('a')
    const second = await a.page.browserContext().newPage()
    await second.goto(e2e.siteUrl)
    await second.waitForSelector('aside')
    await a.click('Sign out')
    await sleep(400)
    await a.click('Sign Out')
    await second.waitForSelector('input[type=email]', { timeout: 8000 })
    await a.leave()
  })

  it('a clock that is wrong by an hour does not block changes from the other person', async () => {
    const task = await addTask({ title: 'Clock test' })
    const a = await Person.signedIn('a', '#/tasks', { clockShift: 50 * MINUTE })
    const b = await asUser('b')
    await a.clickTask('Clock test')
    await a.focusEnd('[role=dialog] [aria-label="Task title"]')
    await a.type(' mine')
    await expect.poll(async () => (await find('tasks', { id: task.id }))[0].title).toBe('Clock test mine')
    await a.closeWindow()
    await sleep(500)
    await b.from('tasks').update({ title: 'Clock test theirs' }).eq('id', task.id).throwOnError()
    await a.sees('Clock test theirs')
    await a.leave()
  })

  it('a login that the server refuses too early is renewed without losing the change', async () => {
    const a = await Person.signedIn('a')
    await a.page.setRequestInterception(true)
    let refused = 0
    a.page.on('request', (request) => {
      if (request.method() !== 'POST' || !request.url().includes('/rest/v1/tasks') || refused > 0) return request.continue()
      refused += 1
      return request.respond({
        status: 401,
        contentType: 'application/json',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: '{"code":"PGRST303","message":"JWT expired"}',
      })
    })
    await a.addTask('Refused once')
    await expect.poll(() => find('tasks', { title: 'Refused once' })).toHaveLength(1)
    expect(refused).toBe(1)
    expect(await a.text()).not.toContain("Couldn't")
    await a.leave()
  })

  it('Today follows the date when midnight passes', async () => {
    const midnight = new Date().setHours(24, 0, 0, 0)
    const a = await Person.signedIn('a', '#/today', { clockShift: midnight - Date.now() - 20_000 })
    const shownDay = () => a.page.evaluate(() => document.querySelector('main')!.innerText.match(/^\w+day, .+$/m)?.[0])
    const before = await shownDay()
    expect(before).toBeDefined()
    await a.addTask('Late idea')
    await a.sees('Late idea')
    await expect.poll(shownDay, { timeout: 40_000, interval: 500 }).not.toBe(before)
    await a.sees('Overdue')
    await a.leave()
  }, 120_000)

  it('an open app that nobody touches does not keep the graphics card busy', async () => {
    await addTask({ title: 'Very urgent', priority: 3 })
    const endless = (page: Person['page']) =>
      page.evaluate(() =>
        document
          .getAnimations()
          .filter((animation) => animation.effect?.getComputedTiming().iterations === Infinity)
          .map((animation) => (animation.effect as KeyframeEffect).target?.className)
      )
    const visitor = await Person.atLogin()
    expect(await endless(visitor.page)).toEqual([])
    const a = await Person.signedIn('a')
    await a.sees('Very urgent')
    for (const hash of ['#/tasks', '#/today', '#/notes', '#/menu']) {
      await a.goTo(hash)
      await expect.poll(() => endless(a.page)).toEqual([])
    }
    await a.goTo('#/tasks')
    await expect.poll(() => a.page.evaluate(() => document.getAnimations().length), { timeout: 10_000 }).toBe(0)
    await Promise.all([a.leave(), visitor.leave()])
  })

  it('switching between the tabs of the two people swaps the list in one step', async () => {
    const rows = (word: string, count: number, created_by: string) =>
      Array.from({ length: count }, (_, i) => ({ title: `${word} ${i}`, position: -9000 + i, created_by }))
    await admin.from('tasks').insert([...rows('Mine', 3, e2e.userIds.a), ...rows('Yours', 20, e2e.userIds.b)]).throwOnError()
    const a = await Person.signedIn('a')
    await a.sees('Yours 19')

    /** Whose tasks are on the screen in the pictures that the browser draws after the click, without repetitions */
    const switchTo = (tab: string) =>
      a.page.evaluate(async (label) => {
        const pictures: string[] = []
        ;[...document.querySelectorAll<HTMLElement>('main button')].find((b) => b.textContent?.trim() === label)!.click()
        for (const end = performance.now() + 700; performance.now() < end; ) {
          await new Promise(requestAnimationFrame)
          const text = document.querySelector('main')!.innerText
          pictures.push(['Mine', 'Yours'].filter((word) => text.includes(`${word} 1`)).join(' and '))
        }
        return pictures.filter((picture, i) => picture !== pictures[i - 1])
      }, tab)
    await switchTo('Partner A')
    // The first picture can still show the list from before the click
    expect([['Yours'], ['Mine', 'Yours']]).toContainEqual(await switchTo('Partner B'))
    expect([['Mine'], ['Yours', 'Mine']]).toContainEqual(await switchTo('Partner A'))
    expect((await switchTo('All')).at(-1)).toBe('Mine and Yours')

    // A scrollbar that comes and goes would move the whole page sideways
    expect(await a.page.evaluate(() => getComputedStyle(document.documentElement).scrollbarGutter)).toBe('stable')
    await a.leave()
  })

  it('a new task is not lost with a folder that was deleted in the meantime', async () => {
    const { data: folder } = await admin.from('folders').insert({ name: 'Short-lived' }).select().single().throwOnError()
    const a = await Person.signedIn('a')
    await a.click('Folder') // the choice below the field for new tasks
    await sleep(300)
    await a.click('Short-lived')
    await a.addTask('With a folder')
    await expect.poll(() => find('tasks', { title: 'With a folder', folder_id: folder.id })).toHaveLength(1)
    // The choice counts for one task, like the date
    await a.addTask('Next one')
    await expect.poll(() => find('tasks', { title: 'Next one' })).toMatchObject([{ folder_id: null }])

    await a.click('Folder')
    await sleep(300)
    await a.click('Short-lived')
    await admin.from('folders').delete().eq('id', folder.id).throwOnError()
    await a.seesNo('Short-lived')
    await a.addTask('Without a folder')
    await expect.poll(() => find('tasks', { title: 'Without a folder' })).toMatchObject([{ folder_id: null }])
    expect(await a.text()).not.toContain("Couldn't")
    await a.leave()
  })

  it('a new task or note shows up, whatever was filtered before', async () => {
    const a = await Person.signedIn('a')
    await a.click('Partner B')
    await sleep(300)
    await a.addTask('Mine among theirs')
    await expect.poll(() => a.tasks()).toContain('Mine among theirs')

    await a.click('Sort & FilterFilter') // the long and the short name of this button, one of them is hidden
    await sleep(300)
    await a.click('Urgent')
    await a.closeWindow()
    await a.addTask('Not urgent at all')
    await a.sees('your filter hides it')
    expect(await a.tasks()).not.toContain('Not urgent at all')
    await a.click('Show all')
    await expect.poll(() => a.tasks()).toContain('Not urgent at all')

    await a.goTo('#/notes')
    await a.press('/')
    await a.type('nothing has this text')
    await a.sees('No notes found')
    await a.click('New Note')
    await a.page.waitForSelector('[role=dialog] .tiptap')
    await a.type('')
    await a.closeWindow()
    await a.sees('Empty note')
    await a.leave()
  })

  it('a tag in the menu always leads to its notes', async () => {
    const [{ data: tag }, note] = [
      await admin.from('tags').insert({ name: 'holiday', color: '#10B981' }).select().single().throwOnError(),
      await addNote('Ferry times', paragraph('Every hour')),
    ]
    await addNote('Something else', paragraph('No tag'))
    await admin.from('note_tags').insert({ note_id: note.id, tag_id: tag.id }).throwOnError()
    const a = await Person.signedIn('a', '#/menu', { isPhone: true })
    for (let visit = 1; visit <= 2; visit++) {
      await a.click('#holiday')
      await a.sees('Ferry times')
      expect(await a.text()).not.toContain('Something else')
      await a.goTo('#/menu')
    }
    await a.leave()
  })

  it('a tick counts, also when the app is closed right after it', async () => {
    const task = await addTask({ title: 'Last second' })
    const a = await Person.signedIn('a')
    await a.clickTask('Last second', '[aria-label="Mark as complete"]')
    await a.page.goto('about:blank')
    await a.page.goto(e2e.siteUrl)
    await expect.poll(async () => (await find('tasks', { id: task.id }))[0].is_completed).toBe(true)
    await a.leave()
  })

  it('emptying the bin brings back only what is still there when the second half is refused', async () => {
    const deleted_at = new Date().toISOString()
    await admin.from('tasks').insert(Array.from({ length: 150 }, (_, i) => ({ title: `Half ${i}`, position: 9000 + i, deleted_at }))).throwOnError()
    const a = await Person.signedIn('a', '#/recycle-bin')
    await a.page.evaluate(() => {
      const send = window.fetch
      let count = 0
      window.fetch = async (input, init) =>
        init?.method === 'DELETE' && ++count === 2
          ? new Response('{"message":"refused"}', { status: 403, headers: { 'content-type': 'application/json' } })
          : send(input, init)
    })
    const binTab = () =>
      a.page.evaluate(() => {
        const tab = [...document.querySelectorAll('button')].find((b) => b.innerText.startsWith('Tasks ('))!
        tab.click()
        return Number(tab.innerText.replace(/\D/g, ''))
      })
    const before = await binTab()
    await a.sees('Half 1')
    await a.click('Empty Tasks Bin')
    await sleep(500)
    await a.click('Empty Bin')
    await a.isToldThat(/Couldn't empty the bin/)
    expect(await binTab()).toBe(before - 100)
    await admin.from('tasks').delete().like('title', 'Half %').throwOnError()
    await a.leave()
  })

  it('emptying a bin with more than 100 tasks removes them all', async () => {
    const deleted_at = new Date().toISOString()
    await admin.from('tasks').insert(Array.from({ length: 150 }, (_, i) => ({ title: `Trash ${i}`, position: 5000 + i, deleted_at }))).throwOnError()
    const a = await Person.signedIn('a', '#/recycle-bin')
    await a.page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.innerText.startsWith('Tasks ('))?.click())
    await a.sees('Trash 1')
    await a.click('Empty Tasks Bin')
    await sleep(400)
    await a.click('Empty Bin')
    await expect.poll(async () => (await admin.from('tasks').select('id').like('title', 'Trash %')).data?.length).toBe(0)
    expect(a.errors).toEqual([])
    await a.leave()
  })
})
