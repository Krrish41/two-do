import { existsSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import puppeteer, { type Browser, type KeyInput, type Page } from 'puppeteer'
import { afterAll, beforeAll, expect, inject } from 'vitest'
import type { Database } from '../../src/lib/database.types'
import { PASSWORD } from './globalSetup'

export type Name = 'a' | 'b' | 'outsider'

export const e2e = inject('e2e')
export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Docker can lose a request while the computer is very busy. A test that only looks asks again then and does not wait
 * for the lost answer. Changes are sent once, or they could happen twice.
 */
const askAgain: typeof fetch = async (input, init) => {
  if ((init?.method ?? 'GET') !== 'GET') return fetch(input, init)
  for (let tries = 1; ; tries++) {
    try {
      return await fetch(input, { ...init, signal: AbortSignal.timeout(2500) })
    } catch (error) {
      if (tries === 3) throw error
    }
  }
}

const connect = (key: string) =>
  createClient<Database>(e2e.apiUrl, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: askAgain },
  })

/** Sees and changes everything. Used to look at what is really stored. */
export const admin = connect(e2e.serviceKey)
export const visitor = () => connect(e2e.anonKey)

/** One person without a browser, with their own login and the access rules of the database. */
export async function asUser(name: Name) {
  const client = visitor()
  const { error } = await client.auth.signInWithPassword({ email: `${name}@test.local`, password: PASSWORD })
  if (error) throw error
  return client
}

export async function find<T extends keyof Database['public']['Tables']>(table: T, match: Record<string, unknown>) {
  const { data, error } = await admin.from(table as 'tasks').select('*').match(match)
  if (error) throw error
  return data as unknown as Database['public']['Tables'][T]['Row'][]
}

const INSTALLED_BROWSERS = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
]

let browser: Browser

/** Call this once at the top of a test file. */
export function useBrowser() {
  beforeAll(async () => {
    browser = await puppeteer.launch({
      executablePath: INSTALLED_BROWSERS.find((path) => existsSync(path)),
      // Everything on this computer shares the graphics card. While a game or other tests use it, a page can wait for
      // it for many seconds, and in one case a browser did not answer at all.
      args: ['--disable-gpu'],
      // A browser that does not answer when it is told to close is ended after this time.
      protocolTimeout: 45_000,
    })
  })
  afterAll(() => browser.close())
}

/** A window with its own storage, without a person. */
export const newPage = async () => (await browser.createBrowserContext()).newPage()

export interface Device {
  isPhone?: boolean
  /** How far the clock of this device is wrong, in milliseconds */
  clockShift?: number
  /** The browser is set to block all cookies and data of websites */
  hasNoStorage?: boolean
}

/** The content of a note with one paragraph */
export const paragraph = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })

/** One person with the app open in a browser of their own. */
export class Person {
  /** What went wrong in the browser console. Tests that cut the connection expect entries here. */
  readonly errors: string[] = []

  private constructor(readonly page: Page) {}

