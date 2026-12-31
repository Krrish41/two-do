import { create } from 'zustand'
import { supabase, isSupabaseConfigured } from '../lib/supabaseClient'
import type { Note, Folder, Tag, NoteTag, Json } from '../lib/database.types'
import { getData, getErrorCode, getSavedRows, isReferenceMissing, isTemporary } from '../lib/answers'
import { DEMO_FOLDERS, DEMO_NOTES, DEMO_NOTE_TAGS, DEMO_TAGS } from '../lib/demoData'
import { extractHashtags } from '../lib/noteText'
import { durable, onReplay } from '../lib/outbox'
import {
  applyRealtimeEvent,
  createReceiver,
  fetchAllRows,
  inBatches,
  insertInFolder,
  reconcileRows,
  revertFields,
  shareRunning,
  withServerTimes,
  type RealtimeEvent,
} from '../lib/rows'
import { enqueueWrite, hasPendingWrite, waitForWrites } from '../lib/writeQueue'
import { useAuthStore } from './authStore'
import { setServerReachable } from './connectionStore'
import { useTaskStore } from './taskStore'
import { showLoadError, showSaveError, showToast } from './toastStore'

export const NOTE_COLOR_PRESETS = [
  {
    id: 'lavender',
    hex: '#E4DBF7',
    name: 'Lavender',
    darkBg: '#231838',
    darkBorder: 'rgba(167, 139, 250, 0.35)',
    swatchLight: '#E4DBF7',
    swatchDark: '#8B5CF6',
  },
  {
    id: 'skyblue',
    hex: '#D6E8FF',
    name: 'Soft Blue',
    darkBg: '#13233D',
    darkBorder: 'rgba(96, 165, 250, 0.35)',
    swatchLight: '#D6E8FF',
    swatchDark: '#3B82F6',
  },
  {
    id: 'blossom',
    hex: '#FBDDEA',
    name: 'Rose Pink',
    darkBg: '#361528',
    darkBorder: 'rgba(244, 114, 182, 0.35)',
    swatchLight: '#FBDDEA',
    swatchDark: '#EC4899',
  },
  {
    id: 'mint',
    hex: '#D9F5E3',
    name: 'Mint Glow',
    darkBg: '#122B22',
    darkBorder: 'rgba(52, 211, 153, 0.35)',
    swatchLight: '#D9F5E3',
    swatchDark: '#10B981',
  },
  {
    id: 'clear',
    hex: 'rgba(255,255,255,0.4)',
    name: 'Glass Clear',
    darkBg: 'rgba(255, 255, 255, 0.05)',
    darkBorder: 'rgba(255, 255, 255, 0.12)',
    swatchLight: 'rgba(255,255,255,0.7)',
    swatchDark: 'rgba(255,255,255,0.18)',
  },
] as const

