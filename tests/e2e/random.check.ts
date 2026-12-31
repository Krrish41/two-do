import { expect, it } from 'vitest'
import { admin, Person, sleep, useBrowser } from './people'

useBrowser()

/** To repeat a run that failed: RANDOM_SEED=<number from the message>. RANDOM_STEPS makes it longer. */
const SEED = Number(process.env.RANDOM_SEED) || Math.floor(Math.random() * 1e6)
const STEPS = Number(process.env.RANDOM_STEPS) || 25

const PAGES = ['#/today', '#/tasks', '#/bucket-list', '#/completed', '#/notes', '#/recycle-bin', '#/menu']
const WORDS = ['milk', 'rent', 'call', 'trip', 'book', 'cake']

/** Random numbers that are the same again with the same seed */
function createDice(seed: number) {
  let state = seed
  const roll = () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
  }
  return { roll, pick: <T>(items: readonly T[]) => items[Math.floor(roll() * items.length)] }
}

/** Clicks one of the elements that match, for example the third of ten. False if there is none. */
const clickOne = (person: Person, selector: string, roll: number) =>
  person.page.evaluate(
    (wanted, chance) => {
      const all = [...document.querySelectorAll<HTMLElement>(wanted)].filter((el) => el.offsetParent)
      const one = all[Math.floor(chance * all.length)]
      one?.click()
      return Boolean(one)
    },
    selector,
    roll
  )

const closeWindows = async ({ page }: Person) => {
  for (let i = 0; i < 4 && (await page.$('[role=dialog], [role=alertdialog]')); i++) {
    await page.keyboard.press('Escape')
    await sleep(350)
  }
}

/** One person who does whatever comes to mind. */
async function doThings(person: Person, name: string, seed: number, log: string[]) {
  const { roll, pick } = createDice(seed)
  const { page } = person
  let count = 0
  let isOffline = false

  const words = () => `${pick(WORDS)} ${name}${count++}`
  const typeIn = async (selector: string, text: string) => {
    if (!(await page.$(selector))) return
    await person.focusEnd(selector)
    await person.type(text)
  }
  const inTask = {
    title: () => typeIn('[role=dialog] [aria-label="Task title"]', ` ${name}`),
    notes: () => typeIn('[role=dialog] [aria-label="Description and notes"]', ` ${words()}`),
    choose: () => clickOne(person, '[role=dialog] .grid button', roll()), // Today, bucket list, dates, priority
    subtask: async () => {
      await typeIn('[role=dialog] [placeholder^="Add a subtask"]', words())
      await person.press('Enter')
    },
    tickSubtask: () => clickOne(person, '[role=dialog] [aria-label^="Mark subtask"]', roll()),
    tick: () => clickOne(person, '[role=dialog] [aria-label^="Mark as"]', roll()),
    remove: async () => {
      await person.click('Delete Task')
      await sleep(300)
      await person.click('Move to Bin')
    },
  }

  const actions = {
    go: () => person.goTo(pick(PAGES)),
    add: async () => {
      await person.goTo(pick(['#/today', '#/tasks', '#/bucket-list']))
      await person.addTask(words())
    },
    addInFolder: async () => {
      if (!(await clickOne(person, 'aside a[href^="#/folder/"]', roll()))) return
      await sleep(400)
      await person.addTask(words())
    },
    tick: () => clickOne(person, '[data-task-item] [aria-label^="Mark as"]', roll()),
    changeTask: async () => {
      if (!(await clickOne(person, '[data-task-item]', roll()))) return
      await sleep(300)
      for (let i = 0; i < 2; i++) await inTask[pick(Object.keys(inTask) as (keyof typeof inTask)[])]()
      await sleep(roll() * 700)
      await closeWindows(person)
    },
    move: async () => {
      await person.goTo('#/tasks')
      const handles = await page.$$('[aria-label="Drag task to reorder"]')
      if (handles.length < 2) return
      await pick(handles).focus()
      for (const key of ['Space', pick(['ArrowDown', 'ArrowUp'] as const), 'Space'] as const) {
        await person.press(key)
        await sleep(150)
      }
    },
    writeNote: async () => {
      await person.goTo('#/notes')
      if (roll() < 0.5) await person.click('New Note')
      else if (!(await clickOne(person, 'main h4', roll()))) return
      await sleep(600)
      await typeIn('[role=dialog] [aria-label="Note title"]', ` ${words()}`)
      await typeIn('[role=dialog] .tiptap', ` ${words()} #${pick(WORDS)}`)
      if (roll() < 0.3) await clickOne(person, '[role=dialog] [aria-label="Pin note"]', 0)
      if (roll() < 0.3) await clickOne(person, '[role=dialog] button[title]:is([title="Mint Glow"], [title="Soft Blue"], [title="Glass Clear"])', roll())
      if (roll() < 0.3) await clickOne(person, '[role=dialog] button[aria-pressed]:not([title])', roll()) // a tag
      await closeWindows(person)
    },
    bin: async () => {
      await person.goTo('#/recycle-bin')
      if (roll() < 0.5) await clickOne(person, 'main button[aria-pressed]', roll())
      await sleep(200)
      if (await clickOne(person, 'main button:is([aria-label^="Restore"], [aria-label^="Delete"])', roll())) {
        await sleep(300)
        await clickOne(person, '[role=alertdialog] button:last-of-type', 0.99)
      }
    },
    folder: async () => {
      // Phones have a page for what is in the sidebar on wider screens
      await person.goTo('#/menu')
      const isPhone = page.viewport()!.isMobile
      const place = isPhone ? 'main' : 'aside'
      if (roll() < 0.6) {
        await clickOne(person, isPhone ? 'main button:not([aria-label])' : 'aside [aria-label="New folder"]', 0)
        await sleep(400)
        await typeIn('[role=dialog] input', words())
        await person.press('Enter')
      } else if (await clickOne(person, `${place} [aria-label^="Delete"]`, roll())) {
        await sleep(300)
        await clickOne(person, '[role=alertdialog] button:last-of-type', 0.99)
      }
    },
    changeFolder: async () => {
      if (!(await clickOne(person, 'aside a[href^="#/folder/"]', roll()))) return
      await sleep(400)
      if (!(await clickOne(person, 'main [aria-label="Edit folder"]', 0))) return
      await sleep(400)
      if (roll() < 0.5) await typeIn('[role=dialog] input', name)
      if (roll() < 0.7) await clickOne(person, '[role=dialog] [aria-label="Color"] button', roll())
      if (roll() < 0.3) await clickOne(person, '[role=dialog] .grid button', roll())
      await person.click('Save')
    },
    changeTag: async () => {
      await person.goTo('#/menu')
      if (!(await clickOne(person, '[title="Manage Tags"]', 0))) return
      await sleep(400)
      if (!(await clickOne(person, '[role=dialog] [aria-label^="Edit tag"]', roll()))) return
      if (roll() < 0.5) await typeIn('[role=dialog] [aria-label="Tag name"]', name)
      if (roll() < 0.7) await clickOne(person, '[role=dialog] form button[aria-pressed]', roll())
      await person.click('Save')
    },
    undo: () => clickOne(person, '[role=status] button', 0),
    connection: async () => {
      isOffline = !isOffline
      await page.setOfflineMode(isOffline)
    },
    restart: async () => {
      await person.closeApp()
      await page.goto(`${new URL(page.url() === 'about:blank' ? address : page.url()).origin}/${pick(PAGES)}`)
      await page.waitForSelector('main')
      await sleep(600)
    },
  }
  const address = page.url()
  const often: (keyof typeof actions)[] = ['add', 'add', 'tick', 'tick', 'changeTask', 'changeTask', 'changeTask', 'writeNote', 'writeNote']
  const choices = [...often, ...(Object.keys(actions) as (keyof typeof actions)[])]

  for (let i = 0; i < STEPS; i++) {
    const action = pick(choices)
    log.push(`${name}: ${action}${isOffline ? ' (offline)' : ''}`)
    await actions[action]().catch((error: Error) => log.push(`${name}:   ${error.message.split('\n')[0]}`))
    await closeWindows(person)
    await sleep(roll() * 300)
  }
  await page.setOfflineMode(false)
}