  static async atLogin(device: Device = {}): Promise<Person> {
    const context = await browser.createBrowserContext()
    const page = await context.newPage()
    const person = new Person(page)
    await page.setViewport(
      device.isPhone ? { width: 390, height: 844, isMobile: true, hasTouch: true } : { width: 1366, height: 800 }
    )
    if (device.clockShift) {
      await page.evaluateOnNewDocument((shift) => {
        const realNow = Date.now
        Date.now = () => realNow() + shift
        window.Date = new Proxy(Date, {
          construct: (target, args) => (args.length ? new target(...(args as [])) : new target(Date.now())),
        })
      }, device.clockShift)
    }
    // Two windows cannot both have the focus. Without this the browser slows the second one down.
    await (await page.createCDPSession()).send('Emulation.setFocusEmulationEnabled', { enabled: true })
    page.on('pageerror', (error) => person.errors.push(String(error)))
    page.on('console', (message) => message.type() === 'error' && person.errors.push(message.text()))
    page.on('dialog', (dialog) => void dialog.accept())
    await page.evaluateOnNewDocument(
      (url, key, hasNoStorage) => {
        if (location.protocol === 'about:') return // the empty page has no storage
        const addresses: Record<string, string> = { two_do_supabase_url: url, two_do_supabase_anon_key: key }
        if (!hasNoStorage) return Object.entries(addresses).forEach(([name, value]) => localStorage.setItem(name, value))

        const refuse = () => {
          throw new DOMException('Access is denied for this document.', 'SecurityError')
        }
        // Only the way to the test database can be read
        const getItem = (name: string) => addresses[name] ?? refuse()
        const storage = new Proxy({}, { get: (_, method) => (method === 'getItem' ? getItem : refuse), ownKeys: refuse })
        Object.defineProperty(window, 'localStorage', { value: storage })
        Object.defineProperty(window, 'sessionStorage', { get: refuse })
        window.indexedDB.open = refuse
        navigator.locks.request = async () => refuse()
      },
      e2e.apiUrl,
      e2e.anonKey,
      device.hasNoStorage ?? false
    )
    await page.goto(e2e.siteUrl)
    await page.waitForSelector('input[type=email]')
    return person
  }

  static async signedIn(name: Name, hash = '#/tasks', device: Device = {}): Promise<Person> {
    const person = await Person.atLogin(device)
    await person.signIn(name)
    await person.page.waitForSelector('aside')
    await person.goTo(hash)
    await sleep(900) // the live connection is made in the background
    return person
  }

  async signIn(name: Name, password = PASSWORD) {
    for (const [type, value] of [['email', `${name}@test.local`], ['password', password]]) {
      await this.page.$eval(`input[type=${type}]`, (input) => (input as HTMLInputElement).select())
      await this.page.type(`input[type=${type}]`, value)
    }
    await this.page.click('#login-submit-button')
  }

  async goTo(hash: string) {
    await this.page.evaluate((target) => void (location.hash = target), hash)
    await sleep(500)
  }

  text = () => this.page.evaluate(() => document.body.innerText)

