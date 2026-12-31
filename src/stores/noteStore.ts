import { create } from 'zustand'
import { supabase, isSupabaseConfigured } from '../lib/supabaseClient'
import type { Note, Folder, Tag, NoteTag, Json } from '../lib/database.types'
import { getData, getErrorCode, getSavedRows, isReferenceMissing, isRowGone, isTemporary } from '../lib/answers'
import { DEFAULT_TAG_COLOR, NO_FOLDER_COLOR, NOTE_COLOR_PRESETS } from '../lib/colors'
import { forgetDeleted, markDeleted, unmarkDeleted } from '../lib/deletedRows'
import { DEMO_FOLDERS, DEMO_NOTES, DEMO_NOTE_TAGS, DEMO_TAGS } from '../lib/demoData'
import { extractHashtags } from '../lib/noteText'
import { dropUnsent, durable, onReplay } from '../lib/outbox'
import {
  FIRST_ID,
  PAGE_SIZE,
  applyRealtimeEvents,
  createOwnChanges,
  createReceiver,
  deleteForGood,
  fetchAllRows,
  inBatches,
  insertInFolder,
  keepIfSame,
  reconcileRows,
  rememberRows,
  revertFields,
  shareRunning,
  withServerTimes,
  type RealtimeEvent,
} from '../lib/rows'
import { readStorage, writeStorage } from '../lib/storage'
import { enqueueWrite, hasPendingWrite, waitForWrites } from '../lib/writeQueue'
import { useAuthStore } from './authStore'
import { setServerReachable } from './connectionStore'
import { useTaskStore } from './taskStore'
import { showLoadError, showSaveError, showToast, tellAboutRestored } from './toastStore'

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

type FolderChange = Partial<Pick<Folder, 'name' | 'icon' | 'color'>>
type TagChange = Partial<Pick<Tag, 'name' | 'color'>>

