import { describe, expect, it } from 'vitest'
import { admin, asUser, e2e, find, paragraph, Person, sleep, useBrowser } from './people'

useBrowser()

const addTask = (title: string) => admin.from('tasks').insert({ title, position: -3000 }).throwOnError()

/** The login on this device is over its time, as after an hour in the pocket. */
const expireLogin = (person: Person) =>
  person.page.evaluate(() => {
    const key = Object.keys(localStorage).find((name) => name.endsWith('auth-token'))!
    const session = JSON.parse(localStorage.getItem(key)!)
    localStorage.setItem(key, JSON.stringify({ ...session, expires_at: Math.floor(Date.now() / 1000) - 3600 }))
  })

describe('an expired login', () => {
  it('and no connection do not lead to the login page', async () => {
    await addTask('Still here')
    const [a, b] = await Promise.all([Person.signedIn('a'), asUser('b')])
    await a.sees('Still here')
    const address = a.page.url()
    await sleep(1500)
    await expireLogin(a)
    await a.closeApp()
    await a.page.setOfflineMode(true)
    await a.page.goto(address)
    await a.sees('Still here')
    await sleep(2000)
    expect(await a.page.$('input[type=email]')).toBeNull()

    await b.from('tasks').insert({ title: 'News for later', position: -3001 }).throwOnError()
    await a.page.setOfflineMode(false)
    await expect.poll(a.text, { timeout: 40_000 }).toContain('News for later')
    await a.leave()
  }, 90_000)

  it('that cannot be renewed right now does not empty the lists', async () => {
    await addTask('Do not vanish')
    const a = await Person.signedIn('a')
    await a.sees('Do not vanish')
    const cdp = await a.page.createCDPSession()
    await cdp.send('Network.enable')
    await cdp.send('Network.setBlockedURLs', { urls: ['*/auth/v1/*'] })
    await expireLogin(a)
    // Coming back to the app loads everything again
    await a.page.evaluate(() => window.dispatchEvent(new Event('online')))
    await sleep(35_000) // the library tries to renew the login for 30 seconds
    await a.sees('Do not vanish')
    await cdp.send('Network.setBlockedURLs', { urls: [] })
    await a.addTask('And goes on')
    await expect.poll(() => find('tasks', { title: 'And goes on' }), { timeout: 40_000 }).toHaveLength(1)
    await a.leave()
  }, 120_000)

  it('does not stop signing out from leaving nothing on the device', async () => {
    await addTask('Private thing')
    const a = await Person.signedIn('a')
    await a.sees('Private thing')
    await sleep(1500)
    await expireLogin(a)
    await a.page.setOfflineMode(true)
    await a.addTask('Never sent')
    await a.click('Sign out')
    await sleep(400)
    await a.click('Sign Out')
    await a.page.waitForSelector('input[type=email]', { timeout: 40_000 })
    await sleep(500)
    const leftovers = await a.page.evaluate(async () => {
      const databases = await indexedDB.databases()
      const contents = await Promise.all(
        databases.map(
          ({ name }) =>
            new Promise<unknown[]>((resolve) => {
              const opening = indexedDB.open(name!)
              opening.onsuccess = () => {
                const db = opening.result
                const stores = [...db.objectStoreNames]
                if (stores.length === 0) return resolve([])
                const reading = db.transaction(stores).objectStore(stores[0]).getAll()
                reading.onsuccess = () => resolve(reading.result)
              }
            })
        )
      )
      return JSON.stringify([contents, { ...localStorage }])
    })
    expect(leftovers).not.toContain('Private thing')
    expect(leftovers).not.toContain('Never sent')
    expect(leftovers).not.toContain('auth-token')
    await a.leave()
  })
})

it('the login page says below a field what is wrong with it, until it is right', async () => {
  const person = await Person.atLogin()
  const [email, password] = ['#login-email', '#login-password']
  const right = { says: null, isInvalid: false, isRequired: true, hasBubble: false }
  const wrong = (says: string) => ({ ...right, says, isInvalid: true })
  expect(await person.field(email)).toEqual({ ...right, hasFocus: false })

  await person.page.click('#login-submit-button')
  await expect.poll(() => person.field(email)).toEqual({ ...wrong('Please enter your email address.'), hasFocus: true })
  expect(await person.field(password)).toEqual({ ...wrong('Please enter your password.'), hasFocus: false })

  await person.type('partner')
  expect(await person.field(email)).toEqual({ ...wrong('An email address looks like name@example.com.'), hasFocus: true })
  await person.type('@example.com')
  expect(await person.field(email)).toEqual({ ...right, hasFocus: true })

  // Now the password is the first wrong field
  await person.press('Enter')
  await expect.poll(() => person.field(password)).toEqual({ ...wrong('Please enter your password.'), hasFocus: true })
  await person.type('x')
  expect(await person.field(password)).toEqual({ ...right, hasFocus: true })
  await expect.poll(person.text).not.toContain('Please enter')
  await person.leave()
})

it('a text that still waits for its note does not go on under the login of the next person', async () => {
  const person = await Person.atLogin()
  await person.page.evaluate(
    (userId, noteId, text, before) => {
      // As if the app had been closed before this text was sent
      const args = [noteId, text, { content: before, updated_at: '' }]
      localStorage.setItem(`two_do_unsent:~text:${noteId}`, JSON.stringify({ userId, tab: 'closed', action: 'notes.text', args }))
      // From the second time on the list of notes takes a while
      const send = window.fetch
      let loads = 0
      window.fetch = async (input, init) => {
        const isList = (init?.method ?? 'GET') === 'GET' && String(input).includes('/rest/v1/notes')
        if (isList && loads++ > 0) await new Promise((resolve) => setTimeout(resolve, 2500))
        return send(input, init)
      }
    },
    e2e.userIds.a,
    crypto.randomUUID(),
    paragraph('Left behind'),
    paragraph('Before')
  )
  await person.signIn('a')
  await person.page.waitForSelector('aside')
  await sleep(1500)
  await person.click('Sign out')
  await sleep(400)
  await person.click('Sign Out')
  await person.page.waitForSelector('input[type=email]')
  await person.signIn('b')
  await person.page.waitForSelector('aside')
  await sleep(5000)
  expect(JSON.stringify(await find('notes', { created_by: e2e.userIds.b }))).not.toContain('Left behind')
  await person.leave()
})