  /** A long list is drawn only as far as somebody has scrolled. This goes to its end and back. */
  private drawLists = () =>
    this.page.evaluate(async () => {
      const from = window.scrollY
      const count = () => document.querySelectorAll('main *').length
      for (let before = -1; before !== count(); ) {
        before = count()
        window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })
        for (let i = 0; i < 6; i++) await new Promise(requestAnimationFrame)
      }
      window.scrollTo({ top: from, behavior: 'instant' })
    })

  /** On the page, if need be after scrolling */
  sees = (text: string) =>
    expect
      .poll(async () => {
        const shown = await this.text()
        if (shown.includes(text)) return shown
        await this.drawLists()
        return this.text()
      })
      .toContain(text)
  seesNo = (text: string) => expect.poll(this.text).not.toContain(text)

  press = (key: KeyInput) => this.page.keyboard.press(key)
  type = (text: string, delay = 0) => this.page.keyboard.type(text, { delay })

  /** Clicks a button with this text or label, one in an open window before the ones behind it. */
  async click(label: string) {
    const wasFound = await this.page.evaluate((wanted) => {
      const button = [...document.querySelectorAll('button'), ...document.querySelectorAll<HTMLButtonElement>('[role=dialog] button')]
        .reverse()
        .find((b) => b.ariaLabel === wanted || b.textContent?.trim() === wanted)
      button?.click()
      return Boolean(button)
    }, label)
    if (!wasFound) throw new Error(`There is no button "${label}"`)
  }

  /** Clicks something inside the row of a task, or the row itself. */
  async clickTask(title: string, selector?: string) {
    await this.sees(title)
    const click = () =>
      this.page.evaluate(
        (text, inner) => {
          const rows = [...document.querySelectorAll<HTMLElement>('[data-task-item]')].filter((r) => r.innerText.includes(text))
          const target = inner ? rows.map((r) => r.querySelector<HTMLElement>(inner)).find(Boolean) : rows[0]
          target?.click()
          return Boolean(target)
        },
        title,
        selector
      )
    // Another task with this title can be on the screen while the wanted one is further down and not drawn yet
    const scrollAndClick = async () => {
      if (await click()) return true
      await this.drawLists()
      return click()
    }
    await expect.poll(scrollAndClick, { message: `"${title}" in the list with ${selector ?? 'a row'}` }).toBe(true)
    if (!selector) await this.page.waitForSelector('[role=dialog]')
  }

  /** Titles of the shown tasks, in order. */
  async tasks(isDone = false) {
    await this.drawLists()
    return this.page.$$eval(
      '[data-task-item]',
      (rows, label) =>
        rows.filter((r) => r.querySelector(`[aria-label="${label}"]`)).map((r) => (r as HTMLElement).innerText.split('\n')[0]),
      isDone ? 'Mark as incomplete' : 'Mark as complete'
    )
  }

  async addTask(title: string) {
    await this.page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await this.press('n')
    await this.type(title)
    await this.press('Enter')
  }

  /**
   * 20 milliseconds after it got the focus, the note editor puts the cursor back to where it was. It also hears of a
   * moved cursor a moment later. A page that is busy does both much later. So this waits with a timer of the page: it
   * ends after the earlier ones, however slow the page is. No person presses the next key that fast.
   */
  letCursorSettle = () => this.page.evaluate(() => new Promise<void>((resolve) => setTimeout(resolve, 50)))

  async focusEnd(selector: string, key: 'End' | 'Home' = 'End') {
    await this.page.focus(selector)
    await this.letCursorSettle()
    await this.page.keyboard.down('Control')
    await this.press(key)
    await this.page.keyboard.up('Control')
    await this.letCursorSettle()
  }

  async openNote(title: string) {
    await this.sees(title)
    await this.page.evaluate((text) => {
      const heading = [...document.querySelectorAll<HTMLElement>('main h4')].find((h) => h.textContent?.includes(text))
      heading?.click()
    }, title)
    await this.page.waitForSelector('[role=dialog] .tiptap')
    await sleep(500)
  }

  noteText = () => this.page.$eval('[role=dialog] .tiptap', (editor) => (editor as HTMLElement).innerText)

  async writeInNote(text: string) {
    await this.focusEnd('[role=dialog] .tiptap')
    await this.type(text)
  }

  async closeWindow() {
    await this.press('Escape')
    await this.page.waitForSelector('[role=dialog]', { hidden: true })
  }

  /** A field of a form as the app, the browser and a screen reader see it */
  field = (selector: string) =>
    this.page.$eval(selector, (element) => {
      const field = element as HTMLInputElement
      return {
        says: document.getElementById(field.getAttribute('aria-describedby') ?? '')?.innerText ?? null,
        isInvalid: field.getAttribute('aria-invalid') === 'true',
        hasFocus: document.activeElement === field,
        isRequired: field.required,
        hasBubble: !field.form!.noValidate,
      }
    })

  /** What the message at the edge of the screen says */
  message = () =>
    this.page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('[role=alert], [role=status]')].map((box) => box.innerText).join(' | ')
    )
  isToldThat = (text: RegExp) => expect.poll(this.message, { timeout: 15_000 }).toMatch(text)

  /** The server handles these requests at once, but its answer arrives later. */
  delayAnswers = (method: string, table: string, ms: number) =>
    this.page.evaluate(
      (wantedMethod, wantedTable, wait) => {
        const send = window.fetch
        window.fetch = async (input, init) => {
          const answer = await send(input, init)
          if ((init?.method ?? 'GET') === wantedMethod && String(input).includes(`/rest/v1/${wantedTable}`)) {
            await new Promise((resolve) => setTimeout(resolve, wait))
          }
          return answer
        }
      },
      method,
      table,
      ms
    )

  /**
   * From now on changes wait before they are sent, and lists wait before they arrive, each until `letThrough` is
   * called for them. The server reads the lists at once. A list that is asked for after the changes were sent never
   * arrives, or it would put right what an older one did wrong.
   */
  holdBack = () =>
    this.page.evaluate(() => {
      const opened: Record<string, () => void> = {}
      const closed = (name: string) => new Promise<void>((open) => (opened[name] = open))
      const [changes, lists] = [closed('changes'), closed('lists')]
      let areChangesSent = false
      Object.assign(window, {
        letThrough: (name: string) => {
          areChangesSent = true
          opened[name]()
        },
      })
      const send = window.fetch
      window.fetch = async (input, init) => {
        const isData = String(input).includes('/rest/v1/')
        const isList = (init?.method ?? 'GET') === 'GET'
        if (isData && !isList) await changes
        if (isData && isList && areChangesSent) await new Promise(() => {})
        const answer = await send(input, init)
        if (isData && isList) await lists
        return answer
      }
    })
  letThrough = (what: 'changes' | 'lists') =>
    this.page.evaluate((name) => (window as unknown as { letThrough: (name: string) => void }).letThrough(name), what)

  /**
   * Makes a change and watches the thing on the page whose text begins like this. `way` is how far it moves in all, and
   * `jump` the largest part of it that comes at once, in pixels. What a slide covers between two pictures is no jump.
   * The animations take ten times as long meanwhile, so pictures that a busy computer leaves out do not matter.
   */
  async watchMove(text: string, change: () => Promise<unknown>) {
    const cdp = await this.page.createCDPSession()
    await cdp.send('Animation.enable')
    await cdp.send('Animation.setPlaybackRate', { playbackRate: 0.1 })
    const watching = this.page.evaluate(async (beginning) => {
      let thing: HTMLElement | undefined
      const getPlace = () => {
        if (!thing?.isConnected) {
          thing = [...document.querySelectorAll<HTMLElement>('main *')].filter((e) => e.innerText?.startsWith(beginning)).at(-1)
        }
        return thing!.getBoundingClientRect().y + window.scrollY
      }
      const pictures: { at: number; y: number }[] = []
      for (const end = performance.now() + 3500; performance.now() < end; ) {
        const at = await new Promise(requestAnimationFrame)
        pictures.push({ at, y: getPlace() })
      }
      return pictures
    }, text)
    await change()
    const pictures = await watching
    await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 })
    await cdp.detach()

    const steps = pictures.slice(1).map(({ at, y }, i) => ({ by: Math.abs(y - pictures[i].y), ms: at - pictures[i].at }))
    const way = steps.reduce((sum, { by }) => sum + by, 0)
    // The clock of the pictures is slowed down as well: a slide takes 200 ms on it. With "ease-out" it starts 1.75
    // times as fast as an even one.
    return { way, jump: Math.max(...steps.map(({ by, ms }) => by - (1.75 * way * ms) / 200)) }
  }

  /** A real double click with the mouse on a button with this text or label */
  async doubleClick(label: string) {
    const place = await this.page.evaluate((wanted) => {
      const button = [...document.querySelectorAll('button')]
        .reverse()
        .find((b) => b.ariaLabel === wanted || b.textContent?.trim() === wanted)!
      const { x, y, width, height } = button.getBoundingClientRect()
      return { x: x + width / 2, y: y + height / 2 }
    }, label)
    await this.page.mouse.click(place.x, place.y, { count: 2, delay: 5 })
  }

  /** Leaves the app after the time it takes to write its copy on this device. */
  async closeApp() {
    await sleep(1500)
    await this.page.evaluate(() => {
      // While pages change, the browser forgets for a moment that it is meant to be offline
      if (!navigator.onLine) window.fetch = () => Promise.reject(new TypeError('Failed to fetch'))
    })
    await this.page.goto('about:blank')
  }

  leave = () => this.page.browserContext().close()
}