/** Everything that both people see in the same way, page by page. */
async function readAll(person: Person) {
  const seen: Record<string, string[]> = {}
  // The menu page with the folders and tags exists on narrow screens only
  await person.page.setViewport({ ...person.page.viewport()!, width: 390, height: 844 })
  for (const hash of PAGES) {
    await person.goTo(hash)
    const read = async () => {
      // Long lists are drawn as far as somebody has scrolled
      await person.page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
      await sleep(400)
      return person.page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('[data-task-item], main h4, main .truncate')]
          .map((el) => (el.closest<HTMLElement>('.group, .glass-panel') ?? el).innerText.replace(/\s+/g, ' '))
          .filter((text) => !/^(Partner \w|\w@test\.local)$/.test(text)) // the menu shows who is signed in
      )
    }
    seen[hash] = await read()
    if (hash !== '#/recycle-bin') continue
    await clickOne(person, 'main button[aria-pressed]', 0.99)
    await sleep(200)
    seen.binnedTasks = await read()
  }
  return seen
}

it(`random changes on three devices end up the same everywhere (seed ${SEED})`, { timeout: 600_000 }, async () => {
  const people = await Promise.all([
    Person.signedIn('a'),
    Person.signedIn('b', '#/today', { isPhone: true }),
    Person.signedIn('a', '#/notes'),
  ])
  const log: string[] = []
  await Promise.all(people.map((person, i) => doThings(person, ['x', 'y', 'z'][i], SEED + i, log)))

  await sleep(12_000) // the longest pause before a waiting change is sent, and the messages about it
  const fresh = await Person.signedIn('b')
  const expected = await readAll(fresh)
  const steps = log.join('\n')
  for (const person of people) expect(await readAll(person), steps).toEqual(expected)
  const errors = people.flatMap((person) => person.errors)
  // No connection, or a change to something that the other person has deleted for good
  const isExpected = (error: string) => /Failed to (load|fetch)|ERR_|WebSocket|No row was saved/i.test(error)
  expect(errors.filter((error) => !isExpected(error)), steps).toEqual([])

  const { data: tasks } = await admin.from('tasks').select('id, title, parent_task_id').throwOnError()
  expect(tasks!.filter((t) => !t.title.trim())).toEqual([])
  await Promise.all([...people, fresh].map((person) => person.leave()))
})
