import type { Page } from 'puppeteer'
import { afterEach, describe, expect, it } from 'vitest'
import { getTodayDateString } from '../../src/lib/dates'
import { admin, e2e, find, Person, sleep, useBrowser } from './people'

useBrowser()

const folderIds: string[] = []

/** A folder with tasks called "<name> 0", "<name> 1" and so on: a page that no other test touches. */
async function addFolder(name: string, count: number) {
  const { data: folder } = await admin.from('folders').insert({ name }).select().single().throwOnError()
  folderIds.push(folder.id)
  // "All Tasks" shows the first ones only. These come last, or they would hide the tasks of other tests there.
  const tasks = Array.from({ length: count }, (_, i) => ({ title: `${name} ${i}`, folder_id: folder.id, position: 5000 + i }))
  await admin.from('tasks').insert(tasks).throwOnError()
  return `#/folder/${folder.id}`
}

/** What `look` finds now and in every picture the browser draws for a while, without repetitions. */
const watch = (page: Page, look: () => string, ms: number): Promise<string[]> =>
  page.evaluate(
    async (source, time) => {
      const lookNow = new Function(`return (${source})()`) as () => string
      const pictures = [lookNow()]
      for (const end = performance.now() + time; performance.now() < end; ) {
        await new Promise(requestAnimationFrame)
        const picture = lookNow()
        if (picture !== pictures.at(-1)) pictures.push(picture)
      }
      return pictures
    },
    look.toString(),
    ms
  )

/** Moves a finger up over the screen, so that the page scrolls down. */
async function swipeUp(page: Page, distance: number) {
  const cdp = await page.createCDPSession()
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y?: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: y === undefined ? [] : [{ x: 195, y }] })
  await touch('touchStart', 650)
  for (let moved = 10; moved <= distance; moved += 10) {
    await touch('touchMove', 650 - moved)
    await sleep(14)
  }
  await touch('touchEnd')
}

