import { useCallback, useEffect, useRef, useState } from 'react'
import { addWaitingText, removeWaitingText } from '../lib/unsavedText'

/**
 * Saves the latest value after a pause in typing, and right away on `flush` or unmount.
 * Without a change nothing is written, so only looking at an item never overwrites the other
 * person's work. `save` resolves to false on failure; the value then stays unsaved and is sent
 * again with the next change or flush.
 */
export function useAutosave<T>(save: (value: T) => Promise<boolean>, delay: number) {
  const latestSave = useRef(save)
  useEffect(() => {
    latestSave.current = save
  })

  const unsaved = useRef<{ value: T } | null>(null)
  const sending = useRef<{ value: T } | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const isMounted = useRef(true)
  const [isSaving, setIsSaving] = useState(false)

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current)
    const change = unsaved.current
    if (!change || sending.current === change) return

    sending.current = change
    const saved = await latestSave.current(change.value)
    if (sending.current === change) sending.current = null
    if (unsaved.current !== change) return // changed again meanwhile, that change has its own timer
    if (saved) unsaved.current = null
    // Once the field is gone, the store looks after text that could not be saved
    if (saved || !isMounted.current) removeWaitingText(flush)
    setIsSaving(false)
  }, [])

  const queue = useCallback(
    (value: T) => {
      unsaved.current = { value }
      addWaitingText(flush)
      setIsSaving(true)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => void flush(), delay)
    },
    [flush, delay]
  )

  useEffect(() => {
    isMounted.current = true
    return () => {
      isMounted.current = false
      void flush()
    }
  }, [flush])

  const hasUnsaved = useCallback(() => unsaved.current !== null, [])

  return { queue, flush, hasUnsaved, isSaving }
}

/** A text field on top of useAutosave. Follows changes from outside while nothing typed here is unsaved. */
export function useAutosavedText(savedText: string, save: (text: string) => Promise<boolean>, delay = 500) {
  const [text, setText] = useState(savedText)
  const { queue, flush, hasUnsaved, isSaving } = useAutosave(save, delay)

  useEffect(() => {
    if (!hasUnsaved()) setText(savedText)
  }, [savedText, hasUnsaved])

  const change = (next: string) => {
    setText(next)
    queue(next)
  }

  return { text, change, flush, isSaving }
}
