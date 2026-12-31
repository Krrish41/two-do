import { useCallback, useEffect, useRef, useState } from 'react'
import { addWaitingText, removeWaitingText } from '../lib/unsavedText'

/**
 * Saves the latest value after a pause in typing, and right away on `flush` or unmount.
 * Without a change nothing is written, so only looking at an item never overwrites the other
 * person's work. `save` waits for a connection and resolves to false if the server refuses the value. That
 * value then stays unsaved (`isRefused`) and is sent again with the next change or flush.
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
  const [isRefused, setIsRefused] = useState(false)

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current)
    const change = unsaved.current
    if (!change || sending.current === change) return

    sending.current = change
    const saved = await latestSave.current(change.value)
    if (sending.current === change) sending.current = null
    if (unsaved.current !== change) return // changed again meanwhile, that change has its own timer
    if (saved) unsaved.current = null
    if (saved || !isMounted.current) removeWaitingText(flush)
    setIsSaving(false)
    setIsRefused(!saved)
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

  return { queue, flush, hasUnsaved, isSaving, isRefused }
}

/**
 * A text field on top of useAutosave. Follows changes from outside while nothing typed here is unsaved. Looks again when
 * saving is over, because the other person's text can arrive while the own one is still on its way.
 */
export function useAutosavedText(storedText: string | null, save: (text: string) => Promise<boolean>, delay = 500) {
  const savedText = storedText ?? '' // a description can be missing, and in a damaged row also a title
  const [text, setText] = useState(savedText)
  const { queue, flush, hasUnsaved, isSaving, isRefused } = useAutosave(save, delay)

  useEffect(() => {
    // A description of nothing but spaces is saved as none. What was typed stays in the field all the same.
    if (!hasUnsaved()) setText((shown) => (shown.trim() === savedText.trim() ? shown : savedText))
  }, [savedText, hasUnsaved, isSaving])

  const change = (next: string) => {
    setText(next)
    queue(next)
  }

  return { text, change, flush, isSaving, isRefused }
}
