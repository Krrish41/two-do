import { expect, it } from 'vitest'
import { admin, asUser, find, Person, sleep, useBrowser } from './people'

useBrowser()

it('live changes and saving go on after the login token has expired', { timeout: 180_000 }, async () => {
  const a = await Person.signedIn('a')
  const token = () =>
    a.page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => k.endsWith('auth-token'))
      return JSON.parse(localStorage.getItem(key ?? '') ?? '{}').access_token as string
    })
  const first = await token()
  await sleep(125_000) // tokens last 120 seconds here, see supabase/config.jsonc
  expect(await token()).not.toBe(first)

  const b = await asUser('b')
  await b.from('tasks').insert({ title: 'After the first token', position: -950 }).throwOnError()
  await a.sees('After the first token')
  await a.addTask('Saved with the new token')
  await expect.poll(() => find('tasks', { title: 'Saved with the new token' })).toHaveLength(1)
  expect(a.errors).toEqual([])
  await a.leave()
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
