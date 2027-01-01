/** A part of a note as Tiptap stores it: a block, a list item or a piece of text. */
export interface TextNode {
  type: string
  text?: string
  attrs?: Record<string, unknown>
  marks?: unknown[]
  content?: TextNode[]
}

/** Items start to end of the old list became `items`. */
interface Change<T> {
  start: number
  end: number
  items: T[]
}

const TEXT_BLOCKS = new Set(['paragraph', 'heading', 'codeBlock'])
/** Above this many comparisons, everything between the first and the last difference counts as one change. */
const MAX_COMPARISONS = 4_000_000
/** A block that kept at least this part of its text is the same block. */
const SAME_BLOCK = 0.4

const keyOf = (item: unknown) => JSON.stringify(item)

function getChanges<T>(before: T[], after: T[]): Change<T>[] {
  const a = before.map(keyOf)
  const b = after.map(keyOf)
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start++
  let endA = a.length
  let endB = b.length
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--
    endB--
  }
  const height = endA - start
  const width = endB - start
  if (height === 0 && width === 0) return []
  if (height === 0 || width === 0 || height * width > MAX_COMPARISONS) {
    return [{ start, end: endA, items: after.slice(start, endB) }]
  }

  // Longest common subsequence: lengths[i][j] is how much the rest from i and from j has in common
  const lengths = Array.from({ length: height + 1 }, () => new Uint32Array(width + 1))
  for (let i = height - 1; i >= 0; i--) {
    for (let j = width - 1; j >= 0; j--) {
      lengths[i][j] =
        a[start + i] === b[start + j] ? lengths[i + 1][j + 1] + 1 : Math.max(lengths[i + 1][j], lengths[i][j + 1])
    }
  }

  const changes: Change<T>[] = []
  let i = 0
  let j = 0
  while (i < height || j < width) {
    if (i < height && j < width && a[start + i] === b[start + j]) {
      i++
      j++
      continue
    }
    const change: Change<T> = { start: start + i, end: start + i, items: [] }
    while ((i < height || j < width) && !(i < height && j < width && a[start + i] === b[start + j])) {
      if (j >= width || (i < height && lengths[i + 1][j] >= lengths[i][j + 1])) i++
      else change.items.push(after[start + j++])
    }
    change.end = start + i
    changes.push(change)
  }
  return changes
}

function applyChanges<T>(base: T[], changes: Change<T>[], start: number, end: number): T[] {
  const result: T[] = []
  let at = start
  for (const change of changes) {
    result.push(...base.slice(at, change.start), ...change.items)
    at = change.end
  }
  return [...result, ...base.slice(at, end)]
}

type Resolve<T> = (base: T[], mine: T[], theirs: T[]) => T[]

/** Takes over the changes of both sides. Where both changed the same part, `resolve` decides. */
function mergeLists<T>(base: T[], mine: T[], theirs: T[], resolve: Resolve<T>): T[] {
  const changes = [
    ...getChanges(base, mine).map((change) => ({ ...change, isMine: true })),
    ...getChanges(base, theirs).map((change) => ({ ...change, isMine: false })),
  ].sort((a, b) => a.start - b.start || a.end - b.end)

  const merged: T[] = []
  let at = 0
  for (let i = 0; i < changes.length; ) {
    const { start } = changes[i]
    let { end } = changes[i]
    const group = [changes[i++]]
    while (i < changes.length && (changes[i].start < end || (changes[i].start === start && changes[i].end === end))) {
      end = Math.max(end, changes[i].end)
      group.push(changes[i++])
    }

    const [ours, others] = [true, false].map((isMine) => group.filter((change) => change.isMine === isMine))
    const mineHere = applyChanges(base, ours, start, end)
    const theirsHere = applyChanges(base, others, start, end)
    merged.push(...base.slice(at, start))
    if (others.length === 0) merged.push(...mineHere)
    else if (ours.length === 0) merged.push(...theirsHere)
    else merged.push(...resolve(base.slice(start, end), mineHere, theirsHere))
    at = end
  }
  return [...merged, ...base.slice(at)]
}

// ---------------------------------------------------------------- Letters

/** One node per letter, so that two changes in one paragraph can be told apart. */
const toLetters = (nodes: TextNode[] = []) =>
  nodes.flatMap((node) => (node.text === undefined ? [node] : [...node.text].map((text) => ({ ...node, text }))))

function joinLetters(letters: TextNode[]): TextNode[] {
  const nodes: TextNode[] = []
  for (const letter of letters) {
    const last = nodes[nodes.length - 1]
    const isSameStyle = last?.text !== undefined && letter.text !== undefined && keyOf(last.marks) === keyOf(letter.marks)
    if (isSameStyle) last.text! += letter.text
    else nodes.push({ ...letter })
  }
  return nodes
}

const resolveLetters: Resolve<TextNode> = (base, mine, theirs) => {
  const [before, ours, others] = [base, mine, theirs].map((letters) => letters.map((l) => l.text ?? '\n').join(''))
  // Only the style was changed on one side, or one side has everything the other one wrote
  if (others === before || ours.includes(others)) return mine
  // A space alone stays in front: a word is about to be written after it, and would stick to the other one's word
  if (ours === before || (ours.trim() !== '' && others.includes(ours))) return theirs
  // Two words written in the same place stay two words
  const isGlued = /[\p{L}\p{N}]$/u.test(ours) && /^[\p{L}\p{N}]/u.test(others)
  return [...mine, ...(isGlued ? [{ type: 'text', text: ' ' }] : []), ...theirs]
}

