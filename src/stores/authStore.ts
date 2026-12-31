import { create } from 'zustand'
import type { User, Session } from '@supabase/supabase-js'
import { supabase, isSupabaseConfigured, readSavedLogin, removeSavedLogin } from '../lib/supabaseClient'
import type { AuthorizedUser } from '../lib/database.types'
import { deleteLocalCopy } from '../lib/localCopy'
import { clearOutbox } from '../lib/outbox'
import { saveWaitingText } from '../lib/unsavedText'
import { waitForAllWrites } from '../lib/writeQueue'
import { useConnectionStore } from './connectionStore'

export type SignInFailure = 'credentials' | 'rate-limit' | 'network'

interface AuthState {
  session: Session | null
  user: User | null
  authorizedUser: AuthorizedUser | null
  partnerUser: AuthorizedUser | null
  allUsers: AuthorizedUser[]
  /** True only while the saved session is read at start-up. Signing in must not set it: that would unmount the form. */
  loading: boolean
  isDemoMode: boolean

  // Actions
  initializeAuth: () => Promise<void>
  /** Resolves to null on success, otherwise to the reason it failed. */
  signIn: (email: string, password: string) => Promise<SignInFailure | null>
  signOut: () => Promise<void>
  clearSession: () => void
  fetchAuthorizedUsers: () => Promise<void>
  setAuthorizedUsers: (users: AuthorizedUser[]) => void
}

const DEMO_USERS: AuthorizedUser[] = [
  {
    id: 'demo-user-1',
    display_name: 'Partner A',
    accent_color: '#C4AEF0',
  },
  {
    id: 'demo-user-2',
    display_name: 'Partner B',
    accent_color: '#A7C7E7',
  },
]

/** Without this, Supabase also ends the person's logins on all their other devices. */
const THIS_DEVICE = { scope: 'local' } as const
const MAX_SIGN_OUT_MS = 3000
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const SIGNED_OUT = {
  session: null,
  user: null,
  authorizedUser: null,
  partnerUser: null,
  allUsers: [],
}

function splitUsers(allUsers: AuthorizedUser[], currentId: string | undefined) {
  return {
    allUsers,
    authorizedUser: allUsers.find((u) => u.id === currentId) ?? null,
    partnerUser: allUsers.find((u) => u.id !== currentId) ?? null,
  }
}

function toSignInFailure(error: { status?: number; code?: string }): SignInFailure {
  if (error.status === 429) return 'rate-limit'
  // Requests that never reached the server have no status (or 0), server faults are 5xx
  if (!error.status || error.status >= 500) return 'network'
  return 'credentials'
}

export const useAuthStore = create<AuthState>((set, get) => ({
  ...SIGNED_OUT,
  loading: true,
  isDemoMode: !isSupabaseConfigured,

  initializeAuth: async () => {
    if (!isSupabaseConfigured) {
      set({
        ...splitUsers(DEMO_USERS, DEMO_USERS[0].id),
        // justified: demo mode has no Supabase account, only the id is ever read
        user: { id: DEMO_USERS[0].id } as User,
        loading: false,
      })
      return
    }

    // Open at once with the login of the last visit, also without a connection. If the server no longer accepts
    // it, Supabase says so and the login page follows. A link from an email brings a login of its own.
    const saved = window.location.hash.includes('access_token=') ? null : readSavedLogin()
    if (saved) {
      set({ session: saved, user: saved.user, loading: false })
      return
    }

    set({ loading: true })
    try {
      const {
        data: { session },
        error,
      } = await supabase.auth.getSession()
      if (error) throw error

      if (session) set({ session, user: session.user })
      else get().clearSession()
    } catch (error) {
      // The login page follows
      console.error('The login of the last visit could not be read:', error)
    } finally {
      set({ loading: false })
    }
  },

  signIn: async (email, password) => {
    if (!isSupabaseConfigured) {
      await get().initializeAuth()
      return null
    }

    const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (error) return toSignInFailure(error)

    // Check the allowlist before the session is stored, so the workspace never opens for other accounts
    const { data: users, error: usersError } = await supabase.from('authorized_users').select('*')
    if (usersError || !users.some((u) => u.id === data.user.id)) {
      await supabase.auth.signOut(THIS_DEVICE)
      return usersError ? 'network' : 'credentials'
    }

    set({ session: data.session, user: data.user, ...splitUsers(users, data.user.id) })
    return null
  },

  signOut: async () => {
    if (isSupabaseConfigured) {
      // The last changes may still be on their way, except those that wait for a connection
      saveWaitingText()
      if (useConnectionStore.getState().waitingWrites === 0) await Promise.race([waitForAllWrites(), pause(MAX_SIGN_OUT_MS)])
      // Without a connection Supabase would try to renew an expired login for 30 seconds before it signs out. If the
      // person signs in again meanwhile, that would end the new login.
      if (!navigator.onLine || !useConnectionStore.getState().isServerReachable) removeSavedLogin()
      await Promise.race([supabase.auth.signOut(THIS_DEVICE), pause(MAX_SIGN_OUT_MS)])
      removeSavedLogin()
      clearOutbox()
    }
    get().clearSession()
    // Demo mode has no login page to go back to, so it starts again
    if (!isSupabaseConfigured) await get().initializeAuth()
  },

  clearSession: () => {
    if (isSupabaseConfigured) void deleteLocalCopy()
    set(SIGNED_OUT)
  },

  fetchAuthorizedUsers: async () => {
    if (!isSupabaseConfigured) return
    try {
      const { data, error } = await supabase.from('authorized_users').select('*')
      if (error) throw error
      get().setAuthorizedUsers(data)
    } catch (err) {
      console.error('Failed to fetch authorized users:', err)
    }
  },

  setAuthorizedUsers: (users) => {
    const { allUsers, authorizedUser, user } = get()
    // Most of what is in the lists shows a name or a color of these two. Equal copies would draw all of it again.
    const isKnown = authorizedUser?.id === user?.id && JSON.stringify(users) === JSON.stringify(allUsers)
    if (!isKnown) set(splitUsers(users, user?.id))
  },
}))
