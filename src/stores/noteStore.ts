import { create } from 'zustand'
import { supabase, isSupabaseConfigured } from '../lib/supabaseClient'
import type { Note, Folder, Tag, NoteTag, Json } from '../lib/database.types'
import { DEMO_FOLDERS, DEMO_NOTES, DEMO_NOTE_TAGS, DEMO_TAGS } from '../lib/demoData'
import { extractHashtags } from '../lib/noteText'
import {
  applyRealtimeEvent,
  createReceiver,
  fetchAllRows,
  getSavedRows,
  inBatches,
  reconcileRows,
  revertFields,
  withServerTimes,
  type RealtimeEvent,
} from '../lib/rows'
import { dropFailedText, keepFailedText, sendUnsavedText } from '../lib/unsavedText'
import { enqueueWrite, hasPendingWrite, waitForWrites } from '../lib/writeQueue'
import { useAuthStore } from './authStore'
import { useTaskStore } from './taskStore'
import { showSaveError, showToast } from './toastStore'

export const NOTE_COLOR_PRESETS = [
  {
    id: 'lavender',
    hex: '#E4DBF7',
    name: 'Lavender',
    textClass: 'text-purple-900',
    darkBg: '#231838',
    darkBorder: 'rgba(167, 139, 250, 0.35)',
    swatchLight: '#E4DBF7',
    swatchDark: '#8B5CF6',
  },
  {
    id: 'skyblue',
    hex: '#D6E8FF',
    name: 'Soft Blue',
    textClass: 'text-blue-900',
    darkBg: '#13233D',
    darkBorder: 'rgba(96, 165, 250, 0.35)',
    swatchLight: '#D6E8FF',
    swatchDark: '#3B82F6',
  },
  {
    id: 'blossom',
    hex: '#FBDDEA',
    name: 'Rose Pink',
    textClass: 'text-pink-900',
    darkBg: '#361528',
    darkBorder: 'rgba(244, 114, 182, 0.35)',
    swatchLight: '#FBDDEA',
    swatchDark: '#EC4899',
  },
  {
    id: 'mint',
    hex: '#D9F5E3',
    name: 'Mint Glow',
    textClass: 'text-emerald-900',
    darkBg: '#122B22',
    darkBorder: 'rgba(52, 211, 153, 0.35)',
    swatchLight: '#D9F5E3',
    swatchDark: '#10B981',
  },
  {
    id: 'clear',
    hex: 'rgba(255,255,255,0.4)',
    name: 'Glass Clear',
    textClass: 'text-ink',
    darkBg: 'rgba(255, 255, 255, 0.05)',
    darkBorder: 'rgba(255, 255, 255, 0.12)',
    swatchLight: 'rgba(255,255,255,0.7)',
    swatchDark: 'rgba(255,255,255,0.18)',
  },
] as const

export type NoteViewMode = 'grid' | 'list'

const VIEW_MODE_KEY = 'two_do_note_view_mode'
/** Postgres error code */
const UNIQUE_VIOLATION = '23505'
/** After this many saves that the other person was faster with, the merged text goes in without a check. */
const MAX_CHECKED_SAVES = 5

/** The text of a note as it is in the database, and the version it belongs to. */
export interface SavedText {
  content: Json
  updated_at: string
}

interface NoteState {
  notes: Note[]
  /** By note id. `notes` can already contain text that is still being saved. */
  savedTexts: Map<string, SavedText>
  folders: Folder[]
  tags: Tag[]
  noteTags: NoteTag[]
  /** False until the first load has finished, so pages can show a placeholder instead of "no notes". */
  hasLoaded: boolean
  selectedNoteId: string | null
  selectedFolderId: string | null
  selectedTagIds: string[]
  viewMode: NoteViewMode

