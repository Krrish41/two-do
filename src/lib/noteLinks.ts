import { Extension } from '@tiptap/react'
import type { Node } from '@tiptap/pm/model'
import { Plugin } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { findLinks } from './links'

function getDecorations(block: Node, position: number): Decoration[] {
  if (block.type.spec.code) return []
  // Every line break counts as one character, so the places in the text are the places in the note
  const text = block.textBetween(0, block.content.size, undefined, '\n')
  return findLinks(text).map(({ start, end, href }) =>
    Decoration.inline(position + 1 + start, position + 1 + end, {
      class: 'note-link',
      'data-href': href,
      title: 'Open link',
    })
  )
}

/** The paragraphs, headings and so on that lie between two places, by their position. */
function getTextBlocks(doc: Node, from = 0, to = doc.content.size): Map<number, Node> {
  const blocks = new Map<number, Node>()
  doc.nodesBetween(Math.max(0, from), Math.min(doc.content.size, to), (node, position) => {
    if (node.isTextblock) blocks.set(position, node)
    return !node.isTextblock
  })
  return blocks
}

/**
 * Marks web addresses and opens them with a click. Only in the picture on the screen: the saved text stays as it
 * is, so older versions of the app can still read and merge it. After a change only the changed lines are read again.
 */
export const createLinkPlugin = (openLink: (href: string) => void): Plugin<DecorationSet> => {
  const plugin: Plugin<DecorationSet> = new Plugin<DecorationSet>({
    state: {
      init: (_config, { doc }) =>
        DecorationSet.create(doc, [...getTextBlocks(doc)].flatMap(([position, block]) => getDecorations(block, position))),
      apply: (tr, links) => {
        if (!tr.docChanged) return links
        const changed = new Map<number, Node>()
        tr.mapping.maps.forEach((map, i) =>
          map.forEach((_oldStart, _oldEnd, start, end) => {
            const later = tr.mapping.slice(i + 1)
            getTextBlocks(tr.doc, later.map(start, -1), later.map(end, 1)).forEach((block, at) => changed.set(at, block))
          })
        )
        let next = links.map(tr.mapping, tr.doc)
        for (const [position, block] of changed) {
          next = next
            .remove(next.find(position, position + block.nodeSize))
            .add(tr.doc, getDecorations(block, position))
        }
        return next
      },
    },
    props: {
      decorations: (state) => plugin.getState(state),
      handleClick: (_view, _position, event) => {
        const link = event.target instanceof Element ? event.target.closest<HTMLElement>('.note-link') : null
        if (!link?.dataset.href || event.button !== 0) return false
        openLink(link.dataset.href)
        return true
      },
    },
  })
  return plugin
}

export const NoteLinks = Extension.create({
  name: 'noteLinks',
  addProseMirrorPlugins: () => [createLinkPlugin((href) => window.open(href, '_blank', 'noopener,noreferrer'))],
})
