import { useEffect } from 'react'
import type { RealtimeChannel, RealtimePostgresChangesPayload } from '@supabase/supabase-js'
import { supabase, isSupabaseConfigured } from '../lib/supabaseClient'
import type { Folder, Note, NoteTag, Tag, Task } from '../lib/database.types'
import { useAuthStore } from '../stores/authStore'
import { useNoteStore } from '../stores/noteStore'
import { useTaskStore } from '../stores/taskStore'

/** Coming back to the app within this time does not load everything again. */
const FRESH_FOR_MS = 30_000
const RECONNECT_AFTER_MS = 2000

type Payload = RealtimePostgresChangesPayload<Record<string, unknown>>

function toEvent<TRow, TOld = { id: string }>(payload: Payload) {
  return {
    eventType: payload.eventType,
    new: payload.eventType === 'DELETE' ? null : (payload.new as TRow),
    old: payload.eventType === 'INSERT' ? null : (payload.old as TOld),
  }
}

/** The server leaves long fields out of a row over 1 MB. Such a row has to be loaded separately. */
const isIncomplete = (payload: Payload) => payload.eventType !== 'DELETE' && Boolean(payload.errors?.length)

async function receiveTask(payload: Payload) {
  const event = toEvent<Task>(payload)
  if (event.new && isIncomplete(payload)) {
    event.new = (await supabase.from('tasks').select('*').eq('id', event.new.id).maybeSingle()).data
  }
  useTaskStore.getState().receiveRealtimeTask(event)
}

async function receiveNote(payload: Payload) {
  const event = toEvent<Note>(payload)
  if (event.new && isIncomplete(payload)) {
    const { id, updated_at } = event.new
    // Own saves come back too, and that text is here already
    if (useNoteStore.getState().notes.some((n) => n.id === id && n.updated_at === updated_at)) return
    event.new = (await supabase.from('notes').select('*').eq('id', id).maybeSingle()).data
  }
  useNoteStore.getState().receiveRealtimeNote(event)
}

/**
 * Applies the other person's changes as they happen. Changes made while there is no connection are not
 * sent later, so everything is loaded again once the connection is ready and after a longer break.
 */
export function useRealtimeSync() {
  const userId = useAuthStore((s) => s.session?.user.id)

  useEffect(() => {
    if (!isSupabaseConfigured || !userId) return

    let refreshedAt = Date.now()
    let isActive = true
    let channel: RealtimeChannel | undefined
    let reconnectTimer = 0

    const refresh = () => {
      refreshedAt = Date.now()
      void useTaskStore.getState().fetchTasks()
      void useNoteStore.getState().fetchNotes()
    }
    const catchUp = async () => {
      // The first load may have read the tables before the connection was ready: wait for it, then load again
      if (!useTaskStore.getState().hasLoaded) await useTaskStore.getState().fetchTasks()
      if (!useNoteStore.getState().hasLoaded) await useNoteStore.getState().fetchNotes()
      if (isActive) refresh()
    }
    const refreshIfStale = () => {
      if (document.visibilityState === 'visible' && Date.now() - refreshedAt > FRESH_FOR_MS) refresh()
    }

    const on = (table: string) => ({ event: '*' as const, schema: 'public', table })
    const connect = () => {
      channel = supabase
        .channel('two-do-realtime-sync')
        .on('postgres_changes', on('tasks'), (p: Payload) => void receiveTask(p))
        .on('postgres_changes', on('notes'), (p: Payload) => void receiveNote(p))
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
        // "Subscribed" comes up to several seconds before the server really passes changes on. This message
        // marks that moment. It is sent again after every reconnect.
        .on('system', {}, ({ extension, status }: { extension?: string; status?: string }) => {
          if (extension === 'postgres_changes' && status === 'ok') void catchUp()
        })
        .subscribe((status) => {
          // The library reconnects by itself after a lost connection, but not when the server closes the channel.
          // The server does that when it takes the login for expired, for example if this device's clock is slow.
          if (status !== 'CLOSED' || !isActive) return
          window.clearTimeout(reconnectTimer)
          reconnectTimer = window.setTimeout(reconnect, RECONNECT_AFTER_MS)
        })
    }
    const reconnect = async () => {
      await supabase.auth.refreshSession()
      if (isActive) connect()
    }
    connect()

    document.addEventListener('visibilitychange', refreshIfStale)
    window.addEventListener('online', refresh)

    return () => {
      isActive = false
      window.clearTimeout(reconnectTimer)
      document.removeEventListener('visibilitychange', refreshIfStale)
      window.removeEventListener('online', refresh)
      if (channel) void supabase.removeChannel(channel)
    }
  }, [userId])
}
