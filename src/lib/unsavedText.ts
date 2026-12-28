/**
 * Typed text that is not in the database yet. Other failed changes are undone and can be made again
 * with one tap, but nobody wants to type a note twice.
 */

type Fields = Record<string, unknown>
type Save = (fields: Fields) => Promise<unknown>

const TEXT_FIELDS = ['title', 'notes', 'content']

/** Text whose save failed, by row key ("note:<id>"). Only the latest value of each field is kept. */
const failed = new Map<string, { fields: Fields; save: Save }>()

/** Fields that wait for the pause in typing or are being saved, by their function to save at once. */
const waiting = new Set<() => Promise<void>>()

/** Remember the text in a failed update. Returns false if there was none in it. */
export function keepFailedText(key: string, updates: Fields, save: Save): boolean {
  const text = Object.entries(updates).filter(([field]) => TEXT_FIELDS.includes(field))
  if (text.length === 0) return false
  failed.set(key, { fields: { ...failed.get(key)?.fields, ...Object.fromEntries(text) }, save })
  return true
}

/** A later save of the same fields went through, so the failed one is out of date. */
export function dropFailedText(key: string, updates: Fields) {
  const entry = failed.get(key)
  if (!entry) return
  const rest = Object.entries(entry.fields).filter(([field]) => !(field in updates))
  if (rest.length > 0) failed.set(key, { ...entry, fields: Object.fromEntries(rest) })
  else failed.delete(key)
}

/** Send everything that failed again. What fails once more is kept once more. */
export function resendFailedText() {
  const entries = [...failed.values()]
  failed.clear()
  entries.forEach(({ fields, save }) => void save(fields))
}

export const clearFailedText = () => failed.clear()

export function addWaitingText(flush: () => Promise<void>) {
  waiting.add(flush)
}

export function removeWaitingText(flush: () => Promise<void>) {
  waiting.delete(flush)
}

export const saveWaitingText = () => waiting.forEach((flush) => void flush())

export const hasUnsavedText = () => failed.size > 0 || waiting.size > 0
