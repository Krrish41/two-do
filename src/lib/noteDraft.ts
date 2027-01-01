import { useNoteStore, type SavedText } from '../stores/noteStore'
import { showToast } from '../stores/toastStore'
import type { Json, Note } from './database.types'
import { isDeletedHere } from './deletedRows'
import { mergeText, type TextNode } from './mergeText'
import { normalizeText } from './noteSchema'
import { dropUnsent, keepUnsent } from './outbox'
import { addWaitingText, isWaitingText, removeWaitingText } from './unsavedText'

const SAVE_DELAY_MS = 400

/** A text as it is in the database */
interface Base {
  content: TextNode
  updated_at: string
}

/** A document of the editor. Turning it into JSON takes time, so that waits until it is needed. */
interface EditorText {
  toJSON: () => unknown
}

interface DraftView {
  /** Puts a text into the editor that was merged with the other person's changes */
  show: (text: TextNode) => void
  setIsSaving: (isSaving: boolean) => void
}

const isInStore = (noteId: string) => useNoteStore.getState().notes.some((n) => n.id === noteId)

/**
 * The other person deleted the note for good while something was written in it that is not saved. That text goes
 * into a new note instead of being lost.
 */
function keepInNewNote(noteId: string, text: TextNode, base: Base) {
  if (isDeletedHere(noteId) || JSON.stringify(text) === JSON.stringify(base.content)) return
  const { addNote, setSelectedNoteId } = useNoteStore.getState()
  const id = crypto.randomUUID()
  // justified: a TextNode is plain JSON, only without the index signature of the Json type
  void addNote({ id, title: 'Kept from a deleted note', content: text as unknown as Json, isOpened: false })
  showToast({
    message: 'The note was deleted. What you wrote is kept in a new one.',
    action: { label: 'Open', onClick: () => setSelectedNoteId(id) },
  })
}

/**
 * The text of a note between the editor and the database. Each save names the version it builds on. If the
 * other person has saved since then, the two texts are merged and neither replaces the other. A draft that
 * could not be saved lives on after its note is closed, and even after the app is closed, until it is sent.
 */
class NoteDraft {
  private text: EditorText
  /** The database version that `text` builds on */
  private base: Base
  private view: DraftView | null = null
  private isUnsaved = false
  private isSending = false
  private isDueAgain = false
  private running: Promise<void> | null = null
  private timer = 0
  private get slot() {
    return `text:${this.noteId}`
  }

  constructor(
    private readonly noteId: string,
    content: Json,
    updatedAt: string
  ) {
    const text = normalizeText(content)
    this.text = { toJSON: () => text }
    this.base = { content: text, updated_at: updatedAt }
  }

  getText(): TextNode {
    // justified: both the editor's documents and the constructor give this form
    return this.text.toJSON() as TextNode
  }

  /** Connects the editor. Call the returned function when the note is closed. */
  open(view: DraftView): () => void {
    this.view = view
    view.setIsSaving(this.isUnsaved)
    return () => {
      this.view = null
      void this.flush()
    }
  }

  type(text: EditorText) {
    this.text = text
    this.isUnsaved = true
    this.view?.setIsSaving(true)
    addWaitingText(this.flush)
    window.clearTimeout(this.timer)
    this.timer = window.setTimeout(() => void this.flush(), SAVE_DELAY_MS)
  }

  /** Adds what was written on top of `base` before the app was closed. */
  resume(text: TextNode, base: Base) {
    const now = this.getText()
    const merged = mergeText(base.content, text, now)
    if (JSON.stringify(merged) === JSON.stringify(now)) {
      if (!this.isUnsaved) this.finish() // it had arrived, only the answer was lost
      return
    }
    this.type({ toJSON: () => merged })
    this.view?.show(merged)
    void this.flush()
  }

  /** The database has a new version, saved by the other person or by this one. */
  receive(saved: SavedText | undefined) {
    // While a save is on the way, its answer decides what the text builds on
    if (!saved || this.isSending || saved.updated_at === this.base.updated_at) return
    this.rebase(this.base.content, saved)
  }

  /** Saves now. One save at a time, because each one builds on the answer to the one before. */
  flush = (): Promise<void> => {
    window.clearTimeout(this.timer)
    if (this.isUnsaved) keepUnsent(this.slot, 'notes.text', [this.noteId, this.getText(), this.base])
    if (this.running) {
      this.isDueAgain = true
      if (this.isUnsaved) this.showOnCard()
    } else this.running = this.sendAll()
    return this.running
  }

  /** The list shows what was written last, also while an earlier save is still on the way. */
  private showOnCard() {
    // justified: a TextNode is plain JSON, only without the index signature of the Json type
    const content = this.getText() as unknown as Json
    useNoteStore.setState(({ notes }) => ({ notes: notes.map((n) => (n.id === this.noteId ? { ...n, content } : n)) }))
  }

  private async sendAll() {
    do {
      this.isDueAgain = false
      await this.send()
    } while (this.isDueAgain)
    this.running = null
  }

  private async send() {
    if (!this.isUnsaved) return
    const store = useNoteStore.getState()
    if (!isInStore(this.noteId)) return this.endWithoutNote()

    const { text, base } = this
    const mine = this.getText()
    this.isSending = true
    const saved = await store.saveNoteText(this.noteId, mine as unknown as Json, base.updated_at, (theirs) => {
      // justified: a TextNode is plain JSON, only without the index signature of the Json type
      return mergeText(base.content, mine, normalizeText(theirs)) as unknown as Json
    })
    this.isSending = false
    if (saved) {
      const isTypedSince = this.text !== text
      this.rebase(mine, saved)
      if (!isTypedSince) this.finish()
    } else if (!isInStore(this.noteId)) {
      return this.endWithoutNote()
    }
    this.receive(useNoteStore.getState().savedTexts.get(this.noteId))
  }

  /** Brings a new database version into the text. `ancestor` is what both of them started from. */
  private rebase(ancestor: TextNode, saved: SavedText) {
    const mine = this.getText()
    const theirs = normalizeText(saved.content)
    this.base = { content: theirs, updated_at: saved.updated_at }
    const merged = mergeText(ancestor, mine, theirs)
    if (JSON.stringify(merged) === JSON.stringify(mine)) return
    this.text = { toJSON: () => merged }
    this.view?.show(merged)
  }

  private endWithoutNote() {
    keepInNewNote(this.noteId, this.getText(), this.base)
    this.finish()
  }

  private finish() {
    this.isUnsaved = false
    dropUnsent(this.slot)
    removeWaitingText(this.flush)
    this.view?.setIsSaving(false)
  }
}

const drafts = new Map<string, NoteDraft>()

/** Goes on with a draft that is not saved yet, otherwise starts from the saved text. */
export function openDraft(note: Note): NoteDraft {
  const unsent = drafts.get(note.id)
  if (unsent && isWaitingText(unsent.flush)) return unsent

  const saved = useNoteStore.getState().savedTexts.get(note.id)
  const draft = new NoteDraft(note.id, saved?.content ?? note.content, saved?.updated_at ?? '')
  drafts.set(note.id, draft)
  return draft
}

/** Goes on with a text that could not be sent before the app was closed. The arguments are those of `keepUnsent`. */
export function resumeDraft(noteId: string, text: TextNode, base: Base) {
  const note = useNoteStore.getState().notes.find((n) => n.id === noteId)
  if (note) return openDraft(note).resume(text, base)
  keepInNewNote(noteId, text, base)
  dropUnsent(`text:${noteId}`)
}