// ---------------------------------------------------------------- Blocks

function mergeBlock(base: TextNode, mine: TextNode, theirs: TextNode): TextNode[] {
  const [before, ours, others] = [base, mine, theirs].map(keyOf)
  if (ours === before || ours === others) return [theirs]
  if (others === before) return [mine]

  const isText = TEXT_BLOCKS.has(mine.type)
  if (isText !== TEXT_BLOCKS.has(theirs.type) || (!isText && mine.type !== theirs.type)) return [mine, theirs]

  const isShapeMine = mine.type !== base.type || keyOf(mine.attrs) !== keyOf(base.attrs)
  const { content: _content, ...shape } = isShapeMine ? mine : theirs
  if (isText) {
    const letters = mergeLists(toLetters(base.content), toLetters(mine.content), toLetters(theirs.content), resolveLetters)
    return [letters.length > 0 ? { ...shape, content: joinLetters(letters) } : shape]
  }
  const content = mergeLists(base.content ?? [], mine.content ?? [], theirs.content ?? [], resolveBlocks)
  return content.length > 0 ? [{ ...shape, content }] : []
}

const getText = (node: TextNode): string => node.text ?? (node.content ?? []).map(getText).join('')

/** A block and its text, which is compared with many others and therefore put together only once */
interface Block {
  type: string
  text: string
}
const toBlock = (node: TextNode): Block => ({ type: node.type, text: getText(node) })

/** From 0 to 1: how much of the old text is still there at the beginning and the end of the new one. */
function getSimilarity(before: string, after: string): number {
  if (before.length === 0) return after.length === 0 ? 1 : 0
  const shorter = Math.min(before.length, after.length)
  let start = 0
  while (start < shorter && before[start] === after[start]) start++
  let end = 0
  while (end < shorter - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end++
  return (start + end) / before.length
}

/** 0 if `after` is another block, otherwise up to 1 for the same one. */
function getScore(before: Block, after: Block): number {
  const similarity = getSimilarity(before.text, after.text)
  if (similarity >= SAME_BLOCK) return similarity
  // A whole list or quote stays the same one, however much was written in it
  const isGroup = !TEXT_BLOCKS.has(before.type) && !before.type.endsWith('Item')
  return isGroup && before.type === after.type ? SAME_BLOCK : 0
}

interface Pairing {
  /** The version of each old block, or undefined if it was removed */
  changed: (TextNode | undefined)[]
  /** New blocks in front of each old block, and at the end */
  added: TextNode[][]
}

/** Finds out which old block each block of a changed version comes from. */
function pairBlocks(base: TextNode[], version: TextNode[]): Pairing {
  const versionBlocks = version.map(toBlock)
  const scores = base.map(toBlock).map((before) => versionBlocks.map((after) => getScore(before, after)))
  const best = Array.from({ length: base.length + 1 }, () => new Float64Array(version.length + 1))
  for (let i = base.length - 1; i >= 0; i--) {
    for (let j = version.length - 1; j >= 0; j--) {
      const paired = scores[i][j] > 0 ? scores[i][j] + best[i + 1][j + 1] : 0
      best[i][j] = Math.max(paired, best[i + 1][j], best[i][j + 1])
    }
  }

  const changed: Pairing['changed'] = []
  const added: TextNode[][] = [[]]
  let j = 0
  for (let i = 0; i < base.length; i++) {
    while (j < version.length && best[i][j] === best[i][j + 1] && best[i][j] > best[i + 1][j]) added[i].push(version[j++])
    const isPair = j < version.length && scores[i][j] > 0 && best[i][j] === scores[i][j] + best[i + 1][j + 1]
    changed.push(isPair ? version[j++] : undefined)
    added.push([])
  }
  added[base.length].push(...version.slice(j))
  return { changed, added }
}

const resolveBlocks: Resolve<TextNode> = (base, mine, theirs) => {
  const [ours, others] = [pairBlocks(base, mine), pairBlocks(base, theirs)]
  const addAll = (i: number) => {
    const keys = new Set(ours.added[i].map(keyOf))
    return [...ours.added[i], ...others.added[i].filter((block) => !keys.has(keyOf(block)))]
  }
  const merged = base.flatMap((block, i) => {
    const [mineHere, theirsHere] = [ours.changed[i], others.changed[i]]
    if (mineHere && theirsHere) return [...addAll(i), ...mergeBlock(block, mineHere, theirsHere)]
    // Removed by one side: gone, unless the other side has worked on it
    const rest = mineHere ?? theirsHere
    return rest && keyOf(rest) !== keyOf(block) ? [...addAll(i), rest] : addAll(i)
  })
  return [...merged, ...addAll(base.length)]
}

/**
 * Combines two versions of a note that both started from `base`. Nothing that one of them wrote gets lost:
 * where both wrote in the same place, both texts are kept.
 */
export function mergeText(base: TextNode, mine: TextNode, theirs: TextNode): TextNode {
  const content = mergeLists(base.content ?? [], mine.content ?? [], theirs.content ?? [], resolveBlocks)
  return { type: 'doc', content: content.length > 0 ? content : [{ type: 'paragraph' }] }
}
