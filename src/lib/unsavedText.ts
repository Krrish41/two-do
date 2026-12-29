/**
 * Fields with typed text that is not saved yet, by their function to save it now without the pause in typing.
 * A task that was just ticked waits here in the same way.
 */
const waiting = new Set<() => Promise<void>>()

export function addWaitingText(flush: () => Promise<void>) {
  waiting.add(flush)
}

export function removeWaitingText(flush: () => Promise<void>) {
  waiting.delete(flush)
}

export const isWaitingText = (flush: () => Promise<void>) => waiting.has(flush)

export const saveWaitingText = () => waiting.forEach((flush) => void flush())

export const clearUnsavedText = () => waiting.clear()
