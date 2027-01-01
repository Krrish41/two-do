import type { Json } from './database.types'

const textCache = new WeakMap<object, string>()

/**
 * Visible text of a Tiptap document, each paragraph and each entry of a list on a line of its own. Cached per content
 * object, because lists and search read it often.
 */
export function getNoteText(content: Json | undefined): string {
  if (typeof content === 'string') return content
  if (!content || typeof content !== 'object') return ''

  const cached = textCache.get(content)
  if (cached !== undefined) return cached

  let text = ''
  const startLine = () => {
    if (text && !text.endsWith('\n')) text += '\n'
  }
  const walk = (node: Json | undefined) => {
    if (!node || typeof node !== 'object') return
    if (Array.isArray(node)) {
      node.forEach(walk)
      return
    }
    // A word of which one half is bold comes in two pieces
    if (typeof node.text === 'string') {
      text += node.text
      return
    }
    startLine()
    walk(node.content)
    startLine()
  }
  walk(content)

  text = text.trimEnd()
  textCache.set(content, text)
  return text
}

/** Tag names in a text, lower case and without duplicates. A '#' inside a word or a link is not a tag. */
export function extractHashtags(text: string): string[] {
  const names = [...text.matchAll(/(?:^|[\s(])#([\p{L}\p{M}\p{N}_-]+)/gu)].map((m) => m[1].toLowerCase())
  return [...new Set(names)]
}
