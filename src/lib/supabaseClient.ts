import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types'
import { isDemoVisit } from './demo'
import { readStorage, removeFromStorage } from './storage'

function sanitizeSupabaseUrl(rawUrl: string): string {
  if (!rawUrl) return ''
  let cleaned = rawUrl.trim()
  // Remove trailing slashes
  cleaned = cleaned.replace(/\/+$/, '')
  // Strip /rest/v1 or /auth/v1 subpaths if user pasted the REST endpoint instead of Project URL
  cleaned = cleaned.replace(/\/rest\/v1\/?$/, '').replace(/\/auth\/v1\/?$/, '')
  // If user pasted dashboard URL, extract project ref
  if (cleaned.includes('supabase.com/dashboard/project/')) {
    const match = cleaned.match(/project\/([a-z0-9]+)/)
    if (match && match[1]) {
      cleaned = `https://${match[1]}.supabase.co`
    }
  }
  return cleaned
}

/** Values in the storage of the browser come first. The tests use that to reach the database on this computer. */
function getStoredConfig(): { url: string; anonKey: string } {
  const envUrl = sanitizeSupabaseUrl(import.meta.env.VITE_SUPABASE_URL || '')
  const envKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim()

  const localUrl = (readStorage('two_do_supabase_url') ?? '').trim()
  const localKey = (readStorage('two_do_supabase_anon_key') ?? '').trim()

  const url = sanitizeSupabaseUrl(localUrl || envUrl)
  const anonKey = localKey || envKey

  return { url, anonKey }
}

const { url: initialUrl, anonKey: initialKey } = getStoredConfig()

/** Only https, except for a Supabase that runs on this computer (`supabase start`). */
const isAllowedUrl = (url: string) =>
  url.startsWith('https://') || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(url)

/** False without an address, and always in the demo. Then nothing is sent, and nothing is kept on the device. */
export const isSupabaseConfigured = Boolean(
  !isDemoVisit && initialKey && isAllowedUrl(initialUrl) && !initialUrl.includes('placeholder')
)

const effectiveUrl = isSupabaseConfigured ? initialUrl : 'https://placeholder.supabase.co'
const effectiveKey = isSupabaseConfigured ? initialKey : 'placeholder-anon-key'

/** A request can hang for minutes when a phone changes its network. After this time it counts as lost and is repeated. */
const MAX_REQUEST_MS = 45_000

/** Where the login is kept on this device. Supabase would choose the same name by itself. */
const LOGIN_KEY = `sb-${new URL(effectiveUrl).hostname.split('.')[0]}-auth-token`

/** The login of the last visit. It may have expired, then Supabase renews it with the first request. */
export function readSavedLogin(): Session | null {
  try {
    const login = JSON.parse(readStorage(LOGIN_KEY) ?? 'null') as Session | null
    return login?.refresh_token && login.user?.id ? login : null
  } catch {
    return null
  }
}

/** Without a connection Supabase leaves an expired login behind when signing out. */
export const removeSavedLogin = () => removeFromStorage(LOGIN_KEY)

/**
 * When the device loses its connection, answers that are still on the way count as lost at once. Otherwise a save
 * could wait for one until the time above is over, also when the connection has long been back.
 */
const fetchWhileOnline: typeof fetch = async (input, init) => {
  const request = new AbortController()
  const end = () => request.abort()
  if (init?.signal?.aborted) end()
  init?.signal?.addEventListener('abort', end)
  window.addEventListener('offline', end)
  try {
    return await fetch(input, { ...init, signal: request.signal })
  } finally {
    window.removeEventListener('offline', end)
  }
}

/**
 * Supabase renews the login by the clock of this device. If that clock is slow, the server refuses the old
 * login before it is renewed. Then it is renewed at once and the request is sent a second time.
 */
const fetchWithRenewal: typeof fetch = async (input, init) => {
  const isData = String(input).includes('/rest/v1/')
  // If the login cannot be renewed, Supabase asks as a visitor. A visitor gets empty lists, and the app would
  // show them as if everything had been deleted.
  if (isData && new Headers(init?.headers).get('Authorization') === `Bearer ${effectiveKey}`) {
    // After such a failure Supabase does not try again for a minute, also when the connection is back sooner.
    // The app has pauses of its own between its attempts, so that one is skipped.
    Reflect.set(supabase.auth, 'lastRefreshFailure', null)
    throw new TypeError('The login could not be renewed')
  }

  if (!isData) return fetch(input, init)
  const response = await fetchWhileOnline(input, init)
  if (response.status !== 401) return response

  const { data } = await supabase.auth.refreshSession()
  if (!data.session) return response
  const headers = new Headers(init?.headers)
  headers.set('Authorization', `Bearer ${data.session.access_token}`)
  return fetchWhileOnline(input, { ...init, headers })
}

export const supabase: SupabaseClient<Database> = createClient<Database>(effectiveUrl, effectiveKey, {
  auth: {
    persistSession: isSupabaseConfigured,
    autoRefreshToken: isSupabaseConfigured,
    detectSessionInUrl: isSupabaseConfigured,
    storageKey: LOGIN_KEY,
  },
  db: { timeout: MAX_REQUEST_MS },
  global: { fetch: fetchWithRenewal },
  realtime: {
    params: {
      eventsPerSecond: 10,
    },
  },
})
