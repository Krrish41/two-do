import { createDocument, getSchema, type Content } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import TaskList from '@tiptap/extension-task-list'
import TaskItem from '@tiptap/extension-task-item'
import Highlight from '@tiptap/extension-highlight'
import Placeholder from '@tiptap/extension-placeholder'
import type { Json } from './database.types'
import type { TextNode } from './mergeText'

/** What a note can contain. */
export const NOTE_EXTENSIONS = [
  StarterKit.configure({
    bulletList: { keepMarks: true, keepAttributes: false },
    orderedList: { keepMarks: true, keepAttributes: false },
  }),
  TaskList,
  TaskItem.configure({ nested: true }),
  Highlight.configure({ multicolor: true }),
  Placeholder.configure({
    placeholder: 'Write thoughts, meeting notes, lists, or plans (use #tags)...',
  }),
]

const NOTE_SCHEMA = getSchema(NOTE_EXTENSIONS)

/** The text as the editor would write it. Postgres stores the parts of JSON in another order. */
export function normalizeText(content: Json): TextNode {
  // justified: toJSON of a document always has this form
  return createDocument(content as Content, NOTE_SCHEMA).toJSON() as TextNode
}
