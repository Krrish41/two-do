import { useEffect } from 'react'
import type { RealtimeChannel, RealtimePostgresChangesPayload } from '@supabase/supabase-js'
import { createBursts } from '../lib/bursts'
import type { Note, Task } from '../lib/database.types'
import { supabase, isSupabaseConfigured } from '../lib/supabaseClient'
import { retryWrites } from '../lib/writeQueue'
import { useAuthStore } from '../stores/authStore'
import { useConnectionStore } from '../stores/connectionStore'
import { useNoteStore } from '../stores/noteStore'
import { useTaskStore } from '../stores/taskStore'

/** Coming back to the app within this time does not load everything again. */
const FRESH_FOR_MS = 30_000
const RECONNECT_AFTER_MS = 2000
/** How often to look whether the server answers again */
const LOAD_AGAIN_AFTER_MS = 10_000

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

const RECEIVERS: Record<string, (payload: Payload) => unknown> = {
  tasks: receiveTask,
  notes: receiveNote,
  folders: (payload) => useNoteStore.getState().receiveRealtimeFolder(toEvent(payload)),
  tags: (payload) => useNoteStore.getState().receiveRealtimeTag(toEvent(payload)),
  note_tags: (payload) => useNoteStore.getState().receiveRealtimeNoteTag(toEvent(payload)),
  authorized_users: () => useAuthStore.getState().fetchAuthorizedUsers(),
}

/** The first load may have read the tables before the connection was ready, so a load that is running does not count. */
function loadAgain() {
  void useTaskStore.getState().fetchTasks(true)
  void useNoteStore.getState().fetchNotes(true)
  if (useAuthStore.getState().allUsers.length === 0) void useAuthStore.getState().fetchAuthorizedUsers()
}

/**
 * Applies the other person's changes as they happen. Changes made while there is no connection are not
 * sent later, so everything is loaded again once the connection is ready and after a longer break.
 */
export function useRealtimeSync() {
  const userId = useAuthStore((s) => s.session?.user.id)
  const isServerReachable = useConnectionStore((s) => s.isServerReachable)

  useEffect(() => {
    if (isServerReachable) return
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') loadAgain()
    }, LOAD_AGAIN_AFTER_MS)
    return () => window.clearInterval(timer)
  }, [isServerReachable])

  useEffect(() => {
    if (!isSupabaseConfigured || !userId) return

    let refreshedAt = Date.now()
    let isActive = true
    let channel: RealtimeChannel | undefined
    let reconnectTimer = 0

    const refresh = () => {
      refreshedAt = Date.now()
      loadAgain()
    }
    const refreshIfStale = () => {
      if (document.visibilityState === 'visible' && Date.now() - refreshedAt > FRESH_FOR_MS) refresh()
    }

    const bursts = createBursts()
    const connect = () => {
      const newChannel = supabase.channel('two-do-realtime-sync')
      for (const [table, receive] of Object.entries(RECEIVERS)) {
        newChannel.on('postgres_changes', { event: '*', schema: 'public', table }, (payload: Payload) =>
          bursts.add(() => void receive(payload))
        )
      }
      channel = newChannel
        // "Subscribed" comes up to several seconds before the server really passes changes on. This message
        // marks that moment. It is sent again after every reconnect, and sometimes once for each table.
        .on('system', {}, ({ extension, status }: { extension?: string; status?: string }) => {
          if (extension !== 'postgres_changes' || status !== 'ok') return
          retryWrites()
          bursts.add(refresh)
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
      bursts.stop()
      document.removeEventListener('visibilitychange', refreshIfStale)
      window.removeEventListener('online', refresh)
      if (channel) void supabase.removeChannel(channel)
    }
  }, [userId])
}
