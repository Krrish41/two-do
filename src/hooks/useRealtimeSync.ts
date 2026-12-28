import { useEffect } from 'react'
import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js'
import { supabase, isSupabaseConfigured } from '../lib/supabaseClient'
import type { Folder, Note, NoteTag, Tag, Task } from '../lib/database.types'
import { useAuthStore } from '../stores/authStore'
import { useNoteStore } from '../stores/noteStore'
import { useTaskStore } from '../stores/taskStore'

/** Coming back to the app within this time does not load everything again. */
const FRESH_FOR_MS = 30_000

type Payload = RealtimePostgresChangesPayload<Record<string, unknown>>

function toEvent<TRow, TOld = { id: string }>(payload: Payload) {
  return {
    eventType: payload.eventType,
    new: payload.eventType === 'DELETE' ? null : (payload.new as TRow),
    old: payload.eventType === 'INSERT' ? null : (payload.old as TOld),
  }
}

/**
 * Applies the other person's changes as they happen. Phones close the connection in the background
 * and missed changes are not sent again, so everything is loaded again after a reconnect or a longer break.
 */
export function useRealtimeSync() {
  const userId = useAuthStore((s) => s.session?.user.id)

  useEffect(() => {
    if (!isSupabaseConfigured || !userId) return

    let refreshedAt = Date.now()
    let hasConnected = false

    const refresh = () => {
      refreshedAt = Date.now()
      void useTaskStore.getState().fetchTasks()
      void useNoteStore.getState().fetchNotes()
    }
    const refreshIfStale = () => {
      if (document.visibilityState === 'visible' && Date.now() - refreshedAt > FRESH_FOR_MS) refresh()
    }

    const on = (table: string) => ({ event: '*' as const, schema: 'public', table })
    const channel = supabase
      .channel('two-do-realtime-sync')
      .on('postgres_changes', on('tasks'), (p: Payload) =>
        useTaskStore.getState().receiveRealtimeTask(toEvent<Task>(p))
      )
      .on('postgres_changes', on('notes'), (p: Payload) =>
        useNoteStore.getState().receiveRealtimeNote(toEvent<Note>(p))
      )
      .on('postgres_changes', on('folders'), (p: Payload) =>
        useNoteStore.getState().receiveRealtimeFolder(toEvent<Folder>(p))
      )
      .on('postgres_changes', on('tags'), (p: Payload) =>
        useNoteStore.getState().receiveRealtimeTag(toEvent<Tag>(p))
      )
      .on('postgres_changes', on('note_tags'), (p: Payload) =>
        useNoteStore.getState().receiveRealtimeNoteTag(toEvent<NoteTag, NoteTag>(p))
      )
      .on('postgres_changes', on('authorized_users'), () => {
        void useAuthStore.getState().fetchAuthorizedUsers()
      })
      .subscribe((status) => {
        if (status !== 'SUBSCRIBED') return
        if (hasConnected) refresh()
        hasConnected = true
      })

    document.addEventListener('visibilitychange', refreshIfStale)
    window.addEventListener('online', refresh)

    return () => {
      document.removeEventListener('visibilitychange', refreshIfStale)
      window.removeEventListener('online', refresh)
      void supabase.removeChannel(channel)
    }
  }, [userId])
}
