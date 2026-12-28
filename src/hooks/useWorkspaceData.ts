import { useEffect, useState } from 'react'
import { readLocalCopy, writeLocalCopy, type LocalCopy } from '../lib/localCopy'
import { closeOutbox, openOutbox } from '../lib/outbox'
import { getConfirmed } from '../lib/rows'
import { isSupabaseConfigured } from '../lib/supabaseClient'
import { clearUnsavedText } from '../lib/unsavedText'
import { clearWrites, hasPendingWrite, hasPendingWrites, waitForAllWrites } from '../lib/writeQueue'
import { useAuthStore } from '../stores/authStore'
import { useNoteStore } from '../stores/noteStore'
import { useTaskStore } from '../stores/taskStore'

const SAVE_COPY_AFTER_MS = 1000

/** The lists of the stores, each under the name it has in the copy. A list that did not change is the same object. */
function getTables() {
  const { notes, savedTexts, folders, tags, noteTags } = useNoteStore.getState()
  return {
    users: useAuthStore.getState().allUsers,
    tasks: useTaskStore.getState().tasks,
    notes,
    texts: savedTexts,
    folders,
    tags,
    noteTags,
  }
}
type Tables = ReturnType<typeof getTables>

const hasLoaded = () => useTaskStore.getState().hasLoaded && useNoteStore.getState().hasLoaded

const subscribeToStores = (onChange: () => void) => {
  const subscriptions = [useTaskStore, useNoteStore, useAuthStore].map((store) => store.subscribe(onChange))
  return () => subscriptions.forEach((unsubscribe) => unsubscribe())
}

function showCopy({ users, tasks, notes, texts, folders, tags, noteTags }: LocalCopy): Tables {
  useAuthStore.getState().setAuthorizedUsers(users)
  useTaskStore.setState({ tasks, hasLoaded: true })
  useNoteStore.setState({
    notes: notes.map((note) => ({ ...note, content: texts.get(note.id)?.content ?? null })),
    savedTexts: texts,
    folders,
    tags,
    noteTags,
    hasLoaded: true,
  })
  return getTables()
}

const isSameList = (a: unknown, b: unknown) =>
  a === b || (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((row, i) => row === b[i]))

function getConfirmedTables(stored: Partial<Tables>): Tables {
  const tables = getTables()
  const pick = <T extends { id: string }>(rows: T[], before: T[] = [], table: string) =>
    getConfirmed(rows, before, (row) => row.id, (row) => hasPendingWrite(`${table}:${row.id}`))
  return {
    ...tables,
    tasks: pick(tables.tasks, stored.tasks, 'task'),
    notes: pick(tables.notes, stored.notes, 'note'),
    folders: pick(tables.folders, stored.folders, 'folder'),
    tags: pick(tables.tags, stored.tags, 'tag'),
    noteTags: getConfirmed(
      tables.noteTags,
      stored.noteTags ?? [],
      (link) => `${link.note_id}:${link.tag_id}`,
      (link) => hasPendingWrite(`note:${link.note_id}`) || hasPendingWrite(`tag:${link.tag_id}`)
    ),
  }
}

/** Keeps the copy on this device up to date. */
function keepCopy(userId: string, inCopy: Partial<Tables>): () => void {
  let stored = inCopy
  let timer = 0
  let isActive = true

  const save = () => {
    if (!isActive || !hasLoaded()) return
    const tables = getConfirmedTables(stored)
    const changed = (Object.keys(tables) as (keyof Tables)[]).filter((name) => !isSameList(tables[name], stored[name]))
    if (changed.length === 0) return
    stored = tables
    const ids = new Set(tables.notes.map((note) => note.id))
    const rows: LocalCopy = {
      ...tables,
      notes: tables.notes.map(({ content: _content, ...note }) => note),
      texts: new Map([...tables.texts].filter(([id]) => ids.has(id))),
    }
    writeLocalCopy(userId, Object.fromEntries(changed.map((name) => [name, rows[name]]))).catch((error) => {
      stored = {}
      console.warn('The copy on this device could not be written:', error)
    })
  }
  const saveSoon = () => {
    if (timer) return
    timer = window.setTimeout(() => {
      timer = 0
      save()
      // A confirmed change belongs in the copy, also when it changes nothing on the screen
      if (hasPendingWrites()) void waitForAllWrites().then(() => isActive && saveSoon())
    }, SAVE_COPY_AFTER_MS)
  }
  const saveBeforeLeaving = () => document.visibilityState === 'hidden' && save()

  const unsubscribe = subscribeToStores(saveSoon)
  document.addEventListener('visibilitychange', saveBeforeLeaving)
  saveSoon()
  return () => {
    isActive = false
    window.clearTimeout(timer)
    unsubscribe()
    document.removeEventListener('visibilitychange', saveBeforeLeaving)
  }
}
async function waitUntilLoaded() {
  if (hasLoaded()) return
  await new Promise<void>((resolve) => {
    const unsubscribe = subscribeToStores(() => {
      if (!hasLoaded()) return
      unsubscribe()
      resolve()
    })
  })
}

/**
 * Fills the stores for the person who is signed in: first with the copy on this device, then with changes that
 * could not be sent last time, then from the server. Returns true once the workspace can be shown.
 */
export function useWorkspaceData(userId: string | null): boolean {
  const [readyFor, setReadyFor] = useState<string | null>(null)

  useEffect(() => {
    if (!userId) return
    let isActive = true
    let stopKeepingCopy = () => {}

    const start = async () => {
      const copy = isSupabaseConfigured ? await readLocalCopy(userId) : null
      if (!isActive) return
      const inCopy = copy ? showCopy(copy) : {}
      const repeatUnsent = isSupabaseConfigured ? openOutbox(userId) : async () => {}
      if (copy) await repeatUnsent()
      if (!isActive) return
      setReadyFor(userId)

      void useTaskStore.getState().fetchTasks()
      void useNoteStore.getState().fetchNotes()
      void useAuthStore.getState().fetchAuthorizedUsers()

      if (isSupabaseConfigured) stopKeepingCopy = keepCopy(userId, inCopy)
      if (copy) return
      await waitUntilLoaded()
      if (isActive) void repeatUnsent()
    }
    void start()

    // Leave nothing behind for whoever signs in next
    return () => {
      isActive = false
      stopKeepingCopy()
      closeOutbox()
      clearWrites()
      clearUnsavedText()
      useTaskStore.getState().reset()
      useNoteStore.getState().reset()
      setReadyFor(null)
    }
  }, [userId])

  return userId !== null && readyFor === userId
}
