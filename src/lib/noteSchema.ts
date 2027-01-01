import { createDocument, getSchema, type Content } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import TaskList from '@tiptap/extension-task-list'
import TaskItem from '@tiptap/extension-task-item'
import Highlight from '@tiptap/extension-highlight'
import Placeholder from '@tiptap/extension-placeholder'
import type { Json } from './database.types'
import type { TextNode } from './mergeText'
import { getNoteText } from './noteText'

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

/** One paragraph for each line, without what the blocks looked like */
function toPlainDocument(content: Json): Content {
  const blocks = content && typeof content === 'object' && !Array.isArray(content) ? content.content : null
  const texts = (Array.isArray(blocks) && blocks.length > 0 ? blocks : [content]).flatMap((block) => getNoteText(block).split('\n'))
  return {
    type: 'doc',
    content: texts.map((text) => ({ type: 'paragraph', ...(text && { content: [{ type: 'text', text }] }) })),
  }
}

/** The text as the editor would write it. Postgres stores the parts of JSON in another order. */
export function normalizeText(content: Json): TextNode {
  const read = (from: Content) => createDocument(from, NOTE_SCHEMA, {}, { errorOnInvalidContent: true }).toJSON() as TextNode
  try {
    return read(content as Content)
  } catch {
    // Something in it that this version does not know. An empty note in its place would be saved over the text.
    // The database also gives a note without a text `{}`, and that is an empty paragraph here.
    return read(toPlainDocument(content))
  }
}