describe('nothing jumps', () => {
  afterEach(async () => {
    await admin.from('tasks').delete().in('folder_id', folderIds).throwOnError()
    await admin.from('folders').delete().in('id', folderIds).throwOnError()
  })
  it('a phone page that is a little taller than the screen follows the finger and comes to rest', async () => {
    const a = await Person.signedIn('a', await addFolder('Short', 5), { isPhone: true })
    await a.sees('Short 4')
    const extra = await a.page.evaluate(() => document.documentElement.scrollHeight - innerHeight)
    expect(extra).toBeGreaterThan(0)

    const places = watch(a.page, () => String(Math.round(document.querySelector('main [data-task-item]')!.getBoundingClientRect().y)), 2500)
    await swipeUp(a.page, 300)
    const ys = (await places).map(Number)
    expect(ys.length).toBeGreaterThan(3)
    expect(ys).toEqual([...ys].sort((first, second) => second - first)) // only ever upwards
    expect(await watch(a.page, () => String(scrollY), 400)).toHaveLength(1)
    await a.leave()
  })

  it('the page behind an open window stands still', async () => {
    const a = await Person.signedIn('a', await addFolder('Long', 40))
    await a.clickTask('Long 0')
    await sleep(500)
    await a.page.mouse.move(400, 500)
    await a.page.mouse.wheel({ deltaY: 500 })
    await sleep(400)
    expect(await a.page.evaluate(() => scrollY)).toBe(0)
    await a.closeWindow()
    await a.page.mouse.wheel({ deltaY: 500 })
    await expect.poll(() => a.page.evaluate(() => scrollY)).toBeGreaterThan(100)
    await a.leave()
  })

  it('another folder is there in one step, with a search of its own', async () => {
    const house = await addFolder('House', 4)
    await addFolder('Garden', 4)
    const a = await Person.signedIn('a', house)
    await a.sees('House 3')
    await a.press('/')
    await a.type('House')
    await sleep(300)
    const pictures = watch(
      a.page,
      () => ['House', 'Garden'].filter((name) => document.querySelector('main')!.innerText.includes(`${name} 1`)).join(' and '),
      900
    )
    await a.page.evaluate(() => [...document.querySelectorAll('aside a')].find((link) => link.textContent?.startsWith('Garden'))!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
    expect(await pictures).toEqual(['House', 'Garden'])
    await a.leave()
  })

  it('a task lands where it is dropped, also when the other person adds and deletes one meanwhile', async () => {
    const a = await Person.signedIn('a', await addFolder('Pile', 7))
    await a.page.setViewport({ width: 1366, height: 1600 }) // near the edge the page would scroll by itself
    const folderId = folderIds.at(-1)!
    const middleOf = (title: string) =>
      a.page.evaluate((text) => {
        const rows = [...document.querySelectorAll<HTMLElement>('main [data-task-item]')]
        const box = rows.find((row) => row.innerText.startsWith(text))!.getBoundingClientRect()
        return box.y + box.height / 2
      }, title)
    const grip = await a.page.evaluate(() => {
      const box = document.querySelectorAll('[aria-label="Drag task to reorder"]')[2].getBoundingClientRect()
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    })
    for (const [target, change, order] of [
      ['Pile 4', () => admin.from('tasks').insert({ title: 'Theirs', folder_id: folderId, position: 1 }), 'Theirs,Pile 0,Pile 1,Pile 3,Pile 4,Pile 2,Pile 5,Pile 6'],
      ['Pile 5', () => admin.from('tasks').delete().eq('title', 'Theirs'), 'Pile 0,Pile 3,Pile 4,Pile 2,Pile 5,Pile 1,Pile 6'],
    ] as const) {
      await a.page.mouse.move(grip.x, grip.y)
      await a.page.mouse.down()
      await a.page.mouse.move(grip.x, grip.y + 20, { steps: 4 })
      const before = await middleOf('Pile 6')
      await change().throwOnError()
      await expect.poll(() => middleOf('Pile 6')).not.toBe(before)
      await sleep(500)
      await a.page.mouse.move(grip.x, await middleOf(target), { steps: 8 })
      await sleep(300)
      await a.page.mouse.up()
      await expect.poll(async () => (await a.tasks()).join()).toBe(order)
      await sleep(400)
    }
    await a.leave()
  })

  it('a ticked task keeps its tick while it slides out, and the next click is for the next task', async () => {
    const a = await Person.signedIn('a', await addFolder('Quick', 4))
    await a.sees('Quick 3')
    const cdp = await a.page.createCDPSession()
    await cdp.send('Animation.enable')
    await cdp.send('Animation.setPlaybackRate', { playbackRate: 0.1 }) // a slow device: two seconds instead of 0.2
    const tickFirstOpen = () =>
      a.page.evaluate(() => document.querySelector<HTMLElement>('main [aria-label="Mark as complete"]')!.click())
    const looks = watch(
      a.page,
      () => {
        const rows = [...document.querySelectorAll<HTMLElement>('main [data-task-item]')]
        const box = rows.find((row) => row.innerText.startsWith('Quick 0'))?.querySelector('[aria-label^="Mark as"]')
        return box?.getAttribute('aria-label') ?? 'gone'
      },
      3500
    )
    await tickFirstOpen()
    await sleep(900)
    await tickFirstOpen()

    // The list of completed tasks is open below, so the task is never gone
    expect(await looks).toEqual(['Mark as complete', 'Mark as incomplete'])
    const getDone = async () => {
      const match = { folder_id: folderIds.at(-1), is_completed: true }
      return (await find('tasks', match)).map((task) => task.title).sort().join()
    }
    await expect.poll(getDone).toBe('Quick 0,Quick 1')
    await a.leave()
  })

  it('what lies below a list slides along when its last task goes and when the first one comes', async () => {
    const page = await addFolder('Last', 2)
    await admin.from('tasks').update({ is_completed: true, completed_at: new Date().toISOString() }).eq('title', 'Last 1').throwOnError()
    const a = await Person.signedIn('a', page)
    await a.sees('Completed (1)')
    for (const [now, message] of [['complete', 'No open tasks'], ['incomplete', '1 open']]) {
      const move = await a.watchMove('Completed (', () => a.clickTask('Last 0', `[aria-label="Mark as ${now}"]`))
      await a.sees(message)
      expect(move.way, now).toBeGreaterThan(100)
      expect(move.jump, now).toBeLessThan(15)
    }
    await a.leave()
  })

  it('the parts of the Today page slide open and shut', async () => {
    // On the tab of the other person: no other test has a task for today there
    const created_by = e2e.userIds.b
    const due_date = getTodayDateString()
    await admin
      .from('tasks')
      .insert([
        { title: 'Left over', due_date: '2026-01-06', position: 5000, created_by },
        ...[0, 1, 2].map((i) => ({ title: `Plan ${i}`, due_date, position: 5001 + i, created_by })),
        { title: 'Some idea', position: -9999, created_by },
      ])
      .throwOnError()
    const a = await Person.signedIn('a', '#/today')
    await a.click('Partner B')
    await a.sees('Plan 2')
    await a.sees('Overdue (1)')

    const tick = (now: string) => a.clickTask('Left over', `[aria-label="Mark as ${now}"]`)
    const moves = {
      'the overdue task is done': await a.watchMove('Plan 0', () => tick('complete')),
      'the suggestions leave': await a.watchMove('Completed today', () => a.click('Add "Some idea" to today')),
      'the overdue task is open again': await a.watchMove('Plan 0', () => tick('incomplete')),
    }
    for (const [name, { way, jump }] of Object.entries(moves)) {
      expect(way, name).toBeGreaterThan(40)
      expect(jump, name).toBeLessThan(15)
    }
    await admin.from('tasks').delete().eq('created_by', created_by).or('title.like.Plan %,title.in.("Left over","Some idea")').throwOnError()
    await a.leave()
  })

  it('switching between the views moves nothing that is on both of them', async () => {
    const a = await Person.signedIn('a', '#/today')
    /** Without folders, tags and what is below them: tests that run at the same time add some */
    const measure = () =>
      a.page.evaluate(() => {
        const place = (el: Element | undefined) => {
          const box = el?.getBoundingClientRect()
          return box && [box.x, box.y, box.width, box.height].map((n) => Math.round(n * 10) / 10).join(' ')
        }
        const title = [...document.querySelectorAll('main h1')].find((h1) => h1.getClientRects().length)
        const bar = [...title!.parentElement!.nextElementSibling!.children]
        return {
          sidebar: [...document.querySelectorAll('aside a')].slice(0, 6).map(place),
          titleTop: title!.getBoundingClientRect().y,
          titleLeft: title!.getBoundingClientRect().x,
          barHeights: [...new Set(bar.map((el) => el.getBoundingClientRect().height))],
          taskSearch: place(document.querySelector('main input[type=search]') ?? undefined),
        }
      })
    await a.goTo('#/tasks')
    const start = await measure()
    expect(start.sidebar).toHaveLength(6)
    expect(start.barHeights).toEqual([42])

    const views = ['Important', 'Notes', 'Completed', 'Bucket List', 'Completed', 'All Tasks']
    for (const name of views) {
      await a.page.evaluate((text) => {
        const link = [...document.querySelectorAll<HTMLElement>('aside a')].find((el) => el.innerText.startsWith(text))
        link!.click()
      }, name)
      await expect.poll(() => a.page.$eval('main h1.hidden', (h1) => h1.textContent)).toBe(name)
      const now = await measure()
      expect(now, name).toEqual(name === 'Notes' ? { ...start, taskSearch: now.taskSearch } : start)
    }
    await a.leave()
  })

  it('the discs behind the page travel with the page and the chosen person, and their overlap stays in place', async () => {
    const a = await Person.signedIn('a', '#/tasks')
    /** The middles of partner's disc, of mine, and of the one that is drawn inside of mine as the overlap */
    const look = () =>
      [...document.querySelectorAll('[data-discs] > div, [data-discs] > div > div')]
        .map((disc) => disc.getBoundingClientRect())
        .map((box) => `${Math.round(box.x + box.width / 2)},${Math.round(box.y + box.height / 2)}`)
        .join(' ')
    const settled = async () => (await watch(a.page, look, 1200)).at(-1)!
    const isInPlace = (picture: string) => {
      const [partner, , overlap] = picture.split(' ').map((middle) => middle.split(',').map(Number))
      return Math.abs(partner[0] - overlap[0]) <= 2 && Math.abs(partner[1] - overlap[1]) <= 2
    }

    const places = [await settled()]
    for (const go of [() => a.click('Partner A'), () => a.click('Partner B'), () => a.goTo('#/important')]) {
      const pictures = watch(a.page, look, 1500)
      await go()
      const way = await pictures
      expect(way.length).toBeGreaterThan(5) // on their way, not in one jump
      expect(way.filter((picture) => !isInPlace(picture))).toEqual([])
      places.push(way.at(-1)!)
    }
    expect(new Set(places).size).toBe(4)

    await a.page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }])
    const pictures = watch(a.page, look, 1000)
    await a.click('Partner A')
    expect(await pictures).toHaveLength(2)
    await a.leave()
  })

  it('the menu page is for phones only, also when the screen is turned', async () => {
    const a = await Person.signedIn('a', '#/menu', { isPhone: true })
    await a.sees('Recycle Bin')
    expect(await a.page.evaluate(() => location.hash)).toBe('#/menu')
    await a.page.setViewport({ width: 844, height: 390, isMobile: true, hasTouch: true })
    await expect.poll(() => a.page.evaluate(() => location.hash)).toBe('#/today')
    await a.leave()
  })

  it('the window stays where it is while somebody types in the middle of a long description', async () => {
    const notes = Array.from({ length: 120 }, (_, i) => `Line ${i}`).join('\n')
    const list = await addFolder('Novel', 1)
    await admin.from('tasks').update({ notes }).eq('folder_id', folderIds.at(-1)!).throwOnError()
    const a = await Person.signedIn('a', list)
    await a.clickTask('Novel 0')
    await sleep(500)
    const field = '[role=dialog] [aria-label="Description and notes"]'
    await a.page.$eval(field, (el) => {
      const text = el as HTMLTextAreaElement
      text.focus()
      text.setSelectionRange(text.value.indexOf('Line 80'), text.value.indexOf('Line 80'))
      // The line with the cursor is near the upper edge of the window now
      el.closest('.overflow-y-auto')!.scrollTop = 2150
    })
    await sleep(300)
    const places = watch(a.page, () => String(document.querySelector('[role=dialog] .overflow-y-auto')!.scrollTop), 1200)
    await a.type('My new ', 60)
    await a.press('Enter')
    expect(await places).toHaveLength(1)
    expect(await a.page.$eval(field, (el) => (el as HTMLTextAreaElement).value)).toContain('Line 79\nMy new \nLine 80')
    await a.leave()
  })

  it('nothing in the note window moves while text is saved', async () => {
    await admin.from('notes').insert({ title: 'Quiet', content: { type: 'doc', content: [{ type: 'paragraph' }] } }).throwOnError()
    const a = await Person.signedIn('a', '#/notes', { isPhone: true })
    await a.page.setViewport({ width: 320, height: 700, isMobile: true, hasTouch: true })
    await a.openNote('Quiet')
    await sleep(500)
    // Without the tags at the bottom: tests that run at the same time add some
    const places = watch(
      a.page,
      () => {
        const title = document.querySelector('[role=dialog] [aria-label="Note title"]')!.getBoundingClientRect()
        return [...document.querySelectorAll<HTMLButtonElement>('[role=dialog] button')]
          .map((button) => ({ name: button.title || button.innerText.trim(), box: button.getBoundingClientRect() }))
          .filter(({ box }) => box.bottom <= title.top)
          .map(({ name, box }) => `${name}: ${Math.round(box.left)}-${Math.round(box.right)}`)
          .join(', ')
      },
      3500
    )
    for (const word of ['one ', 'two ']) {
      await a.writeInNote(word)
      await sleep(1100)
    }
    const pictures = await places
    expect(pictures[0]).toContain('Pin note')
    expect(pictures).toEqual([pictures[0]])
    await a.leave()
  })
})
