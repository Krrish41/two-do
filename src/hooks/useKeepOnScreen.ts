import { useLayoutEffect, useRef, type RefObject } from 'react'

const SCREEN_MARGIN = 8

/**
 * For a panel that opens below its button, inside a parent with `relative`. On a small screen it is moved
 * left until it fits, and scrolled into view if it opened below the visible part.
 */
export function useKeepOnScreen(isOpen: boolean): RefObject<HTMLDivElement> {
  const panelRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const panel = panelRef.current
    if (!isOpen || !panel?.offsetParent) return
    // Offsets, because the opening animation scales the panel
    const right = panel.offsetParent.getBoundingClientRect().left + panel.offsetLeft + panel.offsetWidth
    const overlap = right - (document.documentElement.clientWidth - SCREEN_MARGIN)
    if (overlap > 0) panel.style.left = `${panel.offsetLeft - overlap}px`
    panel.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [isOpen])

  return panelRef
}