export const TAG_COLORS = [
  { name: 'Lavender', hex: '#8B5CF6' },
  { name: 'Blue', hex: '#3B82F6' },
  { name: 'Pink', hex: '#EC4899' },
  { name: 'Green', hex: '#10B981' },
  { name: 'Amber', hex: '#F59E0B' },
  { name: 'Indigo', hex: '#6366F1' },
  { name: 'Teal', hex: '#14B8A6' },
  { name: 'Rose', hex: '#F43F5E' },
]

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
  /** False until there is something to show, so pages can show a placeholder instead of "no notes". */
  hasLoaded: boolean
  selectedNoteId: string | null
  selectedFolderId: string | null
  selectedTagIds: string[]
  viewMode: NoteViewMode

  // Actions
  /** With `fresh`, a load that is already running does not count. */
  fetchNotes: (fresh?: boolean) => Promise<void>
  addNote: (params?: {
    title?: string
    content?: Json
    color?: string
    folder_id?: string | null
    is_pinned?: boolean
  }) => Promise<Note | null>
  /** Resolves to false when the server refused the change and it was undone. */
  updateNote: (id: string, updates: Partial<Omit<Note, 'content'>>) => Promise<boolean>
  /**
   * Saves the text of a note that was written on top of the version `baseVersion`. If the database has a newer
   * one by now, `merge` combines both. Resolves to what is saved now, or to null if the server refused it.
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
  createFolder: (name: string, icon?: string) => Folder
  updateFolder: (id: string, updates: Partial<Pick<Folder, 'name' | 'icon'>>) => Promise<void>
  deleteFolder: (id: string) => Promise<void>
  /** Returns the existing tag if there is one with this name, and null for an empty name. */
  createTag: (name: string, color?: string) => Tag | null
  updateTag: (id: string, updates: Partial<Pick<Tag, 'name' | 'color'>>) => Promise<void>
  deleteTag: (id: string) => Promise<void>
  toggleNoteTag: (noteId: string, tagId: string) => Promise<void>
  /** Create and attach a tag for every #hashtag in the text. */
  extractAndSyncTags: (noteId: string, plainText: string) => Promise<void>
  setSelectedNoteId: (id: string | null) => void
  setSelectedFolderId: (id: string | null) => void
  toggleTagFilter: (tagId: string) => void
  /** For links from other pages: the notes with this tag, and no other filter. */
  setTagFilter: (tagId: string) => void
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
/** The folder has to be in the database before a note can point to it. */
const getFolderKey = ({ folder_id }: Partial<Note>) => (folder_id ? [folderKey(folder_id)] : [])

