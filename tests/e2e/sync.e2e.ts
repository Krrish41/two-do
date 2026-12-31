import { describe, expect, it } from 'vitest'
import { asUser, find, Person, sleep, useBrowser } from './people'

useBrowser()

describe('live changes', () => {
  it('folders and tags change while the other person looks at them', async () => {
    const [a, b] = await Promise.all([Person.signedIn('a'), asUser('b')])
    await a.click('New folder')
    await sleep(500)
    await a.page.type('[placeholder^="e.g. Travel"]', 'Cellar')
    await a.press('Enter')
    await expect.poll(() => find('folders', { name: 'Cellar' })).toHaveLength(1)

    const [folder] = await find('folders', { name: 'Cellar' })
    // At the top, because other test files add more tasks than a list shows at once
    await b.from('tasks').insert({ title: 'Paint wall', folder_id: folder.id, position: -904 }).throwOnError()
    await b.from('folders').update({ name: 'Basement' }).eq('id', folder.id).throwOnError()
    await a.sees('Basement')
    await a.goTo(`#/folder/${folder.id}`)
    await a.sees('Paint wall')

    await b.from('folders').delete().eq('id', folder.id).throwOnError()
    await expect.poll(() => a.page.evaluate(() => location.hash)).toBe('#/tasks')
    await a.sees('Paint wall')

    const { data: tag } = await b.from('tags').insert({ name: 'garden' }).select().single().throwOnError()
    await a.sees('#garden')
    await b.from('tags').delete().eq('id', tag.id).throwOnError()
    await a.seesNo('#garden')
    expect(a.errors).toEqual([])
    await a.leave()
  })

  it('a tag is made, changed and deleted in its windows', async () => {
    const a = await Person.signedIn('a')
    const isOpen = () => a.page.$('[role=dialog]').then(Boolean)
    await a.click('New tag')
    await a.page.type('[role=dialog] [aria-label="Name of the new tag"]', 'garage')
    await a.click('Teal')
    await a.click('Save')
    await expect.poll(isOpen).toBe(false)
    await expect.poll(() => find('tags', { name: 'garage' })).toMatchObject([{ color: '#14B8A6' }])
    const [{ id }] = await find('tags', { name: 'garage' })

    await a.click('Manage tags')
    await sleep(400)
    await a.click('Edit tag garage')
    await a.focusEnd('[role=dialog] [aria-label="Tag name"]')
    await a.type('-sale')
    await a.click('Rose')
    await a.press('Enter')
    await expect.poll(() => find('tags', { id })).toMatchObject([{ name: 'garage-sale', color: '#F43F5E' }])

    await a.click('Delete tag garage-sale')
    await sleep(400)
    await a.click('Delete Tag')
    await expect.poll(() => find('tags', { id })).toEqual([])
    expect(a.errors).toEqual([])
    await a.leave()
  })

  it('everything missed without a connection is caught up', async () => {
    const [a, b] = await Promise.all([Person.signedIn('a'), asUser('b')])
    await b.from('tasks').insert({ title: 'Soon gone', position: -900 }).throwOnError()
    await a.sees('Soon gone')

    await a.page.setOfflineMode(true)
    await b.from('tasks').insert({ title: 'Added while away', position: -901 }).throwOnError()
    await b.from('tasks').delete().eq('title', 'Soon gone').throwOnError()
    await a.addTask('Written offline')
    await a.sees('Your changes are kept')

    await a.page.setOfflineMode(false)
    await a.sees('Added while away')
    await a.seesNo('Soon gone')
    await expect.poll(() => find('tasks', { title: 'Written offline' })).toHaveLength(1)

    await sleep(3000)
    await b.from('tasks').insert({ title: 'After reconnecting', position: -902 }).throwOnError()
    await a.sees('After reconnecting')
    await a.leave()
  })

  it('changes made while the live connection is still being set up are not missed', async () => {
    const [a, b] = await Promise.all([Person.atLogin(), asUser('b')])
    // A server that was asleep needs some seconds until it passes changes on
    await a.page.evaluate(() => {
      const send = WebSocket.prototype.send
      WebSocket.prototype.send = function (data) {
        setTimeout(() => send.call(this, data), 2500)
      }
    })
    await a.signIn('a')
    await a.page.waitForSelector('aside')
    await a.goTo('#/tasks')
    await sleep(500) // the first load is done
    await b.from('tasks').insert({ title: 'Early bird', position: -903 }).throwOnError()
    await a.sees('Early bird')
    await a.leave()
  })
})