type LinkEvent = {
  eventType: 'INSERT' | 'UPDATE' | 'DELETE'
  new: NoteTag | null
  old: { note_id: string; tag_id: string } | null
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
  /** Nothing has been loaded yet because it did not work */
  hasFailed: boolean
  selectedNoteId: string | null
  selectedFolderId: string | null
  selectedTagIds: string[]
  viewMode: NoteViewMode

  // Actions
  /** With `fresh`, a load that is already running does not count. */
  fetchNotes: (fresh?: boolean) => Promise<void>
  /** Loads again after a failure, and shows that. The app itself tries again without showing it. */
  retryLoad: () => void
  addNote: (params?: {
    id?: string
    title?: string
    content?: Json
    color?: string
    folder_id?: string | null
    is_pinned?: boolean
    /** False puts it into the list without opening its window */
    isOpened?: boolean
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
  createFolder: (name: string, icon?: string, color?: string) => Folder
  updateFolder: (id: string, updates: FolderChange) => Promise<void>
  deleteFolder: (id: string) => Promise<void>
  /** Returns the existing tag if there is one with this name, and null for an empty name. */
  createTag: (name: string, color?: string) => Tag | null
  updateTag: (id: string, updates: TagChange) => Promise<void>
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
  /** All changes that arrive together in one call: the page is drawn once. */
  receiveRealtimeNote: (...events: RealtimeEvent<Note>[]) => void
  receiveRealtimeFolder: (...events: RealtimeEvent<Folder>[]) => void
  receiveRealtimeTag: (...events: RealtimeEvent<Tag>[]) => void
  receiveRealtimeNoteTag: (...events: LinkEvent[]) => void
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
export const cleanTagName = (name: string) => name.replace(/^[\s#]+/, '').trim().toLowerCase()

const isTaken = (name: string, ownId?: string) =>
  useNoteStore.getState().tags.some((t) => t.id !== ownId && t.name.toLowerCase() === cleanTagName(name))

/** For the windows in which a tag is named. Says so if another one has the name, so that the window can stay open. */
export function isTagNameFree(name: string, ownId?: string): boolean {
  if (!isTaken(name, ownId)) return true
  showToast({ message: `#${cleanTagName(name)} already exists.`, tone: 'error' })
  return false
}

const isSameLink = (a: NoteTag, b: NoteTag) => a.note_id === b.note_id && a.tag_id === b.tag_id
const linkKey = (link: NoteTag) => `${link.note_id}:${link.tag_id}`

/** The loaded links, except where a link was set or removed here since they were asked for at `readAt`. */
function reconcileLinks(server: NoteTag[], local: NoteTag[], before: NoteTag[], readAt: number): NoteTag[] {
  const [there, here, hereBefore] = [server, local, before].map((links) => new Map(links.map((link) => [linkKey(link), link])))
  const links = [...new Map([...there, ...here]).values()].filter((link) => {
    const id = linkKey(link)
    const mine = { id, isLinked: here.has(id) }
    if (isNotePending(link.note_id) || mine.isLinked !== hereBefore.has(id)) return mine.isLinked
    return ownLinkChanges.onLoad({ id, isLinked: there.has(id) }, readAt, mine).isLinked
  })
  return keepIfSame(links, local)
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

const getStoredViewMode = (): NoteViewMode => (readStorage(VIEW_MODE_KEY) === 'list' ? 'list' : 'grid')

/** All columns except the text, which can be long and is loaded only when it has changed. */
const COLUMNS_WITHOUT_TEXT = 'id, title, color, folder_id, is_pinned, deleted_at, created_by, created_at, updated_at'

async function loadNotes(known: Map<string, SavedText>): Promise<{ notes: Note[]; texts: TextRow[] }> {
  const getNotes = <T extends string>(columns: T) => (last?: { id: string }) =>
    supabase.from('notes').select(columns).gt('id', last?.id ?? FIRST_ID).order('id').limit(PAGE_SIZE)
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

/** Links have no id of their own. They are in order by note, and within a note by tag. */
function getLinks(last?: NoteTag) {
  const links = supabase.from('note_tags').select('*')
  const rest = last
    ? links.or(`note_id.gt.${last.note_id},and(note_id.eq.${last.note_id},tag_id.gt.${last.tag_id})`)
    : links
  return rest.order('note_id').order('tag_id').limit(PAGE_SIZE)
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

const ownFolderChanges = createOwnChanges<Folder>()
const ownTagChanges = createOwnChanges<Tag>()
/** A link has no fields that change. It is there or not, under the name `linkKey` gives it. */
const ownLinkChanges = createOwnChanges<{ id: string; isLinked: boolean }>()

let loadsFromServer = 0
let timesSignedOut = 0

/**
 * Resolves to true when the note is here, or when the server has sent its notes and this one is not among them.
 * False after signing out: then it must not go on with the login of whoever signs in next.
 */
function waitForNote(id: string): Promise<boolean> {
  const [loadsBefore, timesBefore] = [loadsFromServer, timesSignedOut]
  return new Promise((resolve) => {
    const check = () => {
      const isSignedOut = timesSignedOut !== timesBefore
      const isHere = useNoteStore.getState().notes.some((n) => n.id === id)
      if (!isHere && !isSignedOut && loadsFromServer === loadsBefore) return
      unsubscribe()
      resolve(!isSignedOut)
    }
    const unsubscribe = useNoteStore.subscribe(check)
    check()
  })
}

// The editor and its text formats are a large part of the app, so they are only loaded for this when needed
onReplay('notes.text', async (...args: unknown[]) => {
  const { resumeDraft } = await import('../lib/noteDraft')
  const [id, ...rest] = args as Parameters<typeof resumeDraft>
  if (await waitForNote(id)) resumeDraft(id, ...rest)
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
      set({
        notes: get().notes.filter((n) => n.id !== note.id),
        selectedNoteId: get().selectedNoteId === note.id ? null : get().selectedNoteId,
      })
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

  /**
   * Deletes notes in the bin for good. What is not in the bin any more stays: the other person can restore something
   * before this arrives at the server, which takes hours without a connection.
   */
  const deleteNotes = durable('notes.delete', async (ids: string[], errorMessage: string) => {
    if (ids.length === 0) return
    markDeleted(ids)
    ids.forEach((id) => dropUnsent(`text:${id}`)) // not wanted any more
    const removed = get().notes.filter((n) => ids.includes(n.id))
    set({
      notes: get().notes.filter((n) => !ids.includes(n.id)),
      selectedNoteId: ids.includes(get().selectedNoteId ?? '') ? null : get().selectedNoteId,
    })
    if (!isSupabaseConfigured) return

    const gone = new Set<string>()
    try {
      const restored = await enqueueWrite(ids.map(noteKey), () =>
        deleteForGood<Note>(
          ids,
          gone,
          (batch) => supabase.from('notes').delete().in('id', batch).not('deleted_at', 'is', null).select('id'),
          (batch) => supabase.from('notes').select('*').in('id', batch)
        )
      )
      if (restored.length === 0) return
      unmarkDeleted(restored.map((n) => n.id))
      set({ notes: [...restored, ...get().notes], savedTexts: withSavedTexts(get().savedTexts, restored) })
      tellAboutRestored()
    } catch (error) {
      unmarkDeleted(ids.filter((id) => !gone.has(id)))
      set({ notes: [...get().notes, ...removed.filter((n) => !gone.has(n.id))] })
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

  const saveTag = durable('tags.update', async (id: string, updates: TagChange) => {
    const before = get().tags.find((t) => t.id === id)
    set({ tags: get().tags.map((t) => (t.id === id ? { ...t, ...updates } : t)) })
    if (!isSupabaseConfigured) return

    const settle = ownTagChanges.add(id, updates)
    try {
      await enqueueWrite([tagKey(id)], async () => {
        getSavedRows(await supabase.from('tags').update(updates).eq('id', getTagId(id)).select('id'))
      })
      settle(true)
    } catch (error) {
      settle(false)
      set({ tags: get().tags.map((t) => (t.id === id && before ? revertFields<Tag>(t, before, updates) : t)) })
      showSaveError(
        isRowGone(error)
          ? "The other person deleted this tag, so your change to it wasn't saved."
          : "Couldn't save the tag, so the change was undone.",
        error
      )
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
    const settle = ownLinkChanges.add(linkKey({ note_id: noteId, tag_id: getTagId(tagId) }), { isLinked })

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
      settle(true)
    } catch (error) {
      settle(false)
      showLinked(!isLinked)
      showSaveError("Couldn't change the note's tags.", error)
    }
  })

  const receiveNote = createReceiver<Note>(
    (events) => set({ notes: applyRealtimeEvents(get().notes, events, isNotePending) }),
    isNotePending,
    (id) => waitForWrites(noteKey(id))
  )

  /**
   * Live changes to folders or tags. An own change that is still on its way stays on top, and a row that is not here
   * although a write to it is on its way was just deleted here.
   */
  const withOwnChanges = <T extends { id: string }>(
    rows: T[],
    events: RealtimeEvent<T>[],
    own: { onLive: (row: T) => T },
    isRowPending: (id: string) => boolean
  ): T[] => {
    const isHere = new Set(rows.map((row) => row.id))
    return applyRealtimeEvents(
      rows,
      events.map((event) => (event.new ? { ...event, new: own.onLive(event.new) } : event)),
      (id) => !isHere.has(id) && isRowPending(id)
    )
  }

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
    hasFailed: false,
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
      const linksBefore = get().noteTags
      const before = {
        notes: rememberRows(get().notes, isNotePending),
        folders: rememberRows(get().folders, isFolderPending),
        tags: rememberRows(get().tags, isTagPending),
      }
      const readAt = performance.now()
      const withOwn = <T extends { id: string }>(rows: T[], here: T[], own: ReturnType<typeof createOwnChanges<T>>) => {
        const mine = new Map(here.map((row) => [row.id, row]))
        return rows.map((row) => own.onLoad(row, readAt, mine.get(row.id)))
      }
      /** The pages with tasks need the folders, too. So this short list does not wait for the notes, which can be many. */
      const loadFolders = async () => {
        const folders = await fetchAllRows<Folder>((last) =>
          supabase.from('folders').select('*').gt('id', last?.id ?? FIRST_ID).order('id').limit(PAGE_SIZE)
        )
        const loadedFolders = withOwn(folders, get().folders, ownFolderChanges)
        set({ folders: reconcileRows(loadedFolders, get().folders, before.folders, isFolderPending) })
      }
      try {
        const [{ notes, texts }, tags, noteTags] = await Promise.all([
          loadNotes(get().savedTexts),
          fetchAllRows<Tag>((last) =>
            supabase.from('tags').select('*').gt('id', last?.id ?? FIRST_ID).order('id').limit(PAGE_SIZE)
          ),
          fetchAllRows<NoteTag>(getLinks),
          loadFolders(),
        ])
        loadsFromServer++
        const loadedTags = withOwn(tags, get().tags, ownTagChanges)
        set({
          notes: reconcileRows(notes, get().notes, before.notes, isNotePending),
          savedTexts: withSavedTexts(get().savedTexts, texts),
          tags: reconcileRows(loadedTags, get().tags, before.tags, isTagPending),
          noteTags: reconcileLinks(noteTags, get().noteTags, linksBefore, readAt),
          hasLoaded: true,
          hasFailed: false,
        })
        setServerReachable(true)
      } catch (error) {
        setServerReachable(!isTemporary(error))
        const { hasLoaded, hasFailed, retryLoad } = get()
        if (!hasLoaded) set({ hasFailed: true })
        showLoadError("Couldn't load your notes.", error, hasLoaded || hasFailed, retryLoad)
      }
    }),

    retryLoad: () => {
      set({ hasFailed: false })
      void get().fetchNotes()
    },

    addNote: async (params) => {
      const now = new Date().toISOString()
      const newNote: Note = {
        id: params?.id ?? crypto.randomUUID(),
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
      if (params?.isOpened !== false) set({ selectedNoteId: newNote.id })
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
        if (isRowGone(error)) {
          // Deleted for good on the other device. The draft sees that and keeps the text.
          set({ notes: get().notes.filter((n) => n.id !== id) })
          return null
        }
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

    createFolder: (name, icon = 'folder', color = NO_FOLDER_COLOR) => {
      const newFolder: Folder = {
        id: crypto.randomUUID(),
        name: name.trim(),
        slug: null,
        parent_folder_id: null,
        color,
        icon,
        is_system: false,
        created_by: useAuthStore.getState().user?.id ?? null,
        created_at: new Date().toISOString(),
      }
      void insertFolder(newFolder)
      return newFolder
    },

    updateFolder: durable('folders.update', async (id: string, updates: FolderChange) => {
      const before = get().folders.find((f) => f.id === id)
      if (before?.is_system) return // The Bucket List cannot be edited

      set({ folders: get().folders.map((f) => (f.id === id ? { ...f, ...updates } : f)) })
      if (!isSupabaseConfigured) return

      const settle = ownFolderChanges.add(id, updates)
      try {
        await enqueueWrite([folderKey(id)], async () => {
          getSavedRows(await supabase.from('folders').update(updates).eq('id', id).select('id'))
        })
        settle(true)
      } catch (error) {
        settle(false)
        set({ folders: get().folders.map((f) => (f.id === id && before ? revertFields<Folder>(f, before, updates) : f)) })
        showSaveError(
          isRowGone(error)
            ? "The other person deleted this folder, so your change to it wasn't saved."
            : "Couldn't save the folder, so the change was undone.",
          error
        )
      }
    }),

    deleteFolder: durable('folders.delete', async (id: string) => {
      const folder = get().folders.find((f) => f.id === id)
      if (folder?.is_system) return // The Bucket List cannot be deleted

      const removed = get().folders.filter((f) => f.id === id || f.parent_folder_id === id)
      const removedIds = new Set(removed.map((f) => f.id))
      markDeleted([...removedIds])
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
        unmarkDeleted([...removedIds])
        set({
          folders: [...get().folders, ...removed],
          notes: get().notes.map((n) => putBack(n, previousNotes)),
        })
        useTaskStore.setState((s) => ({ tasks: s.tasks.map((t) => putBack(t, previousTasks)) }))
        showSaveError("Couldn't delete the folder.", error)
      }
    }),

    createTag: (name, color = DEFAULT_TAG_COLOR) => {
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
      if (cleaned.name !== undefined && !isTagNameFree(cleaned.name, id)) return
      await saveTag(id, cleaned)
    },

    deleteTag: durable('tags.delete', async (id: string) => {
      const removed = get().tags.filter((t) => t.id === id)
      const removedLinks = get().noteTags.filter((nt) => nt.tag_id === id)

      markDeleted([id])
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
        unmarkDeleted([id])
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
      writeStorage(VIEW_MODE_KEY, mode)
      set({ viewMode: mode })
    },

    receiveRealtimeNote: (...events) => {
      const rows = events.flatMap((event) => event.new ?? [])
      if (rows.length > 0) set({ savedTexts: withSavedTexts(get().savedTexts, rows) })
      receiveNote(...events)
    },
    receiveRealtimeFolder: (...events) =>
      set({ folders: withOwnChanges(get().folders, events, ownFolderChanges, isFolderPending) }),
    receiveRealtimeTag: (...events) => {
      const deleted = new Set(events.flatMap(({ eventType, old }) => (eventType === 'DELETE' && old ? old.id : [])))
      set({
        tags: withOwnChanges(get().tags, events, ownTagChanges, isTagPending),
        ...(deleted.size > 0 && {
          noteTags: get().noteTags.filter((nt) => !deleted.has(nt.tag_id)),
          selectedTagIds: get().selectedTagIds.filter((id) => !deleted.has(id)),
        }),
      })
    },
    receiveRealtimeNoteTag: (...events) => {
      const links = new Map(get().noteTags.map((link) => [linkKey(link), link]))
      for (const { eventType, new: added, old: removed } of events) {
        const link = eventType === 'DELETE' ? removed : added
        if (!link) continue
        const id = linkKey(link)
        if (ownLinkChanges.onLive({ id, isLinked: eventType !== 'DELETE' }).isLinked) links.set(id, link)
        else links.delete(id)
      }
      set({ noteTags: [...links.values()] })
    },

    reset: () => {
      timesSignedOut++
      replacedTags.clear()
      ownFolderChanges.clear()
      ownTagChanges.clear()
      ownLinkChanges.clear()
      forgetDeleted()
      set({
        notes: [],
        savedTexts: new Map(),
        folders: [],
        tags: [],
        noteTags: [],
        hasLoaded: false,
        hasFailed: false,
        selectedNoteId: null,
        selectedFolderId: null,
        selectedTagIds: [],
      })
    },
  }
})
