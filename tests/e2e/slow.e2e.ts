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

// In this file because it runs last: 1200 new rows keep the realtime server busy for a while,
// and the other tests would wait for their changes.
it('more than 1000 tasks are loaded, although the server sends 1000 at a time', async () => {
  const rows = Array.from({ length: 1200 }, (_, i) => ({ title: `Bulk ${i}`, position: 1000 + i }))
  await admin.from('tasks').insert(rows).throwOnError()
  const a = await Person.signedIn('a')
  const difference = async () => {
    const { count } = await admin
      .from('tasks')
      .select('id', { count: 'exact', head: true })
      .is('parent_task_id', null)
      .is('deleted_at', null)
      .eq('is_completed', false)
    const shown = await a.page.$$eval('aside a', (links) => links.find((l) => l.textContent?.includes('All Tasks'))?.textContent)
    return Number(shown?.match(/\d+/)?.[0]) - (count ?? 0)
  }
  await expect.poll(difference).toBe(0)
  await a.leave()
  await admin.from('tasks').delete().like('title', 'Bulk %')
})
