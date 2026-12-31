import { expect, it } from 'vitest'
import { admin, find, Person, sleep, useBrowser } from './people'

useBrowser()

it('live changes and saving go on after the login has expired, also with a slow clock', { timeout: 180_000 }, async () => {
  // The app renews the login by the clock of the device. If that is slow, the server is first to call it expired.
  const people = await Promise.all([
    Person.signedIn('a'),
    Person.signedIn('b', '#/tasks', { clockShift: -10 * 60_000 }),
  ])
  await sleep(125_000) // logins last 120 seconds here, see supabase/config.jsonc

  await admin.from('tasks').insert({ title: 'After the first login', position: -950 }).throwOnError()
  await Promise.all(people.map((person) => person.sees('After the first login')))
  for (const [i, person] of people.entries()) {
    await person.addTask(`Saved with a new login ${i}`)
    await expect.poll(() => find('tasks', { title: `Saved with a new login ${i}` })).toHaveLength(1)
    expect(person.errors).toEqual([])
    await person.leave()
  }
})

it('hundreds of changes at once do not freeze the open app', async () => {
  const a = await Person.signedIn('a')
  await a.page.evaluate(() => {
    const seen = window as unknown as { longestTask: number }
    seen.longestTask = 0
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) seen.longestTask = Math.max(seen.longestTask, entry.duration)
    }).observe({ type: 'longtask' })
  })
  const shown = async (text: string) => (await a.tasks()).filter((title) => title.startsWith(text)).length
  const rows = Array.from({ length: 600 }, (_, i) => ({ title: `Many ${i}`, position: 500 + i / 1000 }))

  await admin.from('tasks').insert(rows).throwOnError()
  // How fast the server passes on so many changes is not the question here
  const arrives = { timeout: 25_000 }
  await expect.poll(() => shown('Many'), arrives).toBeGreaterThan(0)
  await admin.from('tasks').update({ title: 'Renamed together' }).like('title', 'Many %').throwOnError()
  await expect.poll(() => shown('Renamed together'), arrives).toBeGreaterThan(0)
  await expect.poll(() => shown('Many'), arrives).toBe(0)
  await admin.from('tasks').delete().eq('title', 'Renamed together').throwOnError()
  await expect.poll(() => shown('Renamed together'), arrives).toBe(0)

  const longestTask = await a.page.evaluate(() => (window as unknown as { longestTask: number }).longestTask)
  expect(longestTask).toBeLessThan(1500) // it was a minute when each change was drawn on its own
  expect(a.errors).toEqual([])
  await a.leave()
})

// In this file because it runs last: 1200 new rows keep the realtime server busy for a while,
// and the other tests would wait for their changes.
it('more than 1000 tasks are loaded, although the server sends 1000 at a time', async () => {
  const { data: folder } = await admin.from('folders').insert({ name: 'Warehouse' }).select().single().throwOnError()
  const rows = Array.from({ length: 1200 }, (_, i) => ({ title: `Bulk ${i}`, position: 1000 + i, folder_id: folder.id }))
  await admin.from('tasks').insert(rows).throwOnError()
  const addToFolder = (title: string) => admin.from('tasks').insert({ title, position: 2200, folder_id: folder.id }).throwOnError()
  const a = await Person.signedIn('a')
  /** The number beside the folder. The one beside "All Tasks" also has the tasks of the tests that run meanwhile. */
  const getCount = () =>
    a.page.$eval(`aside a[href="#/folder/${folder.id}"]`, (link) => Number(link.textContent?.match(/\d+$/)?.[0]))
  await expect.poll(getCount).toBe(1200)

  // The next page starts after the last row of the one before, also when rows have disappeared in between
  await addToFolder('Bulk live')
  await expect.poll(getCount, { timeout: 25_000 }).toBe(1201) // the live connection is there
  await sleep(2500) // and has loaded everything again
  await a.page.exposeFunction('betweenPages', () =>
    admin.from('tasks').delete().in('title', ['Bulk 0', 'Bulk 1', 'Bulk 2']).throwOnError().then(() => undefined)
  )
  await a.page.evaluate(() => {
    const send = window.fetch
    let pages = 0
    window.fetch = async (input, init) => {
      const answer = await send(input, init)
      const isTasks = String(input).includes('/rest/v1/tasks') && (init?.method ?? 'GET') === 'GET'
      if (isTasks && ++pages === 1) await (window as unknown as { betweenPages: () => Promise<void> }).betweenPages()
      return answer
    }
    window.dispatchEvent(new Event('online')) // loads everything again
  })
  await expect.poll(() => find('tasks', { title: 'Bulk 0' })).toEqual([])
  await sleep(2000) // all pages are loaded
  // Live changes arrive in their order, but after so many rows it can take a while. With one more task at the end, the
  // number is right only when all of them are there: without it, the right number can also be seen for a moment while
  // rows are missing.
  await addToFolder('Bulk last')
  await expect.poll(getCount, { timeout: 25_000 }).toBe(1199)
  await a.leave()
  await admin.from('tasks').delete().eq('folder_id', folder.id).throwOnError()
  await admin.from('folders').delete().eq('id', folder.id).throwOnError()
})
