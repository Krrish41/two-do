import { useEffect, useState, type MouseEvent } from 'react'
import { useLocation } from 'react-router-dom'

/**
 * The page to highlight in the navigation. The address changes only when the next page is ready to be shown.
 * This one changes with the tap. Call the second value from `onClick` of a link.
 */
export function useActivePath(): [string, (e: MouseEvent, path: string) => void] {
  const location = useLocation()
  const [opening, setOpening] = useState<string | null>(null)

  // Not only when the path changes: going back at once leads to the page that is still shown
  useEffect(() => setOpening(null), [location])

  const open = (e: MouseEvent, path: string) => {
    // With these keys the browser opens a new tab and this page stays
    if (!e.ctrlKey && !e.metaKey && !e.shiftKey) setOpening(path)
  }
  return [opening ?? location.pathname, open]
}