  // Actions
  fetchNotes: () => Promise<void>
  addNote: (params?: {
    title?: string
    content?: Json
    color?: string
    folder_id?: string | null
    is_pinned?: boolean
  }) => Promise<Note | null>
  /** Resolves to false when the change could not be saved and was undone. */
  updateNote: (id: string, updates: Partial<Omit<Note, 'content'>>) => Promise<boolean>
  /**
   * Saves the text of a note that was written on top of the version `baseVersion`. If the database has a newer
   * one by now, `merge` combines both. Resolves to what is saved now, or to null if it failed.
   */
  saveNoteText: (
    id: string,
    content: Json,
    baseVersion: string,
    merge: (theirs: Json) => Json
  ) => Promise<SavedText | null>
  softDeleteNote: (id: string) => Promise<void>
  restoreNote: (id: string) => Promise<void>
  deleteForeverNote: (id: string) => Promise<void>
  emptyRecycleBin: () => Promise<void>
  togglePin: (id: string) => Promise<void>
  createFolder: (name: string, icon?: string, color?: string, parentFolderId?: string | null) => Promise<Folder | null>
  updateFolder: (id: string, updates: Partial<Folder>) => Promise<void>
  deleteFolder: (id: string) => Promise<void>
  createTag: (name: string, color?: string) => Promise<Tag | null>
  updateTag: (id: string, updates: Partial<Pick<Tag, 'name' | 'color'>>) => Promise<void>
  deleteTag: (id: string) => Promise<void>
  toggleNoteTag: (noteId: string, tagId: string) => Promise<void>
  /** Create and attach a tag for every #hashtag in the text. */
  extractAndSyncTags: (noteId: string, plainText: string) => Promise<void>
  setSelectedNoteId: (id: string | null) => void
  setSelectedFolderId: (id: string | null) => void
  toggleTagFilter: (tagId: string) => void
  clearTagFilters: () => void
  setViewMode: (mode: NoteViewMode) => void
  receiveRealtimeNote: (event: RealtimeEvent<Note>) => void
  receiveRealtimeFolder: (event: RealtimeEvent<Folder>) => void
  receiveRealtimeTag: (event: RealtimeEvent<Tag>) => void
  receiveRealtimeNoteTag: (event: {
    eventType: 'INSERT' | 'UPDATE' | 'DELETE'
    new: NoteTag | null
    old: { note_id: string; tag_id: string } | null
  }) => void
  reset: () => void
}

const noteKey = (id: string) => `note:${id}`
const folderKey = (id: string) => `folder:${id}`
const tagKey = (id: string) => `tag:${id}`
const isNotePending = (id: string) => hasPendingWrite(noteKey(id))
const isFolderPending = (id: string) => hasPendingWrite(folderKey(id))
const isTagPending = (id: string) => hasPendingWrite(tagKey(id))

const isSameLink = (a: NoteTag, b: NoteTag) => a.note_id === b.note_id && a.tag_id === b.tag_id
const linkKey = (link: NoteTag) => `${link.note_id}:${link.tag_id}`

/** The loaded links, except where a link was set or removed here while they were loading or being saved. */
function reconcileLinks(server: NoteTag[], local: NoteTag[], before: NoteTag[]): NoteTag[] {
  const localKeys = new Set(local.map(linkKey))
  const keysBefore = new Set(before.map(linkKey))
  const changedHere = (link: NoteTag) =>
    isNotePending(link.note_id) || localKeys.has(linkKey(link)) !== keysBefore.has(linkKey(link))
  return [...server.filter((link) => !changedHere(link)), ...local.filter(changedHere)]
}

/** Adds the texts that are newer than the known ones. A live message can come without the text. */
function withSavedTexts(
  known: Map<string, SavedText>,
  rows: { id: string; content?: Json; updated_at: string }[]
): Map<string, SavedText> {
  const newer = rows.filter(({ id, content, updated_at }) => {
    const mine = known.get(id)
    return content !== undefined && (!mine || Date.parse(mine.updated_at) < Date.parse(updated_at))
  })
  if (newer.length === 0) return known
  const next = new Map(known)
  newer.forEach(({ id, content, updated_at }) => next.set(id, { content: content ?? null, updated_at }))
  return next
}

function getStoredViewMode(): NoteViewMode {
  return typeof window !== 'undefined' && localStorage.getItem(VIEW_MODE_KEY) === 'list' ? 'list' : 'grid'
}

let activeFetch: Promise<void> | null = null

