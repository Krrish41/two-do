import { useEffect, useRef } from 'react'
import { useReducedMotion } from 'framer-motion'
import { useTaskStore } from '../stores/taskStore'

/**
 * Whether the parts of a page that come and go now slide open and shut, see `Fold`. `view` names the chosen tab,
 * filters and order. When it changes, everything is swapped in one step.
 */
export function useIsAnimated(view: string): boolean {
  const hasLoaded = useTaskStore((s) => s.hasLoaded)
  const prefersReducedMotion = useReducedMotion()
  // Null until the first load, so that the tasks do not slide in one by one when the app starts
  const shownView = useRef<string | null>(null)
  const isSameView = shownView.current === view
  useEffect(() => {
    shownView.current = hasLoaded ? view : null
  })
  return isSameView && !prefersReducedMotion
}
