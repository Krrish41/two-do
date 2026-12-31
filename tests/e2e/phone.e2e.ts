import type { CDPSession } from 'puppeteer'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { admin, find, Person, sleep, useBrowser } from './people'

useBrowser()

describe('on a phone', () => {
  let a: Person
  let cdp: CDPSession
  let folderId: string
  let list: string
  beforeAll(async () => {
    // A page of its own: rows of tests that run at the same time would push these away from the finger
    folderId = (await admin.from('folders').insert({ name: 'Pocket' }).select().single().throwOnError()).data.id
    list = `#/folder/${folderId}`
    const rows = Array.from({ length: 25 }, (_, i) => ({ title: `Phone ${String(i).padStart(2, '0')}`, folder_id: folderId, position: 6000 + i }))
    await admin.from('tasks').insert(rows).throwOnError()
    a = await Person.signedIn('a', list, { isPhone: true })
    cdp = await a.page.createCDPSession()
    await a.page.waitForFunction(() => document.body.innerText.includes('Phone 02'))
  })
  afterAll(async () => {
    expect(a.errors).toEqual([])
    await admin.from('tasks').delete().eq('folder_id', folderId).throwOnError()
    await admin.from('folders').delete().eq('id', folderId).throwOnError()
    await a.leave()
  })

  const order = async () => (await a.tasks()).filter((t) => t.startsWith('Phone')).slice(0, 3).map((t) => t.slice(-2)).join()
  const swipe = async (x: number, from: number, to: number) => {
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y: number) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
    await touch('touchStart', from)
    await sleep(80)
    for (let step = 1; step <= 12; step++) {
      await touch('touchMove', from + ((to - from) * step) / 12)
      await sleep(25)
    }
    await sleep(150)
    await touch('touchEnd', to)
    await sleep(700)
  }
  const middleOf = (selector: string, title: string) =>
    a.page.evaluate(
      (inner, text) => {
        const row = [...document.querySelectorAll<HTMLElement>('[data-task-item]')].find((r) => r.innerText.includes(text))
        const box = (inner ? row?.querySelector(inner) : row)?.getBoundingClientRect()
        return box ? { x: box.x + box.width / 2, y: box.y + box.height / 2 } : { x: 0, y: 0 }
      },
      selector,
      title
    )

  it('the handle moves a task', async () => {
    const grip = await middleOf('[aria-label="Drag task to reorder"]', 'Phone 00')
    const target = await middleOf('', 'Phone 01')
    await swipe(grip.x, grip.y, target.y + 12)
    await expect.poll(order).toBe('01,00,02')
  })

  it('swiping over the rows scrolls and moves nothing', async () => {
    const row = await middleOf('', 'Phone 02')
    await swipe(row.x, row.y, row.y - 260)
    expect(await a.page.evaluate(() => window.scrollY + (document.querySelector('main')?.scrollTop ?? 0))).toBeGreaterThan(100)
    expect(await order()).toBe('01,00,02')
    expect(await a.page.$('[role=dialog]')).toBeNull()
    await a.page.evaluate(() => window.scrollTo(0, 0))
  })

  it('the back button closes the open window first and only then leaves the page', async () => {
    await a.goTo('#/today')
    await a.goTo(list)
    await a.sees('Phone 02')
    const hash = () => a.page.evaluate(() => location.hash)
    const back = async () => {
      await a.page.evaluate(() => history.back())
      await sleep(700)
    }
    await a.clickTask('Phone 02')
    await sleep(400)
    await a.click('Delete Task')
    await sleep(400)
    expect(await a.text()).toContain('Move Task to Bin?')

    await back()
    expect(await a.text()).not.toContain('Move Task to Bin?')
    expect(await a.page.$('[aria-label="Task details"]')).not.toBeNull()
    await back()
    expect(await a.page.$('[aria-label="Task details"]')).toBeNull()
    expect(await hash()).toBe(list)

    // Closed in the normal way, a window leaves no dead step behind
    await a.clickTask('Phone 02')
    await sleep(400)
    await a.closeWindow()
    await back()
    expect(await hash()).toBe('#/today')
  })

  it('lists open completely on the screen of a very small phone', async () => {
    await a.page.setViewport({ width: 320, height: 568, isMobile: true, hasTouch: true })
    await a.goTo(list)
    await a.clickTask('Phone 02')
    for (const [button, lastEntry] of [['Never', 'Monthly'], ['Pocket', 'New Folder']]) {
      await a.click(button)
      const isReachable = (entry: string) => a.page.evaluate((label) => {
        const entry = [...document.querySelectorAll('button')].reverse().find((b) => b.textContent?.trim() === label)
        // With many folders the list scrolls inside, and its lower edge has to be on the screen
        const list = entry?.closest('.overflow-y-auto')
        if (list) list.scrollTop = list.scrollHeight
        const box = entry?.getBoundingClientRect()
        return Boolean(box && box.right < innerWidth && document.elementFromPoint(box.right - 4, box.bottom - 4) === entry)
      }, entry)
      await expect.poll(() => isReachable(lastEntry), { message: lastEntry }).toBe(true)
      await a.press('Escape')
      await sleep(300)
    }
    await a.closeWindow()
    await a.page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true })
  })

  it('a folder can be made in the menu and opened there', async () => {
    await a.goTo('#/menu')
    await a.page.click('main [title="New Folder"]')
    await a.page.type('[placeholder^="e.g. Travel"]', 'Glovebox')
    await a.press('Enter')
    await expect.poll(() => find('folders', { name: 'Glovebox' })).toHaveLength(1)
    const [{ id }] = await find('folders', { name: 'Glovebox' })
    await a.page.waitForSelector('[role=dialog]', { hidden: true })
    await sleep(300) // the darkened background is gone, too
    await a.page.click(`main a[href="#/folder/${id}"]`)
    await a.sees('No open tasks')
    await admin.from('folders').delete().eq('id', id).throwOnError()
  })

  it('a long title is as tall as its text after the phone was turned', async () => {
    const title = 'A title that takes two lines on a phone held sideways and quite a few more on one that is held upright'
    await admin.from('tasks').insert({ title, folder_id: folderId, position: 5999 }).throwOnError()
    await a.goTo(list)
    await a.clickTask(title)
    /** How much of the text is cut off below, or how much is empty there */
    const getMisfit = () =>
      a.page.$eval('[role=dialog] [aria-label="Task title"]', (field) => {
        const { style, clientHeight: shown } = field as HTMLTextAreaElement
        const height = style.height
        style.height = 'auto'
        const needed = field.scrollHeight
        style.height = height
        return needed - shown
      })
    expect(await getMisfit()).toBe(0)
    for (const [width, height] of [[844, 390], [390, 844]]) {
      await a.page.setViewport({ width, height, isMobile: true, hasTouch: true })
      await expect.poll(getMisfit, { message: `${width} px wide` }).toBe(0)
    }
    await a.closeWindow()
  })

  it('a note can be written and closed, and formatting does not close the keyboard', async () => {
    await a.goTo('#/notes')
    await a.click('New Note')
    await a.page.waitForSelector('[role=dialog] .tiptap')
    await a.writeInNote('From the ')
    // The keyboard of a phone goes away as soon as the text loses the focus
    await a.page.evaluate(() => {
      const lost: string[] = []
      Object.assign(window, { lost })
      document.querySelector('[role=dialog] .tiptap')!.addEventListener('blur', () => lost.push(document.activeElement!.ariaLabel ?? 'page'))
    })
    await (await a.page.$('[role=dialog] [aria-label="Bold"]'))!.tap()
    await a.type('phone')
    expect(await a.page.evaluate(() => (window as unknown as { lost: string[] }).lost)).toEqual([])
    expect(await a.page.$eval('[role=dialog] .tiptap strong', (bold) => bold.textContent)).toBe('phone')
    await a.click('Done')
    await a.sees('From the phone')
    const own = (await find('notes', { title: '' })).filter((note) => JSON.stringify(note.content).includes('From the '))
    await admin.from('notes').delete().in('id', own.map((note) => note.id)).throwOnError()
  })
})
