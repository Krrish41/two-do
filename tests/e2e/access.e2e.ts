import { describe, expect, it } from 'vitest'
import { admin, asUser, e2e, find, Person, sleep, useBrowser, visitor } from './people'

useBrowser()

describe('people outside the pair', () => {
  const TABLES = ['authorized_users', 'tasks', 'notes', 'folders', 'tags', 'note_tags'] as const

  it.each([
    ['a visitor', async () => visitor()],
    ['another account', () => asUser('outsider')],
  ])('%s can neither read nor change anything', async (_name, connect) => {
    const { data: secret } = await admin.from('tasks').insert({ title: 'Secret' }).select().single().throwOnError()
    const client = await connect()

    for (const table of TABLES) expect((await client.from(table).select('*')).data ?? []).toEqual([])
    expect((await client.from('tasks').insert({ title: 'Intruder' })).error).not.toBeNull()
    expect((await client.from('authorized_users').insert({ id: e2e.userIds.outsider, display_name: 'Me' })).error).not.toBeNull()
    await client.from('tasks').update({ title: 'Changed' }).eq('id', secret.id)
    await client.from('tasks').delete().eq('id', secret.id)
    expect(await find('tasks', { id: secret.id })).toMatchObject([{ title: 'Secret' }])

    await admin.from('tasks').delete().eq('id', secret.id)
  })

  it('are refused at the login page with the same message as for a wrong password', async () => {
    const person = await Person.atLogin()
    await person.signIn('a', 'wrong-password')
    await person.sees('Invalid email or password')

    await person.signIn('outsider')
    await sleep(1500)
    expect(await person.text()).toContain('Invalid email or password')
    expect(await person.page.$('aside')).toBeNull()
    await person.leave()
  })
})

describe('login', () => {
  it('signing out leaves nothing behind here, and other devices stay signed in', async () => {
    const [person, phone] = await Promise.all([Person.signedIn('a'), asUser('a')])
    await person.click('Sign out')
    await sleep(400)
    await person.click('Sign Out')
    await person.page.waitForSelector('input[type=email]')
    expect(await person.page.evaluate(() => Object.keys(localStorage).filter((key) => key.endsWith('auth-token')))).toEqual([])

    expect((await phone.auth.refreshSession()).error).toBeNull()

    await person.signIn('b')
    await person.page.waitForSelector('aside')
    expect(await person.page.$eval('aside', (sidebar) => sidebar.innerText)).toContain('Partner B')
    expect(person.errors).toEqual([])
    await person.leave()
  })
})
