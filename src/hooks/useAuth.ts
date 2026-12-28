import { useEffect } from 'react'
import { supabase, isSupabaseConfigured } from '../lib/supabaseClient'
import { useAuthStore } from '../stores/authStore'

/** Reads the saved session once and follows later changes to it. Mount this once, in App. */
export function useAuth() {
  const initializeAuth = useAuthStore((s) => s.initializeAuth)
  const clearSession = useAuthStore((s) => s.clearSession)
  const loading = useAuthStore((s) => s.loading)
  const userId = useAuthStore((s) => s.user?.id ?? null)

  useEffect(() => {
    void initializeAuth()
    if (!isSupabaseConfigured) return

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        // Signed out in another tab, or the session expired
        clearSession()
      } else if (event === 'TOKEN_REFRESHED' && session && useAuthStore.getState().user) {
        // Not while signing in: only signIn opens the workspace, after it has checked the allowlist
        useAuthStore.setState({ session, user: session.user })
      }
    })
    return () => subscription.unsubscribe()
  }, [initializeAuth, clearSession])

  return { loading, userId }
}
