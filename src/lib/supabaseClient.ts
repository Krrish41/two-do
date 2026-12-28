import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types'

export function sanitizeSupabaseUrl(rawUrl: string): string {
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

function getStoredConfig(): { url: string; anonKey: string } {
  const envUrl = sanitizeSupabaseUrl(import.meta.env.VITE_SUPABASE_URL || '')
  const envKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim()

  const localUrl = (typeof window !== 'undefined' ? localStorage.getItem('two_do_supabase_url') || '' : '').trim()
  const localKey = (typeof window !== 'undefined' ? localStorage.getItem('two_do_supabase_anon_key') || '' : '').trim()

  const url = sanitizeSupabaseUrl(localUrl || envUrl)
  const anonKey = localKey || envKey

  return { url, anonKey }
}

export function saveCustomSupabaseConfig(url: string, anonKey: string) {
  const cleanedUrl = sanitizeSupabaseUrl(url)
  const cleanedKey = anonKey.trim()

  if (typeof window !== 'undefined') {
    if (cleanedUrl && cleanedKey) {
      localStorage.setItem('two_do_supabase_url', cleanedUrl)
      localStorage.setItem('two_do_supabase_anon_key', cleanedKey)
    } else {
      localStorage.removeItem('two_do_supabase_url')
      localStorage.removeItem('two_do_supabase_anon_key')
    }
  }
  window.location.reload()
}

const { url: initialUrl, anonKey: initialKey } = getStoredConfig()

/** Only https, except for a Supabase that runs on this computer (`supabase start`). */
const isAllowedUrl = (url: string) =>
  url.startsWith('https://') || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(url)

export const isSupabaseConfigured = Boolean(
  initialKey && isAllowedUrl(initialUrl) && !initialUrl.includes('placeholder')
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
    const login = JSON.parse(localStorage.getItem(LOGIN_KEY) ?? 'null') as Session | null
    return login?.refresh_token && login.user?.id ? login : null
  } catch {
    return null
  }
}

/** Without a connection Supabase leaves an expired login behind when signing out. */
export const removeSavedLogin = () => localStorage.removeItem(LOGIN_KEY)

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

  const response = await fetch(input, init)
  if (response.status !== 401 || !isData) return response

  const { data } = await supabase.auth.refreshSession()
  if (!data.session) return response
  const headers = new Headers(init?.headers)
  headers.set('Authorization', `Bearer ${data.session.access_token}`)
  return fetch(input, { ...init, headers })
}

export const supabase: SupabaseClient<Database> = createClient<Database>(effectiveUrl, effectiveKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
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

export function getSupabaseConfigStatus(): {
  isConfigured: boolean
  url: string
  source: 'env' | 'localStorage' | 'none'
} {
  const { url } = getStoredConfig()
  const envUrl = import.meta.env.VITE_SUPABASE_URL
  if (envUrl && !envUrl.includes('placeholder')) {
    return { isConfigured: isSupabaseConfigured, url, source: 'env' }
  }
  const localUrl = typeof window !== 'undefined' ? localStorage.getItem('two_do_supabase_url') : null
  if (localUrl) {
    return { isConfigured: isSupabaseConfigured, url, source: 'localStorage' }
  }
  return { isConfigured: false, url: '', source: 'none' }
}