export const useNoteStore = create<NoteState>((set, get) => {
  const deleteNotes = async (ids: string[], errorMessage: string) => {
    const removed = get().notes.filter((n) => ids.includes(n.id))
    if (removed.length === 0) return
    set({
      notes: get().notes.filter((n) => !ids.includes(n.id)),
      selectedNoteId: ids.includes(get().selectedNoteId ?? '') ? null : get().selectedNoteId,
    })
    if (!isSupabaseConfigured) return

    try {
      await enqueueWrite(ids.map(noteKey), async () => {
        for (const batch of inBatches(ids)) {
          const { error } = await supabase.from('notes').delete().in('id', batch)
          if (error) throw error
        }
      })
    } catch (error) {
      set({ notes: [...get().notes, ...removed] })
      showSaveError(errorMessage, error)
    }
  }

  const receiveNote = createReceiver<Note>(
    (event) => set({ notes: applyRealtimeEvent(get().notes, event, isNotePending) }),
    isNotePending,
    (id) => waitForWrites(noteKey(id))
  )

  const loadSavedText = async (id: string): Promise<SavedText> => {
    const { data, error } = await supabase.from('notes').select('id, content, updated_at').eq('id', id).single()
    if (error) throw error
    set({ savedTexts: withSavedTexts(get().savedTexts, [data]) })
    return data
  }

  return {
    notes: [],
    savedTexts: new Map(),
    folders: [],
    tags: [],
    noteTags: [],
    hasLoaded: false,
    selectedNoteId: null,
    selectedFolderId: null,
    selectedTagIds: [],
    viewMode: getStoredViewMode(),

    fetchNotes: () => {
      if (!isSupabaseConfigured) {
        if (!get().hasLoaded) {
          set({
            notes: DEMO_NOTES,
            folders: DEMO_FOLDERS,
            tags: DEMO_TAGS,
            noteTags: DEMO_NOTE_TAGS,
            hasLoaded: true,
          })
        }
        return Promise.resolve()
      }
      // Calls that arrive while a load is running share its result
      activeFetch ??= (async () => {
        const before = get()
        try {
          const [notes, folders, tags, noteTags] = await Promise.all([
            fetchAllRows((from, to) =>
              supabase.from('notes').select('*').order('created_at', { ascending: false }).order('id').range(from, to)
            ),
            fetchAllRows((from, to) => supabase.from('folders').select('*').order('name').order('id').range(from, to)),
            fetchAllRows((from, to) => supabase.from('tags').select('*').order('name').order('id').range(from, to)),
            fetchAllRows((from, to) =>
              supabase.from('note_tags').select('*').order('note_id').order('tag_id').range(from, to)
            ),
          ])
          set({
            notes: reconcileRows(notes, get().notes, before.notes, isNotePending),
            savedTexts: withSavedTexts(get().savedTexts, notes),
            folders: reconcileRows(folders, get().folders, before.folders, isFolderPending),
            tags: reconcileRows(tags, get().tags, before.tags, isTagPending),
            noteTags: reconcileLinks(noteTags, get().noteTags, before.noteTags),
            hasLoaded: true,
          })
        } catch (error) {
          console.error('Failed to fetch notes data:', error)
          showToast({
            message: "Couldn't load your notes.",
            tone: 'error',
            action: { label: 'Try again', onClick: () => void get().fetchNotes() },
          })
        } finally {
          activeFetch = null
        }
      })()
      return activeFetch
    },

    addNote: async (params) => {
      const now = new Date().toISOString()
      const newNote: Note = {
        id: crypto.randomUUID(),
        title: params?.title ?? '',
        content: params?.content || { type: 'doc', content: [{ type: 'paragraph' }] },
        color: params?.color || NOTE_COLOR_PRESETS[0].hex,
        folder_id: params?.folder_id || null,
        is_pinned: params?.is_pinned || false,
        deleted_at: null,
        created_by: useAuthStore.getState().user?.id ?? null,
        created_at: now,
        updated_at: now,
      }

      set({ notes: [newNote, ...get().notes], selectedNoteId: newNote.id })
      if (!isSupabaseConfigured) return newNote

      try {
        await enqueueWrite([noteKey(newNote.id)], async () => {
          // The database sets its own timestamps
          const { created_at: _created, updated_at: _updated, ...row } = newNote
          const { data, error } = await supabase.from('notes').insert(row).select('id, updated_at')
          if (error) throw error
          set({
            notes: withServerTimes(get().notes, data),
            savedTexts: withSavedTexts(get().savedTexts, [{ ...data[0], content: row.content }]),
          })
        })
        // The store may already hold newer text than what was inserted, so the reply is not copied in
        return newNote
      } catch (error) {
        set({ notes: get().notes.filter((n) => n.id !== newNote.id) })
        showSaveError("Couldn't create the note. Check your connection and try again.", error)
        return null
      }
    },

    updateNote: async (id, updates) => {
      const before = get().notes.find((n) => n.id === id)
      if (!before) return false

      const optimistic = { ...updates, updated_at: new Date().toISOString() }
      set({ notes: get().notes.map((n) => (n.id === id ? { ...n, ...optimistic } : n)) })
      if (!isSupabaseConfigured) return true

      try {
        await enqueueWrite([noteKey(id)], async () => {
          const saved = getSavedRows(
            await supabase.from('notes').update(updates).eq('id', id).select('id, updated_at')
          )
          set({ notes: withServerTimes(get().notes, saved) })
        })
        dropFailedText(noteKey(id), updates)
        return true
      } catch (error) {
        set({ notes: get().notes.map((n) => (n.id === id ? revertFields(n, before, optimistic) : n)) })
        if (keepFailedText(noteKey(id), updates, (text) => get().updateNote(id, text))) {
          showSaveError("Couldn't save the note yet. It is sent again when you are online.", error, sendUnsavedText)
        } else {
          showSaveError("Couldn't save the note. Check your connection.", error)
        }
        return false
      }
    },

    saveNoteText: async (id, content, baseVersion, merge) => {
      const before = get().notes.find((n) => n.id === id)
      if (!before) return null
      const patchNote = (updates: Partial<Note>) =>
        set({ notes: get().notes.map((n) => (n.id === id ? { ...n, ...updates } : n)) })

      const now = new Date().toISOString()
      patchNote({ content, updated_at: now })
      if (!isSupabaseConfigured) return { content, updated_at: now }

      try {
        return await enqueueWrite([noteKey(id)], async () => {
          let current = get().savedTexts.get(id) ?? (await loadSavedText(id))
          for (let attempt = 1; ; attempt++) {
            const text = current.updated_at === baseVersion ? content : merge(current.content)
            const update = supabase.from('notes').update({ content: text }).eq('id', id)
            const { data, error } = await (
              attempt > MAX_CHECKED_SAVES ? update : update.eq('updated_at', current.updated_at)
            ).select('id, updated_at')
            if (error) throw error
            if (data.length > 0) {
              const saved = { content: text, updated_at: data[0].updated_at }
              patchNote(saved)
              set({ savedTexts: withSavedTexts(get().savedTexts, [{ id, ...saved }]) })
              return saved
            }
            // Something in the note was saved in the meantime
            current = await loadSavedText(id)
          }
        })
      } catch (error) {
        // The text stays on screen, its draft sends it again
        patchNote({ updated_at: before.updated_at })
        showSaveError("Couldn't save the note yet. It is sent again when you are online.", error, sendUnsavedText)
        return null
      }
    },

    softDeleteNote: async (id) => {
      if (get().selectedNoteId === id) set({ selectedNoteId: null })
      if (await get().updateNote(id, { deleted_at: new Date().toISOString() })) {
        showToast({
          message: 'Moved to the Recycle Bin.',
          action: { label: 'Undo', onClick: () => void get().restoreNote(id) },
        })
      }
    },

    restoreNote: async (id) => {
      await get().updateNote(id, { deleted_at: null })
    },

    deleteForeverNote: (id) => deleteNotes([id], "Couldn't delete the note. It is still in the bin."),

    emptyRecycleBin: () => {
      const ids = get()
        .notes.filter((n) => n.deleted_at !== null)
        .map((n) => n.id)
      return deleteNotes(ids, "Couldn't empty the bin.")
    },

    togglePin: async (id) => {
      const note = get().notes.find((n) => n.id === id)
      if (note) await get().updateNote(id, { is_pinned: !note.is_pinned })
    },

    createFolder: async (name, icon = '📁', color = '#C4AEF0', parentFolderId = null) => {
      const newFolder: Folder = {
        id: crypto.randomUUID(),
        name: name.trim(),
        slug: null,
        parent_folder_id: parentFolderId,
        color,
        icon,
        is_system: false,
        created_by: useAuthStore.getState().user?.id ?? null,
        created_at: new Date().toISOString(),
      }
      set({ folders: [...get().folders, newFolder] })
      if (!isSupabaseConfigured) return newFolder

      try {
        await enqueueWrite([folderKey(newFolder.id)], async () => {
          const { created_at: _created, ...row } = newFolder
          const { error } = await supabase.from('folders').insert(row)
          if (error) throw error
        })
        return newFolder
      } catch (error) {
        set({ folders: get().folders.filter((f) => f.id !== newFolder.id) })
        showSaveError("Couldn't create the folder.", error)
        return null
      }
    },

    updateFolder: async (id, updates) => {
      const before = get().folders.find((f) => f.id === id)
      if (!before || before.is_system) return // The Bucket List cannot be edited

      set({ folders: get().folders.map((f) => (f.id === id ? { ...f, ...updates } : f)) })
      if (!isSupabaseConfigured) return

      try {
        await enqueueWrite([folderKey(id)], async () => {
          const { error } = await supabase.from('folders').update(updates).eq('id', id)
          if (error) throw error
        })
      } catch (error) {
        set({ folders: get().folders.map((f) => (f.id === id ? revertFields(f, before, updates) : f)) })
        showSaveError("Couldn't save the folder.", error)
      }
    },

    deleteFolder: async (id) => {
      const folder = get().folders.find((f) => f.id === id)
      if (!folder || folder.is_system) return // The Bucket List cannot be deleted

      const removed = get().folders.filter((f) => f.id === id || f.parent_folder_id === id)
      const removedIds = new Set(removed.map((f) => f.id))
      const previousNotes = new Map(get().notes.map((n) => [n.id, n.folder_id]))
      const previousTasks = new Map(useTaskStore.getState().tasks.map((t) => [t.id, t.folder_id]))
      const isRemoved = (folderId: string | null | undefined) => Boolean(folderId && removedIds.has(folderId))

      // The database clears folder_id by itself (on delete set null). Mirror that here.
      set({
        folders: get().folders.filter((f) => !removedIds.has(f.id)),
        selectedFolderId: isRemoved(get().selectedFolderId) ? null : get().selectedFolderId,
        notes: get().notes.map((n) => (isRemoved(n.folder_id) ? { ...n, folder_id: null } : n)),
      })
      useTaskStore.setState((s) => ({
        tasks: s.tasks.map((t) => (isRemoved(t.folder_id) ? { ...t, folder_id: null } : t)),
      }))
      if (!isSupabaseConfigured) return

      try {
        await enqueueWrite([folderKey(id)], async () => {
          const { error } = await supabase.from('folders').delete().eq('id', id)
          if (error) throw error
        })
      } catch (error) {
        const putBack = <T extends { id: string; folder_id: string | null }>(row: T, previous: Map<string, string | null>) =>
          row.folder_id === null && isRemoved(previous.get(row.id))
            ? { ...row, folder_id: previous.get(row.id) ?? null }
            : row
        set({
          folders: [...get().folders, ...removed],
          notes: get().notes.map((n) => putBack(n, previousNotes)),
        })
        useTaskStore.setState((s) => ({ tasks: s.tasks.map((t) => putBack(t, previousTasks)) }))
        showSaveError("Couldn't delete the folder.", error)
      }
    },

    createTag: async (name, color = '#A7C7E7') => {
      const cleanName = name.trim().replace(/^#/, '').toLowerCase()
      if (!cleanName) return null
      const existing = get().tags.find((t) => t.name.toLowerCase() === cleanName)
      if (existing) return existing

      const newTag: Tag = { id: crypto.randomUUID(), name: cleanName, color }
      set({ tags: [...get().tags, newTag] })
      if (!isSupabaseConfigured) return newTag

      try {
        return await enqueueWrite([tagKey(newTag.id)], async () => {
          const { error } = await supabase.from('tags').insert(newTag)
          if (!error) return newTag
          if (error.code !== UNIQUE_VIOLATION) throw error

          // The other person created the same tag a moment ago: use that one
          const theirs = await supabase.from('tags').select('*').eq('name', cleanName).single()
          if (theirs.error) throw theirs.error
          const others = get().tags.filter((t) => t.id !== newTag.id && t.id !== theirs.data.id)
          set({ tags: [...others, theirs.data] })
          return theirs.data
        })
      } catch (error) {
        set({ tags: get().tags.filter((t) => t.id !== newTag.id) })
        showSaveError(`Couldn't create #${cleanName}.`, error)
        return null
      }
    },

    updateTag: async (id, updates) => {
      const before = get().tags.find((t) => t.id === id)
      if (!before) return

      const cleaned = { ...updates }
      if (cleaned.name) cleaned.name = cleaned.name.trim().replace(/^#/, '').toLowerCase()
      if (get().tags.some((t) => t.id !== id && t.name === cleaned.name)) {
        showToast({ message: `#${cleaned.name} already exists.`, tone: 'error' })
        return
      }

      set({ tags: get().tags.map((t) => (t.id === id ? { ...t, ...cleaned } : t)) })
      if (!isSupabaseConfigured) return

      try {
        await enqueueWrite([tagKey(id)], async () => {
          const { error } = await supabase.from('tags').update(cleaned).eq('id', id)
          if (error) throw error
        })
      } catch (error) {
        set({ tags: get().tags.map((t) => (t.id === id ? revertFields(t, before, cleaned) : t)) })
        showSaveError("Couldn't save the tag.", error)
      }
    },

    deleteTag: async (id) => {
      const removed = get().tags.find((t) => t.id === id)
      if (!removed) return
      const removedLinks = get().noteTags.filter((nt) => nt.tag_id === id)

      set({
        tags: get().tags.filter((t) => t.id !== id),
        noteTags: get().noteTags.filter((nt) => nt.tag_id !== id),
        selectedTagIds: get().selectedTagIds.filter((tid) => tid !== id),
      })
      if (!isSupabaseConfigured) return

      try {
        await enqueueWrite([tagKey(id)], async () => {
          const { error } = await supabase.from('tags').delete().eq('id', id)
          if (error) throw error
        })
      } catch (error) {
        set({ tags: [...get().tags, removed], noteTags: [...get().noteTags, ...removedLinks] })
        showSaveError(`Couldn't delete #${removed.name}.`, error)
      }
    },

    toggleNoteTag: async (noteId, tagId) => {
      const link: NoteTag = { note_id: noteId, tag_id: tagId }
      const wasLinked = get().noteTags.some((nt) => isSameLink(nt, link))
      const setLinked = (linked: boolean) => {
        const others = get().noteTags.filter((nt) => !isSameLink(nt, link))
        set({ noteTags: linked ? [...others, link] : others })
      }

      setLinked(!wasLinked)
      if (!isSupabaseConfigured) return

      try {
        // Wait for the note and the tag themselves: the link refers to both
        await enqueueWrite([noteKey(noteId), tagKey(tagId)], async () => {
          const { error } = wasLinked
            ? await supabase.from('note_tags').delete().match(link)
            : await supabase.from('note_tags').upsert(link, { ignoreDuplicates: true })
          if (error) throw error
        })
      } catch (error) {
        setLinked(wasLinked)
        showSaveError("Couldn't change the note's tags.", error)
      }
    },

    extractAndSyncTags: async (noteId, plainText) => {
      for (const name of extractHashtags(plainText)) {
        const tag = await get().createTag(name)
        if (tag && !get().noteTags.some((nt) => nt.note_id === noteId && nt.tag_id === tag.id)) {
          await get().toggleNoteTag(noteId, tag.id)
        }
      }
    },

    setSelectedNoteId: (id) => set({ selectedNoteId: id }),
    setSelectedFolderId: (id) => set({ selectedFolderId: id }),
    toggleTagFilter: (tagId) => {
      const current = get().selectedTagIds
      set({
        selectedTagIds: current.includes(tagId) ? current.filter((id) => id !== tagId) : [...current, tagId],
      })
    },
    clearTagFilters: () => set({ selectedTagIds: [] }),
    setViewMode: (mode) => {
      localStorage.setItem(VIEW_MODE_KEY, mode)
      set({ viewMode: mode })
    },

    receiveRealtimeNote: (event) => {
      if (event.new) set({ savedTexts: withSavedTexts(get().savedTexts, [event.new]) })
      receiveNote(event)
    },
    receiveRealtimeFolder: (event) => set({ folders: applyRealtimeEvent(get().folders, event, isFolderPending) }),
    receiveRealtimeTag: (event) => {
      set({ tags: applyRealtimeEvent(get().tags, event, isTagPending) })
      const deletedId = event.eventType === 'DELETE' ? event.old?.id : undefined
      if (deletedId) {
        set({
          noteTags: get().noteTags.filter((nt) => nt.tag_id !== deletedId),
          selectedTagIds: get().selectedTagIds.filter((id) => id !== deletedId),
        })
      }
    },
    receiveRealtimeNoteTag: ({ eventType, new: added, old: removed }) => {
      if (eventType === 'INSERT' && added && !get().noteTags.some((nt) => isSameLink(nt, added))) {
        set({ noteTags: [...get().noteTags, added] })
      } else if (eventType === 'DELETE' && removed) {
        set({ noteTags: get().noteTags.filter((nt) => !isSameLink(nt, removed)) })
      }
    },

    reset: () =>
      set({
        notes: [],
        savedTexts: new Map(),
        folders: [],
        tags: [],
        noteTags: [],
        hasLoaded: false,
        selectedNoteId: null,
        selectedFolderId: null,
        selectedTagIds: [],
      }),
  }
})
