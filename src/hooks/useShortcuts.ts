import { useEffect } from 'react'
import { isOverlayOpen } from './useOverlay'

/** "n" and "/" act on the element of the current page that carries data-shortcut="new" or "search". */
const SHORTCUTS: Record<string, string> = { n: 'new', '/': 'search' }

export function useShortcuts() {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const name = SHORTCUTS[e.key]
      if (!name || e.ctrlKey || e.metaKey || e.altKey || e.repeat || isOverlayOpen()) return
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable="true"]')) return

      const target = document.querySelector<HTMLElement>(`[data-shortcut="${name}"]`)
      if (!target) return
      e.preventDefault()
      if (target instanceof HTMLInputElement) target.focus()
      else target.click()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])
}
