import { useEffect, useRef, useState, type RefObject } from 'react'
import { useKeepOnScreen } from './useKeepOnScreen'
import { useEscapeKey } from './useOverlay'

export interface Popover {
  isOpen: boolean
  setOpen: (isOpen: boolean) => void
  /** On the element around the button and the panel. The button comes first in it. */
  containerRef: RefObject<HTMLDivElement>
  panelRef: RefObject<HTMLDivElement>
}

/** Behaviour of a panel that opens below its button: a press anywhere else, Escape and the back button close it. */
export function usePopover(onOpenChange?: (isOpen: boolean) => void): Popover {
  const [isOpen, setIsOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const panelRef = useKeepOnScreen(isOpen)

  const setOpen = (next: boolean) => {
    // The focus would be lost together with the panel
    if (!next && panelRef.current?.contains(document.activeElement)) {
      containerRef.current?.querySelector('button')?.focus({ preventScroll: true })
    }
    setIsOpen(next)
    onOpenChange?.(next)
  }
  useEscapeKey(isOpen, () => setOpen(false))

  useEffect(() => {
    if (!isOpen) return
    const closeFromOutside = (e: MouseEvent | TouchEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', closeFromOutside)
    document.addEventListener('touchstart', closeFromOutside)
    return () => {
      document.removeEventListener('mousedown', closeFromOutside)
      document.removeEventListener('touchstart', closeFromOutside)
    }
    // Both ways of closing do the same in every render
  }, [isOpen])

  return { isOpen, setOpen, containerRef, panelRef }
}
