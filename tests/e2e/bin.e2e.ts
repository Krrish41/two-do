import { describe, expect, it } from 'vitest'
import type { Database } from '../../src/lib/database.types'
import { admin, asUser, find, paragraph, Person, sleep, useBrowser } from './people'

useBrowser()

const addTasks = async (rows: Database['public']['Tables']['tasks']['Insert'][]) =>
  (await admin.from('tasks').insert(rows).select().throwOnError()).data
const openBin = (person: Person, name: 'Notes' | 'Tasks') =>
  person.page.$$eval('main button', (all, tab) => all.find((b) => b.textContent?.startsWith(tab))!.click(), `${name} (`)

/** These empty the bin of both people. All other files are done by then, or it would take what their tests have in it. */
describe('emptying the bin', () => {
  it('spares what the other person has restored meanwhile', async () => {
    const deleted_at = new Date().toISOString()
    const [task, rubbish] = await addTasks(['Rescued task', 'Real rubbish'].map((title) => ({ title, deleted_at })))
    const [step] = await addTasks([{ title: 'Its step', parent_task_id: task.id, deleted_at }])
    const { data: notes } = await admin
      .from('notes')
      .insert(['Rescued note', 'Real trash'].map((title) => ({ title, content: paragraph('Text'), deleted_at })))
      .select()
      .throwOnError()

    const [a, b] = await Promise.all([Person.signedIn('a', '#/recycle-bin'), asUser('b')])
    await a.sees('Rescued note')
    await a.page.setOfflineMode(true)
    for (const bin of ['Notes', 'Tasks'] as const) {
      await openBin(a, bin)
      await sleep(300)
      await a.click(`Empty ${bin} Bin`)
      await sleep(400)
      await a.click('Empty Bin')
      await sleep(400)
    }
    await b.from('notes').update({ deleted_at: null }).eq('id', notes[0].id).throwOnError()
    await b.from('tasks').update({ deleted_at: null }).in('id', [task.id, step.id]).throwOnError()

    await a.page.setOfflineMode(false)
    await expect.poll(() => find('tasks', { id: rubbish.id }), { timeout: 15_000 }).toEqual([])
    await expect.poll(() => find('notes', { id: notes[1].id })).toEqual([])
    await a.isToldThat(/in the meantime/)
    expect(await find('notes', { id: notes[0].id })).toHaveLength(1)
    expect(await find('tasks', { title: 'Its step' })).toHaveLength(1)
    await a.goTo('#/tasks')
    await a.sees('Rescued task')
    await a.goTo('#/notes')
    await a.sees('Rescued note')
    await a.leave()
  })

  it('brings back only what is still there when the second half is refused', async () => {
    const deleted_at = new Date().toISOString()
    await addTasks(Array.from({ length: 150 }, (_, i) => ({ title: `Half ${i}`, position: 9000 + i, deleted_at })))
    const a = await Person.signedIn('a', '#/recycle-bin')
    await a.page.evaluate(() => {
      const send = window.fetch
      let count = 0
      window.fetch = async (input, init) =>
        init?.method === 'DELETE' && ++count === 2
          ? new Response('{"message":"refused"}', { status: 403, headers: { 'content-type': 'application/json' } })
          : send(input, init)
    })
    await openBin(a, 'Tasks')
    await a.sees('Half 1')
    await a.click('Empty Tasks Bin')
    await sleep(500)
    await a.click('Empty Bin')
    await a.isToldThat(/Couldn't empty the bin/)
    await a.sees('Tasks (50)')
    await admin.from('tasks').delete().like('title', 'Half %').throwOnError()
    await a.leave()
  })

  it('with more than 100 tasks removes them all', async () => {
    const deleted_at = new Date().toISOString()
    await addTasks(Array.from({ length: 150 }, (_, i) => ({ title: `Trash ${i}`, position: 5000 + i, deleted_at })))
    const a = await Person.signedIn('a', '#/recycle-bin')
    await openBin(a, 'Tasks')
    await a.sees('Trash 1')
    await a.click('Empty Tasks Bin')
    await sleep(400)
    await a.click('Empty Bin')
    await expect.poll(async () => (await admin.from('tasks').select('id').like('title', 'Trash %')).data?.length).toBe(0)
    expect(a.errors).toEqual([])
    await a.leave()
  })

  it('moves the tabs on a phone, but they do not jump when the button above them goes', async () => {
    for (const table of ['tasks', 'notes'] as const) await admin.from(table).delete().not('deleted_at', 'is', null).throwOnError()
    await addTasks([{ title: 'Only one', deleted_at: new Date().toISOString() }])
    const a = await Person.signedIn('a', '#/recycle-bin', { isPhone: true })
    await openBin(a, 'Tasks')
    await a.sees('Only one')
    const { way, jump } = await a.watchMove('Notes (', () => a.click('Restore Only one'))
    await a.sees('No deleted tasks')
    expect(way).toBeGreaterThan(40)
    expect(jump).toBeLessThan(15)
    await a.leave()
  })
})