/** '# Trip ' and 'trip' are the same tag. */
const cleanTagName = (name: string) => name.replace(/^[\s#]+/, '').trim().toLowerCase()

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

type TextRow = Pick<Note, 'id' | 'content' | 'updated_at'>

/** Adds the texts that are newer than the known ones. A live message can come without the text. */
function withSavedTexts(
  known: Map<string, SavedText>,
  rows: (Omit<TextRow, 'content'> & { content?: Json })[]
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

/** All columns except the text, which can be long and is loaded only when it has changed. */
const COLUMNS_WITHOUT_TEXT = 'id, title, color, folder_id, is_pinned, deleted_at, created_by, created_at, updated_at'

async function loadNotes(known: Map<string, SavedText>): Promise<{ notes: Note[]; texts: TextRow[] }> {
  const getNotes = <T extends string>(columns: T) => (from: number, to: number) =>
    supabase.from('notes').select(columns).order('created_at', { ascending: false }).order('id').range(from, to)
  if (known.size === 0) {
    const notes = await fetchAllRows<Note>(getNotes('*'))
    return { notes, texts: notes }
  }

  const rows = await fetchAllRows<Omit<Note, 'content'>>(getNotes(COLUMNS_WITHOUT_TEXT))
  const changed = rows.filter((row) => known.get(row.id)?.updated_at !== row.updated_at).map((row) => row.id)
  const batches = await Promise.all(
    inBatches(changed).map(async (ids) =>
      getData(await supabase.from('notes').select('id, content, updated_at').in('id', ids))
    )
  )
  const texts = batches.flat()
  const contents = new Map(texts.map((text) => [text.id, text.content]))
  const notes = rows
    // A note can be deleted between the two requests
    .filter((row) => contents.has(row.id) || !changed.includes(row.id))
    .map((row) => ({ ...row, content: contents.has(row.id) ? contents.get(row.id)! : known.get(row.id)!.content }))
  return { notes, texts }
}

/** Safe to repeat: a note that an earlier attempt has stored already stays as it is. */
async function insertRow({ created_at: _created, updated_at: _updated, ...row }: Note): Promise<TextRow> {
  const inserted = getData(
    await supabase.from('notes').upsert(row, { ignoreDuplicates: true }).select('id, content, updated_at')
  )
  return inserted[0] ?? getSavedRows(await supabase.from('notes').select('id, content, updated_at').eq('id', row.id))[0]
}

/** Ids of tags made here at the same moment as the other person made the same one, with the id that counts. */
const replacedTags = new Map<string, string>()
const getTagId = (id: string) => replacedTags.get(id) ?? id

let loadsFromServer = 0

/** Resolves when the note is here, or when the server has sent its notes and this one is not among them. */
function waitForNote(id: string): Promise<void> {
  const loadsBefore = loadsFromServer
  return new Promise((resolve) => {
    const check = () => {
      const isHere = useNoteStore.getState().notes.some((n) => n.id === id)
      if (!isHere && loadsFromServer === loadsBefore) return
      unsubscribe()
      resolve()
    }
    const unsubscribe = useNoteStore.subscribe(check)
    check()
  })
}

// The editor and its text formats are a large part of the app, so they are only loaded for this when needed
onReplay('notes.text', async (...args: unknown[]) => {
  const { resumeDraft } = await import('../lib/noteDraft')
  const [id, ...rest] = args as Parameters<typeof resumeDraft>
  await waitForNote(id)
  resumeDraft(id, ...rest)
})

export const useNoteStore = create<NoteState>((set, get) => {
  const insertNote = durable('notes.insert', async (note: Note): Promise<boolean> => {
    if (!get().notes.some((n) => n.id === note.id)) set({ notes: [note, ...get().notes] })
    if (!isSupabaseConfigured) return true

    try {
      await enqueueWrite(
        [noteKey(note.id)],
        async () => {
          // The store may already hold newer text than what was inserted, so only the time is taken over
          const saved = await insertInFolder([note], ([row]) => insertRow(row))
          set({ notes: withServerTimes(get().notes, [saved]), savedTexts: withSavedTexts(get().savedTexts, [saved]) })
        },
        getFolderKey(note)
      )
      return true
    } catch (error) {
      set({ notes: get().notes.filter((n) => n.id !== note.id) })
      showSaveError("Couldn't create the note. Please try again.", error)
      return false
    }
  })

  const updateNote = durable('notes.update', async (id: string, updates: Partial<Omit<Note, 'content'>>) => {
    // After a restart the note can be missing here although the server has it. The change is sent all the same.
    const before = get().notes.find((n) => n.id === id)

    const optimistic = { ...updates, updated_at: new Date().toISOString() }
    set({ notes: get().notes.map((n) => (n.id === id ? { ...n, ...optimistic } : n)) })
    if (!isSupabaseConfigured) return true

    try {
      await enqueueWrite(
        [noteKey(id)],
        async () => {
          const saved = getSavedRows(await supabase.from('notes').update(updates).eq('id', id).select('id, updated_at'))
          set({ notes: withServerTimes(get().notes, saved) })
        },
        getFolderKey(updates)
      )
      return true
    } catch (error) {
      set({ notes: get().notes.map((n) => (n.id === id && before ? revertFields(n, before, optimistic) : n)) })
      showSaveError("Couldn't save the note, so the change was undone.", error)
      return false
    }
  })

  const deleteNotes = durable('notes.delete', async (ids: string[], errorMessage: string) => {
    if (ids.length === 0) return
    const removed = get().notes.filter((n) => ids.includes(n.id))
    set({
      notes: get().notes.filter((n) => !ids.includes(n.id)),
      selectedNoteId: ids.includes(get().selectedNoteId ?? '') ? null : get().selectedNoteId,
    })
    if (!isSupabaseConfigured) return

    try {
      await enqueueWrite(ids.map(noteKey), async () => {
        for (const batch of inBatches(ids)) getData(await supabase.from('notes').delete().in('id', batch))
      })
    } catch (error) {
      set({ notes: [...get().notes, ...removed] })
      showSaveError(errorMessage, error)
    }
  })

  const insertFolder = durable('folders.insert', async (folder: Folder) => {
    if (!get().folders.some((f) => f.id === folder.id)) set({ folders: [...get().folders, folder] })
    if (!isSupabaseConfigured) return

    try {
      await enqueueWrite(
        [folderKey(folder.id)],
        async () => {
          const { created_at: _created, ...row } = folder
          getData(await supabase.from('folders').upsert(row, { ignoreDuplicates: true }))
        },
        folder.parent_folder_id ? [folderKey(folder.parent_folder_id)] : []
      )
    } catch (error) {
      set({ folders: get().folders.filter((f) => f.id !== folder.id) })
      showSaveError("Couldn't create the folder.", error)
    }
  })

  /** Uses the tag of the other person in place of an own one with the same name, also where that is linked already. */
  const replaceTag = (id: string, theirs: Tag) => {
    replacedTags.set(id, theirs.id)
    const links = get().noteTags.map((nt) => (nt.tag_id === id ? { ...nt, tag_id: theirs.id } : nt))
    set({
      tags: [...get().tags.filter((t) => t.id !== id && t.id !== theirs.id), theirs],
      // Both may have put it on the same note
      noteTags: [...new Map(links.map((link) => [linkKey(link), link])).values()],
      selectedTagIds: get().selectedTagIds.map((tagId) => (tagId === id ? theirs.id : tagId)),
    })
  }
  const findTagByName = async (name: string): Promise<Tag | undefined> =>
    getData(await supabase.from('tags').select('*').eq('name', name))[0]

  const insertTag = durable('tags.insert', async (tag: Tag) => {
    if (!get().tags.some((t) => t.id === tag.id)) set({ tags: [...get().tags, tag] })
    if (!isSupabaseConfigured) return

    // Safe to repeat: only the same name under another id is refused
    const save = async () => getData(await supabase.from('tags').upsert(tag, { ignoreDuplicates: true }))
    try {
      await enqueueWrite([tagKey(tag.id)], async () => {
        try {
          await save()
        } catch (error) {
          if (getErrorCode(error) !== UNIQUE_VIOLATION) throw error
          // The other person made the same tag a moment ago, and may have deleted it since
          const existing = await findTagByName(tag.name)
          if (existing) replaceTag(tag.id, existing)
          else await save()
        }
      })
    } catch (error) {
      set({
        tags: get().tags.filter((t) => t.id !== tag.id),
        noteTags: get().noteTags.filter((nt) => nt.tag_id !== tag.id),
      })
      showSaveError(`Couldn't create #${tag.name}.`, error)
    }
  })

  const saveTag = durable('tags.update', async (id: string, updates: Partial<Pick<Tag, 'name' | 'color'>>) => {
    const before = get().tags.find((t) => t.id === id)
    set({ tags: get().tags.map((t) => (t.id === id ? { ...t, ...updates } : t)) })
    if (!isSupabaseConfigured) return

    try {
      await enqueueWrite([tagKey(id)], async () => {
        getData(await supabase.from('tags').update(updates).eq('id', getTagId(id)))
      })
    } catch (error) {
      set({ tags: get().tags.map((t) => (t.id === id && before ? revertFields<Tag>(t, before, updates) : t)) })
      showSaveError("Couldn't save the tag.", error)
    }
  })

  const setNoteTag = durable('noteTags.set', async (noteId: string, tagId: string, isLinked: boolean, name?: string) => {
    const showLinked = (linked: boolean) => {
      const link: NoteTag = { note_id: noteId, tag_id: getTagId(tagId) }
      const others = get().noteTags.filter((nt) => !isSameLink(nt, link))
      set({ noteTags: linked ? [...others, link] : others })
    }
    showLinked(isLinked)
    if (!isSupabaseConfigured) return

    const save = async () => {
      const link: NoteTag = { note_id: noteId, tag_id: getTagId(tagId) }
      const table = supabase.from('note_tags')
      getData(isLinked ? await table.upsert(link, { ignoreDuplicates: true }) : await table.delete().match(link))
    }
    try {
      // Wait for the note and the tag themselves: the link refers to both
      await enqueueWrite([noteKey(noteId), tagKey(tagId)], async () => {
        try {
          await save()
        } catch (error) {
          if (!isReferenceMissing(error)) throw error
          // Either the other person made the same tag first, and the app was closed since this device learned
          // that. Or the tag or the note is deleted by now, and then there is nothing left to link.
          const existing = name ? await findTagByName(name) : undefined
          if (!existing || existing.id === getTagId(tagId)) return showLinked(false)
          replaceTag(tagId, existing)
          await save()
        }
      })
    } catch (error) {
      showLinked(!isLinked)
      showSaveError("Couldn't change the note's tags.", error)
    }
  })

  const receiveNote = createReceiver<Note>(
    (event) => set({ notes: applyRealtimeEvent(get().notes, event, isNotePending) }),
    isNotePending,
    (id) => waitForWrites(noteKey(id))
  )

  const loadSavedText = async (id: string): Promise<SavedText> => {
    const [row] = getSavedRows(await supabase.from('notes').select('id, content, updated_at').eq('id', id))
    set({ savedTexts: withSavedTexts(get().savedTexts, [row]) })
    return row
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

    fetchNotes: shareRunning(async () => {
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
        return
      }
      const before = get()
      try {
        const [{ notes, texts }, folders, tags, noteTags] = await Promise.all([
          loadNotes(before.savedTexts),
          fetchAllRows((from, to) => supabase.from('folders').select('*').order('name').order('id').range(from, to)),
          fetchAllRows((from, to) => supabase.from('tags').select('*').order('name').order('id').range(from, to)),
          fetchAllRows((from, to) =>
            supabase.from('note_tags').select('*').order('note_id').order('tag_id').range(from, to)
          ),
        ])
        loadsFromServer++
        set({
          notes: reconcileRows(notes, get().notes, before.notes, isNotePending),
          savedTexts: withSavedTexts(get().savedTexts, texts),
          folders: reconcileRows(folders, get().folders, before.folders, isFolderPending),
          tags: reconcileRows(tags, get().tags, before.tags, isTagPending),
          noteTags: reconcileLinks(noteTags, get().noteTags, before.noteTags),
          hasLoaded: true,
        })
        setServerReachable(true)
      } catch (error) {
        setServerReachable(!isTemporary(error))
        showLoadError("Couldn't load your notes.", error, get().hasLoaded, () => void get().fetchNotes())
      }
    }),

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
      const saving = insertNote(newNote)
      set({ selectedNoteId: newNote.id })
      return (await saving) ? newNote : null
    },

    updateNote,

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
            const saved = getData(
              await (attempt > MAX_CHECKED_SAVES ? update : update.eq('updated_at', current.updated_at)).select(
                'id, updated_at'
              )
            )
            if (saved.length > 0) {
              const savedText = { content: text, updated_at: saved[0].updated_at }
              patchNote(savedText)
              set({ savedTexts: withSavedTexts(get().savedTexts, [{ id, ...savedText }]) })
              return savedText
            }
            // Something in the note was saved in the meantime
            current = await loadSavedText(id)
          }
        })
      } catch (error) {
        patchNote({ updated_at: before.updated_at })
        showSaveError("Couldn't save the text of the note.", error)
        return null
      }
    },

    softDeleteNote: async (id) => {
      if (get().selectedNoteId === id) set({ selectedNoteId: null })
      const saving = updateNote(id, { deleted_at: new Date().toISOString() })
      showToast({
        message: 'Moved to the Recycle Bin.',
        action: { label: 'Undo', onClick: () => void get().restoreNote(id) },
      })
      await saving
    },

    restoreNote: async (id) => {
      await updateNote(id, { deleted_at: null })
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
      if (note) await updateNote(id, { is_pinned: !note.is_pinned })
    },

    createFolder: (name, icon = 'folder') => {
      const newFolder: Folder = {
        id: crypto.randomUUID(),
        name: name.trim(),
        slug: null,
        parent_folder_id: null,
        color: '#C4AEF0',
        icon,
        is_system: false,
        created_by: useAuthStore.getState().user?.id ?? null,
        created_at: new Date().toISOString(),
      }
      void insertFolder(newFolder)
      return newFolder
    },

    updateFolder: durable('folders.update', async (id: string, updates: Partial<Pick<Folder, 'name' | 'icon'>>) => {
      const before = get().folders.find((f) => f.id === id)
      if (before?.is_system) return // The Bucket List cannot be edited

      set({ folders: get().folders.map((f) => (f.id === id ? { ...f, ...updates } : f)) })
      if (!isSupabaseConfigured) return

      try {
        await enqueueWrite([folderKey(id)], async () => {
          getData(await supabase.from('folders').update(updates).eq('id', id))
        })
      } catch (error) {
        set({ folders: get().folders.map((f) => (f.id === id && before ? revertFields<Folder>(f, before, updates) : f)) })
        showSaveError("Couldn't save the folder.", error)
      }
    }),

    deleteFolder: durable('folders.delete', async (id: string) => {
      const folder = get().folders.find((f) => f.id === id)
      if (folder?.is_system) return // The Bucket List cannot be deleted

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
          getData(await supabase.from('folders').delete().eq('id', id))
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
    }),

    createTag: (name, color = TAG_COLORS[0].hex) => {
      const cleanName = cleanTagName(name)
      if (!cleanName) return null
      const existing = get().tags.find((t) => t.name.toLowerCase() === cleanName)
      if (existing) return existing

      const newTag: Tag = { id: crypto.randomUUID(), name: cleanName, color }
      void insertTag(newTag)
      return newTag
    },

    updateTag: async (id, updates) => {
      const cleaned = { ...updates }
      if (cleaned.name !== undefined) cleaned.name = cleanTagName(cleaned.name)
      if (cleaned.name === '') delete cleaned.name // a tag without a name could not be found again
      if (get().tags.some((t) => t.id !== id && t.name.toLowerCase() === cleaned.name)) {
        showToast({ message: `#${cleaned.name} already exists.`, tone: 'error' })
        return
      }
      await saveTag(id, cleaned)
    },

    deleteTag: durable('tags.delete', async (id: string) => {
      const removed = get().tags.filter((t) => t.id === id)
      const removedLinks = get().noteTags.filter((nt) => nt.tag_id === id)

      set({
        tags: get().tags.filter((t) => t.id !== id),
        noteTags: get().noteTags.filter((nt) => nt.tag_id !== id),
        selectedTagIds: get().selectedTagIds.filter((tid) => tid !== id),
      })
      if (!isSupabaseConfigured) return

      try {
        await enqueueWrite([tagKey(id)], async () => {
          getData(await supabase.from('tags').delete().eq('id', getTagId(id)))
        })
      } catch (error) {
        set({ tags: [...get().tags, ...removed], noteTags: [...get().noteTags, ...removedLinks] })
        showSaveError("Couldn't delete the tag.", error)
      }
    }),

    toggleNoteTag: (noteId, tagId) => {
      const isLinked = get().noteTags.some((nt) => isSameLink(nt, { note_id: noteId, tag_id: getTagId(tagId) }))
      return setNoteTag(noteId, tagId, !isLinked, get().tags.find((t) => t.id === getTagId(tagId))?.name)
    },

    extractAndSyncTags: async (noteId, plainText) => {
      const tags = extractHashtags(plainText).map((name) => get().createTag(name))
      const isMissing = (tag: Tag) => !get().noteTags.some((nt) => nt.note_id === noteId && nt.tag_id === tag.id)
      await Promise.all(tags.flatMap((tag) => (tag && isMissing(tag) ? [setNoteTag(noteId, tag.id, true, tag.name)] : [])))
    },
    setSelectedNoteId: (id) => set({ selectedNoteId: id }),
    setSelectedFolderId: (id) => set({ selectedFolderId: id }),
    toggleTagFilter: (tagId) => {
      const current = get().selectedTagIds
      set({
        selectedTagIds: current.includes(tagId) ? current.filter((id) => id !== tagId) : [...current, tagId],
      })
    },
    setTagFilter: (tagId) => set({ selectedTagIds: [tagId], selectedFolderId: null }),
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

    reset: () => {
      replacedTags.clear()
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
      })
    },
  }
})
