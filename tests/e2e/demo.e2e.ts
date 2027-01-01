import { describe, expect, it } from 'vitest'
import { e2e, find, Person, sleep, useBrowser } from './people'

useBrowser()

const DEMO_TASK = 'Water the plants'

/** Everything the browser keeps for this page: local storage, its database and the files of the app. */
const getKept = (person: Person) =>
  person.page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('two-do')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const store = database.transaction('copy').objectStore('copy')
    const copy = await new Promise<unknown[]>((resolve, reject) => {
      const request = store.getAll()
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    database.close()
    const files = await Promise.all(
      (await caches.keys()).map(async (name) => [name, (await (await caches.open(name)).keys()).map(({ url }) => url)])
    )
    const text = (_: string, value: unknown) => (value instanceof Map ? [...value] : value)
    return { storage: { ...localStorage }, copy: JSON.stringify(copy, text), files }
  })

/** Where the page sends something, besides the site itself */
const watchRequests = (person: Person) => {
  const requests: string[] = []
  person.page.on('request', (request) => {
    const url = request.url()
    if (url.startsWith('http') && !url.startsWith(e2e.siteUrl)) requests.push(url)
  })
  return requests
}

const openDemo = async (person: Person, hash = '') => {
  await person.page.goto('about:blank')
  await person.page.goto(`${e2e.siteUrl}?demo${hash}`)
  await person.page.waitForFunction(() => document.querySelector('main [data-task-item]'))
}

describe('the demo', () => {
  it('opens from the login page, asks no server, and leads back', async () => {
    const visitor = await Person.atLogin()
    const requests = watchRequests(visitor)
    const sizes = await visitor.page.$$eval('form button', (all) => all.map((b) => `${b.offsetWidth}x${b.offsetHeight}`))
    expect(sizes).toHaveLength(2)
    expect(sizes[1]).toBe(sizes[0])

    await Promise.all([visitor.page.waitForNavigation(), visitor.click('Look around first')])
    await visitor.sees(DEMO_TASK)
    await visitor.sees('Changes are not saved')
    await visitor.addTask('Only for a moment')
    await visitor.sees('Only for a moment')
    await sleep(1500) // the time after which the lists of a signed-in person are written down
    expect(requests).toEqual([])
    expect(await find('tasks', { title: 'Only for a moment' })).toHaveLength(0)

    await Promise.all([visitor.page.waitForNavigation(), visitor.click('Back to sign-in')])
    await visitor.page.waitForSelector('#login-submit-button')
    expect(visitor.page.url()).not.toContain('demo')
    expect(visitor.errors).toEqual([])
    await visitor.leave()
  })

  it('leaves everything of the person who is signed in on the same browser as it was', async () => {
    const a = await Person.signedIn('a')
    await a.page.evaluate(async () => void (await navigator.serviceWorker.ready))
    await a.addTask('Known before the demo')
    await expect.poll(() => find('tasks', { title: 'Known before the demo' })).toHaveLength(1)
    await sleep(1500)

    await a.page.setOfflineMode(true)
    await a.addTask('Unsent before the demo')
    await a.sees('Unsent before the demo')
    await a.closeApp()

    await a.page.setOfflineMode(false)
    await a.page.goto(`${e2e.siteUrl}logo.svg`) // the same storage, without the app
    const before = await getKept(a)
    expect(Object.keys(before.storage).filter((key) => key.startsWith('two_do_unsent:'))).toHaveLength(1)
    expect(before.copy).toContain('Known before the demo')
    expect(before.files).not.toEqual([])

    const requests = watchRequests(a)
    await a.page.setOfflineMode(true)
    await openDemo(a) // the app is on this device, and the demo with it
    await a.page.setOfflineMode(false)
    await openDemo(a, '#/tasks')
    await a.sees(DEMO_TASK)
    const text = await a.text()
    expect(text).not.toContain('before the demo')

    // Everything that is written down for a signed-in person
    await a.addTask('Made in the demo')
    await a.clickTask(DEMO_TASK, '[aria-label="Mark as complete"]')
    const theme = await a.page.evaluate(() => document.documentElement.dataset.theme)
    await a.page.click('aside [aria-label*="theme" i], aside [title*="theme" i]')
    await expect.poll(() => a.page.evaluate(() => document.documentElement.dataset.theme)).not.toBe(theme)
    await a.goTo('#/notes')
    await a.openNote('Recipes to try')
    await a.writeInNote(' And bread.')
    await a.closeWindow()
    await sleep(1500)
    expect(await getKept(a)).toEqual(before)
    expect(requests).toEqual([])
    expect(await find('tasks', { title: 'Unsent before the demo' })).toHaveLength(0)

    await Promise.all([a.page.waitForNavigation(), a.click('Back to sign-in')])
    await a.goTo('#/tasks')
    await a.sees('Known before the demo')
    await a.sees('Unsent before the demo')
    await a.seesNo('Made in the demo')
    await expect.poll(() => find('tasks', { title: 'Unsent before the demo' })).toHaveLength(1)
    expect(await find('tasks', { title: 'Made in the demo' })).toHaveLength(0)
    await a.leave()
  })

  it('has its way back on a phone on every page', async () => {
    const visitor = await Person.atLogin({ isPhone: true })
    expect(await visitor.page.$('[aria-hidden] [data-task-item]')).toBeNull() // the cards are for wide windows
    await openDemo(visitor)
    for (const page of ['today', 'tasks', 'notes', 'bucket-list', 'menu', 'recycle-bin']) {
      await visitor.goTo(`#/${page}`)
      await visitor.sees('Back to sign-in')
    }
    await visitor.leave()
  })
})
