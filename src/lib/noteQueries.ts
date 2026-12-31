import type { Note, NoteTag, Tag } from './database.types'
import { getNoteText } from './noteText'
import { orUntitled, sortByName } from './utils'

/** How many notes carry each tag. Notes in the Recycle Bin do not count. */
export function getTagCounts(notes: Note[], noteTags: NoteTag[]): Map<string, number> {
  const activeIds = new Set(notes.filter((n) => n.deleted_at === null).map((n) => n.id))
  const counts = new Map<string, number>()
  for (const { note_id, tag_id } of noteTags) {
    if (activeIds.has(note_id)) counts.set(tag_id, (counts.get(tag_id) ?? 0) + 1)
  }
  return counts
}

const sortedTags = new WeakMap<Tag[], Tag[]>()

/** The tags by name. The result is kept, because several parts of the page ask for the same list. */
export function getSortedTags(tags: Tag[]): Tag[] {
  const known = sortedTags.get(tags)
  if (known) return known
  const sorted = sortByName(tags)
  sortedTags.set(tags, sorted)
  return sorted
}

let lastTagsByNote: { tags: Tag[]; noteTags: NoteTag[]; result: Map<string, Tag[]> } | null = null

/** Tags per note id, by name. The last result is kept, because every card on the page asks for the same one. */
export function getTagsByNote(tags: Tag[], noteTags: NoteTag[]): Map<string, Tag[]> {
  if (lastTagsByNote?.tags === tags && lastTagsByNote.noteTags === noteTags) return lastTagsByNote.result

  const tagsById = new Map(tags.map((t) => [t.id, t]))
  const byNote = new Map<string, Tag[]>()
  for (const { note_id, tag_id } of noteTags) {
    const tag = tagsById.get(tag_id)
    if (!tag) continue
    const list = byNote.get(note_id)
    if (list) list.push(tag)
    else byNote.set(note_id, [tag])
  }
  byNote.forEach((list, noteId) => byNote.set(noteId, sortByName(list)))
  lastTagsByNote = { tags, noteTags, result: byNote }
  return byNote
}

/** The note that was changed last comes first. The date is what the list shows, so the order can be followed. */
export function sortByLastChange(notes: Note[]): Note[] {
  // Database and browser write the same moment differently ("+00:00" and "Z"), so the text cannot be compared
  return notes
    .map((note) => ({ note, time: Date.parse(note.updated_at) || 0 }))
    .sort((a, b) => b.time - a.time || (a.note.id < b.note.id ? -1 : 1))
    .map(({ note }) => note)
}

/** Every word has to appear in the title, the visible text or a tag. '#tra' finds the tag 'travel'. */
export function matchesNoteSearch(note: Note, tags: Tag[], query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return true

  const text = `${orUntitled(note.title)} ${getNoteText(note.content)}`.toLowerCase()
  const tagNames = tags.map((t) => `#${orUntitled(t.name).toLowerCase()}`)
  return words.every((word) => text.includes(word) || tagNames.some((name) => name.includes(word)))
}