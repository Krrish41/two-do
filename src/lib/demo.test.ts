import { afterEach, beforeEach, expect, it, vi } from 'vitest'

// Every test loads the modules again. The library is large and not needed here, and a busy computer takes its time.
vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({}) }))
vi.setConfig({ testTimeout: 30_000 })

const LOGIN = 'sb-project-auth-token'
const KEPT = {
  [LOGIN]: '{"refresh_token":"r","user":{"id":"u"}}',
  'two_do_unsent:1-000000-abcd': '{"userId":"u"}',
  two_do_supabase_url: 'https://project.supabase.co',
  two_do_supabase_anon_key: 'key',
  theme: 'dark',
}

let browserStorage: Record<string, string>

const openWith = (search: string) => {
  vi.resetModules()
  vi.stubGlobal('window', { location: { search, pathname: '/two-do/' } })
}

beforeEach(() => {
  browserStorage = { ...KEPT }
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => browserStorage[key] ?? null,
    setItem: (key: string, value: string) => void (browserStorage[key] = value),
    removeItem: (key: string) => void delete browserStorage[key],
  })
})
afterEach(() => vi.unstubAllGlobals())

it('only the address with ?demo is the demo', async () => {
  for (const [search, isDemo] of [['', false], ['?demo', true], ['?demo=1', true], ['?from=demo', false]] as const) {
    openWith(search)
    expect((await import('./demo')).isDemoVisit).toBe(isDemo)
  }
})

it('the demo has no server and no login, although the browser knows both', async () => {
  openWith('?demo')
  const demo = await import('./supabaseClient')
  expect(demo.isSupabaseConfigured).toBe(false)
  expect(demo.readSavedLogin()).toBeNull()

  openWith('')
  const app = await import('./supabaseClient')
  expect(app.isSupabaseConfigured).toBe(true)
  expect(app.readSavedLogin()?.user.id).toBe('u')
})

it('what the demo writes down replaces and removes nothing in the browser', async () => {
  openWith('?demo')
  const { getStorageKeys, readStorage, removeFromStorage, writeStorage } = await import('./storage')
  expect(readStorage('theme')).toBe('dark')
  writeStorage('theme', 'light')
  expect(readStorage('theme')).toBe('light')
  expect(getStorageKeys()).toEqual(['theme'])
  Object.keys(KEPT).forEach(removeFromStorage)
  expect(browserStorage).toEqual(KEPT)
})
