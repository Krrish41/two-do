import { useSyncExternalStore } from 'react'

/** Tailwind's `md`: from this width on the sidebar replaces the bar at the bottom and the menu page. */
const QUERY = '(min-width: 768px)'

const subscribe = (onChange: () => void) => {
  const query = window.matchMedia(QUERY)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

export const useHasSidebar = () => useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches)
