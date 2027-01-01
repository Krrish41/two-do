import { describe, expect, it } from 'vitest'
import { admin, asUser, e2e, find, paragraph, Person, sleep, useBrowser } from './people'

useBrowser()

const addFolder = async (name: string) =>
  (await admin.from('folders').insert({ name, icon: 'folder' }).select().single().throwOnError()).data
const addTag = async (name: string) =>
  (await admin.from('tags').insert({ name, color: '#8B5CF6' }).select().single().throwOnError()).data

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

  it('a link to a folder made since the last visit leads to that folder', async () => {
    const a = await Person.signedIn('a')
    await a.closeApp()
    const folder = await addFolder('Made meanwhile')
    await admin.from('tasks').insert({ title: 'Find me', folder_id: folder.id, position: -905 }).throwOnError()
    // The app starts with its copy on this device, which knows nothing of this folder
    await a.page.goto(`${e2e.siteUrl}#/folder/${folder.id}`)
    await a.sees('Find me')
    await expect.poll(() => a.page.$eval('main h1', (title) => title.textContent)).toBe('Made meanwhile')
    expect(await a.page.evaluate(() => location.hash)).toBe(`#/folder/${folder.id}`)

    // An address of a folder that does not exist anywhere
    await a.goTo(`#/folder/${crypto.randomUUID()}`)
    await expect.poll(() => a.page.evaluate(() => location.hash)).toBe('#/tasks')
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

  it('the color of a folder is chosen by one person and seen by both', async () => {
    const folder = await addFolder('Holiday home')
    const [a, b] = await Promise.all([Person.signedIn('a', `#/folder/${folder.id}`), Person.signedIn('b')])
    /** The color its icon in the sidebar is mixed from. The row of the open folder is filled, and its icon has none of its own. */
    const iconColor = ({ page }: Person) =>
      page.evaluate((id) => {
        const icon = document.querySelector(`aside a[href="#/folder/${id}"] svg`)!.parentElement!
        return icon.getAttribute('style')?.match(/#\w{6}/)?.[0]
      }, folder.id)
    await b.sees('Holiday home')
    const [teal, pink] = ['#14B8A6', '#EC4899']
    expect(await iconColor(b)).not.toBe(teal)

    await a.click('Edit folder')
    await sleep(400)
    await a.click('Teal')
    await a.click('Save')
    await expect.poll(() => find('folders', { id: folder.id })).toMatchObject([{ color: '#14B8A6', icon: 'folder', name: 'Holiday home' }])
    await a.goTo('#/tasks')
    for (const person of [a, b]) await expect.poll(() => iconColor(person)).toBe(teal)

    await b.goTo(`#/folder/${folder.id}`)
    await b.click('Edit folder')
    await sleep(400)
    await b.click('Pink')
    await b.page.click('[role=dialog] [title="Home"]')
    await b.click('Save')
    await expect.poll(() => iconColor(a)).toBe(pink)
    await a.page.reload()
    await a.page.waitForSelector(`aside a[href="#/folder/${folder.id}"]`)
    expect(await iconColor(a)).toBe(pink)
    expect([...a.errors, ...b.errors]).toEqual([])
    await Promise.all([a.leave(), b.leave()])
  })

  it('one changes the icon of a folder while the other one renames it', async () => {
    const folder = await addFolder('Attic')
    const [a, b] = await Promise.all([Person.signedIn('a', `#/folder/${folder.id}`), asUser('b')])
    await a.sees('Attic')
    await a.delayAnswers('PATCH', 'folders', 1500)
    await a.click('Edit folder')
    await sleep(500)
    await a.page.click('[role=dialog] [title="Home"]')
    await a.click('Save')
    await sleep(400) // saved by the server, the answer is still on its way
    await b.from('folders').update({ name: 'Loft' }).eq('id', folder.id).throwOnError()
    await sleep(3000)
    expect(await find('folders', { id: folder.id })).toMatchObject([{ name: 'Loft', icon: 'home' }])
    expect(await a.text()).toContain('Loft')
    await a.leave()
  })

  it('one changes the color of a tag while the other one renames it', async () => {
    const tag = await addTag('spring')
    const [a, b] = await Promise.all([Person.signedIn('a', '#/notes'), asUser('b')])
    await a.sees('#spring')
    await a.delayAnswers('PATCH', 'tags', 1500)
    await a.click('Manage tags')
    await sleep(500)
    await a.click('Edit tag spring')
    await a.click('Teal')
    await a.click('Save')
    await sleep(400)
    await b.from('tags').update({ name: 'summer' }).eq('id', tag.id).throwOnError()
    await sleep(3000)
    expect(await find('tags', { id: tag.id })).toMatchObject([{ name: 'summer', color: '#14B8A6' }])
    expect(await a.text()).toContain('#summer')
    await a.leave()
  })

  it('a window that was open while the other person changed something saves only its own change', async () => {
    const [folder, tag] = [await addFolder('Boat'), await addTag('sail')]
    const [a, b] = await Promise.all([Person.signedIn('a', `#/folder/${folder.id}`), asUser('b')])
    await a.click('Edit folder')
    await sleep(400)
    await b.from('folders').update({ name: 'Ship', color: '#EC4899' }).eq('id', folder.id).throwOnError()
    await a.sees('Ship')
    await a.page.click('[role=dialog] [title="Travel"]')
    await a.click('Save')
    await expect.poll(() => find('folders', { id: folder.id })).toMatchObject([{ name: 'Ship', color: '#EC4899', icon: 'plane' }])

    await a.click('Manage tags')
    await sleep(400)
    await a.click('Edit tag sail')
    await b.from('tags').update({ color: '#EC4899' }).eq('id', tag.id).throwOnError()
    await sleep(700)
    await a.focusEnd('[role=dialog] [aria-label="Tag name"]')
    await a.type('ing')
    await a.click('Save')
    await expect.poll(() => find('tags', { id: tag.id })).toMatchObject([{ name: 'sailing', color: '#EC4899' }])
    await a.leave()
  })

  it('a list that was read before an own change does not undo it', async () => {
    const folder = await addFolder('Garage')
    const a = await Person.signedIn('a', `#/folder/${folder.id}`)
    await a.sees('Garage')
    await sleep(2500)
    await a.delayAnswers('GET', 'folders', 2500)
    await a.page.evaluate(() => void window.dispatchEvent(new Event('online'))) // loads everything again
    await sleep(500)
    await a.click('Edit folder')
    await sleep(500)
    await a.focusEnd('[role=dialog] input')
    await a.type(' sale')
    await a.click('Save')
    await expect.poll(async () => (await find('folders', { id: folder.id }))[0].name).toBe('Garage sale')
    await sleep(4000)
    expect(await a.text()).toContain('Garage sale')
    await a.leave()
  })

  it('an open title shows what the other person made of it while an own change was being saved', async () => {
    const { data: task } = await admin.from('tasks').insert({ title: 'Fix lamp', position: -906 }).select().single().throwOnError()
    const [a, b] = await Promise.all([Person.signedIn('a'), asUser('b')])
    const field = '[role=dialog] [aria-label="Task title"]'
    const shown = () => a.page.$eval(field, (title) => (title as HTMLTextAreaElement).value)
    const stored = async () => (await find('tasks', { id: task.id }))[0].title
    await a.clickTask('Fix lamp')
    await a.delayAnswers('PATCH', 'tasks', 1500)
    await a.focusEnd(field)
    await a.type(' in hall')
    await expect.poll(stored).toBe('Fix lamp in hall')
    await b.from('tasks').update({ title: 'Replace lamp' }).eq('id', task.id).throwOnError()
    await expect.poll(shown).toBe('Replace lamp')
    await a.focusEnd(field)
    await a.type('s')
    await expect.poll(stored).toBe('Replace lamps')

    // An emptied title is not saved. It stays empty here, so that another one can be typed in peace.
    await a.type(' today')
    await expect.poll(stored).toBe('Replace lamps today')
    await a.page.$eval(field, (title) => (title as HTMLTextAreaElement).select())
    await a.press('Delete')
    await sleep(3000)
    expect([await shown(), await stored()]).toEqual(['', 'Replace lamps today'])

    // A new line at the start of a description is not taken away either, although it is not worth saving
    const description = '[role=dialog] [aria-label="Description and notes"]'
    await a.page.focus(description)
    await a.press('Enter')
    await sleep(3000)
    await a.type('Ladder')
    await expect.poll(async () => (await find('tasks', { id: task.id }))[0].notes).toBe('\nLadder')
    await a.leave()
  })

  it('a tag that is switched on and off again does not come back for a moment', async () => {
    const tag = await addTag('flash')
    const { data: note } = await admin.from('notes').insert({ title: 'Flashing', content: paragraph('Text') }).select().single().throwOnError()
    const a = await Person.signedIn('a', '#/notes')
    await a.openNote('Flashing')
    await a.delayAnswers('POST', 'note_tags', 800)
    const states = await a.page.evaluate(async () => {
      const chip = () => [...document.querySelectorAll<HTMLElement>('[role=dialog] button')].find((b) => b.textContent === '#flash')!
      chip().click()
      await new Promise((resolve) => setTimeout(resolve, 60))
      chip().click()
      const seen: string[] = []
      for (const end = performance.now() + 3000; performance.now() < end; ) {
        await new Promise(requestAnimationFrame)
        seen.push(chip().ariaPressed!)
      }
      return seen.filter((state, i) => state !== seen[i - 1])
    })
    // The first picture can still be the one from before the click
    expect(states.slice(-1)).toEqual(['false'])
    expect(states.length).toBeLessThanOrEqual(2)
    expect(await find('note_tags', { note_id: note.id, tag_id: tag.id })).toEqual([])
    await a.leave()
  })

  it('a change to a folder that the other person has deleted is not lost without a word', async () => {
    const folder = await addFolder('Porch')
    const a = await Person.signedIn('a', `#/folder/${folder.id}`)
    await a.sees('Porch')
    await a.page.setOfflineMode(true)
    await a.click('Edit folder')
    await sleep(500)
    await a.focusEnd('[role=dialog] input')
    await a.type(' light')
    await a.click('Save')
    await admin.from('folders').delete().eq('id', folder.id).throwOnError()
    await sleep(500)
    await a.page.setOfflineMode(false)
    await a.isToldThat(/deleted this folder/)
    await a.leave()
  })

  it('a tag that is put on a note right before everything loads again stays on it', async () => {
    const tag = await addTag('sticky')
    await admin.from('notes').insert({ title: 'Flypaper', content: paragraph('Text') }).throwOnError()
    const a = await Person.signedIn('a', '#/notes')
    await a.openNote('Flypaper')
    await sleep(2000)
    await a.page.evaluate(() => {
      const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
      const send = window.fetch
      window.fetch = async (input, init) => {
        const isLinks = String(input).includes('/rest/v1/note_tags')
        // The server reads the list before it stores the tag, and the list arrives last
        if (isLinks && init?.method === 'POST') await pause(700)
        const answer = await send(input, init)
        if (isLinks && (init?.method ?? 'GET') === 'GET') await pause(2500)
        return answer
      }
      ;[...document.querySelectorAll<HTMLElement>('[role=dialog] button')].find((b) => b.textContent === '#sticky')!.click()
      setTimeout(() => window.dispatchEvent(new Event('online')), 50)
    })
    await expect.poll(() => find('note_tags', { tag_id: tag.id })).toHaveLength(1)
    await sleep(3500)
    const isOn = () =>
      a.page.$$eval('[role=dialog] button', (all) => all.find((b) => b.textContent === '#sticky')?.ariaPressed)
    expect(await isOn()).toBe('true')
    await a.leave()
  })

  /** The connection comes back: everything is loaded again, and the server reads the lists before it stores the changes. */
  const loadBeforeChanges = async (a: Person, areStored: () => Promise<unknown>) => {
    await a.page.evaluate(() => void window.dispatchEvent(new Event('online')))
    await sleep(700)
    await a.letThrough('changes')
    await areStored()
    await sleep(500)
    await a.letThrough('lists')
    await sleep(1000)
  }

  it('what was added right before everything loads again stays', async () => {
    const a = await Person.signedIn('a')
    await sleep(2500) // the live connection is there, and has loaded everything again
    await a.holdBack()
    await a.addTask('Fresh task')
    await a.click('New tag')
    await a.page.type('[role=dialog] [aria-label="Name of the new tag"]', 'fresh')
    await a.click('Save')
    await sleep(400)
    await a.click('New folder')
    await sleep(500)
    await a.page.type('[placeholder^="e.g. Travel"]', 'Garden shed')
    await a.press('Enter')
    await a.goTo('#/notes')
    await a.click('New Note')
    await a.page.waitForSelector('[role=dialog] .tiptap')
    await a.page.focus('[role=dialog] [aria-label="Note title"]')
    await a.type('Fresh note')
    await sleep(600)

    await loadBeforeChanges(a, async () => {
      await expect.poll(() => find('tasks', { title: 'Fresh task' })).toHaveLength(1)
      await expect.poll(() => find('tags', { name: 'fresh' })).toHaveLength(1)
      await expect.poll(() => find('folders', { name: 'Garden shed' })).toHaveLength(1)
      await expect.poll(() => find('notes', { title: 'Fresh note' })).toHaveLength(1)
    })
    expect(await a.message()).toBe('')
    expect(await a.page.$('[role=dialog] .tiptap')).not.toBeNull()
    await a.closeWindow()
    expect(await a.page.$$eval('main h4', (all) => all.map((h) => h.textContent))).toContain('Fresh note')
    const sidebar = await a.page.$eval('aside', (el) => (el as HTMLElement).innerText)
    expect(sidebar).toContain('Garden shed')
    expect(sidebar).toContain('#fresh')
    await a.goTo('#/tasks')
    expect(await a.tasks()).toContain('Fresh task')
    await a.leave()
  })

  it('what was deleted for good right before everything loads again does not come back', async () => {
    const deleted_at = new Date().toISOString()
    await admin.from('tasks').insert({ title: 'Stale task', deleted_at }).throwOnError()
    await admin.from('notes').insert({ title: 'Stale note', content: paragraph('Text'), deleted_at }).throwOnError()
    await Promise.all([addFolder('Stale folder'), addTag('stale')])
    const a = await Person.signedIn('a', '#/recycle-bin')
    const showBin = (name: string) =>
      a.page.$$eval('main button', (all, tab) => all.find((b) => b.textContent?.startsWith(tab))!.click(), `${name} (`)
    await sleep(2500)
    await a.holdBack()
    for (const [button, answer] of [
      ['Delete Stale note forever', 'Delete Forever'],
      ['Delete Stale task forever', 'Delete Forever'],
      ['Delete folder Stale folder', 'Delete Folder'],
      ['Delete tag stale', 'Delete Tag'],
    ]) {
      if (button.includes('task')) await showBin('Tasks')
      await sleep(400)
      await a.click(button)
      await sleep(400)
      await a.click(answer)
    }
    await sleep(400)

    await loadBeforeChanges(a, async () => {
      await expect.poll(() => find('tasks', { title: 'Stale task' })).toEqual([])
      await expect.poll(() => find('notes', { title: 'Stale note' })).toEqual([])
      await expect.poll(() => find('folders', { name: 'Stale folder' })).toEqual([])
      await expect.poll(() => find('tags', { name: 'stale' })).toEqual([])
    })
    const seen = [await a.text()]
    await showBin('Notes')
    await sleep(300)
    seen.push(await a.text())
    expect(['Stale task', 'Stale note', 'Stale folder', '#stale'].filter((name) => seen.join().includes(name))).toEqual([])
    await a.leave()
  })

  it('hundreds of changes at once are all shown', async () => {
    const folder = await addFolder('River bank')
    const a = await Person.signedIn('a', `#/folder/${folder.id}`)
    const rows = Array.from({ length: 300 }, (_, i) => ({ title: `Flood ${i}`, folder_id: folder.id, position: 2000 + i }))
    await admin.from('tasks').insert(rows).throwOnError()
    await a.sees('300 open, 0 completed')
    await admin.from('tasks').update({ title: 'Ebb' }).eq('folder_id', folder.id).throwOnError()
    // The first 100 of a list, the rest comes with "Show more"
    await expect.poll(() => a.tasks()).toEqual(Array(100).fill('Ebb'))
    await admin.from('tasks').delete().eq('folder_id', folder.id).throwOnError()
    await a.sees('No open tasks')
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
