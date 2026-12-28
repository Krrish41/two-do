import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { Selection, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state'

/**
 * Turns the open document into `incoming` by replacing only the part that differs, so the cursor
 * stays where it is while the other person's changes come in. Returns null when nothing differs.
 */
export function buildSyncTransaction(state: EditorState, incoming: ProseMirrorNode): Transaction | null {
  const start = state.doc.content.findDiffStart(incoming.content)
  const end = state.doc.content.findDiffEnd(incoming.content)
  if (start === null || !end) return null

  // Repeated text can make both searches run past each other
  const overlap = Math.max(0, start - Math.min(end.a, end.b))
  let tr = state.tr.replace(start, end.a + overlap, incoming.slice(start, end.b + overlap))

  // A changed block type does not always fit into the old one, then the whole text is replaced
  if (!tr.doc.eq(incoming)) tr = state.tr.replaceWith(0, state.doc.content.size, incoming.content)

  // What was added right at the cursor goes behind it. In front of it, it could end up inside a word being typed.
  if (state.selection instanceof TextSelection && state.selection.empty) {
    const cursor = tr.mapping.map(state.selection.head, -1)
    tr.setSelection(Selection.near(tr.doc.resolve(cursor), -1))
  }

  // Not part of this person's undo history, and not a change that has to be saved
  return tr.setMeta('addToHistory', false).setMeta('preventUpdate', true)
}
